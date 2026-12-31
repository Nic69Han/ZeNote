/**
 * Le titre d'une chose dictée : l'action, sans la date qui la précède.
 *
 * On parle dans l'ordre où l'on pense, et la date vient souvent d'abord : « demain à quinze
 * heures appeler Souma ». Le jour et l'heure ont leur place à côté du titre ; devant, ils
 * cachent ce qu'il y a à faire. Rien n'est inventé : on retire, ou on remet un verbe connu à
 * l'infinitif. Le passage exact reste intact à côté (change `aide-memoire`).
 */

import { normaliser, repererEcheance } from './dates.ts';
import { infinitifEntendu } from './formes.ts';
import { decouper, type Passage } from './segments.ts';

const JOUR = '(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)';
const MOIS = '(?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)';
const UNITE = '(?:un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize)';
const NOMBRE = `(?:\\d{1,4}|premier|1er|(?:vingt|trente|quarante|cinquante)(?:[ -]et[ -]une?|[ -]${UNITE})?|dix[ -](?:sept|huit|neuf)|${UNITE})`;
const PARTIE = '(?:matin|midi|soir|apres[ -]midi)';
const HEURE = `${NOMBRE} ?(?:heures?|h)(?: ?(?:\\d{2}|et demie?|et quart|moins le quart|${NOMBRE}))?(?: (?:du matin|du soir|de l'apres[ -]midi))?`;
const ANNEE = `(?: (?:20\\d{2}|deux mille(?: ${NOMBRE})?))?`;

/** Une expression de temps, sur un texte normalisé. */
const MOMENT = [
  `(?:apres[ -])?demain(?: ${PARTIE})?`,
  `aujourd'?hui|ce (?:matin|soir|midi|week[ -]?end)|cet(?:te)? (?:apres[ -]midi|semaine)`,
  `(?:le )?${JOUR}(?: (?:prochain|${PARTIE}))*(?: ${NOMBRE} ${MOIS}${ANNEE})?`,
  `le ${NOMBRE} ${MOIS}${ANNEE}`,
  `dans ${NOMBRE} (?:minutes?|heures?|jours?|semaines?|mois)`,
  `(?:la )?semaine prochaine|(?:le )?mois prochain|(?:a la )?fin (?:de (?:la )?semaine|du mois)`,
  `(?:a|vers|avant|des) (?:midi|${HEURE})`,
].join('|');
/** Une heure sans « à » ne se lit qu'après un jour : « trois heures de route » est une durée. */
const TEMPS = `(?:(?:pour|avant|d'ici|des|a partir de) )?(?:${MOMENT})(?:,? (?:${MOMENT}|${HEURE}))*`;
const BRUIT = `(?:euh|heu|hum|bon|ben|bah|alors|donc|et|puis|ah|oui)`;
const EN_TETE = new RegExp(`^(?:${BRUIT}[ ,.]+)*(?:${TEMPS})(?![\\p{L}\\d'-])[ ,.;:]*(?:${BRUIT}[ ,.]+)*`, 'u');
const BRUIT_EN_TETE = /^(?:(?:euh|heu|hum|bon|ben|bah|alors|donc|ah|et|puis)[ ,.]+)+/;
const APRES_QUE = new RegExp(`^(.*?\\bqu)(?:e |')(?:${TEMPS}),? (?=(?:il|elle|on|je|tu|nous|vous|ils|elles)\\b)`, 'u');

/** Le même texte, comparable, caractère pour caractère ; `null` si les longueurs divergent. */
function comparable(texte: string): string | null {
  const t = normaliser(texte);
  return t.length === texte.length ? t : null;
}

/** Le passage sans la date qui l'ouvre, ou le passage tel quel. */
export function sansMomentEnTete(texte: string): string {
  const t = comparable(texte);
  const trouve = t && EN_TETE.exec(t);
  return trouve ? texte.slice(trouve[0].length) : texte;
}

/** Vrai si ce passage ne dit qu'un moment : « Demain matin à neuf heures. » */
export function neDitQuUnMoment(texte: string): boolean {
  const reste = sansMomentEnTete(texte);
  return reste !== texte && !/\p{L}{2}/u.test(reste);
}

/** Ce qui annonce l'action sans la dire. « Il ne faut pas » n'en est pas : il la retourne. */
const ANNONCES =
  /^(?:(?:il )?(?:faut|faudra|faudrait)(?: absolument| vraiment| aussi)? (?:que (?:je |j')|qu'on )|je (?:dois|vais)(?: absolument| aussi)? |(?:il )?(?:faut|faudra|faudrait)(?: absolument| vraiment| aussi)? (?=\p{L}+(?:er|ir|re|oir)\b)|(?:ne )?pas oublier (?:de |d')|(?:n'oublie[rz]? pas|n'oublie pas) (?:de |d')|(?:pense[rz]?|penser) a (?=\p{L}+(?:er|ir|re|oir)\b))/u;

/** Les verbes courants dont « que je… » ne rend pas l'infinitif en changeant la fin. */
const QUE_JE: Record<string, string> = {
  appelle: 'appeler', rappelle: 'rappeler', envoie: 'envoyer', renvoie: 'renvoyer', paie: 'payer', paye: 'payer',
  achete: 'acheter', amene: 'amener', aille: 'aller', fasse: 'faire', prenne: 'prendre', voie: 'voir', dise: 'dire',
  mette: 'mettre', finisse: 'finir', reponde: 'répondre', ecrive: 'écrire', rende: 'rendre', previenne: 'prévenir',
  recupere: 'récupérer', prepare: 'préparer', regle: 'régler', verifie: 'vérifier', depose: 'déposer', pense: 'penser',
};

function infinitifDe(mot: string): string | null {
  const m = normaliser(mot);
  if (/(?:er|ir|re|oir)$/.test(m)) return mot;
  if (QUE_JE[m]) return QUE_JE[m];
  return /e$/.test(m) && infinitifEntendu(`${m}r`) ? `${mot}r` : null;
}

/** Retire les annonces, tant que ce qui reste commence par un verbe qu'on sait dire. */
function sansAnnonce(texte: string): string {
  let reste = texte;
  for (let tour = 0; tour < 3; tour += 1) {
    const t = comparable(reste);
    const trouve = t && ANNONCES.exec(t);
    if (!trouve) break;
    const suite = reste.slice(trouve[0].length);
    const [verbe = ''] = /^[\p{L}-]+/u.exec(suite) ?? [];
    const infinitif = infinitifDe(verbe);
    if (!infinitif) break;
    reste = infinitif + suite.slice(verbe.length);
  }
  return reste;
}

/**
 * Le titre d'un passage.
 *
 * La date n'est retirée que si l'analyse la rend ailleurs : une date qu'elle n'a pas comprise,
 * ou qui n'est pas celle qu'elle a retenue, reste lisible dans le titre.
 */
export function titrer(passage: string, aujourdhui: string): string {
  const net = passage
    .replace(/(^|[\s,])(?:euh|heu|hum)(?=[\s,.]|$)[,.]?/giu, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  const retenue = repererEcheance(net, aujourdhui)?.date ?? null;
  const rendueAilleurs = (retire: string) => {
    const date = repererEcheance(retire, aujourdhui)?.date ?? null;
    return date === retenue || (date === null && /\b(?:heures?|h|midi|minutes?)\b/.test(normaliser(retire)));
  };

  let titre = net;
  const reste = sansMomentEnTete(net);
  if (/\p{L}{2}/u.test(reste) && rendueAilleurs(net.slice(0, net.length - reste.length))) titre = reste;

  // « Envoyer le mail. Demain matin. » : la date dite après coup, dans sa propre phrase.
  const apresCoup = /^(.*\p{L}[.!?]) (.+)$/u.exec(titre);
  if (apresCoup && neDitQuUnMoment(apresCoup[2]) && rendueAilleurs(apresCoup[2])) titre = apresCoup[1];

  const t = comparable(titre);
  const milieu = t && APRES_QUE.exec(t);
  if (milieu && rendueAilleurs(titre.slice(milieu[1].length, milieu[0].length))) {
    const suite = titre.slice(milieu[0].length);
    titre = titre.slice(0, milieu[1].length) + (/^[aeiou]/i.test(suite) ? '’' : 'e ') + suite;
  }

  const bruit = comparable(titre)?.match(BRUIT_EN_TETE);
  if (bruit && /\p{L}{2}/u.test(titre.slice(bruit[0].length))) titre = titre.slice(bruit[0].length);
  titre = sansAnnonce(titre).trim();
  if (!/\p{L}{2}/u.test(titre)) titre = net;
  return titre.charAt(0).toUpperCase() + titre.slice(1);
}

/** « … et demain amener la voiture » : une date suivie d'une action ouvre autre chose. */
function couperAvantUnMoment(p: Passage): Passage[] {
  for (const m of p.texte.matchAll(/,?\s+et\s+/giu)) {
    const suite = p.texte.slice(m.index + m[0].length);
    const action = sansMomentEnTete(suite);
    const [verbe = ''] = /^\p{L}+/u.exec(action) ?? [];
    if (action === suite || m.index === 0 || infinitifEntendu(verbe) === null) continue;
    if (neDitQuUnMoment(p.texte.slice(0, m.index))) continue;
    const coupe = p.debutCar + m.index;
    return [
      { texte: p.texte.slice(0, m.index), debutCar: p.debutCar, finCar: coupe },
      ...couperAvantUnMoment({ texte: suite, debutCar: coupe + m[0].length, finCar: p.finCar }),
    ];
  }
  return [p];
}

/**
 * Les passages d'une capture, une date dite à part rendue à son action.
 *
 * « Demain matin à neuf heures. Appeler la banque. » : la pause a fait deux phrases, et la
 * date devenait une note vide pendant que l'action perdait son jour.
 */
export function passagesDe(texte: string, aujourdhui: string): Passage[] {
  const bruts = decouper(texte).flatMap(couperAvantUnMoment);
  const date = (p: Passage) => repererEcheance(p.texte, aujourdhui);
  const joindre = (a: Passage, b: Passage): Passage => ({
    texte: texte.slice(a.debutCar, b.finCar),
    debutCar: a.debutCar,
    finCar: b.finCar,
  });

  const rendus: Passage[] = [];
  for (let i = 0; i < bruts.length; i += 1) {
    const p = bruts[i];
    if (neDitQuUnMoment(p.texte)) {
      const suivant = bruts[i + 1];
      if (suivant && !neDitQuUnMoment(suivant.texte) && !date(suivant)) {
        rendus.push(joindre(p, suivant));
        i += 1;
        continue;
      }
      const precedent = rendus[rendus.length - 1];
      if (precedent && !suivant && !date(precedent)) {
        rendus[rendus.length - 1] = joindre(precedent, p);
        continue;
      }
    }
    rendus.push(p);
  }
  return rendus;
}
