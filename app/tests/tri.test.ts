/** Le tri automatique. Spec `tri-automatique`. */

import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { analyserCapture, capturer, relireNotes, traiterFileAnalyse, traiterFileTranscription } from '../src/services/pipeline.ts';
import { ajouterPrenoms, retirerPrenom } from '../src/services/prenoms.ts';
import { rangerArriere, remettreEnQuestion, SANS_DATE } from '../src/services/tri.ts';
import {
  ecrireReglage,
  elementsDeCapture,
  lireCapture,
  lireLexique,
  listerCaptures,
  majCapture,
  majElement,
  toutEffacer,
} from '../src/stockage/depot.ts';

beforeEach(async () => {
  await toutEffacer();
});

async function noter(texte: string, plus: Record<string, unknown> = {}) {
  const c = await capturer({ texte, source: 'ECRITE', etatTranscription: 'OK', audio: null });
  await majCapture(c.id, { creeLe: new Date(2026, 11, 24, 22, 0).toISOString(), ...plus });
  await analyserCapture((await lireCapture(c.id))!);
  return { id: c.id, elements: await elementsDeCapture(c.id) };
}

describe('ce qui est clair se range', () => {
  it('daté : prévu pour ce jour-là, compté depuis le jour où on l’a dit', async () => {
    const { elements } = await noter('Dire à Souma que demain elle doit monter des meubles.');
    expect(elements).toMatchObject([
      { verdict: 'ACCEPTE', echeance: '2026-12-25', interlocuteur: 'Souma', planDeclencheur: 'on est le 2026-12-25' },
    ]);
    expect(elements[0].rangeLe).toBeTruthy();
    expect(elements[0].planPoseLe).toBeTruthy();
  });
  it('sans date : au prochain créneau, sans rappel à chaque retour', async () => {
    const { elements } = await noter('Acheter du papier.');
    expect(elements).toMatchObject([{ verdict: 'ACCEPTE', planDeclencheur: SANS_DATE }]);
    expect(elements[0].planPoseLe ?? null).toBeNull();
  });
  it('garde l’heure dite', async () => {
    const { elements } = await noter('Appeler Marc demain à quinze heures.');
    expect(elements).toMatchObject([{ echeance: '2026-12-25', heure: '15:00' }]);
  });
  it('« dans une heure » se range à son heure', async () => {
    const { elements } = await noter('Rappeler Marc dans une heure.');
    expect(elements).toMatchObject([{ echeance: '2026-12-24', heure: '23:00', verdict: 'ACCEPTE' }]);
  });
  it('rien ne se range réglage éteint', async () => {
    await ecrireReglage('triAutomatique', false);
    expect((await noter('Acheter du papier.')).elements).toMatchObject([{ verdict: 'EN_ATTENTE' }]);
  });
});

describe('ce qui est douteux reste une question', () => {
  const texte = 'Appeler Marc vendredi pour le contrat.';
  const mot = (m: string) => [{ debutCar: texte.indexOf(m), finCar: texte.indexOf(m) + m.length }];
  it.each(['vendredi', 'Marc'])('« %s » mal entendu', async (m) => {
    expect((await noter(texte, { passagesIncertains: mot(m) })).elements[0].verdict).toBe('EN_ATTENTE');
  });
  it('un mot sans conséquence ne bloque pas', async () => {
    expect((await noter(texte, { passagesIncertains: mot('contrat') })).elements[0].verdict).toBe('ACCEPTE');
  });
  it('une phrase surtout mal entendue bloque', async () => {
    const passages = [{ debutCar: 0, finCar: texte.length }];
    expect((await noter(texte, { passagesIncertains: passages })).elements[0].verdict).toBe('EN_ATTENTE');
  });
});

describe('la main de l’utilisateur l’emporte', () => {
  it('« Pas juste » n’est pas défait par le rattrapage', async () => {
    const { id, elements } = await noter('Acheter du papier.');
    await remettreEnQuestion(elements[0].id);
    await rangerArriere(await listerCaptures(), new Date(2026, 11, 25));
    expect((await elementsDeCapture(id))[0]).toMatchObject({ verdict: 'EN_ATTENTE', triRefuse: true });
  });
  it('décidé après rangement, il survit à une ré-analyse', async () => {
    const { id, elements } = await noter('Acheter du papier.');
    await majElement(elements[0].id, { verdict: 'UN_JOUR' });
    await majCapture(id, { analysee: false });
    await traiterFileAnalyse();
    expect((await elementsDeCapture(id)).map((e) => e.verdict)).toContain('UN_JOUR');
  });
  it('rangé seul, une ré-analyse le remplace sans doublon', async () => {
    const { id } = await noter('Acheter du papier.');
    await majCapture(id, { analysee: false });
    await traiterFileAnalyse();
    expect(await elementsDeCapture(id)).toHaveLength(1);
  });
});

it('le rattrapage range le récent, pas l’ancien', async () => {
  await ecrireReglage('triAutomatique', false);
  const recente = await noter('Acheter du papier.');
  const ancienne = await noter('Acheter des stylos.', { creeLe: new Date(2026, 10, 1).toISOString() });
  await ecrireReglage('triAutomatique', true);
  await rangerArriere(await listerCaptures(), new Date(2026, 11, 25));
  expect((await elementsDeCapture(recente.id))[0].verdict).toBe('ACCEPTE');
  expect((await elementsDeCapture(ancienne.id))[0].verdict).toBe('EN_ATTENTE');
});

describe('la seconde écoute', () => {
  const m = (phrase: string, confiance = 1) => phrase.split(' ').map((mot, i) => ({ mot, debut: i, fin: i + 0.5, confiance }));
  async function dicter(entendu: string) {
    await capturer({ texte: '', source: 'VOCALE', etatTranscription: 'ABSENTE', audio: new Blob(['x']), dureeMs: 4000 });
    await traiterFileTranscription(async () => ({ texte: entendu, passagesIncertains: [], mots: m(entendu) }));
    return (await listerCaptures())[0].id;
  }
  const moteur = (phrase: string) => ({ prete: async () => true, relire: async () => m(phrase) });

  it('corrige le texte et refait le rangement', async () => {
    const id = await dicter('Appeler Marque demain');
    expect(await relireNotes(moteur('Appeler Marc demain'))).toBe(1);
    expect((await lireCapture(id))?.texte).toMatch(/Appeler Marc demain/);
    expect(await elementsDeCapture(id)).toMatchObject([{ interlocuteur: 'Marc', verdict: 'ACCEPTE' }]);
    expect((await lireCapture(id))?.motsARelire).toBeUndefined();
  });
  it('ne touche pas à ce qu’une personne a décidé', async () => {
    const id = await dicter('Appeler Marque demain');
    await majElement((await elementsDeCapture(id))[0].id, { verdict: 'UN_JOUR' });
    expect(await relireNotes(moteur('Appeler Marc demain'))).toBe(0);
    expect((await lireCapture(id))?.texte).toBe('Appeler Marque demain');
  });
  it('un modèle absent laisse la première écoute', async () => {
    const id = await dicter('Appeler Marc demain');
    const enPanne = { prete: async () => true, relire: async () => Promise.reject(new Error('non')) };
    expect(await relireNotes(enPanne)).toBe(0);
    expect((await lireCapture(id))?.texte).toBe('Appeler Marc demain');
  });
  it('une note dictée pendant une transcription est transcrite aussi', async () => {
    const poser = () => capturer({ texte: '', source: 'VOCALE', etatTranscription: 'ABSENTE', audio: new Blob(['x']) });
    await poser();
    let premiere = true;
    await traiterFileTranscription(async () => {
      if (premiere) await poser();
      premiere = false;
      return { texte: 'Acheter du papier', passagesIncertains: [] };
    });
    expect((await listerCaptures()).map((c) => c.texte)).toEqual(['Acheter du papier', 'Acheter du papier']);
  });
});

it('les prénoms de l’entourage s’ajoutent et se retirent', async () => {
  expect(await ajouterPrenoms('souma, Karim  nathalie')).toEqual(['Karim', 'Nathalie', 'Souma']);
  expect(await retirerPrenom('Karim')).toEqual(['Nathalie', 'Souma']);
  await retirerPrenom('Nathalie');
  await retirerPrenom('Souma');
  expect(await lireLexique()).toEqual([]);
});
