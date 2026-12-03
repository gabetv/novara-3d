// NOVARA 3D — planet views (agent 6, "wow" pass). Low-poly planets with coherent fractal terrain (continents,
// biome colours from height + latitude), a smooth glossy ocean sphere, emissive city lights on the night side of
// owned planets, a rotating cloud shell, animated gas-giant bands with lava-free swirl shader, glowing lava seas and
// cracks for volcanic worlds, fresnel atmospheres, owner / capture / selection rings, surface buildings, turrets that
// track enemies, hex shield domes and the asteroid belt. Read-only over sim state: never mutates the world.
import * as THREE from 'three';
import { FEATURES, MAP, SIM } from '../config.js';
import { FACTIONS, PLANET_TYPES } from '../data.js';
import { rng, clamp } from '../core/util.js';
import { buildStructure } from './shipModels.js';
import { groundMaterial, SHADOW_LAYER } from './ships.js';

/* building rework (lead, 2026-12-02): structures built with the ship kit (shipModels.buildStructure), drawn with the
 * ship hull material (steel, faction paint, baked AO, sun shadows, night side unlit). Shared per kind; never disposed
 * per rebuild. K = model units -> old unit-scale building size. */
const STRUCT_K = 0.16;
const _cd = new THREE.Vector3();
const STRUCT_GLOW = { metalMine: ['#ff9a3d', 2.4], crystalMine: ['#b07bff', 2.2], deutRig: ['#5ef2e8', 2.0] };
const STRUCT_CACHE = {};
function structureOf(kind) {
  if (!(kind in STRUCT_CACHE)) {
    const st = buildStructure(kind);
    if (st && kind === 'turretHead') { st.hull.rotateY(-Math.PI / 2); if (st.glow) st.glow.rotateY(-Math.PI / 2); }  // barrels to +Z
    if (st && st.glow) {
      const [hex, k] = STRUCT_GLOW[kind] || ['#ffffff', 1];
      st.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(hex).multiplyScalar(k) });
    }
    STRUCT_CACHE[kind] = st;
  }
  return STRUCT_CACHE[kind];
}

const UP = new THREE.Vector3(0, 1, 0);
const CYAN = '#5ef2e8';
const NEUTRAL_HEX = '#8a94a8';
const ATMO = { terran: '#5ab8ff', ocean: '#49d6ff', desert: '#ffb070', volcanic: '#ff6a2a', ice: '#cfeaff', gas: '#b084ff' };
const SEA = { terran: 0.47, ocean: 0.56, volcanic: 0.36 };   // sea / lava level in normalised height (0..1)
const AMP = { terran: 0.075, ocean: 0.05, desert: 0.09, volcanic: 0.11, ice: 0.06, gas: 0.0 };
const LAND_LO = { terran: 0.5, ocean: 0.5, desert: 0.3, volcanic: 0, ice: 0.4, gas: 0 };
const BKEYS = ['metalMine', 'crystalMine', 'deutRig', 'shipyard', 'turret', 'shieldDome'];
const CAP_SEG = 64;
const ORB_SEG = 160;
const CITY_PLAYER = '#7ff6ff';
const CITY_AI = '#ffc46b';
const OWNER_PARTS = Array.from({ length: 12 }, (_, i) => {
  const a0 = (i * Math.PI * 2) / 12 + 0.04;
  return { r0: 0.988, r1: 1, a0, a1: a0 + ((Math.PI * 2) / 12) * 0.74, n: 6 };   // graphics pass: thinner
});
const WATER_DEEP = new THREE.Color('#15408f');
const WATER_SHALLOW = new THREE.Color('#4fdcff');
const OCEAN_HEX = '#1f5fd6';
const ROCK = new THREE.Color('#9c8f7c');
const ROCK_HI = new THREE.Color('#bdb5a8');
const SNOW = new THREE.Color('#f4f8ff');
const SAND = new THREE.Color('#e9d9a6');

// scratch objects (no per-frame allocations in update)
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _n3 = new THREE.Matrix3();
const _c = new THREE.Color(), _tmpC = new THREE.Color();
const _o = new THREE.Vector3(), _tp = new THREE.Vector3(), _sun = new THREE.Vector3(), _camDir = new THREE.Vector3();
const BELT_NEAR = { value: 60 };   // asteroid fade distance, follows the camera zoom (update)

/* ---------- palettes ---------- */
const PAL = {};
for (const k of Object.keys(PLANET_TYPES)) {
  const [l, m, d] = PLANET_TYPES[k].palette;
  PAL[k] = { L: new THREE.Color(l), M: new THREE.Color(m), D: new THREE.Color(d) };
}
const seaLevel = (type) => SEA[type] || 0;
const factionHex = (w, id) => {
  const f = w && w.factions ? w.factions[id] : null;
  return (f && f.color) || (FACTIONS[id] && FACTIONS[id].color) || NEUTRAL_HEX;
};
const tint = (w, id, k) => _tmpC.set(factionHex(w, id)).multiplyScalar(k);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* biome ramps per planet type, built once: low / mid / high land colours, beach, snow line */
const RAMP = {};
function rampFor(type) {
  if (RAMP[type]) return RAMP[type];
  const { L, M, D } = PAL[type] || PAL.terran;
  let R;
  switch (type) {
    case 'terran':
      R = { low: M.clone().lerp(L, 0.45), mid: M.clone().lerp(ROCK, 0.45), high: ROCK_HI.clone(), beach: SAND, snow: SNOW, snowLat: 0.8 };
      break;
    case 'ocean':
      R = { low: M.clone().lerp(L, 0.3), mid: M.clone().lerp(ROCK, 0.5), high: ROCK_HI.clone(), beach: SAND, snow: SNOW, snowLat: 0.85 };
      break;
    case 'desert':
      R = { low: L.clone(), mid: M.clone(), high: D.clone().lerp(ROCK, 0.35), beach: null, snow: SNOW, snowLat: 9 };
      break;
    case 'volcanic':
      R = { low: D.clone(), mid: D.clone().lerp(M, 0.5), high: new THREE.Color('#3a2622'), beach: null, snow: SNOW, snowLat: 9 };
      break;
    case 'ice':
      R = { low: M.clone().lerp(L, 0.5), mid: M.clone(), high: D.clone(), beach: null, snow: SNOW, snowLat: 0.35 };
      break;
    default:
      R = { low: M.clone(), mid: M.clone(), high: D.clone(), beach: null, snow: SNOW, snowLat: 9 };
  }
  RAMP[type] = R;
  return R;
}

/* ---------- seeded value noise ---------- */
function hash(ix, iy, iz, s) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 2147483647) ^ Math.imul(s, 1103515245);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x, y, z, s) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iy, iz, s), b = hash(ix + 1, iy, iz, s), c = hash(ix, iy + 1, iz, s), d = hash(ix + 1, iy + 1, iz, s);
  const e = hash(ix, iy, iz + 1, s), f = hash(ix + 1, iy, iz + 1, s), g = hash(ix, iy + 1, iz + 1, s), k = hash(ix + 1, iy + 1, iz + 1, s);
  const x1 = a + (b - a) * fx, x2 = c + (d - c) * fx, x3 = e + (f - e) * fx, x4 = g + (k - g) * fx;
  const y1 = x1 + (x2 - x1) * fy, y2 = x3 + (x4 - x3) * fy;
  return y1 + (y2 - y1) * fz;
}
function fbm(x, y, z, s, oct) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let o = 0; o < oct; o++) {
    sum += amp * vnoise(x * f, y * f, z * f, s + o * 17);
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return sum / norm;
}

/* planet terrain params: all noise is seeded per planet */
function planetParams(p, seed) {
  const r = rng(((seed >>> 0) ^ Math.imul(p.id + 1, 2654435761)) >>> 0);
  return {
    s: Math.floor(r() * 100000),
    ox: r.range(0, 40), oy: r.range(0, 40), oz: r.range(0, 40),
    ox2: r.range(0, 40), oy2: r.range(0, 40), oz2: r.range(0, 40),
    sea: seaLevel(p.type), amp: AMP[p.type] || 0.08, gas: p.type === 'gas',
  };
}
/* normalised height in 0..1 for a unit direction: large continent mask + 5-octave relief (low-frequency enough for clean coasts) */
function surfaceH(d, pl) {
  const c = fbm(d.x * 1.1 + pl.ox, d.y * 1.1 + pl.oy, d.z * 1.1 + pl.oz, pl.s, 3);
  const k = fbm(d.x * 1.6 + pl.ox2, d.y * 1.6 + pl.oy2, d.z * 1.6 + pl.oz2, pl.s + 101, 5);
  return clamp(0.5 + (c - 0.5) * 2.2 + (k - 0.5) * 0.35, 0, 1);
}
/* radial displacement factor for a height: oceans flattened to a sea radius, coasts sit just above it */
function dispOf(h, pl) {
  if (pl.gas) return 0;
  if (pl.sea > 0) {
    const sd = (pl.sea - 0.5) * pl.amp;
    return h < pl.sea ? sd - (pl.sea - h) * 0.03 : sd + 0.012 + (h - pl.sea) * pl.amp * 1.3;
  }
  return (h - 0.5) * pl.amp;
}
/* per-face colour from face-centre height and |latitude| (regions stay polygonal, not salt-and-pepper) */
function faceColor(ramp, h, lat, sea, out) {
  if (sea > 0 && h < sea) {
    const depth = clamp((sea - h) / sea, 0, 1);
    return out.copy(WATER_SHALLOW).lerp(WATER_DEEP, 0.35 + 0.65 * depth);
  }
  const t = sea > 0 ? (h - sea) / (1 - sea) : clamp((h - 0.3) / 0.45, 0, 1);
  if (ramp.beach && sea > 0 && t < 0.035) return out.copy(ramp.beach);
  if (t < 0.5) out.copy(ramp.low).lerp(ramp.mid, t * 2);
  else out.copy(ramp.mid).lerp(ramp.high, (t - 0.5) * 2);
  const snowLine = ramp.snowLat - (h - 0.5) * 0.2;
  if (lat > snowLine) out.lerp(ramp.snow, clamp((lat - snowLine) * 10, 0, 1));
  return out;
}

/* ---------- planet body geometry (faceted, vertex-coloured, lava cracks for volcanic) ---------- */
function buildPlanetGeometry(p, pl) {
  const base = new THREE.IcosahedronGeometry(1, 4);
  const g = base.toNonIndexed();
  base.dispose();
  const pa = g.attributes.position.array;
  const n = pa.length / 3;
  const H = new Float32Array(n), dirs = new Float32Array(n * 3);
  const cache = new Map();
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    _d.set(pa[k], pa[k + 1], pa[k + 2]).normalize();
    dirs[k] = _d.x; dirs[k + 1] = _d.y; dirs[k + 2] = _d.z;
    const key = Math.round(_d.x * 1e4) + ',' + Math.round(_d.y * 1e4) + ',' + Math.round(_d.z * 1e4);
    let h = cache.get(key);
    if (h === undefined) { h = surfaceH(_d, pl); cache.set(key, h); }
    H[i] = h;
    const R = p.radius * (1 + dispOf(h, pl));
    pa[k] = _d.x * R; pa[k + 1] = _d.y * R; pa[k + 2] = _d.z * R;
  }
  const ramp = rampFor(p.type);
  const col = new Float32Array(n * 3);
  const lava = [];
  for (let t = 0; t < n; t += 3) {
    const h = (H[t] + H[t + 1] + H[t + 2]) / 3;
    const lat = Math.abs((dirs[t * 3 + 1] + dirs[t * 3 + 4] + dirs[t * 3 + 7]) / 3);
    faceColor(ramp, h, lat, pl.sea, _c).multiplyScalar(1.12);
    // phase 1 ("sphère sans texture"): biome patches and per-facet grain on land, so the surface reads as terrain
    if (!(pl.sea > 0 && h < pl.sea)) {
      const fx = (dirs[t * 3] + dirs[t * 3 + 3] + dirs[t * 3 + 6]) / 3, fy = (dirs[t * 3 + 1] + dirs[t * 3 + 4] + dirs[t * 3 + 7]) / 3, fz = (dirs[t * 3 + 2] + dirs[t * 3 + 5] + dirs[t * 3 + 8]) / 3;
      const biome = fbm(fx * 3.4 + pl.ox2, fy * 3.4 + pl.oy2, fz * 3.4 + pl.oz2, pl.s + 77, 3);
      _tmpC.copy(ramp.high).lerp(ramp.low, 0.5);
      _c.lerp(_tmpC, clamp((biome - 0.45) * 1.6, 0, 0.45));
      const grain = fbm(fx * 11 + pl.ox, fy * 11 + pl.oy, fz * 11 + pl.oz, pl.s + 99, 2);
      _c.multiplyScalar(0.88 + 0.24 * grain);
    }
    for (let j = 0; j < 3; j++) { const c = (t + j) * 3; col[c] = _c.r; col[c + 1] = _c.g; col[c + 2] = _c.b; }
    if (p.type === 'volcanic' && h >= pl.sea) {
      const cx = (dirs[t * 3] + dirs[t * 3 + 3] + dirs[t * 3 + 6]) / 3;
      const cy = (dirs[t * 3 + 1] + dirs[t * 3 + 4] + dirs[t * 3 + 7]) / 3;
      const cz = (dirs[t * 3 + 2] + dirs[t * 3 + 5] + dirs[t * 3 + 8]) / 3;
      const crack = Math.abs(fbm(cx * 2.0 + pl.ox, cy * 2.0 + pl.oy, cz * 2.0 + pl.oz, pl.s + 31, 3) - 0.5) < 0.025;
      if (crack) {
        for (let j = 0; j < 3; j++) { const c = (t + j) * 3; lava.push(pa[c] * 1.006, pa[c + 1] * 1.006, pa[c + 2] * 1.006); }
      }
    }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  let lavaGeo = null;
  if (lava.length) {
    lavaGeo = new THREE.BufferGeometry();
    lavaGeo.setAttribute('position', new THREE.Float32BufferAttribute(lava, 3));
    lavaGeo.computeVertexNormals();
  }
  return { geo: g, lava: lavaGeo };
}

/* cloud shell: faces get alpha from low-frequency noise, so cloud banks are soft polygons */
function buildCloudGeometry(pl) {
  const base = new THREE.IcosahedronGeometry(1, 3);
  const g = base.toNonIndexed();
  base.dispose();
  const pa = g.attributes.position.array, n = pa.length / 3;
  const col = new Float32Array(n * 4);
  for (let t = 0; t < n; t += 3) {
    let cx = (pa[t * 3] + pa[t * 3 + 3] + pa[t * 3 + 6]) / 3;
    let cy = (pa[t * 3 + 1] + pa[t * 3 + 4] + pa[t * 3 + 7]) / 3;
    let cz = (pa[t * 3 + 2] + pa[t * 3 + 5] + pa[t * 3 + 8]) / 3;
    const L = Math.hypot(cx, cy, cz) || 1;
    cx /= L; cy /= L; cz /= L;
    const f = fbm(cx * 2.4 + pl.ox, cy * 2.4 + pl.oy, cz * 2.4 + pl.oz, pl.s + 555, 4);
    const a = sstep(0.5, 0.66, f) * 0.95;
    for (let j = 0; j < 3; j++) { const c = (t + j) * 4; col[c] = 1; col[c + 1] = 1; col[c + 2] = 1; col[c + 3] = a; }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  return g;
}

/* city lights: clustered dots on land, one Points object per owned-capable planet; density via uniform */
function randDir(r, out) {
  const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(Math.max(0, 1 - z * z));
  return out.set(s * Math.cos(a), z, s * Math.sin(a));
}
function buildCityLights(p, pl, R) {
  const r = rng(((pl.s ^ 0x7f4a7c15) + Math.imul(p.id + 1, 97)) >>> 0);
  const cities = [];
  const tmp = new THREE.Vector3();
  for (let tries = 0; tries < 800 && cities.length < 10; tries++) {
    randDir(r, tmp);
    if (surfaceH(tmp, pl) >= pl.sea) cities.push({ d: tmp.clone(), sp: 0.035 + r() * 0.1 });
  }
  if (!cities.length) return null;
  const N = 320;
  const pos = new Float32Array(N * 3), size = new Float32Array(N), rank = new Float32Array(N);
  const d = new THREE.Vector3();
  let m = 0;
  for (let i = 0; i < N * 10 && m < N; i++) {
    const c = cities[Math.floor(r() * cities.length)];
    const j = c.sp;
    d.set(
      c.d.x + (r() + r() + r() - 1.5) * j,
      c.d.y + (r() + r() + r() - 1.5) * j,
      c.d.z + (r() + r() + r() - 1.5) * j,
    ).normalize();
    const h = surfaceH(d, pl);
    if (h < pl.sea) continue;
    const rad = R * (1 + dispOf(h, pl)) + R * 0.012;
    pos[m * 3] = d.x * rad; pos[m * 3 + 1] = d.y * rad; pos[m * 3 + 2] = d.z * rad;
    size[m] = R * (0.03 + 0.035 * r());
    rank[m] = r();
    m++;
  }
  if (!m) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aRank', new THREE.BufferAttribute(rank, 1));
  g.setDrawRange(0, m);
  return g;
}

/* ---------- shared primitives (non-indexed, cached module-wide) ---------- */
const PRIM = {};
const PRIM_SRC = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  cyl: () => new THREE.CylinderGeometry(1, 1, 1, 6),
  cone: () => new THREE.ConeGeometry(1, 1, 5),
  ico: () => new THREE.IcosahedronGeometry(1, 0),
  dome: () => new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
  torus: () => new THREE.TorusGeometry(1, 0.06, 4, 24),
  torusThin: () => new THREE.TorusGeometry(1, 0.018, 4, 64),   // shipyard ring (readability pass: was a 4-unit cyan band)
};
function prim(name) {
  if (!PRIM[name]) {
    const g = PRIM_SRC[name]();
    PRIM[name] = g.toNonIndexed();
    g.dispose();
  }
  return PRIM[name];
}

/* Merges transformed primitives into one BufferGeometry (vertex colours, HDR colours allowed). */
class Bake {
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(geo, m, col) {
    const pa = geo.attributes.position.array, na = geo.attributes.normal.array;
    _n3.getNormalMatrix(m);
    for (let i = 0; i < pa.length; i += 3) {
      _v.set(pa[i], pa[i + 1], pa[i + 2]).applyMatrix4(m);
      this.p.push(_v.x, _v.y, _v.z);
      _v.set(na[i], na[i + 1], na[i + 2]).applyMatrix3(_n3).normalize();
      this.n.push(_v.x, _v.y, _v.z);
      this.c.push(col.r, col.g, col.b);
    }
  }
  build() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}
/** local matrix from translation, scale and Euler rotation */
function M(x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
}
/** adds a primitive under placement Q (or raw when Q is null) */
function part(bake, name, lm, Q, hex, k = 1) {
  const m = Q ? _m2.multiplyMatrices(Q, lm) : lm;
  bake.add(prim(name), m, _c.set(hex).multiplyScalar(k));
}

/* building models, unit scale: base at y=0, about 1.5 units tall */
function emitBuilding(kind, Q, S, G) {
  switch (kind) {
    case 'metalMine':
      part(S, 'box', M(0, 0.06, 0, 0.9, 0.12, 0.9), Q, '#4a5264');
      for (const [x, z] of [[0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]]) part(S, 'box', M(x, 0.5, z, 0.1, 1, 0.1), Q, '#8a93a6');
      part(S, 'box', M(0, 1.02, 0, 0.8, 0.08, 0.8), Q, '#a0a9ba');
      part(S, 'box', M(0, 1.25, 0, 0.22, 0.4, 0.22), Q, '#6b7385');
      part(S, 'cone', M(0, 1.5, 0, 0.18, 0.25, 0.18), Q, '#a0a9ba');
      part(S, 'box', M(0.42, 0.1, 0.3, 0.32, 0.2, 0.3, 0, 0.5, 0), Q, '#6a5a48');
      part(G, 'ico', M(0, 0.3, 0, 0.22, 0.22, 0.22), Q, '#ff9a3d', 2.4);
      break;
    case 'crystalMine':
      part(S, 'cyl', M(0, 0.06, 0, 0.65, 0.12, 0.65), Q, '#5a5f73');
      part(S, 'dome', M(0, 0.12, 0, 0.55, 0.55, 0.55), Q, '#b9e4ff');
      part(G, 'cone', M(0, 0.55, 0, 0.14, 0.8, 0.14), Q, '#b07bff', 2.2);
      part(G, 'cone', M(0.16, 0.45, 0.05, 0.09, 0.55, 0.09, 0.25, 0, -0.35), Q, '#b07bff', 2.2);
      part(G, 'cone', M(-0.14, 0.42, -0.06, 0.09, 0.5, 0.09, -0.3, 0, 0.3), Q, '#c79bff', 2.0);
      part(G, 'cone', M(0.02, 0.4, -0.18, 0.08, 0.45, 0.08, -0.35, 0, 0.1), Q, '#b07bff', 2.2);
      break;
    case 'deutRig':
      for (const [x, z] of [[0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]]) {
        part(S, 'cyl', M(x, 0.37, z, 0.07, 0.74, 0.07), Q, '#6a7a92');
        part(G, 'cyl', M(x, 0.02, z, 0.12, 0.04, 0.12), Q, CYAN, 2.0);
      }
      part(S, 'cyl', M(0, 0.78, 0, 0.55, 0.08, 0.55), Q, '#dfe8f2');
      part(S, 'box', M(0, 1.05, 0, 0.18, 0.5, 0.18), Q, '#a0a9ba');
      part(G, 'torus', M(0, 0.83, 0, 0.55, 0.55, 0.55, Math.PI / 2, 0, 0), Q, CYAN, 2.0);
      break;
    case 'turret': // base only; the rotating head is a separate mesh (see rebuildBuildings)
      part(S, 'cyl', M(0, 0.1, 0, 0.22, 0.2, 0.22), Q, '#4a5264');
      part(S, 'cyl', M(0, 0.22, 0, 0.3, 0.05, 0.3), Q, '#6b7385');
      break;
    default:
      break;
  }
}
/** shipyard: cyan-lit truss ring floating above the planet (planet-local, no placement) */
function emitShipyard(Rr, G) {
  const tilt = 0.3;
  // thin ring (tube flattened) and moderate intensity: a bright thick ring at planet scale washes the planet out under bloom
  part(G, 'torusThin', M(0, 0, 0, Rr, Rr, Rr, Math.PI / 2 + tilt, 0, 0), null, CYAN, 0.45);
  const s = Rr * 0.025;
  for (const a of [0, 2.1, 4.2]) {
    const x = Math.cos(a) * Rr, y = -Math.sin(a) * Rr * Math.sin(tilt), z = Math.sin(a) * Rr * Math.cos(tilt);
    part(G, 'ico', M(x, y, z, s, s, s), null, '#9af8f2', 0.5);   // home-planet pass: small dim nodes, no white blobs
  }
}
/** turret head (unit scale, origin at the pivot's top plate) */
function buildHead() {
  const b = new Bake();
  part(b, 'box', M(0, 0, 0, 0.3, 0.14, 0.3), null, '#a8b1c2');
  part(b, 'cyl', M(-0.08, 0, 0.25, 0.03, 0.45, 0.03, Math.PI / 2, 0, 0), null, '#6b7385');
  part(b, 'cyl', M(0.08, 0, 0.25, 0.03, 0.45, 0.03, Math.PI / 2, 0, 0), null, '#6b7385');
  part(b, 'ico', M(0, 0.12, 0, 0.07, 0.07, 0.07), null, '#ff9a3d', 2.4);
  return b.build();
}

/* ---------- ring geometry (XZ plane, uv.x = radial 0..1) ---------- */
function ringGeometry(parts) {
  const pos = [], uv = [], idx = [];
  let base = 0;
  for (const { r0, r1, a0, a1, n } of parts) {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * (i / n), c = Math.cos(a), s = Math.sin(a);
      pos.push(c * r0, 0, s * r0, c * r1, 0, s * r1);
      uv.push(0, i / n, 1, i / n);
    }
    for (let i = 0; i < n; i++) { const k = base + i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    base += (n + 1) * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function makeBandTexture(hex) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 4;
  const cx = cv.getContext('2d');
  const r = rng(77);
  let a = 0.5;
  for (let x = 0; x < 256; x++) {
    if (x % 6 === 0) a = 0.12 + 0.8 * r();
    cx.globalAlpha = a;
    cx.fillStyle = hex;
    cx.fillRect(x, 0, 1, 4);
  }
  return new THREE.CanvasTexture(cv);
}

/* ---------- shaders ---------- */
const VS_FRESNEL = `
varying vec3 vN; varying vec3 vV;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
// phase 1 (No Man's Sky bar): approximate scattering — a bright blue-ish limb on the day side, a warm sunset band
// along the terminator, forward scattering when the sun is behind the planet, a faint aerial haze over the disc
const FS_ATMO = `
uniform vec3 uColor; uniform vec3 uSun; uniform float uI;
varying vec3 vN; varying vec3 vV;
void main(){
  vec3 n = normalize(vN); vec3 v = normalize(vV);
  float mu = clamp(abs(dot(n, v)), 0.0, 1.0);
  float rim = pow(1.0 - mu, 3.0);
  float sd = dot(n, uSun);
  float day = smoothstep(-0.25, 0.35, sd);
  float sunset = exp(-pow(sd / 0.22, 2.0));
  float fwd = pow(max(0.0, dot(-v, uSun)), 6.0);
  vec3 col = uColor * day * (rim * 1.3 + (1.0 - rim) * 0.02)
           + vec3(1.0, 0.45, 0.2) * sunset * rim * 0.9
           + uColor * fwd * rim * 1.6
           + uColor * rim * 0.03;
  gl_FragColor = vec4(col * uI, 1.0);
}`;
const VS_DOME = `
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FS_DOME = `
uniform vec3 uColor; uniform float uOpacity; uniform float uFlash; uniform float uTime;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
vec2 hexGrid(vec2 p){
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  return dot(a, a) < dot(b, b) ? a : b;
}
void main(){
  vec2 g = hexGrid(vec2(vUv.x * 56.0, vUv.y * 28.0));
  vec2 q = abs(g);
  float hd = max(q.x * 0.8660254 + q.y * 0.5, q.y);
  float edge = smoothstep(0.455, 0.5, hd);
  vec3 n = normalize(vN); vec3 v = normalize(vV);
  float fres = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 1.5);
  float pulse = 0.85 + 0.15 * sin(uTime * 1.5 + vUv.y * 9.0);
  // lead: mostly invisible face-on (planet must stay readable), hex lines + rim glow toward the silhouette
  // readability pass: only a thin rim at the very silhouette (hex lines piled up into a thick band); lights up when hit
  float a = uOpacity * pulse * pow(fres, 4.0) * 0.6 + uFlash * (0.3 + 0.7 * edge) * fres * 0.8;   // hex pattern only shows when hit
  gl_FragColor = vec4(uColor * (0.45 + 1.2 * uFlash), clamp(a, 0.0, 1.0));   // rim stays under the bloom threshold unless hit
}`;
/* gas giant: swirling banded bands from 3D value noise on the sphere, animated with uTime, own diffuse light */
const VS_GAS = `
varying vec3 vP; varying vec3 vN;
void main(){
  vP = normalize(position);
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FS_GAS = `
uniform vec3 uL; uniform vec3 uM; uniform vec3 uD; uniform vec3 uSun; uniform float uTime; uniform float uSeed;
varying vec3 vP; varying vec3 vN;
float h3(vec3 p){ p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y);
  float b = mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y);
  return mix(a, b, f.z);
}
float fb(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * n3(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s / 0.9375; }
void main(){
  vec3 p = normalize(vP);
  float ang = uTime * 0.04;
  float ca = cos(ang), sa = sin(ang);
  vec3 q = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);
  float warp = fb(q * 2.2 + vec3(uSeed));
  float band = p.y * 9.0 + 1.6 * (warp - 0.5) + 0.2 * sin(uTime * 0.35 + p.y * 6.0);
  float s = 0.5 + 0.5 * sin(band * 3.1416);
  float t = smoothstep(0.15, 0.85, s);
  vec3 col = mix(uD, uM, t);
  col = mix(col, uL, smoothstep(0.8, 1.0, s) * 0.3);
  float turb = fb(q * 7.0 + vec3(uSeed * 2.0, uTime * 0.03, 0.0));
  col *= 0.9 + 0.2 * turb;
  vec3 n = normalize(vN);
  float nd = dot(n, normalize(uSun));
  float lit = 0.34 + 0.95 * smoothstep(-0.3, 0.85, nd);
  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 0.26) * 0.8;   // readability: less candy, no neon
  gl_FragColor = vec4(col * lit, 1.0);
}`;
/* city lights: additive dots, visible only where the surface faces away from the sun (smooth terminator) */
const VS_LIGHTS = `
attribute float aSize; attribute float aRank;
uniform float uDensity; uniform float uPx;
varying float vVis; varying float vNight; varying float vRank;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec3 c = modelMatrix[3].xyz;
  vec3 n = normalize(wp.xyz - c);
  float nd = dot(n, normalize(-c));
  vNight = 1.0 - smoothstep(-0.05, 0.18, nd);
  vVis = step(aRank, uDensity);
  vRank = aRank;
  vec4 mv = viewMatrix * wp;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPx / max(-mv.z, 1.0), 1.5, 7.0) * vVis;
}`;
const FS_LIGHTS = `
uniform vec3 uColor; uniform float uTime;
varying float vVis; varying float vNight; varying float vRank;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = 1.0 - smoothstep(0.3, 1.0, d);
  float tw = 0.85 + 0.15 * sin(uTime * 1.7 + vRank * 40.0);
  gl_FragColor = vec4(uColor * 2.6 * a * vNight * tw * vVis, 1.0);
}`;

/* ---------- orbit helpers ---------- */
function orbitPos(p, t, out) {
  const a = p.orbit.phase + (FEATURES.orbits ? p.orbit.speed * t : 0);
  out.x = Math.cos(a) * p.orbit.r;
  out.z = Math.sin(a) * p.orbit.r;
  out.y = Math.sin(a + p.orbit.phase) * p.orbit.r * p.orbit.incl;
  return out;
}
function orbitColour(w, owner, out) {
  if (owner === -99) return out.setRGB(0, 0, 0);   // undiscovered world: no orbit guide
  // readability pass: orbits are guides, not neon (neutral almost grey, owned ones a quiet faction tint)
  if (owner < 0) return out.setRGB(0.035, 0.045, 0.055);
  if (owner === 0) return out.set(CYAN).multiplyScalar(0.12);
  return out.set(factionHex(w, owner)).multiplyScalar(0.1);
}

/** Faceted sea for one planet: icosphere, per-facet colour between deep and shallow water from low-frequency noise. */
function oceanGeometry(pl) {
  const g = new THREE.IcosahedronGeometry(1, 4).toNonIndexed();
  const P = g.attributes.position, n = P.count, col = new Float32Array(n * 3);
  const seed = (pl.s % 997) * 0.37;
  const c = new THREE.Color();
  for (let i = 0; i < n; i += 3) {
    const x = (P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) / 3, y = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3, z = (P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2)) / 3;
    const nz = 0.5 + 0.25 * Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 - seed * 0.6) + 0.25 * Math.sin(y * 4.3 + x * 1.7 + seed * 1.3);
    const j = ((Math.sin((i + 1) * 12.9898 + seed) * 43758.5453) % 1 + 1) % 1;   // per-facet jitter
    c.copy(WATER_DEEP).lerp(WATER_SHALLOW, Math.min(1, Math.max(0, nz * 0.55 + j * 0.12 - 0.05)));
    for (let k = 0; k < 3; k++) { col[(i + k) * 3] = c.r; col[(i + k) * 3 + 1] = c.g; col[(i + k) * 3 + 2] = c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/* slot placement: deterministic lat/long spread over the upper hemisphere */
function slotDir(i, n, id, out) {
  const lon = (i / Math.max(1, n)) * Math.PI * 2 + id * 0.7;
  const lat = 0.2 + ((i * 0.618034 + id * 0.13) % 1) * 0.6;
  return out.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
}
/* same, but nudged until the slot lands on dry land (buildings never sit under the ocean) */
function slotDirLand(i, n, id, pl, out) {
  for (let a = 0; a < 12; a++) {
    slotDir(i + a * 0.37, n, id, out);
    if (surfaceH(out, pl) >= pl.sea) return out;
  }
  return slotDir(i, n, id, out);
}
const slotKey = (s) => (s && s.b ? BKEYS.indexOf(s.b) + 1 : 0) * 100 + ((s && s.lvl) | 0);

/* ---------- factory ---------- */
export function createPlanetViews(ctx, world) {
  const parent = ctx.layers.world;
  const group = new THREE.Group();
  group.name = 'planets';
  parent.add(group);

  const mats = {
    body: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0, color: new THREE.Color(0.8, 0.8, 0.8), emissive: new THREE.Color('#070d1c'), emissiveIntensity: 1 }),   // graphics pass: albedo x0.8 (ice / snow no longer blow out), darker night side
    // graphics pass (critic: "bille de verre"): faceted sea, each facet its own depth tone, no mirror highlight
    ocean: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, flatShading: true, roughness: 0.58, metalness: 0.05, emissive: new THREE.Color('#04102a') }),
    cloud: new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false, flatShading: true }),   // phase 1: weather that reads from orbit
    bldSolid: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.55, metalness: 0.25 }),
    bldGlow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    lava: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a2a'), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  const geos = {
    sphere: new THREE.SphereGeometry(1, 32, 20),
    gasSphere: new THREE.SphereGeometry(1, 64, 40),
    ocean: new THREE.SphereGeometry(1, 72, 48),
    dome: new THREE.SphereGeometry(1, 40, 24),
    owner: ringGeometry(OWNER_PARTS),
    gas: ringGeometry([{ r0: 1.5, r1: 2.1, a0: 0, a1: Math.PI * 2, n: 160 }]),
    head: buildHead(),
  };
  let gasMatCache = null;
  const gasMat = () => {
    if (!gasMatCache) {
      gasMatCache = new THREE.MeshBasicMaterial({ map: makeBandTexture('#e6c8ff'), color: new THREE.Color(0.55, 0.53, 0.58), opacity: 0.55, transparent: true, depthWrite: false, side: THREE.DoubleSide });   // readability: ring no longer glares
    }
    return gasMatCache;
  };
  const basicRing = (opacity) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });

  const pickables = [];
  const views = [];
  let time = 0;
  let pxScale = 600; // drawing-buffer pixels per world unit at distance 1 (set each update)

  /* -- planet bodies & buildings -- */
  /** Seated pose of slot i (same placement as the buildings): position, orientation, structure scale. */
  function slotPose(v, i) {
    const p = v.p, R = p.radius, pl = v.pl, n = p.slots.length;
    slotDirLand(i, n, p.id, pl, _d);
    const surfR = R * (1 + dispOf(surfaceH(_d, pl), pl));
    const q = new THREE.Quaternion().setFromUnitVectors(UP, _d);
    const k = R * 0.2 * STRUCT_K;
    return { pos: _d.clone().multiplyScalar(surfR - k * 0.15), q, k, dir: _d.clone() };
  }

  function rebuildBuildings(v) {
    const p = v.p, R = p.radius, pl = v.pl;
    const prevKeys = v.prevKeys || [];
    v.prevKeys = v.keys.slice();
    v.anchors = [];
    v.bGroup.clear();
    for (const g of v.ownGeos) g.dispose();
    v.ownGeos = [];
    v.turrets = [];
    if (!FEATURES.planetBuildings) return;
    const S = new Bake(), G = new Bake();
    const n = p.slots.length;
    p.slots.forEach((slot, i) => {
      if (!slot || !slot.b) return;
      const lvl = Math.max(1, slot.lvl | 0);
      const lk = 1 + 0.1 * (lvl - 1);
      if (slot.b === 'shipyard') { emitShipyard(R * 1.25 * lk, G); return; }
      if (slot.b === 'shieldDome') return; // the dome is driven by defense.domeMax
      slotDirLand(i, n, p.id, pl, _d);
      const h = surfaceH(_d, pl);
      const surfR = R * (1 + dispOf(h, pl));
      const pos = new THREE.Vector3().copy(_d).multiplyScalar(surfR - R * 0.01);
      const q = new THREE.Quaternion().setFromUnitVectors(UP, _d);
      const sc = R * 0.2 * lk;
      const Q = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(sc, sc, sc));
      const st = structureOf(slot.b);
      if (st) {
        const k = sc * STRUCT_K;
        // critic b1 #2 (floating slabs): sit the structure at the lowest ground height under its four corners,
        // so the sunk foundation skirt always meets the faceted surface
        let lo = surfR;
        for (const [cx, cz] of [[3.8, 3.4], [-3.8, 3.4], [3.8, -3.4], [-3.8, -3.4]]) {
          _cd.set(cx * k, 0, cz * k).applyQuaternion(q).add(pos).normalize();
          lo = Math.min(lo, R * (1 + dispOf(surfaceH(_cd, pl), pl)));
        }
        pos.copy(_d).multiplyScalar(lo - k * 0.15);
        const mesh = new THREE.Mesh(st.hull, groundMaterial(ctx, st.hull, p.owner));
        mesh.position.copy(pos); mesh.quaternion.copy(q); mesh.scale.setScalar(k);
        mesh.layers.enable(SHADOW_LAYER);
        v.bGroup.add(mesh);
        // management pass: anchor for the HUD label, and a pop when this slot just got built or upgraded
        v.anchors.push({ slot: i, b: slot.b, lvl, pos: pos.clone().addScaledVector(_d, k * 9), dir: _d.clone() });
        if (prevKeys.length && prevKeys[i] !== v.keys[i] && v.bOwner === p.owner) v.pops.push({ mesh, k, t: 0 });
        if (st.glow) {
          const gm = new THREE.Mesh(st.glow, st.glowMat);
          gm.position.copy(pos); gm.quaternion.copy(q); gm.scale.setScalar(k);
          v.bGroup.add(gm);
        }
      } else emitBuilding(slot.b, Q, S, G);
      if (slot.b === 'turret' && st) {
        const hd = structureOf('turretHead');
        const pivot = new THREE.Group();
        pivot.position.copy(pos);   // already seated above
        pivot.quaternion.copy(q);
        pivot.scale.setScalar(sc * STRUCT_K);
        const head = new THREE.Mesh(hd.hull, groundMaterial(ctx, hd.hull, p.owner));
        head.layers.enable(SHADOW_LAYER);
        head.position.set(0, 1.6, 0);
        head.rotation.order = 'YXZ';
        pivot.add(head);
        v.bGroup.add(pivot);
        v.turrets.push({ pivot, head, yaw: 0, ph: i * 1.7 });
      } else if (slot.b === 'turret') {
        const pivot = new THREE.Group();
        pivot.position.copy(pos);
        pivot.quaternion.copy(q);
        pivot.scale.setScalar(sc);
        const head = new THREE.Mesh(geos.head, mats.bldSolid);
        head.position.set(0, 0.24, 0);
        head.rotation.order = 'YXZ';
        pivot.add(head);
        v.bGroup.add(pivot);
        v.turrets.push({ pivot, head, yaw: 0, ph: i * 1.7 });
      }
    });
    const sg = S.build(), gg = G.build();
    if (sg) { v.bGroup.add(new THREE.Mesh(sg, mats.bldSolid)); v.ownGeos.push(sg); }
    if (gg) { v.bGroup.add(new THREE.Mesh(gg, mats.bldGlow)); v.ownGeos.push(gg); }
  }

  function aimTurrets(v, w, dt) {
    const p = v.p;
    v.pg.updateMatrixWorld(true);
    const lim = Math.max(p.defense.range || 85, 85) * 1.6;
    let tgt = null, best = lim * lim;
    const px = v.pg.position.x, py = v.pg.position.y, pz = v.pg.position.z;
    for (const s of w.ships) {
      if (s.dead || s.owner === p.owner) continue;
      const dx = s.pos.x - px, dy = s.pos.y - py, dz = s.pos.z - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < best) { best = d2; tgt = s; }
    }
    const droop = p.defense.turretHp <= 0 ? 0.9 : 0;
    for (const tu of v.turrets) {
      let want = Math.sin(time * 0.4 + tu.ph) * 0.9;
      if (tgt) {
        _tp.set(tgt.pos.x, tgt.pos.y, tgt.pos.z);
        tu.pivot.worldToLocal(_tp);
        want = Math.atan2(_tp.x, _tp.z);
      }
      let d = want - tu.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      tu.yaw += d * Math.min(1, dt * 4);
      tu.head.rotation.y = tu.yaw;
      tu.head.rotation.x += (droop - tu.head.rotation.x) * Math.min(1, dt * 3);
    }
  }

  function createView(p) {
    const R = p.radius, gas = p.type === 'gas', F = gas ? 2.35 : 1.45;
    const pl = planetParams(p, world.seed);

    // body: rocky = baked terrain; gas = smooth sphere with the band shader
    let geo = geos.gasSphere, lava = null, bodyMat = null, gasU = null;
    if (gas) {
      const pal = PAL.gas;
      gasU = {
        uL: { value: pal.L }, uM: { value: pal.M }, uD: { value: pal.D },
        uSun: { value: new THREE.Vector3(0, 0, 1) }, uTime: { value: 0 }, uSeed: { value: (pl.s % 1000) * 0.013 },
      };
      bodyMat = new THREE.ShaderMaterial({ uniforms: gasU, vertexShader: VS_GAS, fragmentShader: FS_GAS });
    } else {
      ({ geo, lava } = buildPlanetGeometry(p, pl));
    }
    const pg = new THREE.Group();
    pg.name = 'planet' + p.id;
    const spin = new THREE.Group();
    pg.add(spin);
    const body = new THREE.Mesh(geo, bodyMat || mats.body);
    body.layers.enable(SHADOW_LAYER);   // planets shadow their own buildings (and ships passing behind them)
    if (gas) body.scale.setScalar(R);
    body.name = 'body' + p.id;
    body.userData.planetId = p.id;
    spin.add(body);
    pickables.push(body);
    if (lava) spin.add(new THREE.Mesh(lava, mats.lava));

    // ocean sphere (smooth, glossy) or volcanic lava sea (emissive); land pokes through
    const sd = pl.sea > 0 ? (pl.sea - 0.5) * pl.amp : 0;
    let ocean = null;
    if (pl.sea > 0 && FEATURES.planetOceans) {
      ocean = new THREE.Mesh(p.type === 'volcanic' ? geos.ocean : oceanGeometry(pl), p.type === 'volcanic' ? mats.lava : mats.ocean);
      ocean.scale.setScalar(R * (1 + sd + 0.006));
      ocean.name = 'ocean' + p.id;
      spin.add(ocean);
    }

    const bGroup = new THREE.Group();
    spin.add(bGroup);
    const hGroup = new THREE.Group();   // construction holograms (management pass)
    spin.add(hGroup);

    // city lights (owned planets only at runtime; geometry built once)
    let lights = null, lightMat = null;
    if (FEATURES.cityLights && !gas) {
      const lg = buildCityLights(p, pl, R);
      if (lg) {
        lightMat = new THREE.ShaderMaterial({
          uniforms: { uColor: { value: new THREE.Color(CITY_AI) }, uDensity: { value: 0 }, uPx: { value: pxScale }, uTime: { value: 0 } },
          vertexShader: VS_LIGHTS, fragmentShader: FS_LIGHTS,
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        });
        lights = new THREE.Points(lg, lightMat);
        lights.name = 'lights' + p.id;
        lights.visible = false;
        spin.add(lights);
      }
    }

    // clouds: separate rotating shell
    let cloud = null;
    if (FEATURES.planetClouds && (p.type === 'terran' || p.type === 'ocean' || p.type === 'ice')) {
      cloud = new THREE.Mesh(buildCloudGeometry(pl), mats.cloud);
      cloud.scale.setScalar(R * 1.035);
      cloud.rotation.x = 0.3;
      cloud.name = 'clouds' + p.id;
      pg.add(cloud);
    }

    const atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(ATMO[p.type] || '#ffffff') },
        uSun: { value: new THREE.Vector3(0, 0, 1) },
        uI: { value: gas ? 0.34 : 0.32 },   // phase 1: a real atmosphere (the shader keeps the disc itself almost clear)
      },
      vertexShader: VS_FRESNEL, fragmentShader: FS_ATMO,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const atmo = new THREE.Mesh(geos.sphere, atmoMat);
    atmo.scale.setScalar(R * (gas ? 1.06 : 1.07));   // phase 1: hugs the limb (a thin bright band, not a glass shell)
    pg.add(atmo);

    const domeMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(CYAN) },
        uOpacity: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 },
      },
      vertexShader: VS_DOME, fragmentShader: FS_DOME,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const dome = new THREE.Mesh(geos.dome, domeMat);
    dome.scale.setScalar(R * 1.35);
    dome.visible = false;
    pg.add(dome);

    let gasMesh = null;
    if (gas) {
      gasMesh = new THREE.Mesh(geos.gas, gasMat());
      gasMesh.scale.setScalar(R);
      gasMesh.rotation.set(0.35, 0, 0.12);
      pg.add(gasMesh);
    }

    const ownerMat = basicRing(0.9);
    const ownerRing = new THREE.Mesh(geos.owner, ownerMat);
    ownerRing.scale.setScalar(R * F);
    ownerRing.visible = false;
    pg.add(ownerRing);

    const capGeo = ringGeometry([{ r0: 0.94, r1: 1, a0: -Math.PI / 2, a1: Math.PI * 1.5, n: CAP_SEG }]);
    const capMat = basicRing(0.8);
    const capMesh = new THREE.Mesh(capGeo, capMat);
    capMesh.scale.setScalar(R * (F + 0.22));
    capMesh.visible = false;
    pg.add(capMesh);

    const selMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(CYAN).multiplyScalar(1.4), transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false });
    const selMesh = new THREE.Mesh(geos.owner, selMat);
    selMesh.scale.setScalar(R * (F + 0.5));
    selMesh.visible = false;
    pg.add(selMesh);

    group.add(pg);
    return {
      p, pl, pg, spin, body, bGroup, hGroup, holos: [], hSig: '', pops: [], anchors: [], atmoMat, dome, domeMat, gasMesh, gasU,
      ocean, cloud, lights, lightMat, lightOwner: -99,
      ownerRing, ownerMat, capMesh, capMat, capGeo, capBy: -2,
      selMesh, selMat, ownGeos: [], turrets: [], keys: [],
      lastOwner: -99, lastDome: p.defense.dome || 0, flash: 0,
    };
  }

  /* -- orbit lines: one LineSegments for every planet, pre-multiplied colours (additive) -- */
  const N = world.planets.length;
  const orbPos = new Float32Array(N * ORB_SEG * 2 * 3);
  const orbCol = new Float32Array(N * ORB_SEG * 2 * 3);
  world.planets.forEach((p, i) => {
    const base = i * ORB_SEG * 2 * 3;
    for (let k = 0; k < ORB_SEG; k++) {
      for (let j = 0; j < 2; j++) {
        const th = ((k + j) / ORB_SEG) * Math.PI * 2;
        const o = base + (k * 2 + j) * 3;
        orbPos[o] = Math.cos(th) * p.orbit.r;
        orbPos[o + 1] = Math.sin(th + p.orbit.phase) * p.orbit.r * p.orbit.incl;
        orbPos[o + 2] = Math.sin(th) * p.orbit.r;
      }
    }
  });
  const orbGeo = new THREE.BufferGeometry();
  orbGeo.setAttribute('position', new THREE.BufferAttribute(orbPos, 3));
  const orbColAttr = new THREE.BufferAttribute(orbCol, 3);
  orbGeo.setAttribute('color', orbColAttr);
  const orbit = new THREE.LineSegments(orbGeo, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  group.add(orbit);
  const orbitOwner = new Array(N).fill(NaN);
  function paintOrbit(w, i, owner) {
    orbitColour(w, owner, _tmpC);
    const base = i * ORB_SEG * 2;
    for (let k = 0; k < ORB_SEG * 2; k++) {
      const o = (base + k) * 3;
      orbCol[o] = _tmpC.r; orbCol[o + 1] = _tmpC.g; orbCol[o + 2] = _tmpC.b;
    }
    orbColAttr.needsUpdate = true;
  }

  /* -- asteroid belt -- */
  let belt = null;
  if (FEATURES.asteroidBelt) {
    belt = new THREE.Group();
    belt.name = 'belt';
    const r = rng((world.seed ^ 0x5bd1e995) >>> 0);
    // start pass: the belt sits in a gap between two orbits (it used to cross a planet's orbit, often the home world's)
    const radii = world.planets.map((q) => q.orbit.r).sort((a, b) => a - b);
    let beltR = MAP.beltRadius, bestScore = -Infinity;
    for (let i = 0; i < radii.length - 1; i++) {
      const gap = radii[i + 1] - radii[i], mid = (radii[i] + radii[i + 1]) / 2;
      const score = gap - Math.abs(mid - MAP.beltRadius) * 0.25;
      if (gap >= 90 && score > bestScore) { bestScore = score; beltR = mid; }
    }
    if (world.beltRadius) beltR = world.beltRadius; else world.beltRadius = beltR;   // the sim (explore.js) owns it now
    const rockM = new THREE.MeshStandardMaterial({ color: 0x8a8580, flatShading: true, roughness: 1, metalness: 0 });   // audit: darker, the ships come first
    // graphics pass (critic: rocks in front of the battle): instances shrink away when close to the camera
    const fadeNear = (m) => {
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uNear = BELT_NEAR;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform float uNear;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
{
  vec4 ic = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  transformed *= smoothstep(uNear * 0.45, uNear, distance(ic.xyz, cameraPosition));
}
#endif`);
      };
    };
    fadeNear(rockM);
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), rockM, 900);
    for (let i = 0; i < 900; i++) {
      const a = r() * Math.PI * 2, rad = beltR + r.range(-20, 20), s = r.range(0.6, 3);
      _q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
      _p.set(Math.cos(a) * rad, r.range(-4, 4), Math.sin(a) * rad);
      _s.set(s, s * r.range(0.6, 1), s * r.range(0.7, 1.1));
      rocks.setMatrixAt(i, _m.compose(_p, _q, _s));
      const g0 = 0.17 + 0.09 * r();   // home-planet pass: dark grey-brown rock (was pinkish "plastic")
      rocks.setColorAt(i, _c.setRGB(g0 * 1.06, g0, g0 * 0.93));
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    const shardM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    fadeNear(shardM);
    const shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), shardM, 40);
    for (let i = 0; i < 40; i++) {
      const a = r() * Math.PI * 2, rad = beltR + r.range(-12, 12), s = r.range(0.8, 1.6);
      _q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, 0));
      _p.set(Math.cos(a) * rad, r.range(-3, 3), Math.sin(a) * rad);
      _s.set(0.5 * s, 1.4 * s, 0.5 * s);
      shards.setMatrixAt(i, _m.compose(_p, _q, _s));
      shards.setColorAt(i, _c.setRGB(0.9, 0.45 + 0.2 * r(), 0.18));
    }
    shards.instanceMatrix.needsUpdate = true;
    if (shards.instanceColor) shards.instanceColor.needsUpdate = true;
    belt.add(rocks, shards);
    group.add(belt);
  }

  /* -- planets -- */
  for (const p of world.planets) views.push(createView(p));

  /* -- exploration pass: each planet trait shows on the world itself (sim/traits.js) --
   * crystal / metal: glowing shard clusters on the equator band (buildings sit higher); deut: green geysers;
   * fauna: bioluminescent spots; ruins: a ring of pale pillars around a golden glow; yard: a derelict orbital frame;
   * moon: a small fortified moon on its own orbit. Built once, when the trait is first known. */
  function buildTraitDeco(v) {
    const p = v.p, R = p.radius, pl = v.pl, kind = p.trait;
    const r = rng(((world.seed >>> 0) ^ Math.imul(p.id + 7, 40503)) >>> 0);
    const on = new THREE.Group(), orbitG = new THREE.Group();
    v.spin.add(on); v.pg.add(orbitG);
    const surf = (lat, lon, out) => {
      out.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
      return R * (1 + dispOf(surfaceH(out, pl), pl));
    };
    const seat = (mesh, lat, lon, lift, scale) => {
      const d = new THREE.Vector3();
      const sr = surf(lat, lon, d);
      mesh.position.copy(d).multiplyScalar(sr + lift);
      mesh.quaternion.setFromUnitVectors(UP, d);
      if (scale) mesh.scale.copy(scale);
      on.add(mesh);
      return mesh;
    };
    let spinY = 0;
    if (kind === 'crystal' || kind === 'metal') {
      const col = kind === 'crystal' ? new THREE.Color('#b48cff') : new THREE.Color('#ff9a3d');
      const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: kind === 'crystal' ? 1.6 : 1.1, roughness: 0.3, metalness: 0.4, flatShading: true });
      const g = new THREE.OctahedronGeometry(1, 0);
      for (let c = 0; c < 4; c++) {
        const lat = r.range(0.0, 0.4), lon = (c / 4) * Math.PI * 2 + r.range(0.3, 1.2);   // visible from the strategic camera
        for (let k = 0; k < 5; k++) {
          const s = R * r.range(0.06, 0.11);
          seat(new THREE.Mesh(g, m), lat + r.range(-0.07, 0.07), lon + r.range(-0.07, 0.07), s * 0.6, new THREE.Vector3(s * 0.45, s * r.range(1.4, 2.4), s * 0.45))
            .rotateY(r() * 3);
        }
      }
    } else if (kind === 'deut') {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.6, 0.9), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
      const g = new THREE.ConeGeometry(1, 1, 10, 1, true); g.translate(0, 0.5, 0);
      v.decoPulse = [];
      for (let k = 0; k < 5; k++) {
        const s = R * 0.07;
        const mesh = seat(new THREE.Mesh(g, m), r.range(0.0, 0.45), r() * Math.PI * 2, -s * 0.2, new THREE.Vector3(s * 0.5, s * 3.2, s * 0.5));
        v.decoPulse.push({ mesh, base: s * 3.2, ph: r() * 6 });
      }
    } else if (kind === 'fauna') {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.7, 0.35) });
      const g = new THREE.SphereGeometry(1, 8, 6);
      for (let k = 0; k < 14; k++) {
        const s = R * r.range(0.025, 0.05);
        seat(new THREE.Mesh(g, m), r.range(-0.2, 0.5), r() * Math.PI * 2, 0, new THREE.Vector3(s, s * 0.35, s));
      }
    } else if (kind === 'ruins') {
      const stone = new THREE.MeshStandardMaterial({ color: 0xd8ccb0, roughness: 0.9, flatShading: true });
      const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.25, 0.5), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const lat = r.range(0.05, 0.3), lon = r() * Math.PI * 2;
      const site = new THREE.Group();
      seat(site, lat, lon, 0);
      const pg = new THREE.BoxGeometry(1, 1, 1), s = R * 0.065;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2, h = s * (k % 3 === 0 ? 1.6 : 2.6);
        const pil = new THREE.Mesh(pg, stone);
        pil.scale.set(s * 0.5, h, s * 0.5);
        pil.position.set(Math.cos(a) * s * 3, h * 0.5 - s * 0.3, Math.sin(a) * s * 3);
        site.add(pil);
      }
      const disc = new THREE.Mesh(new THREE.CircleGeometry(s * 2.4, 24), glow);
      disc.rotation.x = -Math.PI / 2; disc.position.y = s * 0.15;
      site.add(disc);
      v.decoGlow = glow;
    } else if (kind === 'yard') {
      const steel = new THREE.MeshStandardMaterial({ color: 0x59606c, roughness: 0.6, metalness: 0.6, flatShading: true });
      const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.8, 0.3) });
      const fr = new THREE.Group();
      const arc = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, R * 0.05, 5, 18, Math.PI * 1.35), steel);
      fr.add(arc);
      const bg = new THREE.BoxGeometry(1, 1, 1);
      for (let k = 0; k < 4; k++) {
        const a = (k / 3) * Math.PI * 1.35;
        const st = new THREE.Mesh(bg, steel);
        st.scale.set(R * 0.05, R * 0.38, R * 0.05);
        st.position.set(Math.cos(a) * R * 0.55, Math.sin(a) * R * 0.55, 0);
        st.rotation.z = a;
        fr.add(st);
        const l = new THREE.Mesh(bg, lamp); l.scale.setScalar(R * 0.035); l.position.copy(st.position).multiplyScalar(1.12); fr.add(l);
      }
      fr.position.set(R * 2.1, R * 0.25, 0);
      fr.rotation.set(0.5, 0.3, 0.2);
      orbitG.add(fr);
      orbitG.rotation.z = 0.15;
      spinY = 0.05;
    } else if (kind === 'architects') {   // phase 6: the Architects' spire, visible from orbit
      const nac = new THREE.MeshStandardMaterial({ color: 0xeef3f8, roughness: 0.25, metalness: 0.5, flatShading: true });
      const lat = 0.25, lon = r() * Math.PI * 2;
      const site = new THREE.Group();
      seat(site, lat, lon, 0);
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.02, R * 0.09, R * 0.55, 6), nac); sp.position.y = R * 0.27; site.add(sp);
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; const arm = new THREE.Mesh(new THREE.BoxGeometry(R * 0.32, R * 0.03, R * 0.06), nac); arm.position.set(Math.cos(a) * R * 0.16, R * 0.02, Math.sin(a) * R * 0.16); arm.rotation.y = -a; site.add(arm); }
      const tip = new THREE.Mesh(new THREE.OctahedronGeometry(R * 0.04, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.4, 2.2) })); tip.position.y = R * 0.57; site.add(tip);
    } else if (kind === 'moon') {
      const rock = new THREE.MeshStandardMaterial({ color: 0x9aa2ae, roughness: 0.95, flatShading: true });
      const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(R * 0.22, 1), rock);
      moon.position.set(R * 2.4, 0, 0);
      const tur = new THREE.Mesh(new THREE.BoxGeometry(R * 0.08, R * 0.06, R * 0.08), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 0.35, 0.3) }));
      tur.position.set(0, R * 0.22, 0);
      moon.add(tur);
      orbitG.add(moon);
      orbitG.rotation.z = 0.22;
      spinY = 0.22;
    }
    return { on, orbitG, spinY };
  }

  function updateView(v, w, dt, alpha) {
    const p = v.p, owner = p.owner;
    // position: interpolate between the previous and current sim step
    orbitPos(p, w.t - SIM.dt, _o);
    v.pg.position.set(
      _o.x + (p.pos.x - _o.x) * alpha,
      _o.y + (p.pos.y - _o.y) * alpha,
      _o.z + (p.pos.z - _o.z) * alpha,
    );
    v.spin.rotation.y += p.spin * dt;
    // exploration pass: an undiscovered world is not drawn (render/fog.js shows a "?" signal); once found it pops in
    const hidden = FEATURES.fogOfWar !== false && w.fog && !p.known;
    v.pg.visible = !hidden;
    if (hidden) { v.reveal = 0; return; }
    // strategic-view pass (audit: "planets ~4.5 % of the width, the view is empty"): a world never shrinks below about
    // 4.5 % of the screen height; it grows up to x2.2 as the camera pulls back (ships orbit at 2.6 radii: still outside)
    const cam = ctx.camera, vh = (ctx.renderer.domElement.clientHeight || 600);
    const cd = cam.position.distanceTo(v.pg.position);
    const rPx = (p.radius / Math.max(1, cd * Math.tan((cam.fov * Math.PI) / 360))) * vh * 0.5;
    const boostGoal = Math.min(2.2, Math.max(1, (vh * 0.045) / Math.max(1e-3, rPx)));
    v.boost = v.boost == null ? boostGoal : v.boost + (boostGoal - v.boost) * Math.min(1, dt * 6);
    if (v.reveal != null && v.reveal < 1) {
      v.reveal = Math.min(1, v.reveal + dt / 1.1);
      const e = 1 - Math.pow(1 - v.reveal, 3);
      v.pg.scale.setScalar((0.35 + 0.65 * e + 0.08 * Math.sin(v.reveal * Math.PI)) * v.boost);
    } else v.pg.scale.setScalar(v.boost);
    if (p.trait && !v.deco) v.deco = buildTraitDeco(v);
    if (v.deco) {
      if (v.deco.spinY) v.deco.orbitG.rotation.y += v.deco.spinY * dt;
      if (v.decoPulse) for (const g of v.decoPulse) g.mesh.scale.y = g.base * (0.55 + 0.45 * Math.abs(Math.sin(time * 1.3 + g.ph)));
      if (v.decoGlow) v.decoGlow.opacity = 0.4 + 0.3 * Math.sin(time * 2);
    }

    if (slotsChanged(v, p) || v.bOwner !== p.owner) { const own = v.bOwner === p.owner; if (!own) v.prevKeys = []; v.bOwner = p.owner; rebuildBuildings(v); }
    updateHolos(v, p, dt);

    _sun.copy(v.pg.position).negate().normalize();
    v.atmoMat.uniforms.uSun.value.copy(_sun);
    if (v.gasU) { v.gasU.uTime.value = time; v.gasU.uSun.value.copy(_sun); }
    if (v.cloud) v.cloud.rotation.y += dt * 0.05;

    // city lights: visible on owned planets, density grows with the number of buildings
    if (v.lights) {
      const want = owner >= 0;
      v.lights.visible = want;
      if (want) {
        if (v.lightOwner !== owner) {
          v.lightOwner = owner;
          v.lightMat.uniforms.uColor.value.set(owner === 0 ? CITY_PLAYER : CITY_AI);
        }
        let bc = 0;
        for (const s of p.slots) if (s && s.b) bc++;
        v.lightMat.uniforms.uDensity.value = clamp(0.25 + 0.16 * bc, 0, 1);
        v.lightMat.uniforms.uPx.value = pxScale;
        v.lightMat.uniforms.uTime.value = time;
      }
    }

    // owner ring
    if (owner !== v.lastOwner) {
      v.lastOwner = owner;
      if (owner >= 0) v.ownerMat.color.copy(tint(w, owner, 1.05));
    }
    v.ownerRing.visible = owner >= 0 && !(w.selection && w.selection.planetId === p.id) && !document.body.classList.contains('bcam-on');   // no owner ring in film shots
    v.ownerRing.rotation.y += dt * 0.35;
    v.ownerMat.opacity = 0.3 * ringK;   // readability pass: no pulsing, quieter; graphics pass: fainter up close

    // capture progress arc
    const cap = p.capture;
    const showCap = cap.by >= 0 && cap.by !== owner && cap.p > 0.002;
    v.capMesh.visible = showCap;
    if (showCap) {
      if (v.capBy !== cap.by) { v.capBy = cap.by; v.capMat.color.copy(tint(w, cap.by, 1.6)); }
      const k = Math.max(1, Math.min(CAP_SEG, Math.round(cap.p * CAP_SEG)));
      v.capGeo.setDrawRange(0, k * 6);
      v.capMat.opacity = 0.5 + 0.4 * Math.sin(time * 6);
    }

    // selection ring
    const sel = !!(w.selection && w.selection.planetId === p.id);
    v.selMesh.visible = sel;
    if (sel) {
      v.selMesh.rotation.y -= dt * 0.25;
      v.selMat.opacity = 0.32 + 0.16 * Math.sin(time * 3);   // start pass: lighter selection ring
    }

    // shield dome
    const dm = p.defense.domeMax || 0;
    const showDome = FEATURES.planetBuildings && dm > 0;
    v.dome.visible = showDome;
    if (p.defense.dome < v.lastDome - 0.5) v.flash = 1;
    v.lastDome = p.defense.dome || 0;
    v.flash = Math.max(0, v.flash - dt * 2.5);
    if (showDome) {
      const u = v.domeMat.uniforms;
      u.uOpacity.value = 0.01 + 0.07 * clamp((p.defense.dome || 0) / dm, 0, 1);   // graphics pass: no "glass bubble"   // readability: a thin rim; flashes when hit
      u.uFlash.value = v.flash;
      u.uTime.value = time;
    }

    if (v.turrets.length) aimTurrets(v, w, dt);
  }

  /* -- management pass: holograms of the buildings in the construction queue, pops when they complete -- */
  const holoMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.95, 1.0), transparent: true, opacity: 0.35, wireframe: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const beamGeo = new THREE.CylinderGeometry(0.15, 0.6, 1, 8, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.95, 1.0), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  function updateHolos(v, p, dt) {
    const builds = p.owner >= 0 ? p.queue.filter((it) => it.kind === 'build') : [];
    const sig = builds.map((it) => it.slot + ':' + it.b + ':' + it.toLvl).join(',');
    if (sig !== v.hSig) {
      v.hSig = sig;
      v.hGroup.clear();
      v.holos = [];
      for (const it of builds) {
        const st = structureOf(it.b);
        const ps = slotPose(v, it.slot);
        const g = new THREE.Group();
        g.position.copy(ps.pos); g.quaternion.copy(ps.q);
        if (st) {
          const m = new THREE.Mesh(st.hull, holoMat);
          m.scale.setScalar(ps.k);
          g.add(m);
          g.userData.m = m;
        }
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.scale.set(ps.k * 6, p.radius * 0.9, ps.k * 6);
        beam.position.y = p.radius * 0.45;
        g.add(beam);
        v.hGroup.add(g);
        v.holos.push({ g, it, k: ps.k });
      }
    }
    const first = builds[0];
    for (const h of v.holos) {
      const m = h.g.userData.m;
      if (!m) continue;
      const pr = h.it === first ? Math.max(0, Math.min(1, 1 - h.it.t / Math.max(1e-3, h.it.total))) : 0.05;
      m.scale.set(h.k, h.k * (0.12 + 0.88 * pr), h.k);   // rises as the work progresses
    }
    holoMat.opacity = 0.25 + 0.15 * Math.sin(time * 4);
    for (let i = v.pops.length - 1; i >= 0; i--) {
      const P = v.pops[i];
      P.t += dt;
      const f = Math.min(1, P.t / 0.6);
      const sc = P.k * (1 + 0.45 * Math.sin(f * Math.PI) * (1 - f * 0.4));
      P.mesh.scale.setScalar(sc);
      if (f >= 1) { P.mesh.scale.setScalar(P.k); v.pops.splice(i, 1); }
    }
  }

  function slotsChanged(v, p) {
    const s = p.slots;
    let changed = false;
    if (v.keys.length !== s.length) { v.keys = new Array(s.length).fill(-1); changed = true; }
    for (let i = 0; i < s.length; i++) {
      const k = slotKey(s[i]);
      if (v.keys[i] !== k) { v.keys[i] = k; changed = true; }
    }
    return changed;
  }

  let ringK = 1;
  function update(w, dt) {
    time += dt;
    const alpha = typeof w.alpha === 'number' ? w.alpha : 1;
    // pixels per world unit at distance 1 (for city-light point sizes)
    pxScale = ctx.renderer.domElement.height * 0.5 * ctx.camera.projectionMatrix.elements[5];
    for (let i = 0; i < views.length; i++) {
      const p = w.planets[i];
      const ok = p && (p.known || !w.fog || FEATURES.fogOfWar === false);
      const key = p ? (ok ? p.owner : -99) : NaN;
      if (p && orbitOwner[i] !== key) { orbitOwner[i] = key; paintOrbit(w, i, key); }
    }
    // orbit guides are for the strategic view: they fade out as the camera comes down to the action
    orbit.material.opacity = 0.12 + 0.88 * sstep(160, 900, ctx.camera.position.y);
    // camera-to-ground distance drives the near fades (asteroids, planet rings)
    ctx.camera.getWorldDirection(_camDir);
    const camD = clamp(_camDir.y < -1e-3 ? -ctx.camera.position.y / _camDir.y : 800, 30, 3000);
    BELT_NEAR.value = Math.max(25, camD * 0.6);
    ringK = 0.4 + 0.6 * sstep(150, 700, camD);
    const lk = 1.2 + 0.25 * Math.sin(time * 1.6); // lava pulse (audit: was 2-2.5, clipped 40 % of the disc to white)
    mats.lava.color.setRGB(lk, 0.4 * lk, 0.1 * lk);
    for (const v of views) updateView(v, w, dt, alpha);
    // exploration pass: the belt holds solid sim rocks now, so the decorative rocks stay put (no drift through them)
  }

  function dispose() {
    parent.remove(group);
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); }
      }
    });
    for (const k of Object.keys(geos)) geos[k].dispose();
    for (const k of Object.keys(mats)) mats[k].dispose();
    if (gasMatCache) { if (gasMatCache.map) gasMatCache.map.dispose(); gasMatCache.dispose(); }
    views.length = 0;
    pickables.length = 0;
  }

  return {
    update,
    dispose,
    pickables,
    meshFor(id) {
      const v = views[id];
      return v ? v.body : null;
    },
    /** management pass: world positions + outward normals of a planet's buildings (HUD labels) */
    buildingAnchors(id) {
      const v = views[id];
      if (!v || !v.anchors) return [];
      v.bGroup.updateWorldMatrix(true, false);
      const out = [];
      for (const a of v.anchors) {
        const wp = a.pos.clone().applyMatrix4(v.bGroup.matrixWorld);
        const wn = a.dir.clone().transformDirection(v.bGroup.matrixWorld);
        out.push({ slot: a.slot, b: a.b, lvl: a.lvl, pos: wp, n: wn });
      }
      return out;
    },
  };
}
