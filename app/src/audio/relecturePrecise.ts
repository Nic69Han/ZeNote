/**
 * La relecture précise : un second moteur réécoute une note déjà transcrite.
 *
 * Change `aide-memoire`, décision 4. Le moteur rapide rend le texte tout de suite ; celui-ci
 * se trompe moins (6,8 % de mots faux au lieu de 10,6 % sur 48 voix humaines au calme) mais
 * pèse 207 Mo et va moins vite. Il passe donc derrière, sur les notes courtes, et rien ne
 * l'attend.
 */

import { fusionner } from './fusion.ts';
import type { MotEntendu } from './parole.ts';
import { dechargerMoteur, decoderEnSignal, remonter } from './transcripteurLocal.ts';

const FREQUENCE = 16000;
/** Le modèle a appris sur des extraits courts : au-delà, il s'égare. */
const MORCEAU_MAX_S = 24;
const MORCEAU_MIN_S = 8;
const DELAI_MS = 180_000;
/** Le premier chargement comprend le téléchargement. Interrompu, il reprend où il en était. */
const DELAI_CHARGEMENT_MS = 900_000;
/**
 * Compte les relectures parties et jamais revenues. Un téléphone qui manque de mémoire ferme
 * l'onglet sans prévenir : sans ce compte, la même note le refermerait à chaque ouverture.
 */
const CLE_DEPARTS = 'zenote-relectures-interrompues';
const INTERRUPTIONS_MAX = 2;
const departs = () => Number(localStorage.getItem(CLE_DEPARTS) ?? 0);
const RESERVE = 'zenote-modele-precis-v1';

interface Connexion {
  type?: string;
  saveData?: boolean;
}

/** Vrai si l'appareil a de quoi faire tourner le modèle. */
export function relecturePossible(): boolean {
  const memoire = (navigator as { deviceMemory?: number }).deviceMemory;
  return typeof Worker !== 'undefined' && typeof caches !== 'undefined' && memoire !== undefined && memoire >= 4;
}

/** Vrai si le modèle est déjà là, ou si le télécharger ne coûtera rien à l'utilisateur. */
export async function relecturePrete(): Promise<boolean> {
  if (!relecturePossible() || departs() >= INTERRUPTIONS_MAX) return false;
  if (await relectureGardee()) return true;
  const connexion = (navigator as { connection?: Connexion }).connection;
  if (!navigator.onLine || connexion?.saveData || connexion?.type === 'cellular') return false;
  const { quota = 0, usage = 0 } = (await navigator.storage?.estimate?.()) ?? {};
  return quota - usage > 600_000_000;
}

/** Vrai si le modèle est déjà sur l'appareil. */
export async function relectureGardee(): Promise<boolean> {
  try {
    return (await (await caches.open(RESERVE)).match('/modeles/precis-v1/tokens.txt.0.part')) !== undefined;
  } catch {
    return false;
  }
}

/**
 * Où couper une note longue : dans son plus long silence, jamais au milieu d'un mot.
 * Rend les rangs des mots qui ouvrent chaque morceau.
 */
export function decoupes(mots: MotEntendu[]): number[] {
  const debuts = [0];
  let ouverture = 0;
  while (mots.length > 0 && mots[mots.length - 1].fin - mots[ouverture].debut > MORCEAU_MAX_S) {
    let choix = -1;
    let silence = -1;
    for (let i = ouverture + 1; i < mots.length; i += 1) {
      if (mots[i - 1].fin - mots[ouverture].debut > MORCEAU_MAX_S) break;
      const pause = mots[i].debut - mots[i - 1].fin;
      const assezLong = mots[i - 1].fin - mots[ouverture].debut >= MORCEAU_MIN_S;
      if ((assezLong || choix < 0) && pause >= silence) {
        silence = pause;
        choix = i;
      }
    }
    if (choix < 0) break;
    debuts.push(choix);
    ouverture = choix;
  }
  return debuts;
}

/** Relit une note. Rend ses mots, corrigés là où la seconde écoute est crédible. */
export async function relire(audio: Blob, mots: MotEntendu[]): Promise<MotEntendu[]> {
  if (mots.length === 0) return mots;
  const signal = remonter(await decoderEnSignal(audio));
  // Les deux moteurs ensemble ne tiendraient pas dans la mémoire d'un téléphone.
  dechargerMoteur();

  const ouvrier = new Worker('/moteur/precis-v1/ouvrier.js');
  const reponse = (delai = DELAI_MS) =>
    new Promise<string>((resoudre, rejeter) => {
      const minuterie = setTimeout(() => rejeter(new Error('relecture trop longue')), delai);
      ouvrier.onmessage = ({ data }: MessageEvent<{ type: string; texte?: string; message?: string }>) => {
        clearTimeout(minuterie);
        if (data.type === 'erreur') rejeter(new Error(data.message));
        else resoudre(data.texte ?? '');
      };
      ouvrier.onerror = (e) => {
        clearTimeout(minuterie);
        rejeter(new Error(e.message || 'la relecture ne se charge pas'));
      };
    });

  try {
    localStorage.setItem(CLE_DEPARTS, String(departs() + 1));
    await reponse(DELAI_CHARGEMENT_MS);
    const debuts = decoupes(mots);
    const relus: MotEntendu[] = [];
    for (const [n, debut] of debuts.entries()) {
      const suivant = debuts[n + 1] ?? mots.length;
      const partie = mots.slice(debut, suivant);
      const milieu = (rang: number) => (mots[rang - 1].fin + mots[rang].debut) / 2;
      const de = debut === 0 ? 0 : milieu(debut);
      const a = suivant === mots.length ? signal.length / FREQUENCE : milieu(suivant);
      const attendu = reponse();
      ouvrier.postMessage({ echantillons: signal.slice(Math.floor(de * FREQUENCE), Math.ceil(a * FREQUENCE)) });
      relus.push(...fusionner(partie, await attendu));
    }
    return relus;
  } finally {
    localStorage.removeItem(CLE_DEPARTS);
    ouvrier.terminate();
  }
}
