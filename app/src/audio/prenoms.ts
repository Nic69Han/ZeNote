/**
 * Les prénoms que l'on reconnaît sans majuscule.
 *
 * Le moteur vocal rend tout en minuscules : sans cette liste, aucune personne nommée
 * dans une dictée n'est jamais reconnue. Source : INSEE, fichier des prénoms 2022
 * (Licence Ouverte), prénoms simples donnés depuis 1950, les plus fréquents.
 */

export const PRENOMS: readonly string[] = `
Aaron Abdelkader Abel Achille Adam Adel Adèle Adeline Adem Adrien Agathe Agnès Ahmed Aicha Alain
Alan Alba Alban Albane Albert Alessio Alex Alexandra Alexandre Alexia Alexis Ali Alice Alicia
Aline Alison Alix Alizée Allan Alyssa Amandine Amaury Ambre Amel Amélia Amélie Amina Aminata
Amine Amir Amira Anaelle Anaïs Anas Anastasia Anatole André Andréa Andrée Andy Ange Angela
Angèle Angelina Angeline Angélique Angelo Anis Anissa Anita Anna Annabelle Anne Annette Annick
Annie Anouk Anthony Antoine Antoinette Antonin Antonio Antony Apolline Ariane Arlette Armand
Armelle Arnaud Arthur Asma Assia Astrid Aude Audrey Auguste Augustin Aurelia Aurélie Aurélien
Aurore Axel Axelle Ayden Aymen Aymeric Ayoub Baptiste Barbara Basile Bastien Béatrice Benedicte
Benjamin Benoît Bérénice Bernadette Bernard Bertrand Betty Bilal Blandine Boris Brahim Brandon
Brice Brigitte Bruno Bryan Camélia Camille Candice Capucine Carine Carla Carlos Carmen Carole
Caroline Cassandra Cassandre Catherine Cathy Cécile Cécilia Cédric Célia Céline Chantal Charlène
Charles Charlie Charline Charlotte Charly Chiara Chloé Christel Christèle Christelle Christian
Christiane Christina Christine Christophe Christopher Chrystelle Cindy Claire Clara Clarisse
Claude Claudette Claudia Claudie Claudine Cléa Clémence Clément Clémentine Cloe Clotilde Colette
Coline Côme Constance Coralie Coraline Corentin Corine Corinne Cynthia Cyprien Cyrielle Cyril
Cyrille Dalila Damien Daniel Daniele Danielle Dany Daphné David Davy Deborah Delphine Denis
Denise Diana Diane Didier Diego Dimitri Dina Djibril Dominique Dorian Doriane Dorothee Dounia
Dylan Eddy Eden Edith Edouard Edwige Elea Elena Eleonore Eliane Elias Elie Elina Eline Elio
Eliot Eliott Elisa Elisabeth Elise Elliot Elodie Eloïse Elouan Elsa Emeline Emeric Emile Emilie
Emilien Emma Emmanuel Emmanuelle Emmy Emy Enola Enora Enzo Eric Erika Erwan Erwann Esteban
Estelle Esther Ethan Etienne Eugénie Eva Evan Evelyne Ewen Fabien Fabienne Fabio Fabrice Fanny
Farah Farid Farida Fatiha Fatima Fatoumata Faustine Félix Fernand Fiona Flavie Flavien Flora
Flore Florence Florent Florian Floriane Florine France Francine Francis Franck François
Françoise Frank Freddy Frédéric Frédérique Gabin Gabriel Gabrielle Gaël Gaëlle Gaëtan Garance
Gaspard Gauthier Gautier Geneviève Geoffrey Geoffroy Georges Gérald Géraldine Gérard Germain
Ghislain Ghislaine Gianni Gilbert Gilles Ginette Giovanni Gisèle Giulia Gladys Grégoire Grégory
Guilhem Guillaume Guy Gwenael Gwenaelle Gwendoline Hakim Hamza Hanna Helena Hélène Héloïse Henri
Hervé Hortense Hubert Hugo Hugues Huguette Ibrahim Idriss Ilan Ilona Ilyan Ilyes Imane Imran
Inaya Inès Ingrid Irène Iris Isaac Isabelle Ismaël Issa Ivan Jacky Jacqueline Jacques Jade James
Janine Jasmine Jason Jean Jeanine Jeanne Jeannine Jenna Jennifer Jeremie Jérémy Jérôme Jessica
Jessy Jimmy Joachim Joan Joanna Jocelyn Jocelyne Joël Joëlle Joffrey Johan Johann Johanna Johnny
Jonas Jonathan Jordan Joris José Joseph Josephine Josette Joshua Josiane Juan Judith Jules Julia
Julian Julie Julien Juliette Justin Justine Kaïs Kamel Karen Karim Karima Karine Karl Katia
Kelly Kenza Kenzo Kévin Khadija Kilian Killian Kylian Kyllian Laëtitia Lana Lara Laura Laure
Laurence Laurent Lauriane Laurie Laurine Léa Léana Léandre Léane Leila Léna Lenny Léo Léon
Léonie Leslie Liam Lila Lilia Lilian Liliane Lilou Lily Lina Linda Lindsay Lionel Lisa Lise
Lison Livia Loan Loane Logan Loïc Loïs Lola Lorenzo Loris Louane Louis Louisa Louise Louison
Louka Louna Luc Luca Lucas Lucette Lucie Lucien Lucienne Lucile Lucille Lucy Ludivine Ludovic
Luis Luka Lukas Luna Lya Lyam Lyana Lydia Lydie Lylou Lyna Lysiane Madeleine Maé Maël Maëlle
Maëlys Maeva Magali Magalie Mahé Mailys Malik Malika Malo Malone Mamadou Manel Manon Manuel
Manuela Manuella Marc Marceau Marcel Marcelle Marco Margaux Margot Marguerite Maria Mariam
Marianne Marie Marielle Marilyne Marin Marina Marine Mario Marion Marius Marjorie Marlène
Martial Martin Martine Marvin Marwa Marwan Maryam Marylene Maryline Maryse Maryvonne Matéo
Mathéo Mathias Mathieu Mathilde Mathis Mathys Mattéo Matthias Matthieu Maud Maureen Maurice
Mauricette Max Maxence Maxime Maximilien Megane Mehdi Mélanie Mélina Melinda Meline Mélissa
Melodie Melody Melvin Michaël Michel Michèle Micheline Michelle Mickaël Miguel Mikael Mila Milan
Mireille Mohamed Mohammed Monique Morgan Morgane Mourad Moussa Muriel Murielle Mustapha Mylène
Myriam Nabil Nadège Nadia Nadine Naël Naïm Naima Nancy Naomi Naomie Nassim Natacha Nathalie
Nathan Nathanael Nelly Nicolas Nicole Nina Ninon Noah Noam Noé Noël Noëlle Noémie Noham Nolan
Nolann Nolwenn Nora Norbert Nordine Nour Océane Odette Odile Olivia Olivier Omar Ophélie Oriane
Orlane Ornella Oscar Pablo Pamela Paola Paolo Pascal Pascale Pascaline Patrice Patricia Patrick
Paul Paulette Pauline Peggy Perrine Philippe Pierre Pierrette Pierrick Priscilla Priscillia
Quentin Rachel Rachid Rafael Rania Raphaël Raphaelle Rayan Rayane Raymond Raymonde Rebecca
Régine Regis Rémi Rémy Renaud René Renée Richard Robert Robin Rodolphe Rodrigue Roger Roland
Romain Roman Romane Roméo Romuald Romy Ronan Rose Roseline Roselyne Roxane Ruben Rudy Ryan
Sabine Sabrina Sacha Salim Salma Salomé Samantha Sami Samia Samir Samira Samuel Samy Sandra
Sandrine Sandro Sandy Sara Sarah Sasha Sébastien Selma Serge Séverine Shana Simon Simone Sirine
Soan Sofia Sofiane Sohan Solange Solène Soline Sonia Sophia Sophie Soraya Stanislas Steeve
Stella Stephan Stéphane Stéphanie Steve Steven Suzanne Swann Sylvain Sylvette Sylvia Sylviane
Sylvie Tanguy Tania Tatiana Teddy Téo Tessa Thaïs Théa Théo Thérèse Thibaud Thibault Thibaut
Thierry Thomas Tiago Tiffany Timéo Timothe Timothée Tiphaine Titouan Tom Tony Tristan Ugo Ulysse
Valentin Valentine Valérie Vanessa Véronique Victoire Victor Victoria Vincent Violaine Violette
Virginie Viviane Vivien Walid Wassim Wilfried William Willy Xavier Yacine Yamina Yanis Yann
Yannick Yannis Yasmina Yasmine Yassine Yoan Yoann Yohan Yohann Yolande Younes Youssef Yvan Yves
Yvette Yvon Yvonne Zakaria Zélie Zoé
`.trim().split(/\s+/);

/**
 * Ceux qui sont aussi des mots, des villes ou des verbes, sans accents.
 *
 * « Commander la pierre » ne parle de personne. Ils ne sont tenus pour des prénoms que
 * là où une personne est attendue : voir `parole.ts`.
 */
export const PRENOMS_AMBIGUS: ReadonlySet<string> = new Set(
  `
  abel ambre anais ange angele aude auguste augustin aurore barbara basile brice candice
  capucine carole charles charlotte christian cindy claire clemence clement colette come
  constance eden eleonore flavien flore florence florent france germain guy iris jacky jade
  jean jordan judith jules justin justine leonie lise logan louis louise luna marcel
  marguerite marie marin marine martin maud max melodie milan noel olivia paola pierre rene
  renee robert robin romain roman romane romy rose sacha salome tom victoire victor violette
  virginie
  `.trim().split(/\s+/),
);
