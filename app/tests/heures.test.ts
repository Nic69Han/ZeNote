/** L'heure dite. Spec `rappels-fermes` — « Heure dite ». */

import { describe, expect, it } from 'vitest';
import { repererMoment } from '../src/analyse/heures.ts';

const DIT = new Date(2026, 11, 24, 10, 15);
const lire = (t: string, date: string | null = null) => repererMoment(t, date, DIT);

describe('avec une date déjà lue', () => {
  it.each([
    ['Appeler Marc demain à quinze heures', '15:00'],
    ['Appeler Marc demain à 9 h 30', '09:30'],
    ['Appeler Marc demain à 9h30', '09:30'],
    ['Appeler Marc demain à 14:45', '14:45'],
    ['Rendez-vous demain à dix heures et demie', '10:30'],
    ['Rendez-vous demain à onze heures moins le quart', '10:45'],
    ['Rendez-vous demain vers trois heures', '15:00'],
    ['Partir demain à six heures du matin', '06:00'],
    ['Dîner demain à huit heures du soir', '20:00'],
    ['Appeler demain à vingt et une heures quinze', '21:15'],
    ['Déjeuner demain à midi', '12:00'],
    ['Appeler demain soir', '18:00'],
  ])('%s → %s', (texte, heure) => expect(lire(texte, '2026-12-25')).toEqual({ date: '2026-12-25', heure }));
});

describe('sans date', () => {
  it('prend la prochaine fois qu’il est cette heure-là', () => {
    expect(lire('Appeler Marc à 11 h')).toEqual({ date: '2026-12-24', heure: '11:00' });
    expect(lire('Appeler Marc à 9 h')).toEqual({ date: '2026-12-25', heure: '09:00' });
  });
  it('compte depuis le moment où l’on a parlé', () => {
    expect(lire('Rappeler dans une heure')).toEqual({ date: '2026-12-24', heure: '11:15' });
    expect(lire('Sortir le plat dans vingt minutes')).toEqual({ date: '2026-12-24', heure: '10:35' });
    expect(lire('Rappeler dans une heure et demie')).toEqual({ date: '2026-12-24', heure: '11:45' });
  });
});

it.each(['Le contrat dure deux heures', 'Répondre à deux personnes', 'Il y a 15 heures de travail', 'Penser à la salle', 'Donner à dix clients'])(
  '« %s » ne dit pas de moment',
  (t) => expect(lire(t)).toBeNull(),
);
