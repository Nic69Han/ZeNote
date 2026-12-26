/**
 * Le point d'entrée : coquille de l'application et navigation entre les écrans.
 *
 * Trois surfaces portent le produit — Capturer, La Revue, Maintenant. Recherche et
 * Réglages ne s'ajoutent pas à cette liste : on ne les traverse pas dans une journée
 * de travail, on y va quand on cherche quelque chose ou qu'on veut ses données. Elles
 * vivent donc en retrait, sous l'en-tête, et non dans la barre du bas.
 */

import './styles/base.css';
import './styles/ecrans.css';
import './styles/aide.css';
import { registerSW } from 'virtual:pwa-register';
import {
  capturer,
  recupererEnregistrements,
  traiterFileAnalyse,
  relireNotes,
  traiterFileTranscription,
} from './services/pipeline.ts';
import { rangerArriere } from './services/tri.ts';
import { synchroniserCloche } from './services/cloche.ts';
import { assurerCoffreCharge, etatCoffre, verrouiller } from './securite/coffre.ts';
import {
  ecrireReglage,
  elementsDeCapture,
  lireCapture,
  lireReglages,
  listerCaptures,
  listerElements,
  majCapture,
  majElement,
  supprimerCapture,
  toutEffacer,
  type Reglages,
} from './stockage/depot.ts';
import { el, vider } from './ui/dom.ts';
import { veillerPendantEnregistrement } from './audio/veille.ts';
import { surEnregistrement } from './audio/enregistreur.ts';
import { montrerCapturer } from './ui/capturer.ts';
import { montrerMaintenant } from './ui/maintenant.ts';
import { montrerRevue } from './ui/revue.ts';
import { montrerSemaine } from './ui/semaine.ts';
import { montrerRecherche } from './ui/recherche.ts';
import { montrerPersonnes } from './ui/personnes.ts';
import { montrerReglages } from './ui/reglages.ts';
import { montrerDeverrouillage } from './ui/deverrouillage.ts';
import { montrerRappels } from './ui/rappels.ts';
import {
  ABSENCE_AVANT_REPRISE_MS,
  aQuelqueChose,
  enSilence,
  rappelsDuPointDeRupture,
  reunionQuiSeTermine,
} from './services/rappels.ts';
import { observerReprise } from './services/reprise.ts';
import { maintenantLocal } from './services/pipeline.ts';
import { lireInvitationDeLAdresse, rafraichirCompte } from './compte/compte.ts';

type Onglet =
  | 'capturer'
  | 'revue'
  | 'maintenant'
  | 'recherche'
  | 'personnes'
  | 'semaine'
  | 'reglages';

/** Les trois surfaces de la barre du bas : celles d'une journée de travail. */
const ONGLETS: { cle: Onglet; libelle: string }[] = [
  { cle: 'capturer', libelle: 'Dicter' },
  { cle: 'maintenant', libelle: 'À faire' },
  { cle: 'revue', libelle: 'À vérifier' },
];

/** Les écrans en retrait, atteints depuis l'en-tête. */
const ECRANS_RETRAIT: { cle: Onglet; libelle: string }[] = [
  { cle: 'recherche', libelle: 'Rechercher' },
  { cle: 'personnes', libelle: 'Les gens' },
  { cle: 'semaine', libelle: 'La semaine' },
  { cle: 'reglages', libelle: 'Vos données' },
];

const TOUS = [...ONGLETS, ...ECRANS_RETRAIT];

const THEMES: Reglages['theme'][] = ['auto', 'clair', 'sombre'];

async function demarrer(): Promise<void> {
  // Change `comptes-utilisateurs` : un lien d'invitation s'ouvre sur « Vos données »,
  // et son code quitte l'adresse avant tout rendu.
  lireInvitationDeLAdresse();
  const reglages = await lireReglages();
  appliquerTheme(reglages.theme);

  const vue = document.getElementById('vue') as HTMLElement;
  const navigation = document.getElementById('navigation') as HTMLElement;
  const basculeTheme = document.getElementById('bascule-theme') as HTMLButtonElement;

  for (const onglet of ONGLETS) {
    navigation.append(
      el('a', {
        class: 'nav__lien',
        href: `#${onglet.cle}`,
        'data-onglet': onglet.cle,
        texte: onglet.libelle,
      }),
    );
  }

  // Spec `reunions` — « Aucun enregistrement à l'insu des participants ». Le voyant
  // vit dans la coquille, pas dans l'écran de capture : un enregistrement continue
  // quand on change d'écran, et un voyant qui disparaît avec l'écran laisserait le
  // micro tourner sans que rien ne le dise. C'est exactement ce que l'exigence
  // interdit, et ce serait invisible depuis l'écran de capture.
  // Le voyant dit ce qui se passe ; le lien, lui, ramène à l'endroit où l'on arrête. Une
  // réunion dure une heure et on consulte d'autres écrans pendant ce temps : sans lien,
  // il fallait deviner que l'arrêt se trouve sur l'écran de capture.
  const voyant = el(
    'div',
    { class: 'voyant-enregistrement', role: 'status', hidden: true },
    'Enregistrement en cours',
    el('a', {
      class: 'voyant-enregistrement__retour',
      href: '#capturer',
      texte: 'Revenir à la capture',
    }),
  );
  document.body.prepend(voyant);
  veillerPendantEnregistrement();
  surEnregistrement((enCours) => {
    voyant.hidden = enCours === null;
  });

  const bandeRappels = document.getElementById('rappels') as HTMLElement;
  const retrait = document.getElementById('retrait') as HTMLElement;
  for (const ecran of ECRANS_RETRAIT) {
    const lien = el('a', {
        class: 'retrait__lien',
        href: `#${ecran.cle}`,
        'data-ecran': ecran.cle,
        texte: ecran.libelle,
      });
    // Chercher sert tous les jours ; le reste attend dans le menu.
    if (ecran.cle === 'recherche') retrait.prepend(lien);
    else basculeTheme.before(lien);
  }
  const menu = document.getElementById('menu') as HTMLDetailsElement;
  document.addEventListener('click', (e) => {
    if (!menu.contains(e.target as Node) || (e.target as Element).closest('a')) menu.open = false;
  });
  menu.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    menu.open = false;
    menu.querySelector('summary')?.focus();
  });

  basculeTheme.textContent = libelleTheme(reglages.theme);
  basculeTheme.addEventListener('click', () => {
    const suivant = THEMES[(THEMES.indexOf(reglages.theme) + 1) % THEMES.length];
    reglages.theme = suivant;
    appliquerTheme(suivant);
    basculeTheme.textContent = libelleTheme(suivant);
    void ecrireReglage('theme', suivant);
  });

  /**
   * De quoi démonter l'écran courant. Sans cela, un écran qui tient une ressource
   * vivante — la capture tient le micro et une minuterie — la garde ouverte après
   * qu'on l'a quitté.
   */
  let demonterEcran: (() => void) | undefined;

  // Le raccourci « Dicter ». L'adresse est nettoyée aussitôt : recharger la page ne doit pas
  // rouvrir le micro.
  let dicterAussitot = new URLSearchParams(location.search).has('dicter');
  if (dicterAussitot) history.replaceState(null, '', '/#capturer');

  async function afficher(): Promise<void> {
    const onglet = (location.hash.replace('#', '') || 'capturer') as Onglet;
    const valide = TOUS.some((o) => o.cle === onglet) ? onglet : 'capturer';

    for (const lien of navigation.querySelectorAll<HTMLAnchorElement>('.nav__lien')) {
      const actif = lien.dataset.onglet === valide;
      lien.classList.toggle('nav__lien--actif', actif);
      if (actif) lien.setAttribute('aria-current', 'page');
      else lien.removeAttribute('aria-current');
    }

    for (const lien of retrait.querySelectorAll<HTMLAnchorElement>('.retrait__lien')) {
      const actif = lien.dataset.ecran === valide;
      lien.classList.toggle('retrait__lien--actif', actif);
      if (actif) lien.setAttribute('aria-current', 'page');
      else lien.removeAttribute('aria-current');
    }

    demonterEcran?.();
    demonterEcran = undefined;

    vider(vue);
    document.documentElement.dataset.ecran = valide;

    // Capturer passe toujours ; tout ce qui relit attend le déverrouillage. C'est la
    // seule barrière du produit, et elle ne tombe jamais sur le geste de capture.
    if (valide !== 'capturer' && (await assurerCoffreCharge()) === 'VERROUILLE') {
      montrerDeverrouillage(vue, () => void afficher());
      return;
    }

    if (valide === 'capturer') {
      demonterEcran = montrerCapturer(vue, reglages, dicterAussitot);
      dicterAussitot = false;
    }
    else if (valide === 'revue') demonterEcran = await montrerRevue(vue);
    else if (valide === 'maintenant') demonterEcran = await montrerMaintenant(vue);
    else if (valide === 'recherche') demonterEcran = await montrerRecherche(vue);
    else if (valide === 'personnes') demonterEcran = await montrerPersonnes(vue);
    else if (valide === 'semaine') await montrerSemaine(vue);
    else await montrerReglages(vue);
  }

  /** La bande en cours, pour ne jamais en empiler deux. */
  let fermerRappels: (() => void) | undefined;

  /**
   * Présente ce qu'un point de rupture livre.
   *
   * Rien ne s'affiche coffre fermé : les rappels demandent de lire les éléments, et
   * les lire demande l'authentification. C'est cohérent — une bande qui annoncerait
   * « trois choses à voir » sans pouvoir les nommer serait pire que le silence.
   */
  async function presenterRappels(): Promise<void> {
    if ((await assurerCoffreCharge()) === 'VERROUILLE') return;
    try {
      const moment = await rappelsDuPointDeRupture();
      if (!aQuelqueChose(moment) || moment.rappels.length === 0) return;
      fermerRappels?.();
      fermerRappels = montrerRappels(bandeRappels, moment, () => {
        fermerRappels = undefined;
      });
    } catch {
      // Un rappel qui ne se calcule pas ne doit rien casser : l'application entière
      // ne dépend pas de lui.
    }
  }

  window.addEventListener('hashchange', () => {
    // Un lien d'invitation ouvert dans un onglet déjà ouvert ne recharge pas la page.
    lireInvitationDeLAdresse();
    void afficher();
  });

  // L'ouverture est aussi le moment où la note « Où vous en étiez » se rend (spec
  // `reprise`) : notée avant le premier écran, pour que Maintenant, s'il s'ouvre en
  // premier, la montre.
  observerReprise();

  // Fermeture de l'onglet ou passage en arrière-plan : on tente la même sortie propre.
  // L'écriture est asynchrone et rien ne garantit qu'elle aboutisse ici — mais tenter
  // vaut mieux que laisser le micro ouvert et l'enregistrement par terre.
  window.addEventListener('pagehide', () => demonterEcran?.());

  // L'état du compte se lit sans retarder le premier écran : la capture n'attend
  // jamais le réseau. D'ici là, l'appareil se tient pour déconnecté, et rien ne part.
  void rafraichirCompte();
  await afficher();

  // Ce qu'un arrêt brutal a laissé en chemin devient une capture, avant tout le
  // reste : elle doit entrer dans les files de transcription et d'analyse comme les
  // autres, et pour cela exister avant qu'elles ne tournent.
  void recupererEnregistrements()
    .catch(() => 0)
    .then(() => traiterFileTranscription())
    .catch(() => {})
    .then(() => traiterFileAnalyse())
    .then(async () => rangerArriere(await listerCaptures()))
    .then(() => relireNotes())
    .catch(() => {})
    .finally(() => void synchroniserCloche().catch(() => undefined));

  // Un rappel touché alors que l'application est déjà ouverte.
  navigator.serviceWorker?.addEventListener('message', ({ data }) => {
    if ((data as { type?: string } | null)?.type === 'zenote-rappel') location.hash = '#maintenant';
  });

  // Ouvrir l'application est une reprise : c'est le point de rupture que le produit
  // sait observer, et donc le moment où les rappels arrivent.
  void presenterRappels();

  // Change `agenda-local` : la fin d'une réunion de l'agenda est un autre point de
  // rupture. On le guette chaque minute, application ouverte et visible — une page
  // fermée ne se réveille pas —, et on ne le présente qu'une fois par réunion.
  const finsPresentees = new Set<string>();
  // Change `rappels-silence-critique`, décision 4 : la fin de la plage de silence se
  // guette de même. Ce qu'elle a retenu est présenté à sa sortie, application ouverte.
  let etaitEnSilence = enSilence((await lireReglages()).silence, maintenantLocal());
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    void reunionQuiSeTermine().then((id) => {
      if (!id || finsPresentees.has(id)) return;
      finsPresentees.add(id);
      void presenterRappels();
    });
    void lireReglages().then((r) => {
      const maintenant = enSilence(r.silence, maintenantLocal());
      if (etaitEnSilence && !maintenant) void presenterRappels();
      etaitEnSilence = maintenant;
    });
  }, 60_000);

  /**
   * Le coffre se referme quand l'application reste en arrière-plan.
   *
   * Pas au premier masquage : sur un téléphone, répondre à un message puis revenir
   * prend trois secondes, et redemander une empreinte à chaque fois rendrait le
   * chiffrement insupportable — donc désactivé, donc inutile. Pas jamais non plus :
   * une clé dépliée dans un onglet oublié n'est plus une clé. Deux minutes est le
   * compromis, et il n'est pas réglable : ce serait une décision de plus à prendre.
   */
  const REPOS_AVANT_VERROU_MS = 120_000;
  let verrouEnAttente: number | undefined;
  /** Le moment où l'application a été quittée, pour mesurer l'absence au retour. */
  let quitteeA: number | undefined;

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void rafraichirCompte();
      window.clearTimeout(verrouEnAttente);
      verrouEnAttente = undefined;
      const absence = quitteeA === undefined ? 0 : Date.now() - quitteeA;
      quitteeA = undefined;
      if (absence >= ABSENCE_AVANT_REPRISE_MS) {
        void presenterRappels();
        // Le même point de rupture rend la note de reprise ; si Maintenant est sous
        // les yeux, il se redessine pour la montrer.
        observerReprise();
        if (location.hash === '#maintenant') void afficher();
      }
      return;
    }
    quitteeA = Date.now();
    void synchroniserCloche().catch(() => undefined);
    if (etatCoffre() !== 'OUVERT') return;
    verrouEnAttente = window.setTimeout(() => {
      verrouiller();
      // L'écran est caché : le redessiner maintenant ne fait sauter aucune lecture en
      // cours, et évite de retrouver au retour des notes déchiffrées sous un coffre
      // fermé.
      void afficher();
    }, REPOS_AVANT_VERROU_MS);
  });
}

function appliquerTheme(theme: Reglages['theme']): void {
  document.documentElement.dataset.theme = theme;
}

function libelleTheme(theme: Reglages['theme']): string {
  return theme === 'auto' ? 'Thème : auto' : theme === 'clair' ? 'Thème : clair' : 'Thème : sombre';
}

/**
 * Accès local pour les tests de bout en bout et les démonstrations. Tout reste sur
 * l'appareil : ces fonctions n'ouvrent aucune porte vers l'extérieur.
 */
declare global {
  interface Window {
    __zenote: {
      capturer: typeof capturer;
      traiterFileAnalyse: typeof traiterFileAnalyse;
      toutEffacer: typeof toutEffacer;
      /**
       * Modifier une capture après coup — ce que fait la transcription quand elle
       * rend son texte et ce qu'elle a mal entendu. Sans cette porte, l'incertitude
       * de transcription ne serait vérifiable qu'en faisant mal parler un micro.
       */
      majCapture: typeof majCapture;
      /**
       * Poser un réglage sans passer par l'écran — dont l'analyse distante, pour
       * vérifier son repli sans confirmation à chaque parcours.
       */
      ecrireReglage: typeof ecrireReglage;
      /** Retirer une capture et ses éléments, pour qu'un parcours ne pèse pas sur le suivant. */
      supprimerCapture: typeof supprimerCapture;
      /** Lire les éléments d'une capture, et en décider sans passer par la Revue. */
      elementsDeCapture: typeof elementsDeCapture;
      majElement: typeof majElement;
      lireCapture: typeof lireCapture;
      /**
       * Poser une date de fait ou un verdict sur un élément, et relire éléments et
       * réglages : de quoi composer une semaine passée sans attendre sept jours.
       */
      listerElements: typeof listerElements;
      listerCaptures: typeof listerCaptures;
      lireReglages: typeof lireReglages;
    };
  }
}
window.__zenote = {
  capturer,
  traiterFileAnalyse,
  toutEffacer,
  majCapture,
  ecrireReglage,
  supprimerCapture,
  elementsDeCapture,
  majElement,
  lireCapture,
  listerElements,
  listerCaptures,
  lireReglages,
};

registerSW({ immediate: true });
void demarrer();
