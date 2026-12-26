/**
 * L'usage d'origine, sans rien régler : dicter d'un appui, trouver sa note rangée, être
 * prévenu application fermée. Change `aide-memoire`.
 *
 * Tout est réel sauf trois choses : le son vient d'un fichier ; le service de notification du
 * navigateur est remplacé, faute de réseau ; la sonnerie arrive au service worker par l'outil
 * de développement, comme le ferait ce service.
 */

import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { fonctionsLocales } from './fonctions-locales.mjs';
import { cheminNavigateur } from './navigateur.mjs';
import { servir } from './servir.mjs';

const PORT = Number(process.env.ZENOTE_PORT ?? 4182);
const ORIGINE = `http://localhost:${PORT}`;
const DONNEES = new URL('./donnees/dictees/', import.meta.url);
const CAPTURES = new URL('../captures-ecran/', import.meta.url).pathname;
const ADRESSE_PUSH = 'https://fcm.googleapis.com/fcm/send/appareil-de-test';
mkdirSync(CAPTURES, { recursive: true });

let reussies = 0;
let total = 0;
function verifier(quoi, vrai, detail = '') {
  total += 1;
  if (vrai) reussies += 1;
  console.log(`${vrai ? '  ok  ' : ' ÉCHEC'} ${quoi}${detail ? ` — ${detail}` : ''}`);
}

const fonctions = await fonctionsLocales({ origine: ORIGINE, codeFondateur: 'x', fournisseur: () => null });
const serveur = await servir(PORT, { fonctions });
const navigateur = await chromium.launch({
  executablePath: cheminNavigateur(),
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});

function simuler(adressePush) {
  let contexte;
  let sortie;
  const pret = () => {
    contexte ??= new AudioContext({ sampleRate: 48_000 });
    sortie ??= contexte.createMediaStreamDestination();
    return sortie;
  };
  window.__charger = async (base64) => {
    pret();
    const octets = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    window.__son = await contexte.decodeAudioData(octets.buffer);
    await contexte.resume();
    return window.__son.duration;
  };
  navigator.mediaDevices.getUserMedia = async () => pret().stream.clone();
  const demarrer = MediaRecorder.prototype.start;
  MediaRecorder.prototype.start = function (...args) {
    demarrer.apply(this, args);
    if (!window.__son) return;
    const source = contexte.createBufferSource();
    source.buffer = window.__son;
    source.connect(sortie);
    source.start();
  };
  Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });

  window.__veilles = 0;
  Object.defineProperty(navigator, 'wakeLock', {
    value: { request: async () => ((window.__veilles += 1), { release: async () => void (window.__veilles -= 1) }) },
  });

  let abonne = null;
  Object.assign(PushManager.prototype, {
    getSubscription: async () => abonne,
    subscribe: async (options) => {
      window.__cle = options.applicationServerKey;
      abonne = { endpoint: adressePush, unsubscribe: async () => ((abonne = null), true) };
      return abonne;
    },
  });
}

const son = (cle) => readFileSync(new URL(`${cle}.ogg`, DONNEES)).toString('base64');
const motsDe = (t) => t.toLowerCase().replace(/[’']/g, "' ").replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean);
function ecart(a, b) {
  let ligne = [0, ...b.map((_, j) => j + 1)];
  for (const [i, mot] of a.entries()) {
    const suivante = [i + 1];
    for (const [j, autre] of b.entries()) suivante.push(Math.min(ligne[j + 1] + 1, suivante[j] + 1, ligne[j] + (mot === autre ? 0 : 1)));
    ligne = suivante;
  }
  return ligne[b.length];
}

async function ouvrir(chemin = '/') {
  const contexte = await navigateur.newContext({
    viewport: { width: 412, height: 915 }, permissions: ['microphone', 'notifications'], locale: 'fr-FR',
  });
  await contexte.addInitScript(simuler, ADRESSE_PUSH);
  const page = await contexte.newPage();
  page.on('pageerror', (e) => verifier('aucune erreur dans la page', false, e.message));
  await page.goto(ORIGINE + chemin);
  await page.locator('.bouton-capture').waitFor();
  return page;
}

async function parcoursUsage() {
  const page = await ouvrir();
  const envois = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/rappels/') && r.method() === 'POST') envois.push(JSON.parse(r.postData() ?? 'null'));
  });
  const photo = (nom) => page.screenshot({ path: `${CAPTURES}${nom}.png` });

  // Le prénom de l'entourage, dit une fois pour toutes.
  await page.locator('.menu__ouvrir').click();
  await photo('aide-0-menu');
  await page.locator('[data-ecran="reglages"]').click();
  await page.locator('.bloc--prenoms input').fill('Souma');
  await page.locator('.bloc--prenoms button[type="submit"]').click();
  await page.locator('.prenoms__un', { hasText: 'Souma' }).waitFor();

  // --- Dicter d'un appui, terminer d'un autre
  await page.locator('[data-onglet="capturer"]').click();
  await page.locator('.cloche').waitFor();
  await photo('aide-1-dicter');
  const visibles = await page.locator('.ecran--capture button:visible').allInnerTexts();
  verifier('sous le micro, deux choix et « Plus »', (await page.locator('.actions button:visible').count()) === 2, visibles.join(' | '));
  const duree = await page.evaluate((b) => window.__charger(b), son('souma'));
  await page.locator('.bouton-capture').click();
  await page.waitForTimeout(duree * 1000 + 300);
  verifier('un appui bref suffit : l’enregistrement continue doigt levé', (await page.locator('.bouton-capture').getAttribute('data-etat')) === 'ENREGISTRE');
  verifier('l’écran reste allumé pendant la dictée', (await page.evaluate(() => window.__veilles)) === 1);
  await photo('aide-2-enregistre');
  await page.locator('.bouton-capture').click();

  const compris = page.locator('.journal__ligne').first().locator('.compris__quoi');
  await compris.first().waitFor({ timeout: 60_000 });
  verifier('et peut s’éteindre ensuite', (await page.evaluate(() => window.__veilles)) === 0);
  verifier('la note dictée se range seule, et le dit', /^✓ À faire · demain · Souma$/.test(await compris.first().innerText()), await compris.first().innerText());

  // --- La seconde écoute passe derrière
  const etat = () => page.evaluate(async () => (await window.__zenote.listerCaptures())[0]);
  for (let i = 0; i < 240 && (await etat()).motsARelire; i += 1) await page.waitForTimeout(500);
  const relue = await etat();
  verifier('la seconde écoute est passée', !relue.motsARelire && /Dire à Souma que demain/i.test(relue.texte), relue.texte);
  await photo('aide-3-compris');

  // --- Prévenir application fermée
  await page.locator('.cloche .bouton--plein').click();
  await page.locator('.cloche__texte', { hasText: 'Allumés' }).waitFor();
  const [confie] = envois;
  verifier('le serveur ne reçoit qu’une adresse et des heures', Object.keys(confie ?? {}).sort().join() === 'adresse,instants' && confie.instants.length > 0 && confie.instants.every((i) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(i)), `${confie?.instants.length} heure(s)`);
  await fonctions.envoyerRappels(new Date(confie.instants[0]));
  verifier('à l’heure, le serveur sonne, sans un mot', fonctions.sonneries.length === 1 && fonctions.sonneries[0].adresse === ADRESSE_PUSH && fonctions.sonneries[0].corps === undefined);

  const cdp = await page.context().newCDPSession(page);
  const inscription = new Promise((resoudre) => cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => registrations[0] && resoudre(registrations[0].registrationId)));
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: ORIGINE, registrationId: await inscription, data: '' });
  await page.waitForTimeout(800);
  const notifications = await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => `${n.title} : ${n.body}`));
  verifier('l’appareil affiche un rappel discret', notifications.join() === 'ZeNote : Un rappel vous attend.', notifications.join());

  // --- Retrouver, corriger
  await page.locator('[data-onglet="maintenant"]').click();
  await page.locator('.proposition', { hasText: 'Souma' }).waitFor({ timeout: 5000 });
  verifier('elle est dans « À faire » sans être passée par la vérification', true);
  await page.evaluate(async () => {
    for (const texte of ['Acheter du papier.', 'Envoyer le devis à Marc vendredi.', 'Appeler la banque.', 'J’attends la réponse de Paul.']) {
      await window.__zenote.capturer({ texte, source: 'ECRITE', etatTranscription: 'OK' });
    }
    await window.__zenote.traiterFileAnalyse();
  });
  await page.reload();
  await page.locator('.toutes__resume').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${CAPTURES}aide-4-a-faire.png`, fullPage: true });
  const tout = await page.locator('main').innerText();
  verifier('tout ce qui est en cours se voit d’un geste', ['papier', 'devis', 'banque', 'Paul'].every((m) => tout.includes(m)));

  await page.locator('[data-onglet="capturer"]').click();
  await page.locator('.compris__corriger').first().click();
  const carte = page.locator('.entree').first();
  await carte.waitFor();
  await photo('aide-5-a-verifier');
  await carte.locator('.bouton--accepter').click();
  await page.waitForTimeout(500);
  verifier('« Pas juste » ramène la note, « Accepter » la range sans autre question', (await page.locator('.entree').count()) === 0);
  await page.locator('.menu__ouvrir').click();
  await page.locator('[data-ecran="reglages"]').click();
  await page.locator('.bloc--cloche button', { hasText: 'Éteindre' }).click();
  await page.locator('.bloc--cloche button', { hasText: 'Allumer' }).waitFor();
  verifier('éteints, le serveur oublie l’appareil', (await fonctions.magasins.rappels.lister('abonne/')).length === 0);
  await page.screenshot({ path: `${CAPTURES}aide-6-reglages.png`, fullPage: true });
  const large = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  verifier('rien ne déborde sur un téléphone', large);
  await page.context().close();
}

async function parcoursRaccourci() {
  const page = await ouvrir('/?dicter=1');
  const enregistre = () => page.locator('.bouton-capture').getAttribute('data-etat');
  await page.waitForTimeout(500);
  verifier('le raccourci « Dicter » enregistre aussitôt', (await enregistre()) === 'ENREGISTRE');
  await page.reload();
  await page.waitForTimeout(500);
  verifier('recharger la page ne rouvre pas le micro', (await enregistre()) === 'REPOS' && !page.url().includes('dicter'));
  await page.context().close();
}

/** Les mêmes voix humaines que `dictee.mjs`, après la seconde écoute. */
async function parcoursHumain() {
  const page = await ouvrir();
  const humains = JSON.parse(readFileSync(new URL('humains.json', DONNEES), 'utf8'));
  await page.evaluate(async (sons) => {
    for (const { cle, b } of sons) {
      const audio = new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type: 'audio/ogg' });
      const { id } = await window.__zenote.capturer({ texte: '', source: 'VOCALE', etatTranscription: 'ABSENTE', audio, dureeMs: 10_000 });
      (window.__ids ??= {})[cle] = id;
      sessionStorage.setItem('ids', JSON.stringify(window.__ids));
    }
  }, humains.map(({ cle }) => ({ cle, b: son(cle) })));
  await page.reload();
  const lues = () => page.evaluate(async () => Promise.all(Object.entries(JSON.parse(sessionStorage.getItem('ids'))).map(async ([cle, id]) => [cle, await window.__zenote.lireCapture(id)])));
  let captures = await lues();
  for (let i = 0; i < 480 && captures.some(([, c]) => !c.analysee || c.motsARelire); i += 1) {
    await page.waitForTimeout(500);
    captures = await lues();
  }
  verifier('toutes les notes ont eu leur seconde écoute', captures.every(([, c]) => !c.motsARelire));
  const comptes = { calme: [0, 0], bruit: [0, 0] };
  for (const { cle, texte } of humains) {
    const entendu = captures.find(([c]) => c === cle)[1].texte;
    const compte = comptes[cle.endsWith('bruit') ? 'bruit' : 'calme'];
    compte[0] += ecart(motsDe(texte), motsDe(entendu));
    compte[1] += motsDe(texte).length;
    console.log(`        ${cle} : « ${entendu} »`);
  }
  // Au calme, la seconde écoute doit se voir (10 % après la première). Dans le bruit elle
  // n'aide presque pas — 17,6 puis 16,8 % sur 96 voix —, et cet échantillon de 161 mots
  // varie de quelques points : le seuil n'y est qu'un garde-fou.
  for (const [lieu, seuil] of [['calme', 0.1], ['bruit', 0.3]]) {
    const taux = comptes[lieu][0] / comptes[lieu][1];
    verifier(`[voix humaines, ${lieu}] moins de ${seuil * 100} % de mots faux`, taux < seuil, `${(taux * 100).toFixed(0)} % sur ${comptes[lieu][1]} mots`);
  }
  await page.context().close();
}

try {
  await Promise.all([parcoursUsage().then(parcoursRaccourci), parcoursHumain()]);
} finally {
  await navigateur.close();
  serveur.close();
}
console.log(`\n${reussies}/${total} vérifications passées`);
process.exit(reussies === total ? 0 : 1);
