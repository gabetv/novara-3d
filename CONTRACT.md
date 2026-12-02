# NOVARA 3D — team contract (READ FULLY before writing a line)

Real-time 3D space strategy in the browser (three.js r160, ES modules, no build step). One solar system, the
player (faction 0, cyan) vs 3 AI empires, ~12 planets on slow orbits. You build on planet slots, produce ships at
the orbital shipyard, select ships and order them live (move / attack / capture), battles play out in 3D.
Win: every AI faction has lost all its planets and ships. Lose: you have no planet left.
All player-facing text is **French**. Visual style = the concept art in `../game/assets/bg/*.jpg` (low-poly,
faceted planets, neon cyan UI, glowing engines, dark space with purple/teal nebula) — look at them.

## Files & owners (write ONLY your file(s))

| File | Owner | Exports |
|---|---|---|
| index.html, src/main.js, src/config.js, src/data.js, src/core/util.js, src/sim/world.js | lead | see below |
| src/sim/economy.js | agent 1 | stepEconomy, refreshDefense, planetIncome, buildingCost, buildingTime, canAfford, orderBuild, orderShip, cancelQueue, shipyardLevel, availableShips, slotActions |
| src/sim/units.js | agent 2 | spawnShip, stepUnits, issueOrder, formationOffsets |
| src/sim/combat.js | agent 3 | stepCombat, shipPower, planetThreat |
| src/sim/ai.js | agent 4 | stepAI |
| src/render/scene.js | agent 5 | createScene — **sole owner of renderer, lights, tone mapping, bloom/post, sky, sun** |
| src/render/planets.js | agent 6 | createPlanetViews |
| src/render/ships.js | agent 7 | createShipViews, shipGeometry |
| src/render/fx.js | agent 8 | createFx |
| src/ui/controls.js | agent 9 | createControls |
| src/ui/hud.js + src/ui/hud.css | agent 10 | createHud |

Tests: `tests/<module>.test.mjs` run with `node` (sim modules are pure → testable in node). Syntax check every file
with `node --check <file>` (works for ES modules). Render/UI modules import `three` — they can't run in node, so
be extra careful and keep them simple and defensive.

## Coordinates & units
Y is up. The system plane is XZ (y≈0). Sun at origin, radius 22. Planets orbit at r 90..640, radius 6.5–17.
Ship speeds 10–32 units/s. Ships fly at y = 0 ± small offsets (formations may use ±6 in y for depth).
Time: sim seconds. Fixed step `SIM.dt = 1/30` × game speed. Never use Date.now() in sim.

## World state (src/sim/world.js — exact shape, plain objects, no three.js in sim)
```js
world = {
  seed, t /*sim seconds*/, speed /*0 pause,1,2,4*/, difficulty, diff /*DIFFICULTY entry*/, alpha /*0..1 render interp*/,
  factions: [{ id, name, leader, color, player:bool, res:{metal,crystal,deut}, income:{metal,crystal,deut} /*per s, set by economy*/, alive:true, homeId, ai:{} /*AI scratch*/ }],
  planets: [{ id /* = index */, name, type, radius, orbit:{r, speed, phase, incl}, pos:{x,y,z} /*updated each step*/,
              owner /* -1 neutral, else faction id */, home:bool,
              slots: [{ b: buildingId|null, lvl: 0..5 }],
              queue: [ {kind:'build', slot, b, toLvl, t /*remaining s*/, total, cost}
                     | {kind:'ship', ship, t, total, cost} ],          // processed FIFO, only queue[0] progresses
              defense: { turretHp, turretHpMax, dome, domeMax, dps, range },
              capture: { by: -1 | factionId, p: 0..1 }, rally: null | {x,y,z}, spin }],
  ships: [Ship], shipsById: Map<id, Ship>, nextId,
  events: [Event],                          // filled by sim during steps, consumed+cleared by main.js once per frame
  selection: { ships: Set<id>, planetId: null|id },   // player UI selection (controls.js writes, hud reads)
  outcome: null | { winner: factionId, t },
  stats: { shipsBuilt, shipsLost, kills, planetsCaptured, planetsLost },   // player perspective
}
Ship = { id, type, owner, pos:{x,y,z}, ppos:{x,y,z} /*pos at start of last step, for interpolation*/, vel:{x,y,z}, yaw /*radians, heading on XZ: forward = (cos yaw, 0, sin yaw)*/,
         hull, hullMax, shield, shieldMax, lastHitT, order:{type:'idle'|'move'|'attack'|'attackPlanet'|'defend', point?, shipId?, planetId?},
         targetId: null|shipId, targetPlanetId: null|planetId, cd /*weapon cooldown*/, form:{x,y,z} /*formation offset*/, dead:false, bornT }
```
World helpers exported by world.js (import them): `newId(w)`, `getShip(w,id)`, `getPlanet(w,id)`, `getFaction(w,id)`,
`player(w)`, `isEnemy(a,b)` (a !== b; neutral -1 is hostile to all), `addEvent(w,ev)`, `notify(w,text,kind,factionId)`,
`addShip(w,ship)`, `planetPosAt(p,t,out)`. Dead ships: set `ship.dead = true`; world.step removes them after combat.
Step order each tick: planets move → `stepEconomy` → `stepAI` → `stepUnits` → `stepCombat` → remove dead.

### Events (render + HUD read them; sim modules push them via addEvent)
- `{type:'fire', from:{x,y,z}, to:{x,y,z}, owner, weapon:'laser'|'heavy'|'beam'|'turret', hit:true|false}`
- `{type:'hit', pos, owner /*victim owner*/, shield:bool}` · `{type:'explode', pos, size /*1 fighter..8 destroyer*/, owner}`
- `{type:'spawn', pos, shipId, owner}` · `{type:'built', planetId, b, lvl, owner}`
- `{type:'captured', planetId, owner, prev}` · `{type:'notify', text, kind:'info'|'good'|'bad'|'warn', factionId}`
- `{type:'domeHit', planetId, pos}` · `{type:'turretDown', planetId}`

## Sim API (pure, `import { … } from './world.js'` for helpers, data from '../data.js', config from '../config.js')
**economy.js (agent 1)**
- `stepEconomy(w, dt)`: income per owned planet = ECON.baseIncome + Σ building income × level-scaling `inc·lvl·1.18^(lvl-1)` × planet type bonus × (AI: w.diff.aiIncome); add to faction res, store `faction.income`. Progress `queue[0]` (shipyard level speeds ship builds +25 %/lvl above 1); on completion: building → set slot lvl, `refreshDefense`, event 'built' (+ notify for player); ship → `spawnShip(w, type, owner, pos near planet)` then if `planet.rally` issue a move order, `w.stats.shipsBuilt++` for player. Dome regen.
- `refreshDefense(w, p, fill=false)`: recompute `p.defense` max values from turrets/dome (turretHpMax = Σ hp·lvl, dps = Σ dps·lvl, range = max range, domeMax = hp·lvl); keep current hp ratio (fill → full).
- `buildingCost(b, lvl)`, `buildingTime(b, lvl)`, `canAfford(f, cost)`, `planetIncome(w, p)` → {metal,crystal,deut}/s.
- `orderBuild(w, planetId, slot, b)` → `{ok, error}`: build new in empty slot (b required) or upgrade existing (b omitted/same) up to ECON.maxLevel; respects `max:1`, queue limit, owner must exist (any faction, AI uses it too), pays now.
- `orderShip(w, planetId, shipType, count=1)` → `{ok, error, queued}`: needs shipyard level ≥ ship.shipyard; pays per ship; adds `count` queue items (respect maxQueue: clamp).
- `cancelQueue(w, planetId, index)` → refund (ECON.refundRatio). `shipyardLevel(p)`, `availableShips(p)` → ids allowed.
- `slotActions(w, p, slot)` → array `{b, lvl, cost, time, ok, reason}` of what can be built/upgraded there (for HUD).
- French error strings: 'Ressources insuffisantes', 'File pleine', 'Niveau maximum atteint', 'Chantier orbital requis (niv. X)', 'Déjà construit sur cette planète'.

**units.js (agent 2)**
- `spawnShip(w, type, owner, pos)` → Ship (full shape above, ids via newId, addShip, event 'spawn').
- `issueOrder(w, shipIds, order)`: order `{type:'move', point}` | `{type:'attack', shipId}` | `{type:'attackPlanet', planetId}` | `{type:'defend', planetId}` | `{type:'stop'}`. Assigns formation offsets (`formationOffsets(n, spacing)` — a disc/wedge, bigger ships spaced more) so groups don't stack.
- `stepUnits(w, dt)`: copy pos→ppos first. Steering: accelerate toward the goal (order point + form, a target ship, or an orbit slot around a planet: radius `p.radius*COMBAT.orbitDistance + 8 + |form|`, circling slowly), max speed from data, turn rate limits yaw change, arrive/brake smoothly, separation from nearby friendlies (cheap grid), avoid flying through the sun (r < 40) and planets. Ships in 'attack' order chase into weapon range then keep orbiting the target at ~0.8 × range. Idle ships with a `targetId` (set by combat auto-aggro) behave like attack but return to their spot when the target dies. 'defend' → orbit the planet. Moving planets: orbit/attack positions follow `p.pos`.

**combat.js (agent 3)**
- `stepCombat(w, dt)`: spatial hash of ships; for each ship with cd ≤ 0: choose target (order target if valid & in range, else current targetId, else nearest enemy ship in weapon range, else enemy planet with defense in range if order is attackPlanet/idle near it). Fire: damage × `vs` multiplier; shield absorbs first, then hull; set lastHitT; push 'fire' + 'hit' events; on death: `dead = true`, 'explode' event, stats (kills / shipsLost for player). Idle ships: acquire `targetId` within COMBAT.aggroRange (units.js then chases).
- Planets: turrets (defense.dps, range) fire at the nearest enemy ship within range (event weapon:'turret' from a point on the planet surface facing the target). Damage to planets: dome absorbs first ('domeHit'), then turretHp; when turretHp hits 0 → 'turretDown' event (turrets stay at 0 until rebuilt/repaired: owner planets repair turretHp at 2 %/s if no enemy ship within 150).
- Shields regen after COMBAT.shieldRegenDelay at shieldRegenRate.
- Capture: a planet not owned by X, with turretHp ≤ 0, with ships of X within orbit range (radius·2.6+20) and NO ships of the owner (or other hostile factions) there → `capture.by = X`, `p += dt / COMBAT.captureTime × min(4, 1 + 0.25·(n-1))`; contested → decays. At 1: owner = X, queue cleared, turretHp stays 0 (new owner rebuilds), event 'captured' + notify (good for player capture, bad for player loss), stats.
- Faction elimination: faction with no planets and no ships → `alive=false`, notify. `w.outcome = {winner:0,t}` when all AIs dead; `{winner:-1,t}` when player has no planet left.
- `shipPower(s)` → number; `planetThreat(w, p, faction)` → enemy power near p (for AI/HUD).
- Performance: 600 ships at 30 Hz must stay under 3 ms per step (use a grid, avoid allocations in loops).

**ai.js (agent 4)**
- `stepAI(w, dt)`: for each alive non-player faction, think every ~2–4 s × w.diff.aiThink: (1) economy: keep queues busy on each planet (mines first, then shipyard upgrades, turrets on threatened planets, dome on home), (2) build ships at shipyards (mix by personality & what enemies field), (3) military: keep a home defense group, gather an attack group at home; when its power > 1.5× the target's defense+nearby enemy power (× w.diff.aiAggro scaling), attack: nearest neutral planet early, later the weakest enemy planet (player included); capture by staying in orbit (order attackPlanet). Retreat when outnumbered < 0.5×. (4) defend: if a planet is under attack, send nearby ships. Grace period: no AI attack on PLAYER planets during the first 240 s (difficile 150 s, facile 420 s).
- Uses only exported APIs (orderBuild, orderShip, issueOrder, shipPower, planetThreat…).

## Render API (import * as THREE from 'three'; addons from 'three/addons/...')
`ctx` (from scene.js) = `{ THREE, renderer, scene, camera, composer, dom /*canvas*/, container, render(dt), resize(), layers:{ world, fx }, palette }`.
Each view factory returns `{ update(world, dt), dispose(), ... }`. Read sim state, never mutate it (except nothing).
Interpolate ship positions: `pos = ppos + (pos - ppos) * world.alpha`.

**scene.js (agent 5)**: WebGLRenderer (antialias, sRGB output, ACESFilmic tone mapping, exposure ~1.1), PerspectiveCamera (fov 45, near 1, far 6000), EffectComposer + RenderPass + UnrealBloomPass (QUALITY.*, FEATURES.bloom) + OutputPass. Sky: big inverted sphere with a procedural nebula shader (purple/teal clouds like the concept art, FEATURES.nebula) + 3 layers of star Points (twinkle). Sun at origin: faceted low-poly icosahedron (flatShading) with emissive orange/yellow vertex colors, slow rotation, bright corona sprite/glow shell (bloom makes it shine), PointLight at the sun (decay 0, intensity tuned) lighting planets from the center + soft hemisphere/ambient so night sides are dark blue not black. `palette` = {cyan:'#5ef2e8', factions: [...] from data}. `render(dt)` animates sky/sun then composer.render().

**planets.js (agent 6)**: `createPlanetViews(ctx, world)` → `{ update, dispose, pickables /*Mesh[] with userData.planetId*/, meshFor(id) }`.
Per planet: low-poly icosphere (detail 3–4) with flatShading and vertex colors from noise terrain (palette per type: oceans/land/peaks, lava cracks emissive for volcanic, bands for gas giants + a ring), thin atmosphere fresnel shell, orbit line (dashed cyan, low opacity, brighter for owned planets), owner ring (flat ring around the planet colored by owner, pulsing when under capture, progress arc for capture.p), 3D low-poly buildings placed on the surface at slot positions (mine rig, crystal dome w/ purple glowing crystals, deut platform, shipyard frame in orbit, turret, shield dome = translucent hex-pattern sphere over the planet when domeMax>0, flickers on 'domeHit') — FEATURES.planetBuildings. Asteroid belt: InstancedMesh of faceted rocks at MAP.beltRadius (FEATURES.asteroidBelt). Planet selected (world.selection.planetId) → bright cyan ring. Planets spin slowly.

**ships.js (agent 7)**: `createShipViews(ctx, world)` → `{ update, dispose, pick(raycaster) → shipId|null, positionOf(id) }`.
Procedural low-poly models per type (fighter: arrow/delta wing; interceptor: forward-swept twin-boom; cruiser: long hull with turrets & bridge; destroyer: massive layered hull like the concept's heavy destroyer) built from merged primitives with flatShading; hull grey-blue metal + faction-coloured emissive stripes/engine glow. Render with one InstancedMesh per type (instance color = faction tint on stripes via a second instanced mesh or vertex colors), capacity grows as needed. Engine glow: additive sprites/points behind each ship (FEATURES.engineTrails) bright enough for bloom. Selection: cyan ring under selected ships; small hull bar billboard for damaged/selected ships. Orientation from yaw (+ bank when turning). Scale by data size.

**fx.js (agent 8)**: `createFx(ctx, world)` → `{ consume(events), update(dt), dispose() }`. Pools (no per-shot allocations): laser bolts (short glowing streaks travelling from→to in ~0.15–0.3 s, faction colour; 'heavy' thicker orange-ish core, 'beam' a 0.25 s continuous beam, 'turret' plasma balls), hit sparks, shield flashes (small cyan hex bubble), explosions (additive particle burst + flash light-ish sprite + expanding shock ring + debris shards scaled by size), spawn warp flash, capture shockwave on 'captured', dome ripple on 'domeHit'. Cap concurrent particles (e.g. 4000) gracefully.

## UI API
**controls.js (agent 9)**: `createControls(ctx, world, views)` → `{ update(dt), dispose(), focus(point, dist, instant), setEnabled(bool) }`.
RTS camera orbiting a focus point on the XZ plane: pitch clamp 35°–80°, distance 40–1400 (wheel zoom toward cursor, smooth), WASD/arrows + screen-edge pan (speed scales with distance), Q/E or middle-drag rotate, Space = focus selection, H = home planet, double-click planet = focus it close. Follows a planet's motion when focused on it.
Selection (left button): click ship/planet (ships first, via views.ships.pick; planets via raycast on views.planets.pickables), drag = box select (screen-space rectangle drawn as an HTML div `.sel-box`, selects player ships whose projected position is inside), shift = add, double-click ship = select all of that type on screen, Ctrl+1..9 save group / 1..9 recall, Esc clear. Writes `world.selection`, emits `bus.emit('selection', world.selection)`.
Orders (right button, player ships selected): on enemy ship → attack; on planet → own: defend, other: attackPlanet; on empty space → move to the point on the y=0 plane. Right-click with a player planet selected and no ships → set rally point. Show an order marker (expanding ring at the point, green move / red attack) via a small three.js mesh pool. Hotkeys: S stop. Ignore input when typing in an input or when the pointer is over HUD panels (`e.target.closest('.hud-panel')`).

**hud.js + hud.css (agent 10)**: `createHud(root, api)` → `{ setWorld(world, controls), update(dt), consume(events), showMenu(), showOutcome(outcome) }`.
Glass panels like the concept art (dark navy translucent, cyan neon edges, Rajdhani/Exo 2, uppercase letter-spaced titles). Panels get class `hud-panel` and `pointer-events:auto`.
- Main menu (over the live system): big "NOVARA" logo, difficulty choice (Facile/Normal/Difficile), "Lancer la partie" → api.start({difficulty}); short controls help.
- Top bar: resources Métal/Cristal/Deutérium with icons and +rate/s, game clock, speed buttons (⏸ ×1 ×2 ×4 → world.speed), planets owned count, menu button.
- Left: "Emplacements orbitaux" planet list (number badge coloured by type, name, owner colour dot) — click selects & focuses.
- Right context panel: planet selected → name/type/owner, income, defense bars (dome, turrets), capture progress, slot grid (each slot: building icon+name+lvl or "Libre"; click → menu of `slotActions`), ship production buttons (availableShips with cost & time), queue with progress and cancel, rally hint. Ships selected → fleet card grid per type (count, avg hull/shield bars like the battle concept), stance buttons Stop. Nothing → tips.
- Bottom-right minimap (canvas, top-down, planets/ships dots coloured, camera frustum rect; click → controls.focus).
- Notifications feed (from 'notify' events where factionId===0, plus 'captured' involving player), alert banner when a player planet is attacked.
- Outcome overlay (Victoire/Défaite with stats + "Rejouer" → api.start, "Menu" → api.menu).
- Help overlay (F1 / "?" button) with controls list.
