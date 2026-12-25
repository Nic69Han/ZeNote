/**
 * Quand prévenir, application fermée.
 *
 * Spec `rappels-fermes`. L'appareil calcule des instants et n'envoie qu'eux : le serveur
 * sait qu'il doit sonner à huit heures, jamais pourquoi.
 *
 * Trois sortes de moments : le matin de ce qui est dû, la veille au soir, et une
 * demi-heure avant une heure dite. Ce qui traîne revient de moins en moins souvent —
 * jamais pas du tout : sans date, une tâche n'aurait sinon personne pour la rappeler.
 */

import type { ElementStocke, Reglages } from '../stockage/depot.ts';
import { plagesSilence } from './rappels.ts';
import { aSuivre } from './tri.ts';

/** Au-delà, l'application aura été rouverte et aura recalculé. */
const HORIZON_JOURS = 35;
/** Bien au-delà de l'usage ; borne ce que l'on confie au serveur. */
export const INSTANTS_MAX = 100;
const AVANCE_MIN = 30;

/** Jours après l'échéance où l'on revient sur ce qui n'est pas fait. */
const APRES_ECHEANCE = [0, 1, 3, 7, 14, 21, 28, 35];
/** Jours après la note où l'on revient sur ce qui n'a pas de date. */
const SANS_ECHEANCE = [2, 7, 14, 21, 28, 35, 42, 49, 56];

export type ElementARappeler = Pick<
  ElementStocke,
  'type' | 'verdict' | 'echeance' | 'faitLe' | 'heure' | 'critique'
> & { creeLe: string };

const jourPlus = (jour: string, n: number): string => {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Un instant local `AAAA-MM-JJTHH:MM`, décalé hors de la plage de silence. */
function horsSilence(local: string, silence: Reglages['silence'], critique: boolean): string {
  if (critique) return local;
  return plagesSilence(silence, local).find((p) => p.debut <= local && local < p.fin)?.fin ?? local;
}

/**
 * Les instants où sonner, en ISO universel, triés et sans doublon.
 *
 * Deux choses dues le même matin font un seul rappel : c'est une cloche, pas une liste.
 */
export function instantsDeRappel(
  elements: ElementARappeler[],
  reglages: Pick<Reglages, 'rappelMatin' | 'rappelVeille' | 'silence'>,
  maintenant: Date,
): string[] {
  const locaux = new Set<string>();
  const poser = (jour: string, heure: string, critique = false) =>
    locaux.add(horsSilence(`${jour}T${heure}`, reglages.silence, critique));

  for (const e of elements) {
    if (e.faitLe || (e.verdict !== 'ACCEPTE' && e.verdict !== 'EN_ATTENTE')) continue;
    if (!aSuivre(e.type) && !e.echeance) continue;
    const critique = e.critique === true;
    if (!e.echeance) {
      const cree = new Date(e.creeLe);
      const jour = new Date(cree.getTime() - cree.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
      for (const n of SANS_ECHEANCE) poser(jourPlus(jour, n), reglages.rappelMatin);
      continue;
    }
    for (const n of APRES_ECHEANCE) {
      // Une information datée se rappelle le jour même ; elle n'est jamais « en retard ».
      if (n === 0 || aSuivre(e.type)) poser(jourPlus(e.echeance, n), reglages.rappelMatin, critique);
    }
    if (reglages.rappelVeille) poser(jourPlus(e.echeance, -1), reglages.rappelVeille);
    if (e.heure) {
      const avant = new Date(new Date(`${e.echeance}T${e.heure}`).getTime() - AVANCE_MIN * 60_000);
      // Dit moins d'une demi-heure avant : sonner à l'heure dite plutôt que jamais.
      const quand = avant.getTime() > maintenant.getTime() ? avant : new Date(`${e.echeance}T${e.heure}`);
      const local = new Date(quand.getTime() - quand.getTimezoneOffset() * 60_000).toISOString();
      poser(local.slice(0, 10), local.slice(11, 16), true);
    }
  }

  const fin = maintenant.getTime() + HORIZON_JOURS * 86_400_000;
  return [...locaux]
    .map((l) => new Date(l).getTime())
    .filter((t) => t > maintenant.getTime() && t <= fin)
    .sort((a, b) => a - b)
    .slice(0, INSTANTS_MAX)
    .map((t) => new Date(t).toISOString());
}
