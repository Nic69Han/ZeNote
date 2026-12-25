/**
 * Ce que devient ce qu'on dicte, mesuré sur l'application construite.
 *
 * Les autres vérifications tapent leurs notes, avec des points et des majuscules. Le
 * moteur vocal n'en rend aucun, et l'usage principal du produit est resté cassé sans
 * qu'aucune ne le voie. Ici tout est réel : l'appui, l'enregistreur, l'encodage, le
 * moteur, l'analyse, la Revue. Seul ce que « entend » le micro est un fichier.
 *
 * Les notes sont dites par des voix de synthèse ; douze enregistrements de vraies personnes,
 * la moitié dans le bruit, mesurent ce que celles-ci ne disent pas. Voir `donnees/dictees/LISEZMOI.md`.
 */

import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { cheminNavigateur } from './navigateur.mjs';
import { servir } from './servir.mjs';

const PORT = Number(process.env.ZENOTE_PORT ?? 4181);
const DONNEES = new URL('./donnees/dictees/', import.meta.url);
const NOTES = JSON.parse(readFileSync(new URL('dictees.json', DONNEES), 'utf8'));

let reussies = 0;
let total = 0;
function verifier(quoi, vrai, detail = '') {
  total += 1;
  if (vrai) reussies += 1;
  console.log(`${vrai ? '  ok  ' : ' ÉCHEC'} ${quoi}${detail ? ` — ${detail}` : ''}`);
}

/** Un micro qui joue l'enregistrement chargé, à l'instant où l'application enregistre. */
function microSimule() {
  let contexte;
  let sortie;
  const pret = () => {
    contexte ??= new AudioContext({ sampleRate: 48_000 });
    sortie ??= contexte.createMediaStreamDestination();
    return sortie;
  };
  window.__micro = {
    async charger(base64) {
      pret();
      const octets = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      window.__micro.son = await contexte.decodeAudioData(octets.buffer);
      await contexte.resume();
      return window.__micro.son.duration;
    },
  };
  navigator.mediaDevices.getUserMedia = async () => pret().stream.clone();
  const demarrer = MediaRecorder.prototype.start;
  MediaRecorder.prototype.start = function (...args) {
    demarrer.apply(this, args);
    const source = contexte.createBufferSource();
    source.buffer = window.__micro.son;
    source.connect(sortie);
    source.start();
  };
}

const serveur = await servir(PORT);
const navigateur = await chromium.launch({
  executablePath: cheminNavigateur(),
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});

const jour = (decalage) => {
  const d = new Date();
  d.setDate(d.getDate() + decalage);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const lire = (e) => `${e.type}${e.interlocuteur ? ` · ${e.interlocuteur}` : ''}${e.echeance ? ` · ${e.echeance}` : ''} « ${e.texte} »`;

async function ouvrir() {
  const contexte = await navigateur.newContext({
    viewport: { width: 412, height: 915 }, permissions: ['microphone'], locale: 'fr-FR',
  });
  await contexte.addInitScript(microSimule);
  const page = await contexte.newPage();
  page.on('pageerror', (e) => verifier('aucune erreur dans la page', false, e.message));
  await page.goto(`http://localhost:${PORT}/`);
  await page.locator('.bouton-capture').waitFor();
  // Le premier moteur seul, et le tri à la main ; le reste se vérifie dans `aide-memoire.mjs`.
  await page.evaluate(async () => {
    await window.__zenote.ecrireReglage('triAutomatique', false);
    await window.__zenote.ecrireReglage('relecturePrecise', false);
  });
  return page;
}

/** Dicte une note par le geste réel, et attend qu'elle soit transcrite et analysée. */
async function dicter(page, note) {
  const duree = await page.evaluate(
    (b) => window.__micro.charger(b),
    readFileSync(new URL(`${note.cle}.ogg`, DONNEES)).toString('base64'),
  );
  const avant = await page.evaluate(async () => (await window.__zenote.listerCaptures()).length);
  if (note.reunion) {
    await page.getByRole('button', { name: /^enregistrer une réunion$/i }).click();
    await page.waitForTimeout(duree * 1000 + 300);
    await page.getByRole('button', { name: /arrêter l’enregistrement/i }).click();
  } else {
    const cadre = await page.locator('.bouton-capture').boundingBox();
    await page.mouse.move(cadre.x + cadre.width / 2, cadre.y + cadre.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(duree * 1000 + 300);
    await page.mouse.up();
  }
  for (let essai = 0; essai < 480; essai += 1) {
    const [capture, combien] = await page.evaluate(async () => {
      const liste = await window.__zenote.listerCaptures();
      return [liste[0], liste.length];
    });
    if (combien > avant && capture.analysee) {
      const elements = await page.evaluate((id) => window.__zenote.elementsDeCapture(id), capture.id);
      return { capture, elements: elements.sort((a, b) => a.debutCar - b.debutCar) };
    }
    await page.waitForTimeout(250);
  }
  throw new Error(`« ${note.cle} » n'a pas été transcrite en deux minutes`);
}

async function parcoursNotes() {
  const page = await ouvrir();
  for (const note of NOTES.filter((n) => !n.reunion)) {
    const { capture, elements } = await dicter(page, note);
    const entendu = `entendu : « ${capture.texte} »`;
    verifier(`[${note.cle}] ${note.attendu.length} chose(s) dite(s), autant d’éléments`, elements.length === note.attendu.length, `${elements.length} — ${entendu}`);
    note.attendu.forEach((attendu, i) => {
      const e = elements[i];
      const juste =
        e?.type === attendu.type &&
        (attendu.personne ? new RegExp(`^${attendu.personne}$`).test(e?.interlocuteur ?? '') : !e?.interlocuteur) &&
        (attendu.dans === undefined || e.echeance === jour(attendu.dans)) &&
        (attendu.quantieme === undefined || e.echeance?.endsWith(attendu.quantieme));
      verifier(`[${note.cle}] ${attendu.type}${attendu.personne ? `, ${attendu.personne}` : ''}${attendu.dans || attendu.quantieme ? ', datée' : ''}`, juste, e ? lire(e) : 'absent');
    });
    if (note.mots) verifier(`[${note.cle}] tous les mots qui comptent`, note.mots.every((m) => capture.texte.includes(m)), entendu);
    if (note.cle === 'multiple') {
      const debuts = elements.map((e) => e.debutMs);
      verifier('on réécoute chaque élément à son propre moment', debuts[0] < 1800 && debuts[1] > 2000 && debuts[2] > debuts[1] + 1500, `${debuts.join(' / ')} ms`);
    }
  }

  // Jusqu'au bout : la note de manager la plus banale, dictée, doit finir dans Maintenant.
  await page.locator('.nav__lien[data-onglet="revue"]').click();
  const entree = page.locator('.entree', { hasText: /sophie/i }).first();
  await entree.waitFor();
  await entree.locator('.bouton--accepter').click();
  await entree.locator('.bouton--plan').first().click();
  await page.waitForTimeout(700);
  await page.locator('.nav__lien[data-onglet="maintenant"]').click();
  const maintenant = await page.locator('.proposition', { hasText: /sophie/i }).first().waitFor({ timeout: 5000 }).then(() => true, () => false);
  verifier('« Rappeler Sophie demain », dictée puis acceptée, arrive dans Maintenant', maintenant);
  await page.locator('.menu__ouvrir').click();
  await page.locator('.retrait__lien[data-ecran="personnes"]').click();
  await page.waitForTimeout(600);
  const gens = await page.locator('main').innerText();
  verifier('et Sophie a sa fiche dans « Les gens »', /Sophie/.test(gens), gens.replace(/\s+/g, ' ').slice(0, 140));
  await page.context().close();
}

async function parcoursReunion() {
  const page = await ouvrir();
  const note = NOTES.find((n) => n.reunion);
  const { capture, elements } = await dicter(page, note);
  for (const e of elements) console.log(`        ${lire(e)}`);
  const plusLong = Math.max(0, ...elements.map((e) => e.texte.split(/\s+/).length));
  verifier(`[reunion] entre ${note.elementsMin} et ${note.elementsMax} éléments`, elements.length >= note.elementsMin && elements.length <= note.elementsMax, `${elements.length}`);
  verifier(`[reunion] aucun élément de plus de ${note.motsMax} mots`, plusLong <= note.motsMax, `le plus long : ${plusLong}`);
  verifier('[reunion] rien qui ne soit qu’une information', elements.every((e) => e.type !== 'INFORMATION'));
  for (const nom of note.personnes) verifier(`[reunion] ${nom} est reconnue`, elements.some((e) => e.interlocuteur === nom));
  verifier('[reunion] le texte entier reste, politesses comprises', /bonjour/i.test(capture.texte) && /journée/i.test(capture.texte));
  await page.context().close();
}

/** Ce que l'on compare : les mots, sans casse, ponctuation ni élision collée. */
const motsDe = (texte) =>
  texte.toLowerCase().replace(/[’']/g, "' ").replace(/[^\p{L}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean);

/** Combien de mots séparent deux textes : ajoutés, retirés ou remplacés. */
function ecart(a, b) {
  let ligne = b.map((_, j) => j + 1);
  ligne.unshift(0);
  for (const [i, mot] of a.entries()) {
    const suivante = [i + 1];
    for (const [j, autre] of b.entries()) {
      suivante.push(Math.min(ligne[j + 1] + 1, suivante[j] + 1, ligne[j] + (mot === autre ? 0 : 1)));
    }
    ligne = suivante;
  }
  return ligne[b.length];
}

/**
 * De vraies personnes, au calme et dans le bruit.
 *
 * C'est ce que les voix de synthèse ne disaient pas : le modèle précédent les entendait
 * presque parfaitement, et ne comprenait rien à une vraie voix.
 */
async function parcoursHumain() {
  const page = await ouvrir();
  const humains = JSON.parse(readFileSync(new URL('humains.json', DONNEES), 'utf8'));
  const comptes = { calme: [0, 0], bruit: [0, 0] };
  for (const { cle, texte } of humains) {
    const base64 = readFileSync(new URL(`${cle}.ogg`, DONNEES)).toString('base64');
    const id = await page.evaluate(async (b) => {
      const octets = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
      const audio = new Blob([octets], { type: 'audio/ogg' });
      return (await window.__zenote.capturer({ texte: '', source: 'VOCALE', etatTranscription: 'ABSENTE', audio, dureeMs: 10_000 })).id;
    }, base64);
    await page.reload();
    let capture;
    for (let essai = 0; essai < 240 && !capture?.analysee; essai += 1) {
      await page.waitForTimeout(250);
      capture = await page.evaluate((i) => window.__zenote.lireCapture(i), id);
    }
    const compte = comptes[cle.endsWith('bruit') ? 'bruit' : 'calme'];
    compte[0] += ecart(motsDe(texte), motsDe(capture?.texte ?? ''));
    compte[1] += motsDe(texte).length;
    console.log(`        ${cle} : « ${capture?.texte} »`);
  }
  for (const [lieu, seuil] of [['calme', 0.15], ['bruit', 0.25]]) {
    const taux = comptes[lieu][0] / comptes[lieu][1];
    verifier(`[voix humaines, ${lieu}] moins de ${seuil * 100} % de mots faux`, taux < seuil, `${(taux * 100).toFixed(0)} % sur ${comptes[lieu][1]} mots`);
  }
  await page.context().close();
}

try {
  await Promise.all([parcoursNotes(), parcoursReunion(), parcoursHumain()]);
} finally {
  await navigateur.close();
  serveur.close();
}
console.log(`\n${reussies}/${total} vérifications passées`);
process.exit(reussies === total ? 0 : 1);
