// NOVARA 3D — economy (agent 1): income, build/ship queues, defense maxima, order helpers. Pure JS, no three.js.
import { ECON, COMBAT } from '../config.js';
import { PLANET_TYPES, BUILDINGS, SHIPS, SHIP_IDS, BUILDING_IDS } from '../data.js';
import { getPlanet, getFaction, notify, addEvent } from './world.js';
import { techMult } from './tech.js';
import { applyTraitIncome, traitDefense } from './traits.js';
import { archDomeBonus } from './architects.js';
import { spawnShip, issueOrder } from './units.js';
import { addStrings, t as tx } from '../core/i18n.js';

addStrings({
  fr: {
    'eco.err.planetNotFound': 'Planète introuvable',
    'eco.err.notOwned': 'Planète non possédée',
    'eco.err.slotNotFound': 'Emplacement introuvable',
    'eco.err.slotBusy': 'Emplacement occupé',
    'eco.err.maxLevel': 'Niveau maximum atteint',
    'eco.err.chooseBuilding': 'Emplacement vide : choisir un bâtiment',
    'eco.err.unknownBuilding': 'Bâtiment inconnu',
    'eco.err.alreadyBuilt': 'Déjà construit sur cette planète',
    'eco.err.queueFull': 'File pleine',
    'eco.err.popCap': 'Flotte au maximum ({n} vaisseaux)',
    'eco.err.noResources': 'Ressources insuffisantes',
    'eco.err.unknownShip': 'Vaisseau inconnu',
    'eco.err.shipyardReq': 'Chantier orbital requis (niv. {n})',
    'eco.err.itemNotFound': 'Élément introuvable',
    'eco.n.built': '{b} niv. {lvl} terminé — {p}',
    'eco.n.prodDone': 'Production terminée sur {p}',
  },
  en: {
    'eco.err.planetNotFound': 'Planet not found',
    'eco.err.notOwned': 'Planet not owned',
    'eco.err.slotNotFound': 'Slot not found',
    'eco.err.slotBusy': 'Slot occupied',
    'eco.err.maxLevel': 'Maximum level reached',
    'eco.err.chooseBuilding': 'Empty slot: choose a building',
    'eco.err.unknownBuilding': 'Unknown building',
    'eco.err.alreadyBuilt': 'Already built on this planet',
    'eco.err.queueFull': 'Queue full',
    'eco.err.popCap': 'Fleet at maximum ({n} ships)',
    'eco.err.noResources': 'Insufficient resources',
    'eco.err.unknownShip': 'Unknown ship',
    'eco.err.shipyardReq': 'Orbital shipyard required (lvl {n})',
    'eco.err.itemNotFound': 'Item not found',
    'eco.n.built': '{b} lvl {lvl} complete — {p}',
    'eco.n.prodDone': 'Production complete on {p}',
  },
});

const RES = ['metal', 'crystal', 'deut'];
const zeros = () => ({ metal: 0, crystal: 0, deut: 0 });
const fail = (error, extra = {}) => ({ ok: false, error, ...extra });

/* ---------- costs & times ---------- */
function defOf(b) { return typeof b === 'string' ? BUILDINGS[b] : b; }

/** Cost to reach level `lvl` (1 = first build). cost(level) = baseCost * factor^(level-1). */
export function buildingCost(b, lvl = 1) {
  const def = defOf(b);
  const k = Math.pow(def.factor, Math.max(0, lvl - 1));
  const out = zeros();
  for (const r of RES) out[r] = Math.round((def.baseCost[r] || 0) * k);
  return out;
}

/** Seconds to reach level `lvl`. time(level) = baseTime * 1.45^(level-1). */
export function buildingTime(b, lvl = 1) {
  const def = defOf(b);
  return def.baseTime * Math.pow(1.45, Math.max(0, lvl - 1));
}

export function canAfford(f, cost) {
  if (!f || !f.res || !cost) return false;
  for (const r of RES) if ((f.res[r] || 0) < (cost[r] || 0)) return false;
  return true;
}

/* ---------- planet helpers ---------- */
/** Built shipyard level on the planet (0 when none). */
export function shipyardLevel(p) {
  if (!p) return 0;
  for (const s of p.slots) if (s.b === 'shipyard') return s.lvl;
  return 0;
}

/** Ship type ids this planet can produce. */
export function availableShips(p) {
  const lvl = shipyardLevel(p);
  return SHIP_IDS.filter((id) => SHIPS[id].shipyard <= lvl && (!SHIPS[id].arch || (SHIPS[id].unlocked && p.owner === 0)));   // phase 6: the Guardian is the player's once unlocked
}

function speedMult(p) { return 1 + 0.25 * Math.max(0, shipyardLevel(p) - 1); }

/** State of slot i once every queued build on it has completed. */
function effective(p, i) {
  let b = p.slots[i].b, lvl = p.slots[i].lvl;
  for (const q of p.queue) if (q.kind === 'build' && q.slot === i) { b = q.b; lvl = q.toLvl; }
  if (lvl <= 0 || !b) return { b: null, lvl: 0 };
  return { b, lvl };
}

/** Number of buildings `b` present or queued on the planet (for max:1 rules). */
function countEffective(p, b) {
  let n = 0;
  for (let i = 0; i < p.slots.length; i++) if (effective(p, i).b === b) n++;
  return n;
}

/** Owning faction of a planet, or null. */
function ownerOf(w, p) { return p.owner >= 0 ? getFaction(w, p.owner) : null; }

/* ---------- defense maxima ---------- */
/**
 * Recompute turret/dome maxima from the built slots. Growth is added to the current value (a new
 * turret arrives at full HP); fill=true sets current values to the maxima.
 */
export function refreshDefense(w, p, fill = false) {
  const d = p.defense;
  const T = BUILDINGS.turret.turret;
  let tMax = 0, dps = 0, range = 0, dMax = 0;
  for (const s of p.slots) {
    if (!s.b || s.lvl <= 0) continue;
    if (s.b === 'turret') {
      tMax += T.hp * s.lvl;
      dps += T.dps * s.lvl;
      range = Math.max(range, T.range);
    } else if (s.b === 'shieldDome') {
      dMax += BUILDINGS.shieldDome.dome.hp * s.lvl;
    }
  }
  dMax *= archDomeBonus(w, p);   // phase 6: the Architects' shield room
  const tk = traitDefense(p);   // fortified moon
  tMax *= tk; dps *= tk;
  const growT = Math.max(0, tMax - d.turretHpMax);
  const growD = Math.max(0, dMax - d.domeMax);
  d.turretHpMax = tMax;
  d.dps = dps;
  d.range = range;
  d.domeMax = dMax;
  if (fill) {
    d.turretHp = tMax;
    d.dome = dMax;
  } else {
    d.turretHp = Math.min(tMax, Math.max(0, d.turretHp + growT));
    d.dome = Math.min(dMax, Math.max(0, d.dome + growD));
  }
}

/** Income per second of one planet (zero when neutral), including AI income multiplier. */
export function planetIncome(w, p) {
  const out = zeros();
  if (!p || p.owner < 0) return out;
  const f = getFaction(w, p.owner);
  if (!f) return out;
  const bonus = (PLANET_TYPES[p.type] && PLANET_TYPES[p.type].bonus) || {};
  for (const s of p.slots) {
    if (!s.b || s.lvl <= 0) continue;
    const inc = BUILDINGS[s.b] && BUILDINGS[s.b].income;
    if (!inc) continue;
    const k = s.lvl * Math.pow(1.18, s.lvl - 1);
    for (const r of RES) if (inc[r]) out[r] += inc[r] * k * (bonus[r] || 1);
  }
  for (const r of RES) out[r] += ECON.baseIncome[r] || 0;
  applyTraitIncome(p, out);   // planet trait (sim/traits.js)
  const mult = (f.player ? 1 : (w.diff ? w.diff.aiIncome : 1)) * techMult(w, p.owner, 'income');
  for (const r of RES) out[r] *= mult;
  return out;
}

/* ---------- queue processing ---------- */
function completeItem(w, p, it) {
  if (it.kind === 'build') {
    const s = p.slots[it.slot];
    if (s) { s.b = it.b; s.lvl = it.toLvl; }
    refreshDefense(w, p);
    addEvent(w, { type: 'built', planetId: p.id, b: it.b, lvl: it.toLvl, owner: p.owner });
    const f = getFaction(w, p.owner);
    if (f && f.player) notify(w, tx('eco.n.built', { b: BUILDINGS[it.b].name, lvl: it.toLvl, p: p.name }), 'good', 0, 'built');
    return;
  }
  // ship: spawn on the sun-facing side of the planet, small deterministic angle offset
  const base = Math.atan2(-p.pos.z, -p.pos.x);
  const jitter = (((w.nextId * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.8;
  const a = base + jitter;
  const d = p.radius * COMBAT.orbitDistance + 8;
  const pos = { x: p.pos.x + Math.cos(a) * d, y: 0, z: p.pos.z + Math.sin(a) * d };
  const ship = spawnShip(w, it.ship, p.owner, pos);
  if (p.rally) issueOrder(w, [ship.id], { type: 'move', point: { x: p.rally.x, y: p.rally.y, z: p.rally.z } });
  else issueOrder(w, [ship.id], { type: 'defend', planetId: p.id });
  const f = getFaction(w, p.owner);
  if (f && f.player) w.stats.shipsBuilt++;
}

/**
 * Balance pass: buildings and ships no longer wait for each other. Buildings go one at a time (in order);
 * the shipyard works on several ships at once (ECON.shipLanes + shipyard level), each lane carrying over its
 * leftover time to the next ship.
 */
function progressQueue(w, p, dt) {
  const mult0 = speedMult(p);
  let shipDone = false;
  // building line
  let budget = dt;
  while (budget > 0) {
    const i = p.queue.findIndex((q) => q.kind === 'build');
    if (i < 0) break;
    const it = p.queue[i];
    if (it.t > budget) { it.t -= budget; budget = 0; }
    else { budget -= Math.max(0, it.t); it.t = 0; p.queue.splice(i, 1); completeItem(w, p, it); }
  }
  // ship lanes
  // parallel lanes are the player's (the AIs keep one ship at a time: their pace is tuned in ai.js)
  const pf = getFaction(w, p.owner);
  const lanes = pf && pf.player ? Math.max(1, (ECON.shipLanes || 0) + (shipyardLevel(p) || 0)) : 1;
  for (let lane = 0; lane < lanes; lane++) {
    let b = dt;
    while (b > 0) {
      // the lane-th ship still in the queue
      let k = -1, n = 0;
      for (let j = 0; j < p.queue.length; j++) if (p.queue[j].kind === 'ship') { if (n === lane) { k = j; break; } n++; }
      if (k < 0) break;
      const it = p.queue[k];
      const need = it.t / mult0;
      if (need > b) { it.t -= b * mult0; b = 0; }
      else { b -= Math.max(0, need); it.t = 0; p.queue.splice(k, 1); shipDone = true; completeItem(w, p, it); }
    }
  }
  if (shipDone && p.queue.length === 0) {
    const f = getFaction(w, p.owner);
    if (f && f.player) notify(w, tx('eco.n.prodDone', { p: p.name }), 'good', 0, 'prod');
  }
}

/* ---------- per-step ---------- */
/** Income, queue progress, dome regeneration for every owned planet. */
export function stepEconomy(w, dt) {
  for (const f of w.factions) f.income = zeros();
  for (const p of w.planets) {
    if (p.owner < 0) continue;
    const f = getFaction(w, p.owner);
    if (!f) continue;
    const inc = planetIncome(w, p);
    for (const r of RES) {
      f.income[r] += inc[r];
      f.res[r] += inc[r] * dt;
    }
    if (p.defense.domeMax > 0 && !(p.sabotageUntil > w.t)) {   // sabotaged: the dome stays down
      const dome = p.slots.find((s) => s.b === 'shieldDome');
      const lvl = dome ? dome.lvl : 0;
      p.defense.dome = Math.min(p.defense.domeMax, p.defense.dome + BUILDINGS.shieldDome.dome.regen * lvl * dt);
    }
    if (p.queue.length) progressQueue(w, p, dt);
  }
}

/* ---------- orders ---------- */
/**
 * Build in an empty slot (b required) or upgrade the building in an occupied slot (b omitted or same).
 * Pays immediately and queues the job.
 */
export function orderBuild(w, planetId, slot, b) {
  const p = getPlanet(w, planetId);
  if (!p) return fail(tx('eco.err.planetNotFound'));
  const f = ownerOf(w, p);
  if (!f) return fail(tx('eco.err.notOwned'));
  if (!Number.isInteger(slot) || !p.slots[slot]) return fail(tx('eco.err.slotNotFound'));

  const eff = effective(p, slot);
  let bid, lvl;
  if (eff.b) {
    if (b && b !== eff.b) return fail(tx('eco.err.slotBusy'));
    if (eff.lvl >= ECON.maxLevel) return fail(tx('eco.err.maxLevel'));
    bid = eff.b;
    lvl = eff.lvl + 1;
  } else {
    if (!b) return fail(tx('eco.err.chooseBuilding'));
    if (!BUILDINGS[b]) return fail(tx('eco.err.unknownBuilding'));
    if (BUILDINGS[b].max === 1 && countEffective(p, b) > 0) return fail(tx('eco.err.alreadyBuilt'));
    bid = b;
    lvl = 1;
  }
  if (p.queue.length >= ECON.maxQueue) return fail(tx('eco.err.queueFull'));
  const cost = buildingCost(bid, lvl);
  if (!canAfford(f, cost)) return fail(tx('eco.err.noResources'));

  for (const r of RES) f.res[r] -= cost[r];
  const time = buildingTime(bid, lvl);
  p.queue.push({ kind: 'build', slot, b: bid, toLvl: lvl, t: time, total: time, cost });
  return { ok: true, error: null };
}

/** Queue `count` ships (clamped to queue room and affordability). Pays per ship. */
export function orderShip(w, planetId, shipType, count = 1) {
  const p = getPlanet(w, planetId);
  if (!p) return fail(tx('eco.err.planetNotFound'), { queued: 0 });
  const f = ownerOf(w, p);
  if (!f) return fail(tx('eco.err.notOwned'), { queued: 0 });
  const def = SHIPS[shipType];
  if (!def) return fail(tx('eco.err.unknownShip'), { queued: 0 });
  if (shipyardLevel(p) < def.shipyard) return fail(tx('eco.err.shipyardReq', { n: def.shipyard }), { queued: 0 });

  // fleet cap (alive + queued ships of the faction)
  if (ECON.popCap > 0) {
    let pop = 0;
    for (const s of w.ships) if (!s.dead && s.owner === p.owner) pop++;
    for (const q of w.planets) if (q.owner === p.owner) for (const it of q.queue) if (it.kind === 'ship') pop++;
    if (pop >= ECON.popCap) return fail(tx('eco.err.popCap', { n: ECON.popCap }), { queued: 0 });
    count = Math.min(Math.max(1, Math.floor(Number(count) || 1)), ECON.popCap - pop);
  }
  const want = Math.max(1, Math.floor(Number(count) || 1));
  const room = ECON.maxQueue - p.queue.length;
  if (room <= 0) return fail(tx('eco.err.queueFull'), { queued: 0 });
  const n = Math.min(want, room);

  let queued = 0;
  while (queued < n && canAfford(f, def.cost)) {
    for (const r of RES) f.res[r] -= def.cost[r] || 0;
    p.queue.push({ kind: 'ship', ship: shipType, t: def.time, total: def.time, cost: { ...zeros(), ...def.cost } });
    queued++;
  }
  if (!queued) return fail(tx('eco.err.noResources'), { queued: 0 });
  return { ok: true, error: null, queued };
}

/**
 * Remove queue[index] and refund it (ECON.refundRatio). Cancelling a build also cancels later
 * queued builds on the same slot, since they depend on it.
 */
export function cancelQueue(w, planetId, index) {
  const p = getPlanet(w, planetId);
  if (!p || !Number.isInteger(index) || index < 0 || index >= p.queue.length) {
    return fail(tx('eco.err.itemNotFound'), { refund: zeros() });
  }
  const item = p.queue[index];
  const drop = new Set([index]);
  if (item.kind === 'build') {
    for (let i = index + 1; i < p.queue.length; i++) {
      const q = p.queue[i];
      if (q.kind === 'build' && q.slot === item.slot) drop.add(i);
    }
  }
  const refund = zeros();
  for (let i = p.queue.length - 1; i >= 0; i--) {
    if (!drop.has(i)) continue;
    const q = p.queue[i];
    for (const r of RES) refund[r] += (q.cost[r] || 0) * ECON.refundRatio;
    p.queue.splice(i, 1);
  }
  const f = ownerOf(w, p);
  if (f) for (const r of RES) f.res[r] += refund[r];
  return { ok: true, error: null, refund };
}

/**
 * What can be built or upgraded in a slot, for the HUD. Empty slot: one entry per building id
 * (max:1 buildings already present or queued are left out). Occupied slot: one upgrade entry.
 * Entries: { b, lvl (target level), cost, time, ok, reason }; reason is null when ok.
 * At max level the entry has cost and time null.
 */
export function slotActions(w, p, slot) {
  if (!p || !Number.isInteger(slot) || !p.slots[slot]) return [];
  const f = ownerOf(w, p);
  const eff = effective(p, slot);
  const queueFull = p.queue.length >= ECON.maxQueue;

  const entry = (b, lvl) => {
    const cost = buildingCost(b, lvl);
    const time = buildingTime(b, lvl);
    let reason = null;
    if (!f) reason = tx('eco.err.notOwned');
    else if (queueFull) reason = tx('eco.err.queueFull');
    else if (!canAfford(f, cost)) reason = tx('eco.err.noResources');
    return { b, lvl, cost, time, ok: reason === null, reason };
  };

  const out = [];
  if (eff.b) {
    if (eff.lvl >= ECON.maxLevel) {
      out.push({ b: eff.b, lvl: eff.lvl, cost: null, time: null, ok: false, reason: tx('eco.err.maxLevel') });
    } else {
      out.push(entry(eff.b, eff.lvl + 1));
    }
  } else {
    for (const b of BUILDING_IDS) {
      if (BUILDINGS[b].max === 1 && countEffective(p, b) > 0) continue;
      out.push(entry(b, 1));
    }
  }
  return out;
}
