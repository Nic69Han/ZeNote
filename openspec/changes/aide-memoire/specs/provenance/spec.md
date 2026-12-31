# Spec Delta: provenance

## MODIFIED Requirements

### Requirement: Déduction accompagnée de sa source

Toute déduction affichée SHALL être marquée comme déduite pour les lecteurs d'écran, SHALL se distinguer à l'œil de la citation, et SHALL être accompagnée, dans la même carte et sans action supplémentaire, des mots exacts dont elle provient.

Les mots de l'utilisateur SHALL être cités entre guillemets, introduits par « vous avez dit ». Un texte produit par le système NE DOIT jamais être présenté comme une citation.

#### Scenario: Élément en Revue

- **WHEN** un élément déduit d'une capture apparaît en Revue
- **THEN** son passage source est visible dans la carte comme une citation
- **AND** chaque attribut déduit porte la mention « déduit » pour les lecteurs d'écran et un contour en pointillé à l'écran

#### Scenario: Raison d'une proposition

- **WHEN** Maintenant propose un élément dont le poids vient de la phrase « sinon le chantier est bloqué » et dont l'échéance est demain
- **THEN** « sinon le chantier est bloqué » est cité comme dit par l'utilisateur
- **AND** l'urgence tirée de l'échéance est marquée déduite, séparément de la citation

#### Scenario: Énoncé de recherche

- **WHEN** une recherche rend une réponse fondée
- **THEN** l'énoncé formulé par le système est marqué déduit
- **AND** seules les citations des captures sont présentées comme des paroles de l'utilisateur
