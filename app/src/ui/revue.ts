/**
 * Écran 2 — La Revue.
 *
 * Le seul moment où l'on range. Le système montre ce qu'il a compris ; l'utilisateur
 * accepte, ajuste, reporte, classe « un jour » ou supprime — d'un seul geste par
 * élément. L'ordre de présentation et le regroupement viennent du cœur
 * (`core/regles.ts`), jamais d'un tri refait ici.
 */

import { douteDe, rangement } from '../services/tri.ts';
import {
  relancesObjets,
  revueObjets,
  aRevoirObjets,
  referencesAResoudre,
  signalCreneau,
  transcriptionLisible,
  type ElementJson,
  type EvenementJson,
  type PassageIncertain,
  type ARevoirJson,
  type CaptureJson,
  type IssueRevoir,
  type ResolutionJson,
  type EntreeRevueJson,
  type OmissionElementJson,
  type RelanceJson,
} from '../core/regles.ts';
import {
  capturesATranscrire,
  capturesEnSouffrance,
  lireCapture,
  enregistrerElement,
  listerCaptures,
  listerElements,
  suivisElementDe,
  majCapture,
  retenirCorrections,
  majElement,
  suivisDe,
  type Capture,
  ecrireReglage,
  lireReglages,
  type ElementStocke,
  type Reglages,
} from '../stockage/depot.ts';
import {
  aujourdhui,
  maintenantLocal,
  traiterFileAnalyse,
  traiterFileTranscription,
} from '../services/pipeline.ts';
import { annoncer, el, vider } from './dom.ts';
import { duree, lecteurAudio, type Lecteur } from './lecteur.ts';
import { zonePremierGeste } from './premier-geste.ts';
import { identifiant } from '../analyse/index.ts';
import { avisRepli, completerRevue, origineLisible } from '../analyse/origine.ts';
import { compteConnecte } from '../compte/compte.ts';
import { normaliser } from '../analyse/dates.ts';
import { agendaPerime, etatAgenda, lireEvenements } from '../stockage/agenda.ts';
import { apprendre } from '../services/lexique.ts';
import { echosDe } from '../services/echos.ts';
import {
  presenterMaintenant,
  signalerIgnoree,
  signalerUtilisee,
} from '../services/retenue.ts';
import { ligneInvitationSemaine } from './invitationSemaine.ts';
import {
  FENETRE_ANNULATION_MS,
  supprimerAvecAnnulation,
  type Annulation,
} from '../services/suppression.ts';
import {
  abandonner,
  deleguer,
  rappelsDuPointDeRupture,
  replanifier,
  type RappelsDuMoment,
} from '../services/rappels.ts';
import {
  ajustementPhraseEntiere,
  elementsANegationPerdue,
  negationsPerdues,
  omissionsDesElements,
} from '../services/omissions.ts';
import {
  dit,
  deduitDe,
  marqueDeduit,
  passageExact,
} from './provenance.ts';

const LIBELLE_TYPE: Record<ElementJson['type'], string> = {
  TACHE: 'Tâche',
  ENGAGEMENT: 'Engagement',
  ATTENTE: 'Attente',
  INFORMATION: 'Information',
  DECISION: 'Décision',
  IDEE: 'Idée',
};

const LIBELLE_POIDS: Record<'FAIBLE' | 'MOYEN' | 'FORT', string> = {
  FAIBLE: 'Poids faible',
  MOYEN: 'Poids moyen',
  FORT: 'Poids fort',
};

const LIBELLE_URGENCE: Record<string, string> = {
  DEPASSEE: 'dépassée',
  AUJOURD_HUI: "aujourd'hui",
  DEMAIN: 'demain',
  CETTE_SEMAINE: 'cette semaine',
  PLUS_TARD: 'plus tard',
  AUCUNE: 'sans échéance',
};

/** Un élément actionnable ne sort pas de la Revue sans plan, « un jour » ou suppression. */
function actionnable(type: ElementJson['type']): boolean {
  return type === 'TACHE' || type === 'ENGAGEMENT';
}

/** Un horizon dit en français, jamais en chiffres : ce n'est pas une date. */
const LIBELLE_HORIZON: Record<string, string> = {
  JOURS: 'dans les prochains jours',
  SEMAINES: 'dans les prochaines semaines',
  MOIS: 'dans les prochains mois',
};

function dateLisible(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/** De combien de jours « prolonger » repousse une échéance. */
const JOURS_PROLONGATION = 7;

/** Ce que chaque option du cœur dit à l'écran. */
const LIBELLE_OPTION: Record<string, string> = {
  RELANCER: 'J’ai relancé',
  PROLONGER: 'Laisser du temps',
  CLORE: 'C’est réglé',
};

export async function montrerRevue(racine: HTMLElement): Promise<() => void> {
  const jour = aujourdhui();
  /**
   * Les lecteurs audio posés sur cet écran. Chacun tient une URL objet sur un blob ;
   * quitter la Revue sans les libérer laisserait les enregistrements en mémoire.
   */
  const lecteurs: Lecteur[] = [];
  /**
   * Vrai une fois l'écran quitté. Un rendu se fait en plusieurs lectures : s'il se
   * termine après qu'on a changé d'écran, il ne doit rien écrire — sans quoi la
   * Revue recouvrait l'écran suivant.
   */
  let demonte = false;

  /** Libère tous les lecteurs posés jusqu'ici. Idempotent. */
  /** Tri automatique allumé : accepter suffit, le moment se choisit tout seul. */
  let triAuto = true;

  function libererLecteurs(): void {
    for (const lecteur of lecteurs) lecteur.demonter();
    lecteurs.length = 0;
  }
  /** Dernier lot traité, pour que toute action reste annulable. */
  let dernierLot: { id: string; avant: ElementStocke }[] = [];
  /** Ce que la mémoire dit des références, par élément. Refait à chaque rendu. */
  let references = new Map<string, ResolutionJson>();
  /** La minuterie qui referme la bande d'annulation. */
  let minuterieAnnulation: number | undefined;
  /** Les captures et éléments du moment, pour chercher à quoi une note renvoie. */
  let capturesConnues: CaptureJson[] = [];
  let elementsConnus: ElementJson[] = [];
  /**
   * Les pistes d'échange que la retenue a laissé passer (`false`) ou présenté (`true`),
   * par capture. La décision se prend une fois : refaire le tirage à chaque rendu
   * ferait apparaître et disparaître la carte au fil des gestes.
   */
  const decisionsPistes = new Map<string, boolean>();
  /** Les captures dont les pistes sont à l'écran, sans piste choisie ni carte décidée. */
  const pistesPresentees = new Set<string>();
  /** Ce que chaque élément en attente a perdu de sa phrase. Refait à chaque rendu. */
  let omissions = new Map<string, OmissionElementJson>();
  /**
   * Les éléments dont une négation perdue attend encore une confirmation.
   *
   * Calculé depuis les éléments stockés : ceux que la file rend ont traversé le cœur, qui
   * ne connaît pas `omissionLevee` et l'a perdu en route.
   */
  let negationsAConfirmer = new Set<string>();
  /** Les réunions des sept prochains jours, pour proposer des signaux d'agenda. */
  let evenementsAVenir: EvenementJson[] = [];

  // Le type stocké, pas seulement le contrat du cœur : une relance touche `relanceLe`
  // et `faitLe`, que les règles ne connaissent pas et n'ont pas à connaître.
  async function appliquer(
    element: ElementStocke,
    ajustement: Partial<ElementStocke>,
    lot = false,
  ): Promise<void> {
    if (!lot) dernierLot = [];
    dernierLot.push({ id: element.id, avant: { ...element } });
    // Toute décision est une interaction : c'est elle qui empêche un élément d'être
    // pris pour dormant alors qu'on s'en occupe. Sans cette date, « sans avancée
    // depuis trois semaines » ne se distingue pas de « créé il y a trois semaines ».
    await majElement(element.id, { vuLe: jour, ...ajustement });
  }

  async function annulerDernier(): Promise<void> {
    for (const { id, avant } of dernierLot) await majElement(id, avant);
    dernierLot = [];
    annoncer('Action annulée.');
    await rendre();
  }

  // ------------------------------------------------------------------- rendu

  /**
   * Relancer, prolonger, clore.
   *
   * Les trois font des choses différentes, et c'est voulu : relancer remet seulement
   * le compteur de silence à zéro, prolonger déplace l'échéance elle-même — ce qui
   * change aussi la place de l'élément dans Maintenant — et clore le sort des vues
   * actives. Trois boutons qui feraient la même chose seraient un mensonge poli.
   */
  async function surRelance(relance: RelanceJson, option: string): Promise<void> {
    const elements = await listerElements();
    const element = elements.find((e) => e.id === relance.elementId);
    if (!element) return;

    if (option === 'RELANCER') {
      await appliquer(element, { relanceLe: jour });
      annoncer('Relance notée. Le compteur repart d’aujourd’hui.');
    } else if (option === 'PROLONGER') {
      const repoussee = new Date(`${jour}T00:00:00Z`);
      repoussee.setUTCDate(repoussee.getUTCDate() + JOURS_PROLONGATION);
      const nouvelle = repoussee.toISOString().slice(0, 10);
      await appliquer(element, { echeance: nouvelle, relanceLe: jour, corrigeParHumain: true });
      annoncer(`Échéance repoussée au ${nouvelle}.`);
    } else {
      await appliquer(element, { faitLe: jour });
      annoncer('Clos. Cela ne remontera plus.');
    }
    await rendre();
  }

  /**
   * Ce que le filtre laisse passer.
   *
   * Spec `memoire` — « Filtrage à la restitution ». Un élément dont la sphère n'a
   * pas pu être déduite reste visible dans toutes les vues : le filtre trie ce qu'on
   * sait ranger, il ne fait pas disparaître ce qu'on ne sait pas. Cacher l'indécidé
   * transformerait une aide à la lecture en perte de notes, silencieuse.
   */
  function filtrerParSphere(
    elements: ElementStocke[],
    sphere: Reglages['filtreSphere'],
  ): ElementStocke[] {
    if (sphere === 'TOUT') return elements;
    return elements.filter((e) => !e.sphere || e.sphere === sphere);
  }

  /**
   * Le choix de sphère : trois boutons, et ce qu'ils mettent de côté.
   *
   * Le compte de ce qui est masqué est affiché, parce qu'un filtre actif qu'on a
   * oublié d'enlever est la façon la plus sûre de croire qu'une note a disparu.
   */
  async function choixSphere(
    courante: Reglages['filtreSphere'],
    masques: number,
  ): Promise<HTMLElement> {
    const bloc = el('div', { class: 'spheres', role: 'group', 'aria-label': 'Sphère' });
    const choix: [Reglages['filtreSphere'], string][] = [
      ['TOUT', 'Tout'],
      ['PROFESSIONNEL', 'Professionnel'],
      ['PERSONNEL', 'Personnel'],
    ];

    for (const [valeur, libelle] of choix) {
      bloc.append(
        el('button', {
          class: `bouton bouton--discret spheres__choix${valeur === courante ? ' spheres__choix--actif' : ''}`,
          type: 'button',
          'aria-pressed': valeur === courante ? 'true' : 'false',
          'data-sphere': valeur,
          texte: libelle,
          onclick: () => {
            void (async () => {
              await ecrireReglage('filtreSphere', valeur);
              await rendre();
            })();
          },
        }),
      );
    }

    if (courante !== 'TOUT' && masques > 0) {
      bloc.append(
        el('p', {
          class: 'spheres__masques',
          texte:
            masques === 1
              ? '1 élément d’une autre sphère est de côté.'
              : `${masques} éléments d’une autre sphère sont de côté.`,
        }),
      );
    }
    return bloc;
  }

  async function rendre(): Promise<void> {
    // Chaque rendu repose de nouveaux lecteurs : sans cette libération, décider dix
    // éléments laisserait dix enregistrements accrochés en mémoire.
    libererLecteurs();
    const reglages = await lireReglages();
    triAuto = reglages.triAutomatique;
    const sphere = reglages.filtreSphere;
    const tous = await listerElements();
    const elements = filtrerParSphere(tous, sphere);
    const captures = await listerCaptures();
    // Spec `provenance` — « Omissions signalées » : ce que chaque élément a perdu de
    // la phrase dont il a été découpé. Une négation perdue fait confirmer l'élément.
    omissions = omissionsDesElements(captures, elements);
    negationsAConfirmer = elementsANegationPerdue(omissions, elements);
    const file = completerRevue(revueObjets(elements, jour), elements, negationsAConfirmer);
    evenementsAVenir = await lireEvenements(
      maintenantLocal(),
      maintenantLocal(new Date(Date.now() + 7 * 24 * 3600_000)),
    );

    // Ce que la mémoire sait des références de ces éléments. Reconstruite à chaque
    // rendu depuis les captures et les éléments : c'est une couche dérivée, elle n'a
    // ni stockage ni migration, et elle ne peut pas contredire les notes.
    capturesConnues = captures.map((c) => ({
      id: c.id,
      texte: c.texte,
      creeLe: c.creeLe,
      jour: c.creeLe.slice(0, 10),
    }));
    elementsConnus = elements;

    references = new Map(
      referencesAResoudre(
        capturesConnues,
        elements,
        new Date().toISOString(),
      ).map((r) => [r.elementId, r]),
    );
    // Sans ce filtre, clore une relance ne la faisait pas disparaître : l'élément
    // gardait son verdict « accepté » et remontait le lendemain comme la veille.
    const encoreEnJeu = elements.filter((e) => !e.faitLe);
    const masques = tous.length - elements.length;
    const aRelancer = relancesObjets(encoreEnJeu, jour, suivisDe(encoreEnJeu));
    const aRevoir = aRevoirObjets(encoreEnJeu, suivisElementDe(encoreEnJeu), jour);
    const parElementStocke = new Map(encoreEnJeu.map((e) => [e.id, e]));
    const enSouffrance = await capturesEnSouffrance();
    const enTranscription = await capturesATranscrire();
    const moment = await rappelsDuPointDeRupture();

    if (demonte) return;
    vider(racine);
    const section = el(
      'section',
      { class: 'ecran ecran--revue', 'aria-labelledby': 'titre-revue' },
      el('h1', { id: 'titre-revue', class: 'ecran__titre', texte: 'À vérifier' }),
    );

    // Les captures en souffrance passent avant tout le reste : ce sont des dépôts
    // dont il ne sortira rien tant que personne ne s'en occupe. Les laisser derrière
    // la file reviendrait à les enterrer sous ce qui, lui, a bien fonctionné.
    section.append(await choixSphere(sphere, masques));

    if (enSouffrance.length > 0) section.append(blocSouffrance(enSouffrance));

    // Ce que la transcription embarquée n'a pas encore lu. Une ligne, pas un bloc :
    // ce n'est pas à l'utilisateur de faire quelque chose, seulement de savoir que ça
    // arrive — sinon « rien à ranger » ressemble à « votre capture a disparu ».
    if (enTranscription.length > 0) {
      section.append(ligneTranscription(enTranscription.length));
      transcrirePuisRafraichir();
    }

    // Les escalades viennent avant les relances : ce sont des rappels qu'on a déjà
    // vus passer trois fois sans rien en faire. Les redemander à l'identique ne sert
    // plus ; ce qu'il faut, c'est décider autrement.
    // Ce qui n'avance plus passe avant les rappels : répéter un rappel sur un
    // élément mal découpé ne le débloquera pas, et l'ordre inverse donnerait à lire
    // trois fois la même chose sous trois formes.
    // Spec `priorisation` — « Renoncement explicite » : le signal arrive ici, une
    // fois, et porte sur le créneau. Un créneau qu'on saute chaque jour n'est pas au
    // bon moment ; le reprocher le ferait éteindre, et l'on perdrait tout.
    // Change `agenda-local` : un agenda périmé se dit une fois, ici, en une ligne.
    // Au-delà de sa couverture, aucun signal n'en est tiré ; mieux vaut le savoir.
    const agenda = await etatAgenda();
    if (agendaPerime(agenda, new Date(), maintenantLocal())) {
      section.append(
        el(
          'p',
          { class: 'agenda-perime', role: 'status' },
          el('span', {
            texte: `Votre agenda a été importé le ${new Date(agenda!.importeLe).toLocaleDateString('fr-FR', {
              day: 'numeric',
              month: 'long',
            })} : réimportez-le pour que les réunions restent justes.`,
          }),
          el('a', { class: 'bouton bouton--discret', href: '#reglages', texte: 'Réimporter' }),
        ),
      );
    }

    const signal = signalCreneau((await lireReglages()).creneauRenoncements ?? 0);
    if (signal) {
      section.append(
        el(
          'p',
          { class: 'signal-creneau', role: 'status' },
          el('span', { class: 'signal-creneau__texte', texte: signal }),
          el('a', {
            class: 'bouton bouton--discret',
            href: '#reglages',
            texte: 'Changer l’heure',
          }),
        ),
      );
    }

    // Spec `retour-semaine` — « Invitation hebdomadaire discrète » : une ligne, au plus
    // une fois par semaine, qui disparaît une fois l'écran de la semaine ouvert.
    const invitationSemaine = await ligneInvitationSemaine(captures, jour);
    if (invitationSemaine) section.append(invitationSemaine);

    if (aRevoir.length > 0) section.append(blocARevoir(aRevoir, parElementStocke));

    if (moment.escalades.length > 0) section.append(blocEscalades(moment));

    // Les relances passent devant la file : ce sont les seules choses que
    // l'utilisateur ne peut pas réclamer, puisqu'il les a précisément oubliées.
    if (aRelancer.length > 0) section.append(blocRelances(aRelancer));

    if (
      file.total === 0 &&
      aRelancer.length === 0 &&
      enSouffrance.length === 0 &&
      enTranscription.length === 0 &&
      moment.escalades.length === 0 &&
      aRevoir.length === 0
    ) {
      section.append(
        el(
          'div',
          { class: 'vide' },
          el('p', { class: 'vide__titre', texte: 'Rien à ranger.' }),
          el('p', {
            class: 'vide__detail',
            texte: 'Tout ce qui a été capturé a trouvé sa place. Repassez demain.',
          }),
        ),
      );
      if (demonte) return;
      racine.append(section);
      return;
    }

    if (file.reduite) {
      section.append(
        el(
          'p',
          { class: 'reduction', role: 'status' },
          el('span', { class: 'reduction__motif', texte: file.motifReduction }),
        ),
      );
    }

    // Change `analyse-typesafe`, décision 6 : le repli se dit une fois, ici, et
    // jamais par une erreur. Chaque élément garde en plus sa propre origine.
    const repli = avisRepli(
      captures,
      file.groupes.map((g) => g.captureId),
      (await lireReglages()).analyseDistante && compteConnecte(),
    );
    if (repli) section.append(el('p', { class: 'avis-repli', role: 'status', texte: repli }));

    await preparerPistes(file.groupes.map((g) => g.captureId), captures, tous);

    for (const groupe of file.groupes) {
      section.append(await rendreGroupe(groupe.captureId, groupe.entrees));
    }

    if (dernierLot.length > 0) {
      section.append(
        el(
          'div',
          { class: 'annulation', role: 'status' },
          el('span', { texte: 'Décision enregistrée.' }),
          el('button', {
            class: 'bouton bouton--discret',
            type: 'button',
            texte: 'Annuler',
            onclick: () => void annulerDernier(),
          }),
        ),
      );
    }

    if (demonte) return;
    racine.append(section);
  }

  /** Le bloc des relances : ce que le produit se rappelle à votre place. */
  /**
   * Les rappels qui ne passent plus, et les trois façons d'en sortir.
   *
   * Spec `rappels` — « Escalade d'un rappel ignoré ». Trois fois écarté, un rappel
   * cesse de se représenter à l'identique : ce n'est plus le moment qui cloche, c'est
   * le plan. On ne le répète donc pas une quatrième fois — on demande de le
   * replanifier, de le déléguer, ou de l'abandonner.
   *
   * Aucun reproche ici non plus. « Ignoré trois fois » est un constat sur le rappel,
   * pas sur celui qui l'a écarté.
   */
  /**
   * Ce qui n'avance plus, et les issues qu'on propose d'y prendre.
   *
   * Spec `priorisation` — « Rejets répétés » et « Tâche dormante ». Un élément
   * écarté trois fois n'attend pas un meilleur moment : il est trop gros, mal
   * formulé, ou plus d'actualité. Un élément lourd que personne n'a touché depuis
   * trois semaines est bloqué par autre chose. Dans les deux cas, le proposer une
   * fois de plus à l'identique n'use que l'utilisateur.
   *
   * Aucune issue n'est choisie ici — elles demandent de savoir pourquoi ça bloque,
   * et personne d'autre ne le sait. Le motif est un constat sur l'élément, jamais
   * sur celui qui ne l'a pas fait.
   */
  function blocARevoir(
    remontees: ARevoirJson[],
    parId: Map<string, ElementStocke>,
  ): HTMLElement {
    const bloc = el(
      'section',
      { class: 'arevoir', 'aria-labelledby': 'titre-arevoir' },
      el('h2', {
        id: 'titre-arevoir',
        class: 'arevoir__titre',
        texte:
          remontees.length === 1
            ? 'Une chose n’avance pas'
            : `${remontees.length} choses n’avancent pas`,
      }),
      el('p', {
        class: 'arevoir__explication',
        texte:
          'Les reproposer à l’identique ne changerait rien. Ce qui aide, c’est de les ' +
          'reprendre autrement.',
      }),
    );

    for (const remontee of remontees) {
      const element = parId.get(remontee.elementId);
      if (!element) continue;

      const champ = el('input', {
        class: 'champ arevoir__champ',
        type: 'text',
        placeholder: 'Reformuler, découper en deux lignes, ou à qui confier…',
        'aria-label': 'Reformulation, découpage ou destinataire',
      }) as HTMLInputElement;

      const actions = el('div', { class: 'arevoir__actions' });
      for (const issue of remontee.issues) {
        actions.append(boutonIssue(issue, element, champ));
      }

      bloc.append(
        el(
          'article',
          { class: 'arevoir__ligne', 'data-element': remontee.elementId },
          el('p', { class: 'arevoir__texte', texte: remontee.texte }),
          el('p', { class: 'arevoir__motif', texte: remontee.explication }),
          champ,
          actions,
        ),
      );
    }
    return bloc;
  }

  /** Le bouton d'une issue, et ce qu'il fait de ce qui est écrit dans le champ. */
  function boutonIssue(
    issue: IssueRevoir,
    element: ElementStocke,
    champ: HTMLInputElement,
  ): HTMLElement {
    const libelles: Record<IssueRevoir, string> = {
      REFORMULER: 'Reformuler',
      DECOUPER: 'Découper',
      PLANIFIER: 'Planifier',
      DELEGUER: 'Déléguer',
      ABANDONNER: 'Abandonner',
    };

    return el('button', {
      class: `bouton bouton--discret arevoir__issue${issue === 'ABANDONNER' ? ' bouton--supprimer' : ''}`,
      type: 'button',
      'data-issue': issue,
      texte: libelles[issue],
      onclick: () => void prendreIssue(issue, element, champ.value.trim()),
    });
  }

  /**
   * Ce qu'une issue fait, et ce qu'elle remet à zéro.
   *
   * Chaque issue repart d'un compte d'écarts neuf : l'élément a changé, et l'ancien
   * compte ne dit plus rien de celui-là. Sans cette remise à zéro, il remonterait à
   * la Revue suivante en disant qu'on l'a écarté trois fois — ce qui serait faux.
   */
  async function prendreIssue(
    issue: IssueRevoir,
    element: ElementStocke,
    saisi: string,
  ): Promise<void> {
    const neuf = { ecarteFois: 0, vuLe: jour, corrigeParHumain: true };

    switch (issue) {
      case 'REFORMULER': {
        if (saisi === '') {
          annoncer('Écrivez la nouvelle formulation dans le champ.');
          return;
        }
        await appliquer(element, { ...neuf, texte: saisi });
        annoncer('Reformulé.');
        break;
      }
      case 'DECOUPER': {
        // Deux morceaux séparés par une virgule ou un retour : chacun devient un
        // élément, ancré sur le même passage source. Découper n'invente rien, et
        // l'ancrage reste vérifiable.
        const morceaux = saisi
          .split(/\s*[\n;]\s*/)
          .map((m) => m.trim())
          .filter((m) => m !== '');
        if (morceaux.length < 2) {
          annoncer('Écrivez les morceaux séparés par un point-virgule.');
          return;
        }
        await appliquer(element, { ...neuf, texte: morceaux[0] });
        for (const morceau of morceaux.slice(1)) {
          await enregistrerElement({
            ...element,
            id: identifiant('el'),
            texte: morceau,
            verdict: 'ACCEPTE',
            corrigeParHumain: true,
            ecarteFois: 0,
            vuLe: jour,
          });
        }
        annoncer(`Découpé en ${morceaux.length}.`);
        break;
      }
      case 'PLANIFIER': {
        const declencheur = saisi || 'au prochain créneau libre';
        await appliquer(element, {
          ...neuf,
          verdict: 'ACCEPTE',
          planDeclencheur: declencheur,
          planAction: element.texte,
          planPoseLe: maintenantLocal(),
          rappelIgnoreFois: 0,
        });
        annoncer(`Planifié — ${declencheur}.`);
        break;
      }
      case 'DELEGUER': {
        if (saisi === '') {
          annoncer('À qui ? Écrivez un nom dans le champ.');
          return;
        }
        await appliquer(element, {
          ...neuf,
          type: 'ATTENTE',
          interlocuteur: saisi,
          relanceLe: new Date().toISOString().slice(0, 10),
        });
        annoncer(`Confié à ${saisi} — suivi comme une attente.`);
        break;
      }
      case 'ABANDONNER': {
        await appliquer(element, {
          ...neuf,
          verdict: 'REJETE',
          faitLe: new Date().toISOString(),
        });
        annoncer('Abandonné.');
        break;
      }
    }
    await rendre();
  }

  function blocEscalades(moment: RappelsDuMoment): HTMLElement {
    const bloc = el(
      'section',
      { class: 'escalades', 'aria-labelledby': 'titre-escalades' },
      el('h2', {
        id: 'titre-escalades',
        class: 'escalades__titre',
        texte:
          moment.escalades.length === 1
            ? 'Un rappel ne passe pas'
            : `${moment.escalades.length} rappels ne passent pas`,
      }),
      el('p', {
        class: 'escalades__explication',
        texte:
          'Vous les avez écartés plusieurs fois. Ce n’est sans doute pas le moment qui ' +
          'cloche, mais le plan : reposez-le, confiez-le, ou laissez-le partir.',
      }),
    );

    for (const escalade of moment.escalades) {
      const champ = el('input', {
        class: 'champ escalades__champ',
        type: 'text',
        placeholder: 'Ou : quand… / à qui…',
        'aria-label': 'Nouveau déclencheur, ou personne à qui confier',
      }) as HTMLInputElement;

      const actions = el(
        'div',
        { class: 'escalades__actions' },
        el('button', {
          class: 'bouton bouton--discret',
          type: 'button',
          texte: 'Replanifier',
          onclick: () => {
            const valeur = champ.value.trim() || 'au prochain créneau libre';
            void agirSurEscalade(() => replanifier(escalade.elementId, valeur), `Reposé — ${valeur}.`);
          },
        }),
        el('button', {
          class: 'bouton bouton--discret',
          type: 'button',
          texte: 'Déléguer',
          onclick: () => {
            const aQui = champ.value.trim();
            if (!aQui) {
              annoncer('À qui ? Écrivez un nom dans le champ.');
              return;
            }
            void agirSurEscalade(
              () => deleguer(escalade.elementId, aQui),
              `Confié à ${aQui} — suivi comme une attente.`,
            );
          },
        }),
        el('button', {
          class: 'bouton bouton--discret bouton--supprimer',
          type: 'button',
          texte: 'Abandonner',
          onclick: () =>
            void agirSurEscalade(() => abandonner(escalade.elementId), 'Abandonné.'),
        }),
      );

      bloc.append(
        el(
          'article',
          { class: 'escalades__ligne', 'data-element': escalade.elementId },
          el('p', { class: 'escalades__texte', texte: escalade.texte }),
          el('p', { class: 'escalades__motif', texte: escalade.motif }),
          champ,
          actions,
        ),
      );
    }
    return bloc;
  }

  async function agirSurEscalade(action: () => Promise<unknown>, dire: string): Promise<void> {
    await action();
    annoncer(dire);
    await rendre();
  }

  function ligneTranscription(combien: number): HTMLElement {
    return el('p', {
      class: 'transcription-en-cours',
      role: 'status',
      texte:
        combien === 1
          ? 'Une capture est en cours de transcription. Elle arrivera ici dans un instant.'
          : `${combien} captures sont en cours de transcription. Elles arriveront ici dans un instant.`,
    });
  }

  /** Une seule relance par rendu : la file elle-même refuse de tourner en double. */
  let transcriptionLancee = false;
  function transcrirePuisRafraichir(): void {
    if (transcriptionLancee) return;
    transcriptionLancee = true;
    void traiterFileTranscription()
      .catch(() => {
        // Le moteur n'a pas pu tourner ; les captures restent en file, l'audio en base.
      })
      .finally(() => {
        transcriptionLancee = false;
        void rendre();
      });
  }

  /**
   * Les captures dont rien n'est sorti, et de quoi les rattraper.
   *
   * La reconnaissance vocale du navigateur échoue — pas de moteur installé, micro
   * pris par autre chose, parole trop courte. L'audio, lui, est enregistré et
   * conservé. Ce bloc est le chemin qui manquait entre les deux : on réécoute, on
   * écrit ce qu'on avait dit, et la capture repart dans l'analyse comme si la
   * transcription avait marché.
   *
   * Aucun reproche dans ce qui est écrit ici. L'échec n'est pas celui de
   * l'utilisateur, et la seule chose qui compte est que sa note ne soit pas perdue.
   */
  function blocSouffrance(captures: Capture[]): HTMLElement {
    const bloc = el(
      'section',
      { class: 'souffrance', 'aria-labelledby': 'titre-souffrance' },
      el('h2', {
        id: 'titre-souffrance',
        class: 'souffrance__titre',
        texte:
          captures.length === 1
            ? 'Une capture n’a pas pu être lue'
            : `${captures.length} captures n’ont pas pu être lues`,
      }),
      el('p', {
        class: 'souffrance__explication',
        // Que l'enregistrement soit intact, le lecteur le dit déjà sous chaque ligne :
        // le redire ici userait la phrase au lieu de rassurer.
        texte:
          'Écoutez, puis écrivez ce que vous aviez dit : la capture rejoindra la ' +
          'Revue comme les autres.',
      }),
    );

    for (const capture of captures) bloc.append(ligneSouffrance(capture));
    return bloc;
  }

  function ligneSouffrance(capture: Capture): HTMLElement {
    const lecteur = lecteurAudio(capture);
    lecteurs.push(lecteur);
    // Pas de repli ici : la capture n'a rien d'autre à montrer que son audio, et
    // demander un geste de plus pour l'atteindre serait ajouter un obstacle là où
    // l'on vient déjà réparer quelque chose.
    lecteur.ouvrir();

    const champ = el('textarea', {
      class: 'champ souffrance__champ',
      rows: '2',
      placeholder: 'Ce que vous aviez dit…',
      'aria-label': 'Ce que vous aviez dit',
    }) as HTMLTextAreaElement;

    const enregistrer = el('button', {
      class: 'bouton bouton--plein',
      type: 'button',
      texte: 'Enregistrer',
      onclick: () => void reprendre(capture, champ.value),
    });

    return el(
      'article',
      { class: 'souffrance__ligne', 'data-capture': capture.id },
      el(
        'p',
        { class: 'souffrance__quand' },
        el('span', {
          class: 'chiffres',
          texte: new Date(capture.creeLe).toLocaleString('fr-FR', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }),
        }),
        el('span', { class: 'souffrance__motif', texte: motifSouffrance(capture) }),
      ),
      lecteur.noeud,
      champ,
      el(
        'div',
        { class: 'souffrance__actions' },
        enregistrer,
        el('button', {
          class: 'bouton bouton--discret bouton--supprimer',
          type: 'button',
          texte: 'Supprimer',
          onclick: () => void jeter(capture),
        }),
      ),
    );
  }

  /** Pourquoi cette capture est restée là. Un constat, jamais un reproche. */
  function motifSouffrance(capture: Capture): string {
    if (capture.incomplete) return 'enregistrement interrompu';
    if (capture.etatTranscription === 'INDISPONIBLE') return 'ce navigateur ne sait pas transcrire';
    return 'rien n’a été reconnu';
  }

  /**
   * Reprend une capture en souffrance avec le texte écrit à la main.
   *
   * La couche source reste vraie : le texte saisi remplace la transcription, qui
   * était vide, et l'état passe à « OK » parce qu'un humain a fourni ce que la
   * machine n'a pas su lire. `analysee: false` la remet dans la file d'analyse.
   */
  async function reprendre(capture: Capture, saisi: string): Promise<void> {
    const texte = saisi.trim();
    if (texte === '') {
      annoncer('Écrivez d’abord ce que vous aviez dit.');
      return;
    }
    await majCapture(capture.id, { texte, etatTranscription: 'OK', analysee: false });
    const produits = await traiterFileAnalyse(jour);
    annoncer(
      produits > 0 ? 'Capture reprise : elle est ci-dessous.' : 'Capture reprise.',
    );
    await rendre();
  }

  /**
   * Supprime une capture, et laisse trente secondes pour se raviser.
   *
   * Spec `donnees` — « Fenêtre d'annulation ». Un geste irréversible à un doigt d'un
   * bouton ordinaire finit toujours par être fait par erreur, et « êtes-vous sûr ? »
   * ne protège personne : on répond oui sans lire. La suppression a donc lieu
   * vraiment, tout de suite, et c'est le retour en arrière qui reste ouvert.
   */
  async function jeter(capture: Capture): Promise<void> {
    const annulation = await supprimerAvecAnnulation(capture.id);
    if (!annulation) {
      annoncer('Cette capture n’existe plus.');
      await rendre();
      return;
    }

    annoncer(annulation.resume);
    await rendre();
    proposerAnnulation(annulation);
  }

  /**
   * La bande d'annulation : ce qui a été retiré, et de quoi le remettre.
   *
   * Elle s'efface seule à la fermeture de la fenêtre. Laisser un bouton « Annuler »
   * qui ne fonctionne plus est pire que de ne pas en proposer : on appuie, rien ne
   * se passe, et l'on ne sait pas si la note est revenue.
   */
  function proposerAnnulation(annulation: Annulation): void {
    if (minuterieAnnulation !== undefined) window.clearTimeout(minuterieAnnulation);

    const bande = el(
      'div',
      { class: 'annulation', role: 'status' },
      el('span', { class: 'annulation__texte', texte: annulation.resume }),
      el('button', {
        class: 'bouton bouton--discret annulation__bouton',
        type: 'button',
        texte: 'Annuler',
        onclick: () => {
          void (async () => {
            const remise = await annulation.annuler();
            annoncer(remise ? 'Capture remise.' : 'Trop tard : la capture est partie.');
            bande.remove();
            await rendre();
          })();
        },
      }),
    );

    racine.prepend(bande);
    minuterieAnnulation = window.setTimeout(() => {
      bande.remove();
    }, FENETRE_ANNULATION_MS);
  }

  function blocRelances(relances: RelanceJson[]): HTMLElement {
    const bloc = el(
      'section',
      { class: 'relances', 'aria-labelledby': 'titre-relances' },
      el('h2', {
        id: 'titre-relances',
        class: 'relances__titre',
        texte: relances.length === 1 ? 'Une chose vous attend' : 'Des choses vous attendent',
      }),
    );

    for (const relance of relances) {
      const actions = el('div', { class: 'relance__actions' });
      for (const option of relance.options) {
        actions.append(
          el('button', {
            class: `bouton bouton--discret bouton--${option.toLowerCase()}`,
            type: 'button',
            texte: LIBELLE_OPTION[option] ?? option,
            onclick: () => void surRelance(relance, option),
          }),
        );
      }
      bloc.append(
        el(
          'article',
          { class: 'relance', 'data-element': relance.elementId },
          el('p', { class: 'relance__texte', texte: relance.texte }),
          // Le motif vient du cœur, tel quel : c'est lui qui sait pourquoi cela
          // remonte aujourd'hui, et il ne formule jamais de reproche.
          el('p', { class: 'relance__motif', texte: relance.motif }),
          actions,
        ),
      );
    }
    return bloc;
  }

  async function rendreGroupe(
    captureId: string,
    entrees: EntreeRevueJson[],
  ): Promise<HTMLElement> {
    const capture = await lireCapture(captureId);
    const groupe = el('article', { class: 'groupe' });

    const source = enTeteSource(capture, captureId);
    groupe.append(source.noeud);

    // L'acceptation groupée n'est proposée que si toutes les déductions sont sûres.
    const toutesSures = entrees.every((e) => !e.aConfirmer);
    if (entrees.length > 1 && toutesSures) {
      groupe.append(
        el('button', {
          class: 'bouton bouton--groupe',
          type: 'button',
          texte: `Tout accepter (${entrees.length})`,
          onclick: () => void accepterGroupe(entrees),
        }),
      );
    }

    const liste = el('ul', { class: 'entrees' });
    for (const entree of entrees) liste.append(rendreEntree(entree, capture, source));
    groupe.append(liste);
    return groupe;
  }

  /**
   * La source du groupe : la transcription brute, et l'enregistrement d'origine.
   *
   * Un groupe de Revue est fait d'une seule capture — c'est ce qui permet de tenir
   * ici, une fois, ce que chaque élément du groupe partage. Les éléments y renvoient
   * plutôt que de répéter la transcription sous chacun d'eux.
   */
  function enTeteSource(capture: Capture | undefined, captureId: string): SourceGroupe {
    const heure = capture
      ? new Date(capture.creeLe).toLocaleString('fr-FR', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : captureId;

    const lecteur = lecteurAudio(capture);
    lecteurs.push(lecteur);

    const detail = el(
      'details',
      { class: 'source' },
      el(
        'summary',
        { class: 'source__resume' },
        el('span', { class: 'source__heure chiffres', texte: heure }),
        el('span', {
          class: 'source__mode',
          texte: capture?.source === 'ECRITE' ? 'écrite' : 'dictée',
        }),
        capture?.transmissible === false
          ? el('span', { class: 'source__local', texte: 'analysée sur l’appareil' })
          : null,
      ),
      texteSource(capture),
      ...(capture ? [renvoiAUnEchange(capture)].filter((n) => n !== null) : []),
      capture ? interrupteurTransmission(capture) : null,
      lecteur.noeud,
    ) as HTMLDetailsElement;

    // L'audio n'est chargé qu'au dépliement : voir `lecteurAudio`.
    detail.addEventListener('toggle', () => {
      if (detail.open) lecteur.ouvrir();
    });

    return {
      noeud: detail,
      audioDisponible: lecteur.disponible,
      ecouterA: (ms: number) => {
        detail.open = true;
        lecteur.allerA(ms);
      },
    };
  }

  /**
   * « Ne pas envoyer à l'analyse » : garder une capture sur l'appareil.
   *
   * Spec `analyse-distante` — « Capture non transmissible ». Le choix est offert
   * même réglage éteint : il vaut pour toujours, et c'est quand rien ne sort encore
   * qu'on le pose le plus sereinement. Il est réversible ; sa trace, en tête de la
   * source, dit comment la capture est et sera analysée.
   */
  function interrupteurTransmission(capture: Capture): HTMLElement {
    const gardee = capture.transmissible === false;
    return el('button', {
      class: 'bouton bouton--discret source__transmission',
      type: 'button',
      'aria-pressed': String(gardee),
      texte: 'Ne pas envoyer à l’analyse',
      onclick: () => {
        void (async () => {
          await majCapture(capture.id, { transmissible: gardee });
          annoncer(
            gardee
              ? 'Cette note pourra être envoyée à l’analyse, si elle est allumée.'
              : 'Cette note restera sur l’appareil, analyse comprise.',
          );
          await rendre();
        })();
      },
    });
  }

  /**
   * La transcription, lisible, avec le brut à portée d'un geste.
   *
   * Spec `transcription` — « Reformulation réversible » : la version brute reste
   * disponible et affichable, et peut être retenue comme référence. Le brut n'est
   * donc pas caché derrière une explication, mais derrière un bouton, et le libellé
   * dit laquelle des deux on regarde.
   *
   * Quand il n'y a rien à retirer, il n'y a rien à proposer non plus : pas de
   * bouton, pas de mention. Annoncer un nettoyage qui n'a pas eu lieu ferait douter
   * d'une transcription qui n'a pourtant rien perdu.
   */
  function texteSource(capture: Capture | undefined): HTMLElement {
    const brut = capture?.texte ?? '';
    if (!capture) {
      return el('p', { class: 'source__texte', texte: '(source introuvable)' });
    }

    const incertains = capture.passagesIncertains ?? [];
    const lisible = transcriptionLisible(brut);

    // Spec `transcription` — « Incertitude de transcription signalée ». Quand le
    // moteur dit avoir mal entendu, c'est ce qu'il a entendu qu'on montre, souligné
    // aux endroits douteux. Présenter une version nettoyée d'une phrase incertaine
    // la rendrait lisse et sûre d'elle, ce qui est exactement l'inverse du service.
    if (incertains.length > 0) {
      return el(
        'div',
        { class: 'source__transcription' },
        souligner(brut, incertains),
        el('p', {
          class: 'source__doute',
          texte:
            incertains.length === 1
              ? 'Un passage a été mal entendu : il est souligné. L’enregistrement est là.'
              : `${incertains.length} passages ont été mal entendus : ils sont soulignés. ` +
                'L’enregistrement est là.',
        }),
        // C'est ici que corriger sert le plus : le moteur a dit lui-même s'être
        // trompé. L'oublier sur ce chemin-là serait l'oublier là où il compte.
        blocCorrection(capture),
      );
    }

    const ligne = el('p', { class: 'source__texte', texte: lisible });
    if (lisible === brut) {
      return el('div', { class: 'source__transcription' }, ligne, blocCorrection(capture));
    }

    let auBrut = false;
    const bascule = el('button', {
      class: 'bouton bouton--discret source__bascule',
      type: 'button',
      texte: 'Voir ce qui a été dit',
      onclick: () => {
        auBrut = !auBrut;
        ligne.textContent = auBrut ? brut : lisible;
        ligne.dataset.version = auBrut ? 'brute' : 'lisible';
        bascule.textContent = auBrut ? 'Voir la version lisible' : 'Voir ce qui a été dit';
      },
    });
    ligne.dataset.version = 'lisible';
    return el(
      'div',
      { class: 'source__transcription' },
      ligne,
      bascule,
      blocCorrection(capture),
    );
  }

  /**
   * Corriger ce que le moteur a mal entendu — et ne plus avoir à le refaire.
   *
   * Spec `transcription` — « Vocabulaire personnel ». Corriger ici fait deux choses
   * d'un coup : la capture est réécrite et réanalysée, et la substitution est retenue
   * pour les transcriptions suivantes. C'est la seconde qui compte : corriger le même
   * nom chaque semaine est ce qui fait abandonner un outil.
   *
   * Le geste est replié par défaut. Une capture bien transcrite ne doit pas proposer
   * une zone de texte sous chaque note : ce serait suggérer qu'il y a quelque chose à
   * réparer alors qu'il n'y a rien.
   */
  function blocCorrection(capture: Capture): HTMLElement {
    const zone = el('textarea', {
      class: 'champ correction__zone',
      rows: 3,
      'aria-label': 'Ce qui avait été dit',
    }) as HTMLTextAreaElement;

    const bloc = el('div', { class: 'correction', hidden: true });
    const ouvrir = el('button', {
      class: 'bouton bouton--discret correction__ouvrir',
      type: 'button',
      texte: 'Corriger',
      onclick: () => {
        bloc.hidden = !bloc.hidden;
        if (!bloc.hidden) {
          zone.value = capture.texte;
          zone.focus();
        }
      },
    });

    bloc.append(
      zone,
      el('button', {
        class: 'bouton bouton--plein correction__valider',
        type: 'button',
        texte: 'Corriger et retenir',
        onclick: () => void corriger(capture, zone.value),
      }),
      el('p', {
        class: 'correction__note',
        texte:
          'Les mots que vous remplacez sont retenus : ils seront transcrits ainsi la ' +
          'prochaine fois. L’enregistrement, lui, ne change pas.',
      }),
    );

    return el('div', { class: 'correction__bloc' }, ouvrir, bloc);
  }

  /**
   * Réécrit la transcription et retient ce qui a changé.
   *
   * L'ordre importe : on apprend depuis l'ancien texte avant de l'écraser. Les
   * passages incertains sont effacés — ils désignaient des positions dans un texte
   * qui n'existe plus, et les garder ferait souligner au hasard.
   */
  async function corriger(capture: Capture, saisi: string): Promise<void> {
    const texte = saisi.trim();
    if (texte === '' || texte === capture.texte) {
      annoncer('Rien n’a changé.');
      return;
    }

    const apprises = await retenirCorrections(apprendre(capture.texte, texte));
    await majCapture(capture.id, {
      texte,
      etatTranscription: 'OK',
      analysee: false,
      passagesIncertains: [],
      motsARelire: undefined,
    });
    await traiterFileAnalyse();
    annoncer(
      apprises.length > 0
        ? 'Corrigé. Ces mots seront transcrits ainsi la prochaine fois.'
        : 'Corrigé.',
    );
    await rendre();
  }

  /**
   * Le texte, avec les passages mal entendus soulignés à leur place exacte.
   *
   * Les bornes viennent du moteur et portent sur ce texte-là ; elles sont quand même
   * bornées et remises dans l'ordre avant usage. Une borne fausse ne doit pas
   * tronquer une note : au pire, elle souligne à côté.
   */
  function souligner(texte: string, passages: PassageIncertain[]): HTMLElement {
    const ligne = el('p', { class: 'source__texte' });
    ligne.dataset.version = 'brute';

    const bornes = passages
      .map((p) => ({
        debut: Math.max(0, Math.min(p.debutCar, texte.length)),
        fin: Math.max(0, Math.min(p.finCar, texte.length)),
      }))
      .filter((p) => p.fin > p.debut)
      .sort((a, b) => a.debut - b.debut);

    let curseur = 0;
    for (const { debut, fin } of bornes) {
      if (debut < curseur) continue;
      if (debut > curseur) ligne.append(texte.slice(curseur, debut));
      ligne.append(
        el('mark', {
          class: 'source__incertain',
          texte: texte.slice(debut, fin),
          title: 'Mal entendu : à vérifier sur l’enregistrement.',
        }),
      );
      curseur = fin;
    }
    if (curseur < texte.length) ligne.append(texte.slice(curseur));
    return ligne;
  }

  /**
   * « Le truc dont on a parlé mardi » — à quoi cette note renvoie.
   *
   * Spec `memoire` — « Référence à un échange passé ». Une note qui renvoie à autre
   * chose qu'elle-même ne veut plus rien dire trois jours plus tard : « le truc »
   * n'est plus rien, et la note est perdue alors qu'elle a été correctement
   * capturée, transcrite et rangée.
   *
   * Les pistes sont proposées, jamais retenues d'office. Rattacher à la mauvaise
   * conversation fabrique un souvenir faux, que plus rien ne vient corriger.
   */
  /**
   * Décide, pour chaque carte affichée, si ses pistes se présentent, et compte celles
   * qui se sont refermées sans piste choisie.
   *
   * Spec `suggestions-proactives` — « Retenue après suggestions ignorées ». Les pistes
   * sont une question, pas une interruption : la retenue n'espace que la proposition,
   * et ne cache jamais une piste déjà choisie (`captureLiee`, traitée avant tout).
   * Utilisée = une piste choisie ; ignorée = la carte décidée sans en choisir.
   */
  async function preparerPistes(
    affichees: string[],
    captures: Capture[],
    tous: ElementStocke[],
  ): Promise<void> {
    for (const id of [...pistesPresentees]) {
      const capture = captures.find((c) => c.id === id);
      const encoreADecider = tous.some((e) => e.captureId === id && e.verdict === 'EN_ATTENTE');
      if (capture && encoreADecider) continue;
      pistesPresentees.delete(id);
      if (!capture?.captureLiee) await signalerIgnoree('PISTES_ECHANGE');
    }

    for (const id of affichees) {
      if (decisionsPistes.has(id)) continue;
      const capture = captures.find((c) => c.id === id);
      if (!capture || capture.captureLiee) continue;
      const pistes = echosDe(capture.texte, capture.id, capturesConnues, elementsConnus, jour);
      if (pistes.length === 0) continue;
      const presenter = await presenterMaintenant('PISTES_ECHANGE');
      decisionsPistes.set(id, presenter);
      if (presenter) pistesPresentees.add(id);
    }
  }

  function renvoiAUnEchange(capture: Capture): HTMLElement | null {
    if (capture.captureLiee) {
      const liee = capturesConnues.find((c) => c.id === capture.captureLiee);
      return el('p', {
        class: 'renvoi renvoi--pose',
        texte: liee
          ? `Suite de : « ${liee.texte.slice(0, 80)} »`
          : 'Suite d’une capture qui n’existe plus.',
      });
    }

    const pistes = echosDe(
      capture.texte,
      capture.id,
      capturesConnues,
      elementsConnus,
      jour,
    );
    if (pistes.length === 0) return null;
    // La retenue a laissé passer cette occasion : la note reste rattachable, mais la
    // question ne se pose pas (spec `suggestions-proactives`).
    if (decisionsPistes.get(capture.id) === false) return null;

    const bloc = el(
      'div',
      { class: 'renvoi' },
      el('p', {
        class: 'renvoi__question',
        texte: 'Cette note renvoie à quelque chose. S’agit-il de :',
      }),
    );

    for (const piste of pistes) {
      bloc.append(
        el(
          'div',
          { class: 'renvoi__piste' },
          el('button', {
            class: 'bouton bouton--discret renvoi__choix',
            type: 'button',
            'data-capture': piste.captureId,
            texte: piste.extrait.slice(0, 70),
            onclick: () => {
              void (async () => {
                pistesPresentees.delete(capture.id);
                await signalerUtilisee('PISTES_ECHANGE');
                await majCapture(capture.id, { captureLiee: piste.captureId });
                annoncer('Rattaché.');
                await rendre();
              })();
            },
          }),
          el('span', { class: 'renvoi__pourquoi', texte: piste.pourquoi }),
        ),
      );
    }
    return bloc;
  }

  function rendreEntree(
    entree: EntreeRevueJson,
    capture: Capture | undefined,
    source: SourceGroupe,
  ): HTMLElement {
    const e = entree.element;
    const ligne = el('li', { class: 'entree', 'data-type': e.type, 'data-element': e.id, 'data-capture': e.captureId });

    // Spec `provenance` — « Élément en Revue » : chaque attribut déduit porte la
    // mention « déduit ». Un élément corrigé à la main n'en porte plus : ce que
    // l'utilisateur a réglé n'est plus une déduction.
    const deduits = !e.corrigeParHumain;
    const badge = (classe: string, libelle: string): HTMLElement =>
      el('span', { class: classe }, libelle, deduits ? ' ' : null, deduits ? marqueDeduit() : null);

    const badges = el(
      'div',
      { class: 'badges' },
      badge('badge badge--type', LIBELLE_TYPE[e.type]),
      e.poids
        ? badge(
            `badge badge--poids badge--poids-${e.poids.toLowerCase()}`,
            LIBELLE_POIDS[e.poids],
          )
        : null,
      e.echeance
        ? badge(
            'badge badge--echeance chiffres',
            `${dateLisible(e.echeance)} · ${LIBELLE_URGENCE[entree.urgence] ?? ''}`,
          )
        : null,
      // Spec `extraction` — « Expression floue ». Un horizon n'est pas une date, et
      // ne doit pas lui ressembler : pas de chiffres, pas d'urgence, et le mot
      // « sans date ferme » écrit en toutes lettres. Une date inventée passerait
      // pour une échéance promise, et le produit la dirait en retard.
      !e.echeance && e.horizon
        ? badge('badge badge--horizon', `sans date ferme · ${LIBELLE_HORIZON[e.horizon]}`)
        : null,
      e.interlocuteur ? badge('badge', e.interlocuteur) : null,
      entree.aConfirmer
        ? el('span', { class: 'badge badge--doute', texte: 'à confirmer' })
        : null,
    );

    // Spec `provenance` — « Déduction accompagnée de sa source » : le passage exact
    // est dans la carte, en citation, sans dépliage. Le texte de l'élément n'est que
    // ce passage remis en forme ; ce qui a été dit, c'est la capture.
    const passage = passageExact(e, capture?.texte);
    const intro = e.issuDeReunion ? 'le compte rendu dit' : undefined;

    // Spec `extraction` — « Expression relative » : l'expression d'origine reste
    // visible sur l'élément. La date est une déduction ; « avant vendredi » est ce
    // qui a été dit, et c'est lui qui permet de voir d'un coup d'œil qu'elle est
    // juste — ou qu'elle ne l'est pas. Elle est citée si elle figure dans le passage,
    // et présentée comme un libellé du système sinon.
    const origine = origineLisible(e);
    const raisons: (HTMLElement | string)[] = [];
    if (e.poidsIndice) {
      raisons.push(
        deduits
          ? deduitDe('Poids', e.poidsIndice, passage, { intro })
          : `Poids : ${e.poidsIndice}.`,
      );
    }
    if (e.echeanceIndice) {
      raisons.push(
        deduits
          ? deduitDe('Échéance', e.echeanceIndice, passage, { intro })
          : `Échéance : ${e.echeanceIndice}.`,
      );
    }
    if (origine) raisons.push(`Origine : ${origine}.`);
    const justification = el(
      'p',
      { class: 'entree__indice' },
      raisons.flatMap((r, i) => (i === 0 ? [r] : [' ', r])),
    );

    // Spec `provenance` — « Omissions signalées ». Une négation perdue au découpage
    // inverse la phrase : le passage est présenté à confirmer, avec la phrase entière.
    // Un nombre ou un nom perdu est seulement signalé.
    const omission = omissions.get(e.id);
    const negationBloquante = negationsAConfirmer.has(e.id);
    const blocOmission = omission
      ? negationBloquante
        ? blocNegationPerdue(e, omission)
        : noteOmission(omission)
      : null;

    const zoneActions = el('div', { class: 'entree__actions' });
    const zonePlan = el('div', { class: 'plan', hidden: true });
    const zoneAjustement = el('div', { class: 'ajustement', hidden: true });

    const doute = triAuto ? douteDe(e as ElementStocke, capture, negationBloquante) : null;
    zoneActions.append(
      bouton('Accepter', 'bouton--accepter', () => {
        // Une négation perdue ne s'accepte pas sans avoir lu la phrase entière : on
        // renvoie à la confirmation, on ne pose ni plan ni verdict. Aucun rappel ne
        // peut donc naître d'un passage dont le sens est peut-être inversé.
        if (negationBloquante) {
          annoncer('Une négation manque à ce passage. Lisez la phrase entière, puis confirmez-la.');
          (blocOmission?.querySelector('.omission__confirmer') as HTMLButtonElement | null)?.focus();
          return;
        }
        if (triAuto) {
          void decider(e, rangement(e, maintenantLocal()), 'C’est rangé.');
        } else if (actionnable(e.type) && !e.planDeclencheur) {
          zonePlan.hidden = false;
          // Le champ du premier geste quand il est demandé, sinon le premier déclencheur.
          (
            zonePlan.querySelector('.geste__etiquette:not([hidden]) input, .bouton--plan') as
              | HTMLElement
              | null
          )?.focus();
        } else {
          void decider(e, { verdict: 'ACCEPTE' }, 'Accepté.');
        }
      }),
      bouton('Ajuster', 'bouton--ajuster', () => {
        zoneAjustement.hidden = !zoneAjustement.hidden;
      }),
      // « Reporter » ne faisait que griser la ligne : ne rien décider suffit, elle reste là.
      bouton('Un jour', 'bouton--unjour', () => {
        void decider(e, { verdict: 'UN_JOUR' }, 'Classé « un jour ».');
      }),
      bouton('Supprimer', 'bouton--supprimer', () => {
        void decider(e, { verdict: 'REJETE' }, 'Supprimé.');
      }),
    );

    // Spec `premier-geste` — « Premier geste demandé pour une tâche floue » : le champ
    // vient avant les déclencheurs, et laissé vide le plan reste le texte de la tâche.
    const geste = zonePremierGeste(e);

    zonePlan.append(
      el('p', {
        class: 'plan__question',
        texte: 'Quand, ou à quel signal ? Une tâche sans plan reste une charge.',
      }),
      geste.noeud,
      ...declencheurs(e, capture).map(({ libelle, valeur }) =>
        bouton(libelle, 'bouton--plan', () => {
          void decider(
            e,
            { verdict: 'ACCEPTE', planDeclencheur: valeur, planAction: geste.action(), planPoseLe: maintenantLocal() },
            `Accepté — ${valeur}.`,
          );
        }),
      ),
      champLibrePlan(e, geste.action),
    );

    zoneAjustement.append(formulaireAjustement(e));

    const ecouter = reecoute(e, source);
    const question = questionDeReference(e);
    ligne.append(
      ...(doute && !negationBloquante ? [el('p', { class: 'entree__doute', texte: doute })] : []),
      badges,
      el('p', { class: 'entree__texte' }, dit(passage, { intro })),
      ...(blocOmission ? [blocOmission] : []),
      justification,
      ...(question ? [question] : []),
      ...(ecouter ? [ecouter] : []),
      zoneActions,
      zonePlan,
      zoneAjustement,
    );
    return ligne;
  }

  /**
   * Une négation perdue au découpage : la phrase entière, les mots manquants en évidence.
   *
   * Spec `provenance` — « Négation perdue au découpage ». « Il ne faut surtout pas, et
   * j'insiste, envoyer le devis » donne le passage « j'insiste, envoyer le devis » :
   * fidèle à la capture, et contraire à ce qui a été dit. Le passage seul ne permet pas
   * de le voir, alors la phrase est là, dans la carte, avec « ne … pas » surlignés.
   *
   * Deux sorties, aucune n'accepte : confirmer que le passage est bien ce qu'on veut
   * garder, ou reprendre la phrase entière. C'est seulement ensuite que « Accepter »
   * ouvre le plan — donc que le moindre rappel devient possible.
   */
  function blocNegationPerdue(e: ElementJson, omission: OmissionElementJson): HTMLElement {
    const manquantes = negationsPerdues(omission).map((m) => m.mots);
    const plages = omission.manques.map((m) => ({
      debut: m.debutCar - omission.debutPhrase,
      fin: m.finCar - omission.debutPhrase,
    }));

    return el(
      'div',
      { class: 'omission omission--negation', role: 'group', 'aria-label': 'Négation perdue' },
      el('p', {
        class: 'omission__titre',
        texte:
          'Ce passage a perdu une négation : sans elle, il peut dire le contraire de ce ' +
          'que vous avez dit. Voici la phrase entière.',
      }),
      el(
        'p',
        { class: 'omission__phrase' },
        dit(omission.phrase, {
          surligner: plages,
          intro: e.issuDeReunion ? 'le compte rendu dit' : undefined,
        }),
      ),
      el(
        'p',
        { class: 'omission__manque' },
        'Il manque : ',
        el('strong', { class: 'omission__mots', texte: manquantes.join(' … ') }),
        '.',
      ),
      el(
        'div',
        { class: 'omission__actions' },
        bouton('C’est bien cela', 'bouton--plein omission__confirmer', () => {
          void (async () => {
            // L'état d'avant porte explicitement « pas encore lu » : l'élément qui a
            // traversé le cœur ne connaît pas ce champ, et « Annuler » ne le rendrait
            // pas à sa confirmation.
            await appliquer({ ...e, omissionLevee: false } as ElementStocke, {
              omissionLevee: true,
            });
            annoncer('Phrase confirmée.');
            await rendre();
          })();
        }),
        bouton('Reprendre la phrase entière', 'bouton--ajuster omission__reprendre', () => {
          void decider(e, ajustementPhraseEntiere(e, omission), 'Phrase entière reprise.');
        }),
      ),
    );
  }

  /**
   * Ce que la phrase d'origine dit en plus : un nombre, un nom, ou une négation déjà
   * confirmée. Un simple signalement — l'élément reste décidable sans rien de plus.
   */
  function noteOmission(omission: OmissionElementJson): HTMLElement {
    const mots = [...new Set(omission.manques.map((m) => m.mots))];
    return el(
      'p',
      { class: 'entree__omission', role: 'note' },
      dit(mots, { intro: 'La phrase d’origine dit aussi' }),
      '.',
    );
  }

  /**
   * « Quel Marc ? » — la question posée quand la mémoire ne tranche pas.
   *
   * Spec `memoire` — « Ambiguïté non résolue » : les candidats sont classés et la
   * question est posée, le système ne choisit pas silencieusement. Chaque candidat
   * porte ce sur quoi il est placé là ; sans cette phrase on accepte le premier, ce
   * qui revient exactement à laisser choisir à sa place.
   *
   * Quand la mémoire tranche, l'écran **propose** au lieu d'appliquer, et dit sur
   * quoi il s'appuie. Remplacer « Marc » par « Marc Dupuis » sans le demander
   * reviendrait à réécrire la note de quelqu'un d'autre.
   *
   * Rien n'est bloqué dans un cas comme dans l'autre : l'élément se décide comme les
   * autres, avec sa référence telle qu'elle a été dite. Une question qui empêche
   * d'avancer coûte plus cher que l'ambiguïté qu'elle lève.
   */
  function questionDeReference(e: ElementJson): HTMLElement | null {
    const resolution = references.get(e.id);
    if (!resolution) return null;
    const retenu = resolution.retenu ?? null;
    if (!retenu && !resolution.aQuestionner) return null;

    const bloc = el(
      'div',
      { class: 'reference', 'data-element': e.id },
      el('p', {
        class: 'reference__question',
        texte: retenu
          // Spec `memoire` — « Prénom résolu par le contexte » : le système propose,
          // il n'applique pas. Écrire « Marc Dupuis » à la place de ce qui a été dit
          // sans le demander serait réécrire la note.
          ? `« ${resolution.reference} » — sans doute ${retenu.nom} ?`
          : `« ${resolution.reference} » — de qui s’agit-il ?`,
      }),
    );

    if (retenu) {
      bloc.append(el('p', { class: 'reference__appui', texte: retenu.appui }));
    }

    for (const candidat of resolution.candidats) {
      bloc.append(
        el(
          'div',
          { class: 'reference__candidat' },
          el('button', {
            class: 'bouton bouton--discret reference__choix',
            type: 'button',
            'data-nom': candidat.nom,
            texte:
              retenu?.entiteId === candidat.entiteId ? `Oui, ${candidat.nom}` : candidat.nom,
            onclick: () => {
              void decider(
                e,
                { interlocuteur: candidat.nom, corrigeParHumain: true },
                `Il s’agit de ${candidat.nom}.`,
              );
            },
          }),
          // L'appui du candidat proposé est déjà écrit au-dessus, en entier.
          retenu?.entiteId === candidat.entiteId
            ? null
            : el('span', { class: 'reference__appui', texte: candidat.appui }),
        ),
      );
    }
    return bloc;
  }

  /**
   * Le renvoi d'un élément vers le moment où il a été dit.
   *
   * Trancher demande parfois d'entendre la phrase : une transcription approximative
   * se juge mal sur le texte seul. La position est estimée à partir de la place du
   * passage dans le texte — le libellé le dit, il ne promet pas une mesure.
   */
  function reecoute(e: ElementJson, source: SourceGroupe): HTMLElement | null {
    if (!source.audioDisponible || typeof e.debutMs !== 'number') return null;
    return el('button', {
      class: 'bouton bouton--ecouter',
      type: 'button',
      texte: `Écouter ce passage (vers ${duree(e.debutMs)})`,
      onclick: () => source.ecouterA(e.debutMs as number),
    });
  }

  function bouton(libelle: string, classe: string, action: () => void): HTMLButtonElement {
    return el('button', { class: `bouton ${classe}`, type: 'button', texte: libelle, onclick: action });
  }

  /** Des déclencheurs, pas des heures : « quand X, je fais Y ». */
  function declencheurs(
    e: ElementJson,
    capture: Capture | undefined,
  ): { libelle: string; valeur: string }[] {
    const liste = [
      { libelle: 'Ce soir', valeur: 'ce soir' },
      { libelle: 'Demain matin', valeur: 'demain matin, au premier créneau' },
      { libelle: 'Prochain créneau libre', valeur: 'au prochain créneau libre' },
    ];
    if (e.interlocuteur) {
      // Change `agenda-local` : les réunions des sept prochains jours qui concernent
      // l'interlocuteur, proposées comme signal. Le plan reste une phrase ; le cœur la
      // reconnaîtra dans l'agenda.
      for (const r of reunionsAvec(e.interlocuteur).reverse()) {
        liste.unshift({ libelle: `Avant « ${r.titre} » (${quandLisible(r.debut)})`, valeur: `avant ${r.titre}` });
      }
      liste.unshift({
        libelle: `Quand je vois ${e.interlocuteur}`,
        valeur: `quand je vois ${e.interlocuteur}`,
      });
    }
    if (capture?.source === 'VOCALE') {
      liste.push({ libelle: 'Au prochain point', valeur: 'au prochain point d’équipe' });
    }
    return liste;
  }

  /** Au plus deux réunions à venir qui concernent cette personne, titres distincts. */
  function reunionsAvec(personne: string): EvenementJson[] {
    const prenom = normaliser(personne).split(/\s+/)[0];
    if (!prenom) return [];
    const concerne = (texte: string) => normaliser(texte).split(/[^a-z0-9]+/).includes(prenom);
    const vues = new Set<string>();
    return evenementsAVenir
      .filter((ev) => !ev.journeeEntiere && ((ev.participants ?? []).some(concerne) || concerne(ev.titre)))
      .filter((ev) => !vues.has(ev.titre) && Boolean(vues.add(ev.titre)))
      .slice(0, 2);
  }

  function quandLisible(local: string): string {
    const d = new Date(`${local}:00`);
    return d.toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  }

  function champLibrePlan(e: ElementJson, action: () => string = () => e.texte): HTMLElement {
    const champ = el('input', {
      class: 'champ',
      type: 'text',
      placeholder: 'Ou : quand…',
      'aria-label': 'Déclencheur libre',
    });
    const valider = el('button', {
      class: 'bouton bouton--plan',
      type: 'button',
      texte: 'Poser',
      onclick: () => {
        const valeur = champ.value.trim();
        if (!valeur) return;
        void decider(
          e,
          { verdict: 'ACCEPTE', planDeclencheur: valeur, planAction: action(), planPoseLe: maintenantLocal() },
          `Accepté — ${valeur}.`,
        );
      },
    });
    return el('div', { class: 'plan__libre' }, champ, valider);
  }

  /** Seuls les champs déduits sont modifiables, sur un seul écran. */
  function formulaireAjustement(e: ElementJson): HTMLElement {
    const type = el('select', { class: 'champ', 'aria-label': 'Type' });
    for (const [valeur, libelle] of Object.entries(LIBELLE_TYPE)) {
      type.append(el('option', { value: valeur, selected: valeur === e.type, texte: libelle }));
    }
    const echeance = el('input', {
      class: 'champ chiffres',
      type: 'date',
      value: e.echeance ?? '',
      'aria-label': 'Échéance',
    });
    const interlocuteur = el('input', {
      class: 'champ',
      type: 'text',
      value: e.interlocuteur ?? '',
      placeholder: 'Interlocuteur',
      'aria-label': 'Interlocuteur',
    });
    // Change `agenda-local` : la durée se corrige comme le reste, et prime ensuite sur
    // toute ré-analyse (spec `agenda` — « Durée corrigée »).
    const dureeChoisie = el('select', { class: 'champ', 'aria-label': 'Durée' });
    for (const [valeur, libelle] of [
      ['', 'Inconnue'],
      ['COURTE', 'Quelques minutes'],
      ['MOYENNE', 'Une vingtaine de minutes'],
      ['LONGUE', 'Une heure ou plus'],
    ] as const) {
      dureeChoisie.append(el('option', { value: valeur, selected: (e.duree ?? '') === valeur, texte: libelle }));
    }
    const groupePoids = el('div', { class: 'poids-choix', role: 'group', 'aria-label': 'Poids' });
    let poidsChoisi = e.poids ?? 'MOYEN';
    for (const valeur of ['FAIBLE', 'MOYEN', 'FORT'] as const) {
      const b = el('button', {
        class: 'bouton bouton--poids',
        type: 'button',
        texte: LIBELLE_POIDS[valeur].replace('Poids ', ''),
        'aria-pressed': String(poidsChoisi === valeur),
        onclick: () => {
          poidsChoisi = valeur;
          for (const autre of groupePoids.querySelectorAll('button')) {
            autre.setAttribute('aria-pressed', String(autre === b));
          }
        },
      });
      groupePoids.append(b);
    }

    // Change `rappels-silence-critique` : un rappel critique passe sans attendre,
    // plage de silence et réunion comprises.
    const critique = el('input', {
      type: 'checkbox',
      class: 'case',
      name: 'critique',
      checked: e.critique === true,
    }) as HTMLInputElement;

    const enregistrer = el('button', {
      class: 'bouton bouton--plein',
      type: 'button',
      texte: 'Enregistrer la correction',
      onclick: () => {
        const correction: Partial<ElementStocke> = {
            type: type.value as ElementJson['type'],
            typeConfiance: 1,
            echeance: echeance.value || null,
            echeanceConfiance: echeance.value ? 1 : null,
            echeanceIndice: echeance.value ? 'corrigé à la main' : null,
            poids: poidsChoisi,
            poidsConfiance: 1,
            poidsIndice: 'poids fixé à la main',
            interlocuteur: interlocuteur.value.trim() || null,
            interlocuteurConfiance: interlocuteur.value.trim() ? 1 : null,
            duree: (dureeChoisie.value || null) as ElementJson['duree'],
            dureeConfiance: dureeChoisie.value ? 1 : null,
            dureeIndice: dureeChoisie.value ? 'fixée à la main' : null,
            critique: critique.checked,
            corrigeParHumain: true,
            // L'heure allait avec la date qu'on vient de changer.
            ...((echeance.value || null) === (e.echeance ?? null) ? {} : { heure: null }),
        };
        void decider(
          e,
          triAuto ? { ...correction, ...rangement({ ...e, ...correction }, maintenantLocal()) } : correction,
          'Correction enregistrée.',
        );
      },
    });

    return el(
      'div',
      { class: 'ajustement__grille' },
      el('label', { class: 'champ__etiquette' }, 'Type', type),
      el('label', { class: 'champ__etiquette' }, 'Échéance', echeance),
      el('label', { class: 'champ__etiquette' }, 'Interlocuteur', interlocuteur),
      el('label', { class: 'champ__etiquette' }, 'Durée', dureeChoisie),
      el('div', { class: 'champ__etiquette' }, 'Poids', groupePoids),
      el(
        'label',
        { class: 'champ__etiquette champ__etiquette--case' },
        critique,
        'Critique : me le rappeler sans attendre',
      ),
      enregistrer,
    );
  }

  async function decider(
    e: ElementJson,
    ajustement: Partial<ElementStocke>,
    annonce: string,
  ): Promise<void> {
    await appliquer(e, ajustement);
    annoncer(annonce);
    await rendre();
  }

  async function accepterGroupe(entrees: EntreeRevueJson[]): Promise<void> {
    dernierLot = [];
    for (const entree of entrees) {
      const e = entree.element;
      const ajustement: Partial<ElementStocke> = actionnable(e.type)
        ? {
            verdict: 'ACCEPTE',
            planDeclencheur: e.planDeclencheur ?? 'au prochain créneau libre',
            planAction: e.texte,
            planPoseLe: maintenantLocal(),
          }
        : { verdict: 'ACCEPTE' };
      await appliquer(e, ajustement, true);
    }
    annoncer(`${entrees.length} éléments acceptés.`);
    await rendre();
  }

  await rendre();

  return () => {
    demonte = true;
    libererLecteurs();
  };
}

/** Ce qu'un groupe de Revue offre à ses éléments : sa source, et de quoi la réécouter. */
interface SourceGroupe {
  noeud: HTMLElement;
  audioDisponible: boolean;
  /** Ouvre la source et lance la lecture à cette position, en millisecondes. */
  ecouterA: (ms: number) => void;
}
