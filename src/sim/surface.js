// NOVARA 3D — planet surfaces and the colony phase (2026-12-02, player: "la guerre spatiale devient une partie du jeu,
// pas tout le jeu ; mettre en avant des planètes zoomées en 3D avec la construction avant d'arriver dans l'espace").
// Pure JS, never imports three.js.
//
// Every planet has a surface: a hexagonal island of 37 tiles (axial radius 3) whose terrain follows the planet type
// (ore veins, crystal fields, seas, mountains). Two uses:
// 1. COLONY PHASE (w.phase === 'colony'): a new game starts on the ground of Novara Prime. The space war is frozen
//    (no time, no AI). The player builds a colony tile by tile — habitats, drills, crystal extractors, solar plants,
//    deuterium pumps, a laboratory — and finally an astroport. Launching the rocket ends the phase: the colony becomes
//    the home world's starting economy (mines, shipyard, a free technology) and the space war begins.
// 2. SPACE PHASE: any owned planet can be visited on the ground. Its economic slots sit on tiles (tile.slot = i) and
//    are built with the normal economy (orderBuild); colony buildings stay as the living town around them.
import { ECON } from '../config.js';
import { rng } from '../core/util.js';
import { addStrings, t as tx } from '../core/i18n.js';
import { addEvent, notify } from './world.js';
import { grantFreeTech } from './tech.js';
import { refreshDefense } from './economy.js';

addStrings({
  fr: {
    'col.hq': 'Module d’atterrissage', 'col.hq.d': 'Le cœur de la colonie : loge 6 colons et produit un peu de tout.',
    'col.hab': 'Habitat', 'col.hab.d': 'Dômes d’habitation : +6 colons.',
    'col.drill': 'Foreuse', 'col.drill.d': 'Extrait le métal : +2,4/s sur un filon, +0,9/s ailleurs.',
    'col.crystal': 'Extracteur de cristal', 'col.crystal.d': 'Fait pousser les cristaux : +1,5/s sur un champ de cristal, +0,5/s ailleurs.',
    'col.solar': 'Centrale solaire', 'col.solar.d': 'Produit l’énergie de 4 bâtiments.',
    'col.pump': 'Pompe à deutérium', 'col.pump.d': 'Pompe le deutérium d’une mer voisine : +0,8/s.',
    'col.lab': 'Laboratoire', 'col.lab.d': 'Prépare le voyage spatial. Au décollage : une technologie gratuite.',
    'col.port': 'Astroport', 'col.port.d': 'Rampe de lancement et fusée. Terminez-le pour partir dans l’espace.',
    'col.err.tile': 'Impossible de construire ici',
    'col.err.res': 'Ressources insuffisantes',
    'col.err.pop': 'Pas assez de colons : construisez un habitat',
    'col.err.power': 'Pas assez d’énergie : construisez une centrale solaire',
    'col.err.need': 'Il faut d’abord : {what}',
    'col.err.one': 'Un seul par colonie',
    'col.err.water': 'Doit toucher une mer',
    'col.done': '{b} terminé',
    'col.obj.0': 'Construisez une foreuse sur un filon de métal (orange)',
    'col.obj.1': 'Construisez une centrale solaire pour alimenter la colonie',
    'col.obj.2': 'Construisez un habitat pour accueillir des colons',
    'col.obj.3': 'Construisez un extracteur sur un champ de cristal (violet)',
    'col.obj.4': 'Construisez une pompe à deutérium au bord de la mer',
    'col.obj.5': 'Construisez le laboratoire',
    'col.obj.6': 'Construisez l’astroport',
    'col.obj.7': 'L’astroport est prêt : DÉCOLLAGE !',
    'col.reward': 'Objectif atteint : +{m} métal, +{c} cristal',
  },
  en: {
    'col.hq': 'Landing module', 'col.hq.d': 'The heart of the colony: houses 6 colonists and makes a little of everything.',
    'col.hab': 'Habitat', 'col.hab.d': 'Living domes: +6 colonists.',
    'col.drill': 'Drill', 'col.drill.d': 'Mines metal: +2.4/s on an ore vein, +0.9/s elsewhere.',
    'col.crystal': 'Crystal extractor', 'col.crystal.d': 'Grows crystals: +1.5/s on a crystal field, +0.5/s elsewhere.',
    'col.solar': 'Solar plant', 'col.solar.d': 'Powers 4 buildings.',
    'col.pump': 'Deuterium pump', 'col.pump.d': 'Pumps deuterium from a nearby sea: +0.8/s.',
    'col.lab': 'Laboratory', 'col.lab.d': 'Prepares space travel. At lift-off: a free technology.',
    'col.port': 'Astroport', 'col.port.d': 'Launch pad and rocket. Finish it to leave for space.',
    'col.err.tile': 'You cannot build here',
    'col.err.res': 'Not enough resources',
    'col.err.pop': 'Not enough colonists: build a habitat',
    'col.err.power': 'Not enough power: build a solar plant',
    'col.err.need': 'First you need: {what}',
    'col.err.one': 'Only one per colony',
    'col.err.water': 'Must touch a sea',
    'col.done': '{b} finished',
    'col.obj.0': 'Build a drill on a metal vein (orange)',
    'col.obj.1': 'Build a solar plant to power the colony',
    'col.obj.2': 'Build a habitat for new colonists',
    'col.obj.3': 'Build an extractor on a crystal field (violet)',
    'col.obj.4': 'Build a deuterium pump by the sea',
    'col.obj.5': 'Build the laboratory',
    'col.obj.6': 'Build the astroport',
    'col.obj.7': 'The astroport is ready: LIFT-OFF!',
    'col.reward': 'Goal reached: +{m} metal, +{c} crystal',
  },
});

/* ---------- colony buildings ---------- */
// workers: colonists needed; power: energy used (solar gives +3 slots of power); on: allowed terrain
export const COLONY = {
  hq: { cost: null, time: 0, workers: 0, power: 0, on: [], max: 1 },
  hab: { cost: { metal: 80, crystal: 20, deut: 0 }, time: 6, workers: 0, power: 1, on: ['land', 'ore', 'crystal'], pop: 6 },
  drill: { cost: { metal: 60, crystal: 10, deut: 0 }, time: 5, workers: 2, power: 1, on: ['ore', 'land'], income: { metal: [2.4, 0.9] } },
  crystal: { cost: { metal: 90, crystal: 15, deut: 0 }, time: 7, workers: 2, power: 1, on: ['crystal', 'land'], income: { crystal: [1.5, 0.5] } },
  solar: { cost: { metal: 70, crystal: 25, deut: 0 }, time: 5, workers: 1, power: -4, on: ['land', 'ore', 'crystal'] },
  pump: { cost: { metal: 110, crystal: 40, deut: 0 }, time: 9, workers: 2, power: 1, on: ['land', 'ore', 'crystal'], coast: true, income: { deut: [0.8, 0.8] } },
  lab: { cost: { metal: 200, crystal: 120, deut: 0 }, time: 12, workers: 3, power: 1, on: ['land', 'ore', 'crystal'], max: 1, need: ['hab'] },
  port: { cost: { metal: 380, crystal: 220, deut: 30 }, time: 20, workers: 4, power: 2, on: ['land', 'ore', 'crystal'], max: 1, need: ['lab', 'solar'] },
};
export const COLONY_IDS = ['hab', 'drill', 'crystal', 'solar', 'pump', 'lab', 'port'];
export const colName = (b) => tx(`col.${b}`);
export const colDesc = (b) => tx(`col.${b}.d`);

/* ---------- the hex island ---------- */
export const HEX_R = 3;
export const HEX = (() => {
  const out = [];
  for (let q = -HEX_R; q <= HEX_R; q++) for (let r = Math.max(-HEX_R, -q - HEX_R); r <= Math.min(HEX_R, -q + HEX_R); r++) out.push([q, r]);
  return out;
})();
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

/** terrain shares per planet type: [ore, crystal, water, rock] */
const MIX = {
  terran: [4, 3, 6, 4], desert: [5, 5, 1, 6], ocean: [3, 3, 11, 2], ice: [4, 4, 5, 5], volcanic: [7, 3, 2, 7], gas: [2, 4, 3, 3],
};

/** Lazily built surface of a planet (deterministic from the world seed and the planet id). */
export function surfaceOf(w, p) {
  if (p.surf) return p.surf;
  const r = rng(((w.seed >>> 0) ^ Math.imul(p.id + 3, 0x9e3779b1)) >>> 0);
  const tiles = HEX.map(([q, rr], i) => ({ i, q, r: rr, kind: 'land', h: 0, b: null, lvl: 0, t: 0, total: 0, slot: null, deco: r() }));
  const at = new Map(tiles.map((t) => [`${t.q},${t.r}`, t]));
  const ring = (t) => Math.max(Math.abs(t.q), Math.abs(t.r), Math.abs(-t.q - t.r));
  const [nOre, nCry, nWat, nRock] = MIX[p.type] || MIX.terran;
  // seas on the rim, rocks on the rim or the second ring, veins and crystal fields anywhere but the centre
  const pick = (pool, n, kind) => {
    for (let k = 0; k < n && pool.length; k++) {
      const j = Math.floor(r() * pool.length);
      const t = pool.splice(j, 1)[0];
      if (t.kind === 'land') t.kind = kind;
    }
  };
  pick(tiles.filter((t) => ring(t) === 3), nWat, 'water');
  pick(tiles.filter((t) => ring(t) >= 2 && t.kind === 'land'), nRock, 'rock');
  pick(tiles.filter((t) => ring(t) >= 1 && t.kind === 'land'), nOre, 'ore');
  pick(tiles.filter((t) => ring(t) >= 1 && t.kind === 'land'), nCry, 'crystal');
  for (const t of tiles) t.h = t.kind === 'water' ? -0.35 : t.kind === 'rock' ? 1.2 + r() * 0.9 : 0.4 * (r() - 0.35) + 0.14 * (3 - ring(t)) + (t.kind === 'ore' ? 0.15 : 0);   // relief: a gentle hill in the middle
  // the centre is the landing site
  const c = at.get('0,0');
  c.kind = 'land'; c.h = 0;
  p.surf = { tiles, at, planetId: p.id };
  return p.surf;
}
export const neighbours = (S, t) => DIRS.map(([dq, dr]) => S.at.get(`${t.q + dq},${t.r + dr}`)).filter(Boolean);
export const coastal = (S, t) => neighbours(S, t).some((n) => n.kind === 'water') || Math.max(Math.abs(t.q), Math.abs(t.r), Math.abs(-t.q - t.r)) === HEX_R;

/* ---------- colony state ---------- */
export function initColony(w) {
  const home = w.planets[w.factions[0].homeId];
  const S = surfaceOf(w, home);
  const c = S.at.get('0,0');
  c.b = 'hq'; c.lvl = 1;
  w.phase = 'colony';
  w.colony = { pid: home.id, obj: 0, done: false, launched: false, t: 0 };
  const f = w.factions[0];
  w.colony.spaceRes = { ...f.res };                 // the space war starts from these (plus what the colony saved)
  f.res = { metal: 320, crystal: 120, deut: 10 };   // audit pass: a quicker, livelier start
}

export function colonyStats(w) {
  const S = surfaceOf(w, w.planets[w.colony.pid]);
  let pop = 0, workers = 0, power = 0, powerUse = 0;
  const inc = { metal: 0, crystal: 0, deut: 0 };
  const count = {};
  for (const t of S.tiles) {
    if (!t.b) continue;
    const B = COLONY[t.b];
    count[t.b] = (count[t.b] || 0) + (t.t > 0 ? 0 : 1);
    workers += B.workers;                         // reserved as soon as the job starts
    if (B.power < 0) { if (t.t <= 0) power += -B.power; } else powerUse += B.power;
    if (t.t > 0) continue;
    if (t.b === 'hq') { pop += 6; inc.metal += 1.2; inc.crystal += 0.5; inc.deut += 0.1; }
    if (B.pop) pop += B.pop;
    if (B.income) for (const k in B.income) { const [best, other] = B.income[k]; inc[k] += (t.b === 'drill' && t.kind === 'ore') || (t.b === 'crystal' && t.kind === 'crystal') || t.b === 'pump' ? best : other; }
  }
  const powered = powerUse <= power + 3;          // the landing module powers 3 buildings
  return { pop, workers, power: power + 3, powerUse, inc, count, powered };
}

/** Why a colony building cannot go on that tile (null when it can). */
export function colonyCheck(w, tileIdx, b) {
  const S = surfaceOf(w, w.planets[w.colony.pid]);
  const t = S.tiles[tileIdx], B = COLONY[b];
  if (!t || !B || t.b) return tx('col.err.tile');
  if (!B.on.includes(t.kind)) return tx('col.err.tile');
  if (B.coast && !coastal(S, t)) return tx('col.err.water');
  const st = colonyStats(w);
  if (B.max && S.tiles.some((x) => x.b === b)) return tx('col.err.one');
  if (B.need) { const miss = B.need.filter((n) => !st.count[n]); if (miss.length) return tx('col.err.need', { what: miss.map(colName).join(', ') }); }
  if (st.workers + B.workers > st.pop) return tx('col.err.pop');
  if (B.power > 0 && st.powerUse + B.power > st.power) return tx('col.err.power');
  const f = w.factions[0];
  if (f.res.metal < B.cost.metal || f.res.crystal < B.cost.crystal || f.res.deut < B.cost.deut) return tx('col.err.res');
  return null;
}

export function colonyBuild(w, tileIdx, b) {
  const why = colonyCheck(w, tileIdx, b);
  if (why) return { ok: false, error: why };
  const S = surfaceOf(w, w.planets[w.colony.pid]);
  const t = S.tiles[tileIdx], B = COLONY[b], f = w.factions[0];
  f.res.metal -= B.cost.metal; f.res.crystal -= B.cost.crystal; f.res.deut -= B.cost.deut;
  t.b = b; t.lvl = 1; t.t = B.time; t.total = B.time;
  addEvent(w, { type: 'surfBuild', planetId: S.planetId, tile: tileIdx, b, phase: 'start' });
  return { ok: true, error: null };
}

const OBJ = [
  (c) => c.drill, (c) => c.solar, (c) => c.hab, (c) => c.crystal, (c) => c.pump, (c) => c.lab, (c) => c.port,
];   // audit: the pump is a goal (no deuterium rig at lift-off without it)

/** Colony phase step (the space war is frozen meanwhile). */
export function stepColony(w, dt) {
  const C = w.colony;
  if (!C || C.launched) return;
  C.t += dt;
  const S = surfaceOf(w, w.planets[C.pid]);
  const st = colonyStats(w);
  const f = w.factions[0];
  const k = st.powered ? 1 : 0.5;                 // brown-out: everything at half speed
  f.res.metal += st.inc.metal * k * dt; f.res.crystal += st.inc.crystal * k * dt; f.res.deut += st.inc.deut * k * dt;
  f.income = { metal: st.inc.metal * k, crystal: st.inc.crystal * k, deut: st.inc.deut * k };
  for (const t of S.tiles) {
    if (t.t <= 0) continue;
    t.t -= dt * k;
    if (t.t <= 0) {
      t.t = 0;
      addEvent(w, { type: 'surfBuild', planetId: S.planetId, tile: t.i, b: t.b, phase: 'done' });
      notify(w, tx('col.done', { b: colName(t.b) }), 'good', 0, 'colony');
    }
  }
  const cnt = colonyStats(w).count;
  while (C.obj < OBJ.length && OBJ[C.obj](cnt)) {
    C.obj++;
    // each colony goal pays a little: momentum, and a reason to follow the guide
    f.res.metal += 60; f.res.crystal += 35; f.res.deut += 8;
    addEvent(w, { type: 'colonyGoal', n: C.obj });
    notify(w, tx('col.reward', { m: 60, c: 35 }), 'good', 0, 'colonyGoal');
  }
  C.done = !!cnt.port;
}

/** Lift-off: the colony becomes the home world's starting economy, then the space war begins. */
export function launchColony(w) {
  const C = w.colony;
  if (!C || C.launched) return false;
  const home = w.planets[C.pid], S = surfaceOf(w, home), f = w.factions[0];
  const st = colonyStats(w);
  const n = (b) => st.count[b] || 0;
  // starting slots: mines from the drills / extractors / pumps that were built (at least the old defaults)
  const lv = (k, min) => Math.max(min, Math.min(4, k));
  home.slots[0] = { b: 'metalMine', lvl: lv(1 + Math.floor(n('drill') / 2), 2) };
  home.slots[1] = { b: 'crystalMine', lvl: lv(Math.ceil(n('crystal') / 2), 1) };
  home.slots[2] = { b: 'shipyard', lvl: 1 };
  home.slots[3] = { b: 'turret', lvl: 2 };
  home.slots[4] = { b: 'shieldDome', lvl: 1 };
  if (home.slots.length > 5 && n('pump')) home.slots[5] = { b: 'deutRig', lvl: Math.min(3, n('pump')) };
  refreshDefense(w, home, true);
  // space resources: the old start plus a share of what the colony saved
  const sr = C.spaceRes || ECON.startRes;
  const keep = (v, cap) => Math.round(Math.min(cap, Math.max(0, v) * 0.5));
  f.res = C.skipped ? { ...sr } : { metal: sr.metal + keep(f.res.metal, 400), crystal: sr.crystal + keep(f.res.crystal, 200), deut: sr.deut + keep(f.res.deut, 60) };
  if (n('lab') && !C.skipped) grantFreeTech(w, 0);
  // the slots live on tiles from now on: the astroport tile hosts the shipyard, the first drill the metal mine…
  assignSlots(w, home);
  C.launched = true;
  w.phase = 'space';
  addEvent(w, { type: 'launch', planetId: home.id });
  return true;
}

/** Place a planet's economic slots on its tiles (where a matching colony building stands, else on free land). */
export function assignSlots(w, p) {
  const S = surfaceOf(w, p);
  for (const t of S.tiles) t.slot = null;
  const prefer = { metalMine: ['drill', 'ore'], crystalMine: ['crystal', 'crystal'], deutRig: ['pump', null], shipyard: ['port', null], turret: [null, null], shieldDome: [null, null] };
  const ring = (t) => Math.max(Math.abs(t.q), Math.abs(t.r), Math.abs(-t.q - t.r));
  const free = () => S.tiles.filter((t) => t.slot == null && !t.b && t.kind !== 'water' && t.kind !== 'rock').sort((a, b) => ring(a) - ring(b) || a.i - b.i);
  p.slots.forEach((sl, i) => {
    const pr = sl.b ? prefer[sl.b] : null;
    let tile = null;
    if (pr && pr[0]) tile = S.tiles.find((t) => t.slot == null && t.b === pr[0]);
    if (!tile && pr && pr[1]) tile = free().find((t) => t.kind === pr[1]);
    if (!tile) tile = free()[0];
    if (!tile) tile = S.tiles.find((t) => t.slot == null && t.kind !== 'water' && t.b !== 'hq');
    if (tile) tile.slot = i;
  });
}

/** Space phase: tile of a slot / slot of a tile. Planets captured later get their tiles on first visit. */
export function slotTile(w, p, slot) {
  const S = surfaceOf(w, p);
  if (!S.tiles.some((t) => t.slot != null)) assignSlots(w, p);
  return S.tiles.find((t) => t.slot === slot) || null;
}

/** "Skip the colony": a standard colony is built at once (no cost), ready for lift-off. */
export function autoColony(w) {
  const C = w.colony;
  if (!C || C.launched) return;
  const S = surfaceOf(w, w.planets[C.pid]);
  const plan = ['drill', 'drill', 'solar', 'hab', 'crystal', 'crystal', 'solar', 'hab', 'lab', 'pump', 'port'];
  const ring = (t) => Math.max(Math.abs(t.q), Math.abs(t.r), Math.abs(-t.q - t.r));
  for (const b of plan) {
    const B = COLONY[b];
    const free = S.tiles.filter((t) => !t.b && B.on.includes(t.kind) && (!B.coast || coastal(S, t)));
    if (!free.length) continue;
    free.sort((a, c) => {
      const pa = (b === 'drill' && a.kind === 'ore') || (b === 'crystal' && a.kind === 'crystal') ? -10 : 0;
      const pc = (b === 'drill' && c.kind === 'ore') || (b === 'crystal' && c.kind === 'crystal') ? -10 : 0;
      return pa + ring(a) - (pc + ring(c));
    });
    const t = free[0];
    t.b = b; t.lvl = 1; t.t = 0; t.total = B.time;
  }
  C.obj = 7; C.done = true; C.skipped = true;   // audit: skipping builds a standard colony but gives no savings and no free technology
}

/** Colony phase: take a building down (half the cost back) — the island is small, room may be needed for the astroport. */
export function colonyDemolish(w, tileIdx) {
  const S = surfaceOf(w, w.planets[w.colony.pid]);
  const t = S.tiles[tileIdx];
  if (!t || !t.b || t.b === 'hq') return { ok: false, error: tx('col.err.tile') };
  const B = COLONY[t.b], f = w.factions[0];
  if (B.cost) { f.res.metal += Math.round(B.cost.metal / 2); f.res.crystal += Math.round(B.cost.crystal / 2); f.res.deut += Math.round(B.cost.deut / 2); }
  addEvent(w, { type: 'surfBuild', planetId: S.planetId, tile: tileIdx, b: t.b, phase: 'demolish' });
  t.b = null; t.lvl = 0; t.t = 0; t.total = 0;
  return { ok: true, error: null };
}
