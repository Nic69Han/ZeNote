/**
 * La cloche : toutes les cinq minutes, sonne chez ceux dont l'heure est venue.
 *
 * L'hébergeur ne lance les fonctions planifiées que sur le site publié, jamais sur un
 * aperçu : un aperçu garde les heures et répond à l'essai, sans sonner de lui-même.
 */

import { magasinsBlobs } from '../partage/magasin-blobs.ts';
import { envoyerRappels } from '../rappels/traitement.ts';

export default async (): Promise<Response> => {
  const bilan = await envoyerRappels({
    magasin: magasinsBlobs().rappels,
    origineAutorisee: () => false,
    contact: process.env.URL ?? 'https://zenote-app.netlify.app',
  });
  console.info(JSON.stringify({ evenement: 'rappels', ...bilan }));
  return new Response(null, { status: 204 });
};

export const config = { schedule: '*/5 * * * *' };
