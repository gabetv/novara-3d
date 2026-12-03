// NOVARA 3D — the Swarm (2026-12-02, player: "un ennemi commun, réplicateur"). Pure JS, never imports three.js.
// Original self-replicating machines, the common enemy of every empire (owner -2, hostile to all):
// - after ~7 min a nest wakes up in the belt, far from every home world, and starts building drones;
// - replication: every ship a Swarm machine destroys is rebuilt as a new drone where it died;
// - assimilation: machines orbiting a world whose turrets are down devour its buildings, one level at a time,
//   and every bite becomes two more drones;
// - destroying the nest ends it: the remaining machines shut down; whoever kills it gets a big bounty.
// Switch: FEATURES.swarm (and FEATURES.happenings === false turns it off with the other system events).
import { FEATURES, MAP } from '../config.js';
import { SWARM, BUILDINGS } from '../data.js';
import { rng } from '../core/util.js';
import { addStrings, t as tx } from '../core/i18n.js';
import { addEvent, notify } from './world.js';
import { spawnShip, issueOrder } from './units.js';
import { refreshDefense } from './economy.js';
import { grantFreeTech, techName } from './tech.js';
import { revealAt } from './fog.js';

addStrings({
  fr: {
    'sw.wake': 'LA NUÉE S’ÉVEILLE',
    'sw.wake.sub': 'Des machines qui se répliquent attaquent tous les empires. Détruisez leur nid.',
    'sw.eat': 'La Nuée dévore {b} sur {p}',
    'sw.down': 'NID DE LA NUÉE DÉTRUIT',
    'sw.down.sub': 'Les machines s’éteignent. Prime : +{m} métal, +{c} cristal, {tech} niveau {lvl}',
    'sw.downOther': 'NID DE LA NUÉE DÉTRUIT',
    'sw.downOther.sub': '{f} a abattu le nid. Les machines s’éteignent.',
    'sw.boss': 'Nid de la Nuée',
    'sw.count': '{n} machines',
  },
  en: {
    'sw.wake': 'THE SWARM AWAKENS',
    'sw.wake.sub': 'Self-replicating machines attack every empire. Destroy their nest.',
    'sw.eat': 'The Swarm devours {b} on {p}',
    'sw.down': 'SWARM NEST DESTROYED',
    'sw.down.sub': 'The machines shut down. Bounty: +{m} metal, +{c} crystal, {tech} level {lvl}',
    'sw.downOther': 'SWARM NEST DESTROYED',
    'sw.downOther.sub': '{f} brought the nest down. The machines shut down.',
    'sw.boss': 'Swarm nest',
    'sw.count': '{n} machines',
  },
});

export const SW = SWARM.id;
const WAKE_MIN = 400, WAKE_MAX = 500;
const CAP_BASE = 20, CAP_MAX = 50;
const EAT_EVERY = 6;

export const swarmOn = () => FEATURES.swarm !== false && FEATURES.happenings !== false;

export function initSwarm(w) {
  const r = rng(((w.seed >>> 0) ^ 0x5ea4e11) >>> 0);
  w.swarm = { state: 'dormant', at: r.range(WAKE_MIN, WAKE_MAX), r, nestId: null, nestPos: null, spawnT: 0, thinkT: 0, evCursor: 0,
    born: 0, eaten: 0, eatT: {}, endT: 0 };
}

/** machines alive (nest excluded) */
export function swarmCount(w) {
  let n = 0;
  for (const s of w.ships) if (!s.dead && s.owner === SW && s.type !== 'nest') n++;
  return n;
}

function nestSpot(w, r) {
  // in the belt, as far as possible from every home world (a common threat, not aimed at the player)
  const homes = w.planets.filter((p) => p.home);
  const R = w.beltRadius || MAP.beltRadius;
  let best = null, bs = -1;
  for (let k = 0; k < 24; k++) {
    const a = r() * Math.PI * 2, rad = R + r.range(-30, 30);
    const pos = { x: Math.cos(a) * rad, y: 0, z: Math.sin(a) * rad };
    let dmin = Infinity;
    for (const h of homes) dmin = Math.min(dmin, Math.hypot(h.pos.x - pos.x, h.pos.z - pos.z));
    for (const p of w.planets) if (Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z) < p.radius * 3 + 40) dmin = -1;
    if (dmin > bs) { bs = dmin; best = pos; }
  }
  return best;
}

function wake(w) {
  const S = w.swarm, pos = nestSpot(w, S.r);
  if (!pos) { S.state = 'dead'; return; }
  const nest = spawnShip(w, 'nest', SW, pos);
  nest.noAI = true; nest.boss = true;
  S.nestId = nest.id; S.nestPos = { ...pos };
  S.state = 'active'; S.t0 = w.t;
  for (let i = 0; i < 10; i++) spawnDrone(w, i % 3 === 2 ? 'weaver' : 'swarmer', pos, 30);
  revealAt(w, pos.x, pos.z, 170);   // the player sees where it is (a column of light in the dust)
  addEvent(w, { type: 'happening', kind: 'swarm', phase: 'start', pos: { ...pos }, shipId: nest.id, title: tx('sw.wake'), sub: tx('sw.wake.sub') });
}

function spawnDrone(w, type, at, spread = 8) {
  const S = w.swarm, a = S.r() * Math.PI * 2, d = S.r() * spread;
  const s = spawnShip(w, type, SW, { x: at.x + Math.cos(a) * d, y: 0, z: at.z + Math.sin(a) * d });
  s.noAI = true;
  S.born++;
  return s;
}

const cap = (w) => Math.min(CAP_MAX, CAP_BASE + Math.floor((w.t - (w.swarm.t0 || w.t)) / 30));

/** the world the machines go for: nearest one that still has buildings (owner does not matter) */
function pickPrey(w, from) {
  let best = null, bd = Infinity;
  for (const p of w.planets) {
    if (!p.slots.some((sl) => sl.b)) continue;
    const d = Math.hypot(p.pos.x - from.x, p.pos.z - from.z) + (p.home ? 250 : 0);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function eat(w, p) {
  // one building level, defences last (they are down anyway when we get here)
  let k = -1;
  for (let i = 0; i < p.slots.length; i++) if (p.slots[i].b && p.slots[i].b !== 'turret' && p.slots[i].b !== 'shieldDome') { k = i; break; }
  if (k < 0) k = p.slots.findIndex((sl) => sl.b);
  if (k < 0) return false;
  const sl = p.slots[k], name = (BUILDINGS[sl.b] || {}).name || sl.b;
  sl.lvl -= 1;
  if (sl.lvl <= 0) { sl.b = null; sl.lvl = 0; }
  refreshDefense(w, p);
  w.swarm.eaten++;
  addEvent(w, { type: 'assimilate', planetId: p.id, pos: { ...p.pos }, slot: k });
  if (p.owner === 0) notify(w, tx('sw.eat', { b: name, p: p.name }), 'bad', 0, 'swarm');
  if (swarmCount(w) < cap(w) + 8) { spawnDrone(w, 'swarmer', p.pos, p.radius * 2.2); spawnDrone(w, 'swarmer', p.pos, p.radius * 2.2); }
  return true;
}

export function stepSwarm(w, dt) {
  const S = w.swarm;
  if (!S || w.outcome || !swarmOn() || (w.campaign && !w.campaign.swarm)) return;   // campaign: the Swarm waits for its chapter
  if (S.state === 'dormant') { if (w.t >= S.at) wake(w); return; }
  // read the new kills (events live until main.js clears them at the end of the frame: each one is read once)
  for (let i = 0; i < w.events.length; i++) {
    const e = w.events[i];
    if (e.type !== 'kill' || e._sw) continue;
    e._sw = true;
    if (S.state === 'active' && e.victimId === S.nestId) { nestDown(w, e); continue; }
    // replication: what the Swarm kills, it rebuilds as one of its own
    if (S.state === 'active' && e.killerOwner === SW && e.victimOwner !== SW && e.pos && swarmCount(w) < cap(w) + 10) {
      spawnDrone(w, e.victimType === 'destroyer' || e.victimType === 'dreadnought' || e.victimType === 'cruiser' ? 'weaver' : 'swarmer', e.pos, 3);
      addEvent(w, { type: 'replicate', pos: { ...e.pos } });
    }
  }
  if (S.state === 'dying') {
    // without the nest the machines burn out within ~12 s
    for (const s of w.ships) if (!s.dead && s.owner === SW) { s.shield = 0; s.hull -= s.hullMax * 0.09 * dt + 4 * dt; if (s.hull <= 0) { s.hull = 0; s.dead = true; addEvent(w, { type: 'explode', pos: { ...s.pos }, size: 1.5, owner: SW }); } }
    if (w.t > S.endT) S.state = 'dead';
    return;
  }
  if (S.state !== 'active') return;
  const nest = w.shipsById.get(S.nestId);
  if (!nest || nest.dead) return;
  nest.pos.x = S.nestPos.x; nest.pos.z = S.nestPos.z; nest.pos.y = 0; nest.vel.x = nest.vel.y = nest.vel.z = 0;
  // production: faster as time goes on, up to the cap
  S.spawnT -= dt;
  if (S.spawnT <= 0) {
    const mins = (w.t - S.t0) / 60;
    S.spawnT = Math.max(3, 8 - mins * 0.7);
    if (swarmCount(w) < cap(w)) spawnDrone(w, S.born % 5 === 4 ? 'weaver' : 'swarmer', S.nestPos, 26);
  }
  // assimilation: machines in orbit of a world with no turret left devour it
  for (const p of w.planets) {
    if (!p.slots.some((sl) => sl.b) || p.defense.turretHp > 0) continue;
    let n = 0;
    const R2 = (p.radius * 2.6 + 24) ** 2;
    for (const s of w.ships) if (!s.dead && s.owner === SW && s.type !== 'nest' && (s.pos.x - p.pos.x) ** 2 + (s.pos.z - p.pos.z) ** 2 < R2) n++;
    if (n < 3) { S.eatT[p.id] = 0; continue; }
    S.eatT[p.id] = (S.eatT[p.id] || 0) + dt * Math.min(3, n / 3);
    if (S.eatT[p.id] >= EAT_EVERY) { S.eatT[p.id] = 0; eat(w, p); }
  }
  // orders (every 3 s): idle machines go for the nearest world that still has buildings; the nest keeps a guard
  S.thinkT -= dt;
  if (S.thinkT > 0) return;
  S.thinkT = 3;
  const free = [];
  let guard = 0;
  for (const s of w.ships) {
    if (s.dead || s.owner !== SW || s.type === 'nest') continue;
    const busy = s.order && s.order.type === 'attackPlanet' && w.planets[s.order.planetId] && w.planets[s.order.planetId].slots.some((sl) => sl.b);
    if (busy) continue;
    if (guard < 4 && Math.hypot(s.pos.x - S.nestPos.x, s.pos.z - S.nestPos.z) < 120) { guard++; continue; }
    free.push(s);
  }
  if (free.length >= 4) {
    const c = free.reduce((a, s) => ({ x: a.x + s.pos.x / free.length, z: a.z + s.pos.z / free.length }), { x: 0, z: 0 });
    const prey = pickPrey(w, c);
    if (prey) issueOrder(w, free.map((s) => s.id), { type: 'attackPlanet', planetId: prey.id });
  }
}

function nestDown(w, e) {
  const S = w.swarm;
  S.state = 'dying'; S.endT = w.t + 14;
  const k = e.killerOwner;
  if (k === 0) {
    const f = w.factions[0], m = 1000, c = 700;
    f.res.metal += m; f.res.crystal += c;
    const id = grantFreeTech(w, 0);
    addEvent(w, { type: 'happening', kind: 'swarm', phase: 'end', pos: { ...S.nestPos }, title: tx('sw.down'),
      sub: tx('sw.down.sub', { m, c, tech: id ? techName(id) : '—', lvl: id ? w.factions[0].tech[id] : '' }) });
  } else {
    if (k >= 0 && w.factions[k]) { const f = w.factions[k]; f.res.metal += 1000; f.res.crystal += 700; }
    addEvent(w, { type: 'happening', kind: 'swarm', phase: 'end', pos: { ...S.nestPos }, title: tx('sw.downOther'),
      sub: tx('sw.downOther.sub', { f: k >= 0 && w.factions[k] ? w.factions[k].name : '?' }) });
  }
}
