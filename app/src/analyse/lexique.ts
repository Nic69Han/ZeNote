/**
 * Le vocabulaire de l'analyseur local.
 *
 * PROVISOIRE : ces listes tiennent lieu de compréhension en attendant l'appel au
 * modèle. Elles sont séparées du code de décision pour rester lisibles et corrigeables
 * sans toucher à la logique.
 */

/** Verbes d'action qui font d'un passage une tâche. */
export const VERBES_ACTION = [
  'appeler',
  'relancer',
  'envoyer',
  'transmettre',
  'préparer',
  'relire',
  'rédiger',
  'écrire',
  'vérifier',
  'valider',
  'corriger',
  'finir',
  'terminer',
  'boucler',
  'lancer',
  'organiser',
  'planifier',
  'programmer',
  'caler',
  'réserver',
  'commander',
  'acheter',
  'payer',
  'signer',
  'chiffrer',
  'arbitrer',
  'trancher',
  'recruter',
  'contacter',
  'demander',
  'répondre',
  'voir',
  'faire',
  'prendre',
  'passer',
  'mettre',
  'monter',
  'revoir',
  'traiter',
  'déposer',
  'rappeler',
  'confirmer',
  'annuler',
  'déclarer',
  'inscrire',
  'ranger',
  'nettoyer',
  'trouver',
  'chercher',
  'lire',
  'comparer',
  'négocier',
  'présenter',
  'partager',
  'publier',
  'tester',
  'corriger',
  'déployer',
];

/**
 * Verbes qui ne font une tâche qu'en tête de passage.
 *
 * Ailleurs dans une phrase ils racontent autant qu'ils demandent (« il doit changer »),
 * et les compter partout transformerait des informations en tâches.
 */
export const VERBES_EN_TETE = (
  'dire annoncer expliquer confier monter démonter prévenir classer remercier informer inviter recontacter rendre renvoyer récupérer régler gérer avancer ' +
  'ajouter noter créer imprimer apporter amener installer réparer remplacer changer fixer poser discuter ' +
  'sortir déposer passer aller chercher ranger nettoyer laver arroser emmener accompagner retirer poster emprunter ' +
  'parler regarder étudier contrôler résilier renouveler livrer facturer rembourser virer ouvrir fermer ' +
  'déplacer décaler repousser briefer débriefer suivre archiver compléter remplir proposer penser'
).split(' ');

/** Amorces qui annoncent explicitement une tâche même sans verbe listé. */
export const AMORCES_TACHE = [
  'penser a',
  'pensez a',
  'pense a',
  'il faut',
  'faut que',
  'ne pas oubli',
  'pas oublier de',
  'note de ',
  'a faire',
];

/** Un engagement est une promesse faite à quelqu'un. */
export const AMORCES_ENGAGEMENT = [
  "je m'engage",
  'jai promis',
  "j'ai promis",
  'jai dit que je',
  "j'ai dit que je",
  'je me suis engage',
  'promis a',
  'je dois rendre',
  'je leur ai dit',
  'je lui ai dit',
];

/** Une attente, c'est quelqu'un qui doit quelque chose à l'utilisateur. */
/**
 * Une promesse faite à quelqu'un, nommé dans la phrase.
 *
 * « J'ai dit à Karim que je lui envoie le planning » n'est pas une note sur Karim :
 * c'est une dette. La liste d'amorces fixes ne l'attrapait pas, parce que le nom
 * s'intercale entre le verbe et la suite — et la phrase finissait en simple
 * information, c'est-à-dire en rien du tout.
 *
 * S'applique au texte normalisé, donc sans majuscules : c'est la préposition qui
 * marque le destinataire, pas la capitale.
 */
export const MOTIF_ENGAGEMENT_ADRESSE =
  /\bj'?e?\s*(?:ai|me suis)\s+(?:dit|promis|engage|annonce|assure|confirme)\s+(?:a|aupres de)\s+\S+/;

/** « Je lui ai dit que je… », « je leur ai promis de… » : le même engagement, sans le nom. */
export const MOTIF_ENGAGEMENT_PRONOM =
  /\bje\s+(?:lui|leur)\s+ai\s+(?:dit|promis|assure|confirme)\b/;

/**
 * Quelqu'un dont on attend quelque chose, sujet de sa propre phrase.
 *
 * « Sophie doit me renvoyer le chiffrage » : la personne responsable est en tête,
 * sans préposition, là où les autres règles ne la cherchent pas. Sans elle,
 * l'attente était bien reconnue mais n'était attachée à personne — donc
 * impossible à relancer, ce qui est tout son intérêt.
 */
export const MOTIF_RESPONSABLE_SUJET =
  /^\s*(?:(?:[Ee]t|[Aa]lors|[Mm]ais|[Dd]onc)\s+)?([A-ZÉÈÊÀÂÇÎÔÛ][\p{L}'\u2019-]+)\s+(?:(?:il|elle)\s+)?(?:doit|dois|doivent|va|vont|devait|devaient|m'a|me|nous)\b/u;

/**
 * « Paul dois me renvoyer » : la même attente, telle que le moteur vocal l'écrit.
 * « Je dois me » et « tu dois me » n'en sont pas.
 */
export const MOTIF_ATTENTE_ENTENDUE = /\b(?!je\b|tu\b)[a-z][a-z'-]*\s+dois\s+(?:me\b|m'|nous\b)/;

/**
 * « Je m'en occupe », « je te l'envoie », « je vérifie » : se charger de quelque chose à
 * voix haute, sans dire à qui. Surtout en réunion.
 */
export const MOTIF_JE_M_EN_CHARGE =
  /\bje\s+(?:(?:te|vous|le|la|les|lui|leur)\s+|(?:t'|l'|m'en\s+))*(?:l')?(?:occupe|charge|appelle|rappelle|envoie|renvoie|previens|verifie|prepare|transmets|relance)\b/;

/**
 * Ceux qu'on appelle, relance ou prévient : compléments directs, sans préposition.
 *
 * « Rappeler Sophie » est la note de manager la plus banale, et Sophie n'y était
 * rattachée à rien.
 */
export const MOTIF_PERSONNE_DIRECTE =
  /(?:^|[^\p{L}])(?:(?:[Rr]app|[Aa]pp)el\p{L}*|[Rr]elanc\p{L}*|[Pp]r[ée]v\p{L}*|[Vv]oir|[Vv]oyez|(?:[Rr]ec|[Cc])ontact\p{L}*|[Rr]emerci\p{L}*|[Ii]nform\p{L}*|[Ii]nvit\p{L}*|[Bb]rief\p{L}*)\s+([A-ZÉÈÊÀÂÇÎÔÛ][\p{L}'\u2019-]+(?:\s+[A-ZÉÈÊÀÂÇÎÔÛ][\p{L}'\u2019-]+)?)/u;

/** « Le chantier de Bron » : ce qui suit est un lieu. */
export const MOTIF_LIEU =
  /\b(?:chantier|site|agence|gare|mairie|ville|d[ée]p[ôo]t|route|rue|entrep[ôo]t|magasin|boutique|usine|commune|h[ôo]pital|a[ée]roport)\s+(?:de|d['\u2019])\s*$/iu;

/** Politesses et acquiescements : dits, mais rien à en faire. */
export const FORMULES_SANS_SUITE =
  /^(?:\s|[.,!?]|\b(?:bonjour|bonsoir|merci|beaucoup|oui|non|ok|okay|d'accord|parfait|tres|bien|voila|a tous|a toutes|bonne journee|bonne soiree|au revoir|alors|bon|euh|c'est deja fait|c'est note|et)\b)+$/;

export const AMORCES_ATTENTE = [
  "j'attends",
  'jattends',
  'en attente de',
  'doit me',
  'doivent me',
  "doit m'",
  'doit nous',
  'doivent nous',
  'me revient',
  'me renvoie',
  'attendre le retour',
  'attendre la reponse',
  'toujours pas recu',
  'pas encore recu',
  'toujours pas eu',
];

export const AMORCES_DECISION = [
  'on a decide',
  'jai decide',
  "j'ai decide",
  'decision prise',
  'on part sur',
  'on retient',
  'on valide',
  'acte que',
  'on abandonne',
  'on a choisi',
  'on choisit',
  'on decale',
];

export const AMORCES_IDEE = [
  'idee',
  'et si on',
  'on pourrait',
  'ce serait bien de',
  'a creuser',
  'un jour',
  'peut-etre quon',
  "peut-etre qu'on",
];

/** Indices de conséquence forte : ce qui se passe si ce n'est pas fait. */
export const INDICES_FORT: { motif: RegExp; indice: string }[] = [
  { motif: /\burgent(e|es|s)?\b/, indice: 'annoncé comme urgent' },
  { motif: /\bcritique\b/, indice: 'annoncé comme critique' },
  { motif: /\bbloqu(e|ant|ante|es|ants)\b/, indice: "bloque quelqu'un d'autre" },
  { motif: /\bsinon\b/, indice: 'une conséquence est énoncée (« sinon »)' },
  { motif: /\brisqu(e|es|ons)\b/, indice: 'un risque est énoncé' },
  { motif: /\bclient(e|s)?\b/, indice: 'engage un client' },
  { motif: /\b(direction|codir|comex|comite)\b/, indice: 'engage la direction' },
  { motif: /\bcontrat\b/, indice: 'porte sur un contrat' },
  { motif: /\b(juridique|legal|conformite)\b/, indice: 'enjeu juridique' },
  { motif: /\b(penalite|amende|petition)\b/, indice: 'sanction financière possible' },
  { motif: /\b(production|incident|panne)\b/, indice: 'incident de production' },
  { motif: /\b(securite|accident)\b/, indice: 'enjeu de sécurité' },
  { motif: /\b(paie|salaire|budget|facture|devis)\b/, indice: 'enjeu financier' },
  { motif: /\b(deadline|echeance legale|delai legal)\b/, indice: 'délai contraint' },
  { motif: /\bimportant(e|es|s)?\b/, indice: 'annoncé comme important' },
];

/** Indices de conséquence faible : rien ne casse si ce n'est pas fait. */
export const INDICES_FAIBLE: { motif: RegExp; indice: string }[] = [
  { motif: /\bquand j'?aurai le temps\b/, indice: 'sans contrainte de temps annoncée' },
  { motif: /\bsi j'?ai le temps\b/, indice: 'sans contrainte de temps annoncée' },
  { motif: /\bpas urgent\b/, indice: 'annoncé comme non urgent' },
  { motif: /\ba l'?occasion\b/, indice: "à faire à l'occasion" },
  { motif: /\beventuellement\b/, indice: 'énoncé comme optionnel' },
  { motif: /\bsi possible\b/, indice: 'énoncé comme optionnel' },
  { motif: /\btranquillement\b/, indice: 'sans contrainte de temps annoncée' },
  { motif: /\bun jour\b/, indice: 'sans horizon' },
];

export const INDICES_PERSONNEL = [
  'maison',
  'famille',
  'enfant',
  'enfants',
  'medecin',
  'dentiste',
  'vacances',
  'perso',
  'ecole',
  'courses',
  'anniversaire',
  'voiture',
  'garage',
  'banque',
  'impots',
  'week-end',
];

export const INDICES_PROFESSIONNEL = [
  'reunion',
  'client',
  'budget',
  'equipe',
  'comite',
  'projet',
  'bureau',
  'contrat',
  'devis',
  'facture',
  'recrutement',
  'codir',
  'comex',
  'presentation',
  'atelier',
  'sprint',
  'roadmap',
];

/**
 * Mots qui portent une majuscule sans être un prénom (début de phrase, sigles usuels).
 * Sert à éviter de prendre « Demain » pour quelqu'un.
 */
export const NON_PRENOMS = new Set([
  'demain',
  'lundi',
  'mardi',
  'mercredi',
  'jeudi',
  'vendredi',
  'samedi',
  'dimanche',
  'janvier',
  'fevrier',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'aout',
  'septembre',
  'octobre',
  'novembre',
  'decembre',
  'la',
  'le',
  'les',
  'ce',
  'cette',
  'mon',
  'ma',
  'mes',
  'notre',
  'nos',
  'un',
  'une',
  'des',
  'il',
  'elle',
  'on',
  'je',
  'tout',
  'tous',
  'toute',
  'toutes',
  'midi',
  'moi',
  'lui',
  'eux',
  'nous',
  'vous',
  'demander',
  'faire',
  'voir',
]);
