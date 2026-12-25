/**
 * Les rappels application fermée, vus de l'appareil.
 *
 * Spec `rappels-fermes`. L'appareil envoie l'adresse que son navigateur lui a donnée et des
 * heures ; rien d'autre. Coffre fermé, il ne peut pas relire les notes : les heures déjà
 * confiées restent bonnes.
 */

import { assurerCoffreCharge } from '../securite/coffre.ts';
import { ecrireReglage, lireReglages, listerCaptures, listerElements } from '../stockage/depot.ts';
import { instantsDeRappel } from './rappelsPlanifies.ts';

export type EtatCloche = 'INDISPONIBLE' | 'REFUSEE' | 'ETEINTE' | 'ALLUMEE';

export function clochePossible(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function etatCloche(): Promise<EtatCloche> {
  if (!clochePossible()) return 'INDISPONIBLE';
  if (Notification.permission === 'denied') return 'REFUSEE';
  return (await lireReglages()).rappelsFermes && Notification.permission === 'granted' ? 'ALLUMEE' : 'ETEINTE';
}

async function demander(action: string, corps?: unknown): Promise<Response> {
  return fetch(`/api/rappels/${action}`, {
    method: corps === undefined ? 'GET' : 'POST',
    ...(corps === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) }),
    credentials: 'omit',
    // L'envoi part souvent au moment où l'on quitte l'application.
    keepalive: corps !== undefined,
  });
}

async function abonnement(creer: boolean): Promise<PushSubscription | null> {
  const service = await navigator.serviceWorker.ready;
  const existant = await service.pushManager.getSubscription();
  if (existant || !creer) return existant;
  const reponse = await demander('cle');
  if (!reponse.ok) throw new Error('serveur de rappels injoignable');
  const { cle } = (await reponse.json()) as { cle: string };
  return service.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle });
}

/** Les dernières heures confiées : inutile de renvoyer les mêmes. */
let confiees = '';

/** Recalcule les heures et les confie au serveur. Sans effet si la cloche est éteinte. */
export async function synchroniserCloche(maintenant: Date = new Date()): Promise<void> {
  if ((await etatCloche()) !== 'ALLUMEE') return;
  if ((await assurerCoffreCharge()) === 'VERROUILLE') return;
  const reglages = await lireReglages();
  const creeLe = new Map((await listerCaptures()).map((c) => [c.id, c.creeLe]));
  const elements = (await listerElements()).map((e) => ({
    ...e,
    creeLe: creeLe.get(e.captureId) ?? maintenant.toISOString(),
  }));
  const instants = instantsDeRappel(elements, reglages, maintenant);
  const abonne = await abonnement(true);
  if (!abonne) return;
  const corps = { adresse: abonne.endpoint, instants };
  const empreinte = JSON.stringify(corps);
  if (empreinte === confiees) return;
  if ((await demander('rappels', corps)).ok) confiees = empreinte;
}

/** Allume la cloche : demande la permission, s'abonne, confie les heures. À appeler d'un geste. */
export async function allumerCloche(): Promise<EtatCloche> {
  if (!clochePossible()) return 'INDISPONIBLE';
  if ((await Notification.requestPermission()) !== 'granted') return etatCloche();
  await abonnement(true);
  await ecrireReglage('rappelsFermes', true);
  confiees = '';
  try {
    await synchroniserCloche();
    if (confiees === '') throw new Error('heures non confiées');
  } catch (erreur) {
    // Ne jamais laisser croire que l'on préviendra si le serveur n'a rien reçu.
    await ecrireReglage('rappelsFermes', false);
    throw erreur;
  }
  return 'ALLUMEE';
}

export async function eteindreCloche(): Promise<void> {
  await ecrireReglage('rappelsFermes', false);
  confiees = '';
  const abonne = await abonnement(false).catch(() => null);
  if (!abonne) return;
  await demander('arreter', { adresse: abonne.endpoint }).catch(() => undefined);
  await abonne.unsubscribe();
}

/** Fait sonner tout de suite, pour vérifier que le téléphone laisse passer. */
export async function essayerCloche(): Promise<boolean> {
  const abonne = await abonnement(false);
  return abonne !== null && (await demander('essai', { adresse: abonne.endpoint })).ok;
}
