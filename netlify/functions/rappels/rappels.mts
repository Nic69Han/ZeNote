/**
 * `/api/rappels/*` — les heures où sonner, application fermée. Voir `traitement.ts`.
 */

import { magasinsBlobs } from '../partage/magasin-blobs.ts';
import { controleOrigine, type SiteNetlify } from '../partage/origines.ts';
import { traiterRappels } from './traitement.ts';

export default (requete: Request, contexte?: { site?: SiteNetlify }): Promise<Response> =>
  traiterRappels(requete, {
    magasin: magasinsBlobs().rappels,
    origineAutorisee: controleOrigine(process.env, contexte?.site),
    contact: process.env.URL ?? 'https://zenote-app.netlify.app',
  });
