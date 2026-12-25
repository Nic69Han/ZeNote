/** Les rappels application fermée : les heures calculées, et le serveur qui sonne. Spec `rappels-fermes`. */

import { describe, expect, it } from 'vitest';
import { magasinsEnMemoire } from '../../netlify/functions/partage/magasin.ts';
import { adresseAdmise } from '../../netlify/functions/partage/webpush.ts';
import { envoyerRappels, traiterRappels } from '../../netlify/functions/rappels/traitement.ts';
import { INSTANTS_MAX, instantsDeRappel, type ElementARappeler } from '../src/services/rappelsPlanifies.ts';

const REGLAGES = { rappelMatin: '08:00', rappelVeille: '19:00', silence: null };
const LE_24 = new Date(2026, 11, 24, 10, 0);
const element = (plus: Partial<ElementARappeler>): ElementARappeler => ({
  type: 'TACHE',
  verdict: 'ACCEPTE',
  echeance: null,
  creeLe: LE_24.toISOString(),
  ...plus,
});
const local = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const heures = (elements: ElementARappeler[], reglages: Parameters<typeof instantsDeRappel>[1] = REGLAGES) =>
  instantsDeRappel(elements, reglages, LE_24).map(local);

describe('les heures', () => {
  it('la veille au soir, le matin, puis de moins en moins souvent', () => {
    expect(heures([element({ echeance: '2026-12-25' })]).slice(0, 4)).toEqual(['24 19:00', '25 08:00', '26 08:00', '28 08:00']);
  });
  it('une demi-heure avant l’heure dite', () => {
    expect(heures([element({ echeance: '2026-12-24', heure: '15:00' })])[0]).toBe('24 14:30');
  });
  it('à l’heure dite quand il reste moins d’une demi-heure', () => {
    expect(heures([element({ echeance: '2026-12-24', heure: '10:20' })])[0]).toBe('24 10:20');
  });
  it('sans date, revient quand même', () => {
    expect(heures([element({})]).slice(0, 2)).toEqual(['26 08:00', '31 08:00']);
  });
  it('fait, écarté ou simple information : rien', () => {
    expect(heures([element({ faitLe: 'x' }), element({ verdict: 'REJETE' }), element({ verdict: 'UN_JOUR' }), element({ type: 'INFORMATION' })])).toEqual([]);
  });
  it('deux choses le même matin font un seul rappel', () => {
    const une = element({ echeance: '2026-12-25' });
    expect(heures([une, une])).toEqual(heures([une]));
  });
  it('attend la fin de la plage de silence', () => {
    const silence = { debut: '18:30', fin: '08:30' } as never;
    expect(heures([element({ echeance: '2026-12-25' })], { ...REGLAGES, silence })[0]).toBe('25 08:30');
  });
  it('reste borné', () => {
    const beaucoup = Array.from({ length: 300 }, (_, i) => element({ echeance: '2026-12-26', heure: `${String(7 + (i % 14)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}` }));
    expect(heures(beaucoup).length).toBeLessThanOrEqual(INSTANTS_MAX);
  });
});

describe('le serveur', () => {
  const ADRESSE = 'https://fcm.googleapis.com/fcm/send/abc';
  function monter(statut = 201) {
    const appels: { adresse: string; options: RequestInit }[] = [];
    let maintenant = Date.UTC(2026, 11, 24, 9, 0);
    const magasin = magasinsEnMemoire().rappels;
    const d = {
      magasin,
      origineAutorisee: (o: string) => o === 'https://zenote.example',
      contact: 'https://zenote.example',
      maintenant: () => new Date(maintenant),
      appeler: (async (adresse: string, options: RequestInit) => {
        appels.push({ adresse, options });
        return new Response(null, { status: statut });
      }) as typeof fetch,
    };
    const poster = (action: string, corps: unknown, origin = 'https://zenote.example') =>
      traiterRappels(
        new Request(`https://zenote.example/api/rappels/${action}`, { method: 'POST', headers: { origin }, body: JSON.stringify(corps) }),
        d,
      );
    return { d, appels, poster, magasin, avancer: (min: number) => (maintenant += min * 60_000) };
  }
  const dans = (min: number) => new Date(Date.UTC(2026, 11, 24, 9, min)).toISOString();

  it('sonne à l’heure, vide, une seule fois', async () => {
    const s = monter();
    expect((await s.poster('rappels', { adresse: ADRESSE, instants: [dans(10)] })).status).toBe(200);
    await envoyerRappels(s.d);
    expect(s.appels).toHaveLength(0);
    s.avancer(12);
    expect(await envoyerRappels(s.d)).toMatchObject({ OK: 1 });
    await envoyerRappels(s.d);
    expect(s.appels).toHaveLength(1);
    expect(s.appels[0].options.body).toBeUndefined();
  });

  it('signe de façon vérifiable par le service de notification', async () => {
    const s = monter();
    const { cle } = (await (await traiterRappels(new Request('https://zenote.example/api/rappels/cle'), s.d)).json()) as { cle: string };
    await s.poster('rappels', { adresse: ADRESSE, instants: [] });
    expect((await s.poster('essai', { adresse: ADRESSE })).status).toBe(200);
    const entete = new Headers(s.appels[0].options.headers).get('authorization')!;
    const [, jeton, k] = /^vapid t=(.+), k=(.+)$/.exec(entete)!;
    expect(k).toBe(cle);
    const [a, b, signature] = jeton.split('.');
    const octets = (t: string) => new Uint8Array(Buffer.from(t, 'base64url'));
    const publique = await crypto.subtle.importKey('raw', octets(cle), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publique, octets(signature), new TextEncoder().encode(`${a}.${b}`))).toBe(true);
    expect(JSON.parse(Buffer.from(b, 'base64url').toString())).toMatchObject({ aud: 'https://fcm.googleapis.com' });
  });

  it('refuse tout ce qui n’est pas une adresse et des heures', async () => {
    const s = monter();
    const bons = { adresse: ADRESSE, instants: [dans(5)] };
    expect((await s.poster('rappels', { ...bons, texte: 'Appeler Marc' })).status).toBe(400);
    expect((await s.poster('rappels', { ...bons, instants: ['Appeler Marc'] })).status).toBe(400);
    expect((await s.poster('rappels', { ...bons, adresse: 'https://interne.example/x' })).status).toBe(400);
    expect((await s.poster('rappels', bons, 'https://ailleurs.example')).status).toBe(403);
    expect((await s.poster('rappels', { ...bons, instants: Array(101).fill(dans(5)) })).status).toBe(400);
    expect(await s.magasin.lister('abonne/')).toEqual([]);
  });

  it('oublie un appareil éteint ou désabonné', async () => {
    const s = monter(410);
    await s.poster('rappels', { adresse: ADRESSE, instants: [dans(0)] });
    expect(await envoyerRappels(s.d)).toMatchObject({ PERDU: 1 });
    expect(await s.magasin.lister('abonne/')).toEqual([]);
    await s.poster('rappels', { adresse: ADRESSE, instants: [dans(0)] });
    await s.poster('arreter', { adresse: ADRESSE });
    expect(await s.magasin.lister('abonne/')).toEqual([]);
  });

  it('réessaie après un échec passager, puis renonce', async () => {
    const s = monter(503);
    await s.poster('rappels', { adresse: ADRESSE, instants: [dans(0)] });
    await envoyerRappels(s.d);
    s.avancer(5);
    await envoyerRappels(s.d);
    expect(s.appels).toHaveLength(2);
    s.avancer(400);
    await envoyerRappels(s.d);
    expect(s.appels).toHaveLength(2);
  });

  it.each(['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.pirate.example/x', 'https://127.0.0.1/', 'https://fcm.googleapis.com:8443/x', 'https://pirate-push.apple.com.example/', 'https://malpush.apple.com/x', 42])(
    'n’appelle pas %s',
    (a) => expect(adresseAdmise(a)).toBe(false),
  );
  it.each(['https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x', 'https://web.push.apple.com/x'])(
    'accepte %s',
    (a) => expect(adresseAdmise(a)).toBe(true),
  );
});
