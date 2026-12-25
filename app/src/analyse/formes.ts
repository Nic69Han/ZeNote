/**
 * Les formes que prend un verbe d'action quand il a été entendu, pas écrit.
 *
 * « Rappeler », « rappelez » et « rappelé » sont le même son. On se dicte des
 * infinitifs, et le moteur vocal rend souvent l'une des deux autres formes : « rappelez
 * Sophie » finissait en simple information, donc jamais dans Maintenant.
 *
 * Ces formes servent à juger, jamais à réécrire : la note garde ce qui a été entendu
 * (change `dictee-fiable`, décision 4).
 */

import { VERBES_ACTION, VERBES_EN_TETE } from './lexique.ts';
import { normaliser } from './dates.ts';

const CONNUS = new Set([...VERBES_ACTION, ...VERBES_EN_TETE].map(normaliser));

/** Les formes en -ez que la seule terminaison ne ramène pas à l'infinitif. */
const IRREGULIERS: Record<string, string> = {
  dites: 'dire', dis: 'dire', voyez: 'voir', revoyez: 'revoir', prenez: 'prendre', faites: 'faire', mettez: 'mettre',
  ecrivez: 'ecrire', inscrivez: 'inscrire', lisez: 'lire', relisez: 'relire', repondez: 'repondre',
  transmettez: 'transmettre', prevenez: 'prevenir', finissez: 'finir', rendez: 'rendre',
  suivez: 'suivre', ouvrez: 'ouvrir', remplissez: 'remplir',
};

/** L'infinitif d'un verbe d'action connu, tel qu'il a pu être entendu, ou `null`. */
export function infinitifEntendu(mot: string): string | null {
  const m = normaliser(mot);
  if (CONNUS.has(m)) return m;
  if (IRREGULIERS[m]) return IRREGULIERS[m];
  const racine = /ez$/.test(m) ? m.slice(0, -2) : /é(e|s|es)?$/i.test(mot) ? m.replace(/e(e|s|es)?$/, '') : null;
  return racine !== null && CONNUS.has(`${racine}er`) ? `${racine}er` : null;
}

/** Ce qui peut précéder la première action sans en faire partie. */
const LIAISONS = new Set(['et', 'puis', 'alors', 'donc', 'ensuite', 'bon', 'ah', 'euh', 'heu', 'aussi', 'mais']);

/**
 * L'action par laquelle un passage commence, ou `null`.
 *
 * « Est classé », « a rappelé » en tête, sans sujet : c'est « et classer », « rappeler ».
 */
export function actionEnTete(mots: string[]): string | null {
  let i = 0;
  while (i < mots.length && LIAISONS.has(normaliser(mots[i]))) i += 1;
  if (/^(est|a)$/.test(mots[i]?.toLowerCase() ?? '') && /é(e|s|es)?$/i.test(mots[i + 1] ?? '')) i += 1;
  return i < mots.length ? infinitifEntendu(mots[i]) : null;
}
