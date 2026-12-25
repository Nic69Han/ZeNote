/**
 * Le Worker de transcription : reçoit du son, rend des énoncés.
 *
 * Script classique, servi tel quel : le moteur (`sherpa.js`) est un script d'Emscripten qui
 * s'attache à une variable globale `Module` et se charge par `importScripts`.
 *
 * Reçoit { type: 'ouvrir' }, { type: 'son', echantillons }, { type: 'fin' }.
 * Rend { type: 'pret' } une fois, puis exactement une réponse par « son » et par « fin » :
 * { type: 'recu', partiel, enonce }, ou { type: 'erreur', message }.
 */
/* global createOnlineRecognizer */

const FREQUENCE = 16000;

self.Module = {
  locateFile: (chemin) => (chemin.endsWith('.data') ? '/modeles/kroko-fr-2025-08.data' : `/moteur/v1/${chemin}`),
  print() {},
  printErr() {},
  setStatus() {},
  onAbort(raison) {
    self.postMessage({ type: 'erreur', message: String(raison) });
  },
  onRuntimeInitialized() {
    try {
      reconnaisseur = createOnlineRecognizer(self.Module, configuration());
      self.postMessage({ type: 'pret' });
    } catch (erreur) {
      self.postMessage({ type: 'erreur', message: String(erreur) });
    }
  },
};

let reconnaisseur;
let flux;
/** Secondes entendues depuis le début de l'énoncé en cours. */
let duree = 0;

/** Au-delà, un énoncé se clôt à la première respiration : une réunion ne se tait jamais
    deux secondes, et rien n'y serait gardé avant la fin. */
const ENONCE_LONG_S = 60;
const RESPIRATION_S = 0.8;

function configuration() {
  return {
    featConfig: { sampleRate: FREQUENCE, featureDim: 80 },
    modelConfig: {
      transducer: { encoder: './encoder.onnx', decoder: './decoder.onnx', joiner: './joiner.onnx' },
      paraformer: { encoder: '', decoder: '' },
      zipformer2Ctc: { model: '' },
      nemoCtc: { model: '' },
      toneCtc: { model: '' },
      tokens: './tokens.txt',
      numThreads: 1,
      provider: 'cpu',
      debug: 0,
      modelType: '',
      modelingUnit: 'cjkchar',
      bpeVocab: '',
    },
    decodingMethod: 'greedy_search',
    maxActivePaths: 4,
    // Un énoncé se clôt après deux secondes de silence. En deçà on réfléchit encore, et
    // le moteur a besoin du début de la phrase pour bien entendre la suite. La limite de
    // longueur est écartée : elle couperait au milieu d'un mot.
    enableEndpoint: 1,
    rule1MinTrailingSilence: 4,
    rule2MinTrailingSilence: 2,
    rule3MinUtteranceLength: 100000,
    hotwordsFile: '',
    hotwordsScore: 1.5,
    ctcFstDecoderConfig: { graph: '', maxActive: 3000 },
    ruleFsts: '',
    ruleFars: '',
  };
}

function decoder() {
  while (reconnaisseur.isReady(flux)) reconnaisseur.decode(flux);
}

function finDEnonce() {
  if (reconnaisseur.isEndpoint(flux)) return true;
  if (duree < ENONCE_LONG_S) return false;
  const temps = reconnaisseur.getResult(flux).timestamps;
  return temps.length > 0 && duree - temps[temps.length - 1] >= RESPIRATION_S;
}

function enonce() {
  const r = reconnaisseur.getResult(flux);
  return r.tokens.length === 0
    ? null
    : { jetons: r.tokens, temps: r.timestamps, probabilites: r.ys_probs, debut: r.start_time ?? 0 };
}

self.onmessage = ({ data }) => {
  try {
    if (data.type === 'ouvrir') {
      flux?.free();
      flux = reconnaisseur.createStream();
      duree = 0;
      return;
    }
    if (data.type === 'son') {
      flux.acceptWaveform(FREQUENCE, data.echantillons);
      decoder();
      duree += data.echantillons.length / FREQUENCE;
      let clos = null;
      if (finDEnonce()) {
        clos = enonce();
        duree = 0;
        reconnaisseur.reset(flux);
      }
      const partiel = clos ? '' : reconnaisseur.getResult(flux).text.trim();
      self.postMessage({ type: 'recu', partiel, enonce: clos });
      return;
    }
    // Un peu de silence derrière le dernier mot : sans lui, le moteur l'attend encore.
    flux.acceptWaveform(FREQUENCE, new Float32Array(FREQUENCE));
    flux.inputFinished();
    decoder();
    self.postMessage({ type: 'recu', partiel: '', enonce: enonce() });
  } catch (erreur) {
    self.postMessage({ type: 'erreur', message: String(erreur) });
  }
};

importScripts('sherpa-api.js', 'sherpa.js');
