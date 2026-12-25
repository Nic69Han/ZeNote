/** Les deux écoutes et les prénoms connus. Spec `relecture-precise`. */

import { describe, expect, it } from 'vitest';
import { cleSonore, fusionner } from '../src/audio/fusion.ts';
import { mettreEnForme } from '../src/audio/parole.ts';
import { decoupes } from '../src/audio/relecturePrecise.ts';

const mots = (phrase: string, pas = 0.5) =>
  phrase.split(' ').map((mot, i) => ({ mot, debut: i * pas, fin: i * pas + pas * 0.8, confiance: 0.6 }));

it('les graphies d’un même son se rejoignent', () => {
  expect(cleSonore('Suma')).toBe(cleSonore('Souma'));
  expect(cleSonore('Natalie')).toBe(cleSonore('Nathalie'));
  expect(cleSonore('Marc')).not.toBe(cleSonore('Marie'));
});

it('garde les mots du second moteur et doute là où ils divergent', () => {
  const rendu = fusionner(mots('appeler marque demain matin'), 'Appeler Marc demain matin.');
  expect(rendu.map((m) => m.mot).join(' ')).toMatch(/Marc demain/);
  expect(rendu[1].confiance).toBe(rendu[0].confiance);
});

it('garde le mot du premier quand il en est sûr, en le signalant', () => {
  const rapides = mots('appeler marc demain matin').map((m) => ({ ...m, confiance: 0.95 }));
  expect(fusionner(rapides, 'Appeler parc demain matin.')[1]).toMatchObject({ mot: 'marc', confiance: 0.3 });
});

it('un second moteur muet ou hors sujet ne prend pas la place du premier', () => {
  const rapides = mots('appeler marc demain matin pour le contrat');
  expect(fusionner(rapides, '')).toEqual(rapides);
  expect(fusionner(rapides, 'Oui.')).toEqual(rapides);
});

describe('prénoms de l’entourage', () => {
  const ecrire = (phrase: string, noms: string[]) => mettreEnForme(mots(phrase), [], noms).texte;
  it('« Suma » devient « Souma » quand elle est connue', () => {
    expect(ecrire('dire à Suma que demain', ['Souma'])).toMatch(/à Souma que/);
  });
  it('sans rien connaître, le mot reste tel qu’entendu', () => {
    expect(ecrire('dire à Suma que demain', [])).toMatch(/à Suma que/);
  });
  it('un mot ordinaire ne devient pas un prénom', () => {
    expect(ecrire('la rose est rouge', ['Rose'])).toMatch(/la rose est/i);
  });
});

it('une note longue se coupe dans ses silences, en morceaux que le modèle supporte', () => {
  const longs = Array.from({ length: 120 }, (_, i) => ({ mot: 'a', debut: i * 0.5 + Math.floor(i / 30) * 2, fin: i * 0.5 + 0.4 + Math.floor(i / 30) * 2, confiance: 1 }));
  const debuts = decoupes(longs);
  expect(debuts).toContain(30);
  debuts.forEach((d, n) => {
    const fin = (debuts[n + 1] ?? longs.length) - 1;
    expect(longs[fin].fin - longs[d].debut).toBeLessThanOrEqual(24);
  });
  expect(decoupes(mots('deux mots'))).toEqual([0]);
});
