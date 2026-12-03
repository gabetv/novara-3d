# NOVARA 3D - DECISIONS
- 2026-12-01 : l'utilisateur trouve la v1 (HTML, minuteries) trop proche d'OGame -> passage a une strategie temps reel 3D (choix utilisateur).
- three.js r160 via importmap jsDelivr, modules ES, pas de build. Serveur local (tools/serve.js) car les modules ES ne marchent pas en file://.
- Sim pure JS (pas de three) a pas fixe 1/30 s, rendu interpole. Un seul proprietaire pour lumiere/tonemap/bloom : render/scene.js.
- Pas d'energie, pas d'arbre de recherche en v1 (coupes pour tenir le perimetre). Victoire = eliminer les 3 IA.
- Chaque fonctionnalite = interrupteur dans src/config.js (FEATURES).
- La v1 HTML reste dans game/ (non supprimee).
- Critique tour 1 : sujets trop petits -> monde re-echelonne (MAP orbitMin 170 / orbitMax 980, planetes r 20-28 / gazeuses 36-44, soleil 46), RENDER.shipScale 1.8, portees x1,4, vitesses x1,3, aggro 170.
- Equilibrage : grace IA 900/540/300 s (facile/normal/difficile) ; planetes-meres : tourelle niv.2 + dome niv.1.
- Dome bouclier : quasi invisible de face, lignes hex + halo au bord (sinon il masque la planete).
- Anneau du chantier orbital : fin et intensite 0,75 (sinon le bloom noie la planete).
- Critique tour 2 -> lueur des vaisseaux 2,5 -> 1,15, anneaux de selection non additifs ; tir plus longs/epais, vitesse 260.
- Critique tour 3 -> couleurs des tirs gardent la teinte de faction (x1,5 au lieu de x3), explosions orange compactes, anneau de choc fin.
- Critique tour 4 -> une seule barre fine (largeur du vaisseau), seulement si endommage.
- Critique tour 5 (plafond) -> arret de la boucle visuelle ; defauts restants listes dans STATUS.md.
- Tests economy : fixture remise a l'ancienne disposition de la planete-mere ; ordre de ralliement compare type+point seulement.
- 2026-12-01 (demande utilisateur) : priorite a l'« effet whaou » en jeu (passe WOW.md, 7 agents). Variantes de vaisseaux + mode histoire reportes apres.
- 2026-12-01 (demande utilisateur) : CONTROLE QUALITE FINAL = vaisseaux et technologie au niveau d'une capture de la serie Stargate Atlantis (realisme CGI : coques metal PBR avec reflets, placage, hublots/feux, plumes de reacteur, armes a energie credibles, sens de l'echelle). On vise le NIVEAU de rendu, sans reproduire les designs de la serie (droits). Critiques : barre decrite en mots, pas d'images de la serie.
- 2026-12-02 (demande utilisateur) : jeu en FRANCAIS et ANGLAIS + voix en francais. Noyau src/core/i18n.js (t, tr, addStrings, setLang, voiceLocale ; localStorage 'novara3d_lang', detection navigateur, francais par defaut). Passe de traduction dediee APRES la passe d'implication (pour ne pas casser les 9 agents en cours). Voix d'AEON : speechSynthesis fr-FR (en-US en anglais), option dans le HUD.
- 2026-12-02 (demande utilisateur) : boucles de jeu facon Stanley Parable -> mode histoire « Cycles d'AEON » (ENGAGE.md §8), contenu 100 % original.
- 2026-12-02 : passe TRADUCTION faite (5 agents, contrat I18N.md). Donnees data.js = getters traduits ; textes emis par la sim figes a l'emission ; HUD retraduit a chaud (bus 'lang', data-i18n). Node/tests = toujours francais. Selecteur Francais/English dans le menu. Voix d'AEON : voiceLocale() + voix « Natural/Online/Google » preferees.
- 2026-12-02 : panneau « Ordre d'AEON » place en tete de la colonne droite (il recouvrait le panneau planete) ; re-attache a chaque rendu (renderRight reecrit la colonne).
- 2026-12-02 (demande utilisateur) : refonte forme + texture des vaisseaux. src/render/shipModels.js (lead) : coques en loft a sections octogonales chanfreinees, greebles qui suivent la coque, ceintures, hangars, cloches moteur. 4 styles de faction x 4 classes = 16 modeles = les VARIANTES de vaisseaux demandees au debut. Shader de coque v2 : acier neutre legerement teinte, couleur de faction seulement sur les pieces d'accent, plaques decalees avec joints en relief (bump) et inclinaison par plaque, AO de contact, rangees de hublots clairsemees, detail qui s'efface de loin (pas de scintillement). Showroom : tools/ships.html (+ SR.save -> tools/shots/ via POST /__shot du serveur local).
- 2026-12-02 (« Continue » apres la question eclairage) : passe ECLAIRAGE des vaisseaux. (1) Ombres du soleil : une passe de profondeur orthographique (2048², calque 7, coques seulement + corps des planetes), visee depuis le soleil sur la zone regardee, recalee au texel ; PCF 3x3 dans le shader de coque. (2) Lumiere cle : le soleil est dans le plan orbital (lumiere rasante, ponts jamais eclaires vus du dessus) -> pour les coques, la direction du soleil est relevee de 35° (RENDER.shipKeyElev) et remplace le terme direct du PointLight ; les ombres suivent la meme direction. (3) AO volumetrique cuite au chargement par modele (voxels ~88, remplissage exterieur, flou 2 et 6 cellules, texture 3D RG). Interrupteurs FEATURES.shipShadows / shipAO ; URL ?shadows=0 / ?ao=0 (jeu), ?sh=0 / ?ao=0 / ?dbg=1|2 (showroom). Cout mesure (pane cache, 400 vaisseaux, boucle synchrone) : 15,3 vs 15,1 ms/image.
- Critiques vaisseaux tours 6-7 : ailes Vael pleines + nacelle moteur, cloches plus grosses (Orion, Vael), bras/pylones en plaques (helper wing()), peinture sans taches, plaques moins contrastees, hublots en rangees de ponts, verrieres et bandeaux de passerelle en verre reflechissant (nvs.z = 2), fut ronds (>= 10 pans), moins de lumiere d'appoint sur la coque (ombres lisibles). Plan heros = soleil rasant 3/4 arriere. Tour 7 : 5,5/10, NON -> plafond depasse, arret de la boucle vaisseaux.
- 2026-12-02 (demande utilisateur) : BATIMENTS refaits avec le kit des vaisseaux (shipModels.buildStructure : extracteur de minerai, synthetiseur de cristal, plateforme de deuterium, bunker + tete de tourelle) et le materiau de coque (variante NV_GROUND : pas de soleil cote nuit). Un Mesh par batiment, geometrie/materiau partages par type x proprietaire ; reconstruit aussi au changement de proprietaire. Assise au point le plus bas des 4 coins (plus de dalle qui flotte). Chantier orbital et dome inchanges.
- 2026-12-02 (retour joueur : « effets difficiles à lire, fond étoilé pas beau, interface compliquée ») : passe LISIBILITÉ.
  - Fond (scene.js) : espace quasi noir, bande galactique douce et désaturée avec filaments de poussière, 2 nuages de nébuleuse faibles et localisés (au lieu d'une nébuleuse saturée partout) ; luminance plafonnée à 0,09. Étoiles : 10 600 points fins, denses le long de la bande, couleurs de température, presque sans scintillement ; 5 étoiles à aigrettes courtes.
  - Lisibilité : fantômes de lens flare (hexagones, anneaux) supprimés ; planète géante de fond désaturée ; orbites en guides discrets (neutres presque gris) ; anneau de propriétaire plus fin et fixe ; dôme bouclier réduit à un liseré au bord (s'allume quand il est touché) ; anneau du chantier orbital 3x plus fin ; géantes gazeuses moins saturées, anneaux moins éblouissants ; saturation globale 1,25 -> 1,1 ; bloom 0,9 -> 0,7 ; explosions et impacts plus petits ; chevrons de rang seulement de près (< 220).
  - Vaisseaux empilés : les modèles sont dessinés ~4x leur rayon de simulation -> espacement (formations + séparation) x2,2 (SEP_K dans units.js), voisinage de grille porté à 3 cellules. Tests verts.
  - Interface (agent UI, hud.js/hud.css) : liste « Planètes » (mes planètes par défaut, « Tout afficher (12) »), check-list « Premiers pas » en 4 étapes qui se cochent seules (vérifiée de bout en bout), pouvoirs en dock d'icônes en bas à gauche (infobulles), barre de flotte seulement quand des vaisseaux sont sélectionnés, barre du haut plus contrastée, conseils complets dans l'aide F1.
- 2026-12-02 (« Oui commence ») : passe PLANÈTE NATALE + DÉBUT DE PARTIE.
  - Planète : anneau de propriétaire caché quand la planète est sélectionnée (un seul cercle) ; nœuds du chantier petits et faibles ; dôme = liseré lisse sans motif, les hexagones n'apparaissent qu'à l'impact (ils formaient des traits lumineux au bord) ; océan moins brillant (rugosité 0,42).
  - Astéroïdes gris-brun sombres, éclats sans bloom ; géantes gazeuses désaturées (50 %) ; rayon lourd non surexposé (1,4/1,7 -> 0,9/1,15).
  - Un seul guide à la fois : le HUD pose w.onboarding pendant la check-list, events.js retarde le 1er objectif (4 min max). Vérifié en jeu : check-list -> objectif.
  - Pouvoirs : libellé court sous chaque icône (FR/EN, hud.pw.short.*). Pulsation CSS sur le contrôle de l'étape en cours (ma planète dans la liste, bouton flotte). Titre du panneau planète sur 2 lignes au besoin (plus tronqué).
  - Critique : 7/10, NON (restent : l'objectif n'indique pas où agir, marquage d'équipe trop faible de loin, panneau planète chargé et coupé en bas, ceinture d'astéroïdes envahissante près de la planète natale).
- 2026-12-02 (« Oui commence ») : passe OBJECTIF LISIBLE.
  - 1er objectif = capturer le monde indépendant le plus proche (au lieu de « détruire 3 vaisseaux » : pendant la période de grâce des IA il n'y a aucun ennemi à portée, l'objectif échouait presque toujours). Test events mis à jour en conséquence.
  - Marqueur d'objectif (HUD) : étiquette dorée sur la cible (planète, ennemis les plus proches, ou ma planète pour « construire »), au bord de l'écran avec une flèche quand elle est hors champ (zone sûre hors panneaux), clic = caméra sur la cible ; anneau doré pulsant sur la carte tactique. Caché pendant les « Premiers pas ».
  - Cercle d'équipe : taille minimale ~1,1 % de la distance caméra (lisible dézoomé). Panneau planète compacté (tout tient en 1600x900, production comprise). Anneau de sélection allégé. Ceinture d'astéroïdes placée dans le plus grand écart entre deux orbites (elle traversait l'orbite de la planète natale).

## Mobile = paysage uniquement (2026-12-02)
Retour joueur : « menus injouables sur mobile ». Le téléphone se joue à l'horizontale : en portrait, écran plein
« Tournez votre téléphone » et simulation en pause (main.js `portraitLocked`). Lancer une partie demande le plein
écran + verrouillage paysage (Android Chrome ; iOS l'ignore, l'écran de rotation prend le relais). Menu en deux
colonnes sans défilement (844x390 et 740x340 vérifiés en émulation). Panneau planète = volet à droite, pouvoirs centrés en bas.

## Tutoriel guidé + tout se ferme (2026-12-02)
Retour joueur : « menus qui se chevauchent, durs à fermer, boîtes de dialogue impossibles à fermer, il faut un vrai tuto ».
- `src/ui/tutorial.js` (interrupteur `FEATURES.tutorial`) remplace la liste « Premiers pas » : 10 étapes, une carte à la
  fois + projecteur sur l'élément ou la planète à toucher, partie en pause, étapes d'action validées automatiquement,
  « Passer le tutoriel » toujours visible, rejouable depuis l'aide (?). Une seule fois par navigateur (`novara.tuto.done`).
- Pendant le tutoriel : colonne gauche, ordre d'ÆON, événements, sous-titres, alertes masqués.
- Fermeture : décision (événement) réductible en pastille, ordre d'ÆON et objectif repliables, sous-titres d'ÆON passés
  au toucher, toasts fermés au toucher, aide/fins fermées en touchant le fond, Échap ferme la fenêtre du dessus.
- Mobile : liste de construction en fenêtre à droite, barre de flotte réduite à une bande, cibles de fermeture 38 px.

## Mode simple par défaut (2026-12-02)
Retour joueur : « compliqué à prendre en main » — trop d'infos, commandes difficiles, on ne sait pas quoi faire.
- `src/ui/simple.js` (case « Mode simple » au menu, activée par défaut, `novara.simple`) : toucher une planète ouvre
  une fiche à gros boutons. Sa planète : Économie (mine choisie automatiquement), Flotte (meilleur vaisseau payable, ×5),
  Défense. Autre planète : « Attaquer avec toute la flotte » + chances en clair (bonnes / serrées / faibles). Plus besoin
  de sélectionner la flotte. « Détails » ouvre l'ancienne fiche complète.
- Bandeau « Prochaine action » toujours visible : défendre si attaqué > attaquer si les chances sont bonnes >
  économie tant que le revenu est faible > produire. Un toucher exécute. En le suivant seul, on capture, on développe, on produit.
- Interface réduite : pas de barre de flotte, de liste des planètes, de fil des combats, de ×4, de revenus détaillés.
  Pouvoirs débloqués à la première capture (ou 6 min).
- Tutoriel simple en 7 étapes (au lieu de 10).
- Équilibrage : les 4 chasseurs de départ perdaient contre une seule tourelle, et l'IA visait la même planète
  (première capture 6/24 en simulation). La première cible (`world.firstTargetId`) est maintenant un avant-poste
  indépendant sans défense, qui n'est la cible de départ d'aucune IA, et que l'IA laisse au joueur pendant 300 s
  (24/24 captures en simulation, 8 graines × 3 difficultés).

## Passe « wow » caméra et couleurs (2026-12-02)
Retour joueur : « on perd le wow, c'est dézoomé, certaines couleurs saturées masquent l'action ».
- Caméra : plus on zoome, plus la vue s'aplatit (jusqu'à −22°, plancher 22°) : batailles de profil, plan stratégique en dézoomant.
  Cadrages planète ×9 rayons → ×5,5–6. Mode simple : « Attaquer » et « Voir » font suivre le vaisseau de tête à 120 u,
  caméra placée côté soleil (lumière dans le dos, plus de contre-jour qui blanchissait la cible).
- Couleurs : orbites qui s'effacent en zoomant (opacité 0,12 près → 1 en vue système), géantes gazeuses moins contrastées
  et moins saturées (36 %), repère d'objectif masqué pendant la caméra d'action, carte objectif plus fine sur téléphone.

## Rythme, moments forts, appli installable (2026-12-02)
- Victoire par domination : 2/3 des planètes (`SIM.domination`, 8 sur 12) ; une IA qui y arrive gagne. Compteur « 2/8 » dans la barre.
- Gestion auto (bouton « Auto », activé par défaut en mode simple, `novara.auto`) : chaque planète construit selon la
  ressource la plus rare (ratio visé métal 4 : cristal 2 : deutérium 1), défend si menacée, le chantier monte de niveau
  avec le temps, file de vaisseaux entretenue ; chantiers sur les mondes capturés quand on est riche. Le bandeau
  n'indique plus alors que les attaques (cible la plus prenable parmi les 4 plus proches).
- Mesure (4 graines, en ne touchant que le bandeau) : avant = 2 à 3 planètes en 20 min dans le pire cas ;
  après = victoire en 15,6 à 17,5 min, 3 planètes dès ~1,5 min. Les deux mondes indépendants suivants n'ont plus
  qu'une tourelle niv. 1 (difficulté progressive).
- Moments forts : capture = ralenti + caméra qui plonge côté soleil + vibration ; croiseur détruit près de la caméra =
  secousse + court ralenti ; planète attaquée = pulsation rouge aux bords ; messages en double supprimés, un seul message
  à la fois sur téléphone, messages masqués pendant les bannières.
- Appli : manifest.webmanifest (plein écran, paysage), icônes générées (`node tools/make-icons.mjs`), sw.js (réseau
  d'abord, cache hors-ligne ; jamais sur le serveur local sauf ?sw=1), bouton « Installer l'appli » (Android/ordinateur)
  ou consigne Partager → écran d'accueil (iPhone). FPS affichables depuis l'aide (?).

## Équilibrage flotte + sous-menu Auto (2026-12-02)
Retour joueur : « dur de faire de la flotte, pas assez de cristal, la frappe détruit beaucoup d'unités ; plus de
vaisseaux dans les chantiers ; un mode auto avec un sous-menu ».
- Frappe orbitale contre les vaisseaux : 38 % de (coque + bouclier max) + 45 au centre (moitié au bord) au lieu de 900
  plats qui effaçaient chasseurs, intercepteurs et croiseurs d'un coup ; inchangée contre les planètes. IA : un pouvoir
  toutes les 60 s (au lieu de 25), aucun pendant les 4 premières minutes (au lieu de 1 min 30).
- Cristal : synthétiseur 1,3 → 1,7/s par niveau ; coûts en cristal réduits (chasseur 15→12, intercepteur 45→32,
  croiseur 130→95, destroyer 420→300, tourelle 80→60) ; temps de production −17 à −22 %.
- Chantiers du joueur : plusieurs vaisseaux en parallèle (1 + niveau du chantier : 2 au niv. 1, 5 au niv. 4), file de
  10 au lieu de 5, bâtiments et vaisseaux n'attendent plus l'un l'autre. Les IA gardent 1 vaisseau à la fois
  (mesuré : avec les voies parallèles pour tous, les IA écrasaient le joueur, défaite par domination à 15,8 min).
- Sous-menu Auto (bouton Auto) : interrupteur général, Économie, Défense, Production (avec le type préféré : le
  meilleur / chasseur / intercepteur / croiseur / destroyer), Flotte automatique (attaque quand les chances sont
  bonnes, défend les planètes attaquées). Réglages gardés (`novara.autoCfg`).
- Mesure (4 graines, en ne touchant que le bandeau) : victoire 4/4 en 4,3 / 14,6 / 16,2 / 17,7 min, flottes de 50 à 80.

## Nouveaux vaisseaux + refonte des pouvoirs (2026-12-02)
Retour joueur : « nouveaux types de vaisseaux ; seuls Frappe et Soin sont intéressants ».
- 3 classes (données `src/data.js`, modèles originaux × 4 styles dans `shipModels.js`) :
  Bombardier (chantier 2) : 3× contre planètes, faible contre vaisseaux. Frégate de soutien (chantier 3) : répare
  en continu 4 alliés à 100 u (1,5 %/s, rayons verts). Cuirassé (chantier 5) : 7000 coque, rayon 240 à 170 u, canon principal.
- Pouvoirs actifs (`ACTIVE_POWERS`) : Frappe, Stase (fige 5 s, +20 % dégâts subis), Renforts (escadrille en
  hyperespace près de vos planètes/vaisseaux, plus forte avec le temps), Réparer, Sabotage (dôme et tourelles coupés
  12 s, −35 % tourelles). Bouclier, Saut et Surcharge restent dans le code (interrupteur) mais ne sont plus proposés.
- IA : utilise stase (groupes au contact), sabotage (planète qu'elle assiège), renforts (planète menacée) ; ne produit
  le cuirassé qu'après 16 min et peu de frégates. Gestion Auto « le meilleur » = flotte équilibrée (1 frégate / 7,
  1 bombardier / 5), chantier monté jusqu'au niveau 5.
- Plafond de flotte `ECON.popCap` = 90 vaisseaux par faction (vivants + en file) : sans lui, la gestion auto montait à
  200 vaisseaux (illisible, trop lourd pour un téléphone). La gestion auto économise pour monter le chantier (sinon
  jamais de croiseurs), et l'IA fait tourner ses pouvoirs (avant : uniquement Frappe et Réparer).
- Mesure (4 graines, en ne touchant que le bandeau) : victoire 4/4 en 11,0 / 11,4 / 11,6 / 14,0 min ; flotte finale
  mixte (croiseurs, intercepteurs, bombardiers, frégates) ; l'IA a utilisé Frappe, Stase, Renforts, Réparer.

## Pilotage accessible + passe graphique (2026-12-02)
- Pilotage : bouton « Piloter » toujours visible (au-dessus de la carte) ; sans sélection, on prend le vaisseau le plus
  puissant. Sur téléphone : manette virtuelle (avancer/tourner), TIR (maintenu), capacité, BOOST, bouton Quitter ;
  visée automatique élargie (cône ×2,4) ; les commandes stratégiques sont coupées pendant le pilotage. Repère d'objectif,
  bandeau et barre de vie du vaisseau piloté masqués dans le cockpit.
- Critique neuf (r1, verdict non) : 1 vaisseaux « plastique peint », 2 lumière frontale / planète délavée, 3 bataille
  peu spectaculaire, 4 bloom solaire en vue système, 5 arcs et astéroïdes devant le sujet.
  Corrigé : (1) environnement de reflets « studio spatial » (ciel sombre, bande chaude d'horizon, bande froide, deux
  boîtes de lumière ; ?env=room = ancien) au lieu du RoomEnvironment gris, métal 0,7 / rugosité 0,4-0,5 ; (2) albédo
  des planètes ×0,8, côté nuit plus sombre, caméras placées à ~65° du soleil (terminateur visible) au lieu de ~30°.
- Critique neuf r2 (verdict non) : (1) partiel (reflets visibles en orbite, bombardier encore « jouet » en pilotage),
  (2) partiel (jour/nuit visibles, côté jour d'Icebound encore très clair). Restant : formes simples des petits vaisseaux
  vus de près, astéroïdes devant la bataille, dôme/atmosphère « bulle », arcs épais. Corrigé ensuite : astéroïdes qui
  rétrécissent près de la caméra (shader, distance liée au zoom), anneau de propriété plus fin et plus discret de près,
  dôme 2× plus discret. Non corrigé : détail géométrique des petits vaisseaux, côté jour des planètes glacées.
- Passe rapprochée (petits vaisseaux) : chasseur, intercepteur et bombardier Novara détaillés (plaques, prises d'air,
  missiles, antennes, bandes lumineuses), feux de navigation sur toutes les classes (bout d'aile auto pour les autres
  styles), réacteurs visibles au ralenti, lueur de bord froide sur les coques, pas de chapelet de points derrière le
  vaisseau piloté, nuages moins opaques, océans moins brillants, atmosphère plus fine.
- Critique neuf r3 (verdict non) : vaisseaux « partiel » (formes crédibles, feux, réacteur ; surfaces encore nues de
  près), planète océan « toujours là » (bille de verre : océan uni + facettes claires, reflet en tache). À traiter :
  rendu des océans (couleur par face, terres plus lisibles), détail de surface des coques en gros plan.
- Retour joueur : « le vaisseau du début n'est pas beau, sur mobile je n'arrive pas à le contrôler ».
  Chasseur Novara redessiné (nez blindé, verrière surélevée, deux nacelles réacteur, ailes en flèche épaisses avec
  plaque et bord d'attaque peint, canons en bout d'aile, canards, deux dérives inclinées, missiles).
  Pilotage tactile : le vaisseau avance seul (croisière 70 %), manette flottante n'importe où sur la moitié gauche
  (vers le bas = freiner), tir automatique sur la cible verrouillée, mode tactile activé sur tout appareil tactile ou
  au premier toucher (plus seulement si body.mobile). Vérifié en émulation : avance seule, tourne au pouce.
- Retour joueur : « ajouter un haut/bas, un vrai effet de vitesse, les tirs ne marchent pas ».
  Cause du tir : le vaisseau piloté ne tirait que si un ennemi était déjà à portée (68 u) et devant ; sinon rien.
  Maintenant tir libre droit devant à chaque coup (portée ×1,5), qui touche le premier vaisseau ou la première planète
  ennemie sur la ligne de tir. Haut/bas : Espace / C (ou Page haut/bas) au clavier, pouce haut/bas sur téléphone
  (±160 u d'altitude, gardée au relâchement, retour au plan après le pilotage), affichage ALT. Vitesse : vaisseau piloté
  ×1,6, boost ×2,2 ; traînées de poussière qui défilent (140 segments additifs, longueur et opacité selon la vitesse),
  champ de vision qui s'ouvre (+14°) et caméra qui recule avec la vitesse. Vérifié en émulation : montée +117,
  5 tirs en 2,5 s sans cible, traînées visibles.
- Capture du joueur sur un vrai téléphone (Brave, ~780×350 px utiles) : écran surchargé. Passe « allègement » :
  barre « Puissance de flotte » retirée sur téléphone, objectif replié par défaut (titre + minuterie), ordre d'ÆON en
  pastille à droite, sous-titres d'ÆON entre les colonnes, barre des pouvoirs compacte (boutons 44×40), carte 106 px,
  bouton Piloter rond, barre du haut plus basse sous 380 px de haut, messages « bâtiment terminé » de la gestion Auto
  masqués. Vérifié en émulation 780×350 (escarmouche et histoire).

## Exploration + gestion visuelle (2026-12-02)
Retour joueur : « la gestion de la planète n'est pas visuelle, ni l'exploration ; on voit peu de vaisseaux, d'artefacts ;
les astéroïdes n'ont pas de collision ».
- `src/sim/explore.js` : 34 gros astéroïdes solides dans la ceinture (w.rocks) — les vaisseaux les contournent en
  glissant (2D), le vaisseau piloté rebondit en 3D et prend des dégâts au-delà d'une vitesse d'impact (étincelles,
  secousse). Artefacts (w.relics) : caches (ressources), épaves (2-3 vaisseaux réparés), balises (+60 énergie), 5 au
  départ, un nouveau toutes les ~2 min (max 6), ramassés par le premier vaisseau à 28 u (IA comprises). Flux rng propre.
  Rendu `src/render/explore.js` : roches bosselées, cristaux or/cyan ou épave sombre, anneau et faisceau de lumière
  visibles de loin, losanges sur la carte, éclat de lumière à la récupération. Bandeau : « Exploration : … repérée près
  de X → Envoyer » (le vaisseau le plus rapide y va, caméra qui le suit). Tests : tests/explore.test.mjs.
- Gestion visible : ouvrir sa planète rapproche la caméra de la surface ; étiquettes flottantes au-dessus de chaque
  bâtiment (icône + niveau, masquées de l'autre côté, sous la barre et sous la fiche) ; chantier = hologramme filaire
  cyan qui monte avec l'avancement + faisceau ; bâtiment terminé = rebond d'apparition.

## Correctifs fin de partie + flotte automatique (2026-12-02)
- Capture du joueur : fin « Icare » (mode histoire) avec le texte « Vous n'avez plus aucune planète » alors qu'il en
  avait 6, et HUD de jeu (bandeau, pouvoirs, repère) par-dessus l'écran de fin. Cause : la fin secrète Icare se
  déclenchait après 2 s à moins de 80 du soleil en pilotage — facile depuis la vitesse/altitude ajoutées. Maintenant
  5 s, distance en 3D (passer au-dessus n'est pas s'y jeter), alarme à chaque approche. Écran de fin : le texte
  générique n'apparaît plus quand une fin d'histoire a son propre texte ; tout le HUD de partie est masqué ; carte de
  fin compacte sur téléphone (stats sur 2 colonnes). Vérifié en émulation 780×350.
- « Le mode auto protège la base et ne va pas attaquer » : la flotte automatique envoyait toute la flotte défendre à
  chaque menace. Maintenant chaque planète menacée reçoit seulement les vaisseaux nécessaires (les plus proches,
  jusqu'à 1,6× la puissance ennemie autour), et le reste attaque. Mesure sans aucun clic (Auto + Flotte auto) : graine 7
  victoire en 9,2 min ; graine 99 bloquée à 3 planètes en 18 min (à suivre).

## Événements, recherche, finitions (2026-12-02)
- `src/sim/happenings.js` (interrupteur `FEATURES.happenings`) : toutes les 2,5–3,5 min après 4 min — raid (une IA
  sort de l'hyperespace en bord de système, vise une planète du joueur ou, une fois sur deux, d'un autre empire ;
  3 + t/150 vaisseaux, max 10), vaisseau-mère (après 8 min : cuirassé ×3 coque, dessiné ×1,5, escorte, vagues de
  chasseurs à 66 % et 33 %, prime à la destruction, barre de boss), comète (traverse le système, brûle les vaisseaux,
  laisse 3 caches), tempête solaire (20 s sans boucliers ni régénération, puis +40 énergie). Bannières, flash
  d'arrivée, ralenti à la mort du vaisseau-mère, voile orange pendant la tempête, marqueurs sur la carte.
- `src/sim/tech.js` + `src/ui/research.js` : 6 technologies × 3 niveaux (armement, blindage, boucliers, propulsion,
  commandement, industrie), une recherche à la fois ; le blindage et les boucliers améliorent aussi la flotte en vol ;
  la propulsion allonge visiblement les panaches. Bouton fiole dans la barre (avec progression). L'IA recherche aussi.
  Gestion Auto : interrupteur « Recherche », prioritaire dès que la recherche la moins chère est payable.
- Finitions : océans à facettes (couleur par face, plus de « bille de verre ») ; flotte auto qui bloquait à ~9 vaisseaux
  (épargne illimitée pour le chantier → bornée à 40 s et seulement si à moitié financée) ; décisions repliées par
  défaut sur téléphone ; bannières sur une ligne sur téléphone.
- Mesure sans aucun clic (Auto + Flotte auto) : graine 7 victoire 19,4 min, 123 victoire 15,5 min ; 99 défaite avant
  que les raids visent aussi les IA (re-mesuré ci-dessous).
  Après correctif (raids sur tous les empires) : graine 99 ne perd plus (4 planètes, 54 vaisseaux à 20 min), graine 42 victoire 4,5 min.

## 2026-12-02 — Exploration : carte réduite au départ, planètes à découvrir (demande : « grosse maj sur les planètes avec exploration, réduire la taille de la carte en début de partie »)
- `src/sim/fog.js` (interrupteur `FEATURES.fogOfWar`) : grille 96×96 sur ±1400. Au départ seule une poche de 400 autour
  de Novara Prime (+ la première cible) est cartographiée ; vision : monde natal 380, autres planètes 270, vaisseaux
  165 (215 pour les rapides). Ce qui est vu reste cartographié ; une planète vue est découverte pour toujours.
  Les vaisseaux ennemis hors de vue sont cachés (`s.hid`), leurs tirs et explosions aussi (effets et sons).
  Les IA ne sont pas limitées par le brouillard (choix : garder leur rythme et l'équilibrage existant).
- Caméra : ne sort pas de la zone cartographiée (cercle englobant + 200) et le recul maximal suit sa taille
  (2,3 × rayon, min 650) : la carte « grandit » en explorant.
- `src/sim/traits.js` : 78 % des mondes indépendants cachent une particularité révélée à la découverte : gisements de
  cristal (+60 % cristal), filons riches (+50 % métal), geysers de deutérium (+0,8/s), ruines anciennes (un niveau de
  technologie gratuit à la capture), chantier abandonné (3 vaisseaux à la capture), lune fortifiée (défenses +40 %),
  faune géante (capture 40 % plus lente, revenus +25 %). La première cible a toujours des filons riches.
  Chaque particularité se voit sur la planète (cristaux, éclats de minerai, geysers, taches bioluminescentes, cercle de
  piliers, carcasse orbitale, lune armée).
- Rendu `src/render/fog.js` : voile de poussière sombre sous le plan orbital, frontière cyan animée, soleil jamais voilé ;
  signal « ? » pulsant sur chaque planète inconnue (taille minimale à l'écran). Carte tactique : zone explorée
  éclaircie, « ? », pourcentage exploré.
- Interface : fiche « Signal inconnu » avec un bouton Explorer (le vaisseau rapide le plus proche y va, caméra embarquée) ;
  conseiller « Un signal inconnu près de X » ; flotte automatique : un éclaireur garde toujours un signal en cours.
  Bannière « Planète découverte » avec la particularité ; ligne colorée de particularité dans les fiches.
- Mesure sans clic (Auto + Flotte auto) : graine 42 victoire 14,5 min (avant 4,5), 7 victoire 15,6 min (avant 19,4),
  123 victoire 13,2 min (avant 15,5), 99 victoire 7,8 min (avant : pas de victoire à 20 min).
- Critiques du voile (2 tours, plafond d'une petite pièce atteint) : tour 1 NON (trou noir à liseré de 2 px, planètes
  coupées, « ? » trop petits) → voile en poussière texturée, frontière floutée (~150 u), trous autour des planètes
  connues, « ? » à taille minimale à l'écran. Tour 2 NON (connu/inconnu encore trop proches, « ? » petits sur téléphone,
  aucun repère hors écran) → voile plus dense et plus clair que l'espace vide, « ? » agrandis, flèche « ? » au bord de
  l'écran vers le signal inconnu le plus proche, zone explorée plus visible sur la carte tactique. Ce dernier état n'a
  pas été revu par un critique.

## 2026-12-02 — La Nuée, ennemi commun auto-réplicant (demande : « un ennemi commun réplicateur »)
- Création originale (pas les réplicateurs de Stargate) : machines en plaques noires « chitineuses » à cœur vert acide.
  `src/sim/swarm.js` (interrupteur `FEATURES.swarm`, coupé aussi par `FEATURES.happenings = false`). Propriétaire
  -2 : hostile à tout le monde, ne capture jamais de planète, ne compte pas dans la victoire.
- Réveil entre 6 min 40 et 8 min 20 : un nid (coque 24 000, bouclier 3 000) dans la ceinture, le plus loin possible des
  mondes natals, avec 10 machines ; la zone est révélée dans le brouillard.
- Réplication : chaque vaisseau détruit par la Nuée renaît en drone (tisseur si c'était un gros vaisseau).
  Assimilation : 3 machines en orbite d'un monde sans tourelle dévorent un niveau de bâtiment toutes les ~6 s, chaque
  bouchée donne 2 drones. Production du nid : toutes les 8 s → 3 s, plafond 20 → 50 machines.
- Nid détruit : les machines s'éteignent en ~14 s ; prime au tueur (+1000 métal, +700 cristal, et pour le joueur un
  niveau de technologie gratuit). Ralenti, flash, secousse.
- 3D : essaimeur (graine facettée à trois lames), tisseur (anneau brisé de plaques, quatre pinces), nid (couronne de
  prismes hexagonaux autour d'un cœur), coques noires brillantes (uniforme uSteelK), colonne de lumière verte qui
  s'estompe, effets « réplication » (étincelles qui convergent) et « assimilation » (particules qui montent).
  Anneau de pièces en orbite coupé après vérification visuelle (confettis verts).
- Interface : bannière verte au réveil et à la destruction, barre du nid avec le nombre de machines, hexagone vert sur la
  carte tactique, conseiller « attaquer le nid » (18 vaisseaux et plus), flotte auto à l'assaut du nid (12 et plus).
- Critique (1 tour) : NON — nid et tisseur trop clairs (gris-vert, pas noir), colonne en aplat, essaimeurs proches des
  chasseurs. Corrigé : coques sombres et brillantes, colonne en dégradé. Non revu après correction.
- Mesure sans clic (Auto + Flotte auto) : 7 victoire 16,3 min, 42 victoire 13,2 min, 123 victoire 11,7 min, 99 victoire
  18,4 min ; la Nuée vit de 4 à 8 min, jusqu'à 287 machines construites et 37 bâtiments dévorés (graine 99).

## 2026-12-02 — La colonie au sol : la guerre spatiale devient une partie du jeu (demande : « mettre en avant des planètes zoomées en 3D avec la construction avant d'arriver dans l'espace », « prends le temps de faire des beaux modèles 3D »)
- `src/sim/surface.js` (interrupteur `FEATURES.colony`) : chaque planète a une surface, une île hexagonale de 37 cases
  (filons de métal, champs de cristal, mers, montagnes selon le type de planète). Une nouvelle partie commence au sol de
  Novara Prime (`w.phase = 'colony'`) : la guerre spatiale est figée (pas de temps, pas d'IA). Bâtiments : habitat
  (+6 colons), foreuse, extracteur de cristal, centrale solaire (énergie de 4 bâtiments), pompe à deutérium (près d'une
  mer), laboratoire, astroport. Colons et énergie limitent la construction ; démolition à moitié prix (l'île est petite).
  Objectifs guidés (6 étapes). Durée mesurée : ~3 min 50 avec un plan raisonnable.
- Décollage : la fusée part (cinématique), puis la colonie devient l'économie de départ du monde natal (mines selon les
  foreuses et extracteurs, plateforme de deutérium si une pompe existe, chantier sur l'astroport), une technologie gratuite
  (laboratoire), et la moitié des ressources épargnées (plafonnée : 400 métal, 200 cristal, 60 deutérium). « Passer la
  colonie » construit une colonie standard et décolle.
- En phase spatiale : bouton « Descendre sur la planète » pour toute planète possédée ; ses emplacements économiques sont
  posés sur des cases (`tile.slot`) et se construisent / améliorent depuis la surface (économie normale).
- Rendu `src/render/surface.js` : scène three.js séparée, rendue par la même chaîne de post-traitement
  (`ctx.renderOther`, ombres PCF douces, bloom réduit le jour). Île en hexagones à facettes, mer animée (ou sable, glace,
  lave, mer de nuages), ciel en dégradé avec étoiles, lune annelée ; arbres, pics de glace, rochers, filons, cristaux ;
  drones et rovers qui circulent, nuages avec ombres ; hologramme filaire pendant la construction, poussière à la fin.
  Modèles `src/render/surfaceModels.js` (originaux, matériaux PBR) : module d'atterrissage, habitats à dômes de verre,
  foreuse à chevalement, extracteur de cristal, centrale solaire orientable, pompe à balancier, laboratoire, astroport avec
  portique et fusée, tourelle, générateur de bouclier.
- Critiques (2 tours) : NON puis NON. Corrigé après le tour 1 : caméra plus basse (~36°) et plus proche, soleil chaud
  rasant + contre-jour froid, verre réfléchissant avec intérieurs éclairés, relief au centre. Après le tour 2 : dessus de
  cases à facettes nuancées, couleurs violet/rouille adoucies, bâtiments +12 %. Défauts restants signalés : surfaces de
  bâtiments encore lisses (pas de panneaux ni d'usure), mer unie sans rivage ni écume, cases vides peu habitées.
- Mesure (passer la colonie, puis Auto + Flotte auto) : graine 99 victoire 7,1 min, graine 7 victoire 13 min.

## 2026-12-03 — Plan d'action en 6 phases (demande : graphismes niveau No Man's Sky avec audit, planètes à visiter, actions, alliances, scènes et cinématiques, zones technologiques « comme Stargate Atlantis »)
Audit (relecteur indépendant, à l'œil sur 5 captures) : colonie 6/10, vaisseaux 5/10, vue spatiale 4/10, nid 4/10,
planète de près 3/10. Non atteignable sur téléphone : descente continue sans chargement à l'échelle planétaire, flore
dense + nuages volumétriques plein écran, atmosphère physique exacte.
- Phase 1 (`render/scene.js`, `planets.js`, `ships.js`, `fog.js`) : un ciel par système (5 palettes : nébuleuses,
  filaments, vides sombres, fond teinté), étalonnage à virage partiel (ombres teintées, hautes lumières chaudes) + grain,
  atmosphères à diffusion approchée (limbe éclairé, bande de coucher de soleil, lueur avant), nuages plus visibles, biomes
  et grain sur les terres, contre-jour froid sur les coques, voile d'exploration teinté.
- Phase 2 (`render/surface.js`, `main.js`) : toute planète découverte se visite ; entrée atmosphérique (lueur, stries)
  et caméra qui tombe des nuages ; écume, îlots à l'horizon, un lieu remarquable par type (volcan fumant, arche de pierre,
  aiguilles de glace, rochers flottants, arbre géant).
- Phase 3 (`sim/expeditions.js`) : sites au sol (ruines, épaves, anomalies, capsules) modélisés ; expédition (deutérium,
  20-35 s) si la planète est à vous ou si un vaisseau est en orbite ; récompenses ou ennuis ; objectif « expéditions ».
- Phase 4 (`sim/diplomacy.js`, `ui/diplomacy.js`) : personnalités, attitude, guerre / trêve / alliance, cadeaux,
  commerce, tribut, rupture (les autres s'en souviennent), offres des empires, aide des alliés, victoire partagée.
  Désactivée en mode histoire (il a son propre pacte).
- Phase 5 (`render/hologram.js`, `ui/cinema.js`) : salle d'hologrammes (dirigeants originaux), premier contact, trêve,
  alliance ; plans de caméra : réveil de la Nuée, découverte de la cité, fin de partie ; bandes cinéma, sous-titres, Passer.
- Phase 6 (`sim/architects.js`, `render/architectsCity.js`) : création originale (aucun nom, objet ni anneau de la
  série) : la cité des Architectes à côté de l'île d'un monde océan/tempéré ; 5 salles à réveiller (contrôle, bouclier ×3
  sur le dôme, arche de transit en ogive pour sauter une flotte entre le monde natal et la cité, archives = 2 technologies,
  chantier = le Gardien, vaisseau unique réservé au joueur).
- Mesure sans clic (Auto + Flotte auto, colonie passée) : graine 7 victoire 16 min, 123 victoire 12,4 min.
- Pas de nouvelle critique visuelle sur les phases 1 à 6 (l'utilisateur donnera son avis à la fin de la phase 6).

## 2026-12-03 — Cité des Architectes refaite en 3D (demande : « améliore la cité en 3D »)
- `src/render/architectsCity.js` reconstruit : anneau de fondation immergé, moyeu en gradins cerclés de bronze, six bras
  à deux étages avec lignes de lumière, sur chaque bras deux tours à sommets variés (pointe, dôme de verre, terrasse),
  halls de verre nervurés ou passerelles, quais avec feux d'amarrage ; flèche maîtresse dominante (contreforts, quatre
  segments à nervures de bronze, paliers à balcons, bandes de verre lumineuses, pont-couronne à pointes et anneau de
  lumière, aiguille, deux lames en croissant, anneau flottant) ; ~250 fenêtres qui s'allument au réveil ; halo dans la
  mer ; dôme de bouclier à motif hexagonal, plus large (41) et ancré sur un anneau posé sur l'eau ; arche ×1,6 avec
  cadre extrudé, liseré de bronze et marches.
- Caméra : vue de la cité plus basse et plus large (visée relevée), nuages relevés au-dessus des flèches.
- Critiques (2 tours) : NON puis NON. Corrigé après le tour 1 : hiérarchie (flèche maîtresse massive, tours moins
  nombreuses et variées), matières (nacre froide, bronze clair, verre émissif), dôme plus discret. Après le tour 2 :
  paliers, nervures, couronne en croissant, dôme ancré, arche agrandie. Défauts restants signalés : matériaux encore
  peu brillants à distance, peu d'ombres de contact, peu de repères d'échelle (pas de vaisseaux ni de véhicules à quai).

## 2026-12-03 — Audit complet, cinématiques d'événements, début de partie, chantier orbital 3D
Demande : « audit complet, cinématiques d'événements avec l'interface cachée, le début est souvent passé car peu
intéressant, une zone 3D où l'on construit vaisseaux et tourelles en vue proche ».
- Audit (relecteur indépendant, lecture du code) — corrigé :
  - fuite GPU : les lumières (carte d'ombre 2048²) de la vue au sol n'étaient jamais libérées ;
  - les pouvoirs (frappe, missiles, ciblage de l'IA) respectent maintenant trêves et alliances (`combat.hostile`) ;
  - tribut une fois toutes les 3 min, propositions toutes les 30 s ; un allié en orbite ne bloque plus une capture ;
  - l'embuscade d'expédition ne vient jamais d'un allié ; la fin d'un hologramme respecte la pause ;
  - planète de la cité : défenses recalculées après le changement de particularité ; salles moins chères (590 → 400 D) ;
  - colonie : la pompe est un objectif ; « Passer » ne donne plus l'épargne ni la technologie du labo.
- Performance : ciel cuit une fois par système dans une cube map (le shader à ~30 bruits par pixel ne tourne plus à
  chaque image) ; sur écran tactile : pas d'antialias canevas, MSAA 0, bloom en demi-résolution, ombre au sol 1024 ; mer
  sans recalcul de normales ; voile d'exploration masqué à 97 % exploré.
- Cinématiques (`ui/cinema.js`) : capture, raid sur vos mondes, vaisseau-mère (ralenti), comète, tempête, premier gros
  vaisseau de chaque classe ; interface masquée, bandes cinéma, retour en zoom à la vue d'avant ; réglage dans l'aide
  (« Cinématiques : toutes / principales / aucune », « principales » par défaut sur téléphone) ; les scènes mineures
  attendent 25 s entre elles et ne se cumulent pas.
- Début de partie : le module d'atterrissage descend du ciel sur ses réacteurs (caméra basse, poussière au contact,
  sous-titres) ; chantiers de la colonie plus courts, ressources de départ plus hautes, récompense à chaque objectif.
- Chantier orbital 3D (`render/dock.js`, `ui/dockui.js`) : au-dessus de la planète (horizon et atmosphère),
  un dock en treillis avec projecteurs, tour de contrôle et trois postes (un par file de production) ; chaque vaisseau
  est « imprimé » de la poupe à la proue (hologramme + coque révélée par un plan de coupe, étincelles, grues), puis
  quitte son poste ; plateforme de défense où s'assemblent les tourelles. Commandes : construire des vaisseaux, tourelle
  et dôme. Accès : « Chantier 3D » sur les fiches des planètes avec chantier.
- Non fait (signalé par l'audit) : décors du sol à fusionner, qualité adaptative à paliers, grâce de l'IA à 6 min,
  victoire automatique trop facile, la victoire d'un allié compte pour vous (choix assumé).

## 2026-12-03 — Planet ground and the Architects' city
- The ground is now one continuous faceted terrain (`src/render/terrain.js`) instead of stacked hex prisms. Hex tiles become flat pads that blend into one another, with beaches, mountains on rock tiles (snow on temperate and ice worlds) and lagoons on water tiles. Thin outlines show the building lots.
- Shader sea: the colour comes from a baked depth map (turquoise shallows, deep blue), with shoreline foam and breaking lines, sun glints and a fresnel reflection of the sky. Other planet types get sand dunes, an ice sheet with cracks, lava veins or billowing clouds. The waves run on the GPU, so there is no more CPU loop.
- Vegetation and rocks: one InstancedMesh per kind (conifers, broadleaf trees, palms, cacti, snowy pines, ice spikes, dead trees, obsidian, mushrooms…). A tile's deco is hidden by zeroing its instances. This also covers the audit point "merge ground decorations".
- Each planet's sky is baked into a PMREM environment, so metals and glass reflect it.
- The sun's shadow follows the camera target, so the city has shadows too.
- The city stands on a shallow reef with an irregular outline, and a bridge links it to the island.
- City materials: iridescent physical nacre, blue pearl, bronze, reflective glass.
- Once the control room is awake, skiffs circle the spire and boats cross the lagoon.
- The default camera is a little farther back, because the island is wider than the old hex plate.
- After critic round 2: the city view has thinner haze (fog 260-820). The nacre now comes in three pastel tints, tower caps are bronze and the glass is a deep mirror. The lots are drawn as 0.2-unit ribbons, readable on a phone, and the pads are kept clear of vegetation. The volcano gives off dark, translucent ash. The city camera is closer. Fixed: a crash when the launch closed the ground view mid-frame.

## 2026-12-03 — Cinematic space battles (battle camera)
- New `src/ui/battlecam.js` (switch `FEATURES.battleCam`): a director that takes the camera through `controls.setCameraOverride` (the same hook as the pilot rig) while the player's ships fight.
- How a fight is found: every 0.3 s it gathers duels (a ship whose target is hostile and where one side is the player), groups them within 230 units, and computes the centre and an RMS spread.
- When it starts:
  - automatically, when the setting is "automatic" (the default), at least 4 ships fight, the player has given no order for 3 s, the game is not paused, and nothing else holds the screen (ground view, pilot mode, cinematic, tutorial, shipyard);
  - the 🎬 button (above "Pilot") or the C key enters and leaves it;
  - any touch, drag or wheel on the 3D view gives the camera back and flies to a strategic view of the fight;
  - once dismissed, a fight does not take over again on its own.
- Shots, cut every 3 to 4.5 s, built from the live ships:
  - an establishing orbit with a title card ("Bataille de <nearest planet>", "N vaisseaux contre M");
  - a chase behind one of the player's ships, looking toward its target;
  - an over-the-shoulder two-shot (hero and its target);
  - a fixed fly-by the ship passes close to;
  - a long-lens telephoto (fov 13°);
  - a low hero angle under a capital ship;
  - a slow-motion kill cam (×0.28 to ×0.4) when a hull of size 3.4 or more dies, 4.5 s apart at most;
  - an aftermath pull-back with the toll ("Victoire / Défaite / Fin du combat", enemies destroyed, losses).
- Camera rules:
  - the orbit shots pick their angle so the sun is out of frame and the fleets are side-lit (about 70° off the sun);
  - the other shots are re-picked if they stare into the sun;
  - the camera never enters a planet (it stays outside the shield dome), the sun or a hull;
  - the kill cam looks for an angle that no big hull blocks;
  - the motion is critically damped with a slight hand-held breath, and the FOV is set per shot and restored on exit.
- Film look: letterbox bars (9 vh), every HUD element hidden except the fleet-strength card. Team discs, damage bars, rank chevrons, "?" beacons and the fog-of-war frontier are not drawn while the camera is on.
- Effects made for close-ups:
  - laser bolts are tapered 8-sided rods with soft silhouettes instead of glowing boxes;
  - heavy beams are soft tubes instead of flat slabs;
  - both fade when they graze the lens;
  - debris are flat hull plates whose hot edges cool down;
  - capital ships die in a chain of 3 (cruisers, frigates) to 5 (destroyers) blasts.
- Setting in the help panel: "Caméra de combat : automatique / sur demande".
- Dev rig: `tools/battle-test.js` (`setup`, `gallery`, `sheet`) plays a seeded fight and saves one frame per shot to `tools/shots/`.

## 2026-12-03 — Wrecks, ramming, battle damage, diplomacy room, 3D audit
- Wrecks (`render/ships.js`, fed by the sim 'kill' event, which now carries the ship's yaw and velocity):
  - each model's hull is split once across its length (triangles sorted by centroid);
  - a dying hull of size 2.8 or more breaks into two scorched halves (darker, matte steel) that fly apart, tumble, and trail fire, smoke and sparks from the torn face;
  - they blow up after 2 to 5 s;
  - at the moment of death, three fireballs burst along the hull, outside the halves so they are not hidden inside it;
  - small craft tumble whole for a moment, then pop;
  - at most 48 wrecks, and they cast shadows like the ships.
- Battle damage: below 60 % hull a ship trails smoke and then fire from a few points of its hull (fx 'fx:burn'), only within 650 units of the camera.
- Ramming (`sim/combat.js`):
  - hostile hulls that overlap while closing at more than 3 u/s both take damage: 1.6 × closing speed × the other's mass share (size²) × the other's size;
  - they are pushed apart, the lighter hull moving more, and each ship can be bumped once every 0.8 s;
  - contact radius is 0.72 × the sum of the sizes (hulls are drawn ×1.8), found through a fine 13-unit hash;
  - a 'collide' event shows a sheet of sparks, a hot flash, a few plates and a short shake;
  - measured cost: 0.85 ms per step with 600 ships packed (combat perf test: under 3 ms).
  - A fighter ramming a cruiser at 37 u/s dies and the cruiser loses 12 hull. In normal fights ships keep weapon range, so rams stay rare.
- Battle camera fixes: wider berth around capital hulls; a shot is cut when a hull hides the hero or the sun fills the lens for half a second; the title counts both fleets within 150 units.
- Diplomacy room rebuilt (`render/hologram.js`):
  - the room: a command deck in front of a curved viewport on open space (the empire's star and a planet with an atmosphere rim), two banks of slanted consoles with living screens, a floor with glowing seams and a light pool, and a hexagonal holo-table with a turning map of the system;
  - the leaders: rounder busts with upper arms, a skull and jaw, nose and eyes; each one scans in from the table up inside a projection beam, with slice glitches and rising motes; the alliance bridge is a braided arc;
  - a scene may now set its own bloom and exposure for `ctx.renderOther` (`scene.userData.bloom`).
- 3D audit (fresh critic, 21 captures): verdict "non". Fixed after it:
  - the volcanic lava pulse was 2 to 2.5 and clipped about 40 % of the disc to white; it is now 1.2 ± 0.25;
  - explosion flashes are orange instead of white;
  - the Architects' city camera (distance 112, pitch 0.38) shows the whole spire;
  - the shipyard has reflective steel lit by the ships' environment, berth decks with lit edges, floodlight cones, and a moored ship in each idle berth; its camera is closer and oblique;
  - the hologram busts are rounder.
- Still open from the audit: hulls read as matte plastic up close; the strategic view (planets about 4.5 % of the width, the fog of war a black blob); planets seen from orbit (washed-out facets, no night side); the shipyard is still a truss cage without robot arms; the city towers have no lit windows; the desert colours.

## 2026-12-03 — Metal hulls (audit's biggest gap: "matte plastic, no metal reflections")
- Environment for the hulls (`spaceEnvScene` in `render/ships.js`):
  - a darker studio (background 0.1);
  - a narrower, hotter warm horizon line;
  - five overhead light strips like a hangar ceiling. From the strategy camera the decks reflect the sky above, so they now catch streaks there.
- Hull shader (`nv-hull-v11`):
  - steel F0 0.6 (was 0.34) and metalness 0.75 (was 0.6);
  - faction paint is a glossy metallic coat (metalness 0.5, roughness about 0.3);
  - bare plates have roughness 0.18 to 0.4, varied per plate, plus brushed streaks inside each plate;
  - far away the roughness is at least 0.5, so a small ship's facet cannot become a mirror;
  - each plate is slightly pillowed (a smooth bump that is zero at the seams), so glints slide across it;
  - a very small per-plate normal tilt applies close up only;
  - plate tones vary ±5 % (was ±12 %, which read as camouflage);
  - the reflection varies across each flat facet (large dents, fore-aft brushing);
  - the team rim and cool rim use pow 6 and pow 5 (was pow 3), so they hug the silhouette instead of washing faces seen at an angle;
  - sun glint ×0.7, and direct and indirect specular are capped (0.75 and 0.85), so no facet saturates to white under bloom;
  - env intensity 1.5.
- Critics:
  - round 1: 3 → 5/10, NON (whole facets flash white; hulls too dark in the game view);
  - round 2 after fixes: 3 → 5/10, NON, game-view readability fixed;
  - remaining: no gradient or dark reflections inside the large flat plates, paint barely distinct from bare metal;
  - the white flashes on small ships were fixed after round 2 but not reviewed again.
  - The flat-plate defect came back after two shader passes. Per the method, the next step is geometry (bevelled edges and smoothed normals on the hull lofts), not more shader.

## 2026-12-03 — Hull geometry pass (crease normals) and material rounds 3-5
- `creaseNormals` (`render/shipModels.js`, applied per part in `fin`): normals are smoothed across edges softer than 50° and kept sharp at hard ones. The lofts' 45° chamfers, the steps along a hull and the cylinders become rounded and catch a rolling highlight; 90° corners and end caps stay crisp. It is done per part, so separate parts never blend.
- The ship hull material is no longer flat-shaded; the ground structures keep flat facets. The shipyard's printed ships are smooth too.
- Material after the critics:
  - no per-plate tilt, pillow bump or strong per-plate reflection noise any more (round 3 called it "crumpled foil"); smooth normals carry the gradients;
  - bare metal roughness 0.3 ± 0.05 per plate, metalness 0.85;
  - faction paint is a matte dielectric (metalness 0.06, roughness 0.6), more saturated and brighter, so it stands apart from the metal;
  - tinted key, rim and ambient light reach bare metal mostly as neutral light (lilac cast);
  - specular caps of 0.55 (direct) and 0.62 (indirect), so no white facets under bloom.
- Critic scores for the hull material, all NON: before 3-4 → 5 → 5 → 5.5 → 6.5/10. After the last round the rim was neutralised and roughness lowered to 0.3; that change is not reviewed.
- Still open: no long sharp reflection running along a hull; faction paint covers about 5 % of some hulls (a model change: paint bands on the nose, spine and flanks); no edge-highlight line at strategy zoom; ships facing the sun can still clip.

## 2026-12-03 — Faction paint bands and shot impacts
- Faction paint bands:
  - each hull vertex carries its position normalised to the model's bounds (`nvu`, built in `buildModel`);
  - the hull shader lays large matte paint areas per faction style (`uBand`), with anti-aliased edges, and paint counts as faction accent (matte dielectric, roughness 0.86, little reflection);
  - Novara: nose ring, dorsal spine and a flank band;
  - Orion: twin flank stripes, twin dorsal stripes and a painted nose;
  - Vael: dorsal chevron and tail band;
  - Nyx: a wide rising flank slash, a slash across the back, a nose ring and a painted bow;
  - the Swarm and the Architects' ship get no bands; bare steel keeps only 3 % of the faction tint.
  - Critic: 3 → 6.5/10, NON (Nyx barely visible, Novara grey in profile). Both were fixed after the critic and not reviewed again.
- Shot impacts (player: "the impact of shots is not felt on the ships"):
  - the sim 'hit' event now carries `shipId`, `power` (damage over total health), the shot direction and whether the hull was touched;
  - a per-instance `aHit` attribute on hull meshes holds the flash, a shield flag and the shot direction in the hull's frame;
  - the struck side flashes as a localised hot spot (white core, orange rim) placed in model space toward the shooter; a shield hit only shimmers the outline in cyan;
  - the hull jolts along the shot and rolls a little on a damped spring: light craft are thrown about, capital ships barely shiver;
  - heavy hull hits (power above about 4 %) throw sparks, a few hull chips, a small flash and a puff of fire and smoke out of the struck side ('fx:chips');
  - previews and wreck halves skip the per-instance attribute.
- Impact critics: round 1 5/10, round 2 6/10, both NON. Fixed after them:
  - the flash is compact (about 5 % core, 12 % rim), followed by a tight glowing scar that cools in about 1.5 s;
  - stronger recoil: (3 + 22 × power) / √size;
  - 12 to 30 sparks plus 8 to 20 glowing streaks along the shot, three fire puffs, and a smoke plume that drifts 2 to 3 s;
  - a shield hit shimmers only on the struck side;
  - the damage bar flashes red on a hull hit (it flashed green, which read as a heal).
  The round-3 fixes are not reviewed. Still missing: a lasting charred mark, and a visible shield bubble at the impact point.
- Strategic view:
  - planets never draw smaller than about 4.5 % of the screen height; they grow up to ×2.2 as the camera pulls back, smoothly;
  - the fog-of-war veil is lighter and see-through (alpha 0.6, was 0.86), with one crisp cyan line on the charted border.
  - A hex grid inside the veil was tried and removed: it rendered as a loud checkerboard.
  - Not reviewed by a critic.

## 2026-12-03 — Campaign: a scripted war in chapters (player: "script everything, rivals of our level, wow battles, a black hole to another zone, a low-orbit finale")
- New mode "Campagne", the main menu button. Skirmish and the ÆON story stay. Code: `sim/campaign.js` (pure sim), `ui/campaignui.js` (chapter cards), `render/blackhole.js` (the Breach and the Veil).
- Pacing:
  - the campaign switches off the sandbox systems: random objectives, random choice events, raids, mothership, comets, storms, the Swarm, and the domination or annihilation victory;
  - the AI empires are dormant (no thinking, no production) until their chapter wakes them;
  - the rival's fleets are scripted waves sized from the player's own fleet power (`shipPower`) × a difficulty factor (0.85 / 1.1 / 1.3), so every fight is about even, then a bit harder;
  - waves are capped at 7, 16 and 28 ships per tier; heavier hulls fill the rest of the target power.
- Chapters, each opened by a title card and given one objective (no timer unless stated):
  - I. Premiers mondes: capture 2 independent worlds (the pin points at the nearest).
  - II. Le Syndicat: an Orion patrol (0.6 × fleet power) comes at the frontier world, with the first-contact hologram.
  - III. Avant l'orage: war funds (+700 metal, +400 crystal); reach a fleet power goal in 150 s.
  - IV. L'Assaut: the Orion armada (≥ the player's fleet × k, two pincer groups, capital ships) attacks the most exposed world. When 85 % of it is destroyed the survivors flee. A fallen world is noted, to be retaken.
  - V. Contre-attaque: Orion wakes; take its home world, defended by a fleet; one reinforcement wave if the siege drags on.
  - VI. La Brèche: a black hole tears open at the edge of zone 1. Gather an armada at it (power goal) and it jumps through to the far side; the Veil falls.
  - VII. Au-delà du Voile: the Outer Reach; the Vael contact hologram; take the Vael outpost, guarded by a wave.
  - VIII. Le Bastion d'Érèbe: the Vael capital (a big world, radius 62) guarded by an armada; after 25 s the Queen's flagship (a dreadnought and two destroyers) joins the battle. Taking Erebos wins the campaign.
- The Outer Reach (zone 2):
  - six worlds at orbit radii 1390-1690 around the same sun, so the lighting stays right; they orbit very slowly;
  - Vael (Erebos, Vélura) and Nyx (Nyxara, Kethis) live there, with two independents; their old zone-1 homes become independent worlds;
  - the Veil keeps zone-1 ships inside r 1210 and zone-2 ships outside r 1290 until the Breach opens;
  - the fog grid now covers ±1900 (128 cells), the camera reaches r 1950, and the minimap widens once the Breach is open.
- The Breach (render): a black core; a thin photon ring masked over the core; a tilted accretion disk with differential streaks and one side brighter (beaming); a lensed arch over the top; matter spiralling in; a smaller, cooler exit swirl. A violet shimmer ring marks the Veil until it falls. The fog is always cleared around both gates.
- Finale camera: in chapter VIII the battle camera adds an "orbit" shot. The camera sits behind the fleets with the sun at its back, the capital fills the background, and the camera glides sideways. The battle takes the capital's name (with French elision, « d'Érèbe »). Owner rings are hidden in film shots.
- Tests: `tests/campaign.test.mjs` plays every chapter headless, including the Veil, the transit, the flagship and the win.

## 2026-12-03 — Campaign pacing (headless bot) and the colony skip
- `tools/campaign-sim.mjs [difficulty] [seed] [skill]` plays the whole campaign headless. The bot:
  - runs a simplified "Auto" economy: mines, shipyard by time, a mixed fleet;
  - follows the objective with the whole fleet, attacking once 25 % stronger than the defence, or after waiting about 2 min anyway, like a human;
  - prints the chapter times, the power of each wave against the player's fleet, losses and stalls.
- Problems the first run found, and the fixes:
  - Chapter I took 10 min and cost 73 ships: the target was the nearest known world, a fortress. The target is now the softest world: distance + 60 × defence, unknown worlds +150.
  - The armada came out at ×3.4: the composition overshot its target, and the minimum wave sizes ("at least 3 destroyers") overrode the fleet-based size. Now a wave reaches its target and overshoots by 8 % at most, the floors are small (1.5 cruiser, 1 destroyer), and a wave keeps a minimum ship count (patrol 5, armada 10, others 6).
  - An awake Vael AI took every player world (defeat at 34 min): the empires now stay scripted for the whole campaign.
  - The counter-attack stalled 15-25 min: Orion's home guard is now 0.45 × the fleet, with a 0.3 reinforcement after 150 s.
  - The Vael outpost stalled 20 min: its guard is now 0.5 ×.
  - The finale: the armada is 0.8 × k plus the flagship (a dreadnought and a destroyer); the capital has two level-2 turrets and a level-1 dome.
- Result, six runs (normal, easy, hard; seeds 42, 7, 99; skill 0.7 to 1.3): every run wins with no stall, in 12-16 min of bot time (a human: about double).
  - Armada / player fleet: ×0.86 easy, ×1.1-1.2 normal, ×1.3 hard. Finale: ×0.7 / ×0.85-0.9 / ×1.0-1.1, plus turrets and the flagship.
  - 150-310 ships lost per campaign.
- Colony skip (player: "I can't skip the first planet any more"): the button used `window.confirm`, which can be blocked or dismissed on phones and installed apps. It is now a two-tap confirm in the game (the button turns orange: « Confirmer : passer ? »). The quit-to-menu button works the same way.

## 2026-12-03 — Audit: units bumping, controls, messy battles (player request)
- Measure: `tools/crowd-sim.mjs [n] [s]` sets two fleets against each other headless and reports:
  - overlap of the drawn hulls between nearby same-side ships;
  - bumps (sudden changes of the per-frame motion);
  - mixing (ships with an enemy within 18 units);
  - capital ships' distance to the nearest enemy, as a share of their range;
  - rams per minute.
- Results, 60 vs 60:

| Measure | Before | After |
|---|---|---|
| Overlap | 15.5 % | 3.6 % |
| Bumps | 4.6 / 1000 ship-steps | 0.11 / 1000 |
| Mixing | 22 % | 2.5 % |
| Capital ships to the nearest enemy | 0.55 × range | 0.94 × range (a front line) |
| Rams | 58 / min | 1.5 / min |

  Kills are unchanged (about 100).
- Causes found and fixes:
  - Same-side separation pushed hulls apart in one go (the knocks). Now each frame resolves only a capped share of the overlap (0.18 unit, 0.5 when hulls really sit inside each other) and adds a sideways velocity. Ships of one moving group are nudged lightly while en route and not at all near the end, so they still settle on their slots.
  - Every attacker circled its target on the same radius. Now each ship has its own band and side. Capital hulls (size 3.4 and up) hold at 0.85-1.0 × their long range and barely sidestep; light craft dive to 0.45-0.85 × range.
  - Move orders flew through the enemy fleet. A moving ship now remembers the enemy within its weapon range (combat.js), and an advance becomes an attack-move: the ship stops at its band and fights. A retreat (moving away from the enemy) is never held back.
  - Rams: only above 24 u/s of closing speed, contact at 0.6 × the sizes, 2.5 s cooldown, and no camera shake any more.
- Controls (a fresh critic audited them):
  - On a phone, with ships selected, one tap gives the order, in simple mode too. A tap on empty space moves them there (with its marker). A tap on or near an enemy ship (40 px) attacks it. A tap on an enemy world attacks it. The long press stays as a shortcut. The first time ships are selected by touch, a message explains the gesture.
  - Automatic camera: minor cinematics skip if the player touched in the last 4 s; the battle camera waits 6 s of no input (was 3); the campaign's camera flights wait 3 s (`controls.userIdle()`).
  - Phone screen: the "next action" bar moved to the bottom-left corner (it covered the fight); the diplomacy button is hidden in the campaign (the AIs are scripted); the sound button is hidden on phones.
  - Menu: the Campaign button's label was white on light cyan; it is now dark.
- Battle readability: the player's shots are a clear blue (the teal bloomed into green and read like the green repair links); asteroids are darker (belt × 0.54, solid rocks 0x47423d).
- Campaign pacing re-checked with `tools/campaign-sim.mjs` (four runs): all win, with the same strength ratios as before.
- Not done from the audit:
  - (decided 2026-12-03: the battle camera stays automatic; the player chose it over a pulsing 🎬 proposal);
  - (done 2026-12-03, see below) hull tint per side, and side markers of constant screen size when zoomed out;
  - one strength gauge per fight cluster;
  - screen-space overlap of a cruiser drawn over small ships (vertical layering by size);
  - a common heading for an idle group.

## 2026-12-03 — Side readability (audit follow-up) and the truce card fix
- Hull tint per side: the bare steel leans to the owner's hue (luminance kept), 10 % close up, 42 % at strategic zoom where the paint bands are a few pixels.
- Side markers when zoomed out (fade in between 360 and 640 units of camera distance, about 10 px on any screen): your ships a cyan diamond, the others a downward triangle in their colour, with a dark outline, drawn above the ships and over everything. The flat team discs fade out as the markers take over. Hidden in battle-camera shots and for the piloted ship.
- Markers of one side that would touch on screen merge into one, with the number of ships on a dark plate beside it; groups of opposite sides that would overlap are pushed apart (yours left, theirs right).
- An enemy's shield bar is pale lilac-white, no longer the player's cyan.
- Critics: round 1 NON (piles of icons, icons on hulls, cyan enemy shield bars, contrast, uneven weight), round 2 NON (merging too timid, sides overlapping, count contrast). The merge sized on the drawn icons, the push-apart and the count plates came after round 2 and were not re-reviewed (loop cap reached).
- Bug: the diplomacy offer card and panel had pointer-events none (the `.hud-root .hud-game` rule beat `.hud-panel`), so Accept / Refuse did nothing and the truce card could not be closed; fixed in hud.css.
- Bug (phone): the planet sheet could not be scrolled. It is rebuilt whenever its numbers change (about once a second), which put it back at the top and broke the finger's scroll. Now the rebuild waits while a finger or the mouse is on the right-hand panel, or while it is still scrolling (0.5-0.7 s after), and the scroll position is kept across a rebuild of the same planet (hud.js `rightHeld`, `keepRightScroll`; the ÆON order card sitting first in the panel is skipped).
- Fullscreen button in the top bar (⛶, all screens where the browser allows fullscreen): enters or leaves fullscreen and locks landscape on Android; it shows cyan while fullscreen. Starting a game still asks for fullscreen as before. Not tested on a real phone (the test browser accepts the request but does not go fullscreen).
