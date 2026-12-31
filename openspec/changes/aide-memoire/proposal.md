# Proposal

## Why

L'utilisateur est débordé et mal organisé : il lui faut une aide-mémoire, et ZeNote lui demandait d'être organisé. Une note dictée n'arrivait dans « Maintenant » qu'après être passée par la Revue, avec une question de plus sur le moment. Oublier la Revue, c'était tout perdre. L'application fermée ne prévenait de rien. L'écran de dictée montrait quatre boutons secondaires et l'en-tête cinq ; il fallait tenir le bouton pendant toute la phrase. Et sur de vraies voix, au calme, un mot sur dix était encore faux.

## What Changes

- **Tri automatique** : une note claire se range seule, le dit, et s'annule d'un geste. Seul ce qui est douteux pose une question, en disant pourquoi.
- **Rappels application fermée**, discrets : le serveur ne garde qu'une adresse de notification et des heures ; la notification ne dit rien de la note.
- **L'heure dite** est comprise : « demain à quinze heures », « dans une heure ».
- **« Demain » compte depuis le jour où on l'a dit**, et non depuis celui de l'analyse (correction).
- **Écrans allégés** : un appui pour dicter, un appui pour terminer ; deux choix sous le micro ; un menu ; « Dicter », « À faire », « À vérifier » ; tout ce qui est en cours visible d'un geste.
- **Seconde écoute** par un modèle plus précis, sur l'appareil, pour les notes de moins de deux minutes.
- **Prénoms de l'entourage** saisis une fois, écrits justes ensuite.

Hors périmètre : lire les contacts du téléphone, séparer les voix, dire le contenu d'un rappel dans la notification.

## Capabilities

### New Capabilities
- `tri-automatique` : ce qui se range sans demander, et ce qui reste une question.
- `rappels-fermes` : prévenir application fermée sans rien révéler.
- `relecture-precise` : la seconde écoute et les prénoms connus.
- `geste-de-capture` : dicter en un geste, voir ce qui a été compris.

### Modified Capabilities
- `provenance` : la mention « déduit » reste pour les lecteurs d'écran, et se voit au contour plutôt qu'au mot répété.

## Impact

`app/src/services/` (`tri.ts`, `rappelsPlanifies.ts`, `cloche.ts`, `prenoms.ts`, `pipeline.ts`), `app/src/audio/` (`fusion.ts`, `relecturePrecise.ts`), `app/src/analyse/heures.ts`, écrans, `netlify/functions/rappels*`. Champs facultatifs dans la base, sans changement de version. La construction télécharge un modèle de 207 Mo. Pas de nouvelle dépendance.
