# Journal des versions

## 1.1.19 (versionCode 22)

### Résumé

- Glissez à gauche ou à droite pour changer d'onglet, partout sur Nous et Profil, et sur la carte depuis le panneau du bas.

### Détails

#### Corrections

- Onglets : glisser horizontalement change vraiment d'onglet, partout sur Nous et Profil, et sur la carte depuis le panneau du bas (contact, dernière position, bouton message, « Carte hors ligne · chiffré »). Le geste passe maintenant par gesture-handler : le PanResponder d'avant ne recevait jamais rien, les listes qui défilent prenant le doigt sur Android. Un glissé vertical reste au défilement, les bords de l'écran au retour d'Android, et la bande des fonds de Profil garde son défilement horizontal.

## 1.1.18 (versionCode 20)

### Résumé

- Galerie : glissez entre Photos, Vidéos et Fichiers, et appui long pour enregistrer ou masquer plusieurs médias.
- Lecteur vidéo : boutons en verre dépoli, avec la vidéo floutée en direct derrière.
- Nouvel éditeur des fonds de page avec aperçu, et changement d'onglet en glissant depuis la carte.

### Détails

#### Nouveautés

- Réglages → Apparence → Fond des pages : nouvel éditeur. Un aperçu en forme de téléphone montre la page avec le fond choisi, les fonds défilent dessous en vignettes portrait (« Par défaut » montre le fond hérité, « Aucun » un écran noir), la feuille a une hauteur fixe et rien n'est coupé. Dans la liste, chaque page affiche le nom de son fond, avec « Choisi pour cette page » quand il est personnalisé.
- Carte : glisser à gauche ou à droite depuis le panneau du bas (contact, position partagée) change d'onglet, comme sur Nous et Profil ; sur la carte elle-même, les glissés restent pour la déplacer.
- Médias partagés : on passe de Photos à Vidéos puis Fichiers en glissant horizontalement ; les pages et la pastille suivent le doigt (résistance au bout, geste rapide accepté).
- Médias partagés : appui long sur une photo, une vidéo ou un fichier pour sélectionner, puis d'autres appuis pour en ajouter. « Enregistrer » copie les photos et vidéos dans la galerie du téléphone (l'autre est prévenu comme depuis la conversation) ; « Masquer » les retire de la galerie, de la fiche et de la carte des médias récents, sans les effacer de la conversation. L'icône œil en haut ouvre les médias masqués pour les réafficher. La liste reste sur ce téléphone.
- Lecteur vidéo : les boutons (lecture, vitesse, son) sont en verre dépoli, avec la vidéo floutée en direct derrière eux, image par image, comme sur le lecteur de Samsung. Le flou passe par NebulaBlurView, déjà utilisé par la barre des onglets ; Android 11 et moins gardent un fond gris translucide.

#### Corrections

- Nous → Médias partagés (flou activé) : seul le média ouvert est net ; une fois refermé, il redevient flou, sans attendre le passage en arrière-plan. Ouvrir la galerie ne retire plus le flou de la carte.
- Nous → Médias partagés : refermer un média ouvert depuis la carte revient sur Nous (la galerie ne s'ouvre plus).

## 1.1.17 (versionCode 19)

### Résumé

- Glissez entre les photos d'un album, sautez directement à un message épinglé, nouveaux fonds pour chaque page.
- Notifications plus claires (le pseudo en titre, « Liker » depuis la notification) et aperçu flou dès qu'un média arrive.
- Spotify : barres animées quand l'autre écoute, et sa carte « En ce moment ».

### Détails

#### Nouveautés

- Notification d'un message : l'action « Marquer comme lu » devient « Liker » (cœur sur le dernier message reçu, puis la conversation est lue).
- Noms : partout (conversation, notifications, profil, j'aime, appels, Nous, cycle, médias) seul le pseudo donné au contact s'affiche, jamais le nom qu'il s'est choisi. Helper centralisé `getDisplayName()` (src/chat/displayName.ts).
- Notifications : le pseudo en titre et seulement l'action dans le texte, jamais le nom répété (« vous a envoyé une photo », « a liké votre message », « a essayé de vous appeler », « pense à toi · … », « vous a bloqué »). Le serveur n'envoie que des pushs de données, aucun texte n'y est construit.
- Message épinglé (et citation, recherche) : saut direct au lieu de faire défiler toute la conversation. Seule une fenêtre autour du message est chargée, la pagination repart de là dans les deux sens, puis le message est mis en évidence brièvement. La notification de j'aime est simplifiée en « <pseudo> · a liké votre message » (voir la ligne des notifications).
- Profil → Spotify : la valeur affichée est l'état actuel (« Connecté » / « Non connecté »), et la déconnexion demande une confirmation.
- Accueil → En écoute : carte de lecture avec une pochette plus grande (64 px, image Spotify 300 px) et le titre du morceau en gras blanc, l'artiste dessous.
- Spotify : quand l'autre écoute en ce moment, de petites barres d'égaliseur bougent à côté de son statut (Nous) et sur la carte de lecture. Sa fiche (appui sur sa photo) commence par une carte « En ce moment » : sa position partagée (mini-carte, ville, heure) et la preview de ce qu'il écoute (pochette, titre, artiste).
- Fonds : six nouveaux fonds à grain (Nuit, Rose, Lagune, Braise, Brume, Éclipse, générés par scripts/render-extra-backgrounds.mjs), au choix dans Profil → Fond des conversations (défilement horizontal). Réglages → Apparence → Fond des pages : un choix pour toutes les pages, puis un réglage par page (Nous, Conversations, Pense à toi, dates, cycle, médias, fiche, appel, verrouillage, demandes, profil, réglages) qui l'emporte ; « Par défaut » garde le fond d'origine.
- Visionneuse : plusieurs photos ou vidéos envoyées d'un coup (album) se parcourent en glissant à gauche ou à droite, avec un compteur « 2 / 5 ». Pareil dans la galerie des médias, sur toute la grille.
- Nous → Médias partagés : un appui sur une miniature ouvre directement ce média dans la visionneuse (il s'agrandit depuis sa place) ; en la fermant, on arrive dans la galerie.
- Réglages → Confidentialité → « Flouter les médias récents » (gardé sur le téléphone) : sur Nous, les miniatures des médias partagés sont floutées. Le flou ne part qu'en ouvrant un média (celui-là) ou en affichant toute la galerie, et revient quand l'app passe en arrière-plan.
- Réception d'une photo ou d'une vidéo : plus de bulle autour, seulement la couverture floutée et l'icône du média, en fondu une fois chargée. La mini-preview floue (32 px, déjà envoyée dans l'annonce du fichier, avant les paquets) déclenche maintenant la notification dès son arrivée, et la notification l'affiche en grand (floutée) ; pas de seconde notification à la fin du fichier. Le format du protocole ne change pas.
- Conversation : un message envoyé part du champ de saisie (bord droit et bas alignés) et glisse jusqu'à sa place dans le fil en 420 ms, sur le fil de l'interface, en grossissant de 92 % à 100 % ; repli sur l'entrée habituelle si le fil est défilé loin du bas, respect du réglage « réduire les animations ».

#### Corrections

- Conversation : le bouton « + » ferme le clavier avant d'ouvrir le menu Joindre.
- Calendrier du cycle : en tournant la page, l'ancien mois ne réapparaît plus un instant. Chaque mois garde sa place et sa vue sur le ruban (clé stable, aucun recentrage), la page avance côté interface dans la même image, et deux mois sont pré-dessinés de chaque côté.
- Conversation : la carte de réponse et la saisie montent avec le clavier image par image (useAnimatedKeyboard sur le fil de l'interface, plus de KeyboardAvoidingView), la carte mesure sa hauteur sans nouveau rendu et ne saute plus ; répondre avec le clavier déjà ouvert ne le referme plus.

## 1.1.16 (versionCode 18)

### Résumé

- Spotify : voyez ce que l'autre écoute en ce moment, ou son dernier morceau, sur l'accueil.

### Détails

#### Nouveautés

- Profil → À vous deux → Spotify : chacun connecte son propre compte (connexion sécurisée, les accès restent dans le téléphone).
- Accueil, « Aujourd'hui » : la ligne « En écoute » montre la pochette, le titre et l'artiste, avec « maintenant » ou l'heure d'écoute. Un appui ouvre le morceau dans Spotify.
- Ouvrir Nébula demande à l'autre téléphone ce qu'il écoute, même app fermée : il relit Spotify et répond aussitôt, chiffré. Puis toutes les minutes tant que l'app est ouverte.

## 1.1.15 (versionCode 17)

### Résumé

- Quand l'autre enregistre un vocal, une bulle avec un micro et une onde s'affiche, et « enregistre un vocal… » remplace « écrit… ».

### Détails

#### Nouveautés

- Conversation : pendant que le contact enregistre un vocal (ou le met en pause), une bulle à son nom montre un micro et une petite onde qui bouge, à la place des trois points d'« écrit… ». Elle apparaît et disparaît en fondu.
- En-tête de la conversation, liste des conversations et écran Nous : « enregistre un vocal… » s'affiche à la place de « écrit… ».
- L'état passe seulement par la connexion directe, renvoyé toutes les 3 secondes pendant l'enregistrement. Il s'arrête à l'envoi, à l'abandon ou en quittant la conversation, et s'éteint seul au bout de 6 secondes sans nouvelle. Une version plus ancienne de l'app n'affiche rien.

## 1.1.14 (versionCode 16)

### Résumé

- Le suivi du cycle se met bien à jour sur les deux téléphones, même quand l'autre a l'app fermée.

### Détails

#### Corrections

- Cycle : quand l'autre téléphone n'était pas joignable en direct, la copie du cycle partait par push, limité à 4 Ko. Avec un an de règles, les douleurs et les médicaments de la semaine, elle dépassait souvent, et restait alors en attente jusqu'à une connexion directe : l'autre gardait l'ancienne version (un début de règles décalé, par exemple). Le push emporte maintenant la fin de l'historique qui tient, et le téléphone qui reçoit la complète avec sa propre copie.
- Données de couple (cycle, dates, humeur) : une nouvelle copie remplace celle qui attendait encore dans la file d'envoi. Seule la plus récente part.

## 1.1.13 (versionCode 15)

### Résumé

- Les vocaux arrivent même sans connexion directe, quand l'autre a l'app fermée ou qu'on quitte l'app pendant l'envoi.
- Répondre par un vocal garde la citation du message, comme un texte.
- Une notification de message ne s'efface qu'en ouvrant sa conversation.
- Chaque matin à 8 h : « Comment vas-tu aujourd'hui ? », et les humeurs repartent de zéro.

### Détails

#### Corrections

- Vocaux (et fichiers) par le relais : le téléchargement chez le destinataire est attendu par le réveil en arrière-plan (avant, Android rendormait l'app au milieu et le vocal restait « en réception ») ; chez l'expéditeur, quitter l'app ne coupe plus le dépôt dans le relais (l'app reste éveillée jusqu'au bout, 3 minutes au plus).

#### Nouveautés

- Vocal en réponse : la citation du message part avec le vocal et s'affiche chez les deux.
- Notifications : ouvrir l'app n'efface plus celles d'un message, d'un j'aime ou d'un appel manqué ; elles partent en ouvrant la conversation. Une pensée s'efface en ouvrant Pense à toi.
- Humeur : à 8 h, une notification demande « Comment vas-tu aujourd'hui ? » ; un appui ouvre le choix de l'humeur ; elle reste jusqu'à ce qu'on l'ait choisie. Les humeurs de la veille ne sont plus montrées après 8 h.

## 1.1.12 (versionCode 14)

### Résumé

- La pastille d'un appel réduit se déplace au doigt, et un appui ramène l'appel.
- Les écouteurs Bluetooth n'apparaissent plus deux fois dans les sorties du son.
- Allumer la caméra ne fait plus passer le son sur le haut-parleur.

### Détails

#### Corrections

- Pastille d'appel : ni le glissé ni l'appui n'arrivaient (gestes de gesture-handler par-dessus toute l'app). Elle utilise maintenant le système de toucher de React Native, et passe au-dessus de tout.
- Sorties du son : des écouteurs récents existent deux fois pour Android (Bluetooth classique et LE Audio, même nom) ; une seule ligne par appareil.
- Caméra : l'allumer ne change plus la sortie du son ; écouteur, casque ou haut-parleur restent ce qu'ils étaient.

## 1.1.11 (versionCode 13)

### Résumé

- Ouvrir Nébula efface ses notifications.

### Détails

#### Nouveautés

- À chaque ouverture (ou retour dans l'app), les notifications de Nébula disparaissent : messages, pensées, humeur, rappels déjà affichés, appel manqué, mise à jour. Restent celles d'un travail en cours : fichier reçu, carte téléchargée, message qui finit de partir, appel. Les rappels programmés ne sont pas touchés.

## 1.1.10 (versionCode 12)

### Résumé

- Le dernier emoji d'un message ne disparaît plus de la bulle (Android 15 et plus).

### Détails

#### Corrections

- Emojis : depuis Android 15, une app qui vise l'API 35 ou plus voit le texte calculer sa largeur sur le dessin des caractères, un peu plus large pour les emojis, alors que React Native mesure le texte sur leur avance. À l'affichage, le dernier emoji ne tenait plus sur la ligne et passait dessous, hors de la bulle. Le texte est maintenant dessiné avec exactement la mise en page mesurée (réglage enablePreparedTextLayout de React Native), à partir d'Android 15.

## 1.1.9 (versionCode 11)

### Résumé

- Les emojis s'affichent tous : un message de 3 emojis n'en montre plus 2, dans la conversation comme dans l'aperçu.

### Détails

#### Corrections

- Emojis coupés : Android dessinait certains emojis avec une autre police (EmojiCompat) que celle avec laquelle React Native mesure le texte. Le texte était dessiné plus large que mesuré, et le dernier emoji passait à la ligne, hors de la bulle ou de l'aperçu (bug connu de React Native, #59850 et #57995). EmojiCompat est coupé : mesure et dessin utilisent la même police.

## 1.1.8 (versionCode 10)

### Résumé

- Les confirmations de réception partent tout de suite, même téléphone verrouillé : un message ne reste plus en « Envoi… » alors qu'il est arrivé.
- La connexion directe ne se coupe plus toutes les 16 secondes quand l'un des deux téléphones est en veille.

### Détails

#### Corrections

- Cause trouvée dans les journaux des deux téléphones : écran éteint, React Native arrête ses minuteurs (setTimeout) tant que l'app n'est pas à l'écran. La confirmation de réception, envoyée 300 ms après le message, attendait donc que le téléphone se rallume ; les confirmations arrivaient par paquets de 10 à 20 au déverrouillage. Elles passent maintenant par une attente native Android, qui tourne écran éteint.
- Même correction pour le battement de cœur de la connexion directe (l'autre téléphone coupait la connexion toutes les 16 s), la fin d'envoi après avoir quitté l'app (elle restait bloquée jusqu'à la réouverture), le réveil par push et l'envoi d'un fichier en arrière-plan.

## 1.1.7 (versionCode 9)

### Résumé

- Un message n'affiche plus « ton contact n'a pas de connexion » à tort : sans confirmation, il dit « Envoyé · pas encore reçu ».
- Un message resté sans confirmation repart tout seul au retour dans l'app, puis toutes les 2 minutes.

### Détails

#### Corrections

- Confirmation de réception perdue : elle voyage en priorité normale (1.1.6), et Android la jette quand l'app de l'expéditeur dort. Le message restait alors en attente alors qu'il était arrivé. Maintenant, un texte sans confirmation repart (même paquet chiffré : s'il était déjà arrivé, l'autre téléphone ne notifie rien et renvoie sa confirmation) au retour dans l'app après 45 s, puis toutes les 2 minutes, au plus 4 essais.
- Libellé sous un message en attente : « Envoyé · pas encore reçu par son téléphone » 30 s après l'envoi, au lieu de « ton contact n'a pas de connexion », qui n'était pas forcément vrai. Un renvoi automatique ne fait plus revenir « Envoi… ».

## 1.1.6 (versionCode 8)

### Résumé

- Les messages partent même si on quitte l'app juste après les avoir envoyés.
- Android ne ralentit plus les messages de Nébula : les pushs qui n'affichent rien partent en priorité normale.
- Une carte sur l'accueil prévient quand Android peut endormir Nébula, avec le bouton qui règle le problème.

### Détails

#### Corrections

- Envoi en arrière-plan : avant, tout se coupait dès qu'on quittait l'app ; un message pas encore parti attendait la réouverture (Android 14 et 15 gèlent l'app et lui coupent le réseau quelques secondes après). Maintenant l'envoi se termine, au plus 45 secondes (3 minutes pour un fichier), sous une notification discrète « Envoi à… » qu'Android ne montre que si l'envoi traîne.
- Priorité des pushs : Android 13+ fait passer en priorité normale les pushs d'une app qui en reçoit trop sans notification ; en arrière-plan, un message ralenti ne pouvait alors plus être reçu avant l'ouverture. Les accusés de réception, modifications, suppressions, épingles, curseurs de lecture, profils et dates partent désormais en priorité normale ; messages, pensées, humeur, cycle et réactions restent en priorité haute.
- Accusés de réception : renvoyés deux fois s'ils échouent (le message de l'autre ne reste plus en « Envoi… »).
- Réponse depuis la notification : deux nouveaux essais si le push n'est pas parti.
- Réseau : un message n'attend plus quand Android croit à tort le téléphone sans internet.

#### Nouveautés

- Accueil : carte « Nébula peut s'endormir » (notifications coupées ou batterie optimisée), avec « Autoriser » et, sur Samsung, le réglage des applications jamais en veille.
- Diagnostic : « Rapidité des messages » dit combien de pushs récents Android a ralentis.

## 1.1.5 (versionCode 7)

### Résumé

- Le calendrier du cycle suit le doigt, comme une page qu'on tourne.
- L'onglet Nous : le titre « Aujourd'hui » ne chevauche plus les boutons.
- Retouche : toucher la photo n'ajoute plus de texte (l'outil Texte est là pour ça).

### Détails

#### Corrections

- Calendrier du cycle : les mois voisins sont dessinés de part et d'autre, le glissé se fait sous le doigt, sans saccade ; la grille garde toujours six semaines (la hauteur ne saute plus).
- Onglet Nous : le titre « Aujourd'hui » a sa propre ligne, aligné comme « Médias partagés ».
- Retouche : un toucher sur le média ne crée plus de texte ; toucher un texte existant le modifie toujours, et toucher la photo referme la rangée Ambiance.

## 1.1.4 (versionCode 6)

### Résumé

- Le calendrier du cycle se feuillette au doigt, et chaque jour a sa fiche : douleur, médicaments, humeur.
- Les écrans vides montrent le lys et quoi faire.
- L'onglet Nous repensé : son dernier message, les gestes rapides et la journée en un coup d'œil.
- Appareil photo et retouche redessinés : outils ronds, boutons Enregistrer et Envoyer en bas.
- Les marques heure, date, jour, lieu et batterie ont de vraies polices (serif, sans, écriture à la main).
- Sous le capot : synchronisation du couple réunie, publication en une seule commande.

### Détails

#### Nouveautés

- Calendrier du cycle : glisser vers la gauche ou la droite pour changer de mois.
- Fiche d'un jour : phase, douleur (modifiable par elle pour un jour passé), médicaments pris ce jour-là, humeur notée ce jour-là.
- États vides (Nos dates, stickers, stockage, médicaments) : le lys, une phrase claire et, quand il y en a une, l'action à faire.
- Onglet Nous : dernier message avec un bouton pour répondre, raccourcis (Pense à toi, Appeler, Position, Photo) et la liste « Aujourd'hui » (humeur, cycle, distance, prochaine date).
- Appareil photo : « Pour [prénom] » en haut quand on vient d'une conversation, zoom en pastilles, déclencheur au cœur lilas, onglets Photo / Vidéo en rail.
- Retouche photo et vidéo : en-tête « Retoucher », média aux coins arrondis, outils ronds avec leur nom (la vitesse s'écrit dans son bouton), Enregistrer et Envoyer en bas.
- Ambiance : la rangée des filtres prend la place des boutons du bas (la photo reste visible en entier), vignettes de la photo écrites dans la police de chaque marque, anneau lilas ; toucher encore la marque choisie change de style ; toucher la photo referme la rangée.
- Marques redessinées avec quatre polices embarquées (Instrument Serif, Space Grotesk, Caveat, DM Mono) : trois styles par marque, étiquette en pilule, épingle pour le lieu, écriture penchée.

#### Technique

- Dates, cycle et humeur partagés par un module unique (couple/shared.ts), compatible avec les versions précédentes.
- Workflow « Publier Nébula » : compilation, signature, release et notification en une seule commande.

## 1.1.3 (versionCode 5)

### Résumé

- Nouveau dans le suivi du cycle : noter un médicament pris (paracétamol, ibuprofène, Spasfon…).
- Nébula dit quand elle peut en reprendre et l'en prévient, avec « Je l'ai pris » dans la notification.
- Lui voit les prises, sans pouvoir rien modifier.

### Détails

#### Nouveautés

- Médicaments : un appui note la prise ; la dernière prise de chaque médicament indique l'heure à partir de laquelle en reprendre, d'après le délai minimum de la notice.
- Notification au bon moment, avec le bouton « Je l'ai pris » qui note la nouvelle prise sans ouvrir l'app.
- Les prises sont synchronisées avec l'autre téléphone, en lecture seule.

## 1.1.2 (versionCode 4)

### Résumé

- Glisser la lecture d'un vocal est fluide, et ne fait plus répondre ni défiler.
- Une notification quand elle aime un de tes messages.
- La carte se télécharge même quand tu quittes l'app, et sa barre reste.
- Les feuilles du bas se ferment en tirant la poignée, jusqu'en bas de l'écran.

### Détails

#### Nouveautés

- Notification « X a aimé ton message » (ou « a réagi 😂 ») quand l'app n'est pas ouverte.
- Feuilles du bas : la poignée et le titre se tirent vers le bas pour fermer, partout. Toucher à côté ferme aussi.

#### Corrections

- Vocaux : le glisser de lecture garde la main jusqu'au lâcher, même hors de la bulle, sans répondre ni faire défiler la conversation. Zone tactile plus grande, mouvement fluide.
- Carte : le téléchargement continue en changeant d'onglet ou en quittant l'app (notification de progression), reprend tout seul s'il a été coupé, et la barre reste affichée.
- Fermeture du QR code et des grandes feuilles : l'animation va jusqu'en bas de l'écran.

## 1.1.1 (versionCode 3)

### Résumé

- La position « tant que l'app est ouverte » ne s'arrête plus : elle reprend toute seule quand tu reviens.
- Le cycle s'affiche au bon téléphone, sans rien régler.
- Captures d'écran autorisables, et place réelle de l'app dans Stockage.
- Plein de corrections : boutons, clavier, lien de liaison, visionneuse.

### Détails

#### Nouveautés

- Captures d'écran : interrupteur dans Confidentialité. Une capture bloquée propose de les autoriser (Android 14+). Les médias à vue unique restent toujours protégés.
- Stockage : la place totale de l'app (application, cartes hors ligne, cache), comme dans les réglages d'Android.
- Texte et liens partagés vers Nébula envoyés comme message.

#### Corrections

- Position « tant que l'app est ouverte » : plus de « partage terminé » en quittant l'app. L'autre voit « Nébula fermé · position d'il y a … », et tout reprend au retour. Position remesurée pendant le partage.
- Cycle : sur son téléphone à lui, ni bouton ni calendrier vide tant qu'elle n'a rien noté.
- Lien de liaison en nebula:// (il ouvrait Pear), retrouvé même au milieu d'un message copié.
- Sauvegardes nommées Nebula-….nebula (les anciennes .pear se restaurent toujours).
- Répondre ouvre le clavier à chaque fois. Fond noir derrière la saisie, clavier ouvert.
- Grain des boutons sur toute leur largeur, fond de la page de mise à jour à sa place.
- Visionneuse de photo de profil : la croix et le nom ne réapparaissent plus en fermant.
- Création de sticker au style de Nébula, plus de choix de thème clair.

## 1.1.0 (versionCode 2)

### Résumé

- Nouveau : le suivi du cycle, avec calendrier, prévisions et rappels pour vous deux.
- Vos humeurs et la distance entre vous, directement dans l'onglet Nous.
- Toute la France sur la carte, et le détail des rues autour d'elle quand elle partage sa position.
- Les vocaux reçus app fermée s'écoutent enfin, et Pense à toi n'a plus de limite.

### Détails

#### Nouveautés

- Carte Cycle dans Nous : règles notées même en cours, fin, douleur du jour ; calendrier des phases (règles, fenêtre fertile, ovulation) et prévisions sans fin d'après la moyenne des cycles notés.
- Rappels du cycle : deux jours avant pour vous deux ; pour elle, « Tes règles sont arrivées ? » le jour prévu puis « Elles sont terminées ? » ; pour lui, le jour prévu, quand elles commencent et quand elle a mal.
- Carte Humeur : chacun choisit la sienne, l'autre la voit et reçoit une notification.
- Carte Distance quand sa position est partagée en direct.
- Carte : toute la France hors ligne (villes, villages, routes), et le détail rue par rue ajouté tout seul autour de sa position.
- Pense à toi : plus de plafond ; la notification dit combien de fois aujourd'hui et à quelle heure la dernière, et ouvre l'écran Pense à toi.
- Partage vers Nébula de tous les fichiers, depuis la Galerie Samsung comme ailleurs.

#### Corrections

- Un vocal envoyé pendant qu'on n'était pas sur l'app restait « proposé » et s'affichait comme un lecteur vide : il se télécharge maintenant tout seul.
- La reprise d'un fichier interrompu pouvait le rendre illisible ; les téléchargements coupés reprennent à l'ouverture.
- Le lys est centré quand vos deux pouces sont posés.

#### Technique

- Données du cycle et des humeurs chiffrées de bout en bout et synchronisées comme Nos dates (la plus récente gagne).
- Couleurs du cycle dans le thème (fixed.cycle), icônes au trait au lieu d'émojis.

## 1.0.0 (versionCode 1)

### Résumé

- Nébula, rien que pour vous deux : l'onglet Nous, la carte et le profil.
- Pense à toi, pouce contre pouce et vos dates, synchronisés entre vos deux téléphones.
- Les fonds violets à grain, le lys et la barre en verre flouté en direct.

### Détails

#### Nouveautés

- Onglets Nous (le lys), Carte et Profil, aux icônes animées, dans une barre au flou natif en direct.
- Onglet Nous : sa photo et son état, la conversation, Pense à toi, le compte à rebours, les médias partagés.
- Pense à toi et pouce contre pouce ; Nos dates avec compte à rebours et calendrier, synchronisées.
- Prise en main sur mesure, liaison à une seule personne, verrou par empreinte avec le lys.
- Écrans Médias, conversation, carte, profil et réglages d'après les planches Elvira.

#### Technique

- Base de Pear 1.9.1 (connexion directe, chiffrement de bout en bout, même projet Firebase).## 1.1.19 (versionCode 21)

### Résumé

- Glissez à gauche ou à droite pour changer d'onglet, partout sur Nous et Profil, et depuis le panneau du bas sur la carte.

### Détails

#### Corrections



## 1.1.18 (versionCode 20)

### Résumé

- Galerie : glissez entre Photos, Vidéos et Fichiers, et appui long pour enregistrer ou masquer plusieurs médias.
- Lecteur vidéo : boutons en verre dépoli, avec la vidéo floutée en direct derrière.
- Nouvel éditeur des fonds de page avec aperçu, et changement d'onglet en glissant depuis la carte.

### Détails

#### Nouveautés

- Réglages → Apparence → Fond des pages : nouvel éditeur. Un aperçu en forme de téléphone montre la page avec le fond choisi, les fonds défilent dessous en vignettes portrait (« Par défaut » montre le fond hérité, « Aucun » un écran noir), la feuille a une hauteur fixe et rien n'est coupé. Dans la liste, chaque page affiche le nom de son fond, avec « Choisi pour cette page » quand il est personnalisé.
- Carte : glisser à gauche ou à droite depuis le panneau du bas (contact, position partagée) change d'onglet, comme sur Nous et Profil ; sur la carte elle-même, les glissés restent pour la déplacer.
- Médias partagés : on passe de Photos à Vidéos puis Fichiers en glissant horizontalement ; les pages et la pastille suivent le doigt (résistance au bout, geste rapide accepté).
- Médias partagés : appui long sur une photo, une vidéo ou un fichier pour sélectionner, puis d'autres appuis pour en ajouter. « Enregistrer » copie les photos et vidéos dans la galerie du téléphone (l'autre est prévenu comme depuis la conversation) ; « Masquer » les retire de la galerie, de la fiche et de la carte des médias récents, sans les effacer de la conversation. L'icône œil en haut ouvre les médias masqués pour les réafficher. La liste reste sur ce téléphone.
- Lecteur vidéo : les boutons (lecture, vitesse, son) sont en verre dépoli, avec la vidéo floutée en direct derrière eux, image par image, comme sur le lecteur de Samsung. Le flou passe par NebulaBlurView, déjà utilisé par la barre des onglets ; Android 11 et moins gardent un fond gris translucide.

#### Corrections

- Nous → Médias partagés (flou activé) : seul le média ouvert est net ; une fois refermé, il redevient flou, sans attendre le passage en arrière-plan. Ouvrir la galerie ne retire plus le flou de la carte.
- Nous → Médias partagés : refermer un média ouvert depuis la carte revient sur Nous (la galerie ne s'ouvre plus).

## 1.1.17 (versionCode 19)

### Résumé

- Glissez entre les photos d'un album, sautez directement à un message épinglé, nouveaux fonds pour chaque page.
- Notifications plus claires (le pseudo en titre, « Liker » depuis la notification) et aperçu flou dès qu'un média arrive.
- Spotify : barres animées quand l'autre écoute, et sa carte « En ce moment ».

### Détails

#### Nouveautés

- Notification d'un message : l'action « Marquer comme lu » devient « Liker » (cœur sur le dernier message reçu, puis la conversation est lue).
- Noms : partout (conversation, notifications, profil, j'aime, appels, Nous, cycle, médias) seul le pseudo donné au contact s'affiche, jamais le nom qu'il s'est choisi. Helper centralisé `getDisplayName()` (src/chat/displayName.ts).
- Notifications : le pseudo en titre et seulement l'action dans le texte, jamais le nom répété (« vous a envoyé une photo », « a liké votre message », « a essayé de vous appeler », « pense à toi · … », « vous a bloqué »). Le serveur n'envoie que des pushs de données, aucun texte n'y est construit.
- Message épinglé (et citation, recherche) : saut direct au lieu de faire défiler toute la conversation. Seule une fenêtre autour du message est chargée, la pagination repart de là dans les deux sens, puis le message est mis en évidence brièvement. La notification de j'aime est simplifiée en « <pseudo> · a liké votre message » (voir la ligne des notifications).
- Profil → Spotify : la valeur affichée est l'état actuel (« Connecté » / « Non connecté »), et la déconnexion demande une confirmation.
- Accueil → En écoute : carte de lecture avec une pochette plus grande (64 px, image Spotify 300 px) et le titre du morceau en gras blanc, l'artiste dessous.
- Spotify : quand l'autre écoute en ce moment, de petites barres d'égaliseur bougent à côté de son statut (Nous) et sur la carte de lecture. Sa fiche (appui sur sa photo) commence par une carte « En ce moment » : sa position partagée (mini-carte, ville, heure) et la preview de ce qu'il écoute (pochette, titre, artiste).
- Fonds : six nouveaux fonds à grain (Nuit, Rose, Lagune, Braise, Brume, Éclipse, générés par scripts/render-extra-backgrounds.mjs), au choix dans Profil → Fond des conversations (défilement horizontal). Réglages → Apparence → Fond des pages : un choix pour toutes les pages, puis un réglage par page (Nous, Conversations, Pense à toi, dates, cycle, médias, fiche, appel, verrouillage, demandes, profil, réglages) qui l'emporte ; « Par défaut » garde le fond d'origine.
- Visionneuse : plusieurs photos ou vidéos envoyées d'un coup (album) se parcourent en glissant à gauche ou à droite, avec un compteur « 2 / 5 ». Pareil dans la galerie des médias, sur toute la grille.
- Nous → Médias partagés : un appui sur une miniature ouvre directement ce média dans la visionneuse (il s'agrandit depuis sa place) ; en la fermant, on arrive dans la galerie.
- Réglages → Confidentialité → « Flouter les médias récents » (gardé sur le téléphone) : sur Nous, les miniatures des médias partagés sont floutées. Le flou ne part qu'en ouvrant un média (celui-là) ou en affichant toute la galerie, et revient quand l'app passe en arrière-plan.
- Réception d'une photo ou d'une vidéo : plus de bulle autour, seulement la couverture floutée et l'icône du média, en fondu une fois chargée. La mini-preview floue (32 px, déjà envoyée dans l'annonce du fichier, avant les paquets) déclenche maintenant la notification dès son arrivée, et la notification l'affiche en grand (floutée) ; pas de seconde notification à la fin du fichier. Le format du protocole ne change pas.
- Conversation : un message envoyé part du champ de saisie (bord droit et bas alignés) et glisse jusqu'à sa place dans le fil en 420 ms, sur le fil de l'interface, en grossissant de 92 % à 100 % ; repli sur l'entrée habituelle si le fil est défilé loin du bas, respect du réglage « réduire les animations ».

#### Corrections

- Conversation : le bouton « + » ferme le clavier avant d'ouvrir le menu Joindre.
- Calendrier du cycle : en tournant la page, l'ancien mois ne réapparaît plus un instant. Chaque mois garde sa place et sa vue sur le ruban (clé stable, aucun recentrage), la page avance côté interface dans la même image, et deux mois sont pré-dessinés de chaque côté.
- Conversation : la carte de réponse et la saisie montent avec le clavier image par image (useAnimatedKeyboard sur le fil de l'interface, plus de KeyboardAvoidingView), la carte mesure sa hauteur sans nouveau rendu et ne saute plus ; répondre avec le clavier déjà ouvert ne le referme plus.

## 1.1.16 (versionCode 18)

### Résumé

- Spotify : voyez ce que l'autre écoute en ce moment, ou son dernier morceau, sur l'accueil.

### Détails

#### Nouveautés

- Profil → À vous deux → Spotify : chacun connecte son propre compte (connexion sécurisée, les accès restent dans le téléphone).
- Accueil, « Aujourd'hui » : la ligne « En écoute » montre la pochette, le titre et l'artiste, avec « maintenant » ou l'heure d'écoute. Un appui ouvre le morceau dans Spotify.
- Ouvrir Nébula demande à l'autre téléphone ce qu'il écoute, même app fermée : il relit Spotify et répond aussitôt, chiffré. Puis toutes les minutes tant que l'app est ouverte.

## 1.1.15 (versionCode 17)

### Résumé

- Quand l'autre enregistre un vocal, une bulle avec un micro et une onde s'affiche, et « enregistre un vocal… » remplace « écrit… ».

### Détails

#### Nouveautés

- Conversation : pendant que le contact enregistre un vocal (ou le met en pause), une bulle à son nom montre un micro et une petite onde qui bouge, à la place des trois points d'« écrit… ». Elle apparaît et disparaît en fondu.
- En-tête de la conversation, liste des conversations et écran Nous : « enregistre un vocal… » s'affiche à la place de « écrit… ».
- L'état passe seulement par la connexion directe, renvoyé toutes les 3 secondes pendant l'enregistrement. Il s'arrête à l'envoi, à l'abandon ou en quittant la conversation, et s'éteint seul au bout de 6 secondes sans nouvelle. Une version plus ancienne de l'app n'affiche rien.

## 1.1.14 (versionCode 16)

### Résumé

- Le suivi du cycle se met bien à jour sur les deux téléphones, même quand l'autre a l'app fermée.

### Détails

#### Corrections

- Cycle : quand l'autre téléphone n'était pas joignable en direct, la copie du cycle partait par push, limité à 4 Ko. Avec un an de règles, les douleurs et les médicaments de la semaine, elle dépassait souvent, et restait alors en attente jusqu'à une connexion directe : l'autre gardait l'ancienne version (un début de règles décalé, par exemple). Le push emporte maintenant la fin de l'historique qui tient, et le téléphone qui reçoit la complète avec sa propre copie.
- Données de couple (cycle, dates, humeur) : une nouvelle copie remplace celle qui attendait encore dans la file d'envoi. Seule la plus récente part.

## 1.1.13 (versionCode 15)

### Résumé

- Les vocaux arrivent même sans connexion directe, quand l'autre a l'app fermée ou qu'on quitte l'app pendant l'envoi.
- Répondre par un vocal garde la citation du message, comme un texte.
- Une notification de message ne s'efface qu'en ouvrant sa conversation.
- Chaque matin à 8 h : « Comment vas-tu aujourd'hui ? », et les humeurs repartent de zéro.

### Détails

#### Corrections

- Vocaux (et fichiers) par le relais : le téléchargement chez le destinataire est attendu par le réveil en arrière-plan (avant, Android rendormait l'app au milieu et le vocal restait « en réception ») ; chez l'expéditeur, quitter l'app ne coupe plus le dépôt dans le relais (l'app reste éveillée jusqu'au bout, 3 minutes au plus).

#### Nouveautés

- Vocal en réponse : la citation du message part avec le vocal et s'affiche chez les deux.
- Notifications : ouvrir l'app n'efface plus celles d'un message, d'un j'aime ou d'un appel manqué ; elles partent en ouvrant la conversation. Une pensée s'efface en ouvrant Pense à toi.
- Humeur : à 8 h, une notification demande « Comment vas-tu aujourd'hui ? » ; un appui ouvre le choix de l'humeur ; elle reste jusqu'à ce qu'on l'ait choisie. Les humeurs de la veille ne sont plus montrées après 8 h.

## 1.1.12 (versionCode 14)

### Résumé

- La pastille d'un appel réduit se déplace au doigt, et un appui ramène l'appel.
- Les écouteurs Bluetooth n'apparaissent plus deux fois dans les sorties du son.
- Allumer la caméra ne fait plus passer le son sur le haut-parleur.

### Détails

#### Corrections

- Pastille d'appel : ni le glissé ni l'appui n'arrivaient (gestes de gesture-handler par-dessus toute l'app). Elle utilise maintenant le système de toucher de React Native, et passe au-dessus de tout.
- Sorties du son : des écouteurs récents existent deux fois pour Android (Bluetooth classique et LE Audio, même nom) ; une seule ligne par appareil.
- Caméra : l'allumer ne change plus la sortie du son ; écouteur, casque ou haut-parleur restent ce qu'ils étaient.

## 1.1.11 (versionCode 13)

### Résumé

- Ouvrir Nébula efface ses notifications.

### Détails

#### Nouveautés

- À chaque ouverture (ou retour dans l'app), les notifications de Nébula disparaissent : messages, pensées, humeur, rappels déjà affichés, appel manqué, mise à jour. Restent celles d'un travail en cours : fichier reçu, carte téléchargée, message qui finit de partir, appel. Les rappels programmés ne sont pas touchés.

## 1.1.10 (versionCode 12)

### Résumé

- Le dernier emoji d'un message ne disparaît plus de la bulle (Android 15 et plus).

### Détails

#### Corrections

- Emojis : depuis Android 15, une app qui vise l'API 35 ou plus voit le texte calculer sa largeur sur le dessin des caractères, un peu plus large pour les emojis, alors que React Native mesure le texte sur leur avance. À l'affichage, le dernier emoji ne tenait plus sur la ligne et passait dessous, hors de la bulle. Le texte est maintenant dessiné avec exactement la mise en page mesurée (réglage enablePreparedTextLayout de React Native), à partir d'Android 15.

## 1.1.9 (versionCode 11)

### Résumé

- Les emojis s'affichent tous : un message de 3 emojis n'en montre plus 2, dans la conversation comme dans l'aperçu.

### Détails

#### Corrections

- Emojis coupés : Android dessinait certains emojis avec une autre police (EmojiCompat) que celle avec laquelle React Native mesure le texte. Le texte était dessiné plus large que mesuré, et le dernier emoji passait à la ligne, hors de la bulle ou de l'aperçu (bug connu de React Native, #59850 et #57995). EmojiCompat est coupé : mesure et dessin utilisent la même police.

## 1.1.8 (versionCode 10)

### Résumé

- Les confirmations de réception partent tout de suite, même téléphone verrouillé : un message ne reste plus en « Envoi… » alors qu'il est arrivé.
- La connexion directe ne se coupe plus toutes les 16 secondes quand l'un des deux téléphones est en veille.

### Détails

#### Corrections

- Cause trouvée dans les journaux des deux téléphones : écran éteint, React Native arrête ses minuteurs (setTimeout) tant que l'app n'est pas à l'écran. La confirmation de réception, envoyée 300 ms après le message, attendait donc que le téléphone se rallume ; les confirmations arrivaient par paquets de 10 à 20 au déverrouillage. Elles passent maintenant par une attente native Android, qui tourne écran éteint.
- Même correction pour le battement de cœur de la connexion directe (l'autre téléphone coupait la connexion toutes les 16 s), la fin d'envoi après avoir quitté l'app (elle restait bloquée jusqu'à la réouverture), le réveil par push et l'envoi d'un fichier en arrière-plan.

## 1.1.7 (versionCode 9)

### Résumé

- Un message n'affiche plus « ton contact n'a pas de connexion » à tort : sans confirmation, il dit « Envoyé · pas encore reçu ».
- Un message resté sans confirmation repart tout seul au retour dans l'app, puis toutes les 2 minutes.

### Détails

#### Corrections

- Confirmation de réception perdue : elle voyage en priorité normale (1.1.6), et Android la jette quand l'app de l'expéditeur dort. Le message restait alors en attente alors qu'il était arrivé. Maintenant, un texte sans confirmation repart (même paquet chiffré : s'il était déjà arrivé, l'autre téléphone ne notifie rien et renvoie sa confirmation) au retour dans l'app après 45 s, puis toutes les 2 minutes, au plus 4 essais.
- Libellé sous un message en attente : « Envoyé · pas encore reçu par son téléphone » 30 s après l'envoi, au lieu de « ton contact n'a pas de connexion », qui n'était pas forcément vrai. Un renvoi automatique ne fait plus revenir « Envoi… ».

## 1.1.6 (versionCode 8)

### Résumé

- Les messages partent même si on quitte l'app juste après les avoir envoyés.
- Android ne ralentit plus les messages de Nébula : les pushs qui n'affichent rien partent en priorité normale.
- Une carte sur l'accueil prévient quand Android peut endormir Nébula, avec le bouton qui règle le problème.

### Détails

#### Corrections

- Envoi en arrière-plan : avant, tout se coupait dès qu'on quittait l'app ; un message pas encore parti attendait la réouverture (Android 14 et 15 gèlent l'app et lui coupent le réseau quelques secondes après). Maintenant l'envoi se termine, au plus 45 secondes (3 minutes pour un fichier), sous une notification discrète « Envoi à… » qu'Android ne montre que si l'envoi traîne.
- Priorité des pushs : Android 13+ fait passer en priorité normale les pushs d'une app qui en reçoit trop sans notification ; en arrière-plan, un message ralenti ne pouvait alors plus être reçu avant l'ouverture. Les accusés de réception, modifications, suppressions, épingles, curseurs de lecture, profils et dates partent désormais en priorité normale ; messages, pensées, humeur, cycle et réactions restent en priorité haute.
- Accusés de réception : renvoyés deux fois s'ils échouent (le message de l'autre ne reste plus en « Envoi… »).
- Réponse depuis la notification : deux nouveaux essais si le push n'est pas parti.
- Réseau : un message n'attend plus quand Android croit à tort le téléphone sans internet.

#### Nouveautés

- Accueil : carte « Nébula peut s'endormir » (notifications coupées ou batterie optimisée), avec « Autoriser » et, sur Samsung, le réglage des applications jamais en veille.
- Diagnostic : « Rapidité des messages » dit combien de pushs récents Android a ralentis.

## 1.1.5 (versionCode 7)

### Résumé

- Le calendrier du cycle suit le doigt, comme une page qu'on tourne.
- L'onglet Nous : le titre « Aujourd'hui » ne chevauche plus les boutons.
- Retouche : toucher la photo n'ajoute plus de texte (l'outil Texte est là pour ça).

### Détails

#### Corrections

- Calendrier du cycle : les mois voisins sont dessinés de part et d'autre, le glissé se fait sous le doigt, sans saccade ; la grille garde toujours six semaines (la hauteur ne saute plus).
- Onglet Nous : le titre « Aujourd'hui » a sa propre ligne, aligné comme « Médias partagés ».
- Retouche : un toucher sur le média ne crée plus de texte ; toucher un texte existant le modifie toujours, et toucher la photo referme la rangée Ambiance.

## 1.1.4 (versionCode 6)

### Résumé

- Le calendrier du cycle se feuillette au doigt, et chaque jour a sa fiche : douleur, médicaments, humeur.
- Les écrans vides montrent le lys et quoi faire.
- L'onglet Nous repensé : son dernier message, les gestes rapides et la journée en un coup d'œil.
- Appareil photo et retouche redessinés : outils ronds, boutons Enregistrer et Envoyer en bas.
- Les marques heure, date, jour, lieu et batterie ont de vraies polices (serif, sans, écriture à la main).
- Sous le capot : synchronisation du couple réunie, publication en une seule commande.

### Détails

#### Nouveautés

- Calendrier du cycle : glisser vers la gauche ou la droite pour changer de mois.
- Fiche d'un jour : phase, douleur (modifiable par elle pour un jour passé), médicaments pris ce jour-là, humeur notée ce jour-là.
- États vides (Nos dates, stickers, stockage, médicaments) : le lys, une phrase claire et, quand il y en a une, l'action à faire.
- Onglet Nous : dernier message avec un bouton pour répondre, raccourcis (Pense à toi, Appeler, Position, Photo) et la liste « Aujourd'hui » (humeur, cycle, distance, prochaine date).
- Appareil photo : « Pour [prénom] » en haut quand on vient d'une conversation, zoom en pastilles, déclencheur au cœur lilas, onglets Photo / Vidéo en rail.
- Retouche photo et vidéo : en-tête « Retoucher », média aux coins arrondis, outils ronds avec leur nom (la vitesse s'écrit dans son bouton), Enregistrer et Envoyer en bas.
- Ambiance : la rangée des filtres prend la place des boutons du bas (la photo reste visible en entier), vignettes de la photo écrites dans la police de chaque marque, anneau lilas ; toucher encore la marque choisie change de style ; toucher la photo referme la rangée.
- Marques redessinées avec quatre polices embarquées (Instrument Serif, Space Grotesk, Caveat, DM Mono) : trois styles par marque, étiquette en pilule, épingle pour le lieu, écriture penchée.

#### Technique

- Dates, cycle et humeur partagés par un module unique (couple/shared.ts), compatible avec les versions précédentes.
- Workflow « Publier Nébula » : compilation, signature, release et notification en une seule commande.

## 1.1.3 (versionCode 5)

### Résumé

- Nouveau dans le suivi du cycle : noter un médicament pris (paracétamol, ibuprofène, Spasfon…).
- Nébula dit quand elle peut en reprendre et l'en prévient, avec « Je l'ai pris » dans la notification.
- Lui voit les prises, sans pouvoir rien modifier.

### Détails

#### Nouveautés

- Médicaments : un appui note la prise ; la dernière prise de chaque médicament indique l'heure à partir de laquelle en reprendre, d'après le délai minimum de la notice.
- Notification au bon moment, avec le bouton « Je l'ai pris » qui note la nouvelle prise sans ouvrir l'app.
- Les prises sont synchronisées avec l'autre téléphone, en lecture seule.

## 1.1.2 (versionCode 4)

### Résumé

- Glisser la lecture d'un vocal est fluide, et ne fait plus répondre ni défiler.
- Une notification quand elle aime un de tes messages.
- La carte se télécharge même quand tu quittes l'app, et sa barre reste.
- Les feuilles du bas se ferment en tirant la poignée, jusqu'en bas de l'écran.

### Détails

#### Nouveautés

- Notification « X a aimé ton message » (ou « a réagi 😂 ») quand l'app n'est pas ouverte.
- Feuilles du bas : la poignée et le titre se tirent vers le bas pour fermer, partout. Toucher à côté ferme aussi.

#### Corrections

- Vocaux : le glisser de lecture garde la main jusqu'au lâcher, même hors de la bulle, sans répondre ni faire défiler la conversation. Zone tactile plus grande, mouvement fluide.
- Carte : le téléchargement continue en changeant d'onglet ou en quittant l'app (notification de progression), reprend tout seul s'il a été coupé, et la barre reste affichée.
- Fermeture du QR code et des grandes feuilles : l'animation va jusqu'en bas de l'écran.

## 1.1.1 (versionCode 3)

### Résumé

- La position « tant que l'app est ouverte » ne s'arrête plus : elle reprend toute seule quand tu reviens.
- Le cycle s'affiche au bon téléphone, sans rien régler.
- Captures d'écran autorisables, et place réelle de l'app dans Stockage.
- Plein de corrections : boutons, clavier, lien de liaison, visionneuse.

### Détails

#### Nouveautés

- Captures d'écran : interrupteur dans Confidentialité. Une capture bloquée propose de les autoriser (Android 14+). Les médias à vue unique restent toujours protégés.
- Stockage : la place totale de l'app (application, cartes hors ligne, cache), comme dans les réglages d'Android.
- Texte et liens partagés vers Nébula envoyés comme message.

#### Corrections

- Position « tant que l'app est ouverte » : plus de « partage terminé » en quittant l'app. L'autre voit « Nébula fermé · position d'il y a … », et tout reprend au retour. Position remesurée pendant le partage.
- Cycle : sur son téléphone à lui, ni bouton ni calendrier vide tant qu'elle n'a rien noté.
- Lien de liaison en nebula:// (il ouvrait Pear), retrouvé même au milieu d'un message copié.
- Sauvegardes nommées Nebula-….nebula (les anciennes .pear se restaurent toujours).
- Répondre ouvre le clavier à chaque fois. Fond noir derrière la saisie, clavier ouvert.
- Grain des boutons sur toute leur largeur, fond de la page de mise à jour à sa place.
- Visionneuse de photo de profil : la croix et le nom ne réapparaissent plus en fermant.
- Création de sticker au style de Nébula, plus de choix de thème clair.

## 1.1.0 (versionCode 2)

### Résumé

- Nouveau : le suivi du cycle, avec calendrier, prévisions et rappels pour vous deux.
- Vos humeurs et la distance entre vous, directement dans l'onglet Nous.
- Toute la France sur la carte, et le détail des rues autour d'elle quand elle partage sa position.
- Les vocaux reçus app fermée s'écoutent enfin, et Pense à toi n'a plus de limite.

### Détails

#### Nouveautés

- Carte Cycle dans Nous : règles notées même en cours, fin, douleur du jour ; calendrier des phases (règles, fenêtre fertile, ovulation) et prévisions sans fin d'après la moyenne des cycles notés.
- Rappels du cycle : deux jours avant pour vous deux ; pour elle, « Tes règles sont arrivées ? » le jour prévu puis « Elles sont terminées ? » ; pour lui, le jour prévu, quand elles commencent et quand elle a mal.
- Carte Humeur : chacun choisit la sienne, l'autre la voit et reçoit une notification.
- Carte Distance quand sa position est partagée en direct.
- Carte : toute la France hors ligne (villes, villages, routes), et le détail rue par rue ajouté tout seul autour de sa position.
- Pense à toi : plus de plafond ; la notification dit combien de fois aujourd'hui et à quelle heure la dernière, et ouvre l'écran Pense à toi.
- Partage vers Nébula de tous les fichiers, depuis la Galerie Samsung comme ailleurs.

#### Corrections

- Un vocal envoyé pendant qu'on n'était pas sur l'app restait « proposé » et s'affichait comme un lecteur vide : il se télécharge maintenant tout seul.
- La reprise d'un fichier interrompu pouvait le rendre illisible ; les téléchargements coupés reprennent à l'ouverture.
- Le lys est centré quand vos deux pouces sont posés.

#### Technique

- Données du cycle et des humeurs chiffrées de bout en bout et synchronisées comme Nos dates (la plus récente gagne).
- Couleurs du cycle dans le thème (fixed.cycle), icônes au trait au lieu d'émojis.

## 1.0.0 (versionCode 1)

### Résumé

- Nébula, rien que pour vous deux : l'onglet Nous, la carte et le profil.
- Pense à toi, pouce contre pouce et vos dates, synchronisés entre vos deux téléphones.
- Les fonds violets à grain, le lys et la barre en verre flouté en direct.

### Détails

#### Nouveautés

- Onglets Nous (le lys), Carte et Profil, aux icônes animées, dans une barre au flou natif en direct.
- Onglet Nous : sa photo et son état, la conversation, Pense à toi, le compte à rebours, les médias partagés.
- Pense à toi et pouce contre pouce ; Nos dates avec compte à rebours et calendrier, synchronisées.
- Prise en main sur mesure, liaison à une seule personne, verrou par empreinte avec le lys.
- Écrans Médias, conversation, carte, profil et réglages d'après les planches Elvira.

#### Technique

- Base de Pear 1.9.1 (connexion directe, chiffrement de bout en bout, même projet Firebase).
