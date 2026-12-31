# Spec Delta: geste-de-capture

## ADDED Requirements

### Requirement: Un appui pour dicter
Un appui bref SHALL commencer l'enregistrement et un second le terminer ; un appui tenu SHALL se terminer au relâchement.

#### Scenario: Appui bref
- **WHEN** l'utilisateur touche « Parler » et lève le doigt
- **THEN** l'enregistrement continue jusqu'à l'appui sur « Terminer »

#### Scenario: Écran du téléphone
- **WHEN** l'enregistrement dure sans qu'un doigt touche l'écran
- **THEN** l'écran reste allumé jusqu'à « Terminer »

#### Scenario: Raccourci
- **WHEN** l'utilisateur touche le raccourci « Dicter » de l'écran d'accueil
- **THEN** l'enregistrement commence
- **AND** recharger la page ne le relance pas

### Requirement: Peu de choix visibles
L'écran de dictée SHALL montrer au plus deux actions sous le micro, le reste étant replié. « À faire » SHALL permettre de voir d'un geste tout ce qui est en cours.

#### Scenario: Rien d'oublié
- **WHEN** l'utilisateur ouvre « Tout le reste »
- **THEN** chaque chose en cours apparaît une fois, par échéance
