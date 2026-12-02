// NOVARA 3D — command powers, ship class abilities, buffs → ship.mods, AI use of powers (ENGAGE.md §1).
// Pure JS: never imports three.js. Damage goes through combat.js helpers (same rules as weapons).

import { SHIPS } from '../data.js';
import { damageShip, damagePlanet } from './combat.js';
import { addStrings, t as tx } from '../core/i18n.js';

addStrings({
  fr: {
    'ab.power.orbitalStrike.name': 'Frappe orbitale',
    'ab.power.orbitalStrike.desc': 'Désigne un point : 900 dégâts (×0,5 au bord) dans un rayon de 70 après 2 s d’alerte. Frappe aussi les planètes.',
    'ab.power.emergencyShield.name': 'Bouclier d’urgence',
    'ab.power.emergencyShield.desc': 'Sélection : bouclier rechargé de 100 % de son maximum et dégâts subis ×0,5 pendant 8 s.',
    'ab.power.warpJump.name': 'Saut de distorsion',
    'ab.power.warpJump.desc': 'Sélection (40 max) téléportée au point visé (portée 700) après 2,5 s de charge, immobilisée pendant la charge.',
    'ab.power.repairDrones.name': 'Drones de réparation',
    'ab.power.repairDrones.desc': 'Zone de rayon 90 : coque alliée +5 % par seconde pendant 10 s.',
    'ab.power.overcharge.name': 'Surcharge',
    'ab.power.overcharge.desc': 'Sélection : cadence de tir ×1,6 et vitesse ×1,2 pendant 10 s.',
    'ab.ship.fighter.name': 'Postcombustion',
    'ab.ship.fighter.desc': 'Vitesse ×2,2 pendant 4 s.',
    'ab.ship.interceptor.name': 'IEM',
    'ab.ship.interceptor.desc': 'Désactive chasseurs et intercepteurs ennemis à 70 au plus pendant 3 s (ni moteur ni tir).',
    'ab.ship.cruiser.name': 'Salve de missiles',
    'ab.ship.cruiser.desc': '10 missiles de 45 dégâts sur un point à 180 au plus, impact après 1,2 s.',
    'ab.ship.destroyer.name': 'Canon principal',
    'ab.ship.destroyer.desc': 'Cible un vaisseau à 280 au plus : 2 s de charge puis 1400 dégâts.',
    'ab.err.unknownPower': 'Pouvoir inconnu',
    'ab.err.unknownFaction': 'Faction inconnue',
    'ab.err.cooldown': 'En recharge',
    'ab.err.energy': 'Énergie insuffisante',
    'ab.err.noSelection': 'Aucun vaisseau sélectionné',
    'ab.err.target': 'Cible requise',
    'ab.err.range': 'Hors de portée',
    'ab.err.noCompatible': 'Aucun vaisseau compatible',
    'ab.n.strikeDesignated': 'Frappe orbitale désignée : impact dans 2 s',
    'ab.n.shieldOn': 'Bouclier d’urgence activé (8 s)',
    'ab.n.warpCharging': 'Saut de distorsion en charge (2,5 s)',
    'ab.n.dronesDeployed': 'Drones de réparation déployés',
    'ab.n.overchargeOn': 'Surcharge activée (10 s)',
    'ab.n.strikeHit': 'Frappe orbitale : {n} cible(s) touchée(s)',
    'ab.n.strikeEnemy': 'Frappe orbitale ennemie : {n} de vos vaisseaux touchés',
  },
  en: {
    'ab.power.orbitalStrike.name': 'Orbital strike',
    'ab.power.orbitalStrike.desc': 'Designate a point: 900 damage (×0.5 at the rim) within a radius of 70 after 2 s of warning. Also hits planets.',
    'ab.power.emergencyShield.name': 'Emergency shield',
    'ab.power.emergencyShield.desc': 'Selection: shield recharged to 100% of its maximum and damage taken ×0.5 for 8 s.',
    'ab.power.warpJump.name': 'Warp jump',
    'ab.power.warpJump.desc': 'Selection (40 max) teleported to the target point (range 700) after 2.5 s of charge, immobilized while charging.',
    'ab.power.repairDrones.name': 'Repair drones',
    'ab.power.repairDrones.desc': 'Radius-90 zone: allied hull +5% per second for 10 s.',
    'ab.power.overcharge.name': 'Overcharge',
    'ab.power.overcharge.desc': 'Selection: fire rate ×1.6 and speed ×1.2 for 10 s.',
    'ab.ship.fighter.name': 'Afterburner',
    'ab.ship.fighter.desc': 'Speed ×2.2 for 4 s.',
    'ab.ship.interceptor.name': 'EMP',
    'ab.ship.interceptor.desc': 'Disables enemy fighters and interceptors within 70 for 3 s (no engine, no fire).',
    'ab.ship.cruiser.name': 'Missile barrage',
    'ab.ship.cruiser.desc': '10 missiles of 45 damage on a point within 180, impact after 1.2 s.',
    'ab.ship.destroyer.name': 'Main cannon',
    'ab.ship.destroyer.desc': 'Targets a ship within 280: 2 s charge, then 1400 damage.',
    'ab.err.unknownPower': 'Unknown power',
    'ab.err.unknownFaction': 'Unknown faction',
    'ab.err.cooldown': 'Recharging',
    'ab.err.energy': 'Insufficient energy',
    'ab.err.noSelection': 'No ship selected',
    'ab.err.target': 'Target required',
    'ab.err.range': 'Out of range',
    'ab.err.noCompatible': 'No compatible ship',
    'ab.n.strikeDesignated': 'Orbital strike designated: impact in 2 s',
    'ab.n.shieldOn': 'Emergency shield active (8 s)',
    'ab.n.warpCharging': 'Warp jump charging (2.5 s)',
    'ab.n.dronesDeployed': 'Repair drones deployed',
    'ab.n.overchargeOn': 'Overcharge active (10 s)',
    'ab.n.strikeHit': 'Orbital strike: {n} target(s) hit',
    'ab.n.strikeEnemy': 'Enemy orbital strike: {n} of your ships hit',
  },
});

/* ---------- definitions ---------- */
// Powers: cost = command energy, cooldown in s. target 'point' → target.point; 'selection' → target.shipIds
// (defaults to the player's selection) and, for warpJump, target.point too.
export const POWERS = {
  orbitalStrike: {
    id: 'orbitalStrike', get name() { return tx('ab.power.orbitalStrike.name'); }, icon: 'strike', cost: 45, cooldown: 50, target: 'point', radius: 70,
    get desc() { return tx('ab.power.orbitalStrike.desc'); },
  },
  emergencyShield: {
    id: 'emergencyShield', get name() { return tx('ab.power.emergencyShield.name'); }, icon: 'shield', cost: 25, cooldown: 35, target: 'selection',
    get desc() { return tx('ab.power.emergencyShield.desc'); },
  },
  warpJump: {
    id: 'warpJump', get name() { return tx('ab.power.warpJump.name'); }, icon: 'warp', cost: 35, cooldown: 45, target: 'selection', range: 700,
    get desc() { return tx('ab.power.warpJump.desc'); },
  },
  repairDrones: {
    id: 'repairDrones', get name() { return tx('ab.power.repairDrones.name'); }, icon: 'drone', cost: 30, cooldown: 40, target: 'point', radius: 90,
    get desc() { return tx('ab.power.repairDrones.desc'); },
  },
  overcharge: {
    id: 'overcharge', get name() { return tx('ab.power.overcharge.name'); }, icon: 'overcharge', cost: 30, cooldown: 40, target: 'selection',
    get desc() { return tx('ab.power.overcharge.desc'); },
  },
};

// Class abilities (one per ship type). Cooldown per ship (s), target 'self' | 'point' | 'enemyShip'.
// name/desc are getters: they return the current language at each read.
export const SHIP_ABILITIES = {
  fighter: {
    id: 'afterburner', get name() { return tx('ab.ship.fighter.name'); }, cooldown: 14, target: 'self',
    get desc() { return tx('ab.ship.fighter.desc'); },
  },
  interceptor: {
    id: 'emp', get name() { return tx('ab.ship.interceptor.name'); }, cooldown: 20, target: 'self', radius: 70,
    get desc() { return tx('ab.ship.interceptor.desc'); },
  },
  cruiser: {
    id: 'missileBarrage', get name() { return tx('ab.ship.cruiser.name'); }, cooldown: 18, target: 'point', range: 180, radius: 35,
    get desc() { return tx('ab.ship.cruiser.desc'); },
  },
  destroyer: {
    id: 'mainCannon', get name() { return tx('ab.ship.destroyer.name'); }, cooldown: 26, target: 'enemyShip', range: 280,
    get desc() { return tx('ab.ship.destroyer.desc'); },
  },
};

/* ---------- tuning ---------- */
const KILL_ENERGY = 5;               // command energy per kill credited to the killer's faction
const ORBITAL_DMG = 900;            // vs planets (turrets / dome)
// balance pass: vs ships the strike deals a share of the target's max hull+shield (+ a flat part) instead of a flat
// 900 that erased whole fleets (fighters, interceptors and cruisers alike): it now cripples a group, rarely wipes it
const ORBITAL_SHIP_FRAC = 0.38, ORBITAL_SHIP_FLAT = 45;
const ORBITAL_EDGE = 0.5;            // damage factor at the rim of the strike
const SHIELD_T = 8;
const SHIELD_TAKEN = 0.5;
const WARP_CHARGE = 2.5;
const WARP_RANGE = 700;
const DRONE_RATE = 0.05;             // hull fraction per second
const DRONE_T = 10;
const OVERCHARGE_T = 10;
const AFTERBURNER_T = 4;
const EMP_T = 3;
const EMP_R = 70;
const MISSILES = 10;
const MISSILE_DMG = 45;
const MISSILE_FLIGHT = 1.2;
const MISSILE_SPLASH = 8;
const CANNON_DMG = 1400;
const CANNON_CHARGE = 2;
const MAX_GROUP = 40;
const AI_GAP = 60;                   // at most one power per AI every 60 s (balance pass: was 25)
const AI_GRACE = 240;                // no AI power in the first 4 minutes (balance pass: was 90 s)
const AI_THINK = 1.5;                // s between AI decisions
const AI_REACH = 450;                // AI strikes only near its own ships
const AI_SHIELD_R = 160;
const GOLDEN = 2.399963229728653;

// Rank bonuses (rank 0..3): +8 % damage and ×0.94 damage taken per rank.
const RANK_DMG = [1, 1.08, 1.16, 1.24];
const RANK_TAKEN = [1, 0.94, 0.8836, 0.830584];

const EMP_TYPES = { fighter: true, interceptor: true };

/* ---------- helpers ---------- */
const fail = (error) => ({ ok: false, error });
const cp = (p) => ({ x: p.x, y: p.y || 0, z: p.z });
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const dxz = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function addEvt(w, ev) { if (w.events.length < 4000) w.events.push(ev); }
function note(w, text, kind, factionId) { addEvt(w, { type: 'notify', text, kind, factionId }); }

function cmdOf(w, f) {
  const F = w.factions[f];
  if (!F) return null;
  if (!F.cmd) F.cmd = { energy: 40, max: 100, regen: 1.0, ready: {} };
  if (!F.cmd.ready) F.cmd.ready = {};
  return F.cmd;
}

/** Living ships of `owner` among ids (Set or array), at most max. */
function resolveShips(w, ids, owner, max) {
  const out = [];
  if (!ids) return out;
  for (const id of ids) {
    const s = w.shipsById.get(id);
    if (!s || s.dead || s.owner !== owner) continue;
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

function barycentre(list) {
  let x = 0, y = 0, z = 0;
  for (const s of list) { x += s.pos.x; y += s.pos.y; z += s.pos.z; }
  const n = list.length || 1;
  return { x: x / n, y: y / n, z: z / n };
}

/** Adds a buff, replacing a buff with the same id (no stale fields). */
function addBuff(s, b) {
  if (!s.buffs) s.buffs = [];
  for (let i = 0; i < s.buffs.length; i++) {
    if (s.buffs[i].id === b.id) { s.buffs[i] = b; return; }
  }
  s.buffs.push(b);
}

function emitAbility(w, e, phase, pos, target) {
  addEvt(w, {
    type: 'ability', id: e.id, phase, owner: e.owner, pos: cp(pos),
    target: target ? cp(target) : null, radius: e.radius ?? null, shipIds: e.shipIds ?? null,
  });
}

/* ---------- powers: use ---------- */
/**
 * Uses a command power for a faction. target: {point:{x,y,z}} and/or {shipIds}. Pays energy, arms the cooldown,
 * queues the effect in w.effects and emits an 'ability' start event.
 */
export function usePower(w, factionId, powerId, target) {
  const def = POWERS[powerId];
  if (!def) return fail(tx('ab.err.unknownPower'));
  const cmd = cmdOf(w, factionId);
  if (!cmd) return fail(tx('ab.err.unknownFaction'));
  if ((cmd.ready[powerId] || 0) > w.t) return fail(tx('ab.err.cooldown'));
  if (cmd.energy < def.cost) return fail(tx('ab.err.energy'));

  const tg = target || {};
  const point = tg.point ? cp(tg.point) : null;
  let ships = null;
  if (def.target === 'selection') {
    ships = resolveShips(w, tg.shipIds || (factionId === 0 ? w.selection.ships : null), factionId, MAX_GROUP);
    if (!ships.length) return fail(tx('ab.err.noSelection'));
  }
  if (def.target === 'point' || powerId === 'warpJump') {
    if (!point) return fail(tx('ab.err.target'));
  }
  if (powerId === 'warpJump' && dxz(barycentre(ships), point) > WARP_RANGE) return fail(tx('ab.err.range'));

  // accepted: pay and arm
  cmd.energy -= def.cost;
  cmd.ready[powerId] = w.t + def.cooldown;
  const ids = ships ? ships.map((s) => s.id) : null;
  const t = w.t;
  const player = factionId === 0;

  switch (powerId) {
    case 'orbitalStrike': {
      const e = { kind: 'orbital', id: powerId, owner: factionId, point, radius: def.radius, t0: t, tFire: t + 2, chargeAt: true, charged: false, shipIds: null };
      w.effects.push(e);
      emitAbility(w, e, 'start', point, null);
      if (player) note(w, tx('ab.n.strikeDesignated'), 'info', 0);
      break;
    }
    case 'emergencyShield': {
      for (const s of ships) {
        s.shield += s.shieldMax;
        addBuff(s, { id: powerId, until: t + SHIELD_T, damageTaken: SHIELD_TAKEN });
      }
      const c = barycentre(ships);
      const e = { kind: 'timed', id: powerId, owner: factionId, point: c, radius: null, shipIds: ids, t0: t, tFire: t + SHIELD_T };
      w.effects.push(e);
      emitAbility(w, e, 'start', c, null);
      if (player) note(w, tx('ab.n.shieldOn'), 'good', 0);
      break;
    }
    case 'warpJump': {
      const c = barycentre(ships);
      const members = ships.map((s) => ({
        id: s.id, ax: s.pos.x, ay: s.pos.y, az: s.pos.z,
        ox: s.pos.x - c.x, oy: s.pos.y, oz: s.pos.z - c.z,
      }));
      for (const s of ships) {
        addBuff(s, { id: 'warpCharge', until: t + WARP_CHARGE + 0.05, speed: 0 });
        s.vel.x = 0; s.vel.y = 0; s.vel.z = 0;
      }
      const e = { kind: 'warp', id: powerId, owner: factionId, point, radius: null, shipIds: ids, members, t0: t, tFire: t + WARP_CHARGE, chargeAt: true, charged: false };
      w.effects.push(e);
      emitAbility(w, e, 'start', c, point);
      if (player) note(w, tx('ab.n.warpCharging'), 'info', 0);
      break;
    }
    case 'repairDrones': {
      const e = { kind: 'drones', id: powerId, owner: factionId, point, radius: def.radius, shipIds: null, t0: t, tEnd: t + DRONE_T };
      w.effects.push(e);
      emitAbility(w, e, 'start', point, null);
      if (player) note(w, tx('ab.n.dronesDeployed'), 'good', 0);
      break;
    }
    case 'overcharge': {
      for (const s of ships) {
        addBuff(s, { id: powerId, until: t + OVERCHARGE_T, fireRate: 1.6, speed: 1.2 });
      }
      const c = barycentre(ships);
      const e = { kind: 'timed', id: powerId, owner: factionId, point: c, radius: null, shipIds: ids, t0: t, tFire: t + OVERCHARGE_T };
      w.effects.push(e);
      emitAbility(w, e, 'start', c, null);
      if (player) note(w, tx('ab.n.overchargeOn'), 'good', 0);
      break;
    }
    default: break;
  }
  return { ok: true, error: null };
}

/* ---------- ship abilities ---------- */
function applyShipAbility(w, s, def, point, victim) {
  const t = w.t;
  const at = { x: s.pos.x, y: s.pos.y, z: s.pos.z };
  switch (def.id) {
    case 'afterburner': {
      addBuff(s, { id: 'afterburner', until: t + AFTERBURNER_T, speed: 2.2 });
      const e = { kind: 'timed', id: def.id, owner: s.owner, point: at, radius: null, shipIds: [s.id], tFire: t + AFTERBURNER_T };
      w.effects.push(e);
      emitAbility(w, e, 'start', at, null);
      break;
    }
    case 'emp': {
      const ids = [];
      for (const o of w.ships) {
        if (o.dead || o.owner === s.owner || !EMP_TYPES[o.type]) continue;
        if (d3(o.pos, at) > EMP_R) continue;
        o.disabledUntil = Math.max(o.disabledUntil ?? 0, t + EMP_T);
        ids.push(o.id);
      }
      const e = { kind: 'timed', id: def.id, owner: s.owner, point: at, radius: EMP_R, shipIds: ids, tFire: t + EMP_T };
      w.effects.push(e);
      emitAbility(w, e, 'start', at, null);
      break;
    }
    case 'missileBarrage': {
      const e = { kind: 'missiles', id: def.id, owner: s.owner, point: cp(point), radius: def.radius, shipIds: [s.id], shooterId: s.id, t0: t, tFire: t + MISSILE_FLIGHT };
      w.effects.push(e);
      emitAbility(w, e, 'start', at, e.point);
      break;
    }
    case 'mainCannon': {
      const tp = cp(victim.pos);
      const e = { kind: 'cannon', id: def.id, owner: s.owner, point: tp, radius: null, shipIds: [s.id], shooterId: s.id, targetId: victim.id, t0: t, tFire: t + CANNON_CHARGE, chargeAt: true, charged: false };
      w.effects.push(e);
      emitAbility(w, e, 'start', at, tp);
      break;
    }
    default: break;
  }
}

/**
 * Uses the class ability of every ship in shipIds whose ability is ready (target {point} | {shipId} | null).
 * Per-ship cooldown is s.abilityReady (w.t).
 */
export function useShipAbility(w, shipIds, target) {
  const tg = target || {};
  let used = 0, err = null;
  for (const id of shipIds || []) {
    const s = w.shipsById.get(id);
    if (!s || s.dead) continue;
    const def = SHIP_ABILITIES[s.type];
    if (!def) continue;
    if ((s.abilityReady || 0) > w.t) { err = err || tx('ab.err.cooldown'); continue; }
    let point = null, victim = null;
    if (def.target === 'point') {
      if (!tg.point) { err = err || tx('ab.err.target'); continue; }
      point = cp(tg.point);
      if (dxz(s.pos, point) > def.range) { err = err || tx('ab.err.range'); continue; }
    } else if (def.target === 'enemyShip') {
      victim = tg.shipId != null ? w.shipsById.get(tg.shipId) : null;
      if (!victim || victim.dead || victim.owner === s.owner) { err = err || tx('ab.err.target'); continue; }
      if (d3(s.pos, victim.pos) > def.range) { err = err || tx('ab.err.range'); continue; }
    }
    applyShipAbility(w, s, def, point, victim);
    s.abilityReady = w.t + def.cooldown;
    used++;
  }
  if (used) return { ok: true, used, error: null };
  return { ok: false, used: 0, error: err || tx('ab.err.noCompatible') };
}

/* ---------- delayed effects ---------- */
function resolveOrbital(w, e) {
  const R = e.radius, P = e.point;
  let hits = 0, pHits = 0;
  for (const s of w.ships) {
    if (s.dead || s.owner === e.owner) continue;
    const d = d3(s.pos, P);
    if (d > R) continue;
    const full = (s.hullMax || 0) + (s.shieldMax || 0);
    damageShip(w, s, (full * ORBITAL_SHIP_FRAC + ORBITAL_SHIP_FLAT) * (1 - (1 - ORBITAL_EDGE) * d / R), e.owner, null);
    hits++;
    if (s.owner === 0) pHits++;
  }
  for (const p of w.planets) {
    if (p.owner === e.owner) continue;
    const d = d3(p.pos, P) - p.radius;
    if (d > R) continue;
    const f = d <= 0 ? 1 : 1 - (1 - ORBITAL_EDGE) * d / R;
    damagePlanet(w, p, ORBITAL_DMG * f, P);
  }
  emitAbility(w, e, 'impact', P, null);
  emitAbility(w, e, 'end', P, null);
  if (e.owner === 0) note(w, tx('ab.n.strikeHit', { n: hits }), 'good', 0);
  else if (pHits) note(w, tx('ab.n.strikeEnemy', { n: pHits }), 'bad', 0);
}

function freezeWarp(w, e) {
  for (const m of e.members) {
    const s = w.shipsById.get(m.id);
    if (!s || s.dead) continue;
    s.pos.x = m.ax; s.pos.y = m.ay; s.pos.z = m.az;
    s.vel.x = 0; s.vel.y = 0; s.vel.z = 0;
  }
}

function resolveWarp(w, e) {
  for (const m of e.members) {
    const s = w.shipsById.get(m.id);
    if (!s || s.dead) continue;
    const x = e.point.x + m.ox, y = m.oy, z = e.point.z + m.oz;   // formation offsets kept
    s.pos.x = x; s.pos.y = y; s.pos.z = z;
    s.ppos.x = x; s.ppos.y = y; s.ppos.z = z;                     // no interpolation streak
    s.vel.x = 0; s.vel.y = 0; s.vel.z = 0;
    s.home = { x, y, z };
    s.order = { type: 'idle' };
    s.targetId = null; s.targetPlanetId = null;
  }
  emitAbility(w, e, 'impact', e.point, null);
  emitAbility(w, e, 'end', e.point, null);
}

function resolveMissiles(w, e) {
  const shooter = e.shooterId != null ? w.shipsById.get(e.shooterId) : null;
  const killer = shooter && !shooter.dead ? shooter : null;
  for (let j = 0; j < MISSILES; j++) {
    const a = j * GOLDEN, r = e.radius * 0.8 * Math.sqrt((j + 0.5) / MISSILES);
    const lx = e.point.x + Math.cos(a) * r, lz = e.point.z + Math.sin(a) * r;
    for (const s of w.ships) {
      if (s.dead || s.owner === e.owner) continue;
      const dx = s.pos.x - lx, dz = s.pos.z - lz;
      if (dx * dx + dz * dz <= MISSILE_SPLASH * MISSILE_SPLASH) damageShip(w, s, MISSILE_DMG, e.owner, killer);
    }
  }
  emitAbility(w, e, 'impact', e.point, null);
  emitAbility(w, e, 'end', e.point, null);
}

function resolveCannon(w, e) {
  const t = w.shipsById.get(e.targetId);
  const shooter = w.shipsById.get(e.shooterId);
  if (t && !t.dead && t.owner !== e.owner) {
    damageShip(w, t, CANNON_DMG, e.owner, shooter && !shooter.dead ? shooter : null);
  }
  emitAbility(w, e, 'impact', t ? t.pos : e.point, null);
  emitAbility(w, e, 'end', t ? t.pos : e.point, null);
}

function healZone(w, e, dt) {
  const R = e.radius, P = e.point;
  for (const s of w.ships) {
    if (s.dead || s.owner !== e.owner) continue;
    if (d3(s.pos, P) > R) continue;
    s.hull = Math.min(s.hullMax, s.hull + s.hullMax * DRONE_RATE * dt);
  }
}

function stepEffects(w, dt) {
  const E = w.effects;
  let n = 0;
  for (let i = 0; i < E.length; i++) {
    const e = E[i];
    let keep = true;
    if (e.chargeAt && !e.charged && w.t >= e.t0 + (e.tFire - e.t0) * 0.5) {
      e.charged = true;
      emitAbility(w, e, 'charge', e.point, null);
    }
    switch (e.kind) {
      case 'orbital':
        if (w.t >= e.tFire) { resolveOrbital(w, e); keep = false; }
        break;
      case 'warp':
        if (w.t >= e.tFire) { resolveWarp(w, e); keep = false; } else freezeWarp(w, e);
        break;
      case 'missiles':
        if (w.t >= e.tFire) { resolveMissiles(w, e); keep = false; }
        break;
      case 'cannon':
        if (w.t >= e.tFire) { resolveCannon(w, e); keep = false; }
        break;
      case 'drones':
        if (w.t >= e.tEnd) { emitAbility(w, e, 'end', e.point, null); keep = false; }
        else healZone(w, e, dt);
        break;
      default:   // 'timed': buff / state expiry marker
        if (w.t >= e.tFire) { emitAbility(w, e, 'end', e.point, null); keep = false; }
    }
    if (keep) E[n++] = e;
  }
  E.length = n;
}

/* ---------- buffs → mods ---------- */
function recomputeMods(t, s) {
  if (!s.mods) s.mods = { speed: 1, fireRate: 1, damage: 1, damageTaken: 1 };
  let sp = 1, fr = 1, dm = 1, dk = 1;
  const B = s.buffs;
  if (B && B.length) {
    let n = 0;
    for (let k = 0; k < B.length; k++) {
      const b = B[k];
      if (!(b.until > t)) continue;   // expired
      B[n++] = b;
      if (b.speed != null) sp *= b.speed;
      if (b.fireRate != null) fr *= b.fireRate;
      if (b.damage != null) dm *= b.damage;
      if (b.damageTaken != null) dk *= b.damageTaken;
    }
    B.length = n;
  }
  const rk = Math.max(0, Math.min(3, s.rank | 0));
  const m = s.mods;
  m.speed = sp;
  m.fireRate = fr;
  m.damage = dm * RANK_DMG[rk];
  m.damageTaken = dk * RANK_TAKEN[rk];
}

/* ---------- AI powers ---------- */
function aiStrike(w, f, own, foes, minGroup) {
  let best = null, bc = 0;
  for (const h of foes) {
    let reach = false;
    for (const o of own) if (d3(o.pos, h.pos) <= AI_REACH) { reach = true; break; }
    if (!reach) continue;
    let c = 0;
    for (const g of foes) if (d3(g.pos, h.pos) <= POWERS.orbitalStrike.radius) c++;
    if (c > bc) { bc = c; best = h; }
  }
  if (!best || bc < minGroup) return false;
  return usePower(w, f, 'orbitalStrike', { point: best.pos }).ok;
}

function aiShield(w, f, own, foes) {
  let cx = 0, cz = 0, k = 0;
  for (const s of own) if (w.t - s.lastHitT < 3) { cx += s.pos.x; cz += s.pos.z; k++; }
  if (k < 2) return false;
  const c = { x: cx / k, y: 0, z: cz / k };
  const grp = [];
  for (const s of own) if (dxz(s.pos, c) <= AI_SHIELD_R) grp.push(s.id);
  let en = 0;
  for (const s of foes) if (dxz(s.pos, c) <= AI_SHIELD_R) en++;
  if (!grp.length || en <= grp.length * 1.2) return false;   // losing the local fight
  return usePower(w, f, 'emergencyShield', { shipIds: grp.slice(0, MAX_GROUP) }).ok;
}

function aiOvercharge(w, f, own, minGroup) {
  const ids = [];
  for (const s of own) {
    if (s.order && (s.order.type === 'attack' || s.order.type === 'attackPlanet')) {
      ids.push(s.id);
      if (ids.length >= MAX_GROUP) break;
    }
  }
  if (ids.length < minGroup) return false;
  return usePower(w, f, 'overcharge', { shipIds: ids }).ok;
}

function aiDrones(w, f, own) {
  let cx = 0, cz = 0, k = 0;
  for (const s of own) if (s.hull < 0.5 * s.hullMax) { cx += s.pos.x; cz += s.pos.z; k++; }
  if (k < 3) return false;
  return usePower(w, f, 'repairDrones', { point: { x: cx / k, y: 0, z: cz / k } }).ok;
}

function aiPowers(w, f) {
  const cmd = cmdOf(w, f);
  if (!cmd || w.t < AI_GRACE || w.t < (cmd.nextAI || 0)) return;
  cmd.nextAI = w.t + AI_THINK;
  if (w.t - (cmd.lastAI == null ? -1e9 : cmd.lastAI) < AI_GAP) return;
  const can = (id) => (cmd.ready[id] || 0) <= w.t && cmd.energy >= POWERS[id].cost;
  if (!can('orbitalStrike') && !can('emergencyShield') && !can('overcharge') && !can('repairDrones')) return;

  const aggro = (w.diff && w.diff.aiAggro) || 1;
  const minGroup = Math.max(2, Math.round(4 / aggro));
  const own = [], foes = [];
  for (const s of w.ships) {
    if (s.dead) continue;
    if (s.owner === f) own.push(s); else foes.push(s);
  }
  if (!own.length) return;

  let used = false;
  if (can('orbitalStrike') && foes.length) used = aiStrike(w, f, own, foes, minGroup);
  if (!used && can('emergencyShield')) used = aiShield(w, f, own, foes);
  if (!used && can('overcharge')) used = aiOvercharge(w, f, own, minGroup);
  if (!used && can('repairDrones')) used = aiDrones(w, f, own);
  if (used) cmd.lastAI = w.t;
}

/* ---------- public API ---------- */
/**
 * Advances abilities by dt: command energy (regen + kill bonus), buff expiry, s.mods for every ship,
 * delayed effects (orbital strike, warp, cannon, missiles, drones, expiry markers) and AI powers.
 */
export function stepAbilities(w, dt) {
  for (let f = 0; f < w.factions.length; f++) {
    const cmd = cmdOf(w, f);
    cmd.energy = Math.min(cmd.max, cmd.energy + cmd.regen * dt);
  }

  // kills since the last step: w.events is only cleared by main.js, so remember the last seen event
  const ev = w.events;
  let i = w._abilIdx | 0;
  if (i > 0 && ev[i - 1] !== w._abilRef) i = 0;   // events were consumed and cleared
  for (; i < ev.length; i++) {
    const e = ev[i];
    if (e.type === 'kill' && e.killerOwner >= 0) {
      const c = cmdOf(w, e.killerOwner);
      if (c) c.energy = Math.min(c.max, c.energy + KILL_ENERGY);
    }
  }
  w._abilIdx = ev.length;
  w._abilRef = ev.length ? ev[ev.length - 1] : null;

  for (const s of w.ships) recomputeMods(w.t, s);
  stepEffects(w, dt);

  for (let f = 1; f < w.factions.length; f++) {
    const F = w.factions[f];
    if (F.alive && !F.player) aiPowers(w, f);
  }
}

/** Energy, cooldowns and availability of each power for the HUD. */
export function powerState(w, factionId) {
  const cmd = cmdOf(w, factionId);
  if (!cmd) return [];
  return Object.values(POWERS).map((d) => ({
    id: d.id, name: d.name, desc: d.desc, icon: d.icon, cost: d.cost, cooldown: d.cooldown,
    readyIn: Math.max(0, (cmd.ready[d.id] || 0) - w.t),
    affordable: cmd.energy >= d.cost,
    target: d.target, radius: d.radius ?? null, range: d.range ?? null,
  }));
}

/** Common class ability of a selection: the most frequent ship type's ability (null when none). */
export function abilityState(w, shipIds) {
  const groups = new Map();
  for (const id of shipIds || []) {
    const s = w.shipsById.get(id);
    if (!s || s.dead) continue;
    const d = SHIP_ABILITIES[s.type];
    if (!d) continue;
    let g = groups.get(s.type);
    if (!g) { g = { def: d, total: 0, ready: 0, readyIn: Infinity }; groups.set(s.type, g); }
    g.total++;
    const left = Math.max(0, (s.abilityReady || 0) - w.t);
    if (left <= 0) g.ready++;
    if (left < g.readyIn) g.readyIn = left;
  }
  let best = null;
  for (const g of groups.values()) if (!best || g.total > best.total) best = g;
  if (!best) return null;
  const d = best.def;
  return {
    id: d.id, name: d.name, desc: d.desc, target: d.target, cooldown: d.cooldown,
    range: d.range ?? null, radius: d.radius ?? null,
    readyCount: best.ready, total: best.total, readyIn: best.readyIn,
  };
}
