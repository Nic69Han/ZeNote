# Spec Delta: relecture-precise

## ADDED Requirements

### Requirement: Seconde écoute sur l'appareil
Une note dictée de moins de deux minutes SHALL être réécoutée sur l'appareil par un modèle plus précis, sans retarder le premier texte.

#### Scenario: Texte corrigé
- **WHEN** la seconde écoute change le texte et que personne n'est intervenu
- **THEN** la note est réécrite et rangée à nouveau

#### Scenario: Personne déjà intervenue
- **WHEN** l'utilisateur a corrigé, décidé ou fait un élément de la note
- **THEN** la seconde écoute ne change rien

#### Scenario: Modèle indisponible
- **WHEN** le modèle ne peut pas être chargé
- **THEN** la première transcription reste

#### Scenario: Réseau mobile
- **WHEN** l'appareil se déclare sur un réseau mobile et n'a pas encore le modèle
- **THEN** rien n'est téléchargé

### Requirement: Prénoms de l'entourage
L'utilisateur SHALL pouvoir saisir des prénoms, gardés sur l'appareil, que la dictée écrit ensuite avec leur graphie. Un mot ordinaire NE DOIT pas devenir un prénom.

#### Scenario: Prénom mal orthographié
- **WHEN** « Souma » est saisie et que le moteur écrit « Suma »
- **THEN** la note dit « Souma »
