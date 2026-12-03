// NOVARA 3D — combat (agent 3). Pure JS, never imports three.js.
// Targeting (spatial hash), firing with cooldowns, shields then hull, planet turrets and domes,
// shield regen, turret repair, capture, faction elimination and world outcome.
// Imports only config/data: world.js imports the other sim modules, so helpers are kept local (no cycle).
import { COMBAT, dominationNeed } from '../config.js';
import { SHIPS } from '../data.js';
import { addStrings, t as tx } from '../core/i18n.js';
import { traitCapture } from './traits.js';

addStrings({
  fr: {
    'cmb.n.turretsDown': 'Tourelles de {p} détruites !',
    'cmb.n.captured': '{p} capturée !',
    'cmb.n.lost': '{p} perdue !',
    'cmb.n.eliminated': '{f} a été anéanti',
  },
  en: {
    'cmb.n.turretsDown': 'Turrets on {p} destroyed!',
    'cmb.n.captured': '{p} captured!',
    'cmb.n.lost': '{p} lost!',
    'cmb.n.eliminated': '{f} has been wiped out',
  },
});

const CELL = 128;                    // spatial hash cell size (> most weapon ranges)
const grid = new Map();              // cell key -> Ship[] (rebuilt each step)
const pool = [];                     // recycled cell arrays (no per-step allocation)
const counts = new Int32Array(16);   // ships per owner around a point (capture)
const factionPlanets = new Int32Array(16);
const factionShips = new Int32Array(16);
const planetCd = new WeakMap();      // Planet -> turret cooldown (s); keeps planet shape untouched

const RETRY = 0.25;                  // s before a ship without target searches again
const TURRET_PERIOD = 0.5;           // planets fire one shot every 0.5 s
const REPAIR_RATE = 0.02;            // fraction of turretHpMax repaired per s
const REPAIR_SAFE = 150;             // no enemy ship within this distance to repair
const THREAT_RANGE = 200;            // planetThreat scan radius
const HIT_EVENT_CAP = 2500;          // skip non-essential 'hit' events above this
const EVENT_CAP = 4000;              // same cap as world.addEvent
const AGGRO_SLACK = 2.5;             // idle ships drop a target beyond aggroRange * this

let jitState = 12345;                // deterministic spread (no Math.random in sim)
function jit() {
  jitState = (jitState * 16807) % 2147483647;
  return (jitState / 2147483647) * 2 - 1;
}

/* ---------- local helpers (mirror world.js) ---------- */
function addEvent(w, ev) { if (w.events.length < EVENT_CAP) w.events.push(ev); }
function notify(w, text, kind, factionId) { addEvent(w, { type: 'notify', text, kind, factionId }); }
// lead: story « Le Pacte » — a faction with faction.ai.pact is at truce with the player (refreshed each stepCombat)
let PACT = 0;   // bitmask of faction ids at truce with faction 0
/** audit: exported so the commander powers use the same hostility test as the guns (truces, alliances) */
export function hostile(a, b) { return isEnemy(a, b); }
function isEnemy(a, b) {
  if (a === b) return false;
  if (PACT && ((a === 0 && b > 0 && (PACT >> b) & 1) || (b === 0 && a > 0 && (PACT >> a) & 1))) return false;
  return true;
}
function d2(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}
function dist(a, b) { return Math.sqrt(d2(a, b)); }
function copyV(a) { return { x: a.x, y: a.y, z: a.z }; }
function spreadPoint(pt, size) {
  return { x: pt.x + jit() * size * 0.3, y: pt.y, z: pt.z + jit() * size * 0.3 };
}
function fireEvent(w, from, to, owner, weapon) {
  addEvent(w, { type: 'fire', from, to, owner, weapon, hit: true });
}

/* ---------- spatial hash ---------- */
function cellKey(cx, cz) { return (cx + 4096) * 8192 + (cz + 4096); }

function buildGrid(w) {
  for (const arr of grid.values()) { arr.length = 0; pool.push(arr); }
  grid.clear();
  const ships = w.ships;
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    if (s.dead) continue;
    const k = cellKey(Math.floor(s.pos.x / CELL), Math.floor(s.pos.z / CELL));
    let arr = grid.get(k);
    if (!arr) { arr = pool.pop() || []; grid.set(k, arr); }
    arr.push(s);
  }
}

/** Nearest living ship hostile to `owner` within `range` (3D) of point `pt`. excl = ship to skip. */
function nearestEnemy(pt, owner, range, excl) {
  const cx = Math.floor(pt.x / CELL), cz = Math.floor(pt.z / CELL);
  const span = Math.ceil(range / CELL);
  let best = null, bd = range * range;
  for (let i = -span; i <= span; i++) {
    for (let j = -span; j <= span; j++) {
      const arr = grid.get(cellKey(cx + i, cz + j));
      if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const t = arr[k];
        if (t === excl || t.dead || !isEnemy(owner, t.owner)) continue;
        const d = d2(pt, t.pos);
        if (d <= bd) { bd = d; best = t; }
      }
    }
  }
  return best;
}

/** Fills `counts` with the number of living ships per owner within `range` of `pt`. */
function countAround(pt, range) {
  counts.fill(0);
  const cx = Math.floor(pt.x / CELL), cz = Math.floor(pt.z / CELL);
  const span = Math.ceil(range / CELL);
  const r2 = range * range;
  for (let i = -span; i <= span; i++) {
    for (let j = -span; j <= span; j++) {
      const arr = grid.get(cellKey(cx + i, cz + j));
      if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const t = arr[k];
        if (t.dead || t.owner < 0 || t.owner >= 16) continue;
        if (d2(pt, t.pos) <= r2) counts[t.owner]++;
      }
    }
  }
}

/* ---------- damage ---------- */
function killShip(w, t, killerOwner, killer) {
  if (t.dead) return;
  t.dead = true;
  t.hull = 0;
  const def = SHIPS[t.type];
  addEvent(w, { type: 'explode', pos: copyV(t.pos), size: def ? def.size : 2, owner: t.owner });
  // lead (ENGAGE.md): kill credit for veterancy, command energy, objectives and the kill feed
  addEvent(w, { type: 'kill', killerId: killer ? killer.id : null, killerOwner, killerType: killer ? killer.type : null,
    victimId: t.id, victimType: t.type, victimOwner: t.owner, pos: copyV(t.pos), piloted: !!(killer && killer.piloted),
    yaw: t.yaw || 0, vel: copyV(t.vel || { x: 0, y: 0, z: 0 }) });   // the wreck keeps the ship's heading and drift
  if (killerOwner === 0 && t.owner !== 0) w.stats.kills++;
  if (t.owner === 0) w.stats.shipsLost++;
}

/** Shield absorbs first, then hull. */
function hurtShip(w, t, dmg, killerOwner, killer) {
  if (t.mods) dmg *= t.mods.damageTaken;
  let absorbed = 0;
  if (t.shield > 0) {
    absorbed = Math.min(t.shield, dmg);
    t.shield -= absorbed;
    dmg -= absorbed;
  }
  if (dmg > 0) t.hull -= dmg;
  t.lastHitT = w.t;
  if (w.events.length <= HIT_EVENT_CAP) {
    // impact pass (2026-12-03, player: "the impact of shots is not felt on the ships"): which ship, how hard
    // (share of its total health) and from where, so the renderer can flash, jolt and chip the right hull
    const tot = absorbed + Math.max(0, dmg), cap = (t.hullMax || 1) + (t.shieldMax || 0);
    let fx = 0, fz = 0;
    if (killer && killer.pos) { const dx = t.pos.x - killer.pos.x, dz = t.pos.z - killer.pos.z, l = Math.hypot(dx, dz) || 1; fx = dx / l; fz = dz / l; }
    addEvent(w, { type: 'hit', pos: copyV(t.pos), owner: t.owner, shield: absorbed > 0, shipId: t.id, power: tot / cap, dir: { x: fx, z: fz }, hull: dmg > 0 });
  }
  if (t.hull <= 0) killShip(w, t, killerOwner, killer);
}
/** Exported for sim/abilities.js (orbital strike, missiles, main cannon): same damage rules as weapons. */
export function damageShip(w, t, dmg, killerOwner, killer) { if (t && !t.dead) hurtShip(w, t, dmg, killerOwner, killer); }
export function damagePlanet(w, p, dmg, impact) { if (p) hurtPlanet(w, p, dmg, impact || p.pos); }

/** Dome absorbs first ('domeHit'), then turrets; turretHp reaching 0 raises 'turretDown'. */
function hurtPlanet(w, p, dmg, impact) {
  const d = p.defense;
  if (d.dome > 0 && !(p.sabotageUntil > w.t)) {   // sabotage (command power): the dome is down
    const a = Math.min(d.dome, dmg);
    d.dome -= a;
    dmg -= a;
    if (a > 0) addEvent(w, { type: 'domeHit', planetId: p.id, pos: copyV(impact) });
  }
  if (dmg > 0 && d.turretHp > 0) {
    d.turretHp -= dmg;
    if (d.turretHp <= 0) {
      d.turretHp = 0;
      addEvent(w, { type: 'turretDown', planetId: p.id });
      if (p.owner === 0) notify(w, tx('cmb.n.turretsDown', { p: p.name }), 'bad', 0);
    }
  }
}

/* ---------- ship behaviour ---------- */
function validTarget(s, t, range) {
  return !!t && !t.dead && isEnemy(s.owner, t.owner) && d2(s.pos, t.pos) <= range * range;
}

function canShootPlanet(s, p, range) {
  return !!p && p.defense.turretHp > 0 && isEnemy(s.owner, p.owner) && dist(s.pos, p.pos) - p.radius <= range;
}

/** Planet a ship may fire at: ordered planet for attackPlanet, nearest hostile armed planet otherwise. */
function pickPlanet(w, s, ot, range) {
  if (ot === 'attackPlanet') {
    const p = w.planets[s.order.planetId];
    return canShootPlanet(s, p, range) ? p : null;
  }
  let best = null, bd = Infinity;
  for (let i = 0; i < w.planets.length; i++) {
    const p = w.planets[i];
    if (!canShootPlanet(s, p, range)) continue;
    const dd = dist(s.pos, p.pos) - p.radius;
    if (dd < bd) { bd = dd; best = p; }
  }
  return best;
}

function updateShip(w, s, dt) {
  const def = SHIPS[s.type];
  if (!def) return;
  const wpn = def.weapon;
  const ot = s.order ? s.order.type : 'idle';

  // Shield regeneration after a quiet period.
  const lh = s.lastHitT == null ? -1e9 : s.lastHitT;
  if (s.shield < s.shieldMax && w.t - lh >= COMBAT.shieldRegenDelay && !(w.hap && w.hap.stormUntil > w.t)) {   // solar storm: no regen
    s.shield = Math.min(s.shieldMax, s.shield + s.shieldMax * COMBAT.shieldRegenRate * dt);
  }

  // Auto-aggro for idle ships (staggered: each ship scans every 8 steps).
  if (ot === 'idle') {
    if (s.targetId != null) {
      const t = w.shipsById.get(s.targetId);
      const lim = COMBAT.aggroRange * AGGRO_SLACK;
      if (!t || t.dead || d2(s.pos, t.pos) > lim * lim) s.targetId = null;
    }
    if (s.targetId == null && (Math.floor(w.t * 30) + s.id) % 8 === 0) {
      const t = nearestEnemy(s.pos, s.owner, COMBAT.aggroRange, s);
      if (t) s.targetId = t.id;
    }
  } else if (ot === 'move' && !s.piloted) {
    // battle audit: a moving ship remembers the enemy in its weapon range (units.js turns an advance into attack-move)
    const lim = wpn.range * 1.1;
    if (s.targetId != null) {
      const t = w.shipsById.get(s.targetId);
      if (!t || t.dead || d2(s.pos, t.pos) > lim * lim) s.targetId = null;
    }
    if (s.targetId == null && (Math.floor(w.t * 30) + s.id) % 8 === 0) {
      const t = nearestEnemy(s.pos, s.owner, wpn.range * 1.05, s);
      if (t) s.targetId = t.id;
    }
  }

  // Weapon cooldown.
  s.cd -= dt;
  if (s.cd > 0) return;
  if (s.disabledUntil != null && w.t < s.disabledUntil) { s.cd = RETRY; return; }   // EMP

  // Target choice: order target, current target, nearest enemy ship, then planet.
  let target = null;
  if (s.piloted) {
    // lead (ENGAGE.md): the player fires — only while holding fire; aimed target first, else nearest enemy ahead
    const pc = s.pilot || {};
    if (!pc.fire) { s.cd = 0; return; }
    const t = pc.aimId != null ? w.shipsById.get(pc.aimId) : null;
    if (validTarget(s, t, wpn.range * 1.15)) target = t;
    else {
      const fx = Math.cos(s.yaw), fz = Math.sin(s.yaw);
      let best = null, bd = Infinity;
      for (const o of w.ships) {
        if (o.dead || !isEnemy(s.owner, o.owner)) continue;
        const dx = o.pos.x - s.pos.x, dz = o.pos.z - s.pos.z, dd = Math.hypot(dx, dz);
        if (dd > wpn.range * 1.15 || dd < 1e-3) continue;
        if ((dx * fx + dz * fz) / dd < 0.6) continue;
        if (dd < bd) { bd = dd; best = o; }
      }
      target = best;
    }
    if (!target) {
      // pilot pass ("les tirs ne marchent pas"): free fire straight ahead — a visible shot every time, and it hits the
      // first enemy ship (or enemy planet) along the line of fire
      const R = wpn.range * 1.5;
      const fx = Math.cos(s.yaw), fz = Math.sin(s.yaw);
      let hit = null, ht = R;
      for (const o of w.ships) {
        if (o.dead || !isEnemy(s.owner, o.owner)) continue;
        const dx = o.pos.x - s.pos.x, dy = o.pos.y - s.pos.y, dz = o.pos.z - s.pos.z;
        const along = dx * fx + dz * fz;
        if (along <= 0 || along > ht) continue;
        const px = dx - fx * along, pz = dz - fz * along;
        const rad = (SHIPS[o.type] ? SHIPS[o.type].size : 2) * 1.4 + 2.5;
        if (px * px + pz * pz + dy * dy < rad * rad) { hit = o; ht = along; }
      }
      let hp = null;
      if (!hit) {
        for (const q of w.planets) {
          if (!isEnemy(s.owner, q.owner)) continue;
          const dx = q.pos.x - s.pos.x, dy = q.pos.y - s.pos.y, dz = q.pos.z - s.pos.z;
          const along = dx * fx + dz * fz;
          if (along <= 0 || along - q.radius > R) continue;
          const px = dx - fx * along, pz = dz - fz * along;
          if (px * px + pz * pz + dy * dy < q.radius * q.radius) { hp = q; ht = Math.max(0, along - q.radius); break; }
        }
      }
      const to = { x: s.pos.x + fx * ht, y: s.pos.y, z: s.pos.z + fz * ht };
      fireEvent(w, copyV(s.pos), to, s.owner, wpn.kind);
      const dm = (s.mods ? s.mods.damage : 1) * 1.25;
      if (hit) hurtShip(w, hit, wpn.damage * (def.vs && def.vs[hit.type] != null ? def.vs[hit.type] : 1) * dm, s.owner, s);
      else if (hp) hurtPlanet(w, hp, wpn.damage * (def.vs && def.vs.planet != null ? def.vs.planet : 1) * dm, to);
      s.cd = Math.max(0, s.cd + wpn.cooldown / (s.mods ? s.mods.fireRate : 1));
      return;
    }
  } else if (ot === 'attack' && s.order.shipId != null) {
    const t = w.shipsById.get(s.order.shipId);
    if (validTarget(s, t, wpn.range)) target = t;
  }
  if (!target && !s.piloted && s.targetId != null) {
    const t = w.shipsById.get(s.targetId);
    if (validTarget(s, t, wpn.range)) target = t;
  }
  if (!target) target = nearestEnemy(s.pos, s.owner, wpn.range, s);

  let planet = null;
  if (!target && (ot === 'attackPlanet' || ot === 'idle' || ot === 'defend')) {
    planet = pickPlanet(w, s, ot, wpn.range);
  }

  if (!target && !planet) {
    s.cd = RETRY;
    s.targetPlanetId = null;
    return;
  }

  const dmgMod = (s.mods ? s.mods.damage : 1) * (s.piloted ? 1.25 : 1);
  if (target) {
    s.targetPlanetId = null;
    const mult = def.vs && def.vs[target.type] != null ? def.vs[target.type] : 1;
    fireEvent(w, copyV(s.pos), spreadPoint(target.pos, def.size), s.owner, wpn.kind);
    hurtShip(w, target, wpn.damage * mult * dmgMod, s.owner, s);
  } else {
    s.targetPlanetId = planet.id;
    const mult = def.vs && def.vs.planet != null ? def.vs.planet : 1;
    fireEvent(w, copyV(s.pos), spreadPoint(planet.pos, def.size), s.owner, wpn.kind);
    hurtPlanet(w, planet, wpn.damage * mult * dmgMod, planet.pos);
  }
  s.cd = Math.max(0, s.cd + wpn.cooldown / (s.mods ? s.mods.fireRate : 1));
}

/* ---------- planets ---------- */
/** Planet turrets: one shot per 0.5 s at the nearest enemy ship within range (surface distance). */
function planetFire(w, p, dt) {
  const d = p.defense;
  if (!(d.dps > 0) || !(d.turretHp > 0)) return;
  if (p.sabotageUntil > w.t) return;                // sabotage: turrets offline
  let cd = (planetCd.get(p) || 0) - dt;
  if (cd > 0) { planetCd.set(p, cd); return; }
  const t = nearestEnemy(p.pos, p.owner, d.range + p.radius, null);
  if (!t) { planetCd.set(p, RETRY); return; }
  const dx = t.pos.x - p.pos.x, dy = t.pos.y - p.pos.y, dz = t.pos.z - p.pos.z;
  const L = Math.hypot(dx, dy, dz) || 1;
  const from = {
    x: p.pos.x + (dx / L) * p.radius,
    y: p.pos.y + (dy / L) * p.radius,
    z: p.pos.z + (dz / L) * p.radius,
  };
  fireEvent(w, from, spreadPoint(t.pos, 2), p.owner, 'turret');
  hurtShip(w, t, d.dps * TURRET_PERIOD, p.owner);
  planetCd.set(p, Math.max(0, cd + TURRET_PERIOD));
}

/** Owner planets repair turrets at 2 %/s when no enemy ship is within 150. */
function repairTurrets(w, p, dt) {
  const d = p.defense;
  if (p.owner < 0 || !(d.turretHpMax > 0) || d.turretHp >= d.turretHpMax) return;
  if (p.sabotageUntil > w.t) return;
  if (nearestEnemy(p.pos, p.owner, REPAIR_SAFE, null)) return;
  d.turretHp = Math.min(d.turretHpMax, d.turretHp + d.turretHpMax * REPAIR_RATE * dt);
}

function completeCapture(w, p, who) {
  const prev = p.owner;
  p.owner = who;
  p.queue = [];
  p.rally = null;
  p.capture = { by: -1, p: 0 };
  addEvent(w, { type: 'captured', planetId: p.id, owner: who, prev });
  if (who === 0) {
    w.stats.planetsCaptured++;
    notify(w, tx('cmb.n.captured', { p: p.name }), 'good', 0);
  }
  if (prev === 0) {
    w.stats.planetsLost++;
    notify(w, tx('cmb.n.lost', { p: p.name }), 'bad', 0);
  }
}

/**
 * Capture: exactly one faction X with ships in orbit range, no other faction present, the planet
 * not owned by X and its turrets down. Progress += dt / captureTime × min(4, 1 + 0.25 (n-1)).
 * Contested or unopposed → progress decays.
 */
function captureStep(w, p, dt) {
  const cap = p.capture;
  countAround(p.pos, p.radius * 2.6 + 20);
  let distinct = 0, who = -1, n = 0;
  for (let f = 0; f < 16; f++) {
    if (counts[f] > 0) { distinct++; who = f; n = counts[f]; }
  }
  // audit: the player's allies (and truce partners) in orbit do not block the player's capture
  if (distinct > 1 && counts[0] > 0) {
    let others = false;
    for (let f = 1; f < 16; f++) if (counts[f] > 0 && isEnemy(0, f)) { others = true; break; }
    if (!others) { distinct = 1; who = 0; n = counts[0]; }
  }
  if (distinct === 1 && who !== p.owner && isEnemy(who, p.owner) && p.defense.turretHp <= 0) {   // phase 4: no capture across a pact
    if (cap.by !== who) { cap.by = who; cap.p = 0; }
    cap.p += (dt / COMBAT.captureTime) * Math.min(4, 1 + 0.25 * (n - 1)) * traitCapture(p);
    if (cap.p >= 1) completeCapture(w, p, who);
  } else if (cap.p > 0) {
    cap.p = Math.max(0, cap.p - dt / COMBAT.captureTime);
    if (cap.p === 0) cap.by = -1;
  }
}

/* ---------- factions & outcome ---------- */
function updateOutcome(w) {
  factionPlanets.fill(0);
  factionShips.fill(0);
  for (const p of w.planets) if (p.owner >= 0 && p.owner < 16) factionPlanets[p.owner]++;
  for (const s of w.ships) if (!s.dead && s.owner >= 0 && s.owner < 16) factionShips[s.owner]++;
  for (const f of w.factions) {
    if (f.alive && factionPlanets[f.id] === 0 && factionShips[f.id] === 0) {
      f.alive = false;
      notify(w, tx('cmb.n.eliminated', { f: f.name }), 'good', 0);
    }
  }
  if (w.outcome) return;
  if (factionPlanets[0] === 0) { w.outcome = { winner: -1, t: w.t }; return; }
  // pace pass: a match ends on domination (default 2/3 of the planets), not only on total annihilation
  const need = dominationNeed(w.planets.length);
  if (w.campaign) return;   // campaign: the story decides the end (only losing every world ends it early)
  if (factionPlanets[0] >= need) { w.outcome = { winner: 0, t: w.t, domination: true }; return; }
  for (const f of w.factions) {
    if (f.id !== 0 && f.alive && factionPlanets[f.id] >= need) {
      // phase 4: an ally's domination (with its planets and ours) is a shared victory
      w.outcome = f.ai && f.ai.ally ? { winner: 0, t: w.t, domination: true, alliance: f.id } : { winner: f.id, t: w.t, domination: true };
      return;
    }
  }
  let aiAlive = false;
  for (const f of w.factions) if (f.id !== 0 && f.alive) { aiAlive = true; break; }
  if (!aiAlive) w.outcome = { winner: 0, t: w.t };
}

/* ---------- public API ---------- */

/** Advance combat by dt seconds. Ships must already be moved (units.js) for this step. */
/* ---------- collisions (2026-12-03, player: "collision damage") ----------
 * Hostile hulls that overlap while closing in ram each other: both take damage scaled by the closing speed and by the
 * other's mass (size²), they are pushed apart, and a 'collide' event shows the sparks. Same-owner ships never touch
 * (units.js keeps them apart). One bump per ship per 0.8 s. */
const BUMP_K = 1.6;
const BC = 13, BB = 4096;                      // fine hash for contacts (cell >= the largest contact radius, ~12.2)
const bHead = new Int32Array(BB);
let bNext = new Int32Array(1024);
const bKey = (cx, cz) => ((cx * 73856093) ^ (cz * 19349663)) & (BB - 1);
function collisions(w) {
  const ships = w.ships, n = ships.length;
  if (bNext.length < n) bNext = new Int32Array(n * 2);
  bHead.fill(-1);
  for (let i = 0; i < n; i++) {
    const s = ships[i];
    if (s.dead) continue;
    const k = bKey(Math.floor(s.pos.x / BC), Math.floor(s.pos.z / BC));
    bNext[i] = bHead[k]; bHead[k] = i;
  }
  for (let i = 0; i < n; i++) {
    const a = ships[i];
    if (a.dead || (a.bumpT || -1e9) > w.t) continue;
    const da = SHIPS[a.type];
    if (!da || da.size >= 12) continue;
    const cx = Math.floor(a.pos.x / BC), cz = Math.floor(a.pos.z / BC);
    let hit = false;
    for (let ci = -1; ci <= 1 && !hit; ci++) for (let cj = -1; cj <= 1 && !hit; cj++) {
      for (let j = bHead[bKey(cx + ci, cz + cj)]; j !== -1; j = bNext[j]) {
        if (j <= i) continue;
        const b = ships[j];
        if (b.dead || b.owner === a.owner || !isEnemy(a.owner, b.owner) || (b.bumpT || -1e9) > w.t) continue;
        const db = SHIPS[b.type];
        if (!db || db.size >= 12) continue;
        const r = (da.size + db.size) * 0.6;    // hulls drawn x1.8: contact when they clearly touch
        const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, dz = b.pos.z - a.pos.z;
        const d2v = dx * dx + dy * dy + dz * dz;
        if (d2v >= r * r) continue;
        const d = Math.sqrt(d2v) || 1e-3, nx = dx / d, ny = dy / d, nz = dz / d;
        const va = a.vel || { x: 0, y: 0, z: 0 }, vb = b.vel || { x: 0, y: 0, z: 0 };
        const closing = -((vb.x - va.x) * nx + (vb.y - va.y) * ny + (vb.z - va.z) * nz);
        if (closing < 24) continue;   // crowd pass: only a real ram (the audit counted 40 brushes a minute at > 3)
        const ma = da.size * da.size, mb = db.size * db.size, mt = ma + mb;
        hurtShip(w, a, BUMP_K * closing * (mb / mt) * db.size, b.owner, b);
        hurtShip(w, b, BUMP_K * closing * (ma / mt) * da.size, a.owner, a);
        // push apart by the overlap, the lighter hull moves more
        const over = r - d;
        a.pos.x -= nx * over * (mb / mt); a.pos.z -= nz * over * (mb / mt);
        b.pos.x += nx * over * (ma / mt); b.pos.z += nz * over * (ma / mt);
        a.bumpT = b.bumpT = w.t + 2.5;
        addEvent(w, { type: 'collide', pos: { x: a.pos.x + nx * d * 0.5, y: a.pos.y + ny * d * 0.5, z: a.pos.z + nz * d * 0.5 }, size: Math.min(da.size, db.size), power: closing, a: a.id, b: b.id });
        hit = true;
        break;
      }
    }
  }
}

export function stepCombat(w, dt) {
  PACT = 0;
  for (const f of w.factions) if (f.id > 0 && f.alive && f.ai && f.ai.pact) PACT |= 1 << f.id;
  buildGrid(w);
  collisions(w);
  const ships = w.ships;
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    if (!s.dead) updateShip(w, s, dt);
  }
  for (let i = 0; i < w.planets.length; i++) planetFire(w, w.planets[i], dt);
  for (let i = 0; i < w.planets.length; i++) {
    const p = w.planets[i];
    repairTurrets(w, p, dt);
    captureStep(w, p, dt);
  }
  updateOutcome(w);
}

/** Military value of a ship (about 1 for a fighter at full health). Used by AI and HUD. */
export function shipPower(s) {
  if (!s || s.dead) return 0;
  const def = SHIPS[s.type];
  if (!def) return 0;
  const dps = def.weapon.damage / def.weapon.cooldown;
  return (Math.max(0, s.hull) + Math.max(0, s.shield)) * dps / 1000;
}

/** Sum of shipPower of living ships hostile to factionId within 200 units of the planet. */
export function planetThreat(w, p, factionId) {
  let sum = 0;
  const r2 = THREAT_RANGE * THREAT_RANGE;
  for (const s of w.ships) {
    if (s.dead || !isEnemy(factionId, s.owner)) continue;
    if (d2(s.pos, p.pos) <= r2) sum += shipPower(s);
  }
  return sum;
}

/**
 * True when factionId could capture p right now: not its own planet, no living turrets,
 * and no ship of another faction in orbit range. Does not check that factionId has ships present.
 */
export function isPlanetCapturableBy(w, p, factionId) {
  if (p.owner === factionId || p.defense.turretHp > 0) return false;
  const R = p.radius * 2.6 + 20;
  const r2 = R * R;
  for (const s of w.ships) {
    if (!s.dead && isEnemy(factionId, s.owner) && d2(s.pos, p.pos) <= r2) return false;
  }
  return true;
}
