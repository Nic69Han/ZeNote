/**
 * Deux écoutes valent mieux qu'une.
 *
 * Le moteur rapide dit chaque mot, son heure et son doute. Le moteur précis se trompe
 * moins, mais ne rend que du texte. On garde les mots du second, à l'heure du premier, et
 * leur désaccord devient le doute : là où deux modèles différents entendent la même chose,
 * ils ont presque toujours raison.
 */

import type { MotEntendu } from './parole.ts';

const plier = (mot: string) =>
  mot.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Ce qu'on entend d'un mot, à la graphie près : « Suma » et « Souma », « Natalie » et
 * « Nathalie » se prononcent pareil ou presque.
 */
export function cleSonore(mot: string): string {
  return plier(mot)
    .replace(/ou|oo/g, 'u')
    .replace(/ph/g, 'f')
    .replace(/eau|au/g, 'o')
    .replace(/ai|ei/g, 'e')
    .replace(/qu|k|c(?=[aour]|$)/g, 'k')
    .replace(/y/g, 'i')
    .replace(/h/g, '')
    .replace(/(.)\1+/g, '$1')
    .replace(/(?<=.{2})(?:es|e|s|t|d)$/, '');
}

/** Les paires de rangs alignées, par plus courte distance d'édition. */
function aligner(a: string[], b: string[]): [number, number][] {
  const cout = Array.from({ length: a.length + 1 }, (_, i) => {
    const ligne = new Uint16Array(b.length + 1);
    ligne[0] = i;
    return ligne;
  });
  for (let j = 0; j <= b.length; j += 1) cout[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      cout[i][j] = Math.min(
        cout[i - 1][j] + 1,
        cout[i][j - 1] + 1,
        cout[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  const paires: [number, number][] = [];
  let [i, j] = [a.length, b.length];
  while (i > 0 && j > 0) {
    if (cout[i][j] === cout[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) {
      paires.unshift([i - 1, j - 1]);
      i -= 1;
      j -= 1;
    } else if (cout[i][j] === cout[i - 1][j] + 1) i -= 1;
    else j -= 1;
  }
  return paires;
}

/** La confiance d'un mot que les deux moteurs entendent différemment. */
const DESACCORD = 0.3;

/**
 * Au-delà, le premier moteur est assez sûr de son mot pour le garder contre le second.
 *
 * Mesuré sur 96 voix humaines : sans effet au calme (6,8 % de mots faux), utile dans le bruit
 * (16,8 % au lieu de 17,2 %), où le second invente volontiers des mots qui sonnent bien.
 */
const SUR_DE_LUI = 0.8;

/**
 * Vrai si la seconde écoute est exploitable.
 *
 * Dans le bruit, le moteur précis peut se taire, s'arrêter en route, répéter ou inventer
 * une suite. Un écart de longueur ou un désaccord massif le trahit : on garde alors la
 * première écoute.
 */
function plausible(rapides: string[], precis: string[], accords: number): boolean {
  if (precis.length === 0) return false;
  if (rapides.length < 4) return true;
  const rapport = precis.length / rapides.length;
  return rapport >= 0.6 && rapport <= 1.5 && accords / Math.max(rapides.length, precis.length) >= 0.35;
}

/** Les mots retenus après les deux écoutes. */
export function fusionner(rapides: MotEntendu[], texte: string): MotEntendu[] {
  const precis = texte
    .replace(/[\u2019\u02bc]/g, "'")
    .replace(/\s+-\s+/g, '-')
    .split(/\s+/)
    .filter((m) => /[\p{L}\p{N}]/u.test(m));
  if (rapides.length === 0) return rapides;
  const a = rapides.map((m) => plier(m.mot));
  const b = precis.map(plier);
  const paires = aligner(a, b);
  const accords = paires.filter(([i, j]) => a[i] === b[j]).length;
  if (!plausible(a, b, accords)) return rapides;

  const deRapide = new Map(paires.map(([i, j]) => [j, i]));
  const mots: MotEntendu[] = [];
  for (const [j, mot] of precis.entries()) {
    const i = deRapide.get(j);
    if (i !== undefined) {
      const { debut, fin } = rapides[i];
      const pareil = a[i] === b[j] || cleSonore(a[i]) === cleSonore(b[j]);
      const garde = pareil || rapides[i].confiance < SUR_DE_LUI ? mot : rapides[i].mot;
      mots.push({ mot: garde, debut, fin, confiance: pareil ? 1 : DESACCORD });
      continue;
    }
    // Un mot que le premier moteur n'a pas entendu : juste après le précédent.
    const fin = mots[mots.length - 1]?.fin ?? rapides[0].debut;
    mots.push({ mot, debut: fin, fin, confiance: DESACCORD });
  }
  return mots;
}
