/**
 * Le chemin d'une capture : écriture d'abord, analyse ensuite.
 *
 * L'analyse n'est jamais sur le chemin critique de la capture (`design.md` — décision 1) :
 * elle est rejouée en arrière-plan, et son échec ne coûte rien à l'utilisateur, la
 * capture restant lisible et réanalysable.
 */

import { repererMoment } from '../analyse/heures.ts';
import type { MotEntendu } from '../audio/parole.ts';
import { relecturePrete, relire } from '../audio/relecturePrecise.ts';
import { prenomsDe } from './prenoms.ts';
import { aSuivre, rangerCapture } from './tri.ts';
import { ancrer, candidats, identifiant } from '../analyse/index.ts';
import { analyserADistance, reecrire, type IssueAnalyseDistante } from '../analyse/distante.ts';
import { peutTransmettre } from '../analyse/transmission.ts';
import { compteConnecte, marquerDeconnecte } from '../compte/compte.ts';
import { mettreEnForme } from '../audio/parole.ts';
import { lireEvenements } from '../stockage/agenda.ts';
import { transcrireAudio, type OptionsTranscription, type Transcription } from '../audio/transcripteurLocal.ts';
import { assurerCoffreCharge } from '../securite/coffre.ts';
import { consommerRattachement, rattacherDOffice } from '../agenda/rattachement.ts';
import type {
  AgendaDeCapture,
  Capture,
  CaptureAEcrire,
  ElementStocke,
  EtatTranscription,
  SourceCapture,
} from '../stockage/depot.ts';
import { enregistrementEnCours } from '../audio/enregistreur.ts';
import {
  assemblerEnregistrement,
  capturesAAnalyser,
  capturesATranscrire,
  elementsDeCapture,
  enregistrementsInacheves,
  enregistrerCapture,
  lireCapture,
  lireLexique,
  lireReglages,
  listerCaptures,
  majCapture,
  remplacerElements,
  supprimerMorceaux,
  type Correction,
} from '../stockage/depot.ts';

/** Date du jour au format ISO `AAAA-MM-JJ`, en heure locale. */
export function aujourdhui(maintenant: Date = new Date()): string {
  const decale = new Date(maintenant.getTime() - maintenant.getTimezoneOffset() * 60_000);
  return decale.toISOString().slice(0, 10);
}

/**
 * Date et heure locales, `AAAA-MM-JJTHH:MM`.
 *
 * Les rappels raisonnent sur l'heure vécue — « ce soir » veut dire dix-huit heures
 * chez soi, pas en temps universel. Le cœur ne connaît aucun fuseau : c'est ici que
 * l'heure du porteur est établie, une fois.
 */
export function maintenantLocal(instant: Date = new Date()): string {
  const decale = new Date(instant.getTime() - instant.getTimezoneOffset() * 60_000);
  return decale.toISOString().slice(0, 16);
}

export interface NouvelleCapture {
  texte: string;
  source: SourceCapture;
  etatTranscription: EtatTranscription;
  audio?: Blob | null;
  dureeMs?: number | null;
  incomplete?: boolean;
  /** Vrai pour l'enregistrement d'une réunion ou un compte rendu importé. */
  reunion?: boolean;
  /**
   * Vrai pour une note de reprise (« Je m'arrête là »). La capture porte alors son
   * marquage, et l'analyse n'en tirera aucun élément — spec `reprise`.
   */
  reprise?: boolean;
  /**
   * La réunion à laquelle rattacher la capture. Absent : un rattachement préparé par
   * Maintenant s'il y en a un, sinon d'office selon l'agenda. `null` : aucun.
   */
  agenda?: AgendaDeCapture | null;
}

/**
 * Écrit une capture et ne rend la main qu'une fois l'écriture durable confirmée.
 *
 * Aucun champ n'est demandé : ni titre, ni dossier, ni date, ni priorité.
 */
export async function capturer(entree: NouvelleCapture): Promise<Capture> {
  const capture: CaptureAEcrire = {
    id: identifiant('cap'),
    creeLe: new Date().toISOString(),
    source: entree.source,
    texte: entree.texte.trim(),
    etatTranscription: entree.etatTranscription,
    dureeMs: entree.dureeMs ?? null,
    audio: entree.audio ?? null,
    incomplete: entree.incomplete ?? false,
    analysee: false,
    ...(entree.reunion ? { reunion: true } : {}),
  };
  if (entree.reprise) capture.reprise = { poseeLe: capture.creeLe, reprisLe: null };
  const preparee = entree.agenda === undefined ? consommerRattachement() : entree.agenda;
  if (preparee) capture.agenda = preparee;
  const ecrite = await enregistrerCapture(capture);
  // Le rattachement d'office attend l'écriture : la capture est déjà confirmée quand
  // on regarde l'agenda (change `agenda-local`, décision 7). Une note de reprise n'est
  // pas une dépose : c'est un marque-page, elle ne se rattache pas d'office à une réunion.
  if (entree.agenda === undefined && !preparee && !entree.reprise) void rattacherDOffice(ecrite);
  return ecrite;
}

/** L'appel au service d'analyse distante ; remplaçable pour les tests. */
export type AnalyseDistante = (passages: string[]) => Promise<IssueAnalyseDistante>;

/**
 * Analyse une capture et remplace sa couche dérivée.
 *
 * Idempotent : rejouer l'analyse ne crée pas de doublon et ne touche ni à la source
 * ni aux décisions déjà prises par l'utilisateur.
 *
 * Chemin hybride (change `analyse-typesafe`, décision 1) : l'analyse locale produit
 * toujours l'élément entier. Si la capture peut sortir — compte connecté, réglage
 * allumé, capture et sphère permises —, le service distant rejuge le
 * type et la sphère de chaque passage — et rien d'autre — **avant** l'ancrage. Sur
 * toute autre issue qu'un succès, le résultat est celui de l'analyse locale seule.
 */
export async function analyserCapture(
  capture: Capture,
  // « Demain » se compte depuis le jour où on l'a dit, pas depuis celui de l'analyse : une
  // note du soir transcrite le lendemain se décalait d'un jour.
  jour = aujourdhui(new Date(capture.creeLe)),
  distant: AnalyseDistante = analyserADistance,
  connecte: () => boolean = compteConnecte,
): Promise<number> {
  // Spec `reprise` — « Poser une note de reprise ». Un marque-page n'est pas une liste
  // de tâches : le doubler en Revue ferait lire deux fois la même chose. Elle sort de
  // la file, analysée, sans élément et sans rien envoyer à l'analyse distante.
  if (capture.reprise) {
    await majCapture(capture.id, { analysee: true });
    return 0;
  }

  let proposes = candidats(capture.texte, capture.id, jour, capture.dureeMs, capture.reperes);
  // Spec `dictee` — « Réunion exploitable ». Une heure d'échanges est surtout faite de
  // propos sans suite : seul ce qui engage est à trancher, le reste se recherche.
  if (capture.reunion && capture.source === 'VOCALE') {
    proposes = proposes.filter((e) => e.type !== 'INFORMATION');
  }
  let repliAnalyse: boolean | undefined;

  if (proposes.length > 0 && peutTransmettre(capture, await lireReglages(), connecte()).transmettre) {
    // Le passage exact de la source, pas le texte présenté : c'est lui que l'ancrage
    // vérifie, et rien d'autre de la capture ne part.
    const issue = await distant(proposes.map((e) => capture.texte.slice(e.debutCar, e.finCar)));
    proposes = reecrire(proposes, issue);
    repliAnalyse = issue.issue !== 'OK';
    // Le serveur ne reconnaît plus la session : l'appareil se montre déconnecté.
    if (issue.issue === 'COMPTE_REQUIS') await marquerDeconnecte();
  }

  // L'heure dite, ou le « dans une heure » qui dépend du moment où l'on a parlé.
  const moments = new Map<string, string>();
  const dit = new Date(capture.creeLe);
  proposes = proposes.map((e) => {
    const passage = capture.texte.slice(e.debutCar, e.finCar);
    const moment = aSuivre(e.type) || e.echeance ? repererMoment(passage, e.echeance ?? null, dit) : null;
    if (!moment) return e;
    moments.set(e.id, moment.heure);
    return e.echeance === moment.date
      ? e
      : { ...e, echeance: moment.date, echeanceConfiance: 0.8, echeanceIndice: `vers ${moment.heure}`, horizon: null };
  });

  const ancrage = ancrer(capture.texte, proposes, capture.passagesIncertains ?? []);
  const elements: ElementStocke[] = ancrage.elements.map((e) =>
    moments.has(e.id) ? { ...e, heure: moments.get(e.id) } : e,
  );
  await remplacerElements(capture.id, elements);
  await rangerCapture(capture.id);
  await majCapture(capture.id, { analysee: true, repliAnalyse });
  return elements.length;
}

/**
 * Récupère ce qu'un arrêt brutal a laissé en chemin.
 *
 * Des morceaux d'enregistrement qui traînent au démarrage ne peuvent venir que d'un
 * enregistrement que personne n'a arrêté : onglet fermé en parlant, batterie à plat,
 * système qui a repris la mémoire. La portion enregistrée existe — elle a été écrite
 * seconde par seconde — et devient une capture comme les autres, à ceci près qu'elle
 * est marquée **incomplète** : on ne sait pas ce qui a été dit après.
 *
 * L'enregistrement en cours, s'il y en a un, est laissé tranquille : ses morceaux ne
 * sont pas des restes, ils sont en train d'être écrits.
 *
 * @returns le nombre de captures récupérées.
 */
export async function recupererEnregistrements(): Promise<number> {
  const actif = enregistrementEnCours();
  let recuperees = 0;

  for (const id of await enregistrementsInacheves()) {
    if (id === actif) continue;
    try {
      const assemble = await assemblerEnregistrement(id);
      if (!assemble) continue;
      await capturer({
        texte: '',
        source: 'VOCALE',
        etatTranscription: 'ABSENTE',
        audio: assemble.audio,
        dureeMs: assemble.dureeMs,
        incomplete: true,
        // Récupérée au démarrage, longtemps après : l'heure de l'écriture ne dit rien
        // de la réunion pendant laquelle on parlait.
        agenda: null,
      });
      await supprimerMorceaux(id);
      recuperees += 1;
    } catch {
      // Coffre fermé, morceau illisible : on laisse les morceaux en place plutôt
      // que de les perdre. Le prochain démarrage réessaiera.
    }
  }
  return recuperees;
}

/** Le moteur de transcription, tel que la file l'appelle. Remplaçable dans les tests. */
export type Transcrire = (
  audio: Blob,
  surPartiel?: (texte: string) => void,
  lexique?: Correction[],
  options?: OptionsTranscription,
) => Promise<Transcription>;

/** Au-delà, une transcription garde son avancement : la refaire entière coûterait trop. */
const LONGUE_TRANSCRIPTION_MS = 5 * 60_000;

/** Départs sans progrès après lesquels on cesse de recommencer. */
const DEPARTS_SANS_PROGRES = 3;

/**
 * Transcrit une capture vocale à partir de son audio, et l'écrit.
 *
 * Trois issues, et chacune laisse une trace juste :
 *  - du texte : la capture passe à `OK` et rejoint la file d'analyse ;
 *  - rien de reconnu : `ECHEC`, l'essai est compté, la Revue la présentera à
 *    reprendre — avec l'audio ;
 *  - le moteur n'a pas pu tourner (modèle injoignable, mémoire) : rien n'est compté,
 *    la file réessaiera à la prochaine occasion. Un audio indéchiffrable, lui, est
 *    compté comme un échec : le réessayer ne changerait rien.
 *
 * @returns `true` si du texte a été obtenu.
 */
export async function transcrireCapture(
  capture: Capture,
  transcrire: Transcrire = transcrireAudio,
): Promise<boolean> {
  if (!capture.audio) return false;

  // Un long enregistrement peut dépasser ce que l'appareil supporte, et fermer l'onglet
  // avec lui. Compté avant de partir : après, il n'y aurait plus personne pour compter.
  const longue = (capture.dureeMs ?? 0) >= LONGUE_TRANSCRIPTION_MS;
  const acquis = capture.transcriptionEnCours;
  if (longue) {
    const departs = (acquis?.departs ?? 0) + 1;
    if (departs > DEPARTS_SANS_PROGRES) {
      await majCapture(capture.id, {
        // Ce qui a déjà été entendu n'est pas jeté : la Revue propose de le compléter.
        texte: acquis ? mettreEnForme(acquis.mots).texte : '',
        etatTranscription: 'ECHEC',
        essaisTranscription: (capture.essaisTranscription ?? 0) + 1,
        transcriptionEnCours: undefined,
      });
      return false;
    }
    await majCapture(capture.id, {
      transcriptionEnCours: { jusquaS: acquis?.jusquaS ?? 0, mots: acquis?.mots ?? [], departs },
    });
  }

  let rendu: Transcription;
  try {
    rendu = await transcrire(capture.audio, undefined, undefined, longue ? {
      reprise: acquis,
      surAvancement: (avancement) =>
        majCapture(capture.id, { transcriptionEnCours: { ...avancement, departs: 0 } }),
    } : {});
  } catch (erreur) {
    const nom = erreur instanceof Error ? erreur.name : '';
    // `MoteurIndisponible` : ce navigateur ne peut pas, et ne pourra pas demain.
    // `EncodingError` : cet audio-là est indéchiffrable, le réessayer ne changerait
    // rien. Tout le reste est passager, et la file reviendra.
    if (nom === 'MoteurIndisponible' || nom === 'EncodingError') {
      await majCapture(capture.id, {
        etatTranscription: nom === 'MoteurIndisponible' ? 'INDISPONIBLE' : 'ECHEC',
        essaisTranscription: (capture.essaisTranscription ?? 0) + 1,
      });
    }
    return false;
  }

  await majCapture(capture.id, {
    texte: rendu.texte,
    etatTranscription: rendu.texte ? 'OK' : 'ECHEC',
    essaisTranscription: (capture.essaisTranscription ?? 0) + 1,
    passagesIncertains: rendu.passagesIncertains,
    reperes: rendu.reperes,
    // Une réunion est trop longue pour la relecture ; une note courte la mérite.
    ...(relisible(capture) && rendu.texte && rendu.mots ? { motsARelire: rendu.mots } : {}),
    ...(longue ? { transcriptionEnCours: undefined } : {}),
  });
  return rendu.texte !== '';
}

/** Durée au-delà de laquelle une note n'est pas relue : le téléphone y passerait trop de temps. */
const RELECTURE_MAX_MS = 120_000;

function relisible(capture: Capture): boolean {
  return !capture.reunion && !capture.reprise && (capture.dureeMs ?? 0) <= RELECTURE_MAX_MS;
}

/** Le second moteur, tel que la file l'appelle. Remplaçable dans les tests. */
export interface Relecture {
  prete: () => Promise<boolean>;
  relire: (audio: Blob, mots: MotEntendu[]) => Promise<MotEntendu[]>;
}

let relectureEnCours: Promise<number> | null = null;

/**
 * Relit les notes récentes avec le modèle précis, et refait l'analyse de celles qui changent.
 *
 * Rien n'est touché dès qu'une personne est intervenue — texte corrigé, élément décidé ou
 * fait : une seconde écoute ne reprend pas la main sur quelqu'un.
 *
 * @returns le nombre de notes dont le texte a changé.
 */
export function relireNotes(moteur: Relecture = { prete: relecturePrete, relire }): Promise<number> {
  relectureEnCours ??= (async () => {
    let changees = 0;
    try {
      if ((await assurerCoffreCharge()) === 'VERROUILLE') return 0;
      const enAttente = (await listerCaptures()).filter((c) => c.motsARelire);
      if (enAttente.length === 0 || !(await lireReglages()).relecturePrecise || !(await moteur.prete())) return 0;
      const lexique = await lireLexique();
      const noms = [...(await nomsDeLAgenda()), ...prenomsDe(lexique)];
      for (const { id } of enAttente) {
        const capture = await lireCapture(id);
        if (!capture?.motsARelire) continue;
        if (!capture.audio) {
          await majCapture(id, { motsARelire: undefined });
          continue;
        }
        const mots = await moteur.relire(capture.audio, capture.motsARelire);
        const actuelle = await lireCapture(id);
        // Corrigée, effacée ou décidée pendant la relecture : ce qu'une personne a fait reste.
        if (!actuelle?.motsARelire) continue;
        const decidee = (await elementsDeCapture(id)).some(
          (e) => e.corrigeParHumain || e.faitLe || e.triRefuse || (e.verdict !== 'EN_ATTENTE' && !e.rangeLe),
        );
        const relu = mettreEnForme(mots, lexique, noms);
        if (decidee || relu.texte === '') {
          await majCapture(id, { motsARelire: undefined });
          continue;
        }
        const change = relu.texte !== actuelle.texte;
        await majCapture(id, { ...relu, motsARelire: undefined, analysee: false });
        if (change) changees += 1;
        await traiterFileAnalyse();
      }
    } catch {
      // Modèle injoignable, mémoire refusée : la première écoute reste, et l'on réessaiera
      // à la prochaine ouverture.
    } finally {
      relectureEnCours = null;
    }
    return changees;
  })();
  return relectureEnCours;
}

/** Les prénoms des participants de l'agenda importé : ceux que l'on cite le plus. */
async function nomsDeLAgenda(): Promise<string[]> {
  try {
    const evenements = await lireEvenements();
    const prenoms = evenements.flatMap((e) => e.participants ?? []).map((p) => p.trim().split(/\s+/)[0]);
    return [...new Set(prenoms)].filter((p) => /^\p{Lu}\p{Ll}[\p{L}-]*$/u.test(p));
  } catch {
    // L'agenda est un confort : son absence ne retient aucune transcription.
    return [];
  }
}

/** Une seule file à la fois : deux passages simultanés transcriraient le même audio deux fois. */
let fileEnCours: Promise<number> | null = null;

/**
 * Transcrit ce qui attend, plus ancien d'abord, puis analyse ce qui a du texte.
 *
 * C'est le chemin normal d'une capture vocale depuis que la transcription se fait
 * sur l'appareil : l'appui écrit l'audio, cette file fait le reste. Sûr à rappeler
 * à tout moment — à l'ouverture, après chaque capture, quand le réseau revient.
 *
 * @param surAvancement appelé avec l'identifiant de la capture en cours et le texte
 *   reconnu jusque-là, pour que l'écran montre le travail sans l'attendre.
 * @returns le nombre de captures qui ont obtenu du texte.
 */
export function traiterFileTranscription(
  transcrire: Transcrire = transcrireAudio,
  surAvancement?: (captureId: string, partiel: string) => void,
): Promise<number> {
  if (fileEnCours) return fileEnCours;
  fileEnCours = (async () => {
    let transcrites = 0;
    try {
      // Coffre fermé : l'audio déposé est illisible, y compris par nous. On ne
      // touche à rien — surtout pas au compteur d'essais, qui ferait passer ces
      // captures pour des échecs de reconnaissance et les enverrait à réécrire.
      if ((await assurerCoffreCharge()) === 'VERROUILLE') return 0;
      // Lu une fois pour toute la file : il ne change pas pendant qu'elle tourne, et
      // le relire par capture ferait un aller-retour chiffré par enregistrement.
      const lexique = await lireLexique();
      const noms = [...(await nomsDeLAgenda()), ...prenomsDe(lexique)];
      // Relue après chaque passage : une note dictée pendant que la précédente se
      // transcrit attendait sinon la prochaine ouverture.
      const vues = new Set<string>();
      const suivante = async () => (await capturesATranscrire()).find((c) => !vues.has(c.id));
      for (let capture = await suivante(); capture; capture = await suivante()) {
        const { id } = capture;
        vues.add(id);
        const reussi = await transcrireCapture(capture, (audio, _partiel, _lexique, options) =>
          transcrire(audio, (partiel) => surAvancement?.(id, partiel), lexique, { ...options, noms }),
        );
        if (reussi) transcrites += 1;
      }
      if (transcrites > 0) await traiterFileAnalyse();
    } finally {
      fileEnCours = null;
    }
    return transcrites;
  })();
  return fileEnCours;
}

/** Vide la file d'analyse, dans l'ordre de capture. Sûr à rappeler à tout moment. */
export async function traiterFileAnalyse(jour?: string): Promise<number> {
  if ((await assurerCoffreCharge()) === 'VERROUILLE') return 0;
  const enAttente = await capturesAAnalyser();
  let produits = 0;
  for (const capture of enAttente) {
    try {
      produits += await analyserCapture(capture, jour);
    } catch {
      // Un échec d'analyse ne perd rien : la capture reste lisible et réanalysable.
    }
  }
  return produits;
}
