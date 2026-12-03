// NOVARA 3D — phase 3 (2026-12-02): actions on the ground. Pure JS, never imports three.js.
// Points of interest lie on planet surfaces (w.poi): ancient ruins, crashed wrecks, anomalies, survivors' pods.
// From the surface view the player launches an expedition on a site — possible on one of their worlds, or on any
// world where at least one of their ships is in orbit. A rover drives out (render/surface.js), and after a while the
// expedition reports back: resources, a salvaged ship, a scan of the system, command energy, a technology…
// and sometimes trouble (a fight in orbit, a lost rover). Each site can be explored once.
import { SHIPS } from '../data.js';
import { rng } from '../core/util.js';
import { addStrings, t as tx } from '../core/i18n.js';
import { addEvent, notify } from './world.js';
import { spawnShip, issueOrder } from './units.js';
import { grantFreeTech, techName } from './tech.js';
import { surfaceOf } from './surface.js';
import { revealAt } from './fog.js';

addStrings({
  fr: {
    'ex.k.ruins': 'Ruines anciennes', 'ex.k.wreck': 'Épave écrasée', 'ex.k.anomaly': 'Anomalie', 'ex.k.pod': 'Capsule de survie',
    'ex.k.ruins.d': 'Des structures très anciennes : savoir oublié, peut-être une technologie.',
    'ex.k.wreck.d': 'Un vaisseau abattu il y a longtemps : pièces et métal à récupérer.',
    'ex.k.anomaly.d': 'Une source d’énergie inconnue : données de navigation, énergie de commandement.',
    'ex.k.pod.d': 'Une balise de détresse : des survivants attendent quelqu’un.',
    'ex.go': 'Lancer l’expédition', 'ex.cost': 'Coût : {d} deutérium · {s}', 'ex.running': 'Expédition en cours : {p} %',
    'ex.done': 'Site déjà exploré', 'ex.need': 'Il faut un de vos vaisseaux en orbite de cette planète',
    'ex.res': 'Expédition sur {p} : {what}', 'ex.ambush': 'Expédition sur {p} : une embuscade en orbite !',
    'ex.lost': 'Expédition sur {p} : le rover est perdu', 'ex.r.res': '+{m} métal, +{c} cristal',
    'ex.r.ship': '{n} {s} remis en état rejoignent la flotte', 'ex.r.tech': '{t} passe au niveau {l}',
    'ex.r.scan': 'scan du système et +{e} énergie de commandement', 'ex.r.pod': 'des survivants rejoignent la colonie : +{m} métal, +{d} deutérium',
    'ex.sites': '{n} site(s) à explorer',
    'ev.obj.expedition': 'Menez {goal} expédition(s) au sol : touchez une planète, « Visiter la surface », puis un site',
  },
  en: {
    'ex.k.ruins': 'Ancient ruins', 'ex.k.wreck': 'Crashed wreck', 'ex.k.anomaly': 'Anomaly', 'ex.k.pod': 'Escape pod',
    'ex.k.ruins.d': 'Very old structures: forgotten knowledge, maybe a technology.',
    'ex.k.wreck.d': 'A ship shot down long ago: parts and metal to salvage.',
    'ex.k.anomaly.d': 'An unknown energy source: navigation data, command energy.',
    'ex.k.pod.d': 'A distress beacon: survivors are waiting for someone.',
    'ex.go': 'Launch the expedition', 'ex.cost': 'Cost: {d} deuterium · {s}', 'ex.running': 'Expedition under way: {p}%',
    'ex.done': 'Site already explored', 'ex.need': 'One of your ships must be in orbit of this planet',
    'ex.res': 'Expedition on {p}: {what}', 'ex.ambush': 'Expedition on {p}: an ambush in orbit!',
    'ex.lost': 'Expedition on {p}: the rover is lost', 'ex.r.res': '+{m} metal, +{c} crystal',
    'ex.r.ship': '{n} repaired {s} join the fleet', 'ex.r.tech': '{t} rises to level {l}',
    'ex.r.scan': 'system scan and +{e} command energy', 'ex.r.pod': 'survivors join the colony: +{m} metal, +{d} deuterium',
    'ex.sites': '{n} site(s) to explore',
    'ev.obj.expedition': 'Lead {goal} expedition(s) on the ground: tap a planet, “Visit the surface”, then a site',
  },
});

export const POI_KINDS = ['ruins', 'wreck', 'anomaly', 'pod'];
const TIME = { ruins: 35, wreck: 25, anomaly: 30, pod: 20 };
const COST = { ruins: 40, wreck: 20, anomaly: 30, pod: 10 };
export const poiName = (k) => tx(`ex.k.${k}`);
export const poiDesc = (k) => tx(`ex.k.${k}.d`);
export const expeditionTime = (k) => TIME[k] || 30;
export const expeditionCost = (k) => COST[k] || 20;

/** World creation: one or two sites on most worlds except the home worlds (own rng stream). */
export function initPoi(w) {
  const r = rng(((w.seed >>> 0) ^ 0x9015e) >>> 0);
  w.poi = [];
  w.expeditions = [];
  let id = 1;
  for (const p of w.planets) {
    if (p.home || r() < 0.25) continue;
    const n = r() < 0.35 ? 2 : 1;
    const S = surfaceOf(w, p);
    for (let k = 0; k < n; k++) {
      const free = S.tiles.filter((t) => (t.kind === 'land' || t.kind === 'rock' || t.kind === 'crystal') && !w.poi.some((q) => q.pid === p.id && q.tile === t.i) && t.i !== 0);
      if (!free.length) break;
      const t = free[Math.floor(r() * free.length)];
      w.poi.push({ id: id++, pid: p.id, tile: t.i, kind: POI_KINDS[Math.floor(r() * POI_KINDS.length)], state: 'open' });
    }
  }
}

export const poiOn = (w, pid) => (w.poi || []).filter((q) => q.pid === pid);
export const poiAt = (w, pid, tile) => (w.poi || []).find((q) => q.pid === pid && q.tile === tile) || null;

/** a ship of the player in orbit of p (or p is the player's) */
export function canReach(w, p) {
  if (p.owner === 0) return true;
  const R2 = (p.radius * 3.2 + 30) ** 2;
  return w.ships.some((s) => !s.dead && s.owner === 0 && (s.pos.x - p.pos.x) ** 2 + (s.pos.z - p.pos.z) ** 2 < R2);
}

/** Why the player cannot explore this site now (null = go). */
export function expeditionCheck(w, q) {
  if (!q || q.state !== 'open') return tx('ex.done');
  const p = w.planets[q.pid];
  if (!canReach(w, p)) return tx('ex.need');
  if (w.factions[0].res.deut < expeditionCost(q.kind)) return tx('col.err.res');
  return null;
}

export function launchExpedition(w, poiId) {
  const q = (w.poi || []).find((x) => x.id === poiId);
  const why = expeditionCheck(w, q);
  if (why) return { ok: false, error: why };
  w.factions[0].res.deut -= expeditionCost(q.kind);
  q.state = 'running';
  const total = expeditionTime(q.kind);
  w.expeditions.push({ poiId: q.id, t: total, total, seed: (w.seed ^ (q.id * 7919) ^ Math.floor(w.t * 10)) >>> 0 });
  addEvent(w, { type: 'expedition', phase: 'start', poiId: q.id, planetId: q.pid, owner: 0 });
  return { ok: true, error: null };
}

function resolve(w, ex) {
  const q = w.poi.find((x) => x.id === ex.poiId);
  if (!q) return;
  const p = w.planets[q.pid], f = w.factions[0], r = rng(ex.seed);
  const k = 1 + Math.min(1.5, w.t / 600);
  q.state = 'done';
  const roll = r();
  let ok = true, msg = '';
  if (roll < 0.12) {
    ok = false;
    msg = tx('ex.lost', { p: p.name });
  } else if (roll < 0.24 && p.owner !== 0) {
    // trouble: raiders drop on the ships in orbit (the reward is still there)
    const foe = w.factions.filter((x) => x.alive && !x.player && !(x.ai && x.ai.pact))[0];   // audit: never an ally
    if (foe) {
      const ids = [];
      for (let i = 0; i < 3 + Math.floor(w.t / 300); i++) {
        const a = r() * Math.PI * 2;
        const s = spawnShip(w, w.t > 420 ? 'interceptor' : 'fighter', foe.id, { x: p.pos.x + Math.cos(a) * 140, y: 0, z: p.pos.z + Math.sin(a) * 140 });
        s.noAI = true; ids.push(s.id);
      }
      issueOrder(w, ids, { type: 'attackPlanet', planetId: p.id });
      notify(w, tx('ex.ambush', { p: p.name }), 'bad', 0, 'expedition');
    }
  }
  if (ok) {
    if (q.kind === 'ruins') {
      if (r() < 0.45) { const id = grantFreeTech(w, 0); msg = id ? tx('ex.r.tech', { t: techName(id), l: f.tech[id] }) : ''; }
      if (!msg) { const m = Math.round(150 * k), c = Math.round(260 * k); f.res.metal += m; f.res.crystal += c; msg = tx('ex.r.res', { m, c }); }
    } else if (q.kind === 'wreck') {
      if (r() < 0.55) {
        const ty = w.t < 360 ? 'interceptor' : w.t < 720 ? 'cruiser' : 'destroyer', n = ty === 'destroyer' ? 1 : 2;
        for (let i = 0; i < n; i++) spawnShip(w, ty, 0, { x: p.pos.x + p.radius * 2.4 + i * 8, y: 0, z: p.pos.z });
        msg = tx('ex.r.ship', { n, s: SHIPS[ty].name });
      } else { const m = Math.round(420 * k), c = Math.round(90 * k); f.res.metal += m; f.res.crystal += c; msg = tx('ex.r.res', { m, c }); }
    } else if (q.kind === 'anomaly') {
      const e = 45;
      if (f.cmd) f.cmd.energy = Math.min(f.cmd.max || 100, f.cmd.energy + e);
      revealAt(w, p.pos.x, p.pos.z, 520);
      msg = tx('ex.r.scan', { e });
    } else {
      const m = Math.round(220 * k), d = Math.round(80 * k);
      f.res.metal += m; f.res.deut += d;
      msg = tx('ex.r.pod', { m, d });
    }
    notify(w, tx('ex.res', { p: p.name, what: msg }), 'good', 0, 'expedition');
  }
  addEvent(w, { type: 'expedition', phase: 'end', poiId: q.id, planetId: q.pid, owner: 0, ok, kind: q.kind, pos: { ...p.pos } });
}

export function stepExpeditions(w, dt) {
  if (!w.expeditions || !w.expeditions.length) return;
  for (let i = w.expeditions.length - 1; i >= 0; i--) {
    const ex = w.expeditions[i];
    ex.t -= dt;
    if (ex.t <= 0) { w.expeditions.splice(i, 1); resolve(w, ex); }
  }
}

/** progress 0..1 of the expedition on a site, or null */
export function expeditionProgress(w, poiId) {
  const ex = (w.expeditions || []).find((e) => e.poiId === poiId);
  return ex ? 1 - ex.t / ex.total : null;
}
