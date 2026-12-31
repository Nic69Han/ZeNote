/** L'analyse face à ce que le moteur vocal écrit vraiment. */

import { describe, expect, it } from 'vitest';
import { analyser } from '../src/analyse/index.ts';
import { actionEnTete, infinitifEntendu } from '../src/analyse/formes.ts';

const JOUR = '2026-12-24';
const un = (texte: string) => analyser(texte, 'c', JOUR).elements[0];

describe('spec dictee — « Infinitif entendu autrement »', () => {
  it.each(['Rappelez Sophie demain', 'Signé le bail', 'Et prévenir les autres', 'Vérifiez l’assurance', 'Est classé l’original', 'Ne pas oublié les clés', 'Pensez à la salle'])(
    '« %s » est une tâche', (t) => expect(un(t).type).toBe('TACHE'),
  );
  it.each(['Le loyer augmente de trois pour cent', 'Camille m’a dit qu’elle serait absente', 'Il doit changer de bureau', 'Je note démarrage en mars'])(
    '« %s » reste une information', (t) => expect(un(t).type).toBe('INFORMATION'),
  );
  it('ne prend pas n’importe quel mot en -ez pour un verbe', () => {
    expect(infinitifEntendu('assez')).toBeNull();
    expect(infinitifEntendu('rendez')).toBe('rendre');
    expect(actionEnTete(['la', 'salle'])).toBeNull();
  });
});

it('« Dire à Souma que demain elle doit monter des meubles »', () => {
  expect(un('Dire à Souma que demain elle doit monter des meubles.')).toMatchObject({ type: 'TACHE', interlocuteur: 'Souma', echeance: '2026-12-25' });
});

describe('attentes et engagements entendus', () => {
  it('« Paul dois me renvoyer » est une attente envers Paul', () => {
    expect(un('Paul dois me renvoyer le contrat')).toMatchObject({ type: 'ATTENTE', interlocuteur: 'Paul' });
  });
  it('« je dois me renseigner » n’en est pas une', () => expect(un('Je dois me renseigner').type).toBe('TACHE'));
  it('« je m’en occupe » engage', () => expect(un("Je m'en occupe").type).toBe('ENGAGEMENT'));
});

describe('spec dictee — « Prénom en complément direct »', () => {
  it.each([['Rappeler Sophie demain', 'Sophie'], ['Il faut que je relance Marc sur la facture', 'Marc'], ['Relancer Nadia', 'Nadia'], ['Prévenir Marc Dupuis', 'Marc Dupuis']])(
    '%s → %s', (t, nom) => expect(un(t).interlocuteur).toBe(nom),
  );
  it('préfère la personne au lieu', () => {
    expect(un('Rappeler Sophie pour le chantier de Bron').interlocuteur).toBe('Sophie');
    expect(un('Relire le devis du chantier de Bron').interlocuteur).toBeNull();
  });
});

describe('spec dictee — « Date en toutes lettres »', () => {
  it.each([
    ['avant le douze janvier', '2027-01-12'], ['au premier mars', '2027-03-01'], ['pour le trente et un décembre', '2026-12-31'],
    ['la date du vingt-deux juin', '2027-06-22'],
  ])('%s → %s', (t, date) => expect(un(`Rendre le dossier ${t}`).echeance).toBe(date));
  it('n’invente pas un 31 février', () => expect(un('Rendre le dossier le trente et un février').echeance).toBeNull());
});

it('« de main » entendu pour « demain »', () => {
  expect(un('Thomas doit m’envoyer les plans de main.').echeance).toBe('2026-12-25');
  expect(un('Un coup de main pour le déménagement').echeance).toBeNull();
});

describe('politesses', () => {
  it('« merci à tous » au fil d’une dictée ne donne rien à trancher', () => {
    expect(analyser('Réserver la salle. Merci à tous.', 'c', JOUR).elements).toHaveLength(1);
  });
  it('mais une note qui ne dit que ça ne disparaît pas', () => {
    expect(analyser('Merci beaucoup', 'c', JOUR).elements).toHaveLength(1);
  });
});
