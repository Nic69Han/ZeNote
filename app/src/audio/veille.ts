/**
 * L'écran gardé allumé tant que le micro enregistre, note ou réunion.
 *
 * Un téléphone qui s'éteint finit par suspendre l'onglet, et l'enregistrement avec. Depuis
 * qu'un simple appui commence une note, plus aucun doigt ne tient l'écran éveillé. Le
 * navigateur relâche la demande dès que l'application passe en arrière-plan : elle se refait
 * au retour.
 */

import { enregistrementEnCours, surEnregistrement } from './enregistreur.ts';

let veille: WakeLockSentinel | null = null;

function relacher(): void {
  void veille?.release().catch(() => {});
  veille = null;
}

async function garderAllume(): Promise<void> {
  try {
    const obtenue = (await navigator.wakeLock?.request('screen')) ?? null;
    relacher();
    veille = obtenue;
    // L'enregistrement a pu s'arrêter pendant la demande.
    if (enregistrementEnCours() === null) relacher();
  } catch {
    // Batterie faible, navigateur sans cette fonction : l'enregistrement continue.
  }
}

/** À appeler une fois, au démarrage de l'application. */
export function veillerPendantEnregistrement(): void {
  surEnregistrement((enCours) => {
    if (enCours === null) relacher();
    else void garderAllume();
  });
  document.addEventListener('visibilitychange', () => {
    if (enregistrementEnCours() !== null && document.visibilityState === 'visible') void garderAllume();
  });
}
