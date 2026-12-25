/**
 * `/api/rappels` — garder des heures, et sonner à ces heures.
 *
 * Change `aide-memoire`. Ce que le serveur reçoit tient en deux champs : l'adresse de
 * notification de l'appareil, donnée par son navigateur, et une liste d'instants. Tout
 * autre champ est refusé plutôt qu'ignoré : aucun texte ne doit pouvoir arriver ici, même
 * par une erreur de l'application.
 *
 * Pas de compte : l'adresse de notification est elle-même un secret, que seul l'appareil
 * connaît. Qui l'a peut remplacer ou effacer ses heures, et rien d'autre.
 */

import { empreinte, type Magasin } from '../partage/magasin.ts';
import { adresseAdmise, clesVapid, sonner, type IssueSonnerie } from '../partage/webpush.ts';

export interface Abonne {
  adresse: string;
  /** Instants à venir, en millisecondes, triés. */
  instants: number[];
  essaiLe?: number;
}

export interface Dependances {
  magasin: Magasin;
  origineAutorisee: (origine: string, requete: Request) => boolean;
  contact: string;
  maintenant?: () => Date;
  appeler?: typeof fetch;
}

const INSTANTS_MAX = 100;
const HORIZON_MS = 40 * 86_400_000;
const CORPS_MAX = 8000;
/** L'outil est personnel : au-delà, quelqu'un d'autre s'en sert. */
const ABONNES_MAX = 200;
const ENTRE_DEUX_ESSAIS_MS = 10_000;
/** Un rappel plus vieux n'a plus de sens : le serveur était arrêté. */
const TROP_TARD_MS = 3 * 3600_000;

const json = (statut: number, corps: unknown) =>
  new Response(JSON.stringify(corps), {
    status: statut,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const cleDe = async (adresse: string) => `abonne/${await empreinte(adresse)}`;

export async function traiterRappels(requete: Request, d: Dependances): Promise<Response> {
  const action = new URL(requete.url).pathname.replace(/\/+$/, '').split('/').pop();
  if (requete.method === 'GET' && action === 'cle') {
    return json(200, { cle: (await clesVapid(d.magasin)).publique });
  }
  if (requete.method !== 'POST') return json(405, { motif: 'methode-refusee' });
  if (!d.origineAutorisee(requete.headers.get('origin') ?? '', requete)) return json(403, { motif: 'origine-refusee' });

  const texte = await requete.text();
  if (texte.length > CORPS_MAX) return json(413, { motif: 'trop-long' });
  let corps: Record<string, unknown>;
  try {
    corps = JSON.parse(texte) as Record<string, unknown>;
  } catch {
    return json(400, { motif: 'illisible' });
  }
  if (corps === null || typeof corps !== 'object' || !adresseAdmise(corps.adresse)) {
    return json(400, { motif: 'adresse-refusee' });
  }
  const adresse = corps.adresse;
  const cle = await cleDe(adresse);
  const champs = Object.keys(corps).sort().join();
  const maintenant = (d.maintenant ?? (() => new Date()))();

  if (action === 'arreter' && champs === 'adresse') {
    await d.magasin.supprimer(cle);
    return json(200, { arrete: true });
  }

  const connu = await d.magasin.lire<Abonne>(cle);

  if (action === 'essai' && champs === 'adresse') {
    if (!connu) return json(404, { motif: 'inconnu' });
    if (maintenant.getTime() - (connu.valeur.essaiLe ?? 0) < ENTRE_DEUX_ESSAIS_MS) return json(429, { motif: 'trop-souvent' });
    await d.magasin.ecrire(cle, { ...connu.valeur, essaiLe: maintenant.getTime() });
    const issue = await sonner(await clesVapid(d.magasin), adresse, d.contact, maintenant, d.appeler);
    return json(issue === 'OK' ? 200 : 502, { issue });
  }

  if (action === 'rappels' && champs === 'adresse,instants') {
    const instants = corps.instants;
    if (!Array.isArray(instants) || instants.length > INSTANTS_MAX) return json(400, { motif: 'instants-refuses' });
    const lus = instants.map((i) => (typeof i === 'string' ? Date.parse(i) : NaN));
    if (lus.some((t) => Number.isNaN(t) || t > maintenant.getTime() + HORIZON_MS)) {
      return json(400, { motif: 'instants-refuses' });
    }
    if (!connu && (await d.magasin.lister('abonne/')).length >= ABONNES_MAX) return json(507, { motif: 'complet' });
    const abonne: Abonne = { adresse, instants: [...new Set(lus)].sort((a, b) => a - b), essaiLe: connu?.valeur.essaiLe };
    await d.magasin.ecrire(cle, abonne);
    return json(200, { gardes: abonne.instants.length });
  }
  return json(400, { motif: 'demande-refusee' });
}

/**
 * Sonne chez ceux dont l'heure est venue. Appelé toutes les cinq minutes.
 *
 * On sonne avant d'effacer l'heure : une panne entre les deux fait sonner deux fois, et
 * l'appareil n'affiche qu'une notification. L'inverse ferait oublier un rappel.
 */
export async function envoyerRappels(d: Dependances): Promise<Record<IssueSonnerie, number>> {
  const bilan: Record<IssueSonnerie, number> = { OK: 0, PERDU: 0, ECHEC: 0 };
  const maintenant = (d.maintenant ?? (() => new Date()))();
  const t = maintenant.getTime();
  const cles = await clesVapid(d.magasin);

  await Promise.all(
    (await d.magasin.lister('abonne/')).map(async (cle) => {
      const lu = await d.magasin.lire<Abonne>(cle);
      if (!lu) return;
      const dus = lu.valeur.instants.filter((i) => i <= t);
      if (dus.length === 0) return;
      let issue: IssueSonnerie = 'OK';
      if (dus.some((i) => i > t - TROP_TARD_MS)) {
        issue = await sonner(cles, lu.valeur.adresse, d.contact, maintenant, d.appeler);
        bilan[issue] += 1;
      }
      if (issue === 'PERDU') return d.magasin.supprimer(cle);
      // Un échec passager se retente au passage suivant, jusqu'à ce qu'il soit trop tard.
      if (issue === 'ECHEC') return;
      // Si l'appareil a envoyé de nouvelles heures entre-temps, ce sont elles qui comptent.
      await d.magasin.ecrire(cle, { ...lu.valeur, instants: lu.valeur.instants.filter((i) => i > t) }, { siVersion: lu.version });
    }),
  );
  return bilan;
}
