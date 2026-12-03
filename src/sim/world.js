// NOVARA 3D — world state + system generation + step orchestrator (lead). Pure JS, never imports three.js.
import { FEATURES, MAP, ECON, COMBAT, DIFFICULTY } from '../config.js';
import { FACTIONS, PLANET_TYPES, PLANET_NAMES, BUILDINGS, SHIPS, localizeFaction } from '../data.js';
import { rng, v3 } from '../core/util.js';
import { stepEconomy, refreshDefense } from './economy.js';
import { spawnShip, stepUnits } from './units.js';
import { stepCombat } from './combat.js';
import { stepAI } from './ai.js';
import { stepAbilities } from './abilities.js';
import { stepEvents } from './events.js';
import { initExplore, stepExplore } from './explore.js';
import { stepTech } from './tech.js';
import { initHappenings, stepHappenings } from './happenings.js';
import { initFog, stepFog, stepTraitRewards } from './fog.js';
import { assignTraits } from './traits.js';
import { initSwarm, stepSwarm } from './swarm.js';
import { stepColony } from './surface.js';
import { initPoi, stepExpeditions } from './expeditions.js';
import { initDiplomacy, stepDiplomacy } from './diplomacy.js';
import { initArchitects, stepArchitects } from './architects.js';
import { stepStory } from '../story/story.js';
import { stepCampaign } from './campaign.js';

/* ---------- helpers (used by every sim module) ---------- */
export const newId = (w) => w.nextId++;
export const getShip = (w, id) => w.shipsById.get(id) || null;
export const getPlanet = (w, id) => w.planets[id] || null;
export const getFaction = (w, id) => (id >= 0 ? w.factions[id] : null);
export const player = (w) => w.factions[0];
/** true when a and b are hostile owners (neutral -1 is hostile to everyone; same id never). */
export const isEnemy = (a, b) => a !== b;
export function addEvent(w, ev) { if (w.events.length < 4000) w.events.push(ev); }
export function notify(w, text, kind = 'info', factionId = 0, cat = null) { addEvent(w, { type: 'notify', text, kind, factionId, cat }); }
export function addShip(w, ship) { w.ships.push(ship); w.shipsById.set(ship.id, ship); return ship; }
export function removeDeadShips(w) {
  let n = 0;
  for (const s of w.ships) { if (s.dead) { w.shipsById.delete(s.id); w.selection.ships.delete(s.id); } else w.ships[n++] = s; }
  w.ships.length = n;
}

/** Planet position at time t (orbit on the XZ plane with a tiny inclination). */
export function planetPosAt(p, t, out = v3()) {
  const a = p.orbit.phase + (FEATURES.orbits ? p.orbit.speed * t : 0);
  out.x = Math.cos(a) * p.orbit.r;
  out.z = Math.sin(a) * p.orbit.r;
  out.y = Math.sin(a + p.orbit.phase) * p.orbit.r * p.orbit.incl;
  return out;
}

function makeSlots(n) { return Array.from({ length: n }, () => ({ b: null, lvl: 0 })); }

/* ---------- world creation ---------- */
export function createWorld({ seed = (Math.random() * 2 ** 31) >>> 0, difficulty = 'normal' } = {}) {
  const r = rng(seed);
  const w = {
    seed, t: 0, speed: 1, difficulty, diff: DIFFICULTY[difficulty] || DIFFICULTY.normal,
    factions: [], planets: [], ships: [], shipsById: new Map(), nextId: 1,
    events: [], selection: { ships: new Set(), planetId: null },
    outcome: null,
    objectives: [], pendingEvent: null, eventLog: [], effects: [],   // ENGAGE.md (events.js / abilities.js)
    pilotId: null,                                                   // ship id currently piloted by the player
    stats: { shipsBuilt: 0, shipsLost: 0, kills: 0, planetsCaptured: 0, planetsLost: 0 },
  };
  const nAI = MAP.aiCount;
  FACTIONS.slice(0, nAI + 1).forEach((f) => {
    w.factions.push(localizeFaction({ ...f, res: { ...ECON.startRes }, income: { metal: 0, crystal: 0, deut: 0 }, alive: true, homeId: -1, ai: {},
      cmd: { energy: 40, max: 100, regen: 1.0, ready: {} } }));   // command energy for powers (ENGAGE.md)
  });

  // Planets: radii spread between orbitMin..orbitMax, alternating sides
  const names = [...PLANET_NAMES].sort(() => r() - 0.5);
  const types = Object.keys(PLANET_TYPES);
  const N = MAP.planetCount;
  for (let i = 0; i < N; i++) {
    const t01 = i / (N - 1);
    const orbitR = MAP.orbitMin + (MAP.orbitMax - MAP.orbitMin) * t01 + r.range(-12, 12);
    const period = MAP.orbitPeriodMin + (MAP.orbitPeriodMax - MAP.orbitPeriodMin) * t01;
    let type;
    if (t01 < 0.2) type = r.pick(['volcanic', 'desert']);
    else if (t01 < 0.6) type = r.pick(['terran', 'desert', 'ocean', 'terran']);
    else type = r.pick(['ice', 'gas', 'ocean', 'gas']);
    const T = PLANET_TYPES[type];
    const radius = type === 'gas' ? r.range(36, 44) : r.range(20, 28);
    const p = {
      id: i, name: names[i % names.length], type, radius,
      orbit: { r: orbitR, speed: (Math.PI * 2) / period, phase: (i * 2.399963 + r() * 0.6) % (Math.PI * 2), incl: r.range(-0.015, 0.015) },
      pos: v3(), owner: -1, home: false,
      slots: makeSlots(r.int(T.slots[0], T.slots[1])),
      queue: [],
      defense: { turretHp: 0, turretHpMax: 0, dome: 0, domeMax: 0, dps: 0, range: 0 },
      capture: { by: -1, p: 0 },
      rally: null,
      spin: r.range(0.02, 0.06),
    };
    planetPosAt(p, 0, p.pos);
    w.planets.push(p);
  }

  // Homes: player + AIs on non-gas planets of the mid/outer band, spread in angle
  const candidates = w.planets.filter((p) => p.type !== 'gas' && p.orbit.r > MAP.orbitMin + 120);
  const homes = [];
  for (let f = 0; f <= nAI; f++) {
    const target = (f / (nAI + 1)) * Math.PI * 2 + r() * 0.4;
    let best = null, bestD = Infinity;
    for (const p of candidates) {
      if (homes.includes(p)) continue;
      const a = Math.atan2(p.pos.z, p.pos.x);
      let d = Math.abs(((a - target + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (homes.some((h) => Math.abs(h.orbit.r - p.orbit.r) < 40)) d += 0.8;
      if (d < bestD) { bestD = d; best = p; }
    }
    homes.push(best);
  }
  homes.forEach((p, f) => {
    p.owner = f; p.home = true; w.factions[f].homeId = p.id;
    if (p.slots.length < 6) p.slots = makeSlots(6);
    p.slots[0] = { b: 'metalMine', lvl: 2 };
    p.slots[1] = { b: 'crystalMine', lvl: 1 };
    p.slots[2] = { b: 'shipyard', lvl: 1 };
    p.slots[3] = { b: 'turret', lvl: 2 };
    p.slots[4] = { b: 'shieldDome', lvl: 1 };
    p.name = f === 0 ? 'Novara Prime' : p.name;
  });

  // Neutral worlds: some mines + turrets as a garrison
  w.planets.forEach((p) => {
    if (p.owner !== -1) return;
    const turrets = r.int(1, 2) + (p.orbit.r > 400 ? 1 : 0);
    let k = 0;
    for (let i = 0; i < turrets && k < p.slots.length; i++) p.slots[k++] = { b: 'turret', lvl: r.int(1, 2) };
    if (k < p.slots.length && r() < 0.7) p.slots[k++] = { b: r.pick(['metalMine', 'crystalMine', 'deutRig']), lvl: r.int(1, 3) };
  });
  // Beginner-friendly first target (the first objective points at it): the independent world nearest the player
  // that is NOT an AI's own nearest neutral (their early-game target), left undefended and reserved
  // for the player for the first minutes (ai.js skips it), so the 4 starting fighters can take it. No rng used here.
  {
    const h0 = homes[0];
    const d2 = (a, b) => (a.pos.x - b.pos.x) ** 2 + (a.pos.z - b.pos.z) ** 2;
    const aiFirst = new Set();
    homes.forEach((h, f) => {
      if (f === 0) return;
      let best = null, bd = Infinity;
      for (const p of w.planets) if (p.owner === -1 && d2(p, h) < bd) { bd = d2(p, h); best = p; }
      if (best) aiFirst.add(best.id);
    });
    const neutrals = w.planets.filter((p) => p.owner === -1).sort((a, b) => d2(a, h0) - d2(b, h0));
    const first = neutrals.find((p) => !aiFirst.has(p.id)) || neutrals[0];
    if (first) {
      first.reservedFor = 0;
      w.firstTargetId = first.id;
      // an undefended outpost: no turrets (the 4 starting fighters lose to even one), a mine worth taking
      first.slots = first.slots.map((sl) => (sl.b === 'turret' ? { b: null, lvl: 0 } : sl));
      if (!first.slots.some((sl) => sl.b)) first.slots[0] = { b: 'metalMine', lvl: 2 };
      // progressive difficulty: the next two independents nearest the player keep a single level-1 turret
      // (the second and third captures come in a few minutes instead of ten)
      let k = 0;
      for (const p of neutrals) {
        if (p === first || aiFirst.has(p.id)) continue;
        let kept = false;
        p.slots = p.slots.map((sl) => {
          if (sl.b !== 'turret') return sl;
          if (kept) return { b: null, lvl: 0 };
          kept = true;
          return { b: 'turret', lvl: 1 };
        });
        if (++k >= 2) break;
      }
    }
  }
  assignTraits(w);   // hidden planet traits (own rng stream), before the defences (fortified moons)
  w.planets.forEach((p) => refreshDefense(w, p, true));

  // Starting ships
  homes.forEach((p, f) => {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const d = p.radius * COMBAT.orbitDistance + 8;
      spawnShip(w, 'fighter', f, { x: p.pos.x + Math.cos(a) * d, y: 0, z: p.pos.z + Math.sin(a) * d });
    }
  });
  w.stats.shipsBuilt = 0;
  initExplore(w);   // solid asteroids + relics (own rng stream)
  initHappenings(w);   // raids, mothership, comets, solar storms (own rng stream)
  initSwarm(w);        // the Swarm: a common enemy that wakes up after ~7 min (own rng stream)
  initArchitects(w);   // phase 6: the Architects' city on an ocean world
  initDiplomacy(w);    // phase 4: attitudes, truces and alliances with the AI empires
  initPoi(w);          // phase 3: sites to explore on the planets' surfaces
  initFog(w);          // fog of war: the game starts in a small charted pocket around Novara Prime
  return w;
}

/* ---------- step ---------- */
export function step(w, dt) {
  // a combat-decided outcome (victory/defeat) still goes through the story so it can turn it into an ending
  if (w.outcome) { if (w.story && !w._storySawOutcome) { w._storySawOutcome = true; stepStory(w, 0); } return; }
  if (w.phase === 'colony') { stepColony(w, dt); return; }   // ground phase: the space war waits (sim/surface.js)
  w.t += dt;
  for (const p of w.planets) planetPosAt(p, w.t, p.pos);
  stepEconomy(w, dt);
  stepTech(w, dt);        // research
  if (FEATURES.ai) stepAI(w, dt);
  stepUnits(w, dt);
  stepExplore(w, dt);     // asteroid collisions, relic pickups
  stepHappenings(w, dt);  // raids, mothership, comet, solar storm
  stepCombat(w, dt);
  stepArchitects(w, dt);  // phase 6: rooms waking, transit arch recharge
  stepExpeditions(w, dt); // phase 3: expeditions on the ground report back
  stepSwarm(w, dt);       // the Swarm: nest production, replication, assimilation
  stepTraitRewards(w);    // ruins / abandoned shipyard pay out on capture
  stepFog(w, dt);         // what the player sees and has charted
  // After combat so this step's 'kill' events are read before main.js clears w.events at the end of the frame.
  // (ship.mods computed here apply from the next step: one 33 ms step of lag, invisible.)
  stepAbilities(w, dt);   // energy, buffs → ship.mods, delayed power effects, AI powers
  stepEvents(w, dt);      // objectives, choice events, veterancy
  stepDiplomacy(w, dt);   // phase 4: attitudes, offers, allied help
  if (w.story) stepStory(w, dt);   // ÆON narrator, cycles, branching, endings (ENGAGE.md §8)
  if (w.campaign) stepCampaign(w, dt);   // scripted chapters, rival waves (sim/campaign.js)
  removeDeadShips(w);
}

export { BUILDINGS, SHIPS };
