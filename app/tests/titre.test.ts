/** L'action en titre, la date à sa place (change `aide-memoire`). */

import { describe, expect, it } from 'vitest';
import { analyser } from '../src/analyse/index.ts';
import { repererMoment } from '../src/analyse/heures.ts';

const JOUR = '2026-12-30';
const lire = (phrase: string) => analyser(phrase, 'c-1', JOUR).elements.map((e) => [e.texte, e.echeance ?? null]);

describe('la date dite d’abord ne sert pas de titre', () => {
  it.each([
    ['demain à quinze heures appeler souma', 'Appeler souma', '2026-12-31'],
    ['alors demain matin euh penser à acheter du pain', 'Acheter du pain', '2026-12-31'],
    ['Vendredi, il faut que j’envoie le devis à Karim.', 'Envoyer le devis à Karim.', '2027-01-01'],
    ['le quinze janvier payer la taxe foncière', 'Payer la taxe foncière', '2027-01-15'],
    ['Jeudi quatorze heures, réunion budget.', 'Réunion budget.', '2026-12-31'],
    ['Dire à Souma que demain elle doit monter des meubles.', 'Dire à Souma qu’elle doit monter des meubles.', '2026-12-31'],
  ])('%s', (phrase, titre, echeance) => {
    expect(lire(phrase)).toEqual([[titre, echeance]]);
  });

  it('le passage source reste mot pour mot', () => {
    const phrase = 'Demain à quinze heures appeler Souma.';
    const [e] = analyser(phrase, 'c-1', JOUR).elements;
    expect(phrase.slice(e.debutCar, e.finCar)).toBe(phrase);
  });

  it('une tâche reste une tâche quand la date la précède', () => {
    expect(analyser('ce soir sortir les poubelles', 'c-1', JOUR).elements[0].type).toBe('TACHE');
  });
});

describe('une pause après la date ne fait pas deux notes', () => {
  it('la date avant', () => {
    expect(lire('Demain matin à neuf heures. Appeler la banque.')).toEqual([['Appeler la banque.', '2026-12-31']]);
  });
  it('la date après coup', () => {
    expect(lire('Envoyer le mail à la mairie. Demain matin.')).toEqual([['Envoyer le mail à la mairie.', '2026-12-31']]);
  });
  it('une date seule reste une note', () => {
    expect(lire('Demain.')).toEqual([['Demain.', '2026-12-31']]);
  });
  it('chaque action garde la sienne', () => {
    expect(lire('ce soir sortir les poubelles et demain amener la voiture au garage')).toEqual([
      ['Sortir les poubelles', '2026-12-30'],
      ['Amener la voiture au garage', '2026-12-31'],
    ]);
  });
});

describe('ce qui porte le sens reste', () => {
  it.each([
    'La réunion de mardi est annulée.',
    'Ne pas envoyer le contrat à Paul avant lundi.',
    'Il ne faut pas que j’oublie mon passeport.',
    'Trois heures de route prévues lundi.',
    'Karim doit me rendre le badge vendredi.',
  ])('%s', (phrase) => {
    expect(lire(phrase)[0][0]).toBe(phrase);
  });

  it('une autre date que celle retenue reste lisible', () => {
    expect(lire('Mardi préparer le dossier pour après-demain')).toEqual([
      ['Mardi préparer le dossier pour après-demain', '2027-01-01'],
    ]);
  });
});

it('l’heure dite juste après le jour est comprise', () => {
  const dit = new Date(2026, 11, 30, 9, 0);
  expect(repererMoment('jeudi quatorze heures réunion budget', '2026-12-31', dit)?.heure).toBe('14:00');
  expect(repererMoment('trois heures de route lundi', '2027-01-04', dit)).toBeNull();
});
