// NOVARA 3D — fog of war and exploration (2026-12-02, player: "réduire la taille de la carte en début de partie").
// Pure JS, never imports three.js. The game starts in a small known pocket around Novara Prime; the rest of the system
// is uncharted. The player's planets and ships light up the space around them; what they see is charted forever and
// every world found there is discovered (its trait revealed, sim/traits.js). The camera may only roam the charted zone,
// so the map grows as you explore. The AI empires are not limited by the fog (they know their own region).
// Grid: N×N cells over [-EXT, EXT]² on the orbital plane. exp = ever charted, vis = seen right now.
import { FEATURES } from '../config.js';
import { SHIPS } from '../data.js';
import { addStrings, t as tx } from '../core/i18n.js';
import { addEvent, notify } from './world.js';
import { TRAITS, traitName, traitDesc } from './traits.js';
import { spawnShip } from './units.js';
import { grantFreeTech, techName } from './tech.js';

addStrings({
  fr: {
    'fog.found': 'Planète découverte : {p}',
    'fog.foundTrait': 'Planète découverte : {p} — {tr} ({d})',
    'fog.contact': 'Premier contact : {f} ({p})',
    'fog.unknown': 'Signal inconnu',
  },
  en: {
    'fog.found': 'Planet discovered: {p}',
    'fog.foundTrait': 'Planet discovered: {p} — {tr} ({d})',
    'fog.contact': 'First contact: {f} ({p})',
    'fog.unknown': 'Unknown signal',
  },
});

export const FOG_N = 128, FOG_EXT = 1900;   // campaign: the Outer Reach (r 1350-1750) is inside the grid; cell size unchanged (~30)
const CELL = (2 * FOG_EXT) / FOG_N;
const TICK = 0.2;
export const VISION = { home: 380, planet: 270, ship: 165, fast: 215 };
const START_POCKET = 400;    // charted around Novara Prime at the start

export const fogOn = (w) => !!(w && w.fog && FEATURES.fogOfWar !== false);

function idx(x, z) {
  const i = Math.floor((x + FOG_EXT) / CELL), j = Math.floor((z + FOG_EXT) / CELL);
  if (i < 0 || j < 0 || i >= FOG_N || j >= FOG_N) return -1;
  return j * FOG_N + i;
}

/** true when the point is charted (seen at least once) */
export function chartedAt(w, x, z) {
  if (!fogOn(w)) return true;
  const k = idx(x, z);
  return k < 0 ? false : w.fog.exp[k] > 0;
}
/** true when the player sees the point right now */
export function visibleAt(w, x, z) {
  if (!fogOn(w)) return true;
  const k = idx(x, z);
  return k < 0 ? false : w.fog.vis[k] > 0;
}
/** fx/audio: true when an event happens out of the player's sight (its effects are not shown) */
export function eventHidden(w, e) {
  if (!fogOn(w) || !e) return false;
  if (e.type === 'happening' || e.type === 'notify' || e.type === 'narrator') return false;
  if (e.owner === 0 || e.piloted) return false;
  const q = e.pos || e.from;
  if (!q) return false;
  const k = idx(q.x, q.z);
  if (k >= 0 && w.fog.vis[k]) return false;
  const q2 = e.to;   // a shot fired from the dark into sight stays visible
  if (q2) { const k2 = idx(q2.x, q2.z); if (k2 >= 0 && w.fog.vis[k2]) return false; }
  return true;
}

function mark(F, x, z, r) {
  const i0 = Math.max(0, Math.floor((x - r + FOG_EXT) / CELL)), i1 = Math.min(FOG_N - 1, Math.floor((x + r + FOG_EXT) / CELL));
  const j0 = Math.max(0, Math.floor((z - r + FOG_EXT) / CELL)), j1 = Math.min(FOG_N - 1, Math.floor((z + r + FOG_EXT) / CELL));
  const r2 = r * r;
  for (let j = j0; j <= j1; j++) {
    const cz = -FOG_EXT + (j + 0.5) * CELL - z;
    for (let i = i0; i <= i1; i++) {
      const cx = -FOG_EXT + (i + 0.5) * CELL - x;
      if (cx * cx + cz * cz > r2) continue;
      const k = j * FOG_N + i;
      F.vis[k] = 1;
      if (!F.exp[k]) { F.exp[k] = 1; F.ver++; }
    }
  }
}

function discover(w, p, quiet) {
  if (p.known) return;
  p.known = true;
  w.fog.found++;
  if (quiet) return;
  addEvent(w, { type: 'discover', planetId: p.id, trait: p.trait || null, owner: p.owner, pos: { ...p.pos } });
  if (p.owner > 0 && w.factions[p.owner] && !w.fog.met[p.owner]) {
    w.fog.met[p.owner] = true;
    addEvent(w, { type: 'contact', fid: p.owner, planetId: p.id });   // phase 5: first-contact hologram
    notify(w, tx('fog.contact', { f: w.factions[p.owner].name, p: p.name }), 'warn', 0, 'discover');
  } else if (p.trait) notify(w, tx('fog.foundTrait', { p: p.name, tr: traitName(p.trait), d: traitDesc(p.trait) }), 'good', 0, 'discover');
  else notify(w, tx('fog.found', { p: p.name }), 'info', 0, 'discover');
}

/** Chart a disc (the Swarm nest is revealed when it wakes up). */
export function revealAt(w, x, z, r) {
  if (!fogOn(w)) return;
  mark(w.fog, x, z, r);
}

/** World creation: the starting pocket (home, its neighbourhood and the beginner's first target). */
export function initFog(w) {
  const F = w.fog = { exp: new Uint8Array(FOG_N * FOG_N), vis: new Uint8Array(FOG_N * FOG_N), t: 0, ver: 1, found: 0, met: {}, view: { x: 0, z: 0, r: 600 } };
  for (const p of w.planets) p.known = false;
  const home = w.planets[w.factions[0].homeId];
  if (home) mark(F, home.pos.x, home.pos.z, START_POCKET);
  const ft = w.firstTargetId != null ? w.planets[w.firstTargetId] : null;
  if (ft) mark(F, ft.pos.x, ft.pos.z, 200);
  for (const p of w.planets) if (p.owner === 0 || p === ft || F.exp[idx(p.pos.x, p.pos.z)] ) discover(w, p, true);
  sense(w);
}

function sense(w) {
  const F = w.fog;
  F.vis.fill(0);
  for (const p of w.planets) if (p.owner === 0) mark(F, p.pos.x, p.pos.z, p.home ? VISION.home : VISION.planet);
  for (const s of w.ships) {
    if (s.dead || s.owner !== 0) continue;
    const d = SHIPS[s.type];
    mark(F, s.pos.x, s.pos.z, d && d.speed >= 36 ? VISION.fast : VISION.ship);
  }
  // discoveries: any world whose centre is in sight
  for (const p of w.planets) if (!p.known && F.vis[idx(p.pos.x, p.pos.z)]) discover(w, p, false);
  // enemy ships out of sight are hidden from the player (renderers and HUD read s.hid)
  for (const s of w.ships) {
    if (s.dead) continue;
    if (s.owner === 0) { s.hid = false; continue; }
    const k = idx(s.pos.x, s.pos.z);
    s.hid = k < 0 || !(F.vis[k] || (s.type === 'nest' && F.exp[k]));   // a charted Swarm nest stays in view
  }
  // the zone the camera may roam: charted cells, known worlds, own ships (bounding box, then a circle)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const add = (x, z) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; };
  if (F.boxVer !== F.ver) {
    F.boxVer = F.ver;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let j = 0; j < FOG_N; j++) for (let i = 0; i < FOG_N; i++) {
      if (!F.exp[j * FOG_N + i]) continue;
      const x = -FOG_EXT + (i + 0.5) * CELL, z = -FOG_EXT + (j + 0.5) * CELL;
      if (x < a0) a0 = x; if (x > a1) a1 = x; if (z < b0) b0 = z; if (z > b1) b1 = z;
    }
    F.box = [a0, a1, b0, b1];
  }
  if (F.box && F.box[0] <= F.box[1]) { add(F.box[0], F.box[2]); add(F.box[1], F.box[3]); }
  for (const p of w.planets) if (p.known) add(p.pos.x, p.pos.z);
  for (const s of w.ships) if (!s.dead && s.owner === 0) add(s.pos.x, s.pos.z);
  if (x0 <= x1) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    F.view.x = cx; F.view.z = cz;
    F.view.r = Math.max(360, Math.max(x1 - x0, z1 - z0) / 2);
  }
}

export function stepFog(w, dt) {
  if (!fogOn(w)) return;
  const F = w.fog;
  F.t -= dt;
  if (F.t > 0) return;
  F.t = TICK;
  sense(w);
}

/** share of the system charted (0..1), for the HUD */
export function chartedShare(w) {
  if (!fogOn(w)) return 1;
  const F = w.fog;
  let n = 0, tot = 0;
  const R2 = (FOG_EXT - 300) ** 2;
  for (let j = 0; j < FOG_N; j++) for (let i = 0; i < FOG_N; i++) {
    const x = -FOG_EXT + (i + 0.5) * CELL, z = -FOG_EXT + (j + 0.5) * CELL;
    if (x * x + z * z > R2) continue;
    tot++; if (F.exp[j * FOG_N + i]) n++;
  }
  return tot ? n / tot : 1;
}

/* ---------- trait rewards on capture (ruins, abandoned shipyard): once per world, whoever takes it ---------- */
addStrings({
  fr: { 'tr.got.tech': 'Ruines anciennes de {p} : {name} passe au niveau {lvl} !', 'tr.got.ships': 'Chantier abandonné de {p} : {n} vaisseaux réparés rejoignent la flotte' },
  en: { 'tr.got.tech': 'Ancient ruins of {p}: {name} rises to level {lvl}!', 'tr.got.ships': 'Abandoned shipyard of {p}: {n} repaired ships join the fleet' },
});

export function stepTraitRewards(w) {
  for (const p of w.planets) {
    if (p._own === undefined) { p._own = p.owner; continue; }
    if (p._own === p.owner) continue;
    p._own = p.owner;
    const T = p.trait && TRAITS[p.trait];
    if (!T || !T.onCapture || p.traitUsed || p.owner < 0) continue;
    p.traitUsed = true;
    if (T.onCapture === 'tech') {
      const id = grantFreeTech(w, p.owner);
      if (id && p.owner === 0) notify(w, tx('tr.got.tech', { p: p.name, name: techName(id), lvl: w.factions[0].tech[id] }), 'good', 0, 'trait');
    } else if (T.onCapture === 'ships') {
      const ty = w.t < 420 ? 'interceptor' : 'cruiser', n = 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, d = p.radius * 2 + 12;
        spawnShip(w, ty, p.owner, { x: p.pos.x + Math.cos(a) * d, y: 0, z: p.pos.z + Math.sin(a) * d });
      }
      if (p.owner === 0) notify(w, tx('tr.got.ships', { p: p.name, n }), 'good', 0, 'trait');
    }
    addEvent(w, { type: 'traitReward', planetId: p.id, owner: p.owner, trait: p.trait, pos: { ...p.pos } });
  }
}
