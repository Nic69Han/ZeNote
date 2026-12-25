# Spec Delta: rappels-fermes

## ADDED Requirements

### Requirement: Rien que des heures
Le serveur SHALL ne recevoir que l'adresse de notification de l'appareil et des instants, et SHALL refuser toute demande qui contient autre chose. La notification NE DOIT rien dire de la note.

#### Scenario: Demande avec du texte
- **WHEN** une demande contient un champ de plus
- **THEN** elle est refusée et rien n'est gardé

#### Scenario: Notification reçue
- **WHEN** le serveur sonne
- **THEN** l'appareil affiche « Un rappel vous attend. »
- **AND** la toucher ouvre « À faire »

### Requirement: Rappel au bon moment
Les rappels SHALL tomber la veille au soir, le matin même et trente minutes avant une heure dite, hors de la plage de silence sauf urgence ou heure dite ; ce qui n'est pas fait SHALL revenir de moins en moins souvent.

#### Scenario: Heure dite
- **WHEN** l'utilisateur dit « appeler Marc demain à quinze heures »
- **THEN** un rappel sonne demain à 14 h 30

#### Scenario: Sans date
- **WHEN** une tâche n'a pas de date
- **THEN** un rappel revient après deux jours, puis sept, puis chaque semaine

#### Scenario: Fait
- **WHEN** la tâche est faite
- **THEN** elle ne compte plus dans les rappels à la synchronisation suivante

### Requirement: Accord et arrêt
Les rappels SHALL rester éteints tant que l'utilisateur ne les a pas allumés, NE DOIVENT jamais être dits allumés si le serveur n'a rien reçu, et leur arrêt SHALL effacer l'appareil du serveur.

#### Scenario: Serveur injoignable
- **WHEN** l'utilisateur allume les rappels sans réseau
- **THEN** l'écran dit que rien n'est allumé

#### Scenario: Extinction
- **WHEN** l'utilisateur éteint les rappels
- **THEN** le serveur ne garde plus rien de l'appareil
