/**
 * L'heure dite : « à quinze heures », « demain à 9 h 30 », « dans une heure ».
 *
 * Une date seule ne dit pas quand prévenir. L'heure se lit ici, à part de la date
 * (`dates.ts`), parce qu'elle dépend du moment où l'on a parlé.
 */

import { normaliser } from './dates.ts';

export interface Moment {
  /** Jour local, `AAAA-MM-JJ`. */
  date: string;
  /** Heure locale, `HH:MM`. */
  heure: string;
}

const UNITES = 'zero une deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept dix-huit dix-neuf vingt vingt-et-une vingt-deux vingt-trois'.split(' ');
const DIZAINES: Record<string, number> = { cinq: 5, dix: 10, quinze: 15, vingt: 20, 'vingt-cinq': 25, trente: 30, quarante: 40, 'quarante-cinq': 45, cinquante: 50 };
const EN_LETTRES = [...UNITES, 'un'].sort((a, b) => b.length - a.length).join('|').replace(/-/g, '[- ]');
const MINUTES = Object.keys(DIZAINES).sort((a, b) => b.length - a.length).join('|').replace(/-/g, '[- ]');

const HEURE = new RegExp(
  `(?:(?<!y )\\b(?:a|vers|avant|des|jusqu'a)|\\b(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain)(?: matin| soir| apres[- ]midi)?,?)\\s+(\\d{1,2}|${EN_LETTRES})\\s*(?:heures?|h|:)(?![a-z])` +
    `(?:\\s*(\\d{2})\\b|\\s+(et demie?|et quart|moins le quart|${MINUTES})\\b)?` +
    `(?:\\s+(du matin|de l'apres[- ]midi|du soir))?`,
);
const DANS = new RegExp(`\\bdans\\s+(\\d{1,3}|${EN_LETTRES}|${MINUTES})\\s+(minutes?|heures?)\\b(\\s+et demie?)?`);

function nombre(mot: string): number {
  if (/^\d+$/.test(mot)) return Number(mot);
  const cle = mot.replace(/ /g, '-');
  if (cle === 'un') return 1;
  const rang = UNITES.indexOf(cle);
  return rang >= 0 ? rang : (DIZAINES[cle] ?? NaN);
}

const deux = (n: number) => String(n).padStart(2, '0');

/** Le jour et l'heure locaux d'un instant. */
export function momentDe(instant: Date): Moment {
  return {
    date: `${instant.getFullYear()}-${deux(instant.getMonth() + 1)}-${deux(instant.getDate())}`,
    heure: `${deux(instant.getHours())}:${deux(instant.getMinutes())}`,
  };
}

/**
 * Le moment dit dans un passage, ou `null`.
 *
 * @param date l'échéance déjà lue dans le passage, s'il y en a une
 * @param dit le moment où l'on a parlé : « dans une heure » part de là
 */
export function repererMoment(passage: string, date: string | null, dit: Date): Moment | null {
  const t = normaliser(passage).replace(/[’]/g, "'");

  const dans = DANS.exec(t);
  if (dans) {
    const n = nombre(dans[1]) * (dans[2].startsWith('heure') ? 60 : 1) + (dans[3] ? 30 : 0);
    if (n > 0) return momentDe(new Date(dit.getTime() + n * 60_000));
  }

  let heure: string | null = null;
  const trouve = HEURE.exec(t);
  if (trouve) {
    let h = nombre(trouve[1]);
    let m = trouve[2] ? Number(trouve[2]) : 0;
    if (trouve[3]) {
      if (trouve[3].startsWith('et demi')) m = 30;
      else if (trouve[3] === 'et quart') m = 15;
      else if (trouve[3] === 'moins le quart') { h -= 1; m = 45; }
      else m = nombre(trouve[3]);
    }
    // « À trois heures » d'une journée ordinaire : quinze heures, sauf s'il est dit « du matin ».
    const matin = trouve[4] === 'du matin';
    if (h < 12 && !matin && (trouve[4] !== undefined || h < 7)) h += 12;
    if (h >= 0 && h < 24 && m < 60) heure = `${deux(h)}:${deux(m)}`;
  } else if (/\b(?:a|vers|avant) midi\b/.test(t)) heure = '12:00';
  else if (/\b(?:ce|demain) soir\b/.test(t)) heure = '18:00';
  else if (/\b(?:cet|demain) apres[- ]midi\b/.test(t)) heure = '14:00';

  if (heure === null) return null;
  if (date !== null) return { date, heure };
  // Une heure sans jour : la prochaine fois qu'il est cette heure-là.
  const maintenant = momentDe(dit);
  if (heure > maintenant.heure) return { date: maintenant.date, heure };
  return { date: momentDe(new Date(dit.getFullYear(), dit.getMonth(), dit.getDate() + 1)).date, heure };
}
