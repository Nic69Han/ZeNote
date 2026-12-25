/**
 * Le Worker de la relecture précise : un morceau de son, un texte.
 *
 * Reçoit { echantillons }. Rend { type: 'pret' } une fois, puis { type: 'texte', texte } par
 * morceau, ou { type: 'erreur', message }. Le modèle est gardé par le navigateur : il ne se
 * télécharge qu'une fois.
 */
/* global OfflineRecognizer */

const MODELE = '/modeles/precis-v1/';
const RESERVE = 'zenote-modele-precis-v1';
let reconnaisseur;

const echouer = (erreur) => self.postMessage({ type: 'erreur', message: String(erreur) });

async function prendre(adresse) {
  const reserve = await caches.open(RESERVE);
  const gardee = await reserve.match(adresse);
  if (gardee) return gardee;
  const reponse = await fetch(adresse);
  if (!reponse.ok || /text\/html/.test(reponse.headers.get('content-type') ?? '')) throw new Error('modèle absent');
  await reserve.put(adresse, reponse.clone());
  return reponse;
}

async function charger() {
  const liste = await (await prendre(`${MODELE}liste.json`)).json();
  const fichiers = {};
  for (const { nom, octets, parts } of liste) {
    const entier = new Uint8Array(octets);
    let position = 0;
    // Une part à la fois : en charger cinq d'un coup doublerait la mémoire demandée.
    for (const part of parts) {
      const morceau = new Uint8Array(await (await prendre(MODELE + part)).arrayBuffer());
      entier.set(morceau, position);
      position += morceau.length;
    }
    if (position !== octets) {
      await caches.delete(RESERVE);
      throw new Error('modèle incomplet');
    }
    fichiers[nom] = entier;
  }

  self.Module = {
    locateFile: (chemin) => `/moteur/precis-v1/${chemin.endsWith('.data') ? 'vide.data' : chemin}`,
    print() {},
    printErr() {},
    setStatus() {},
    onAbort: echouer,
    preRun: [
      () => {
        for (const nom in fichiers) self.Module.FS_createDataFile('/', nom, fichiers[nom], true, false, true);
      },
    ],
    onRuntimeInitialized() {
      try {
        reconnaisseur = new OfflineRecognizer(
          {
            featConfig: { sampleRate: 16000, featureDim: 80 },
            modelConfig: {
              canary: {
                encoder: './encoder.int8.onnx',
                decoder: './decoder.int8.onnx',
                srcLang: 'fr',
                tgtLang: 'fr',
                usePnc: 1,
              },
              tokens: './tokens.txt',
              numThreads: 1,
              provider: 'cpu',
              debug: 0,
              modelType: '',
            },
            decodingMethod: 'greedy_search',
          },
          self.Module,
        );
        // Le moteur a sa propre copie : celle-ci ne sert plus.
        for (const nom in fichiers) {
          self.Module.FS_unlink(`/${nom}`);
          delete fichiers[nom];
        }
        self.postMessage({ type: 'pret' });
      } catch (erreur) {
        echouer(erreur);
      }
    },
  };
  importScripts('sherpa-api.js', 'sherpa.js');
}

self.onmessage = ({ data }) => {
  try {
    const flux = reconnaisseur.createStream();
    flux.acceptWaveform(16000, data.echantillons);
    reconnaisseur.decode(flux);
    const { text } = reconnaisseur.getResult(flux);
    flux.free();
    self.postMessage({ type: 'texte', texte: text.trim() });
  } catch (erreur) {
    echouer(erreur);
  }
};

charger().catch(echouer);
