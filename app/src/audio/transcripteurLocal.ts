/**
 * Transcription embarquée : sherpa-onnx compilé en WebAssembly, modèle français Kroko,
 * entièrement sur l'appareil, sans réseau une fois le modèle en cache.
 *
 * Pourquoi pas la reconnaissance vocale du navigateur : `webkitSpeechRecognition` n'écoute
 * que le micro en direct, ne sait rien transcrire après coup, et sur Android passe par un
 * service tiers qui veut le micro pour lui seul. Ici on enregistre, on écrit l'audio en
 * base — la capture est déjà en sécurité — puis on le transcrit en arrière-plan.
 *
 * Pourquoi ce modèle plutôt que le précédent (Vosk, 40 Mo) : il ne comprenait pas de vraies
 * voix. Mesuré sur 40 enregistrements humains, il se trompait sur 18 % des mots au calme et
 * 43 % dans le bruit ; celui-ci sur 11 % et 17 %, dix fois plus vite, et il rend ponctuation
 * et majuscules (change `dictee-fiable`, décision 7).
 */

import type { PassageIncertain } from '../core/regles.ts';
import type { Correction } from '../stockage/depot.ts';
import { mettreEnForme, type MotEntendu, type RepereAudio } from './parole.ts';

/** La fréquence d'échantillonnage attendue par le modèle. */
const FREQUENCE = 16_000;

/** Un quart de seconde d'audio par message au Worker : assez pour l'efficacité, assez peu pour suivre. */
const TAILLE_MORCEAU = 4_000;

/**
 * Après ce délai sans transcription, le modèle est déchargé : il tient une part
 * notable de la mémoire d'un téléphone, et le recharger depuis le cache coûte deux
 * secondes, pas quarante mégaoctets.
 */
const REPOS_AVANT_DECHARGEMENT_MS = 90_000;

/** Ce que le navigateur doit offrir pour que le moteur puisse tourner. */
export function transcriptionLocaleDisponible(): boolean {
  return (
    typeof WebAssembly !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof OfflineAudioContext !== 'undefined'
  );
}

/**
 * Levée quand le navigateur ne peut pas faire tourner le moteur du tout. Distincte
 * d'une panne passagère (modèle injoignable) : celle-ci ne se réessaie pas.
 */
export class MoteurIndisponible extends Error {
  constructor() {
    super("Ce navigateur ne peut pas faire tourner la transcription embarquée.");
    this.name = 'MoteurIndisponible';
  }
}

/** Un énoncé tel que le moteur le rend : des morceaux de mots, leur heure, leur probabilité. */
export interface Enonce {
  jetons: string[];
  /** En secondes, depuis `debut`. */
  temps: number[];
  /** Logarithmes. */
  probabilites: number[];
  debut: number;
}

interface Reponse {
  type: 'pret' | 'recu' | 'erreur';
  partiel?: string;
  enonce?: Enonce | null;
  message?: string;
}

let moteurEnCours: Promise<Worker> | null = null;
let minuterieDechargement: ReturnType<typeof setTimeout> | undefined;

/**
 * Charge le moteur et son modèle, une fois. Un échec — modèle injoignable, mémoire
 * refusée — n'est pas mémorisé : le prochain appel réessaie.
 */
export function chargerModele(): Promise<Worker> {
  clearTimeout(minuterieDechargement);
  moteurEnCours ??= new Promise<Worker>((resoudre, rejeter) => {
    const ouvrier = new Worker('/moteur/v1/ouvrier.js');
    const abandonner = (message: string) => {
      ouvrier.terminate();
      moteurEnCours = null;
      rejeter(new Error(message));
    };
    ouvrier.onmessage = ({ data }: MessageEvent<Reponse>) => {
      if (data.type === 'pret') resoudre(ouvrier);
      else abandonner(data.message ?? 'le moteur vocal n’a pas démarré');
    };
    ouvrier.onerror = (e) => abandonner(e.message || 'le moteur vocal ne se charge pas');
  });
  return moteurEnCours;
}

/** Arrête le moteur et rend sa mémoire. */
function decharger(): void {
  clearTimeout(minuterieDechargement);
  void moteurEnCours?.then((ouvrier) => ouvrier.terminate()).catch(() => {});
  moteurEnCours = null;
}

/** Transcriptions en cours : le moteur ne se coupe pas sous elles. */
let enTravail = 0;

/** Rend la mémoire du moteur rapide, sauf s'il travaille. */
export function dechargerMoteur(): void {
  if (enTravail === 0) decharger();
}

/** Programme le déchargement du modèle après la période de repos. */
function programmerDechargement(): void {
  clearTimeout(minuterieDechargement);
  minuterieDechargement = setTimeout(decharger, REPOS_AVANT_DECHARGEMENT_MS);
}

/**
 * Remonte un enregistrement trop faible, sans toucher aux autres.
 *
 * Un téléphone posé sur la table, une voix basse : le moteur entend mal ce qui est loin
 * de l'intensité sur laquelle il a appris. Le gain est borné, pour ne pas faire un discours
 * du souffle d'une pièce vide.
 */
export function remonter(signal: Float32Array): Float32Array {
  let crete = 0;
  for (const v of signal) crete = Math.max(crete, Math.abs(v));
  if (crete === 0 || crete >= 0.3) return signal;
  const gain = Math.min(20, 0.7 / crete);
  return signal.map((v) => v * gain);
}

/** Ce qu'il faut ajouter à l'heure du dernier morceau d'un mot pour en trouver la fin. */
const FIN_DE_MOT_S = 0.2;

/**
 * Les mots d'un énoncé. Un morceau qui commence par une espace ouvre un mot.
 *
 * La confiance d'un mot est celle de son morceau le moins sûr : une syllabe devinée suffit
 * à en faire un autre mot.
 */
export function motsDe({ jetons, temps, probabilites, debut }: Enonce, decalage = 0): MotEntendu[] {
  const mots: MotEntendu[] = [];
  for (const [i, jeton] of jetons.entries()) {
    const heure = decalage + debut + (temps[i] ?? 0);
    const texte = jeton.replace(/[\u2019\u02bc]/g, "'");
    if (mots.length === 0 || texte.startsWith(' ')) {
      mots.push({ mot: '', confiance: 1, debut: heure, fin: heure + FIN_DE_MOT_S });
    }
    const mot = mots[mots.length - 1];
    mot.mot += texte.trim();
    // Un point rendu plus tard, une fois la phrase finie, n'allonge pas le mot.
    if (!/[\p{L}\p{N}]/u.test(texte)) continue;
    mot.fin = heure + FIN_DE_MOT_S;
    mot.confiance = Math.min(mot.confiance, Math.exp(probabilites[i] ?? 0));
  }
  return mots.filter((m) => m.mot !== '');
}

/**
 * Décode un enregistrement (webm/opus, ogg, wav…) en un signal mono à 16 kHz.
 *
 * Le décodage passe par un `OfflineAudioContext` calé sur 16 kHz : il rééchantillonne
 * lui-même. Le second contexte ne sert que si le navigateur a rendu autre chose que
 * demandé, ce qui arrive.
 */
export async function decoderEnSignal(blob: Blob): Promise<Float32Array> {
  const tampon = await blob.arrayBuffer();
  const contexte = new OfflineAudioContext(1, 1, FREQUENCE);
  const decode = await contexte.decodeAudioData(tampon);
  if (decode.sampleRate === FREQUENCE && decode.numberOfChannels === 1) {
    return decode.getChannelData(0);
  }
  const longueur = Math.max(1, Math.ceil(decode.duration * FREQUENCE));
  const reechantillonneur = new OfflineAudioContext(1, longueur, FREQUENCE);
  const source = reechantillonneur.createBufferSource();
  source.buffer = decode;
  source.connect(reechantillonneur.destination);
  source.start();
  return (await reechantillonneur.startRendering()).getChannelData(0);
}

/** Toutes les combien de secondes d'audio l'avancement d'une transcription est rendu. */
const PAS_D_AVANCEMENT_S = 120;

/** Messages au Worker en attente de réponse, au plus : dix secondes d'avance. */
const AVANCE_MAXIMALE = 40;

/** Où en est une transcription : de quoi la reprendre sans tout réentendre. */
export interface AvancementTranscription {
  /** Position, en secondes, jusqu'où l'audio a été entendu. */
  jusquaS: number;
  mots: MotEntendu[];
}

export interface OptionsTranscription {
  /** Des prénoms propres à l'utilisateur, à reconnaître en plus des plus courants. */
  noms?: readonly string[];
  /** Un avancement déjà acquis, à partir duquel reprendre. */
  reprise?: AvancementTranscription;
  /** Appelé de loin en loin, à une fin d'énoncé, pour que l'avancement soit gardé. */
  surAvancement?: (avancement: AvancementTranscription) => Promise<void>;
}

/** Ce qu'une transcription rend : le texte, et ce que le moteur a mal entendu. */
export interface Transcription {
  texte: string;
  /** Positions de caractères dans [texte], fusionnées quand elles se touchent. */
  passagesIncertains: PassageIncertain[];
  /** Le début de chaque phrase dans l'enregistrement. */
  reperes?: RepereAudio[];
  /** Les mots tels qu'entendus, pour une seconde écoute. */
  mots?: MotEntendu[];
}

/**
 * Transcrit un enregistrement. Rend un texte vide quand rien n'a été reconnu.
 *
 * Le Worker traite les messages dans l'ordre et répond à chacun. Attendre exactement autant
 * de réponses que de messages envoyés est ce qui dit, sans ambiguïté, que tout a été
 * entendu. La mise en phrases se fait ensuite, sur l'heure de chaque mot (`parole.ts`).
 *
 * `lexique` porte les corrections déjà faites à la main : elles sont appliquées aux mots
 * reconnus, de sorte qu'un terme corrigé une fois ressorte juste la fois suivante.
 */
export async function transcrireAudio(
  blob: Blob,
  surPartiel?: (texte: string) => void,
  lexique: Correction[] = [],
  { noms = [], reprise, surAvancement }: OptionsTranscription = {},
): Promise<Transcription> {
  if (!transcriptionLocaleDisponible()) throw new MoteurIndisponible();
  enTravail += 1;
  try {
    return await transcrireSignal(blob, surPartiel, lexique, noms, reprise, surAvancement);
  } finally {
    enTravail -= 1;
  }
}

async function transcrireSignal(
  blob: Blob,
  surPartiel: ((texte: string) => void) | undefined,
  lexique: Correction[],
  noms: readonly string[],
  reprise: OptionsTranscription['reprise'],
  surAvancement: OptionsTranscription['surAvancement'],
): Promise<Transcription> {
  const [moteur, signal] = await Promise.all([chargerModele(), decoderEnSignal(blob).then(remonter)]);
  const depart = Math.min(signal.length, Math.round((reprise?.jusquaS ?? 0) * FREQUENCE));
  const decalage = depart / FREQUENCE;
  try {
    const attendus = Math.ceil((signal.length - depart) / TAILLE_MORCEAU) + 1;
    let envoyes = 0;
    let recus = 0;
    let echec: Error | undefined;
    let reveiller: (() => void) | undefined;
    const phrases: string[] = [];
    /** Les mots reconnus, dans l'ordre, avec ce que le moteur pensait d'eux. */
    const mots: MotEntendu[] = [...(reprise?.mots ?? [])];
    if (mots.length > 0) phrases.push(mots.map((m) => m.mot).join(' '));
    let garde = decalage;
    let ecriture: Promise<void> = Promise.resolve();

    const compter = () => {
      recus += 1;
      reveiller?.();
    };
    /** Attend que le moteur ait répondu à tout sauf `reste` messages. */
    const attendre = async (reste: number) => {
      while (envoyes - recus > reste && !echec) {
        await new Promise<void>((resoudre) => {
          reveiller = resoudre;
        });
      }
      if (echec) throw echec;
    };

    moteur.onmessage = ({ data }: MessageEvent<Reponse>) => {
      if (data.type === 'erreur') {
        echec = new Error(data.message ?? 'erreur du moteur');
        reveiller?.();
        return;
      }
      compter();
      if (data.partiel) surPartiel?.([...phrases, data.partiel].join(' '));
      if (!data.enonce) return;
      const nouveaux = motsDe(data.enonce, decalage);
      mots.push(...nouveaux);
      phrases.push(nouveaux.map((m) => m.mot).join(' '));
      surPartiel?.(phrases.join(' '));
      // Une fin d'énoncé est le seul endroit où reprendre sans couper un mot.
      const jusquaS = Math.min(signal.length, depart + recus * TAILLE_MORCEAU) / FREQUENCE;
      if (surAvancement && recus < attendus && jusquaS - garde >= PAS_D_AVANCEMENT_S) {
        garde = jusquaS;
        const avancement = { jusquaS, mots: [...mots] };
        // Un avancement qui ne s'écrit pas ne coûte que du temps à la reprise.
        ecriture = ecriture.then(() => surAvancement(avancement)).catch(() => {});
      }
    };
    moteur.onerror = (e) => {
      echec = new Error(e.message || 'erreur du moteur');
      reveiller?.();
    };
    moteur.postMessage({ type: 'ouvrir' });

    for (let debut = depart; debut < signal.length; debut += TAILLE_MORCEAU) {
      // Le moteur va moins vite que l'envoi : sans attente, l'heure entière d'une réunion
      // serait recopiée d'un coup dans la mémoire du téléphone.
      await attendre(AVANCE_MAXIMALE);
      envoyes += 1;
      // `slice` copie : le tampon d'origine reste lisible après le transfert au Worker.
      moteur.postMessage({ type: 'son', echantillons: signal.slice(debut, debut + TAILLE_MORCEAU) });
    }
    envoyes += 1;
    moteur.postMessage({ type: 'fin' });
    await attendre(0);
    await ecriture;

    programmerDechargement();
    return { ...mettreEnForme(mots, lexique, noms), mots };
  } catch (erreur) {
    // Un moteur qui a échoué ne resservira pas : le suivant repart d'une mémoire neuve.
    decharger();
    throw erreur;
  }
}
