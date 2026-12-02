# NOVARA 3D — passe « implication du joueur » (contrat, LIRE EN ENTIER)

Demande utilisateur : « le joueur ne doit pas être seulement spectateur, il faut l'impliquer ».
Le joueur doit agir pendant les combats : pouvoirs de commandant ciblés, capacités de classe, pilotage direct d'un
vaisseau, objectifs dynamiques et événements à choix, vétérance visible. Tout le texte joueur est en FRANÇAIS.
Lire aussi `CONTRACT.md` (état du monde, événements, APIs existantes — elles ne changent pas) et `WOW.md`.

## Ce que le lead a déjà branché (ne pas refaire)
- `world.js` : step = économie → IA → **stepAbilities** → **stepEvents** → unités → combat. Nouveaux champs monde :
  `objectives: []`, `pendingEvent: null`, `eventLog: []`, `effects: []`, `pilotId: null`. Faction : `cmd = { energy: 40,
  max: 100, regen: 1.0, ready: {} }` (énergie de commandement, `ready[powerId]` = w.t où le pouvoir redevient dispo).
- Vaisseau (champs optionnels lus par la sim) :
  - `s.mods = { speed, fireRate, damage, damageTaken }` (multiplicateurs, 1 par défaut) — **recalculé à chaque step par
    abilities.js** à partir de `s.buffs` et du rang ; units.js/combat.js les appliquent déjà.
  - `s.buffs = [{ id, until, speed?, fireRate?, damage?, damageTaken? }]` · `s.disabledUntil` (IEM : ni moteur ni tir)
  - `s.rank` 0..3, `s.xp` (events.js) · `s.abilityReady` (w.t) (abilities.js)
  - `s.piloted: bool`, `s.pilot = { thrust -1..1, strafe -1..1, turn -1..1, boost, fire, aimId }` (ui/pilot.js écrit ;
    units.js pilote en arcade ; combat.js ne tire que si `pilot.fire`, sur `aimId` sinon l'ennemi le plus proche devant,
    dégâts ×1,25 pour récompenser le pilotage).
- combat.js exporte `damageShip(w, ship, dmg, killerOwner, killerShip)` et `damagePlanet(w, planet, dmg, impactPos)` ;
  émet un nouvel événement `{type:'kill', killerId, killerOwner, killerType, victimId, victimType, victimOwner, pos, piloted}`.

## Fichiers et propriétaires
| # | Fichier | Contenu |
|---|---|---|
| 1 | src/sim/abilities.js | pouvoirs de commandant + capacités de classe + buffs→mods + IA des pouvoirs |
| 2 | src/sim/events.js | objectifs dynamiques, événements à choix, vétérance |
| 3 | src/ui/pilot.js | mode pilotage (touche F) |
| 4 | src/ui/controls.js | mode ciblage + override caméra |
| 5 | src/render/fx.js | effets visuels des pouvoirs/capacités/rangs |
| 6 | src/ui/hud.js + hud.css | barre de pouvoirs, capacités, cartes d'événement, objectifs, fil des éliminations |
| 7 | src/audio.js | sons des nouveaux événements |

## 1. abilities.js (pur JS, sans three)
```js
export const POWERS = { orbitalStrike, emergencyShield, warpJump, repairDrones, overcharge }   // def: {id,name,desc,icon,cost,cooldown,target:'point'|'selection',radius?,range?}
export const SHIP_ABILITIES = { fighter:'afterburner', interceptor:'emp', cruiser:'missileBarrage', destroyer:'mainCannon' } + defs {id,name,desc,cooldown,target:'self'|'point'|'enemyShip',range?,radius?}
export function stepAbilities(w, dt)            // énergie (+regen/s, +5 par 'kill' du camp — lire w.events de type 'kill' émis au step précédent est impossible car vidés : compter via un champ interne w._killsByOwner rempli par events.js? → NON : abilities lit directement les 'kill' encore présents dans w.events au début de son step (main.js ne vide les événements qu'après le rendu, donc ceux des steps précédents de la même frame sont là — utiliser un index « déjà vu » w._abilKillIdx remis à 0 quand w.events.length diminue)
                                                 // buffs expirés, recalcul s.mods pour TOUS les vaisseaux (rang inclus : +8 % dégâts et -6 % dégâts subis par rang)
                                                 // effets différés dans w.effects : {kind, t0, tFire, ...} (frappe orbitale 2 s après, saut 2,5 s, canon 2 s de charge, missiles en vol 1,2 s)
                                                 // IA : chaque faction IA utilise ses pouvoirs (frappe sur le plus gros amas joueur, bouclier si en infériorité) — échelle w.diff.aiAggro
export function usePower(w, factionId, powerId, target) → {ok, error}   // target: {point:{x,y,z}} ou {shipIds:[...]} ; paie l'énergie, arme le cooldown, push dans w.effects, événement 'ability'
export function useShipAbility(w, shipIds, target) → {ok, used, error}  // tous les vaisseaux sélectionnés dont la capacité est prête ; target {point}|{shipId}|null
export function powerState(w, factionId) → [{id, name, desc, icon, cost, cooldown, readyIn, affordable, target}]  // pour le HUD
export function abilityState(w, shipIds) → {id, name, desc, target, readyCount, total, readyIn} | null           // capacité commune de la sélection (type majoritaire)
```
Valeurs : frappe orbitale coût 45, recharge 50 s, rayon 70, 2 s d'alerte puis 900 dégâts (×0,5 bord), aussi aux planètes
(dôme puis tourelles). Bouclier d'urgence 25/35 s : sélection +100 % bouclier max rechargé et dégâts subis ×0,5 pendant 8 s.
Saut de distorsion 35/45 s : sélection (≤ 40 vaisseaux) téléportée au point (portée 700 depuis le barycentre) après 2,5 s de
charge (les vaisseaux sont immobilisés pendant la charge). Drones de réparation 30/40 s : zone rayon 90, +5 % coque/s alliés,
10 s. Surcharge 30/40 s : sélection cadence ×1,6 et vitesse ×1,2 pendant 10 s.
Capacités : postcombustion (chasseur, 14 s, vitesse ×2,2 pendant 4 s) ; IEM (intercepteur, 20 s, ennemis chasseurs/
intercepteurs à ≤ 70 désactivés 3 s) ; salve de missiles (croiseur, 18 s, point ≤ 180, 10 missiles × 45 dégâts, rayon 35,
impact 1,2 s après) ; canon principal (destroyer, 26 s, cible vaisseau ≤ 280, 2 s de charge puis 1400 dégâts).
Événements émis : `{type:'ability', id, phase:'start'|'charge'|'impact'|'end', owner, pos, target?, radius?, shipIds?}`.

## 2. events.js (pur JS)
```js
export function stepEvents(w, dt)        // vétérance : lit les 'kill' (même technique d'index que abilities) → killer.xp += valeur (chasseur 1, intercepteur 1,5, croiseur 4, destroyer 10) ; rangs à 4/12/30 xp → s.rank, événement {type:'rankUp', shipId, owner, rank, pos} (+ notify joueur « Croiseur promu Vétéran »)
                                         // objectifs joueur : 1 actif à la fois (+1 bonus), nouveau ~25 s après le précédent ; types : capturer une planète (proche, neutre ou ennemie) en ≤ 4 min, détruire N vaisseaux ennemis en ≤ 3 min, défendre une planète menacée 90 s, construire X, éliminer un destroyer ; récompense ressources + énergie de commandement ; {id, kind, text, progress, goal, expiresT, reward:{metal,crystal,deut,energy}, state:'active'|'done'|'failed'} ; événements {type:'objective', phase:'new'|'done'|'failed', id, text}
                                         // événements à choix : premier à ~90 s puis toutes les 150–240 s ; w.pendingEvent = {id, title, text, choices:[{label, hint}], expiresT (45 s), defaultChoice}; le jeu continue ; à expiration → choix par défaut. Au moins 8 événements variés (épave à récupérer avec risque d'embuscade, transfuge d'Orion offrant 3 croiseurs contre du cristal, tempête solaire : boucliers -50 % 30 s ou replier la flotte, marchands pirates, signal de détresse d'une colonie neutre qui se rallie si on la défend, prototype d'arme expérimental, mutinerie IA qui affaiblit une faction, comète riche en deutérium…). Effets via spawnShip, ressources, buffs (s.buffs), énergie, notify ; événement {type:'storyEvent', phase:'open'|'resolved', id, choice}
export function resolveChoice(w, eventId, choiceIndex) → {ok, outcomeText}
export const RANKS = [{name:'Recrue'},{name:'Aguerri'},{name:'Vétéran'},{name:'Élite'}]
```
Structure les événements comme des données (`EVENT_DEFS = [{id, title, text(w), choices:[{label, hint, apply(w, rng)}], weight, condition(w)}]`) : le futur mode histoire les réutilisera.

## 3. ui/pilot.js
`export function createPilot(ctx, world, views, controls)` → `{ update(dt), dispose(), enter(shipId), exit(), get active() }`.
Touche **F** (hors champ texte) : entre en pilotage du vaisseau joueur le plus puissant de la sélection (sinon ressort).
Pendant le pilotage : `world.pilotId`, `ship.piloted = true`, `ship.pilot` mis à jour chaque frame ; ZQSD **et** WASD
(Z/W poussée, S recul, Q/A et D virer, A/E? → strafe = A/E en AZERTY et Q/E en QWERTY : utiliser `e.code` KeyW/KeyS/KeyA/KeyD
pour poussée/virage et KeyQ/KeyE pour le strafe), Maj = boost, clic gauche maintenu = tir, la souris vise : `aimId` = vaisseau
ennemi le plus proche du rayon souris (aide à la visée, cône 6°), réticule HTML qui suit la souris + marqueur sur la cible
verrouillée ; clic droit = capacité de classe (`useShipAbility(world,[id], cible)`) ; **F** ou **Échap** = sortir.
Caméra : `controls.setCameraOverride((camera, dt) => …)` caméra de poursuite fluide derrière/au-dessus du vaisseau
(distance ∝ taille), léger roulis dans les virages, FOV qui s'ouvre en boost ; `controls.setCameraOverride(null)` à la sortie.
Si le vaisseau meurt : sortir proprement (bannière « Vaisseau perdu »), garder la caméra sur l'explosion 1 s.
Le module dessine son HUD minimal (réticule, barre coque/bouclier, vitesse, nom « PILOTAGE — Croiseur ») dans un div
`.pilot-hud` (pointer-events none) ajouté à document.body ; masque `#hud .hud-panel` sauf la barre du haut pendant le pilotage.

## 4. controls.js (ajouts)
- `beginTargeting({ kind:'point'|'enemyShip'|'allyArea', radius, color, range:{ from:{x,z}, max }, label, onPick(target), onCancel() })` :
  réticule au sol qui suit le curseur (cercle du rayon, couleur, hachuré rouge si hors portée), libellé HTML près du curseur,
  clic gauche = valider (`{point}` ou `{shipId}`), clic droit/Échap = annuler. Pendant le ciblage la sélection normale est suspendue.
- `cancelTargeting()`, `isTargeting()`.
- `setCameraOverride(fn | null)` : si présent, `update()` appelle `fn(camera, dt)` au lieu de positionner la caméra
  (mais garde secousse caméra additive), et ignore pan/zoom/rotation/sélection.
- Raccourcis : **R** = capacité de classe de la sélection (via un callback `controls.onAbilityKey` que le HUD fournit), ne pas
  intercepter F (pilot.js) ni F2–F6 (HUD).

## 5. fx.js (ajouts) — consomme `ability` / `rankUp` / `kill`
Frappe orbitale : cercle d'alerte rouge clignotant au sol + faisceau de visée fin depuis le ciel pendant 2 s, puis colonne
de lumière massive + explosion énorme + onde de choc (secousse caméra). Bouclier d'urgence : bulle hexagonale cyan autour de
chaque vaisseau concerné pendant la durée (suivre `world.shipsById`). Saut : charge (anneaux qui se resserrent, lueur) puis
traînée lumineuse + flash à l'arrivée. Drones : disque vert pulsant + petites lueurs qui orbitent. Surcharge : aura orange
crépitante. Postcombustion : flamme bleue longue. IEM : anneau bleu électrique qui s'étend + arcs sur les cibles désactivées.
Missiles : vrais petits missiles avec traînée de fumée en arc vers la cible puis explosions. Canon principal : charge (sphère
qui grossit à la proue) puis rayon épais + impact énorme. Rang : gerbe dorée + chevrons qui montent. Kill du vaisseau piloté :
petit « marqueur de frappe » (croix) à l'impact.

## 6. hud.js (ajouts)
- Barre de pouvoirs (bas-centre, au-dessus du commandement de flotte) : jauge d'énergie de commandement, 5 boutons (icône,
  nom au survol avec description/coût/recharge, balayage circulaire de recharge, grisé si énergie insuffisante), touches
  **F2–F6**. Clic → `controls.beginTargeting` (point) ou exécution directe (sélection) → `usePower(world, 0, id, target)` ;
  erreur en toast.
- Bouton capacité de classe (dans le panneau de flotte) + touche **R** : `abilityState` (nom, prêts x/y, recharge) →
  ciblage si besoin → `useShipAbility`. Bouton **« Piloter (F) »** quand des vaisseaux sont sélectionnés.
- Carte d'événement à choix (centre-droit, illustrée d'une icône, titre, texte, 2–3 boutons, compte à rebours) depuis
  `world.pendingEvent` → `resolveChoice` ; affiche le texte de résultat.
- Suivi d'objectifs (haut-gauche sous la barre) : texte, progression, minuteur, récompense ; animation « Objectif accompli ».
- Fil des éliminations (haut-droite, 5 lignes, 4 s) à partir des 'kill' impliquant le joueur ; rang des vaisseaux
  (chevrons) dans les cartes de flotte ; toast « promu ».
- Tutoriel contextuel léger (une fois) : 1re fois que des vaisseaux sont sélectionnés → « Appuyez sur F pour piloter, R
  pour la capacité » ; 1re énergie ≥ 45 → « Frappe orbitale disponible (F2) ».

## 7. audio.js (ajouts)
Sons pour `ability` (par id et phase : alarme de frappe orbitale + impact sub énorme, charge montante + décharge du canon,
whoosh de saut, bulle de bouclier, IEM électrique, missiles), `rankUp` (fanfare courte), `objective` (nouveau / accompli /
échoué), `storyEvent` open (signal radio), `kill` par le vaisseau piloté (petit « tic » satisfaisant), pilotage : grondement
moteur continu proportionnel à la poussée du vaisseau `world.pilotId`.

## Règles
- Ne JAMAIS changer les signatures existantes. Pas d'allocation par frame dans les boucles chaudes. `node --check` sur vos fichiers.
- Modules sim : tests node dans `tests/` (createWorld + step). Modules UI/rendu : tester si possible avec
  `node tools/serve.js <port>` + navigateur ; console : `NV3.api.start({difficulty:'normal'})`, `NV3.advance(s)`, `NV3.world`,
  `NV3.controls`, `NV3.views`. Rapport final ≤ 150 mots.

## 8. Mode histoire « boucles à choix » (demande utilisateur : boucles façon Stanley Parable, choix qui transforment l'histoire)
Contenu 100 % ORIGINAL (ne reprendre aucune réplique, blague, situation ni personnage de The Stanley Parable).
Concept : **ÆON**, l'IA de la station, narre la partie (sous-titres + voix optionnelle `speechSynthesis` fr-FR). Chaque partie
est un **cycle**. ÆON donne des ordres ; obéir ou désobéir fait bifurquer l'histoire. Les fins redémarrent le système et
le cycle suivant **se souvient** (profil localStorage) : répliques, mise en place et événements changent.
Fichiers : `src/story/story.js` (logique) + `src/story/lines.js` (données : répliques, nœuds, fins). Pur JS, sans three.
```js
export function loadProfile() / saveProfile(p)        // localStorage 'novara3d_story' (try/catch) : { cycle, flags:{}, endings:{id:true}, stats:{obeyed, defied, ...} }
export function initStory(w)                           // appelé par main.js juste après createWorld en mode « histoire » : w.story = { cycle, node, flags, ordersGiven, lastOrder, mood:'calme'|'agacé'|'inquiet'|'complice'|'brisé', idleT } ; applique les variations du cycle (ex. cycle ≥ 2 : Orion commence plus fort ; après la fin « Rébellion » : ÆON coupe une partie du HUD au début…)
export function stepStory(w, dt)                       // appelé par world.step après stepEvents (si w.story) : machine à états de nœuds ; détecte obéissance/désobéissance aux ordres d'ÆON (ordre = objectif spécial : « Capturez <planète> », « Ne touchez pas à <planète> », « Restez sur Novara Prime », « Construisez un dôme »…), l'inaction (rien fait 180 s → branche), le pilotage dans le soleil (vaisseau piloté à < 60 du centre → fin « Icare »), les captures, pertes, victoires ; émet {type:'narrator', text, mood, priority, id} ; peut ouvrir un choix via w.pendingEvent = {..., source:'story'} ; déclenche les fins : w.outcome = { winner, t, ending:{ id, title, text } } + profil mis à jour
export function resolveStoryChoice(w, eventId, choiceIndex) → {ok, outcomeText}   // le HUD appelle ceci si pendingEvent.source === 'story' (sinon resolveChoice de events.js)
export function endingsCatalog() → [{id, title, hint, seen}]   // galerie des fins pour le menu
```
Au moins **7 fins** (dont 3 secrètes), ex. : « Le Commandant parfait » (obéir à tout et gagner), « Insubordination »
(désobéir 3 fois → ÆON vous retire le commandement : fin), « Le Silence » (ne rien faire 3 min), « Icare » (piloter dans le
soleil), « Le Pacte » (choisir de négocier avec une faction lors d'un choix-clé et l'épargner jusqu'au bout), « Boucle »
(atteindre le cycle 5 : ÆON reconnaît la boucle et vous propose de la briser), « Fin vraie » (débloquée seulement après
avoir vu 4 fins : le dernier choix éteint ÆON). ÆON réagit au numéro de cycle et aux fins déjà vues (répliques dédiées).
Ton : ironique, mélancolique, parfois touchant ; répliques courtes (≤ 140 caractères), ~120 répliques au total, pas de spam
(file d'attente avec priorités, au plus 1 réplique / 6 s sauf priorité haute).
Intégration : le menu du HUD propose **« Mode histoire — Cycle N »** (api.start({difficulty, story:true})) et
**« Escarmouche »** (sans narrateur) + galerie des fins ; le HUD affiche les sous-titres d'ÆON (bas-centre, effet
machine à écrire, couleur selon l'humeur, glitch visuel si mood 'brisé') et la fin (titre + texte + « Cycle suivant »).
L'audio ajoute un « bip » radio par réplique et, si activée, la voix `speechSynthesis` (option dans le HUD, désactivée par défaut).
