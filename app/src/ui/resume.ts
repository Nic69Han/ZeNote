/** Un élément dit en une ligne : quand, pour qui. Le même résumé partout. */

import type { ElementStocke } from '../stockage/depot.ts';

const LIBELLE: Record<ElementStocke['type'], string> = {
  TACHE: 'À faire',
  ENGAGEMENT: 'Promis',
  ATTENTE: 'J’attends',
  INFORMATION: 'Noté',
  DECISION: 'Décidé',
  IDEE: 'Idée',
};

function jours(de: string, a: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
}

/** « demain », « vendredi », « 12 janvier » ; un jour passé se dit simplement par sa date. */
export function jourLisible(iso: string, aujourdhui: string): string {
  const ecart = jours(aujourdhui, iso);
  if (ecart === 0) return 'aujourd’hui';
  if (ecart === 1) return 'demain';
  if (ecart === -1) return 'hier';
  const date = new Date(`${iso}T00:00:00`);
  if (ecart > 1 && ecart < 7) return date.toLocaleDateString('fr-FR', { weekday: 'long' });
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
}

export function quandEtQui(e: ElementStocke, aujourdhui: string): string {
  const quand = e.echeance ? jourLisible(e.echeance, aujourdhui) + (e.heure ? ` à ${e.heure.replace(':', ' h ').replace(' h 00', ' h')}` : '') : '';
  return [quand, e.interlocuteur ?? ''].filter(Boolean).join(' · ');
}

export function resume(e: ElementStocke, aujourdhui: string): string {
  return [LIBELLE[e.type], quandEtQui(e, aujourdhui)].filter(Boolean).join(' · ');
}
