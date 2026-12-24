/**
 * De la suite de mots du moteur vocal à un texte qui se lit.
 *
 * Les pauses et les hésitations viennent de ce qui a été mesuré sur de vraies voix :
 * on s'arrête aussi au milieu des phrases, et une règle trop simple les hacherait.
 */

import { describe, expect, it } from 'vitest';
import { mettreEnForme, type MotEntendu } from '../src/audio/parole.ts';

/** « appeler le notaire /0.8/ réserver » : une pause en secondes entre barres. */
function dit(phrase: string, confiance = 1): MotEntendu[] {
  let t = 0;
  const mots: MotEntendu[] = [];
  for (const jeton of phrase.split(' ')) {
    const pause = /^\/([\d.]+)\/$/.exec(jeton);
    if (pause) t += Number(pause[1]);
    else {
      mots.push({ mot: jeton, confiance, debut: t, fin: t + 0.3 });
      t += 0.32;
    }
  }
  return mots;
}
const texte = (phrase: string) => mettreEnForme(dit(phrase)).texte;

describe('spec dictee — « Plusieurs choses dans une dictée »', () => {
  it.each([
    ['appelez le notaire /0.9/ réserver la salle /0.8/ et prévenir julien', 'Appelez le notaire. Réserver la salle. Et prévenir Julien.'],
    ['envoyer le planning avant vendredi /1/ il faut que je relance la banque', 'Envoyer le planning avant vendredi. Il faut que je relance la banque.'],
    ['signé le bail /0.7/ est classé l\'original', 'Signé le bail. Est classé l\'original.'],
    ['on décale la livraison /0.8/ nathalie doit nous rendre les plans', 'On décale la livraison. Nathalie doit nous rendre les plans.'],
    ['le budget est prêt /1/ matadi doit nous rendre les plans', 'Le budget est prêt. Matadi doit nous rendre les plans.'],
    ['on commence /0.7/ le devis du couvreur est arrivé hier', 'On commence. Le devis du couvreur est arrivé hier.'],
  ])('%s', (entendu, attendu) => expect(texte(entendu)).toBe(attendu));
});

describe('spec dictee — « Hésitation au milieu d’une phrase »', () => {
  it.each([
    'il faut que je rappelle /1.1/ sophie /0.8/ pour le contrat',
    'la carte que j\'ai /1.1/ dans votre banque pourrait marcher',
    'un code de confirmation pour /0.6/ faire un paiement',
    'je dois /1.4/ euh /0.6/ payer la facture',
    'rappeler le garage /0.9/ avant midi',
    'relancer le fournisseur /0.9/ sinon on perd le créneau',
    'pouvez-vous nous /1.2/ décrire la procédure',
  ])('ne coupe pas « %s »', (entendu) => expect(texte(entendu)).not.toContain('.'));

  it('ne coupe jamais sans pause, même devant un sujet', () => {
    expect(texte('je le préviens et je le rappelle on verra')).not.toContain('.');
  });
});

describe('aucun mot ajouté, retiré ni remplacé', () => {
  it('rend les mots entendus, à la casse et aux points près', () => {
    const entendu = 'rappelez sophie /0.9/ réserver la salle /1.2/ dans le bâtiment /0.6/ et je préviens marc';
    expect(texte(entendu).toLowerCase().replace(/\./g, '')).toBe(entendu.replace(/ ?\/[\d.]+\//g, ''));
  });
});

describe('spec dictee — « Personnes reconnues à l’écoute »', () => {
  it('met la majuscule à un prénom, élidé ou composé', () => {
    expect(texte('la facture de karim et celle d\'isabelle')).toBe('La facture de Karim et celle d\'Isabelle');
    expect(texte('voir avec jean-pierre')).toBe('Voir avec Jean-Pierre');
  });
  it('« Prénom qui est aussi un mot » : seulement là où une personne est attendue', () => {
    expect(texte('commander la pierre du seuil')).toBe('Commander la pierre du seuil');
    expect(texte('une idée claire et une rose')).toBe('Une idée claire et une rose');
    expect(texte('rappeler pierre pour le seuil')).toBe('Rappeler Pierre pour le seuil');
    expect(texte('envoyer le plan à claire')).toBe('Envoyer le plan à Claire');
  });
  it('reconnaît en plus les participants de l’agenda, sans forcer les mots courants', () => {
    expect(mettreEnForme(dit('voir avec thorkild'), [], ['Thorkild']).texte).toBe('Voir avec Thorkild');
    expect(mettreEnForme(dit('la pierre du seuil'), [], ['Pierre']).texte).toBe('La pierre du seuil');
  });
});

describe('positions', () => {
  it('les passages incertains désignent les mots douteux malgré les points posés', () => {
    const mots = [...dit('appeler le notaire'), ...dit('réserver la salle')];
    mots.slice(3).forEach((m) => { m.debut += 3; m.fin += 3; });
    mots[5].confiance = 0.4;
    const rendu = mettreEnForme(mots);
    expect(rendu.passagesIncertains.map((p) => rendu.texte.slice(p.debutCar, p.finCar))).toEqual(['salle']);
    expect(rendu.reperes).toEqual([{ car: 0, ms: 0 }, { car: 20, ms: 3000 }]);
    expect(rendu.texte.slice(20)).toBe('Réserver la salle.');
  });
  it('applique d’abord les corrections apprises', () => {
    expect(mettreEnForme(dit('relancer marque demain'), [{ malEntendu: 'marque', correction: 'Marc', fois: 1 }]).texte).toBe('Relancer Marc demain');
  });
});
