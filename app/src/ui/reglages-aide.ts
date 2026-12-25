/** Les réglages du tri automatique, des prénoms et de la relecture. Change `aide-memoire`. */

import { relectureGardee, relecturePossible } from '../audio/relecturePrecise.ts';
import { ajouterPrenoms, prenomsDe, retirerPrenom } from '../services/prenoms.ts';
import { ecrireReglage, lireLexique, type Reglages } from '../stockage/depot.ts';
import { annoncer, el, vider } from './dom.ts';

function interrupteur(reglages: Reglages, cle: 'triAutomatique' | 'relecturePrecise', libelle: string): HTMLElement {
  const allume = el('input', { type: 'checkbox', class: 'case', name: cle, checked: reglages[cle] }) as HTMLInputElement;
  allume.addEventListener('change', () => void ecrireReglage(cle, allume.checked));
  return el('label', { class: 'champ__etiquette champ__etiquette--case' }, allume, libelle);
}

export function blocTri(reglages: Reglages): HTMLElement {
  return el(
    'section',
    { class: 'bloc bloc--tri', 'aria-labelledby': 'titre-tri' },
    el('h2', { id: 'titre-tri', class: 'bloc__titre', texte: 'Rangement' }),
    interrupteur(reglages, 'triAutomatique', 'Ranger seul ce qui est clair'),
    el('p', { class: 'bloc__texte', texte: 'Seul ce qui est douteux vous pose une question. Éteint, tout passe par « À vérifier ».' }),
  );
}

export function blocPrenoms(): HTMLElement {
  const liste = el('ul', { class: 'prenoms' });
  const champ = el('input', { class: 'champ', type: 'text', placeholder: 'Souma, Karim, Nathalie', 'aria-label': 'Prénoms à ajouter' }) as HTMLInputElement;

  function rendre(prenoms: string[]): void {
    vider(liste);
    for (const prenom of prenoms) {
      liste.append(
        el(
          'li',
          { class: 'prenoms__un' },
          prenom,
          el('button', {
            class: 'bouton bouton--discret',
            type: 'button',
            texte: '✕',
            'aria-label': `Retirer ${prenom}`,
            onclick: () => void retirerPrenom(prenom).then(rendre),
          }),
        ),
      );
    }
  }
  void lireLexique().then((l) => rendre(prenomsDe(l)));

  return el(
    'section',
    { class: 'bloc bloc--prenoms', 'aria-labelledby': 'titre-prenoms' },
    el('h2', { id: 'titre-prenoms', class: 'bloc__titre', texte: 'Les prénoms de votre entourage' }),
    el('p', { class: 'bloc__texte', texte: 'La dictée les écrira justes. Ils restent sur cet appareil.' }),
    el(
      'form',
      {
        class: 'prenoms__ajout',
        onsubmit: (e: Event) => {
          e.preventDefault();
          void ajouterPrenoms(champ.value).then((p) => {
            champ.value = '';
            rendre(p);
            annoncer('Prénoms retenus.');
          });
        },
      },
      champ,
      el('button', { class: 'bouton bouton--plein', type: 'submit', texte: 'Ajouter' }),
    ),
    liste,
  );
}

export function blocRelecture(reglages: Reglages): HTMLElement {
  const etat = el('p', { class: 'bloc__texte' });
  if (!relecturePossible()) {
    etat.textContent = 'Cet appareil n’a pas assez de mémoire pour la relecture précise : la première écoute sert seule.';
  } else {
    void relectureGardee().then((la) => {
      etat.textContent = la
        ? 'Le modèle précis est sur cet appareil.'
        : 'Le modèle précis (207 Mo) se téléchargera une fois, hors réseau mobile, à la prochaine dictée.';
    });
  }
  return el(
    'section',
    { class: 'bloc bloc--relecture', 'aria-labelledby': 'titre-relecture' },
    el('h2', { id: 'titre-relecture', class: 'bloc__titre', texte: 'Relecture précise' }),
    interrupteur(reglages, 'relecturePrecise', 'Réécouter chaque note avec un second modèle'),
    etat,
    el('p', { class: 'bloc__texte', texte: 'Modèle Canary 180M Flash (NVIDIA, CC BY 4.0), exécuté sur l’appareil.' }),
  );
}
