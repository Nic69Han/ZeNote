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

## Titres : des règles, pas un modèle de langue

Même épreuve pour tous (24 notes dictées, processeur, une action par ligne, sans date ni mot ajouté) :

| Modèle | Justes | Taille | Mémoire |
|---|---|---|---|
| Gemma 3 270M | 3 | 0,3 Go | 0,8 Go |
| LFM2.5 350M | 7 | 0,3 Go | 0,6 Go |
| LFM2.5 1,2B | 8 | 0,85 Go | 1,2 Go |
| Qwen3.5 0,8B | 13 | 0,55 Go | 1,1 Go |
| Gemma 3 1B | 14 | 0,86 Go | 1,3 Go |
| Gemma 4 E2B | 19 | 2,8 Go | 5 Go |

Les règles de `titre.ts` rendent 22 notes sur 24, avec une notation un peu moins sévère (une date en fin de
titre leur est permise). Sur 20 phrases écrites après elles : règles 20, Gemma 4 E2B 15, dont des contresens
(« La réunion de mardi est annulée » → « Annuler la réunion »). LFM3 1,7B, qui raisonne à voix haute, n'a pas
pu être noté. Les phrases sont écrites par nous, pas dictées par l'utilisateur.

Un modèle qui inverse un sens est pire qu'un titre maladroit. S'il en entre un plus tard, ce sera en option,
sur un appareil qui peut le porter, pour proposer et jamais pour décider.
