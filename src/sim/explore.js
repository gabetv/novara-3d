// NOVARA 3D — exploration (2026-12-02, player feedback: "on ne voit pas d'artefacts, les astéroïdes n'ont pas de
// collision"). Pure JS, never imports three.js.
// - Solid asteroids: big rocks in the belt (w.rocks) that ships bump off; the piloted ship takes damage on impact.
// - Relics (w.relics): caches, derelict ships and command beacons scattered between the orbits. The first ship that
//   comes close collects it: resources, a salvaged squadron or command energy. A new one appears every ~2 min.
import { MAP } from '../config.js';
import { SHIPS } from '../data.js';
import { rng } from '../core/util.js';
import { addStrings, t as tx } from '../core/i18n.js';
import { addEvent, notify } from './world.js';
import { spawnShip } from './units.js';

addStrings({
  fr: {
    'ex.cache': 'Cache de ressources récupérée : +{m} métal, +{c} cristal, +{d} deutérium',
    'ex.derelict': 'Épave réparée : {n} vaisseaux rejoignent votre flotte',
    'ex.beacon': 'Balise de commandement captée : +{e} énergie',
    'ex.enemy': '{f} a récupéré un artefact',
    'ex.name.cache': 'Cache', 'ex.name.derelict': 'Épave', 'ex.name.beacon': 'Balise',
  },
  en: {
    'ex.cache': 'Resource cache salvaged: +{m} metal, +{c} crystal, +{d} deuterium',
    'ex.derelict': 'Derelict repaired: {n} ships join your fleet',
    'ex.beacon': 'Command beacon picked up: +{e} energy',
    'ex.enemy': '{f} salvaged an artefact',
    'ex.name.cache': 'Cache', 'ex.name.derelict': 'Derelict', 'ex.name.beacon': 'Beacon',
  },
});

const ROCKS = 34;
const RELICS_START = 5, RELICS_MAX = 6, RELIC_EVERY = 130, PICK_R = 28;
const TYPES = ['cache', 'derelict', 'beacon'];

/** Belt radius: the widest gap between two orbits near MAP.beltRadius (the renderer reads w.beltRadius). */
function beltRadiusOf(w) {
  const radii = w.planets.map((q) => q.orbit.r).sort((a, b) => a - b);
  let beltR = MAP.beltRadius, best = -Infinity;
  for (let i = 0; i < radii.length - 1; i++) {
    const gap = radii[i + 1] - radii[i], mid = (radii[i] + radii[i + 1]) / 2;
    const score = gap - Math.abs(mid - MAP.beltRadius) * 0.25;
    if (gap >= 90 && score > best) { best = score; beltR = mid; }
  }
  return beltR;
}

function placeRelic(w, r) {
  // between the orbits, away from planets and from the sun, anywhere around the system
  for (let k = 0; k < 40; k++) {
    const a = r() * Math.PI * 2, rad = r.range(220, MAP.systemRadius ? MAP.systemRadius * 0.92 : 900);
    const pos = { x: Math.cos(a) * rad, y: r.range(-6, 6), z: Math.sin(a) * rad };
    let ok = true;
    for (const p of w.planets) if ((p.pos.x - pos.x) ** 2 + (p.pos.z - pos.z) ** 2 < (p.radius * 4 + 60) ** 2) { ok = false; break; }
    if (ok) return pos;
  }
  return null;
}

/** World creation: rocks and the first relics (own rng stream: other world randomness is unchanged). */
export function initExplore(w) {
  const r = rng(((w.seed >>> 0) ^ 0xbe5c0de) >>> 0);
  w._exR = r;
  w.beltRadius = beltRadiusOf(w);
  w.rocks = [];
  for (let i = 0; i < ROCKS; i++) {
    const a = (i / ROCKS) * Math.PI * 2 + r.range(-0.06, 0.06), rad = w.beltRadius + r.range(-18, 18);
    w.rocks.push({ x: Math.cos(a) * rad, y: r.range(-3, 3), z: Math.sin(a) * rad, r: r.range(4, 9), s: r() * 1000 });
  }
  w.relics = [];
  w._relicId = 1;
  w._relicT = RELIC_EVERY;
  for (let i = 0; i < RELICS_START; i++) addRelic(w, TYPES[i % TYPES.length]);
}

/** A relic at a given place (comets leave caches in their wake). */
export function addRelicAt(w, type, pos) {
  if (!w.relics) return;
  w.relics.push({ id: w._relicId++, type, pos: { x: pos.x, y: pos.y || 0, z: pos.z }, t0: w.t });
}

function addRelic(w, type) {
  const pos = placeRelic(w, w._exR);
  if (!pos) return;
  w.relics.push({ id: w._relicId++, type, pos, t0: w.t });
}

function collect(w, rel, s) {
  const f = w.factions[s.owner];
  if (!f) return;
  const k = 1 + Math.min(2, w.t / 480);                 // later relics are worth more
  let msg = null;
  if (rel.type === 'cache') {
    const m = Math.round(260 * k), c = Math.round(140 * k), d = Math.round(70 * k);
    f.res.metal += m; f.res.crystal += c; f.res.deut += d;
    msg = tx('ex.cache', { m, c, d });
  } else if (rel.type === 'derelict') {
    const ty = w.t < 300 ? 'fighter' : w.t < 660 ? 'interceptor' : 'cruiser';
    const n = ty === 'cruiser' ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const sh = spawnShip(w, ty, s.owner, { x: rel.pos.x + Math.cos(a) * 10, y: 0, z: rel.pos.z + Math.sin(a) * 10 });
      if (sh) { sh.hull = sh.hullMax * 0.7; }
    }
    msg = tx('ex.derelict', { n });
  } else {
    const e = 60;
    if (f.cmd) f.cmd.energy = Math.min(f.cmd.max || 100, (f.cmd.energy || 0) + e);
    msg = tx('ex.beacon', { e });
  }
  addEvent(w, { type: 'relic', relicType: rel.type, owner: s.owner, pos: { ...rel.pos }, id: rel.id });
  if (s.owner === 0) notify(w, msg, 'good', 0, 'relic');
  else if (w.factions[s.owner]) notify(w, tx('ex.enemy', { f: w.factions[s.owner].name }), 'info', 0, 'relic');
}

/** After units moved: bump ships off rocks, collect relics, spawn new ones. */
export function stepExplore(w, dt) {
  if (!w.rocks) return;
  const B = w.beltRadius || 0;
  for (const s of w.ships) {
    if (s.dead) continue;
    const d0 = Math.hypot(s.pos.x, s.pos.z);
    if (Math.abs(d0 - B) < 32) {
      const sr = (SHIPS[s.type] ? SHIPS[s.type].size : 2) * 0.9;
      for (const k of w.rocks) {
        // AI-flown ships live on the plane: 2D collision; the piloted ship flies in 3D
        const dx = s.pos.x - k.x, dy = s.piloted ? s.pos.y - k.y : 0, dz = s.pos.z - k.z;
        const min = k.r + sr, dd = dx * dx + dy * dy + dz * dz;
        if (dd >= min * min) continue;
        let d = Math.sqrt(dd), nx, ny, nz;
        if (d < 1e-3) { const kr = Math.hypot(k.x, k.z) || 1; nx = k.x / kr; ny = 0; nz = k.z / kr; d = 1e-3; }   // dead centre: push outward
        else { nx = dx / d; ny = dy / d; nz = dz / d; }
        s.pos.x = k.x + nx * min; s.pos.z = k.z + nz * min;
        if (s.piloted) s.pos.y = k.y + ny * min;
        const vn = s.vel.x * nx + (s.vel.y || 0) * ny + s.vel.z * nz;
        if (vn < 0) {
          s.vel.x -= 1.5 * vn * nx; s.vel.z -= 1.5 * vn * nz;
          if (s.piloted) {
            s.vel.y = (s.vel.y || 0) - 1.5 * vn * ny;
            const hit = Math.max(0, -vn - 12) * 4;
            if (hit > 0) s.hull = Math.max(1, s.hull - hit);
            addEvent(w, { type: 'rockHit', pos: { x: s.pos.x - nx * sr, y: s.pos.y - ny * sr, z: s.pos.z - nz * sr }, power: Math.min(1, -vn / 60), piloted: true });
          }
        }
      }
    }
  }
  // relics: the first ship within reach collects
  for (let i = w.relics.length - 1; i >= 0; i--) {
    const rel = w.relics[i];
    let taker = null;
    for (const s of w.ships) {
      if (s.dead || s.owner < 0) continue;
      if ((s.pos.x - rel.pos.x) ** 2 + (s.pos.z - rel.pos.z) ** 2 < PICK_R * PICK_R) { taker = s; if (s.owner === 0) break; }
    }
    if (taker) { collect(w, rel, taker); w.relics.splice(i, 1); }
  }
  w._relicT -= dt;
  if (w._relicT <= 0) {
    w._relicT = RELIC_EVERY;
    if (w.relics.length < RELICS_MAX) addRelic(w, TYPES[Math.floor(w._exR() * TYPES.length)]);
  }
}
