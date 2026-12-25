# Tasks

Une case n'est cochée que lorsqu'un test nommé la couvre et passe.

## 1. Transcription
- [x] 1.1 `audio/parole.ts` : phrases selon la décision 1 ; `parole.test.ts`
- [x] 1.2 `audio/prenoms.ts` : liste INSEE et place d'une personne ; `parole.test.ts`
- [x] 1.3 Corrections apprises compatibles avec la ponctuation posée ; `lexique.test.ts`
- [x] 1.4 Reprise d'une longue transcription, envoi mesuré au moteur ; `pipeline.test.ts`

## 2. Analyse
- [x] 2.1 Formes entendues, attentes, verbes manquants ; `dictee-analyse.test.ts`
- [x] 2.2 Personne en complément direct, lieu écarté ; `dictee-analyse.test.ts`
- [x] 2.3 Dates en toutes lettres ; `dictee-analyse.test.ts`
- [x] 2.4 Réunion : seulement ce qui engage ; `pipeline.test.ts`

## 3. Vérification dictée
- [x] 3.1 Enregistrements versionnés et `tests/dictee.mjs` : geste réel, moteur réel, seuils chiffrés
- [x] 3.2 L'essai tourne dans l'intégration continue

## 4. Vraie voix
- [x] 4.1 Moteur Kroko dans un Worker, à la place de Vosk ; `tests/dictee.mjs`, `parole.test.ts`
- [x] 4.2 Micro rouvert quand il n'entend plus ; `enregistrement.test.ts`
- [x] 4.3 Voix humaines, au calme et bruitées, avec seuil ; `tests/dictee.mjs`
