/**
 * Les prénoms de l'entourage, que la dictée doit écrire justes dès la première fois.
 *
 * Ils vivent dans le lexique personnel, scellé comme lui : un prénom y est une correction de
 * lui-même. Une correction déjà faite à la main (« Suma » en « Souma ») compte donc aussi.
 */

import { lireLexique, oublierCorrection, retenirCorrections, type Correction } from '../stockage/depot.ts';
import { plier } from './lexique.ts';

const PRENOM = /^\p{Lu}[\p{L}'’-]+$/u;

export function prenomsDe(lexique: Correction[]): string[] {
  return [...new Set(lexique.map((c) => c.correction).filter((c) => PRENOM.test(c)))].sort((a, b) => a.localeCompare(b, 'fr'));
}

/** Ajoute des prénoms, séparés par des virgules, des espaces ou des retours à la ligne. */
export async function ajouterPrenoms(saisi: string): Promise<string[]> {
  const nouveaux = saisi
    .split(/[\s,;]+/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .filter((p) => PRENOM.test(p) && plier(p).length > 2);
  return prenomsDe(await retenirCorrections(nouveaux.map((p) => ({ malEntendu: plier(p), correction: p, fois: 1 }))));
}

export async function retirerPrenom(prenom: string): Promise<string[]> {
  for (const c of await lireLexique()) if (c.correction === prenom) await oublierCorrection(c.malEntendu);
  return prenomsDe(await lireLexique());
}
