# NOVARA 3D — STATUS
Avancement : 94 % (v2 jouable : effet whaou + implication + mode histoire + FR/EN + vaisseaux refaits + éclairage + bâtiments refaits)

## Fait
- ÉPAVES, COLLISIONS, DIPLOMATIE, AUDIT 3D (2026-12-03) : vaisseaux qui se brisent en deux moitiés en feu puis explosent, fumée et feu sur les vaisseaux endommagés, dégâts d'éperonnage, salle de diplomatie refaite (pont, baie vitrée, consoles, table holographique, dirigeants holographiques). Audit 3D par un critique neuf : NON ; corrigés ensuite : lave, flashs d'explosion, cadrage de la cité, chantier (acier, quais, vaisseaux amarrés), bustes. Restent : coques mates, vue stratégique, planètes vues d'orbite, chantier sans bras robotisés. Voir DECISIONS.md.
- BATAILLES CINÉMATIQUES (2026-12-03) : caméra de combat automatique (plans d'ensemble titrés, poursuite, champ/contrechamp, passage rapproché, télé-objectif, contre-plongée, caméra « mort » au ralenti, bilan), bandes cinéma, bouton 🎬 / touche C, toucher la vue = reprendre la main ; tirs et rayons adoucis, débris en plaques, explosions en chaîne des gros vaisseaux. Voir DECISIONS.md. Vérifié en émulation ordinateur et téléphone (780×350), pas sur un vrai téléphone.
- SOL DES PLANÈTES (2026-12-03) : relief continu (plages, montagnes, lagons), mer en shader (profondeur, écume, reflets), végétation instanciée par type de monde, cité des Architectes sur un récif avec un pont, matériaux nacre/verre/bronze physiques, ombres sur la cité, navettes et bateaux. Critiques 1 et 2 : non (cité plastique, voile, cases illisibles au téléphone) ; corrections faites après le 2e, non revues par un 3e critique.
- PLAN 6 PHASES (2026-12-03) : ciels par système et atmosphères, planètes à visiter, expéditions, diplomatie et alliances, cinématiques hologrammes, cité des Architectes. Voir DECISIONS.md. En attente de l'avis du joueur.
- COLONIE AU SOL (2026-12-02) : la partie commence sur la surface 3D de Novara Prime (île hexagonale, 8 bâtiments modélisés), décollage en fusée vers l'espace, visite de la surface de toute planète possédée. Voir DECISIONS.md. Pas vérifié sur téléphone réel.
- LA NUÉE (2026-12-02) : ennemi commun auto-réplicant (nid, essaimeurs, tisseurs), réplication des épaves, assimilation des bâtiments. Voir DECISIONS.md. Pas vérifié sur téléphone réel.
- EXPLORATION (2026-12-02) : brouillard de guerre, carte réduite au départ qui s'agrandit en explorant, signaux « ? », 7 particularités de planètes visibles en 3D, éclaireur automatique. Voir DECISIONS.md. Pas encore vérifié sur téléphone réel.
- v1 (10 agents) : RTS temps réel 3D complet, tests sim verts.
- Passe WHAOU (7 agents) : ciel, planètes, caméra cinématique, son procédural, HUD cinématique.
- Passe IMPLICATION (9 agents) : pouvoirs F2–F6, capacités R, pilotage F, objectifs, 11 événements à choix, vétérance.
- MODE HISTOIRE « Cycles d'ÆON » : 112 répliques, ordres, 9 fins dont 5 secrètes, cycles mémorisés.
- PERF : overlay F3, qualité adaptative, benchmark `?bench=1`.
- TRADUCTION FR/EN (5 agents, contrat I18N.md) : tout le texte (HUD, sim, événements, ÆON, pilotage, perf) ; sélecteur Français/English dans le menu, changement à chaud ; voix d'ÆON dans la langue choisie (voix « naturelles » préférées). Vérifié dans le navigateur en anglais.
- VAISSEAUX REFAITS (lead, src/render/shipModels.js + shader de coque v2) : 16 modèles = 4 classes × 4 styles de faction (= les variantes demandées). Coques en loft chanfreiné, blindage en relief, greebles qui suivent la coque, hangars, cloches moteur, verrières. Acier « gunmetal » mat, plaques hiérarchisées, salissures/traînées, peinture usée. Showroom : http://localhost:8650/tools/ships.html (rendus dans tools/shots/).
  - Critiques (5 tours, plafond atteint) : 3 → 4 → 4,5 → 5 → 5/10, verdict NON à chaque tour.
  - PASSE ÉCLAIRAGE : ombres du soleil (vaisseaux entre eux, planètes sur leurs bâtiments), lumière clé relevée de 35° (ponts éclairés vus du dessus), AO cuite dans les recoins ; verrières en verre réfléchissant ; ailes/bras pleins, moteurs plus gros, peinture unie, hublots en rangées de ponts. Coût mesuré : ~0,3 ms/image (400 vaisseaux, mesure relative, fenêtre cachée).
  - Critiques tours 6-7 : 5 → 5,5/10, NON. Plafond dépassé, boucle arrêtée. Défauts restants (tour 7) : petits vaisseaux encore « jouets » (géométrie simple, pas de détail d'échelle) ; coques mates « plâtre » sans variation spéculaire ; occlusion faible au pied des tourelles ; moteurs = petits cônes ; épines Nyx en cônes plats.
- BÂTIMENTS REFAITS (demande utilisateur) : extracteur de minerai, synthétiseur de cristal, plateforme de deutérium, tourelle (bunker + tête) construits avec le kit des vaisseaux et le même matériau acier (ombres, AO, côté nuit non éclairé, peinture du propriétaire). Assis au point bas du terrain.
  - Critiques bâtiments : 3 → 4/10, NON (plafond de 2 tours atteint). Défauts restants : formes encore simples (pylônes en disques, tourelle en boîtes, silo « seau »), métal mat sans usure, aucun détail d'échelle humaine (portes, garde-corps, passerelles), le sol ne reçoit pas leur ombre, illisibles à distance de jeu.
- PASSE LISIBILITÉ (retour joueur : effets illisibles, fond pas beau, interface compliquée) : fond refait (espace sombre, bande galactique douce, 2 nébuleuses discrètes, étoiles fines) ; lens flare sans fantômes ; orbites, anneaux, dôme et chantier calmés ; bloom et saturation baissés ; explosions plus petites ; vaisseaux espacés selon leur taille visible ; cercle d'équipe sous chaque vaisseau (cyan = moi, couleur de faction = ennemi) + liseré de couleur d'équipe sur les coques. Interface : liste « Planètes » (mes planètes), check-list « Premiers pas » (vérifiée de bout en bout), pouvoirs en dock d'icônes, barre de flotte seulement si sélection.
  - Critiques lisibilité : global 5 → 6/10, NON (plafond 2 tours). Restent : planète natale chargée (anneaux + lumières), astéroïdes « plastique », géantes gazeuses néon, gros rayon cyan surexposé, toasts de promotion collés au journal de combat, début de partie encore chargé (Objectif + Premiers pas + Planètes + dock), icônes de pouvoirs sans libellé, titre du panneau planète tronqué.
- PASSE PLANÈTE NATALE + DÉBUT : un seul cercle autour de la planète sélectionnée, dôme en liseré (hexagones seulement à l'impact), plus de taches lumineuses, astéroïdes en roche sombre, géantes et rayon lourd calmés ; un seul guide à la fois (Premiers pas puis Objectif), libellés sous les pouvoirs, étape en cours signalée par une pulsation. Critique : 7/10, NON. Restent : objectif sans indication de lieu, marquage d'équipe faible de loin, panneau planète chargé, ceinture d'astéroïdes envahissante.
- PASSE OBJECTIF LISIBLE : 1er objectif = capturer le monde indépendant le plus proche ; étiquette dorée sur la cible de l'objectif (flèche au bord de l'écran, clic = caméra), anneau doré sur la carte tactique ; cercles d'équipe visibles dézoomé ; panneau planète compact ; ceinture d'astéroïdes hors des orbites. Vérifié en jeu (sauf le clic physique sur l'étiquette, vérifié par script). Non critiqué.
- VUE MOBILE (en cours) : détection tactile (ou ?mobile=1), gestes (toucher = sélectionner / ordonner sur cible hostile, appui long = déplacer, glisser = caméra, pincer = zoom, 2 doigts = rotation), interface compacte (barre du haut, panneau planète en bas d'écran, dock réduit), rendu allégé (pas d'ombres, pixel ratio 1,5). Vérifié en portrait 375x812 émulé (menu + partie). NON vérifié : paysage, vrai téléphone, gestes réels.
- ÉVÉNEMENTS : raids, vaisseau-mère, comètes, tempêtes solaires. RECHERCHE : 6 technologies (bouton fiole).
- EXPLORATION : astéroïdes solides, artefacts/épaves/balises à récupérer, bandeau d'exploration. GESTION : hologrammes de chantier, étiquettes 3D, caméra sur la surface.
- PILOTAGE : bouton Piloter + commandes tactiles (manette, tir, capacité, boost, quitter).
- GRAPHISMES : reflets « studio spatial » sur les coques, planètes moins délavées, caméras de côté (terminateur), astéroïdes qui s'effacent près de la caméra. Critique : verdict encore « non » (petits vaisseaux simples de près).
- VAISSEAUX : 7 classes (bombardier, frégate de soutien, cuirassé ajoutés). POUVOIRS : Frappe, Stase, Renforts, Réparer, Sabotage.
- ÉQUILIBRAGE : frappe orbitale en % des PV, cristal +30 %, vaisseaux moins chers, chantiers du joueur en parallèle (file de 10), sous-menu Auto.
- RYTHME : victoire à 2/3 des planètes, gestion auto, parties gagnées en ~16 min en suivant le bandeau (mesuré).
- APPLI : installable (manifest + sw.js + icônes), FPS dans l'aide.
- CAMÉRA : vue qui s'incline en zoomant, caméra d'action qui suit la flotte côté soleil ; orbites qui s'effacent de près.
- MODE SIMPLE : par défaut (fiche à gros boutons + bandeau « Prochaine action » + interface réduite) ; première cible sans défense réservée au joueur.
- TUTORIEL : guidé en 10 étapes (ui/tutorial.js), vérifié de bout en bout en émulation téléphone + ordinateur.
- MOBILE : paysage uniquement (portrait = écran « tournez » + pause), menu 2 colonnes, volet planète à droite. Vérifié en émulation seulement, pas sur un vrai téléphone ni gestes tactiles réels.
- GITHUB : publié, dépôt public https://github.com/gabetv/novara-3d (branche main). GitHub Pages activé (branche main, racine, .nojekyll) : jouable en ligne sur https://gabetv.github.io/novara-3d/ (aussi sur téléphone).
- Tests : economy, units, combat, ai, abilities, events, story, battle, audio smoke — tous verts.

## Reste
- [ ] Défauts vaisseaux restants (tour 7) et bâtiments (tour 2) — géométrie des petits vaisseaux, détail d'échelle, métal plus spéculaire.
- [ ] Le sol des planètes ne reçoit pas les ombres des bâtiments (matériau planète inchangé).
- [ ] Chantier orbital (anneau) et dôme non retravaillés.
- [ ] Benchmark réel FPS sur la machine de l'utilisateur (`?bench=1`, fenêtre visible) — non mesuré.
- [ ] Non vérifié en vrai : son et voix (FR et EN), pilotage souris/clavier réels, fins jouées de bout en bout.

Lancer : double-clic `Jouer.bat` (Node.js requis) → http://localhost:8650 · benchmark : http://localhost:8650/?bench=1 · showroom : http://localhost:8650/tools/ships.html?shot=hero|lineup|fleet|cruiser|interceptor|fighter&f=0..3
Tests : `node tests/<economy|units|combat|ai|abilities|events|story|battle>.test.mjs`, `node tests/audio-smoke.mjs`
