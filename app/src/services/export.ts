/**
 * L'export intégral : les données de l'utilisateur, lisibles sans ZeNote.
 *
 * Le critère de réussite n'est pas « l'application sait se relire » mais « quelqu'un
 * qui ouvre ce fichier sans ZeNote comprend ce qu'il lit ». Le document produit porte
 * donc, avant les données : sa version de format, sa date, un mode d'emploi en clair
 * et un dictionnaire de ses propres champs.
 *
 * Ce module ne fait que composer : il lit par le dépôt, n'écrit rien, et ne décide
 * d'aucune règle métier.
 */

import { aujourdhui } from './pipeline.ts';
import {
  lireRecherches,
  lireReglages,
  listerCaptures,
  listerElements,
  type AgendaDeCapture,
  type Capture,
  type ElementStocke,
  type RechercheRetenue,
  type NoteDeReprise,
  type Reglages,
} from '../stockage/depot.ts';

/** Nom du format, écrit dans le fichier : de quoi le reconnaître sans contexte. */
export const FORMAT_EXPORT = 'zenote-export';

/**
 * Version du format d'export. À incrémenter dès qu'un champ change de sens ou
 * disparaît : un export vieux de deux ans doit rester interprétable.
 */
export const VERSION_FORMAT_EXPORT = 1;

/**
 * L'audio n'est PAS placé dans ce fichier, et le fichier le dit lui-même.
 *
 * Le seul autre choix serait le base64. Il gonfle les octets d'un tiers, et quelques
 * minutes dictées suffisent à produire un fichier de plusieurs mégaoctets qu'aucun
 * éditeur de texte n'ouvre confortablement : illisible, donc contraire au seul critère
 * qui compte ici. Pire, le repli « afficher le JSON et le copier » — celui qui sauve
 * l'export quand le téléchargement est bloqué — deviendrait inutilisable au moment
 * précis où on en a besoin.
 *
 * Le son reste donc sur l'appareil. En contrepartie, l'export garde la trace exacte de
 * ce qu'il n'emporte pas (présence, taille, type) pour que personne ne croie tenir un
 * export complet. Une archive qui embarque vraiment les fichiers audio est un autre
 * format — un ZIP, un fichier par capture — et reste à faire.
 */
export interface AudioNonInclus {
  /** Toujours faux : le son n'est jamais placé dans ce fichier. */
  inclus: false;
  /** Vrai si un enregistrement existe bien, sur l'appareil, pour cette capture. */
  presentSurLAppareil: boolean;
  octets: number | null;
  typeMime: string | null;
}

/** Ce que l'export dit de l'audio, tout en haut, avant les données. */
export interface ResumeAudio {
  inclus: false;
  capturesAvecAudio: number;
  octetsNonInclus: number;
  explication: string;
}

/** Une capture telle qu'exportée : la capture stockée, moins le son, plus sa trace. */
export interface CaptureExportee {
  id: string;
  creeLe: string;
  source: Capture['source'];
  texte: string;
  etatTranscription: Capture['etatTranscription'];
  dureeMs: number | null;
  incomplete: boolean;
  analysee: boolean;
  essaisTranscription: number;
  /** `false` si l'utilisateur a demandé de garder cette capture sur l'appareil. */
  transmissible: boolean;
  /** Le marquage d'une note de reprise, ou `null` pour une capture ordinaire. */
  reprise: NoteDeReprise | null;
  /** La réunion à laquelle la capture se rattache, ou `null`. */
  agenda: AgendaDeCapture | null;
  audio: AudioNonInclus;
}

export interface ExportZeNote {
  format: typeof FORMAT_EXPORT;
  versionFormat: number;
  /** Horodatage ISO de l'export lui-même. */
  exporteLe: string;
  lisezMoi: string[];
  totaux: { captures: number; elements: number };
  audio: ResumeAudio;
  champs: {
    captures: Record<string, string>;
    elements: Record<string, string>;
    recherches: Record<string, string>;
  };
  reglages: Reglages;
  captures: CaptureExportee[];
  elements: ElementStocke[];
  /** Les questions retenues par la recherche, de la plus récente à la plus ancienne. */
  recherches: RechercheRetenue[];
}

/** Le mode d'emploi, en français, dans le fichier. Il ne suppose rien de connu. */
const LISEZ_MOI: string[] = [
  'Ceci est un export de ZeNote, une application de capture et de revue de notes.',
  'Le fichier est du JSON : n’importe quel éditeur de texte, tableur ou script le lit.',
  'Deux listes portent les données. « captures » contient les notes telles qu’elles ont ' +
    'été dictées ou écrites : c’est la source, elle n’est jamais modifiée. « elements » ' +
    'contient ce que l’analyse en a tiré — tâches, engagements, informations.',
  'Le lien entre les deux est la traçabilité, et c’est le cœur de cet export : chaque ' +
    'élément porte « captureId », l’identifiant de la capture dont il vient, ainsi que ' +
    '« debutCar » et « finCar », les positions du passage exact dans le texte de cette ' +
    'capture. Pour retrouver la phrase d’origine d’un élément : prendre la capture dont ' +
    'l’« id » vaut son « captureId », puis en découper le « texte » entre ces deux ' +
    'positions (indices de caractères, début inclus, fin exclue).',
  'L’objet « champs » ci-dessous décrit chaque champ des deux listes, un par un.',
  'L’audio des captures dictées n’est PAS dans ce fichier ; l’objet « audio » dit ' +
    'précisément ce qui manque et pourquoi.',
  'La liste « recherches » garde les dernières questions posées à la recherche, de la ' +
    'plus récente à la plus ancienne ; l’objet « champs » en décrit les champs.',
  'L’agenda importé n’est PAS dans ce fichier non plus : c’est une copie d’un agenda que ' +
    'vous tenez ailleurs, et il se réimporte depuis sa source. Seul le rattachement d’une ' +
    'capture à une réunion y figure, dans le champ « agenda » de la capture.',
  'Toutes les dates sont au format ISO 8601. Les horodatages sont en temps universel ' +
    '(UTC, suffixe Z) ; les échéances sont des jours, sans heure.',
];

const CHAMPS_CAPTURES: Record<string, string> = {
  id: 'Identifiant de la capture. C’est lui que les éléments citent dans « captureId ».',
  creeLe: 'Date et heure de la capture (ISO 8601, UTC).',
  source: 'VOCALE si la note a été dictée, ECRITE si elle a été tapée.',
  texte:
    'La transcription ou la saisie, brute, non reformulée. Les positions « debutCar » et ' +
    '« finCar » des éléments s’y réfèrent.',
  etatTranscription:
    'OK : texte obtenu. ABSENTE : audio en attente de transcription. EN_COURS : transcription ' +
    'en cours au moment de l’export. INDISPONIBLE : ce navigateur ne pouvait pas faire tourner ' +
    'le moteur embarqué. ECHEC : le moteur n’a rien reconnu — l’audio a malgré tout été conservé.',
  dureeMs: 'Durée de l’enregistrement en millisecondes, ou null si la note a été écrite.',
  incomplete: 'Vrai si l’application s’est arrêtée pendant l’enregistrement.',
  analysee: 'Vrai si l’analyse a déjà produit les éléments de cette capture.',
  essaisTranscription:
    'Combien de fois le moteur embarqué a été mené à son terme sur cet audio. Zéro : pas ' +
    'encore tenté, la file s’en charge.',
  agenda:
    'La réunion de l’agenda à laquelle la capture se rattache — faite pendant, juste après, ' +
    'ou déposée avant (« depose » vrai) —, avec son titre et ses participants ; null sinon.',
  transmissible:
    'Faux si l’utilisateur a demandé que cette capture ne soit jamais envoyée à une ' +
    'analyse distante. Vrai sinon — ce qui n’implique pas qu’elle l’ait été : cela dépend ' +
    'aussi du réglage « analyseDistante ».',
  reprise:
    'Non nul si la capture est une note de reprise (« Je m’arrête là »), posée avant un ' +
    'décrochage pour retrouver où l’on en était. « poseeLe » est l’instant de la pose ' +
    '(ISO 8601, UTC), « reprisLe » celui du geste « C’est reparti », ou null tant que la ' +
    'note attend. Une note de reprise n’a produit aucun élément, sauf si l’utilisateur l’a ' +
    'gardée pour la Revue — le marquage disparaît alors. Nul pour toute autre capture.',
  audio:
    'Ce que devient le son : « inclus » vaut toujours faux dans ce format. ' +
    '« presentSurLAppareil » dit si un enregistrement existe bien, « octets » sa taille et ' +
    '« typeMime » son format.',
};

const CHAMPS_ELEMENTS: Record<string, string> = {
  id: 'Identifiant de l’élément.',
  captureId: 'Identifiant de la capture d’origine — le lien de traçabilité.',
  type:
    'TACHE, ENGAGEMENT (pris envers quelqu’un), ATTENTE (attendu de quelqu’un), ' +
    'INFORMATION, DECISION ou IDEE.',
  texte: 'L’énoncé de l’élément, tel qu’il est présenté à l’utilisateur.',
  debutCar: 'Position du premier caractère du passage source dans « captures[].texte ».',
  finCar: 'Position de fin du passage source (exclue).',
  debutMs: 'Début du passage dans l’audio, en millisecondes, si connu.',
  finMs: 'Fin du passage dans l’audio, en millisecondes, si connue.',
  echeance: 'Jour d’échéance déduit ou corrigé (AAAA-MM-JJ), ou null.',
  heure: 'L’heure dite pour ce jour-là (HH:MM), ou absente.',
  echeanceConfiance: 'Confiance de la déduction d’échéance, de 0 à 1. 1 = fixée à la main.',
  echeanceIndice: 'En clair, ce qui a fait déduire cette échéance.',
  poids: 'FAIBLE, MOYEN ou FORT : ce que coûte de ne pas le faire.',
  poidsConfiance: 'Confiance de la déduction de poids, de 0 à 1. 1 = fixé à la main.',
  poidsIndice: 'En clair, ce qui a fait déduire ce poids.',
  interlocuteur: 'La personne concernée, si elle a été reconnue.',
  interlocuteurConfiance: 'Confiance de la reconnaissance de l’interlocuteur, de 0 à 1.',
  sphere: 'PROFESSIONNEL ou PERSONNEL, si la distinction a été faite.',
  duree:
    'COURTE (quelques minutes), MOYENNE (une vingtaine) ou LONGUE (une heure ou plus) : le ' +
    'temps que l’élément demande, ou null s’il est inconnu.',
  dureeConfiance: 'Confiance de la durée, de 0 à 1. 1 = fixée à la main.',
  dureeIndice: 'En clair, ce qui a fait estimer cette durée.',
  typeConfiance:
    'Confiance du type retenu, de 0 à 1. Mesurée si l’analyse est distante ; posée selon la ' +
    'règle qui a tranché si elle est locale. 1 = fixé à la main. Absent sur les éléments ' +
    'antérieurs à ce champ.',
  sphereConfiance: 'Confiance de la sphère, de 0 à 1, ou null si elle n’a pas été chiffrée.',
  origineAnalyse:
    'Qui a produit la déduction : « moteur » vaut LOCAL (analyse sur l’appareil) ou TYPESAFE ' +
    '(service distant, qui ne juge que le type et la sphère), « modele » le modèle distant ' +
    'utilisé, ou null. Absent sur les éléments antérieurs à ce champ.',
  planDeclencheur: 'Le déclencheur choisi : « quand X », plutôt qu’une heure.',
  planAction:
    'L’action à faire à ce déclencheur : le premier geste noté par l’utilisateur (deux ' +
    'minutes, dans ses mots), ou le texte de l’élément s’il n’en a pas noté.',
  gestesFaits:
    'Les premiers gestes que l’utilisateur a marqués faits, dans l’ordre. La tâche, elle, ' +
    'n’est close que par « faitLe ».',
  verdict:
    'EN_ATTENTE : pas encore passé en Revue. ACCEPTE : retenu. UN_JOUR : gardé sans date. ' +
    'REJETE : écarté par l’utilisateur.',
  rangeLe: 'Le moment où le tri automatique a rangé l’élément sans demander, ou absent.',
  triRefuse: 'Vrai si l’utilisateur a dit « Pas juste » à ce rangement.',
  corrigeParHumain: 'Vrai si l’utilisateur a corrigé cet élément à la main.',
  faitLe: 'Date et heure auxquelles l’élément a été marqué fait, ou absent s’il ne l’est pas.',
  omissionLevee:
    'Vrai si l’utilisateur a lu la phrase entière d’un élément qui avait perdu une négation ' +
    'au découpage, et l’a gardé tel quel. Absent sinon.',
};

const CHAMPS_RECHERCHES: Record<string, string> = {
  requete: 'La question, telle qu’elle a été tapée la dernière fois.',
  mode: 'MOTS si elle a été posée par mots ou par moment, PERSONNE si elle l’a été par personne.',
  derniereFois: 'Date et heure de la dernière fois que la question a été posée (ISO 8601, UTC).',
  fois: 'Combien de fois la question a été posée.',
};

/** Ce que l'export dit du son qu'il n'emporte pas. */
function resumerAudio(captures: Capture[]): ResumeAudio {
  const avecAudio = captures.filter((c) => c.aAudio);
  return {
    inclus: false,
    capturesAvecAudio: avecAudio.length,
    octetsNonInclus: avecAudio.reduce((total, c) => total + (c.audioOctets ?? 0), 0),
    explication:
      'Les enregistrements audio ne sont pas dans ce fichier : encodés en texte, ils le ' +
      'rendraient illisible pour un humain, ce qui est justement ce que cet export cherche ' +
      'à éviter. Ils restent sur l’appareil, dans l’application. Chaque capture indique ' +
      'ci-dessous si un enregistrement existe et quelle taille il fait.',
  };
}

function exporterCapture(capture: Capture): CaptureExportee {
  return {
    id: capture.id,
    creeLe: capture.creeLe,
    source: capture.source,
    texte: capture.texte,
    etatTranscription: capture.etatTranscription,
    dureeMs: capture.dureeMs,
    incomplete: capture.incomplete,
    analysee: capture.analysee,
    essaisTranscription: capture.essaisTranscription ?? 0,
    transmissible: capture.transmissible !== false,
    reprise: capture.reprise
      ? { poseeLe: capture.reprise.poseeLe, reprisLe: capture.reprise.reprisLe ?? null }
      : null,
    agenda: capture.agenda ?? null,
    audio: {
      inclus: false,
      presentSurLAppareil: capture.aAudio,
      octets: capture.audioOctets,
      typeMime: capture.audioType,
    },
  };
}

/**
 * Construit le document d'export à partir de tout ce que contient le dépôt.
 *
 * Un export vide reste un document complet : en-tête, mode d'emploi et dictionnaire
 * sont toujours là, seules les listes sont vides. C'est ce qui permet de relire le
 * format sans avoir besoin de données.
 */
export async function construireExport(maintenant: Date = new Date()): Promise<ExportZeNote> {
  const [captures, elements, reglages, recherches] = await Promise.all([
    listerCaptures(),
    listerElements(),
    lireReglages(),
    lireRecherches(),
  ]);

  // Les éléments sont regroupés par capture puis remis dans l'ordre du texte source :
  // l'export se lit alors dans l'ordre où les choses ont été dites.
  const ordonnes = [...elements].sort(
    (a, b) => a.captureId.localeCompare(b.captureId) || a.debutCar - b.debutCar,
  );

  return {
    format: FORMAT_EXPORT,
    versionFormat: VERSION_FORMAT_EXPORT,
    exporteLe: maintenant.toISOString(),
    lisezMoi: LISEZ_MOI,
    totaux: { captures: captures.length, elements: ordonnes.length },
    audio: resumerAudio(captures),
    champs: { captures: CHAMPS_CAPTURES, elements: CHAMPS_ELEMENTS, recherches: CHAMPS_RECHERCHES },
    reglages,
    captures: captures.map(exporterCapture),
    elements: ordonnes,
    recherches,
  };
}

/** Met le document en JSON indenté : il est fait pour être lu à l'œil, pas seulement parsé. */
export function serialiser(documentExport: ExportZeNote): string {
  return `${JSON.stringify(documentExport, null, 2)}\n`;
}

/** Raccourci : construit puis sérialise. */
export async function exporterJson(maintenant: Date = new Date()): Promise<string> {
  return serialiser(await construireExport(maintenant));
}

export function nomFichierExport(maintenant: Date = new Date()): string {
  return `zenote-export-${aujourdhui(maintenant)}.json`;
}

/**
 * Propose le fichier au téléchargement par `<a download>`.
 *
 * Rend `false` quand l'environnement ne permet même pas de l'essayer. Attention : un
 * `true` ne prouve PAS que le fichier est arrivé — certains contextes d'affichage
 * bloquent le téléchargement sans rien dire, et rien dans la page ne permet de le
 * savoir. C'est exactement pour cela que l'écran affiche toujours le repli copiable,
 * sans attendre de savoir si le téléchargement a marché.
 */
export function proposerTelechargement(contenu: string, nomFichier: string): boolean {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  let adresse: string | null = null;
  try {
    adresse = URL.createObjectURL(new Blob([contenu], { type: 'application/json;charset=utf-8' }));
    const lien = document.createElement('a');
    lien.href = adresse;
    lien.download = nomFichier;
    lien.rel = 'noopener';
    lien.hidden = true;
    document.body.append(lien);
    lien.click();
    lien.remove();
    return true;
  } catch {
    return false;
  } finally {
    // L'URL doit survivre au clic ; on la rend ensuite plutôt que de fuir la mémoire.
    const aLiberer = adresse;
    if (aLiberer) setTimeout(() => URL.revokeObjectURL(aLiberer), 30_000);
  }
}

/**
 * Copie dans le presse-papiers. Rend `false` si le navigateur ne le permet pas — et
 * l'écran dit alors de sélectionner le texte à la main, ce qui marche toujours.
 */
export async function copierDansPressePapier(
  texte: string,
  presse: { writeText(t: string): Promise<void> } | undefined = globalThis.navigator?.clipboard,
): Promise<boolean> {
  if (!presse || typeof presse.writeText !== 'function') return false;
  try {
    await presse.writeText(texte);
    return true;
  } catch {
    return false;
  }
}
