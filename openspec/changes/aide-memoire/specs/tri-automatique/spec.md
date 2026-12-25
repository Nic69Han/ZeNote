# Spec Delta: tri-automatique

## ADDED Requirements

### Requirement: Rangement sans question
Un élément clair SHALL être rangé dès l'analyse, sans action de l'utilisateur, et l'écran de dictée SHALL dire ce qui a été compris.

#### Scenario: Note claire
- **WHEN** l'utilisateur dicte « Dire à Souma que demain elle doit monter des meubles »
- **THEN** « À faire · demain · Souma » s'affiche sous la note
- **AND** la tâche est dans « À faire » sans passer par « À vérifier »

#### Scenario: Demain, compté depuis la dictée
- **WHEN** une note dite le soir n'est analysée que le lendemain
- **THEN** « demain » désigne le lendemain de la dictée

### Requirement: Doute dit et borné
Un élément SHALL rester à vérifier quand une négation manque, quand son type est incertain, ou quand sa date, son interlocuteur ou une grande part de ses mots sont mal entendus. La raison SHALL être affichée.

#### Scenario: Date mal entendue
- **WHEN** « vendredi » est mal entendu dans « Appeler Marc vendredi »
- **THEN** l'élément est à vérifier, avec « J'ai mal entendu la date. »

#### Scenario: Mot sans conséquence
- **WHEN** seul « contrat » est mal entendu
- **THEN** l'élément se range

### Requirement: Main de l'utilisateur
Une décision de l'utilisateur SHALL l'emporter sur le tri, y compris après une ré-analyse.

#### Scenario: Pas juste
- **WHEN** l'utilisateur touche « Pas juste »
- **THEN** l'élément redevient à vérifier et le tri n'y touche plus

#### Scenario: Tri éteint
- **WHEN** le réglage est éteint
- **THEN** tout passe par « À vérifier », comme avant
