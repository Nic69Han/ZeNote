# Proposal

## Why

ZeNote est fait pour être dicté, et la dictée est le chemin qui marche le moins bien. Mesuré le 24 décembre 2026 sur le site en ligne, avec huit notes de manager (13 choses à faire ou à savoir, 7 personnes) :

| | Tapées | Dictées |
|---|---|---|
| Éléments | 13 | 8 |
| Personnes reconnues | 4 | 0 |

Une réunion de 20 répliques devient **un seul** élément de 167 mots. Le moteur vocal rend des mots en minuscules, sans ponctuation ; l'analyse découpe sur la ponctuation et cherche les personnes par leur majuscule. Les tests ne l'ont pas vu : sur plus de 230 constats bout en bout, une seule phrase était dictée, sans prénom et avec une seule chose à faire.

## What Changes

- **Phrases retrouvées** : une dictée est découpée là où une pause de la voix coïncide avec le début d'une nouvelle proposition.
- **Prénoms reconnus** à l'écoute, sans majuscule, avec une réserve pour ceux qui sont aussi des mots courants.
- **Formes entendues** : « rappelez », « signé », « ne pas oublié » valent l'infinitif dicté ; « Paul dois me… » reste une attente.
- **Personnes en complément direct** (« rappeler Sophie ») ; un lieu (« chantier de Bron ») n'est plus pris pour quelqu'un.
- **Dates en toutes lettres** : « le douze janvier ».
- **Réunions** : une réunion enregistrée ne remonte en Revue que ce qui engage ; le reste se retrouve par la recherche.
- **Longs enregistrements** : transcription reprise là où elle s'était arrêtée, écran gardé allumé pendant une réunion.
- **Un essai réellement dicté** (`tests/dictee.mjs`), exécuté par l'intégration continue, avec des seuils chiffrés.

- **Moteur vocal remplacé** : essayé avec une vraie voix, « dire à Souma que demain elle doit monter des meubles » n'était pas compris du tout. Kroko (sherpa-onnx) remplace Vosk.
- **Micro vérifié avant chaque enregistrement** : un flux coupé par un appel ou le verrouillage enregistrait du silence.

Hors périmètre : séparer les voix d'une réunion, ré-analyser les notes déjà dictées.

## Capabilities

### New Capabilities
- `dictee` : ce qu'une note dictée doit devenir pour être aussi utile qu'une note tapée.

### Modified Capabilities
Aucune dans `openspec/specs/` ; `transcription`, `extraction` et `reunions` vivent encore dans `zenote-core`.

## Impact

`app/src/audio/` (`parole.ts` et `prenoms.ts` nouveaux, `transcripteurLocal.ts`, `reunion.ts`), `app/src/analyse/`, `app/src/services/pipeline.ts` et `lexique.ts`, `app/src/stockage/depot.ts` (champs optionnels), tests et `ci.yml`. Ni le cœur Kotlin, ni la version de la base ne changent.
