// NOVARA 3D — AI empires (agent 4). Pure JS: never imports three.js.
// Each AI faction thinks every 2..4 s (x w.diff.aiThink): economy, ship production, military, defence.
import { orderBuild, orderShip, availableShips, shipyardLevel, canAfford, buildingCost } from './economy.js';
import { issueOrder } from './units.js';
import { shipPower, planetThreat } from './combat.js';
import { SHIPS } from '../data.js';
import { ECON } from '../config.js';
import { rng, vdist, vdist2 } from '../core/util.js';

const MAX_LVL = ECON.maxLevel;
const EARLY_END = 360;                     // s: before this, prefer nearest neutral planets
const PERS_BY_ID = { 1: 'aggressive', 2: 'builder', 3: 'turtle' };
const K_TIME = { aggressive: 0.8, builder: 1, turtle: 1.1 };      // time-gate scaling per personality
const DOME_GATE = { aggressive: 720, builder: 480, turtle: 360 }; // s
const AGGRO_MUL = { aggressive: 0.85, builder: 1, turtle: 1.15 };
const GRACE = { facile: 900, normal: 540, difficile: 300 };       // s before AI may attack player planets
const SHIP_W = {
  aggressive: { fighter: 5, interceptor: 2, bomber: 1.2, cruiser: 1.5, frigate: 0.5, destroyer: 0.6, dreadnought: 0.15 },
  builder: { fighter: 3, interceptor: 2, bomber: 1.0, cruiser: 2, frigate: 0.9, destroyer: 0.8, dreadnought: 0.25 },
  turtle: { fighter: 3, interceptor: 3, bomber: 0.7, cruiser: 1.2, frigate: 1.2, destroyer: 0.5, dreadnought: 0.2 },
};
const NO_ORDER = { type: 'idle' };
const warned = new Set();

function warnOnce(kind, e) {
  const key = kind + ':' + (e && e.message);
  if (warned.has(key)) return;
  warned.add(key);
  console.warn('[ai]', kind, e);
}

const ordOf = (s) => s.order || NO_ORDER;
// Planet defence in the same unit as shipPower(): (hp) * dps / 1000 (turrets + dome).
const defEst = (p) => ((p.defense.turretHp || 0) + (p.defense.dome || 0)) * (p.defense.dps || 0) / 1000;
const builtCount = (p) => p.slots.reduce((n, s) => n + (s.b ? 1 : 0), 0);
const graceOf = (w) => GRACE[w.difficulty] || GRACE.normal;

/** Shipyard level target by game time (2 at ~3 min, 3 at ~7 min, 4 at ~12 min, scaled by personality). */
function gateLevel(t, k) {
  if (t >= 720 * k) return 4;
  if (t >= 420 * k) return 3;
  if (t >= 180 * k) return 2;
  return 1;
}

const RESERVE_T = 300;   // s: the player's first target (world.js reservedFor) is left alone this long
const reserved = (w, f, p) => p.reservedFor != null && p.reservedFor !== f.id && w.t < RESERVE_T;

function attackable(w, f, p) {
  if (p.owner === f.id) return false;
  if (p.owner < 0) return !reserved(w, f, p);
  const of = w.factions[p.owner];
  if (!of || !of.alive) return false;
  if (of.player && w.t < graceOf(w)) return false;
  if (of.player && f.ai && f.ai.pact) return false;   // phase 4: truce or alliance with the player
  return true;
}

function initAI(w, f, ai) {
  ai.init = true;
  ai.pers = PERS_BY_ID[f.id] || 'builder';
  ai.k = K_TIME[ai.pers];
  ai.rng = rng(((w.seed >>> 0) ^ Math.imul(f.id + 1, 0x9e3779b1)) >>> 0 || 1);
  ai.next = w.t + 1 + ai.rng() * 2;
  ai.target = null;
  ai.launched = false;
  ai.launchT = 0;
  ai.retreatUntil = 0;
  ai.summary = null;
}

function buildCtx(w, f, ai) {
  const mine = [];
  for (const p of w.planets) if (p.owner === f.id) mine.push(p);
  const homeP = f.homeId >= 0 ? w.planets[f.homeId] : null;
  const home = homeP && homeP.owner === f.id ? homeP : (mine[0] || null);
  const thr = new Map();
  for (const p of mine) {
    const v = planetThreat(w, p, f.id);
    thr.set(p.id, v > 0 ? v : 0);
  }
  return { mine, home, thr, t: w.t, k: ai.k, pers: ai.pers };
}

function isFrontier(w, f, p) {
  for (const q of w.planets) if (q.owner !== f.id && vdist(p.pos, q.pos) < 260) return true;
  return false;
}

/* ---------- economy ---------- */

/** Ordered build candidates for planet p: {b, slot, lvl} (lvl = level after build). */
function planCandidates(w, f, p, c) {
  const out = [];
  const slots = p.slots;
  const reserved = new Set();
  for (const q of p.queue) if (q.kind === 'build') reserved.add(q.slot);

  const count = (b) => {
    let n = 0;
    for (const s of slots) if (s.b === b) n++;
    for (const q of p.queue) {
      if (q.kind === 'build' && q.b === b && !(slots[q.slot] && slots[q.slot].b === b)) n++;
    }
    return n;
  };
  const maxLvl = (b) => {
    let m = 0;
    for (const s of slots) if (s.b === b && s.lvl > m) m = s.lvl;
    return m;
  };
  let firstEmpty = -1;
  for (let i = 0; i < slots.length; i++) {
    if (!slots[i].b && !reserved.has(i)) { firstEmpty = i; break; }
  }
  const newAt = (b) => (firstEmpty >= 0 ? { b, slot: firstEmpty, lvl: 1 } : null);
  const upg = (b, cap) => {
    let best = -1;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (s.b === b && s.lvl < cap && !reserved.has(i) && (best < 0 || s.lvl < slots[best].lvl)) best = i;
    }
    return best >= 0 ? { b, slot: best, lvl: slots[best].lvl + 1 } : null;
  };
  const add = (x) => { if (x) out.push(x); };

  const { t, k, pers } = c;
  const isDeut = p.type === 'ocean' || p.type === 'ice' || p.type === 'gas';
  const isHome = !!c.home && p.id === c.home.id;
  const threat = c.thr.get(p.id) || 0;
  const frontier = isFrontier(w, f, p);

  // 1. defence when threatened or on the frontier
  const turretsNow = count('turret');
  let tWant = 0;
  if (threat > 0) tWant = pers === 'turtle' ? 3 : 2;
  else if (frontier) tWant = pers === 'turtle' ? 2 : 1;
  if (turretsNow < tWant) add(newAt('turret'));
  if (threat > 0) add(upg('turret', 3));

  // 2. first mines and rig
  if (count('metalMine') === 0) add(newAt('metalMine'));
  if (count('crystalMine') === 0) add(newAt('crystalMine'));
  if (isDeut && count('deutRig') === 0) add(newAt('deutRig'));

  // 3. home: shipyard upgrades, dome
  if (isHome) {
    add(upg('shipyard', Math.min(MAX_LVL, gateLevel(t, k))));
    if (t >= DOME_GATE[pers] && count('shieldDome') === 0) add(newAt('shieldDome'));
  }

  // 4. mine upgrades by time gates
  // rich empires (stock piling up) skip the time gates and upgrade to the max
  const rich = f.res.metal > 1500 || f.res.crystal > 800;
  add(upg('metalMine', rich ? MAX_LVL : Math.min(MAX_LVL, 1 + Math.floor(t / 200) + (pers === 'builder' ? 1 : 0))));
  add(upg('crystalMine', rich ? MAX_LVL : Math.min(MAX_LVL, 1 + Math.floor(t / 260))));
  if (isDeut) add(upg('deutRig', rich ? MAX_LVL : Math.min(MAX_LVL, 1 + Math.floor(t / 300))));

  // 5. second shipyard on a big planet (max 2 empire-wide)
  if (!isHome && maxLvl('shipyard') === 0 && p.radius >= 9 && t >= 600 * k && yardsOf(c) < 2) {
    add(newAt('shipyard'));
  }

  // 6. fill empty slots
  const mc = count('metalMine'), cc = count('crystalMine');
  if (isDeut && count('deutRig') < 2) add(newAt('deutRig'));
  add(newAt(mc <= cc ? 'metalMine' : 'crystalMine'));
  if (pers === 'turtle') add(upg('turret', 2));
  return out;
}

function yardsOf(c) {
  let n = 0;
  for (const p of c.mine) if (shipyardLevel(p) > 0) n++;
  return n;
}

function economyFor(w, f, p, c) {
  let guard = 0;
  while (p.queue.length < 2 && guard++ < 2) {
    const cands = planCandidates(w, f, p, c);
    let done = false;
    for (const cd of cands) {
      if (!canAfford(f, buildingCost(cd.b, cd.lvl))) continue;
      const r = orderBuild(w, p.id, cd.slot, cd.b);
      if (r && r.ok) { done = true; break; }
    }
    if (!done) break;
  }
}

/* ---------- ships ---------- */

function pickShip(w, f, ai, avail, budget, own, enemy, t) {
  const weights = SHIP_W[ai.pers];
  const list = [];
  let total = 0;
  for (const id of avail) {
    const def = SHIPS[id];
    if (!def) continue;
    const cost = def.cost;
    if (cost.metal > budget.metal || cost.crystal > budget.crystal || cost.deut > budget.deut) continue;
    if (!canAfford(f, cost)) continue;
    let wgt = weights[id] || 0.5;
    if (id === 'destroyer' && t < 600 * ai.k) wgt = 0;
    if (id === 'dreadnought' && t < 960 * ai.k) wgt = 0;
    if (id === 'frigate' && own.frigate * 6 > own.fighter + own.interceptor + own.cruiser + own.bomber + 2) wgt *= 0.2;   // a few medics, not a hospital fleet
    if (id === 'interceptor' && enemy.fighter > 1.5 * (own.fighter + 2)) wgt *= 2.5;
    if ((id === 'cruiser' || id === 'destroyer') && enemy.cruiser + enemy.destroyer > own.cruiser + own.destroyer) wgt *= 1.8;
    if (wgt <= 0) continue;
    list.push([id, wgt]);
    total += wgt;
  }
  if (!list.length) return null;
  let r = ai.rng() * total;
  for (const [id, wgt] of list) {
    r -= wgt;
    if (r <= 0) return id;
  }
  return list[list.length - 1][0];
}

function shipsFor(w, f, ai, p, budget, own, enemy) {
  if (p.owner !== f.id || !(shipyardLevel(p) > 0)) return;
  let n = 0;
  const rich = budget.metal > 2000;
  const maxN = rich ? 4 : 2;
  while (p.queue.length < (rich ? 5 : 3) && n < maxN) {
    const avail = availableShips(p);
    if (!avail || !avail.length) break;
    const type = pickShip(w, f, ai, avail, budget, own, enemy, w.t);
    if (!type) break;
    const r = orderShip(w, p.id, type, 1);
    if (!r || !r.ok) break;
    const cost = SHIPS[type].cost;
    budget.metal -= cost.metal; budget.crystal -= cost.crystal; budget.deut -= cost.deut;
    n++;
  }
}

/* ---------- military ---------- */

function rallyPoint(home) {
  const r = Math.hypot(home.pos.x, home.pos.z) || 1;
  const d = home.radius * 1.9 + 60;
  return { x: home.pos.x - (home.pos.x / r) * d, y: 0, z: home.pos.z - (home.pos.z / r) * d };
}

function needsRally(s, rally) {
  const o = ordOf(s);
  if (o.type === 'move' && o.point && vdist(o.point, rally) < 40) return false;
  if (o.type === 'idle' && vdist(s.pos, rally) < 150) return false;
  return true;
}

function pickTarget(w, f, c) {
  const t = w.t;
  const home = c.home;
  // early game: nearest neutral planet
  if (t < EARLY_END && home) {
    let best = null, bestD = Infinity;
    for (const p of w.planets) {
      if (p.owner !== -1 || reserved(w, f, p)) continue;
      const d = vdist(home.pos, p.pos);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) return best.id;
  }
  // later: best value / defence ratio among neutrals and enemies (player after grace)
  let best = null, bestS = -Infinity;
  for (const p of w.planets) {
    if (!attackable(w, f, p)) continue;
    const dist = home ? vdist(home.pos, p.pos) : 0;
    const def = defEst(p) + (planetThreat(w, p, f.id) || 0);
    const value = 1 + 0.4 * builtCount(p) + (p.home ? 2.5 : 0) + (p.owner === -1 ? 0.5 : 0);
    let s = value / (1 + def / 200) / (1 + dist / 900);
    if (c.pers === 'aggressive' && p.owner >= 0 && t > 240) s *= 1.3;
    if (c.pers === 'turtle' && p.owner === -1) s *= 1.15;
    if (s > bestS) { bestS = s; best = p; }
  }
  return best ? best.id : null;
}

function militaryPhase(w, f, ai, c, own) {
  const t = w.t;
  const home = c.home;
  const n = own.length;
  if (!home || n === 0) { ai.launched = false; ai.summary = { power: 0, strike: 0, launched: false }; return; }

  const pows = new Float64Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) { const v = shipPower(own[i]) || 0; pows[i] = v; total += v; }

  // home guard: nearest ships (idle first) up to 30 % of total power
  const dh = new Float64Array(n);
  for (let i = 0; i < n; i++) dh[i] = vdist2(own[i].pos, home.pos);
  const attacking = (i) => (ordOf(own[i]).type === 'attackPlanet' ? 1 : 0);
  const idx = Array.from({ length: n }, (_, i) => i);
  idx.sort((a, b) => (attacking(a) - attacking(b)) || (dh[a] - dh[b]));
  const used = new Uint8Array(n);
  let gp = 0;
  const guardTarget = total * 0.3;
  for (const i of idx) {
    if (gp >= guardTarget) break;
    used[i] = 1;
    gp += pows[i];
  }
  const gIds = [];
  for (let i = 0; i < n; i++) {
    if (!used[i]) continue;
    const o = ordOf(own[i]);
    if (!(o.type === 'defend' && o.planetId === home.id)) gIds.push(own[i].id);
  }
  if (gIds.length) issueOrder(w, gIds, { type: 'defend', planetId: home.id });

  // defence: send nearest free ships to threatened planets
  const threatened = c.mine
    .filter((p) => (c.thr.get(p.id) || 0) > 0)
    .sort((a, b) => c.thr.get(b.id) - c.thr.get(a.id))
    .slice(0, 3);
  for (const p of threatened) {
    const need = c.thr.get(p.id) * 1.3;
    const cand = [];
    for (let i = 0; i < n; i++) if (!used[i]) cand.push(i);
    cand.sort((a, b) => (attacking(a) - attacking(b)) || (vdist2(own[a].pos, p.pos) - vdist2(own[b].pos, p.pos)));
    let got = 0;
    const ids = [];
    for (const i of cand) {
      if (got >= need) break;
      used[i] = 1;
      got += pows[i];
      const o = ordOf(own[i]);
      if (!(o.type === 'defend' && o.planetId === p.id)) ids.push(own[i].id);
    }
    if (ids.length) issueOrder(w, ids, { type: 'defend', planetId: p.id });
  }

  // strike group = everything not guarding
  const strike = [];
  let sp = 0;
  for (let i = 0; i < n; i++) if (!used[i]) { strike.push(i); sp += pows[i]; }

  // target management
  let tgt = ai.target != null ? w.planets[ai.target] : null;
  if (tgt && !attackable(w, f, tgt)) { tgt = null; ai.target = null; ai.launched = false; }
  if (!strike.length) ai.launched = false;
  if (!tgt && strike.length) {
    const id = pickTarget(w, f, c);
    ai.target = id;
    tgt = id != null ? w.planets[id] : null;
    ai.launched = false;
  }

  // launch / retreat
  let tthr = 0;
  if (tgt && strike.length) {
    tthr = planetThreat(w, tgt, f.id) || 0;
    if (!ai.launched) {
      // events.js may set a temporary aggression multiplier on faction.ai (mutiny, provocation…)
      const evAggro = f.ai && f.ai.aggression != null && (f.ai.aggressionUntil == null || t < f.ai.aggressionUntil) ? f.ai.aggression : 1;
      const req = (1.5 * (defEst(tgt) + tthr) * AGGRO_MUL[c.pers]) / (w.diff.aiAggro * evAggro);
      if (sp > req && t >= ai.retreatUntil) { ai.launched = true; ai.launchT = t; }
    } else if (sp < 0.5 * tthr) {
      ai.launched = false;
      ai.target = null;
      ai.retreatUntil = t + 45;
      tgt = null;
    }
  } else {
    ai.launched = false;
  }

  // orders for strike group
  if (strike.length) {
    if (ai.launched && tgt) {
      const ids = [];
      for (const i of strike) {
        const o = ordOf(own[i]);
        if (!(o.type === 'attackPlanet' && o.planetId === tgt.id)) ids.push(own[i].id);
      }
      if (ids.length) issueOrder(w, ids, { type: 'attackPlanet', planetId: tgt.id });
    } else {
      const rally = rallyPoint(home);
      const ids = [];
      for (const i of strike) if (needsRally(own[i], rally)) ids.push(own[i].id);
      if (ids.length) issueOrder(w, ids, { type: 'move', point: rally });
    }
  }

  ai.summary = {
    power: Math.round(total),
    guard: gp,
    strike: sp,
    launched: !!ai.launched,
    threat: tthr,
  };
}

/* ---------- think ---------- */

function thinkFaction(w, f, ai) {
  const c = buildCtx(w, f, ai);
  if (!c.mine.length) { ai.summary = { power: 0, strike: 0, launched: false }; return; }

  // economy
  for (const p of c.mine) economyFor(w, f, p, c);

  // ship production with a 60 % spend budget
  const own = [];
  const enemy = { fighter: 0, interceptor: 0, bomber: 0, cruiser: 0, frigate: 0, destroyer: 0, dreadnought: 0 };
  const ownCnt = { fighter: 0, interceptor: 0, bomber: 0, cruiser: 0, frigate: 0, destroyer: 0, dreadnought: 0 };
  for (const s of w.ships) {
    if (s.dead) continue;
    if (s.owner === f.id) {
      if (s.noAI) continue;   // raid / mothership ships follow their own orders (happenings.js)
      own.push(s);
      if (ownCnt[s.type] !== undefined) ownCnt[s.type]++;
    } else if (enemy[s.type] !== undefined) {
      enemy[s.type]++;
    }
  }
  const budget = { metal: f.res.metal * 0.6, crystal: f.res.crystal * 0.6, deut: f.res.deut * 0.6 };
  for (const p of c.mine) shipsFor(w, f, ai, p, budget, ownCnt, enemy);

  // military + defence (own ships collected before production; new ships join next think)
  militaryPhase(w, f, ai, c, own);
}

export function stepAI(w, dt) {
  try {
    for (const f of w.factions) {
      if (f.player || !f.alive || f.dormant) continue;   // campaign: an empire sleeps until the story wakes it
      const ai = f.ai || (f.ai = {});
      if (!ai.init) initAI(w, f, ai);
      if (w.t < ai.next) continue;
      ai.next = w.t + (2 + 2 * ai.rng()) * w.diff.aiThink;
      try {
        thinkFaction(w, f, ai);
      } catch (e) {
        warnOnce('think', e);
      }
    }
  } catch (e) {
    warnOnce('step', e);
  }
}

/** Per-faction summary for debugging / tests. */
export function aiDebug(w) {
  return w.factions
    .filter((f) => !f.player)
    .map((f) => {
      const ai = f.ai || {};
      let planets = 0, ships = 0;
      for (const p of w.planets) if (p.owner === f.id) planets++;
      for (const s of w.ships) if (!s.dead && s.owner === f.id) ships++;
      return {
        id: f.id,
        name: f.name,
        alive: f.alive,
        personality: ai.pers || null,
        planets,
        ships,
        res: { ...f.res },
        target: ai.target ?? null,
        launched: !!ai.launched,
        ...(ai.summary || {}),
      };
    });
}
