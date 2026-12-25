/**
 * Récupère le modèle de la relecture précise, à la construction.
 *
 * Canary 180M Flash (NVIDIA, CC BY 4.0), converti par k2-fsa. 207 Mo : trop pour le dépôt,
 * qui refuse les fichiers de plus de 100 Mo. Il est donc pris une fois ici, contrôlé par son
 * empreinte, découpé, puis servi par le même site que l'application : l'appareil ne
 * contacte jamais le site d'où il vient.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const SOURCE = 'https://huggingface.co/csukuangfj/sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8/resolve/main/';
const CIBLE = new URL('../public/modeles/precis-v1/', import.meta.url);
const PART = 40_000_000;
const FICHIERS = [
  ['encoder.int8.onnx', '7a75b4e2a5857a6dcc0819503bbe3fad66943db4a3ccf21d3f27c633667d303f'],
  ['decoder.int8.onnx', 'e41a2ab9c0c2fe81a1e8ade5a45fb02a74bc4db7d1f91b89a54a25e2cf79cba2'],
  ['tokens.txt', '2dae6fc7815f9640645e0c765522b278ee0cef49b482d91f6913e334628d3e77'],
];

async function prendre(nom, empreinte) {
  for (let essai = 1; ; essai += 1) {
    try {
      // `ZENOTE_MODELE_PRECIS` : un dossier local, pour construire sans réseau.
      const local = process.env.ZENOTE_MODELE_PRECIS;
      let octets;
      if (local) octets = await readFile(`${local}/${nom}`);
      else {
        const reponse = await fetch(SOURCE + nom);
        if (!reponse.ok) throw new Error(`statut ${reponse.status}`);
        octets = Buffer.from(await reponse.arrayBuffer());
      }
      if (createHash('sha256').update(octets).digest('hex') !== empreinte) throw new Error('empreinte inattendue');
      return octets;
    } catch (erreur) {
      if (essai === 4) throw new Error(`Modèle précis : ${nom} n'a pas pu être récupéré (${erreur.message}).`);
      await new Promise((r) => setTimeout(r, essai * 3000));
    }
  }
}

if (existsSync(new URL('liste.json', CIBLE))) {
  console.log('Modèle précis : déjà là.');
} else {
  await rm(CIBLE, { recursive: true, force: true });
  await mkdir(CIBLE, { recursive: true });
  const liste = [];
  for (const [nom, empreinte] of FICHIERS) {
    const octets = await prendre(nom, empreinte);
    const parts = [];
    for (let debut = 0; debut < octets.length; debut += PART) {
      const part = `${nom}.${parts.length}.part`;
      await writeFile(new URL(part, CIBLE), octets.subarray(debut, debut + PART));
      parts.push(part);
    }
    liste.push({ nom, octets: octets.length, parts });
  }
  // En dernier : sa présence dit que tout le reste est complet.
  await writeFile(new URL('liste.json', CIBLE), JSON.stringify(liste));
  console.log('Modèle précis : récupéré et vérifié.');
}
