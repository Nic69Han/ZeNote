# Spec Delta

## Purpose

Qu'une note dictée soit aussi utile qu'une note tapée : une chose dite donne un élément, une personne nommée est reconnue, et un long enregistrement aboutit.

## ADDED Requirements

### Requirement: Vraies voix comprises

La transcription embarquée SHALL rester sous 15 % de mots faux sur des phrases dites par de vraies personnes au calme, et sous 25 % dans un bruit à 10 dB. Un mot dont le moteur doute SHALL être signalé.

#### Scenario: Note dictée par une vraie personne
- **WHEN** l'utilisateur dicte « dire à Souma que demain elle doit monter des meubles »
- **THEN** l'élément est une tâche datée du lendemain, rattachée à la personne

#### Scenario: Micro coupé entre deux notes
- **WHEN** un appel ou le verrouillage a coupé le micro depuis la dernière note
- **THEN** le micro est rouvert avant d'enregistrer

### Requirement: Phrases retrouvées dans la parole

Le système SHALL séparer deux propositions dictées à la suite quand une pause de la voix coïncide avec le début d'une nouvelle proposition. Il NE DOIT PAS couper une phrase sur une simple hésitation, ni ajouter, retirer ou remplacer un mot rendu par le moteur.

#### Scenario: Plusieurs choses dans une dictée
- **WHEN** l'utilisateur dicte « appeler le notaire », marque une pause, puis « réserver la salle »
- **THEN** la Revue présente deux éléments

#### Scenario: Hésitation au milieu d'une phrase
- **WHEN** l'utilisateur marque une pause entre « il faut que je rappelle » et le nom de la personne
- **THEN** la phrase reste entière

### Requirement: Personnes reconnues à l'écoute

Le système SHALL reconnaître un prénom courant dicté, y compris en complément direct d'un verbe. Un prénom qui est aussi un mot courant NE DOIT être tenu pour une personne que là où une personne est attendue.

#### Scenario: Prénom en complément direct
- **WHEN** l'utilisateur dicte « rappeler Sophie demain »
- **THEN** l'élément est une tâche rattachée à Sophie, et sa fiche existe dans « Les gens » une fois l'élément accepté

#### Scenario: Prénom qui est aussi un mot
- **WHEN** l'utilisateur dicte « commander la pierre du seuil »
- **THEN** aucune personne n'est rattachée à l'élément

### Requirement: Formes entendues comprises

Le système SHALL traiter comme une tâche un verbe d'action entendu à une forme homophone de l'infinitif en tête de phrase, et SHALL dater une échéance dite en toutes lettres.

#### Scenario: Infinitif entendu autrement
- **WHEN** le moteur rend « rappelez sophie demain matin »
- **THEN** l'élément est une tâche, et arrive dans Maintenant une fois accepté

#### Scenario: Date en toutes lettres
- **WHEN** l'utilisateur dicte « avant le douze janvier »
- **THEN** l'échéance est le prochain 12 janvier

### Requirement: Réunion exploitable

Une réunion enregistrée SHALL produire un élément par chose qui engage, et NE DOIT PAS remplir la Revue de propos sans suite. Le texte entier SHALL rester retrouvable par la recherche.

#### Scenario: Réunion de vingt répliques
- **WHEN** une réunion de vingt répliques est enregistrée puis transcrite
- **THEN** la Revue présente plusieurs éléments courts
- **AND** aucun n'est une simple information

### Requirement: Longue transcription menée à terme

Une transcription longue interrompue SHALL reprendre où elle s'était arrêtée. Après trois départs sans progrès, la capture SHALL être présentée à reprendre, avec son enregistrement.

#### Scenario: Application fermée pendant la transcription
- **WHEN** l'application est fermée au milieu d'une longue transcription, puis rouverte
- **THEN** la transcription reprend après la dernière position écrite, et rien n'est perdu

#### Scenario: Échec répété
- **WHEN** la transcription est interrompue trois fois sans avancer
- **THEN** la capture apparaît en Revue parmi celles à reprendre
