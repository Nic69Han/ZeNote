/**
 * Sonner sur un appareil, sans rien lui dire (RFC 8030 et 8292).
 *
 * Le message part **vide** : aucun texte ne passe par ici ni par le service de Google, de
 * Mozilla, de Microsoft ou d'Apple qui réveille l'appareil. Il ne reste donc qu'une signature
 * à calculer, ce que la plate-forme sait faire seule : aucune dépendance.
 */

import { base64url, type Magasin } from './magasin.ts';

/** La paire qui identifie ce serveur auprès des services de notification. */
export interface ClesVapid {
  publique: string;
  privee: JsonWebKey;
}

/**
 * Lit la paire de clés, ou la crée au premier usage. Rien à configurer à la main, et la
 * clé privée ne quitte jamais le magasin du serveur.
 */
export async function clesVapid(magasin: Magasin): Promise<ClesVapid> {
  const lue = await magasin.lire<ClesVapid>('vapid');
  if (lue) return lue.valeur;
  const paire = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const cles: ClesVapid = {
    publique: base64url(new Uint8Array(await crypto.subtle.exportKey('raw', paire.publicKey))),
    privee: await crypto.subtle.exportKey('jwk', paire.privateKey),
  };
  if (await magasin.ecrire('vapid', cles, { siNouvelle: true })) return cles;
  // Deux premiers usages simultanés : le premier écrit l'emporte.
  return (await magasin.lire<ClesVapid>('vapid'))!.valeur;
}

const HOTES = [
  /^fcm\.googleapis\.com$/,
  /^[a-z0-9.-]+\.push\.services\.mozilla\.com$/,
  /^[a-z0-9.-]+\.notify\.windows\.com$/,
  /^(?:[a-z0-9.-]+\.)?push\.apple\.com$/,
];

/**
 * Vrai si cette adresse est celle d'un service de notification connu. Sans ce contrôle,
 * n'importe qui ferait appeler n'importe quelle adresse par le serveur.
 */
export function adresseAdmise(adresse: unknown): adresse is string {
  if (typeof adresse !== 'string' || adresse.length > 1000) return false;
  try {
    const url = new URL(adresse);
    return url.protocol === 'https:' && url.port === '' && HOTES.some((h) => h.test(url.hostname));
  } catch {
    return false;
  }
}

/** L'en-tête d'autorisation VAPID pour une adresse. */
export async function autorisation(cles: ClesVapid, adresse: string, contact: string, maintenant: Date): Promise<string> {
  const texte = (v: unknown) => base64url(new TextEncoder().encode(JSON.stringify(v)));
  const corps = `${texte({ typ: 'JWT', alg: 'ES256' })}.${texte({
    aud: new URL(adresse).origin,
    exp: Math.floor(maintenant.getTime() / 1000) + 12 * 3600,
    sub: contact,
  })}`;
  const cle = await crypto.subtle.importKey('jwk', cles.privee, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, cle, new TextEncoder().encode(corps));
  return `vapid t=${corps}.${base64url(new Uint8Array(signature))}, k=${cles.publique}`;
}

/** `PERDU` : l'appareil s'est désabonné, il n'y a plus rien à sonner. */
export type IssueSonnerie = 'OK' | 'PERDU' | 'ECHEC';

export async function sonner(
  cles: ClesVapid,
  adresse: string,
  contact: string,
  maintenant: Date,
  appeler: typeof fetch = fetch,
): Promise<IssueSonnerie> {
  try {
    const reponse = await appeler(adresse, {
      method: 'POST',
      headers: {
        authorization: await autorisation(cles, adresse, contact, maintenant),
        ttl: '14400',
        urgency: 'high',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (reponse.ok) return 'OK';
    return reponse.status === 404 || reponse.status === 410 ? 'PERDU' : 'ECHEC';
  } catch {
    return 'ECHEC';
  }
}
