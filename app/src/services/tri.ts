/**
 * Le tri automatique : une note claire se range seule.
 *
 * Spec `tri-automatique`. Une chose dictée n'arrivait dans « À faire » qu'après être passée
 * par la Revue. Qui oublie la Revue perdait tout ce qu'il avait dit, et c'est justement
 * lui que l'application doit aider. Ce qui est clair se range donc à l'analyse, en se
 * disant et en restant annulable ; seul ce qui est douteux pose une question.
 */

import { typeAConfirmer } from '../analyse/origine.ts';
import type { ElementJson } from '../core/regles.ts';
import {
  elementsDeCapture,
  lireCapture,
  lireReglages,
  listerElements,
  majElement,
  type Capture,
  type ElementStocke,
} from '../stockage/depot.ts';
import { elementsANegationPerdue, omissionsDesElements } from './omissions.ts';

/** Une tâche rangée sans date : elle attend un moment libre, sans se rappeler à chaque retour. */
export const SANS_DATE = 'au prochain créneau libre';

/** Part de mots mal entendus au-delà de laquelle on ne sait plus ce qui a été dit. */
const PART_DOUTEUSE = 0.34;

/** Vrai pour ce qui se fait ou s'attend : ce qu'un oubli ferait perdre. */
export function aSuivre(type: ElementJson['type']): boolean {
  return type === 'TACHE' || type === 'ENGAGEMENT' || type === 'ATTENTE';
}

const plier = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Ce qui empêche de ranger un élément sans demander, dit à l'utilisateur ; `null` s'il est clair.
 */
export function douteDe(e: ElementStocke, capture: Capture | undefined, negationPerdue: boolean): string | null {
  if (negationPerdue) return 'Une négation manque peut-être.';
  if (typeAConfirmer(e)) return 'Je ne suis pas sûr de ce que c’est.';
  if (!capture) return null;

  const mots = [...capture.texte.slice(e.debutCar, e.finCar).matchAll(/[\p{L}\p{N}'’-]+/gu)];
  const incertains = mots
    .filter((m) => {
      const debut = e.debutCar + (m.index ?? 0);
      return (capture.passagesIncertains ?? []).some((p) => p.debutCar < debut + m[0].length && p.finCar > debut);
    })
    .map((m) => plier(m[0]));
  if (incertains.length === 0) return null;
  const dans = (texte: string | null | undefined) => {
    const cherches = plier(texte ?? '').split(/[^a-z0-9]+/).filter((m) => m.length > 2);
    return incertains.some((m) => cherches.includes(m));
  };
  if (dans(e.echeanceIndice)) return 'J’ai mal entendu la date.';
  if (aSuivre(e.type) && dans(e.interlocuteur)) return 'J’ai mal entendu le nom.';
  if (incertains.length / mots.length > PART_DOUTEUSE) return 'J’ai mal entendu cette phrase.';
  return null;
}

/** Ce que l'acceptation pose sur un élément quand personne ne choisit le moment. */
export function rangement(e: ElementJson, maintenant: string): Partial<ElementStocke> {
  if (!aSuivre(e.type)) return { verdict: 'ACCEPTE' };
  return {
    verdict: 'ACCEPTE',
    planAction: e.planAction ?? e.texte,
    planDeclencheur: e.planDeclencheur ?? (e.echeance ? `on est le ${e.echeance}` : SANS_DATE),
    // Sans date, pas de rappel à chaque retour dans l'application : « À faire » le montre,
    // et les rappels espacés (`rappelsPlanifies.ts`) évitent qu'il s'oublie.
    ...(e.echeance ? { planPoseLe: maintenant } : {}),
  };
}

/** Range ce qui est clair parmi ces éléments. Rend le nombre d'éléments rangés. */
async function ranger(
  elements: ElementStocke[],
  captures: ReadonlyMap<string, Capture>,
  maintenant: Date,
): Promise<number> {
  const attente = elements.filter((e) => e.verdict === 'EN_ATTENTE' && !e.triRefuse);
  const negations = elementsANegationPerdue(omissionsDesElements([...captures.values()], attente), attente);
  const local = new Date(maintenant.getTime() - maintenant.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  let ranges = 0;
  for (const e of attente) {
    if (douteDe(e, captures.get(e.captureId), negations.has(e.id)) !== null) continue;
    await majElement(e.id, { ...rangement(e, local), rangeLe: maintenant.toISOString() });
    ranges += 1;
  }
  return ranges;
}

/** Range les éléments clairs d'une capture qui vient d'être analysée. */
export async function rangerCapture(captureId: string, maintenant: Date = new Date()): Promise<number> {
  if (!(await lireReglages()).triAutomatique) return 0;
  const capture = await lireCapture(captureId);
  // Un compte rendu dit ce que d'autres ont écrit : à relire avant de s'engager.
  if (!capture || (capture.reunion && capture.source === 'ECRITE')) return 0;
  return ranger(await elementsDeCapture(captureId), new Map([[captureId, capture]]), maintenant);
}

/** Au-delà, une note jamais triée attend une décision plutôt qu'un rangement. */
const ANCIENNETE_MAXIMALE_MS = 14 * 86_400_000;

/**
 * Range ce qui attendait avant que le tri n'existe. Seulement le récent, et seulement ce
 * que l'utilisateur n'a pas touché.
 */
export async function rangerArriere(captures: Capture[], maintenant: Date = new Date()): Promise<number> {
  if (!(await lireReglages()).triAutomatique) return 0;
  const recentes = new Map(
    captures
      .filter((c) => maintenant.getTime() - new Date(c.creeLe).getTime() < ANCIENNETE_MAXIMALE_MS)
      .filter((c) => !(c.reunion && c.source === 'ECRITE'))
      .map((c) => [c.id, c]),
  );
  const elements = (await listerElements()).filter((e) => recentes.has(e.captureId) && !e.corrigeParHumain && !e.vuLe);
  return ranger(elements, recentes, maintenant);
}

/** « Pas juste » : l'élément redevient une question, et ne sera plus rangé d'office. */
export async function remettreEnQuestion(id: string): Promise<void> {
  await majElement(id, {
    verdict: 'EN_ATTENTE',
    planDeclencheur: null,
    planAction: null,
    planPoseLe: null,
    rangeLe: null,
    triRefuse: true,
  });
}
