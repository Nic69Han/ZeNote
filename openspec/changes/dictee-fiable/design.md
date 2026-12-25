# Design

## Decisions

### 1. Une pause ne suffit pas à faire une phrase

Couper à chaque silence d'une demi-seconde réussit sur une voix de synthèse et échoue sur une vraie voix. Sur 135 enregistrements humains spontanés (MInDS-14, questions posées au téléphone), des pauses de 0,5 à 2 s tombent au milieu des phrases : « la carte que j'ai /1,1 s/ dans votre banque », « pour /0,6 s/ faire un paiement ».

La coupure demande donc trois conditions : une pause d'au moins 0,5 s ; un mot précédent qui peut finir une phrase (pas « pour », « de », « je dois »…) ; des mots suivants qui en commencent une (un sujet, « il faut », un verbe d'action, un prénom suivi d'un verbe, un groupe nominal suivi d'un verbe conjugué). En cas de doute, on ne coupe pas.

### 2. La mise en forme se fait à la transcription

`audio/parole.ts` pose points, majuscules de phrase et majuscules de prénoms. Aucun mot n'est ajouté, retiré ni remplacé ; l'enregistrement reste la source. L'analyse, la Revue, la recherche et les fiches en profitent sans être touchées.

### 3. Les prénoms viennent de l'INSEE

Fichier des prénoms (Licence Ouverte), prénoms simples donnés depuis 1950, les plus fréquents. Ceux qui sont aussi des mots (Pierre, Claire, Rose, Romain…) ne prennent la majuscule qu'à la place d'une personne : après « à », « avec », « rappeler »…, ou en tête de phrase devant un verbe. Les participants de l'agenda importé s'y ajoutent.

### 4. Les formes entendues servent à juger, pas à réécrire

« Rappelez Sophie » reste écrit ainsi : c'est ce qui a été entendu. Seul le jugement du type replie la terminaison du premier verbe.

### 5. Reprise d'une longue transcription

Toutes les deux minutes d'audio, à une fin d'énoncé, les mots reconnus et la position sont écrits avec la capture (scellés comme elle). Trois départs sans progrès font passer la capture « à reprendre » au lieu de recommencer sans fin. Le moteur ne reçoit qu'une dizaine de secondes d'avance, pour ne pas doubler la mémoire.

### 7. Kroko plutôt que Vosk

Mesuré sur 40 phrases de vraies personnes (FLEURS, validation) :

| | Mots faux, calme | Mots faux, bruit 10 dB | Taille |
|---|---|---|---|
| Vosk small | 18 % | 43 % | 40 Mo |
| **Kroko (retenu)** | 11 % | 17 % | 71 Mo |
| Canary 180M | 6 % | 15 % | 207 Mo |

Kroko décode dix fois plus vite que Vosk et rend ponctuation et majuscules. Canary est meilleur au calme, mais trois fois plus lourd à télécharger et à tenir en mémoire sur un téléphone, et il ne donne pas l'heure des mots. La recherche en faisceau n'apporte rien (10,4 % contre 10,5 %).

Coût : 82 Mo au premier usage au lieu de 40 ; le moteur réserve 512 Mo d'adressage. Non essayé sur un téléphone d'entrée de gamme.

L'annulation d'écho est coupée : sur Android elle passe le téléphone en mode conversation.

### 6. Des voix d'essai versionnées

Les enregistrements sont produits par une voix de synthèse française (Piper « siwis », données CC BY 4.0), avec des hésitations au milieu des phrases. Elles n'avaient rien dit de l'échec du modèle : douze phrases de vraies personnes (FLEURS, CC BY 4.0) s'y ajoutent, la moitié bruitées, avec un taux de mots faux à ne pas dépasser.
