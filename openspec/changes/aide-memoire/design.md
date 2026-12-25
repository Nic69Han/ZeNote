# Design

## Décisions

### 1. Ranger d'office, sauf doute qui compte
Une négation perdue, un type incertain, une date ou un nom mal entendus, ou plus d'un tiers des mots mal entendus laissent l'élément à vérifier. Un poids incertain ne bloque pas : se tromper d'importance ne fait rien perdre. Un compte rendu collé reste à vérifier : il dit ce que d'autres ont écrit. Un élément rangé seul reste remplaçable par une ré-analyse ; dès qu'une personne décide, il ne l'est plus.

### 2. Le serveur ne sait que des heures
Le navigateur ne peut pas se réveiller seul : il faut un serveur. L'appareil calcule les instants et n'envoie qu'eux ; tout autre champ est refusé, pour qu'une erreur de l'application ne puisse pas envoyer de texte. Le message part vide, donc sans chiffrement à faire ni contenu chez Google, Mozilla, Microsoft ou Apple. Pas de compte : l'adresse de notification est elle-même un secret. Le serveur n'appelle que les services de notification connus.

*Écarté* : la planification dans le navigateur (`showTrigger`), abandonnée par Chrome ; un compte obligatoire, contraire au choix du produit.

### 3. Des rappels de moins en moins fréquents, jamais nuls
Veille au soir, matin même, trente minutes avant une heure dite ; puis J+1, J+3, J+7, et chaque semaine. Sans date : J+2, J+7, puis chaque semaine. Deux choses dues ensemble font un seul rappel. L'appareil envoie trente-cinq jours d'avance.

### 4. Deux moteurs, l'un derrière l'autre
Mesuré sur 96 voix humaines :

| Mots faux | Kroko (rapide) | Canary 180M (précis) | Les deux |
|---|---|---|---|
| Au calme | 10,6 % | 6,8 % | 6,8 % |
| Dans le bruit | 17,6 % | 17,2 % | 16,8 % |

Le gain est net au calme et presque nul dans le bruit. Le premier texte s'affiche tout de suite ; le second passe derrière et ne touche à rien si une personne est intervenue. Le modèle ne se télécharge pas sur un réseau mobile déclaré, ni avec moins de 4 Go de mémoire. Après deux arrêts brutaux de l'onglet pendant une relecture, elle ne se relance plus.

### 5. Le modèle précis hors du dépôt
207 Mo, et GitHub refuse plus de 100 Mo par fichier. Il est pris à la construction, contrôlé par SHA-256, découpé et servi par le site : l'appareil ne contacte jamais Hugging Face.

## Risques

- Les fonctions planifiées de Netlify ne tournent que sur le site publié : sur un aperçu, seul l'essai sonne.
- Certains téléphones retardent les notifications pour économiser la batterie.
- iPhone : seulement si l'application est installée sur l'écran d'accueil.
