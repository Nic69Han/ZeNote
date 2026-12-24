/**
 * Transcription embarquée : Vosk (Kaldi compilé en WebAssembly), modèle français,
 * entièrement sur l'appareil, sans réseau une fois le modèle en cache.
 *
 * Pourquoi ce moteur plutôt que celui du navigateur. La reconnaissance vocale de
 * Chrome (`webkitSpeechRecognition`) n'écoute que le micro en direct, ne sait rien
 * transcrire après coup, et sur Android passe par un service tiers qui veut le micro
 * pour lui seul — pendant qu'on enregistre, il n'entend rien. Résultat mesuré chez
 * l'utilisateur : un bouton qui ne fait rien, aucune transcription, rien en Revue.
 *
 * Ici la chaîne est différente et ne dépend plus de personne : on enregistre l'audio,
 * on l'écrit en base — la capture est déjà en sécurité — puis on le transcrit à
 * partir du fichier, en arrière-plan, dans un Worker. La qualité du petit modèle est
 * moindre que celle du service de Chrome ; sa fiabilité est totale, et l'audio reste
 * là pour corriger.
 */

import type { Model } from 'vosk-browser';
import type { PassageIncertain } from '../core/regles.ts';
import type { Correction } from '../stockage/depot.ts';
import { mettreEnForme, type MotEntendu, type RepereAudio } from './parole.ts';

/** Le modèle français, servi avec l'application et mis en cache au premier usage. */
export const ADRESSE_MODELE = '/modeles/vosk-fr-0.22.tar.gz';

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

let modeleEnCours: Promise<Model> | null = null;
let minuterieDechargement: ReturnType<typeof setTimeout> | undefined;

/**
 * Charge le modèle, une fois. Un échec — modèle injoignable, mémoire refusée —
 * n'est pas mémorisé : le prochain appel réessaie.
 */
export function chargerModele(): Promise<Model> {
  clearTimeout(minuterieDechargement);
  modeleEnCours ??= import('vosk-browser')
    // Niveau -1 : avertissements et erreurs seulement. Les journaux d'information du
    // moteur sont bavards et n'apprennent rien à l'utilisateur.
    .then(({ createModel }) => createModel(ADRESSE_MODELE, -1))
    .catch((erreur: unknown) => {
      modeleEnCours = null;
      throw erreur;
    });
  return modeleEnCours;
}

/** Programme le déchargement du modèle après la période de repos. */
function programmerDechargement(): void {
  clearTimeout(minuterieDechargement);
  minuterieDechargement = setTimeout(() => {
    void modeleEnCours?.then((modele) => modele.terminate()).catch(() => {});
    modeleEnCours = null;
  }, REPOS_AVANT_DECHARGEMENT_MS);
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
}

/**
 * Transcrit un enregistrement. Rend un texte vide quand rien n'a été reconnu.
 *
 * Le Worker traite les messages dans l'ordre et répond à chacun — un résultat ou un
 * partiel par morceau, puis un résultat final. Attendre exactement autant de
 * réponses que de messages envoyés est ce qui dit, sans ambiguïté, que tout a été
 * entendu. La mise en phrases se fait ensuite, sur l'heure de chaque mot (`parole.ts`).
 *
 * `lexique` porte les corrections déjà faites à la main : elles sont appliquées aux
 * mots reconnus, de sorte qu'un terme corrigé une fois ressorte juste la fois
 * suivante.
 *
 * Le texte est reconstruit mot à mot plutôt que repris du champ `text` du moteur :
 * c'est ce qui permet de savoir où chaque mot commence, donc de désigner exactement
 * les passages mal entendus.
 */
export async function transcrireAudio(
  blob: Blob,
  surPartiel?: (texte: string) => void,
  lexique: Correction[] = [],
  { noms = [], reprise, surAvancement }: OptionsTranscription = {},
): Promise<Transcription> {
  if (!transcriptionLocaleDisponible()) throw new MoteurIndisponible();
  const [modele, signal] = await Promise.all([chargerModele(), decoderEnSignal(blob)]);
  const depart = Math.min(signal.length, Math.round((reprise?.jusquaS ?? 0) * FREQUENCE));
  const decalage = depart / FREQUENCE;
  const reconnaisseur = new modele.KaldiRecognizer(FREQUENCE);
  try {
    // Sans ça, le moteur ne rend que le texte : ni découpe en mots, ni confiance, ni temps.
    reconnaisseur.setWords(true);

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

    reconnaisseur.on('result', (message) => {
      const rendu = (message as {
        result?: { text?: string; result?: { word: string; conf: number; start: number; end: number }[] };
      }).result;
      const texte = rendu?.text?.trim();
      compter();
      if (!texte) return;
      phrases.push(texte);
      for (const { word, conf, start, end } of rendu?.result ?? []) {
        mots.push({ mot: word, confiance: conf, debut: start + decalage, fin: end + decalage });
      }
      surPartiel?.(phrases.join(' '));
      // Une fin d'énoncé est le seul endroit où reprendre sans couper un mot.
      const jusquaS = Math.min(signal.length, depart + recus * TAILLE_MORCEAU) / FREQUENCE;
      if (surAvancement && recus < attendus && jusquaS - garde >= PAS_D_AVANCEMENT_S) {
        garde = jusquaS;
        const avancement = { jusquaS, mots: [...mots] };
        // Un avancement qui ne s'écrit pas ne coûte que du temps à la reprise.
        ecriture = ecriture.then(() => surAvancement(avancement)).catch(() => {});
      }
    });
    reconnaisseur.on('partialresult', (message) => {
      const partiel = (message as { result?: { partial?: string } }).result?.partial?.trim();
      if (partiel) surPartiel?.([...phrases, partiel].join(' '));
      compter();
    });
    reconnaisseur.on('error', (message) => {
      echec = new Error((message as { error?: string }).error ?? 'erreur du moteur');
      reveiller?.();
    });

    for (let debut = depart; debut < signal.length; debut += TAILLE_MORCEAU) {
      // Le moteur va moins vite que l'envoi : sans attente, l'heure entière d'une réunion
      // serait recopiée d'un coup dans la mémoire du téléphone.
      await attendre(AVANCE_MAXIMALE);
      envoyes += 1;
      // `slice` copie : le tampon d'origine reste lisible après le transfert au Worker.
      reconnaisseur.acceptWaveformFloat(signal.slice(debut, debut + TAILLE_MORCEAU), FREQUENCE);
    }
    envoyes += 1;
    reconnaisseur.retrieveFinalResult();
    await attendre(0);
    await ecriture;

    // Le moteur peut rendre du texte sans découpe en mots (selon le modèle) : on
    // rend alors le texte tel quel, sans prétendre savoir où était le doute.
    if (mots.length === 0) {
      return { texte: phrases.join(' ').replace(/\s+/g, ' ').trim(), passagesIncertains: [] };
    }
    return mettreEnForme(mots, lexique, noms);
  } finally {
    reconnaisseur.remove();
    programmerDechargement();
  }
}
