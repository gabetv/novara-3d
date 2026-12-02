# NOVARA 3D — « effet whaou » (passe 2)

Objectif : dès les 10 premières secondes de jeu, le joueur doit se dire « whaou ». La barre = les visuels de concept
(`../game/assets/bg/*.jpg`) : couleurs saturées violet/magenta/teal, planètes lisibles (continents, océans, lumières de
villes), vaisseaux massifs détaillés aux liserés lumineux, tirs croisés et grosses boules de feu orange, bloom maîtrisé.

Défauts encore relevés par les critiques (à faire disparaître) :
1. On ne lit pas « qui tire sur qui » : tirs qui ne partent pas d'un canon / n'arrivent pas sur une coque, pas d'éclat d'impact.
2. Pas (ou trop peu) d'explosions orange : la référence a ~1 % de pixels orange en combat.
3. Coques « jouet » : dalles grises plates, les rouges ne sont pas peints en rouge.
4. Planètes en mosaïque de triangles aux couleurs aléatoires : pas de continents/océans, pas de lumières de villes.
5. Fond peu saturé (4–7 % de pixels saturés contre 24–30 % dans la référence).

## Règles communes (inchangées)
- Lire `CONTRACT.md` : les signatures exportées NE CHANGENT PAS (main.js et les autres modules en dépendent).
- Un seul propriétaire par fichier (tableau ci-dessous). Lumière/tonemap/bloom/ciel = `render/scene.js` uniquement.
- 60 fps visés avec 400 vaisseaux : pas d'allocation par frame, InstancedMesh, pools. Tout effet coûteux = interrupteur
  dans `FEATURES` (ajouter la clé dans `src/config.js` est autorisé à TOUS les agents, une ligne, sans toucher au reste).
- Tester visuellement : `node tools/serve.js <port>` en arrière-plan puis ouvrir `http://localhost:<port>/` dans le
  navigateur si vous en avez un ; dans la console `NV3.api.start({difficulty:'normal'})` puis `NV3.advance(5)` (avance le
  jeu de 5 s et rend une image, marche même en onglet caché). `NV3.world`, `NV3.controls`, `NV3.views`, `NV3.ctx` exposés.
  Mettre en scène une bataille : voir `tests/battle.test.mjs` (spawnShip + issueOrder).
- `node --check` sur chaque fichier modifié. Rapport final ≤ 150 mots.

## Nouveaux crochets (lead, déjà en place dans main.js)
- `bus.emit('camera:shake', { strength: 0..1, duration: s })` → controls.js secoue la caméra.
- `bus.emit('fx:slowmo', { scale: 0.35, duration: 0.6 })` → main.js ralentit le temps (destruction d'un destroyer).
- Module audio (créé UNE fois par main.js, survit aux parties) : `createAudio()` →
  `{ consume(events, world), update(dt, camera, world), setVolume(v 0..1), getVolume(), unlock(), dispose() }`.
  main.js appelle `audio.consume(world.events, world)` chaque frame avant de vider les événements, et `audio.unlock()`
  au premier clic/touche. `api.audio` expose l'objet au HUD. Positions d'événements → panoramique/volume (distance caméra).
- Intro : `controls.flyTo(point, dist, yaw, pitch, duration)` (cinématique avec easing) — main.js l'appelle au lancement
  d'une partie : vue large du système → plongée sur la planète-mère en ~3,5 s.

## Répartition
| Agent | Fichier(s) | Mission « whaou » |
|---|---|---|
| A | render/scene.js | Ciel saturé (nébuleuse violet/magenta/teal dense, galaxie en bande), soleil avec reflet d'objectif (lens flare) + rayons, poussière d'étoiles en parallaxe proche caméra, une géante gazeuse lointaine en décor comme battle.jpg, étalonnage couleur (vibrance/saturation +, vignette légère) dans la chaîne de post. |
| B | render/planets.js | Continents/océans cohérents (bruit fractal par sommet, océan = sphère lisse brillante séparée, côtes nettes), lumières de villes émissives sur la face nocturne des planètes habitées (possédées), couche de nuages qui tourne, volcaniques : coulées de lave lumineuses, gazeuses : bandes tourbillonnantes. Pas de mosaïque aléatoire : couleurs par biome lissées. |
| C | render/ships.js | Coques détaillées et peintes : couleur de faction sur la coque (rouge Orion, orange Vael, violet Nyx, gris-bleu+cyan joueur), lignes de panneaux, tourelles, ponts, hublots lumineux, réacteurs en cône de flamme (plume additive qui s'allonge avec la vitesse), légère variation par vaisseau (échelle/teinte ±5 %). Silhouettes inspirées de battle.jpg. |
| D | render/fx.js | Lisibilité des tirs : traçants qui partent du vaisseau tireur et finissent sur la coque visée (+ éclat d'impact orange/blanc, étincelles), rayons du destroyer avec point d'impact brûlant ; grosses explosions orange (boule de feu volumétrique en particules, débris, onde de choc, lumière flash) proportionnelles à la taille ; destroyer détruit → `bus.emit('camera:shake')` + `fx:slowmo`. Capture de planète : onde de choc + pluie de particules aux couleurs du nouveau propriétaire. |
| E | ui/controls.js | `flyTo` cinématique, secousse caméra (`camera:shake`), transitions douces de focus (pas de saut), léger « respir » de la caméra au repos, zoom vers le curseur plus fluide, double-clic vaisseau → caméra suit (follow) ce vaisseau. |
| F | src/audio.js (nouveau) | Son 100 % procédural WebAudio (aucun fichier) : nappe d'ambiance spatiale qui monte en intensité pendant les combats (musique générative : accords lents + arpège), tirs laser/rayons/tourelles, explosions (bruit filtré + sub), impacts de bouclier, production terminée, capture, alertes, clics d'interface ; panoramique/volume selon la position caméra ; limiteur de voix (max ~24 sons simultanés) ; démarre au premier clic (politique autoplay). |
| G | ui/hud.js + ui/hud.css | Interface vivante : apparition animée des panneaux, bannières centrales cinématiques (« PLANÈTE CAPTURÉE », « FLOTTE ENNEMIE DÉTECTÉE », « VICTOIRE »), compteur de puissance VS en haut pendant un combat (barre bleue vs rouge comme battle.jpg), panneau Conseils repliable (fermé par défaut après 20 s), bouton son (muet/volume) qui appelle `api.audio.setVolume`, écran de chargement/intro avec logo. |
