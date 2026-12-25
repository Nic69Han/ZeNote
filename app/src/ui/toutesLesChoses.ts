/**
 * Tout ce qui est en cours, sous les trois propositions de « À faire ».
 *
 * Trois choses suffisent pour agir, mais pas pour se rassurer : savoir que rien ne manque
 * demande de pouvoir tout voir. Replié par défaut, sans compte de retard ni reproche.
 */

import { aSuivre, remettreEnQuestion } from '../services/tri.ts';
import { listerElements, majElement, type ElementStocke } from '../stockage/depot.ts';
import { annoncer, el } from './dom.ts';
import { quandEtQui } from './resume.ts';

/** Le repli choisi, gardé tant que l'application est ouverte. */
let ouvert = false;

const GROUPES = ['Date passée', 'Aujourd’hui', 'Dans la semaine', 'Plus tard', 'Sans date', 'J’attends des autres'] as const;

function groupeDe(e: ElementStocke, jour: string, semaine: string): (typeof GROUPES)[number] {
  if (e.type === 'ATTENTE') return 'J’attends des autres';
  if (!e.echeance) return 'Sans date';
  if (e.echeance < jour) return 'Date passée';
  if (e.echeance === jour) return 'Aujourd’hui';
  return e.echeance <= semaine ? 'Dans la semaine' : 'Plus tard';
}

export async function toutesLesChoses(
  jour: string,
  dejaMontres: ReadonlySet<string>,
  surChangement: () => void,
): Promise<HTMLElement | null> {
  const enCours = (await listerElements()).filter(
    (e) => e.verdict === 'ACCEPTE' && !e.faitLe && aSuivre(e.type) && !dejaMontres.has(e.id),
  );
  if (enCours.length === 0) return null;
  const fin = new Date(`${jour}T00:00:00Z`);
  fin.setUTCDate(fin.getUTCDate() + 7);
  const semaine = fin.toISOString().slice(0, 10);

  const ligne = (e: ElementStocke) =>
    el(
      'li',
      { class: 'chose', 'data-element': e.id },
      el(
        'button',
        {
          class: 'chose__faite',
          type: 'button',
          'aria-label': `C’est fait : ${e.texte}`,
          onclick: () => {
            void majElement(e.id, { faitLe: new Date().toISOString() }).then(() => {
              annoncer('Fait.');
              surChangement();
            });
          },
        },
        '✓',
      ),
      el(
        'div',
        { class: 'chose__corps' },
        el('p', { class: 'chose__texte', texte: e.texte }),
        el('p', { class: 'chose__quand', texte: quandEtQui(e, jour) }),
      ),
      el('button', {
        class: 'bouton bouton--discret',
        type: 'button',
        texte: 'Modifier',
        onclick: () => {
          void remettreEnQuestion(e.id).then(() => {
            location.hash = '#revue';
          });
        },
      }),
    );

  const detail = el(
    'details',
    { class: 'toutes', open: ouvert },
    el('summary', { class: 'toutes__resume', texte: `Tout le reste (${enCours.length})` }),
    GROUPES.flatMap((nom) => {
      const dedans = enCours
        .filter((e) => groupeDe(e, jour, semaine) === nom)
        .sort((a, b) => `${a.echeance ?? ''}${a.heure ?? ''}`.localeCompare(`${b.echeance ?? ''}${b.heure ?? ''}`));
      return dedans.length === 0
        ? []
        : [el('h2', { class: 'titre-section', texte: nom }), el('ul', { class: 'choses' }, dedans.map(ligne))];
    }),
  ) as HTMLDetailsElement;
  detail.addEventListener('toggle', () => {
    ouvert = detail.open;
  });
  return detail;
}
