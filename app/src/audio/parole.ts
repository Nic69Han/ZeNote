/**
 * De la suite de mots rendue par le moteur vocal à un texte qui se lit et s'analyse.
 *
 * Le moteur ponctue, mais pas toujours : une dictée hésitante ressort souvent d'une traite,
 * et trois choses à faire devenaient un seul élément. Ce module complète, à partir de
 * l'heure de chaque mot, ce que le moteur n'a pas posé.
 *
 * Il ne touche qu'aux points, aux virgules et aux majuscules. Il n'ajoute, ne retire et ne
 * remplace aucun mot (spec `dictee` — « Phrases retrouvées dans la parole »).
 *
 * ## Une pause ne fait pas une phrase
 *
 * Quand on réfléchit en parlant, on s'arrête une demi-seconde à deux secondes au beau
 * milieu d'une phrase. Couper à chaque silence produirait des morceaux sans sens. Il
 * faut donc aussi que le mot d'avant puisse finir une phrase, et que ceux d'après en
 * commencent une. Dans le doute, on ne coupe pas.
 */

import { cleSonore } from './fusion.ts';
import type { PassageIncertain } from '../core/regles.ts';
import type { Correction } from '../stockage/depot.ts';
import { actionEnTete } from '../analyse/formes.ts';
import { appliquer, plier } from '../services/lexique.ts';
import { PRENOMS, PRENOMS_AMBIGUS } from './prenoms.ts';

/** Un mot reconnu, avec ses temps en secondes depuis le début de l'enregistrement. */
export interface MotEntendu {
  mot: string;
  confiance: number;
  debut: number;
  fin: number;
}

/** Où commence une phrase, dans le texte et dans l'enregistrement. */
export interface RepereAudio {
  car: number;
  ms: number;
}

export interface ParoleMiseEnForme {
  texte: string;
  /** Positions de caractères dans [texte], fusionnées quand elles se touchent. */
  passagesIncertains: PassageIncertain[];
  reperes: RepereAudio[];
}

/**
 * En dessous de quoi un mot est tenu pour mal entendu.
 *
 * Mesuré sur 951 mots de voix humaines dans le bruit : sous ce seuil, deux mots sur trois
 * sont faux, et plus de la moitié des mots faux sont attrapés. Plus haut, on ferait
 * confirmer surtout des mots justes.
 */
const SEUIL_MOT_SUR = 0.4;

/** Le silence, en secondes, en deçà duquel aucune phrase ne se termine. */
export const PAUSE_DE_PHRASE = 0.5;

/** Après l'un de ces mots, la phrase attend forcément une suite. */
const ATTEND_UNE_SUITE = new Set(
  (
    'de du des d la le les l un une mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs ce cet ' +
    'cette ces a au aux pour avec sans sur sous dans par chez entre vers contre depuis pendant avant apres que qu ' +
    'qui dont ou et mais donc si quand comme car parce je j tu il elle on nous vous ils elles ne n me m te se s y en ' +
    'dois doit faut peux peut vais va veux voudrais aimerais souhaite souhaiterais savoir pouvoir vouloir suis est ' +
    'sont ont ai as tres plus moins aussi'
  ).split(' '),
);

const BRUITS = new Set(['euh', 'heu', 'hum', 'hein', 'ben', 'bah', 'ah', 'oh']);
const LIAISONS = new Set(['et', 'mais', 'alors', 'donc', 'puis', 'ensuite', 'bon', 'voila']);
const SUJETS = new Set(['je', 'j', 'tu', 'il', 'elle', 'on', 'ils', 'elles', 'nous', 'vous', 'ca', 'cela', 'c', 'faut']);
const FORMULES = new Set(['bonjour', 'bonsoir', 'merci', 'oui', 'non', 'ok', 'okay', 'parfait', 'accord', 'ne', 'pensez', 'penser']);
const DETERMINANTS = new Set(
  'le la les l mon ma mes notre nos votre vos un une ce cet cette ces dernier derniere premier premiere'.split(' '),
);
/** Des verbes conjugués : un groupe nominal suivi de l'un d'eux est une phrase. */
const CONJUGUES =
  /^(?:n['’])?(?:est|sont|a|ont|doit|doivent|dois|va|vont|sera|seront|était|avait|peut|peuvent|augmente|arrive|arrivent|commence|manque)$/i;
/** Ce qui, après un prénom en tête, dit qu'il est le sujet. */
const SUITE_DE_SUJET =
  /^(?:il|elle|doit|dois|doivent|va|vont|a|m['’]a|nous|me|est|n['’]a|n['’]est|ne|peut|veut|sera|attend|devait)$/i;
/** Ce qui annonce une personne juste après. */
const ANNONCE_UNE_PERSONNE = new Set(
  (
    'a avec chez pour rappeler rappelez rappelle appeler appelez appelle relancer relancez relance prevenir ' +
    'prevenez previens voir voyez contacter contactez recontacter remercier remerciez informer informez inviter ' +
    'invitez briefer briefez demander demandez'
  ).split(' '),
);

const PAR_FORME = new Map(PRENOMS.map((p) => [plier(p), p]));

/** Le mot sans son élision : « j'ai » attend une suite comme « ai ». */
const queue = (mot: string) => plier(mot.split(/['’]/).pop() ?? mot);
/** Le début d'un mot élidé : « l'accord » commence comme « l ». */
const tete = (mot: string) => plier(mot.split(/['’]/)[0]);

/** Vrai si ces mots commencent une proposition nouvelle. */
function commence(suite: string[], pause: number): boolean {
  let i = 0;
  while (i < suite.length && BRUITS.has(plier(suite[i]))) i += 1;
  const mots = suite.slice(i);
  if (mots.length === 0) return false;
  if (actionEnTete(mots)) return true;

  let j = 0;
  while (j < mots.length - 1 && LIAISONS.has(plier(mots[j]))) j += 1;
  const [premier, second = ''] = mots.slice(j);
  const debut = tete(premier);
  // « Sinon on perd le créneau » est la raison de ce qui précède, pas une autre chose.
  if (debut === 'sinon') return false;
  if (SUJETS.has(debut) || FORMULES.has(debut) || /^(tres bien|d accord|est ce|n oublie\w*)/.test(
    mots.slice(j, j + 2).join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’-]/g, ' '),
  )) return true;
  if (PAR_FORME.has(plier(premier)) && SUITE_DE_SUJET.test(second)) return true;

  // « Untel doit nous rendre… » : un sujet, même quand son nom a été mal entendu.
  if (/^doi(t|s|vent)$/.test(plier(second)) && /^(me|nous|m['’])/i.test(mots[j + 2] ?? '')) return true;

  const proches = mots.slice(j + 1, j + 9);
  if (DETERMINANTS.has(debut) && pause >= 0.6) return proches.some((m) => CONJUGUES.test(m));
  // « Pour le retard, il faut… » : un complément placé devant sa phrase.
  if (debut === 'pour' && pause >= 0.75) return proches.some((m) => /^(il|on|je|faut)$/i.test(m));
  return false;
}

/** Vrai si la phrase se termine avant le mot de ce rang. */
function finitAvant(mots: MotEntendu[], rang: number): boolean {
  if (clos(mots[rang - 1].mot)) return false;
  const pause = mots[rang].debut - mots[rang - 1].fin;
  if (pause < PAUSE_DE_PHRASE) return false;
  let avant = rang - 1;
  while (avant > 0 && BRUITS.has(plier(mots[avant].mot))) avant -= 1;
  if (ATTEND_UNE_SUITE.has(queue(mots[avant].mot))) return false;

  // Les mots jusqu'à la prochaine longue pause : au-delà, c'est déjà autre chose.
  let fin = rang + 1;
  while (fin < mots.length && fin < rang + 12 && mots[fin].debut - mots[fin - 1].fin < 1.5) fin += 1;
  return commence(mots.slice(rang, fin).map((m) => m.mot), pause);
}

/** Vrai si ce mot porte déjà la ponctuation qui finit une phrase. */
const clos = (mot: string) => /[.!?…]$/.test(mot);

/** Ce qui, en tête, complète la phrase d'avant plutôt que d'en ouvrir une. */
const COMPLEMENTS = new Set('avant apres pour avec sans dans chez depuis pendant de du des d a au aux sur sinon parce qui que qu dont car'.split(' '));

/**
 * Vrai si le point posé par le moteur coupe une phrase en deux.
 *
 * On cherche ses mots, le moteur croit la phrase finie : « Vérifier l'assurance. Avant le
 * douze janvier. » L'échéance n'appartenait plus à rien. Un complément suivi d'un sujet
 * (« Pour la livraison, il faut… ») ouvre bien une phrase ; « sinon » jamais.
 */
function pointDeTrop(mots: string[], rang: number): boolean {
  if (!/\.$/.test(mots[rang - 1])) return false;
  // « Je rappelle. Nathalie pour le contrat. » : la phrase d'avant attend encore son mot.
  const avant = queue(mots[rang - 1]);
  if (ATTEND_UNE_SUITE.has(avant)) return true;
  if (
    ANNONCE_UNE_PERSONNE.has(avant) &&
    PAR_FORME.has(plier(mots[rang])) &&
    !SUITE_DE_SUJET.test(mots[rang + 1] ?? '')
  ) return true;
  const debut = tete(mots[rang]);
  if (!COMPLEMENTS.has(debut)) return false;
  if (debut === 'sinon') return true;
  for (const mot of mots.slice(rang + 1, rang + 12)) {
    if (SUJETS.has(tete(mot)) || actionEnTete([mot]) !== null) return false;
    if (clos(mot)) return true;
  }
  return true;
}

/** La graphie d'un prénom, si ce mot en est un à cette place ; sinon le mot tel quel. */
function prenom(mots: string[], rang: number, enTete: boolean, autres: ReadonlyMap<string, string>): string {
  const mot = mots[rang];
  const [, elision = '', nu = mot] = /^([ldnjmtsc]['’]|qu['’])?(.+)$/iu.exec(mot) ?? [];
  if (nu !== nu.toLowerCase()) return mot;
  // « Jean-Pierre » : chaque moitié doit être un prénom.
  if (nu.includes('-')) {
    const moities = nu.split('-').map((p) => PAR_FORME.get(plier(p)));
    return moities.every(Boolean) ? elision + moities.join('-') : mot;
  }
  const forme = plier(nu);
  const connu = autres.get(forme);
  if (connu && !PRENOMS_AMBIGUS.has(forme)) return elision + connu;
  const trouve = PAR_FORME.get(forme);
  if (!trouve) return mot;
  if (PRENOMS_AMBIGUS.has(forme)) {
    const precedent = plier(mots[rang - 1] ?? '');
    const attendu = !enTete && !elision && ANNONCE_UNE_PERSONNE.has(precedent);
    const sujet = enTete && SUITE_DE_SUJET.test(mots[rang + 1] ?? '');
    if (!attendu && !sujet) return mot;
  }
  return elision + trouve;
}

/**
 * Un prénom de l'entourage, reconnu à l'oreille : « Suma » est « Souma » pour qui en connaît une.
 *
 * Seulement sur un mot que le moteur écrit déjà avec une majuscule au milieu d'une phrase,
 * ou devant ce que fait quelqu'un : un mot ordinaire ne devient jamais un prénom.
 */
function deLEntourage(mots: string[], rang: number, enTete: boolean, parSon: ReadonlyMap<string, string>): string {
  const [, elision = '', nu = '', fin = ''] = /^([ldnjmtsc]['’]|qu['’])?([\p{L}'’-]+)(.*)$/iu.exec(mots[rang]) ?? [];
  if (!/^\p{Lu}\p{Ll}/u.test(nu)) return mots[rang];
  if (enTete && !SUITE_DE_SUJET.test(mots[rang + 1] ?? '')) return mots[rang];
  const connu = parSon.get(cleSonore(nu));
  return connu ? elision + connu + fin : mots[rang];
}

/**
 * Met en forme ce que le moteur a entendu.
 *
 * @param lexique les corrections déjà faites à la main, appliquées avant tout le reste
 * @param noms des prénoms propres à l'utilisateur (participants de son agenda), qui
 *   s'ajoutent à la liste générale
 */
export function mettreEnForme(
  mots: MotEntendu[],
  lexique: Correction[] = [],
  noms: readonly string[] = [],
): ParoleMiseEnForme {
  // Le lexique s'applique sur les mots, avant que les positions ne soient calculées :
  // réécrire le texte ensuite déplacerait les passages incertains.
  const corriges = [...appliquer(mots.map((m) => m.mot), lexique)];
  const entendus = mots.map((m, rang) => ({ ...m, mot: corriges[rang] }));
  const autres = new Map(noms.filter((n) => plier(n).length > 2).map((n) => [plier(n), n]));

  const parSon = new Map(noms.map((n) => [cleSonore(n), n] as const).filter(([cle]) => cle.length > 2));

  let texte = '';
  const passagesIncertains: PassageIncertain[] = [];
  const reperes: RepereAudio[] = [];

  for (const [rang, { confiance, debut }] of entendus.entries()) {
    const coupe = rang > 0 && finitAvant(entendus, rang);
    const recolle = rang > 0 && pointDeTrop(corriges, rang);
    if (recolle) texte = texte.slice(0, -1);
    const enTete = rang === 0 || coupe || (!recolle && clos(corriges[rang - 1]));
    if (coupe) texte = `${texte.replace(/,$/, '')}.`;
    if (texte !== '') texte += ' ';
    const debutCar = texte.length;
    if (enTete) reperes.push({ car: debutCar, ms: Math.round(debut * 1000) });

    corriges[rang] = deLEntourage(corriges, rang, enTete, parSon);
    let mot = prenom(corriges, rang, enTete, autres);
    // Le moteur remet parfois une majuscule après une hésitation : « prévenir Julien Du… ».
    if (!enTete && ((recolle && COMPLEMENTS.has(plier(mot))) || ATTEND_UNE_SUITE.has(plier(mot))) && /^\p{Lu}\p{Ll}*$/u.test(mot)) mot = mot.toLowerCase();
    if (enTete) mot = mot.charAt(0).toUpperCase() + mot.slice(1);
    texte += mot;
    if (confiance >= SEUIL_MOT_SUR) continue;

    const dernier = passagesIncertains[passagesIncertains.length - 1];
    // `debutCar - 1` est l'espace qui sépare deux mots : deux mots douteux
    // consécutifs ne doivent pas rendre deux passages.
    if (dernier && dernier.finCar >= debutCar - 1) dernier.finCar = texte.length;
    else passagesIncertains.push({ debutCar, finCar: texte.length });
  }
  if (reperes.length > 1 && !clos(texte)) texte = `${texte.replace(/,$/, '')}.`;
  return { texte, passagesIncertains, reperes };
}
