/**
 * L'analyse d'une capture transcrite.
 *
 * PROVISOIRE — analyseur local, destiné à être remplacé par un appel à un modèle.
 * Il est volontairement simple et honnête : il ne devine que ce qu'il peut justifier,
 * il porte une confiance basse quand il devine, et **tout élément produit cite un
 * passage réellement présent dans le texte** — garanti par le passage systématique
 * par `filtrerAncrage`, la règle d'ancrage du cœur.
 */

import type { ElementJson } from '../core/regles.ts';
import { filtrerAncrageObjets, type PassageIncertain } from '../core/regles.ts';
import { normaliser, repererEcheance } from './dates.ts';
import type { RepereAudio } from '../audio/parole.ts';
import { actionEnTete } from './formes.ts';
import { decouper, type Passage } from './segments.ts';
import {
  AMORCES_ATTENTE,
  AMORCES_DECISION,
  AMORCES_ENGAGEMENT,
  MOTIF_ENGAGEMENT_ADRESSE,
  MOTIF_ENGAGEMENT_PRONOM,
  FORMULES_SANS_SUITE,
  MOTIF_ATTENTE_ENTENDUE,
  MOTIF_JE_M_EN_CHARGE,
  MOTIF_LIEU,
  MOTIF_PERSONNE_DIRECTE,
  MOTIF_RESPONSABLE_SUJET,
  AMORCES_IDEE,
  AMORCES_TACHE,
  INDICES_FAIBLE,
  INDICES_FORT,
  INDICES_PERSONNEL,
  INDICES_PROFESSIONNEL,
  NON_PRENOMS,
  VERBES_ACTION,
} from './lexique.ts';

export interface ResultatAnalyse {
  elements: ElementJson[];
  /** Ce que l'ancrage a refusé, avec sa raison : traçable plutôt que disparu. */
  ecartes: { texte: string; raison: string }[];
}

const VERBES_NORMALISES = VERBES_ACTION.map(normaliser);

/** Identifiant stable et lisible, sans dépendance externe. */
export function identifiant(prefixe: string): string {
  const alea =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefixe}-${Date.now().toString(36)}-${alea}`;
}

function contientUn(texteNormalise: string, amorces: string[]): boolean {
  return amorces.some((a) => texteNormalise.includes(normaliser(a)));
}

/**
 * Le type d'un passage. L'ordre des tests compte : une attente et une décision se
 * reconnaissent à une amorce explicite, une tâche seulement à défaut.
 */
export function typerPassage(passage: string): ElementJson['type'] {
  return typerPassageAvecConfiance(passage).type;
}

/**
 * Confiance d'une amorce explicite ou d'un motif de promesse adressée : la règle a
 * reconnu une forme, pas deviné.
 */
const CONFIANCE_AMORCE = 0.8;
/** Confiance d'un verbe d'action repéré sans amorce : une tâche par défaut. */
const CONFIANCE_VERBE = 0.6;
/** Confiance du repli sur `INFORMATION`, quand aucune règle n'a tranché. */
const CONFIANCE_DEFAUT = 0.5;

/**
 * Le type d'un passage, avec la confiance de la règle qui l'a décidé.
 *
 * Ces confiances sont posées à la main, pas mesurées : elles disent quelle règle a
 * tranché, pour que l'évaluation de la change `analyse-typesafe` puisse comparer
 * cet analyseur au service distant, règle par règle.
 */
export function typerPassageAvecConfiance(passage: string): {
  type: ElementJson['type'];
  confiance: number;
} {
  const t = normaliser(passage);
  const amorce = (type: ElementJson['type']) => ({ type, confiance: CONFIANCE_AMORCE });

  if (contientUn(t, AMORCES_ATTENTE) || MOTIF_ATTENTE_ENTENDUE.test(t)) return amorce('ATTENTE');
  if (contientUn(t, AMORCES_DECISION)) return amorce('DECISION');
  if (contientUn(t, AMORCES_ENGAGEMENT)) return amorce('ENGAGEMENT');
  // Une promesse faite à quelqu'un de nommé : le nom s'intercale, et aucune amorce
  // fixe ne l'attrape. Sans cette règle la phrase finit en simple information.
  if (MOTIF_ENGAGEMENT_ADRESSE.test(t) || MOTIF_ENGAGEMENT_PRONOM.test(t)) return amorce('ENGAGEMENT');
  if (contientUn(t, AMORCES_IDEE)) return amorce('IDEE');
  if (contientUn(t, AMORCES_TACHE)) return amorce('TACHE');

  // Verbe d'action à l'infinitif ou conjugué en première personne du futur proche.
  const mots = t.split(/[^a-z']+/);
  const verbe =
    mots.some((mot) => VERBES_NORMALISES.includes(mot)) ||
    actionEnTete(passage.split(/[^\p{L}'\u2019-]+/u).filter(Boolean)) !== null;
  const premierePersonne = /\b(je dois|je vais|il faut que je|faudra que je)\b/.test(t);
  if (verbe || premierePersonne) {
    // Une promesse adressée à quelqu'un est un engagement, pas une simple tâche.
    if (premierePersonne && /\b(a|pour|aupres de)\s+[a-z]/.test(t) && /\b(rendre|renvoyer|livrer|repondre|envoyer)\b/.test(t)) {
      return { type: 'ENGAGEMENT', confiance: CONFIANCE_VERBE };
    }
    return { type: 'TACHE', confiance: CONFIANCE_VERBE };
  }
  if (MOTIF_JE_M_EN_CHARGE.test(t)) return { type: 'ENGAGEMENT', confiance: CONFIANCE_VERBE };

  return { type: 'INFORMATION', confiance: CONFIANCE_DEFAUT };
}

/** Des verbes qui disent un geste de quelques minutes. */
const RACINES_COURTES = ['envoy', 'envoi', 'repond', 'confirm', 'valid', 'transmet', 'reserv', 'appel', 'rappel', 'relanc'];
/** Des verbes qui disent une heure ou plus de travail. */
const RACINES_LONGUES = ['prepar', 'redig', 'analys', 'concev', 'concoi', 'relir', 'relis', 'ecrir', 'ecriv'];

const NOMBRES: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, dix: 10, quinze: 15, vingt: 20, trente: 30,
  quarante: 40, cinquante: 50,
};

/** Confiance d'une durée dite en toutes lettres : elle a été énoncée, pas devinée. */
const CONFIANCE_DUREE_DITE = 0.9;
/** Confiance d'une durée déduite du verbe : un ordre de grandeur, suffisant pour trier. */
const CONFIANCE_DUREE_VERBE = 0.8;

/**
 * Le temps qu'un passage demande, en trois paliers, avec l'indice qui le fonde.
 *
 * Change `agenda-local`, décision 4. Une durée dite (« dix minutes », « deux heures »)
 * prime ; sinon le verbe, le plus long l'emportant quand il y en a deux ; sinon rien —
 * une durée inconnue retire seulement l'élément des créneaux courts, alors qu'une
 * durée devinée l'y mettrait à tort.
 */
export function estimerDuree(passage: string): {
  duree: NonNullable<ElementJson['duree']>;
  confiance: number;
  indice: string;
} | null {
  const t = normaliser(passage);
  // « à 15 heures », « vers 10 h » disent un moment, pas une durée : ils sont exclus,
  // comme le « h » seul, qui sert surtout à l'heure du rendez-vous.
  const dite =
    /(?<!\b(?:a|vers|avant|apres|des|jusqu'a|jusqu’a)\s)\b(\d+|un|une|deux|trois|quatre|cinq|dix|quinze|vingt|trente|quarante|cinquante)\s*(minutes?|min|heures?)\b/.exec(
      t,
    );
  if (dite) {
    const nombre = /^\d+$/.test(dite[1]) ? Number(dite[1]) : NOMBRES[dite[1]];
    const minutes = dite[2].startsWith('heure') ? nombre * 60 : nombre;
    const duree = minutes <= 10 ? 'COURTE' : minutes <= 30 ? 'MOYENNE' : 'LONGUE';
    return { duree, confiance: CONFIANCE_DUREE_DITE, indice: `« ${dite[0]} »` };
  }

  // Le mot d'origine est gardé pour l'indice : « répondre », pas « repondre ».
  const mots = passage.split(/[^\p{L}'’-]+/u).filter(Boolean);
  const trouve = (racines: string[]) =>
    mots.find((mot) => racines.some((r) => normaliser(mot).startsWith(r)));
  const long = trouve(RACINES_LONGUES);
  if (long) return { duree: 'LONGUE', confiance: CONFIANCE_DUREE_VERBE, indice: `« ${long.toLowerCase()} »` };
  const court = trouve(RACINES_COURTES);
  if (court) return { duree: 'COURTE', confiance: CONFIANCE_DUREE_VERBE, indice: `« ${court.toLowerCase()} »` };
  return null;
}

/** Le poids, avec l'indice qui le justifie — jamais un poids sans raison affichable. */
export function evaluerPoids(passage: string): {
  poids: ElementJson['poids'];
  confiance: number;
  indice: string;
} {
  const t = normaliser(passage);

  for (const { motif, indice } of INDICES_FORT) {
    if (motif.test(t)) return { poids: 'FORT', confiance: 0.8, indice };
  }
  for (const { motif, indice } of INDICES_FAIBLE) {
    if (motif.test(t)) return { poids: 'FAIBLE', confiance: 0.8, indice };
  }
  // Aucun indice de conséquence : on n'invente pas. Confiance sous le seuil, donc
  // la Revue posera la question au lieu de présenter une déduction comme un fait.
  return {
    poids: 'MOYEN',
    confiance: 0.4,
    indice: 'aucun indice de conséquence dans la capture',
  };
}

function premierMot(nom: string): string {
  return nom.split(/\s+/)[0];
}

/**
 * Le nom retenu, prénom seul ou prénom et nom.
 *
 * Deux mots plutôt qu'un, parce que c'est ce qui permet de distinguer deux personnes
 * du même prénom — sans quoi tous les Marc d'un carnet n'en font qu'un, et la Revue
 * ne peut jamais poser la question. Le second mot est abandonné s'il n'est pas un
 * nom : « avec Marc Lundi » désigne Marc, pas quelqu'un qui s'appellerait Lundi.
 */
function nomPropre(capture: string): string {
  const mots = capture.split(/\s+/);
  if (mots.length < 2) return mots[0];
  return NON_PRENOMS.has(normaliser(mots[1])) ? mots[0] : `${mots[0]} ${mots[1]}`;
}

/** L'interlocuteur, repéré après « avec / à / pour / chez / auprès de ». */
export function repererInterlocuteur(
  passage: string,
): { nom: string; confiance: number } | null {
  // Celui dont on attend quelque chose est sujet de sa phrase, sans préposition
  // devant : c'est la seule règle qui le trouve, et une attente sans responsable ne
  // se relance pas — donc ne sert à rien.
  const sujet = MOTIF_RESPONSABLE_SUJET.exec(passage);
  if (sujet && !NON_PRENOMS.has(normaliser(sujet[1]))) {
    return { nom: sujet[1], confiance: 0.8 };
  }

  const direct = MOTIF_PERSONNE_DIRECTE.exec(passage);
  if (direct && !NON_PRENOMS.has(normaliser(premierMot(direct[1])))) {
    return { nom: nomPropre(direct[1]), confiance: 0.8 };
  }

  const fort = /\b(?:avec|pour|aupr[èe]s de|chez)\s+([A-ZÉÈÊÀÂÇÎÔÛ][\p{L}'\u2019-]{1,}(?:\s+[A-ZÉÈÊÀÂÇÎÔÛ][\p{L}'\u2019-]{1,})?)/u.exec(passage);
  if (fort && !NON_PRENOMS.has(normaliser(premierMot(fort[1])))) {
    return { nom: nomPropre(fort[1]), confiance: 0.8 };
  }
  const faible = /(?:^|[\s,;])(?:[àa]|de|d['\u2019])\s*([A-ZÉÈÊÀÂÇÎÔÛ][\p{L}'\u2019-]{1,}(?:\s+[A-ZÉÈÊÀÂÇÎÔÛ][\p{L}'\u2019-]{1,})?)/u.exec(passage);
  const lieu = faible ? MOTIF_LIEU.test(passage.slice(0, faible.index + faible[0].indexOf(faible[1]))) : false;
  if (faible && !lieu && !NON_PRENOMS.has(normaliser(premierMot(faible[1])))) {
    return { nom: nomPropre(faible[1]), confiance: 0.6 };
  }
  return null;
}

/** La sphère, quand le vocabulaire la trahit. Sinon, rien : on ne devine pas. */
export function repererSphere(passage: string): ElementJson['sphere'] {
  const mots = new Set(normaliser(passage).split(/[^a-z-]+/));
  const perso = INDICES_PERSONNEL.filter((m) => mots.has(m)).length;
  const pro = INDICES_PROFESSIONNEL.filter((m) => mots.has(m)).length;
  if (perso > pro) return 'PERSONNEL';
  if (pro > perso) return 'PROFESSIONNEL';
  return null;
}

/** Met une majuscule initiale sans toucher au reste du passage. */
function presenter(texte: string): string {
  const propre = texte.replace(/\s+/g, ' ').trim();
  return propre.charAt(0).toUpperCase() + propre.slice(1);
}

function elementDe(
  passage: Passage,
  captureId: string,
  aujourdhui: string,
  dureeMs: number | null,
  longueurTotale: number,
  reperes: RepereAudio[] = [],
): ElementJson {
  const { type, confiance: typeConfiance } = typerPassageAvecConfiance(passage.texte);
  const echeance = repererEcheance(passage.texte, aujourdhui);
  const poids = evaluerPoids(passage.texte);
  // Seul ce qui se fait a une durée : une information ou une idée n'occupe aucun créneau.
  const duree = type === 'TACHE' || type === 'ENGAGEMENT' ? estimerDuree(passage.texte) : null;
  const interlocuteur = repererInterlocuteur(passage.texte);

  // Position temporelle dans l'audio. Au prorata du texte entre deux repères connus —
  // le début de chaque phrase, quand le moteur l'a donné — sinon sur toute la capture :
  // une estimation assumée, suffisante pour réécouter le bon moment.
  const auProrata = (car: number) => {
    if (dureeMs === null || longueurTotale === 0) return null;
    const bornes = [{ car: 0, ms: 0 }, ...reperes, { car: longueurTotale, ms: dureeMs }];
    const suivante = bornes.findIndex((b, i) => i > 0 && b.car > car);
    if (suivante === -1) return dureeMs;
    const [a, b] = [bornes[suivante - 1], bornes[suivante]];
    return Math.round(a.ms + ((car - a.car) / (b.car - a.car)) * Math.max(0, b.ms - a.ms));
  };

  return {
    id: identifiant('el'),
    captureId,
    type,
    texte: presenter(passage.texte),
    debutCar: passage.debutCar,
    finCar: passage.finCar,
    debutMs: auProrata(passage.debutCar),
    finMs: auProrata(passage.finCar),
    echeance: echeance?.date ?? null,
    echeanceConfiance: echeance?.confiance ?? null,
    echeanceIndice: echeance?.indice ?? null,
    horizon: echeance?.horizon ?? null,
    poids: poids.poids,
    poidsConfiance: poids.confiance,
    poidsIndice: poids.indice,
    duree: duree?.duree ?? null,
    dureeConfiance: duree?.confiance ?? null,
    dureeIndice: duree?.indice ?? null,
    interlocuteur: interlocuteur?.nom ?? null,
    interlocuteurConfiance: interlocuteur?.confiance ?? null,
    sphere: repererSphere(passage.texte),
    planDeclencheur: null,
    planAction: null,
    verdict: 'EN_ATTENTE',
    corrigeParHumain: false,
    typeConfiance,
    // Le lexique ne mesure pas sa certitude sur la sphère : il la tait plutôt que de
    // la chiffrer au hasard.
    sphereConfiance: null,
    origineAnalyse: { moteur: 'LOCAL', modele: null },
  };
}

/**
 * Les éléments candidats d'une capture, avant l'ancrage.
 *
 * C'est l'analyse locale complète. L'analyse distante (`reecrire`, change
 * `analyse-typesafe`) n'y change que le type et la sphère, puis tout passe par
 * `ancrer` : aucun chemin n'évite la règle d'ancrage.
 */
export function candidats(
  texte: string,
  captureId: string,
  aujourdhui: string,
  dureeMs: number | null = null,
  reperes: RepereAudio[] = [],
): ElementJson[] {
  const passages = decouper(texte);
  // « Merci », « d'accord » au fil d'une dictée : dits, mais rien à trancher. Seuls dans
  // leur capture, ils restent : une note ne disparaît pas sans rien laisser.
  const utiles = passages.filter((p) => !FORMULES_SANS_SUITE.test(normaliser(p.texte)));
  return (utiles.length > 0 ? utiles : passages).map((p) =>
    elementDe(p, captureId, aujourdhui, dureeMs, texte.length, reperes),
  );
}

/**
 * Le filet entre l'analyse et l'écran : rien n'atteint l'utilisateur sans passage
 * source vérifié. Cette règle appartient au cœur, elle n'est pas refaite ici.
 */
export function ancrer(
  texte: string,
  elements: ElementJson[],
  passagesIncertains: PassageIncertain[] = [],
): ResultatAnalyse {
  const ancrage = filtrerAncrageObjets(texte, elements, passagesIncertains);

  // Le cœur ne connaît pas les champs propres à l'analyse (confiance du type et de
  // la sphère, origine) : il les perd en réencodant. On les rattache par identifiant,
  // sans toucher à ce que l'ancrage a décidé.
  const parId = new Map(elements.map((c) => [c.id, c]));
  const retenus = ancrage.retenus.map((retenu) => {
    const candidat = parId.get(retenu.id);
    if (!candidat) return retenu;
    return {
      ...retenu,
      typeConfiance: candidat.typeConfiance,
      sphereConfiance: candidat.sphereConfiance,
      origineAnalyse: candidat.origineAnalyse,
    };
  });
  return { elements: retenus, ecartes: ancrage.ecartes };
}

/**
 * Analyse une capture transcrite et rend les éléments structurés qu'elle contient.
 *
 * @param texte transcription de la capture, telle qu'elle est stockée
 * @param captureId la source à laquelle tous les éléments restent rattachés
 * @param aujourdhui date ISO `AAAA-MM-JJ`, pour résoudre les dates relatives
 * @param dureeMs durée de l'audio, si connue, pour estimer la position temporelle
 * @param passagesIncertains ce que la reconnaissance vocale a mal entendu. Un élément
 *   qui n'en vient que de là est retenu mais marqué : la Revue le fera confirmer.
 */
export function analyser(
  texte: string,
  captureId: string,
  aujourdhui: string,
  dureeMs: number | null = null,
  passagesIncertains: PassageIncertain[] = [],
): ResultatAnalyse {
  return ancrer(texte, candidats(texte, captureId, aujourdhui, dureeMs), passagesIncertains);
}
