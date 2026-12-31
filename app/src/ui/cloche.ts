/** Proposer, allumer et régler les rappels application fermée. Spec `rappels-fermes`. */

import {
  allumerCloche,
  essayerCloche,
  etatCloche,
  eteindreCloche,
  synchroniserCloche,
  type EtatCloche,
} from '../services/cloche.ts';
import { ecrireReglage, lireReglages, type Reglages } from '../stockage/depot.ts';
import { annoncer, el, vider } from './dom.ts';

const EXPLICATION: Record<EtatCloche, string> = {
  INDISPONIBLE:
    'Ce navigateur ne permet pas de vous prévenir application fermée. Installez ZeNote depuis Chrome ou Edge.',
  REFUSEE:
    'Les notifications de ZeNote sont bloquées. Autorisez-les dans les réglages du navigateur, puis revenez ici.',
  ETEINTE: 'ZeNote vous prévient même fermée : la veille au soir, le matin même, et avant une heure dite.',
  ALLUMEE: 'Allumés. ZeNote vous prévient même fermée.',
};

const ECHEC = 'Le serveur de rappels ne répond pas : rien n’est allumé. Réessayez avec du réseau.';

async function allumer(message: HTMLElement): Promise<boolean> {
  message.textContent = 'Un instant…';
  try {
    const etat = await allumerCloche();
    message.textContent = EXPLICATION[etat];
    annoncer(EXPLICATION[etat]);
    return etat === 'ALLUMEE';
  } catch {
    message.textContent = ECHEC;
    annoncer(ECHEC);
    return false;
  }
}

/** La proposition, sur l'écran de dictée : une fois, et d'un geste. */
export async function proposerCloche(hote: HTMLElement): Promise<void> {
  if ((await lireReglages()).clocheEcartee || (await etatCloche()) !== 'ETEINTE') return;
  const message = el('p', { class: 'cloche__texte', role: 'status', texte: 'Notification discrète, sans le contenu.' });
  const carte = el(
    'section',
    { class: 'cloche', 'aria-labelledby': 'titre-cloche' },
    el('h2', { id: 'titre-cloche', class: 'cloche__titre', texte: 'Vous prévenir au bon moment ?' }),
    message,
    el('button', {
      class: 'bouton bouton--plein',
      type: 'button',
      texte: 'Oui, me prévenir',
      onclick: () => {
        void allumer(message).then((fait) => {
          if (fait) window.setTimeout(() => carte.remove(), 3000);
        });
      },
    }),
    el('button', {
      class: 'bouton bouton--discret',
      type: 'button',
      texte: 'Pas maintenant',
      onclick: () => {
        carte.remove();
        void ecrireReglage('clocheEcartee', true);
      },
    }),
  );
  vider(hote);
  hote.append(carte);
}

/** Le bloc de « Vos données ». */
export function blocCloche(reglages: Reglages): HTMLElement {
  const message = el('p', { class: 'bloc__texte', role: 'status' });
  const commandes = el('div', { class: 'cloche__commandes' });

  const heure = (libelle: string, valeur: string, surChoix: (v: string) => Promise<void>) => {
    const champ = el('input', { class: 'champ', type: 'time', value: valeur, 'aria-label': libelle }) as HTMLInputElement;
    champ.addEventListener('change', () => {
      void surChoix(champ.value).then(() => synchroniserCloche());
    });
    return el('label', { class: 'champ__etiquette' }, libelle, champ);
  };

  async function rendre(): Promise<void> {
    const etat = await etatCloche();
    message.textContent = EXPLICATION[etat];
    vider(commandes);
    if (etat === 'ETEINTE') {
      commandes.append(
        el('button', {
          class: 'bouton bouton--plein',
          type: 'button',
          texte: 'Allumer les rappels',
          onclick: () => {
            void allumer(message).then((fait) => {
              if (fait) void rendre();
            });
          },
        }),
      );
    }
    if (etat === 'ALLUMEE') {
      commandes.append(
        el('button', {
          class: 'bouton bouton--plein',
          type: 'button',
          texte: 'Faire un essai',
          onclick: () => {
            void essayerCloche()
              .catch(() => false)
              .then((fait) => {
                message.textContent = fait
                  ? 'Envoyé : une notification doit arriver dans quelques secondes. Sinon, vérifiez que votre téléphone ne bloque pas celles du navigateur.'
                  : 'L’essai n’est pas parti. Réessayez dans un instant.';
              });
          },
        }),
        el('button', {
          class: 'bouton bouton--discret',
          type: 'button',
          texte: 'Éteindre',
          onclick: () => void eteindreCloche().then(rendre),
        }),
      );
    }
  }
  void rendre();

  return el(
    'section',
    { class: 'bloc bloc--cloche', 'aria-labelledby': 'titre-rappels-fermes' },
    el('h2', { id: 'titre-rappels-fermes', class: 'bloc__titre', texte: 'Rappels' }),
    message,
    commandes,
    heure('Le matin, à', reglages.rappelMatin, (v) => ecrireReglage('rappelMatin', v || '08:00')),
    heure('La veille, à (vide : jamais)', reglages.rappelVeille ?? '', (v) => ecrireReglage('rappelVeille', v || null)),
    el('p', {
      class: 'bloc__texte',
      texte:
        'Pour sonner, un serveur garde l’adresse de notification de cet appareil et des heures. ' +
        'Jamais une note, ni un nom : la notification dit seulement qu’un rappel vous attend.',
    }),
  );
}
