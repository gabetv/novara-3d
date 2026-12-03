// NOVARA 3D — ship views (render, WOW row C).
// Procedural low-poly ships: one hull InstancedMesh (faction paint per instance) + one glow InstancedMesh per type,
// engine flame cones (additive, stretched with speed), trails as additive Points, selection rings, damage bar.
// Model frame: local +X = forward, +Y = up. Instance rotation.y = -yaw (forward = (cos yaw, 0, sin yaw)).
import * as THREE from 'three';
import { techMult } from '../sim/tech.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FEATURES, RENDER } from '../config.js';
import { bus } from '../core/util.js';
import { SHIPS, SHIP_IDS, FACTIONS, NEUTRAL, SWARM } from '../data.js';
import { buildModel, STYLE_IDS } from './shipModels.js';

const PI = Math.PI;
const CYAN = '#5ef2e8';
const TRAIL_N = 6;        // trail samples per ship
const REC_DT = 0.08;      // sim seconds between trail samples
const SPAWN_T = 0.4;      // scale-in duration (s)
const GLOW_MUL = 1.15;    // glow instance colour multiplier (keeps lights under bloom control)
const PAINT_GAIN = 1.6;   // accent paint brightness (faction colour x gain; the shader scales it down)
const PAINT_HEX = ['#3d86e0', '#c8243e', '#e08a2a', '#8a4fe0'];  // accent paint per faction index (player blue)
const NEUTRAL_PAINT = '#8a94a8';
const TI = {};
SHIP_IDS.forEach((t, i) => { TI[t] = i; });

// vertex shades of the hull (multiplied by the per-ship paint colour; 1 = painted plate, lower = bare metal)
const PAINTV = 1.0, LIGHT = 0.86, MID = 0.7, DARKV = 0.48;   // lead (wow critic): bare metal was near-black

/* ======================= models (lead, ship rework 2026-12-02: see shipModels.js) =======================
 * One model per (class, faction style): 4 classes x 4 styles. Model index mi = TI[type] * NSTYLE + style. */
const NSTYLE = STYLE_IDS.length;
const styleOf = (owner) => (owner >= 0 && owner < NSTYLE ? owner : 0);
const MODEL_LIST = [];
function modelAt(mi) {
  let md = MODEL_LIST[mi];
  if (!md) {
    const type = SHIP_IDS[Math.floor(mi / NSTYLE)];
    // the Swarm's machines look the same for every style: build once, share
    md = MODEL_LIST[mi] = (SHIPS[type].swarm || SHIPS[type].arch) && mi % NSTYLE ? modelAt(mi - (mi % NSTYLE)) : buildModel(type, mi % NSTYLE);
  }
  return md;
}
const modelIndex = (type, owner) => TI[type] * NSTYLE + styleOf(owner);
const NMODEL = SHIP_IDS.length * NSTYLE;

const MERGED = {};
/** Merged hull + glow geometry (vertex colours: hull shade x player paint, glow cyan) for HUD/menu previews. Shared: do not dispose. */
export function shipGeometry(type, style = 0) {
  const key = type + ':' + style;
  if (!MERGED[key]) {
    const md = modelAt(TI[type] * NSTYLE + style);
    const hull = md.hull.clone();
    if (hull.attributes.aHit) hull.deleteAttribute('aHit');
    const nv = hull.attributes.nvs;
    const pc = new THREE.Color(PAINT_HEX[style] || PAINT_HEX[0]);
    const col = new Float32Array(nv.count * 3);
    for (let i = 0; i < nv.count; i++) {
      const sh = nv.getX(i), acc = sh >= 0.97;
      col[i * 3] = acc ? pc.r : 0.62 * sh; col[i * 3 + 1] = acc ? pc.g : 0.66 * sh; col[i * 3 + 2] = acc ? pc.b : 0.72 * sh;
    }
    hull.deleteAttribute('nvs');
    hull.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const glow = md.glow.clone();
    const gc = glow.attributes.color;
    const cy = new THREE.Color(CYAN);
    for (let i = 0; i < gc.count; i++) gc.setXYZ(i, gc.getX(i) * cy.r * 1.2, gc.getY(i) * cy.g * 1.2, gc.getZ(i) * cy.b * 1.2);
    MERGED[key] = mergeGeometries([hull, glow], false);
  }
  return MERGED[key];
}

/* ======================= shared small resources ======================= */
const FC = new Map();   // owner -> { base, mul, paint }
function factionCols(owner) {
  let f = FC.get(owner);
  if (!f) {
    const hex = owner === SWARM.id ? SWARM.color : owner >= 0 && FACTIONS[owner] ? FACTIONS[owner].color : NEUTRAL.color;
    const base = new THREE.Color(hex);
    const ph = owner === SWARM.id ? SWARM.paint : owner >= 0 && owner < PAINT_HEX.length ? PAINT_HEX[owner] : NEUTRAL_PAINT;
    f = {
      base,
      mul: base.clone().multiplyScalar(GLOW_MUL),
      paint: new THREE.Color(ph).multiplyScalar(PAINT_GAIN),
    };
    FC.set(owner, f);
  }
  return f;
}

/** Deterministic hash in [0,1) from a number (per-ship variation without allocation). */
function hsh(n) { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }

const RING_GEO = new THREE.RingGeometry(0.9, 1, 48).rotateX(-PI / 2);
const BAR_GEO = new THREE.PlaneGeometry(1, 1);
// engine flame: cone with its base at the nozzle (origin) and its tip at local x = -1 (stretched by instance scale)
const FLAME_GEO = new THREE.CylinderGeometry(0, 1, 1, 14, 1, true).translate(0, 0.5, 0).rotateZ(PI / 2);
// volumetric plume: two crossed quads along -X from the nozzle (x in [-1, 0], y/z in [-0.5, 0.5]), scaled per instance
const PLUME_GEO = mergeGeometries([
  new THREE.PlaneGeometry(1, 1).translate(-0.5, 0, 0),
  new THREE.PlaneGeometry(1, 1).translate(-0.5, 0, 0).rotateX(PI / 2),
], false);
// rank chevron: a V pointing up, billboard, origin at its centre
const CHEV_GEO = new THREE.ShapeGeometry(new THREE.Shape([
  new THREE.Vector2(-1, -0.2), new THREE.Vector2(0, 0.8), new THREE.Vector2(1, -0.2),
  new THREE.Vector2(1, 0.15), new THREE.Vector2(0, 1.15), new THREE.Vector2(-1, 0.15),
]));
const RING_BILL_GEO = new THREE.RingGeometry(0.9, 1, 48);
// side markers (audit 2026-12-03): constant screen size when zoomed out; the player's ships a diamond, the others a
// downward triangle (shape as well as colour). Origin at the bottom tip, so the marker sits just above the ship.
const MARK_MINE_GEO = new THREE.ShapeGeometry(new THREE.Shape([
  new THREE.Vector2(0, 0), new THREE.Vector2(0.8, 0.85), new THREE.Vector2(0, 1.7), new THREE.Vector2(-0.8, 0.85),
]));
const MARK_FOE_GEO = new THREE.ShapeGeometry(new THREE.Shape([
  new THREE.Vector2(0, 0), new THREE.Vector2(0.74, 1.22), new THREE.Vector2(-0.74, 1.22),
]));
const MARK_K = 1.45;   // the dark outline drawn behind each marker, relative size
// group count next to a merged marker: an atlas of "2" ... "15", "15+" (4 x 4 cells), sampled per instance
const LABEL_GEO = new THREE.PlaneGeometry(1, 1);
function makeCountAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.font = 'bold 40px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = 'rgba(2,6,12,0.9)'; g.fillStyle = '#fff';
  for (let i = 0; i < 15; i++) {
    const t = i < 14 ? String(i + 2) : '15+', x = (i % 4) * 64 + 6, y = Math.floor(i / 4) * 64 + 32;
    const tw = Math.min(56, g.measureText(t).width);
    g.fillStyle = 'rgba(2,6,12,0.82)';
    g.beginPath(); g.roundRect(x - 4, y - 22, tw + 8, 44, 8); g.fill();
    g.fillStyle = '#fff';
    g.strokeText(t, x, y); g.fillText(t, x, y);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const NAV_COL = [new THREE.Color(1, 0.12, 0.1), new THREE.Color(0.2, 1, 0.35), new THREE.Color(1, 1, 1)];  // port, starboard, top
// plume length at full speed, in ship lengths (fighters: 2.5 x their length; capitals: 1 x)
const PLUME_FULL = { guardian: 1.4, swarmer: 2.2, weaver: 1.2, nest: 0, fighter: 2.5, interceptor: 2.2, bomber: 1.6, cruiser: 1.0, frigate: 1.1, destroyer: 1.0, dreadnought: 0.8 };

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Instanced mesh with geometric growth (x2). Recreated on grow; matrices rewritten every frame. */
class Inst {
  constructor(parent, geo, mat, withColor, layer = 0, withHit = false) {
    this.parent = parent; this.geo = geo; this.mat = mat; this.withColor = withColor; this.layer = layer; this.withHit = withHit; this.hit = null;
    this.mesh = null; this.cap = 0; this.n = 0;
  }
  reserve(n) {
    if (this.mesh && n <= this.cap) return;
    let c = Math.max(128, this.cap * 2);
    while (c < n) c *= 2;
    if (this.mesh) { this.parent.remove(this.mesh); this.mesh.dispose(); }
    const m = new THREE.InstancedMesh(this.geo, this.mat, c);
    m.frustumCulled = false;
    m.count = 0;
    m.visible = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (this.layer) m.layers.enable(this.layer);
    if (this.withColor) {
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(c * 3), 3);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    if (this.withHit) {   // impact pass: (flash, shield, local shot dir x, z) per instance
      this.hit = new THREE.InstancedBufferAttribute(new Float32Array(c * 4), 4);
      this.hit.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute('aHit', this.hit);
    }
    this.parent.add(m);
    this.mesh = m; this.cap = c;
  }
  begin() { this.n = 0; }
  push(mat, col, h0 = 0, h1 = 0, h2 = 0, h3 = 0) {
    const i = this.n++;
    this.mesh.setMatrixAt(i, mat);
    if (col) this.mesh.setColorAt(i, col);
    if (this.hit) { const a = this.hit.array; a[i * 4] = h0; a[i * 4 + 1] = h1; a[i * 4 + 2] = h2; a[i * 4 + 3] = h3; }
  }
  end() {
    const m = this.mesh;
    m.count = this.n;
    m.visible = this.n > 0;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    if (this.hit) this.hit.needsUpdate = true;
  }
  dispose() {
    if (this.mesh) { this.parent.remove(this.mesh); this.mesh.dispose(); this.mesh = null; }
    this.cap = 0;
  }
}

/* ======================= hull material (lead, wow critic round 1) =======================
 * Lit steel instead of black boxes: PBR metal with a neutral studio environment for reflections (without an env map
 * metals render black), a steel base mixed with the faction paint, and procedural detail computed in object space:
 * panel seams, per-panel tone/roughness variation, grime toward the bottom, and rows of lit windows on hull sides.
 * Object space = the instanced geometry's local coordinates, so the pattern sticks to each ship as it moves. */
let ENV_TEX = null;
/**
 * Graphics pass (critic: "painted plastic, no reflections"): a space studio instead of the grey RoomEnvironment —
 * near-black sky, a bright warm horizon band (reads as a polished edge highlight from any heading), a cool rim strip
 * below, two hot softboxes and a dim bluish floor so metal stays readable on the shadow side. ?env=room = old look.
 */
function spaceEnvScene() {
  const sc = new THREE.Scene();
  // metal pass (audit: "matte plastic, no reflections"): high contrast — metal reads as metal when its reflections
  // are mostly dark with a few sharp bright strips, not an even grey
  sc.background = new THREE.Color(0.1, 0.108, 0.125);   // round 2: dark but not black (hulls vanished on the dark sky)
  const emis = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.BackSide });
  // dim cool floor hemisphere (fill)
  const floor = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), emis(0.07, 0.085, 0.12));
  sc.add(floor);
  // warm horizon band, slightly above the horizon
  const band = new THREE.Mesh(new THREE.CylinderGeometry(48, 48, 2.2, 64, 1, true), emis(3.0, 2.6, 2.1));
  band.position.y = 4; sc.add(band);
  // cool rim strip below the horizon
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(48, 48, 1.6, 64, 1, true), emis(0.35, 0.6, 1.0));
  rim.position.y = -6; sc.add(rim);
  // two hot softboxes (key highlights)
  const box = (x, y, z, w, h, r, g, b) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m);
  };
  box(-30, 26, 18, 16, 9, 3.4, 3.1, 2.7);
  box(28, 14, -26, 10, 6, 1.5, 1.8, 2.3);
  // overhead light strips (hangar ceiling): from the RTS camera, the decks reflect the sky above — sharp streaks there
  const strip = (a, el, len, r, g, b) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.9), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) }));
    const R = 40, ce = Math.cos(el);
    m.position.set(Math.cos(a) * R * ce, Math.sin(el) * R, Math.sin(a) * R * ce);
    m.lookAt(0, 0, 0); m.rotateY(Math.PI / 2); sc.add(m);
  };
  strip(0.3, 1.25, 46, 2.1, 2.05, 1.95);
  strip(1.9, 1.0, 40, 1.8, 1.85, 2.0);
  strip(3.4, 0.75, 36, 2.0, 1.8, 1.55);
  strip(4.6, 1.15, 42, 1.55, 1.75, 2.1);
  strip(5.6, 0.55, 30, 1.9, 1.9, 1.8);
  return sc;
}
export function envTexture(renderer) {
  if (ENV_TEX) return ENV_TEX;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new URLSearchParams(location.search).get('env') === 'room';
  ENV_TEX = pmrem.fromScene(room ? new RoomEnvironment() : spaceEnvScene(), 0.02).texture;
  pmrem.dispose();
  return ENV_TEX;
}
/* ======================= baked volumetric AO (lead, lighting pass 2026-12-02) =======================
 * Critic r5 #1: no occlusion in recesses. Per model, at load: voxelize the hull surface (~88 cells along the longest
 * axis), flood-fill the outside, blur the solid field at two radii (2 and 6 cells) and store it as an RG 3D texture.
 * The fragment shader samples it just off the surface: high solid density around a point = a recess = darker. */
const AO_RES = 88;
function blurAxis(src, dst, nx, ny, nz, r, axis) {
  const n = [nx, ny, nz][axis], st = [1, nx, nx * ny][axis], inv = 1 / (2 * r + 1);
  const [ua, ub, na, nb] = axis === 0 ? [nx, nx * ny, ny, nz] : axis === 1 ? [1, nx * ny, nx, nz] : [1, nx, nx, ny];
  for (let b = 0; b < nb; b++) for (let a = 0; a < na; a++) {
    const o = a * ua + b * ub;
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[o + Math.min(n - 1, Math.max(0, k)) * st];
    for (let i = 0; i < n; i++) {
      dst[o + i * st] = s * inv;
      s += src[o + Math.min(n - 1, i + r + 1) * st] - src[o + Math.max(0, i - r) * st];
    }
  }
}
function bakeAO(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox, ext = new THREE.Vector3().subVectors(bb.max, bb.min);
  const cell = Math.max(ext.x, ext.y, ext.z) / AO_RES, pad = cell * 7;
  const mn = bb.min.clone().subScalar(pad);
  const nx = Math.ceil((ext.x + 2 * pad) / cell) + 1, ny = Math.ceil((ext.y + 2 * pad) / cell) + 1, nz = Math.ceil((ext.z + 2 * pad) / cell) + 1;
  const N = nx * ny * nz, surf = new Uint8Array(N);
  const P = geo.attributes.position, I = geo.index;
  const tc = I ? I.count / 3 : P.count / 3;
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
  for (let t = 0; t < tc; t++) {
    const ia = I ? I.getX(t * 3) : t * 3, ib = I ? I.getX(t * 3 + 1) : t * 3 + 1, ic = I ? I.getX(t * 3 + 2) : t * 3 + 2;
    va.fromBufferAttribute(P, ia); vb.fromBufferAttribute(P, ib); vc.fromBufferAttribute(P, ic);
    const L = Math.max(va.distanceTo(vb), vb.distanceTo(vc), vc.distanceTo(va));
    const n = Math.max(1, Math.ceil(L / (cell * 0.5)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, v = j / n, w0 = 1 - u - v;
      const x = Math.round((va.x * w0 + vb.x * u + vc.x * v - mn.x) / cell);
      const y = Math.round((va.y * w0 + vb.y * u + vc.y * v - mn.y) / cell);
      const z = Math.round((va.z * w0 + vb.z * u + vc.z * v - mn.z) / cell);
      surf[x + nx * (y + ny * z)] = 1;
    }
  }
  // flood the outside from a padded corner (6-connected; the 26-connected surface layer stops it)
  const out = new Uint8Array(N), stack = new Int32Array(N);
  let sp = 0; stack[sp++] = 0; out[0] = 1;
  while (sp > 0) {
    const c = stack[--sp], x = c % nx, y = ((c - x) / nx) % ny, z = (c - x - y * nx) / (nx * ny);
    const nb = [x > 0 ? c - 1 : -1, x < nx - 1 ? c + 1 : -1, y > 0 ? c - nx : -1, y < ny - 1 ? c + nx : -1, z > 0 ? c - nx * ny : -1, z < nz - 1 ? c + nx * ny : -1];
    for (const k of nb) if (k >= 0 && !out[k] && !surf[k]) { out[k] = 1; stack[sp++] = k; }
  }
  const f = new Float32Array(N), t1 = new Float32Array(N), t2 = new Float32Array(N);
  for (let i = 0; i < N; i++) f[i] = out[i] ? 0 : 1;
  const data = new Uint8Array(N * 2);
  [2, 6].forEach((r, ch) => {
    blurAxis(f, t1, nx, ny, nz, r, 0); blurAxis(t1, t2, nx, ny, nz, r, 1); blurAxis(t2, t1, nx, ny, nz, r, 2);
    for (let i = 0; i < N; i++) data[i * 2 + ch] = Math.round(t1[i] * 255);
  });
  const tex = new THREE.Data3DTexture(data, nx, ny, nz);
  tex.format = THREE.RGFormat; tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
  return {
    tex, off: cell * 2.5,
    scale: new THREE.Vector3(1 / (cell * nx), 1 / (cell * ny), 1 / (cell * nz)),
    bias: new THREE.Vector3(0.5 / nx - mn.x / (cell * nx), 0.5 / ny - mn.y / (cell * ny), 0.5 / nz - mn.z / (cell * nz)),
  };
}

/* shared sun key light + shadow uniforms: one set for ships and planet buildings (ship views fill them each frame) */
export const SHADOW_LAYER = 7;
const SH_LAYER = SHADOW_LAYER, SH_RES = 2048;
const KEY_EL = ((RENDER.shipKeyElev ?? 35) * PI) / 180;
const SHU_ALL = {
  uShM: { value: new THREE.Matrix4() }, uShMap: { value: null }, uShOn: { value: 0 },
  uShTex: { value: 1 / SH_RES }, uShBias: { value: 0.0003 }, uShOff: { value: 0.5 },
  uShL: { value: new THREE.Vector3(-1, 0, 0) }, uKeyCol: { value: new THREE.Color(1, 1, 1).multiplyScalar(3.2) },
  uKeyCS: { value: new THREE.Vector2(Math.cos(KEY_EL), Math.sin(KEY_EL)) },
  uRim: { value: new THREE.Color(0.12, 0.16, 0.26) },
};

/** Faction accent paint used by hulls (owner -1 = neutral grey). */
export function paintColor(owner, out = new THREE.Color()) {
  const ph = owner === SWARM.id ? SWARM.paint : owner >= 0 && owner < PAINT_HEX.length ? PAINT_HEX[owner] : NEUTRAL_PAINT;
  return out.set(ph).multiplyScalar(PAINT_GAIN);
}

/* planet buildings (lighting pass): same steel material as the hulls, own baked AO per model, faction paint per owner;
 * NV_GROUND = the sun's direct light also fades out on the planet's night side (local +Y = surface normal). */
const GROUND_AO = new WeakMap(), GROUND_MAT = new Map();
export function groundMaterial(ctx, geo, owner) {
  let ao = GROUND_AO.get(geo);
  if (ao === undefined) { ao = FEATURES.shipAO ? bakeAO(geo) : null; GROUND_AO.set(geo, ao); }
  const key = geo.uuid + ':' + owner;
  let m = GROUND_MAT.get(key);
  if (!m) { m = makeHullMaterial(ctx, ao, SHU_ALL, true); paintColor(owner, m.color); GROUND_MAT.set(key, m); }
  return m;
}

/** Hull material for one model. ao = bakeAO() result or null; SHU = shared sun-shadow uniforms; ground = planet building. */
function makeHullMaterial(ctx, ao = null, SHU = null, ground = false) {
  // ship rework (2026-12-02): neutral steel hull lightly tinted toward the faction, faction colour only on accent parts
  // (nvs.x >= 0.97); staggered plating with bumped seams and per-plate normal tilt (reflections vary plate to plate);
  // contact AO from nvs.y; sparse window rows on hull sides (nvs.z); detail fades out with distance (no shimmer).
  // geometry pass: smooth (crease) normals on ships; the ground structures keep flat facets
  const mat = new THREE.MeshStandardMaterial({ vertexColors: false, flatShading: !!ground, metalness: 0.6, roughness: 0.42 });
  try { mat.envMap = envTexture(ctx.renderer); mat.envMapIntensity = 1.5; } catch (e) { console.warn('[ships] env map', e); }
  const U = {
    uAo: { value: ao ? ao.tex : null }, uAoOn: { value: ao && FEATURES.shipAO ? 1 : 0 },
    uAoScale: { value: ao ? ao.scale : new THREE.Vector3() }, uAoBias: { value: ao ? ao.bias : new THREE.Vector3() },
    uAoOff: { value: ao ? ao.off : 0 }, uDbg: { value: RENDER.hullDebug || 0 },
    uShM: SHU ? SHU.uShM : { value: new THREE.Matrix4() }, uShMap: SHU ? SHU.uShMap : { value: null },
    uShOn: SHU ? SHU.uShOn : { value: 0 }, uShTex: SHU ? SHU.uShTex : { value: 0 },
    uShBias: SHU ? SHU.uShBias : { value: 0 }, uShOff: SHU ? SHU.uShOff : { value: 0 },
    uShL: SHU ? SHU.uShL : { value: new THREE.Vector3(-1, 0, 0) },
    uKeyCol: SHU ? SHU.uKeyCol : { value: new THREE.Color(1, 1, 1) },
    uKeyCS: SHU ? SHU.uKeyCS : { value: new THREE.Vector2(1, 0) },
    uSteelK: { value: 1 },
    uBand: { value: -1 },   // paint-band pattern = faction style (0-3); -1 none (the Swarm, ground structures)
    uRim: SHU && SHU.uRim ? SHU.uRim : { value: new THREE.Color(0, 0, 0) },
  };
  mat.userData.U = U;
  if (ground) mat.defines = { NV_GROUND: '' };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 nvs;
attribute vec3 nvu;
attribute vec4 aHit;
varying vec4 vHit;
varying vec3 vNu;
varying vec3 vLP;
varying vec3 vLN;
varying vec4 vNvs;
uniform mat4 uShM;
uniform float uShOff;
varying vec4 vShC;
varying vec3 vWp;
varying vec3 vUp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vLP = position;
vNu = nvu;
vHit = aHit;
vLN = normal;
vNvs = nvs;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  // sun shadow coordinate, pushed along the normal by ~1.5 shadow texels (no acne on flat-shaded faces)
  vec4 nvWp = vec4(transformed, 1.0);
  vec3 nvWn = objectNormal;
  #ifdef USE_INSTANCING
    nvWp = instanceMatrix * nvWp;
    nvWn = mat3(instanceMatrix) * nvWn;
  #endif
  nvWp = modelMatrix * nvWp;
  nvWn = normalize(mat3(modelMatrix) * nvWn);
  vShC = uShM * vec4(nvWp.xyz + nvWn * uShOff, 1.0);
  vWp = nvWp.xyz;
  vUp = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vLP;
varying vec3 vLN;
varying vec4 vNvs;
varying vec4 vShC;
varying vec3 vWp;
varying vec3 vUp;
uniform vec3 uShL, uKeyCol;
uniform vec2 uKeyCS;
vec3 nvLw = vec3(0.0, 1.0, 0.0);
uniform sampler2D uShMap;
uniform float uShOn, uShTex, uShBias;
precision highp sampler3D;
uniform sampler3D uAo;
uniform float uAoOn, uAoOff, uDbg;
uniform vec3 uAoScale, uAoBias;
float nvShadow(){
  vec3 c = vShC.xyz / vShC.w * 0.5 + 0.5;
  if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0 || c.z >= 1.0) return 1.0;
  float s = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++)
    s += step(c.z - uShBias, texture2D(uShMap, c.xy + vec2(float(i), float(j)) * uShTex).r);
  return s / 9.0;
}
float nvHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec2 nvPlanar(){ vec3 a = abs(vLN); return (a.x > a.y && a.x > a.z) ? vLP.zy : ((a.y > a.z) ? vLP.xz : vLP.xy); }
float nvNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(nvHash(i), nvHash(i + vec2(1.0, 0.0)), f.x), mix(nvHash(i + vec2(0.0, 1.0)), nvHash(i + vec2(1.0, 1.0)), f.x), f.y); }
uniform float uSteelK;
uniform float uBand;
varying vec3 vNu;
varying vec4 vHit;
float nvB(float x, float a, float b) { float e = max(fwidth(x), 1e-4) * 0.9; return smoothstep(a - e, a + e, x) * (1.0 - smoothstep(b - e, b + e, x)); }
/** faction paint bands (paint-band pass): large readable areas laid in model space, one pattern per faction style */
float nvBands() {
  if (uBand < -0.5 || vNvs.z > 1.5) return 0.0;
  vec3 n = normalize(vLN);
  float u = vNu.x, h = vNu.y, z = abs(vNu.z);
  float top = smoothstep(0.45, 0.7, n.y), side = smoothstep(0.5, 0.75, abs(n.z));
  float m = 0.0;
  if (uBand < 0.5) {            // Novara: nose ring + dorsal spine
    m = max(nvB(u, 0.79, 0.86), nvB(u, 0.18, 0.76) * top * nvB(z, -1.0, 0.15));
    m = max(m, nvB(u, 0.48, 0.86) * side * nvB(h, 0.4, 0.58));   // and a flank band: the profile stays blue
  } else if (uBand < 1.5) {     // Orion: twin flank stripes + painted nose tip
    m = max(nvB(u, 0.14, 0.82) * side * max(nvB(h, 0.36, 0.45), nvB(h, 0.5, 0.55)), nvB(u, 0.91, 1.01));
    m = max(m, nvB(u, 0.22, 0.8) * top * nvB(z, 0.2, 0.3));          // and twin dorsal stripes (seen from the game camera)
  } else if (uBand < 2.5) {     // Vael: dorsal chevron + tail band
    m = max(nvB(u, 0.3, 0.84) * top * nvB(z, -1.0, (u - 0.3) * 0.75), nvB(u, 0.07, 0.14));
  } else {                      // Nyx: rising flank slash + nose ring
    m = max(nvB(u, 0.15, 0.88) * side * nvB(h - (0.2 + 0.42 * u), -0.13, 0.13), nvB(u, 0.8, 0.88));
    m = max(m, nvB(u, 0.25, 0.95) * top * nvB(z - (0.9 - 1.1 * (u - 0.25)), -0.16, 0.16));   // and a wide slash across the back
    m = max(m, nvB(u, 0.88, 1.01) * top);                                                     // painted bow
  }
  return clamp(m, 0.0, 1.0);
}
uniform vec3 uRim;
vec3 diffuseColorTeam = vec3(1.0);
float nvSeam = 1.0; float nvPanel = 0.5; float nvDet = 1.0; float nvAcc = 0.0; float nvWear = 0.5; vec2 nvCell = vec2(0.0);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColorTeam = diffuseColor.rgb;
{
  vec3 paint = diffuseColor.rgb;                                  // instance colour = faction paint
  float pm = max(max(paint.r, paint.g), paint.b);
  vec3 tint = paint / max(pm, 1e-3);
  // critic r1 #1 (toy materials): darker gunmetal, irregular plate sizes, tonal patches, grime and streaks, worn paint
  vec3 steel = mix(vec3(0.6, 0.62, 0.65), vec3(0.62) * tint, 0.03) * uSteelK;   // paint bands carry the faction: bare steel stays neutral   // metal pass: F0 of steel (was 0.34)   // uSteelK < 1: the Swarm's black chitin
  nvAcc = max(step(0.97, vNvs.x), nvBands());
  vec2 uv = nvPlanar() * vNvs.w;                                  // w = plating density per class
  float grp = nvNoise(uv * vec2(0.16, 0.3) + 31.0);               // large plate groups: other alloy / refits
  steel *= mix(0.8, 1.07, smoothstep(0.2, 0.8, grp));
  // critic r4 (identical tiles): two-level hierarchy — big structural plates (~4 x 2.4 units, staggered) with marked
  // seams, each split into 1-4 x 1-3 sub-plates of varied size whose seams are faint
  vec2 p = uv * vec2(0.24, 0.42);
  float row = floor(p.y);
  p.x += nvHash(vec2(row, 3.7)) * 0.9;
  vec2 c0 = floor(p);
  vec2 f = fract(p);
  float hs = nvHash(c0 + 17.0), hv = nvHash(c0 + 29.0);
  float nx = hs > 0.75 ? 4.0 : (hs > 0.45 ? 3.0 : (hs > 0.2 ? 2.0 : 1.0));
  float ny = hv > 0.66 ? 3.0 : (hv > 0.33 ? 2.0 : 1.0);
  vec2 q = f * vec2(nx, ny);
  nvCell = c0 * 12.0 + floor(q);
  vec2 g = fract(q);
  float eMaj = min(min(f.x, 1.0 - f.x) * 1.8, min(f.y, 1.0 - f.y));
  float eMin = min(min(g.x, 1.0 - g.x) / nx * 1.8, min(g.y, 1.0 - g.y) / ny);
  vec2 fw = fwidth(p);
  nvDet = 1.0 - smoothstep(0.03, 0.14, max(fw.x, fw.y));          // 1 close up, 0 at strategic zoom
  float sMaj = smoothstep(0.0, 0.014 + fw.y, eMaj);
  float sMin = smoothstep(0.0, 0.008 + fw.y, eMin);
  nvSeam = mix(1.0, sMaj * mix(0.86, 1.0, sMin), nvDet);
  nvPanel = nvHash(nvCell);
  float n1 = nvNoise(uv * vec2(0.7, 1.3));                        // grime blotches
  float n2 = nvNoise(vec2(uv.x * 0.25, uv.y * 3.2) + 7.0);        // streaks running fore-aft
  nvWear = n1;
  // plate tone: most plates ±12 %, a few dark-alloy plates, a few bright replacements
  float tone = 1.0 + (nvPanel - 0.5) * 0.1;               // round 2: +-5 % (a +-12 % checkerboard read as camo)
  tone *= mix(1.0, 0.9, step(0.95, nvHash(nvCell + 3.3)));

  vec3 metal = steel * vNvs.x * 1.25 * mix(1.0, tone, 0.35 + 0.65 * nvDet);
  // side readability (audit 2026-12-03): the bare metal leans to the owner's hue — a hint close up, clearly coloured
  // at strategic zoom where the paint bands are a few pixels (luminance kept, so the hull does not darken)
  vec3 tintL = tint / max(dot(tint, vec3(0.299, 0.587, 0.114)), 0.2);
  metal *= mix(vec3(1.0), min(tintL, vec3(2.2)), mix(0.42, 0.1, nvDet) * step(0.9, uSteelK));
  // worn paint: desaturated, darker, chipped to bare metal on noisy edges of the paint
  float lum = dot(paint, vec3(0.299, 0.587, 0.114));
  vec3 pc = mix(vec3(lum), paint, 0.88) * 0.68 * (0.95 + 0.1 * nvPanel);   // paint bands: brighter, saturated faction colour
  float chip = smoothstep(0.86, 0.9, nvNoise(uv * 4.3 + 11.0)) * 0.25 * nvDet;   // critic b1 #1: no camo blotches
  vec3 col = mix(metal, mix(pc, metal, chip * 0.8), nvAcc);
  col *= mix(0.86, 1.03, n1);                                     // critic r6 #2: grime calmer, no camo blotches
  col *= mix(0.9, 1.02, n2);
  if (vNvs.z > 1.5) col = vec3(0.1, 0.13, 0.18);                  // glass (canopies, bridge bands)
  col *= mix(0.72, 1.0, nvSeam);
  col *= vNvs.y;
  diffuseColor.rgb = col;
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
// graphics pass: polished plates (0.3-0.45) with rougher seams, grime and paint — real metal reflections
// metal pass: bare plates 0.18-0.34 (sharp studio streaks), each plate its own finish; paint, seams and grime rougher
// round 4: bare metal 0.36 +-0.08 per plate (broad reflections that cross plates), matte faction paint 0.6
roughnessFactor = clamp(mix(0.3, 0.86, nvAcc) + (nvPanel - 0.5) * 0.1 + (0.5 - nvWear) * 0.08 + (1.0 - nvSeam) * 0.35, 0.26, 1.0);
// round 3 (critic: small ships flash white): far away a facet cannot be a sharp mirror
roughnessFactor = max(roughnessFactor, mix(0.5, 0.18, nvDet));`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = mix(0.85, 0.06, nvAcc);   // round 4: faction paint is a matte dielectric coat that sets the bare metal off   // faction paint: a glossy metallic coat, not plastic
if (vNvs.z > 1.5) { metalnessFactor = 0.95; roughnessFactor = 0.1; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  // bump: seams are recessed grooves, each plate sits at its own slight angle
  // round 2 (critic: "a facet lights up whole or not at all"): each plate is very slightly pillowed, so the sun's
  // glint and the studio strips slide across it as a gradient; seams stay flat (no light edge on every seam)
  vec2 pg = vec2(fract(nvPlanar().x * vNvs.w * 0.24 * 2.0), fract(nvPlanar().y * vNvs.w * 0.42 * 2.0));
  float hgt = 0.0 * (1.0 - pow(abs(pg.x * 2.0 - 1.0), 2.0)) * (1.0 - pow(abs(pg.y * 2.0 - 1.0), 2.0));
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2);
  normal = normalize(abs(det) * normal - grad);
  // critic r2: a strong per-plate tilt made a mirror mosaic; metal pass: a very small one (close up only), so the
  // streaks break at the seams like on real plating
  vec3 nvTilt = vec3(nvHash(nvCell + 1.7), nvHash(nvCell + 5.1), nvHash(nvCell + 9.3)) - 0.5;
  normal = normalize(normal + nvTilt * 0.0);   // round 4 (critic: "crumpled foil"): off — smooth normals do the work
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // team rim light (readability pass): a faint fresnel edge in the owner's faction colour
  // metal pass: pow 3 -> 6 — the rim hugs the true silhouette instead of washing every face seen at an angle
  float nvFr = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 6.0);
  vec3 nvTeam = diffuseColorTeam / max(max(diffuseColorTeam.r, diffuseColorTeam.g), max(diffuseColorTeam.b, 1e-3));
  totalEmissiveRadiance += nvTeam * nvFr * 0.3;
  // close-up pass (critic r2: no back-light): a cool edge light that carves the silhouette out of the dark
  totalEmissiveRadiance += vec3(0.32, 0.5, 0.8) * nvFr * 0.16 * (1.0 - nvAcc * 0.5);
}
if (vHit.x > 0.002 || (vHit.y > 0.002 && vHit.y < 1.5)) {
  // impact pass: the faces turned towards the shot flash (hot orange on the hull, cyan when the shield takes it)
  // localised: a hot spot where the shot lands (model space: the side and end facing the shooter), white core, orange rim
  vec2 ld = vec2(vHit.z, vHit.w);
  float ll = length(ld);
  vec2 dn = ll > 0.1 ? ld / ll : vec2(0.0);
  vec2 cen = vec2(0.5 - 0.32 * dn.x, -0.85 * dn.y);              // (along the length 0..1, lateral -1..1)
  vec2 dd = vec2((vNu.x - cen.x) * 7.0, (vNu.z - cen.y) * 2.2);   // round 2: compact (~5 % core, ~12 % rim)
  float spot = exp(-dot(dd, dd) * 3.0);
  float face = ll > 0.1 ? smoothstep(-0.2, 0.6, dot(normalize(vLN), -vec3(dn.x, 0.0, dn.y))) : 0.6;
  float rimH = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 3.0);
  if (vHit.y > 1.5) {
    float rimS = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 1.8);
    float near = exp(-dot(dd, dd) * 0.5);                                              // round 3: only on the struck side
    totalEmissiveRadiance += vec3(0.35, 0.85, 1.25) * vHit.x * rimS * near * 1.6;
  } else {
    vec3 hc = mix(vec3(1.0, 0.42, 0.12), vec3(1.2, 1.05, 0.85), spot * spot);
    totalEmissiveRadiance += hc * vHit.x * spot * (0.35 + 0.65 * face) * 0.9;
    float scar = exp(-dot(dd, dd) * 14.0);                                            // round 3: a tight scar, not a tinted segment
    totalEmissiveRadiance += mix(vec3(0.9, 0.25, 0.04), vec3(1.2, 0.7, 0.25), scar) * vHit.y * scar * 0.9;
  }
}
if (vNvs.z > 0.5 && vNvs.z < 1.5) {
  vec3 a = abs(vLN);
  if (a.z > 0.75 && a.z > a.y) {                                  // hull sides (ships face +X, sides are ±Z)
    float wy = vLP.y * 3.2 * vNvs.w;
    float rowI = floor(wy);
    float wx = vLP.x * 7.0 * vNvs.w;
    float cellI = floor(wx);
    float lit = step(0.45, nvHash(vec2(rowI, 7.1)))                       // this row is a deck
              * step(0.3, nvHash(vec2(floor(cellI / 12.0), rowI + 1.3)))    // long lit runs with dark gaps
              * step(0.15, nvHash(vec2(cellI, rowI)));                     // a few dark ports
    float fy = fract(wy), fx2 = fract(wx);
    float win = lit * step(0.45, fy) * step(fy, 0.6) * step(0.25, fx2) * step(fx2, 0.7);
    float w = mix(lit * 0.05, win, nvDet);                        // far away: averaged glow, no shimmer
    totalEmissiveRadiance += w * vec3(1.0, 0.84, 0.6) * 1.0;
  }
}`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
{
  // ship key light (lighting pass): the sun's direction lifted above the orbital plane so decks seen from the
  // RTS camera are lit; replaces the in-plane point light's direct term (the only direct light in the scene)
  vec3 toSun = -vWp; toSun.y = 0.0;
  float hl = length(toSun);
  toSun = hl > 1e-3 ? toSun / hl : vec3(-1.0, 0.0, 0.0);
  nvLw = normalize(toSun * uKeyCS.x + vec3(0.0, uKeyCS.y, 0.0));
  IncidentLight nvKey;
  nvKey.direction = normalize((viewMatrix * vec4(nvLw, 0.0)).xyz);
  nvKey.color = uKeyCol;
  nvKey.visible = true;
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0);
  RE_Direct(nvKey, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  #ifdef NV_GROUND
    float nvDay = smoothstep(-0.08, 0.25, dot(normalize(vUp), toSun));   // planet night side: no sun
    reflectedLight.directDiffuse *= nvDay;
    reflectedLight.directSpecular *= nvDay;
  #endif
}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  // lighting pass: the sun (the only direct light) is blocked by ship geometry; baked AO darkens recesses
  // shadow map is aimed at the view centre: fade it out where this fragment's light direction disagrees
  float shf = uShOn > 0.5 ? mix(1.0, nvShadow(), smoothstep(0.96, 0.995, dot(nvLw, uShL))) : 1.0;
  float ao = 1.0;
  reflectedLight.directDiffuse *= shf;
  reflectedLight.directSpecular *= shf * 0.7;   // metal pass: the sun's glint stays below white
  reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.55));   // round 3: no whole facet saturates
  {
    // metal pass: flat facets reflect one env direction each and read as paint; vary the reflection across every
    // face (large dents, plates rolled at slightly different angles) and along the hull (fine fore-aft brushing)
    float big = nvNoise(vLP.xz * 0.16 + vLP.y * 0.27 + 3.0);
    float brush = nvNoise(vec2(vLP.x * 0.3, (vLP.y + vLP.z) * 9.0));
    float nvRef = mix(0.85, 1.1, big) * mix(0.96, 1.03, brush);   // round 4: gentle (was a per-plate mosaic)
    reflectedLight.indirectSpecular *= mix(nvRef, 0.35, nvAcc);   // matte paint: little environment reflection
    reflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(0.62));
  }
  reflectedLight.indirectDiffuse *= 0.55;
  // geometry pass (critic: "a light tint turns the whole hull lilac"): the system's coloured ambient is mostly desaturated on hulls
  reflectedLight.indirectDiffuse = mix(vec3(dot(reflectedLight.indirectDiffuse, vec3(0.299, 0.587, 0.114))), reflectedLight.indirectDiffuse, 0.35);
  {   // round 4 (lilac cast): the system's tinted key and rim light reach bare metal mostly as neutral light
    float kM = 1.0 - nvAcc;
    vec3 ds = reflectedLight.directSpecular, dd = reflectedLight.directDiffuse;
    reflectedLight.directSpecular = mix(ds, vec3(dot(ds, vec3(0.299, 0.587, 0.114))), 0.7 * kM);
    reflectedLight.directDiffuse = mix(dd, vec3(dot(dd, vec3(0.299, 0.587, 0.114))), 0.6 * kM);
  }
  if (uAoOn > 0.5) {
    vec2 a2 = texture(uAo, (vLP + normalize(vLN) * uAoOff) * uAoScale + uAoBias).rg;
    // sample 2.5 cells off the surface: a flat plate reads ~0.2 (r=2) / ~0.38 (r=6) -> no darkening;
    // an inner 90° corner ~0.36 / ~0.62 -> ~0.55; trenches and greeble roots go darker
    ao = (1.0 - clamp((a2.r - 0.24) * 2.0, 0.0, 0.6)) * (1.0 - clamp((a2.g - 0.42) * 1.4, 0.0, 0.4));
    reflectedLight.indirectDiffuse *= ao;
    reflectedLight.indirectSpecular *= ao;
    reflectedLight.directDiffuse *= mix(1.0, ao, 0.35);
  }
  #ifndef NV_GROUND
  // phase 1: cool rim light, hulls detach from the sky (colour follows the system's nebula)
  // round 5: on bare metal the nebula-tinted rim is mostly neutral (metal takes the colour of what it reflects)
  vec3 nvRimC = mix(uRim, vec3(dot(uRim, vec3(0.299, 0.587, 0.114))) * vec3(0.95, 1.0, 1.08), 0.75 * (1.0 - nvAcc));
  reflectedLight.directSpecular += nvRimC * pow(1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), 5.0) * (0.4 + 0.6 * ao);
  #endif
  if (uDbg > 0.5) {   // debug view (showroom ?dbg=1 AO, ?dbg=2 shadow): factor as grey
    reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
    reflectedLight.indirectDiffuse = vec3(uDbg < 1.5 ? ao : shf) * 0.2; totalEmissiveRadiance = vec3(0.0);
  }
}`);
  };
  mat.customProgramCacheKey = () => 'nv-hull-v23';
  return mat;
}

/* ======================= views ======================= */
export function createShipViews(ctx, world) {
  const group = new THREE.Group();
  group.name = 'ships';
  ctx.layers.world.add(group);

  // sun shadows (lighting pass): one ortho depth pass of the ship hulls only (layer SH_LAYER), aimed from the sun
  // (at the origin) at the area the camera looks at, re-aimed past ~2°, texel-snapped so shadows don't crawl.
  const shOn = FEATURES.shipShadows;
  let shRT = null;
  if (shOn) {
    shRT = new THREE.WebGLRenderTarget(SH_RES, SH_RES);
    shRT.depthTexture = new THREE.DepthTexture(SH_RES, SH_RES);
    shRT.depthTexture.type = THREE.UnsignedIntType;
  }
  const shCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2400);
  shCam.layers.set(SH_LAYER);
  const shDepthMat = new THREE.MeshBasicMaterial({ colorWrite: false });
  const SHU = SHU_ALL;
  SHU.uShMap.value = shRT ? shRT.depthTexture : null;
  SHU.uShOn.value = 0;
  let sunL = null;
  ctx.scene.traverse((o) => { if (o.isPointLight && !sunL) sunL = o; });
  function updateKey() {
    if (sunL) SHU.uKeyCol.value.copy(sunL.color).multiplyScalar(sunL.intensity * (sunL.visible ? 1 : 0));
  }
  const shDir = new THREE.Vector3(1, 0, 0), _fw = new THREE.Vector3(), _foc = new THREE.Vector3(), _ld = new THREE.Vector3();
  const _lr = new THREE.Vector3(), _lu = new THREE.Vector3(), _sp = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
  function renderShadow(any) {
    updateKey();
    SHU.uShOn.value = 0;
    if (!shRT || !any) return;
    const cam = ctx.camera;
    cam.getWorldDirection(_fw);
    let D = _fw.y < -0.05 ? -cam.position.y / _fw.y : 400;
    D = Math.min(1600, Math.max(15, D));
    _foc.copy(cam.position).addScaledVector(_fw, D);
    const halfW = Math.min(900, Math.max(30, D * 0.95));
    const halfH = Math.max(25, halfW * 0.75);
    // light travel direction: from the sun (origin) toward the focus, descending by the key elevation
    _ld.set(_foc.x, 0, _foc.z);
    if (_ld.lengthSq() < 1) _ld.set(1, 0, 0);
    _ld.normalize().multiplyScalar(Math.cos(KEY_EL));
    _ld.y = -Math.sin(KEY_EL);
    if (shDir.dot(_ld) < 0.9994) shDir.copy(_ld);
    _lr.crossVectors(shDir, UPV);
    if (_lr.lengthSq() < 1e-6) _lr.set(0, 0, 1);
    _lr.normalize();
    _lu.crossVectors(_lr, shDir).normalize();
    const tx = (2 * halfW) / SH_RES, ty = (2 * halfH) / SH_RES;
    const r = Math.round(_foc.dot(_lr) / tx) * tx, u = Math.round(_foc.dot(_lu) / ty) * ty, d = _foc.dot(shDir);
    _sp.copy(_lr).multiplyScalar(r).addScaledVector(_lu, u).addScaledVector(shDir, d - 1200);
    shCam.position.copy(_sp);
    shCam.up.copy(_lu);
    shCam.lookAt(_sp.x + shDir.x, _sp.y + shDir.y, _sp.z + shDir.z);
    shCam.left = -halfW; shCam.right = halfW; shCam.top = halfH; shCam.bottom = -halfH;
    shCam.updateProjectionMatrix();
    shCam.updateMatrixWorld();
    SHU.uShM.value.multiplyMatrices(shCam.projectionMatrix, shCam.matrixWorldInverse);
    SHU.uShL.value.copy(shDir).negate();
    const tex = Math.max(tx, ty);
    SHU.uShOff.value = tex * 1.5;
    SHU.uShBias.value = (tex * 1.0) / (shCam.far - shCam.near);
    const R = ctx.renderer, sc = ctx.scene;
    const prevRT = R.getRenderTarget(), prevOv = sc.overrideMaterial, prevBg = sc.background;
    sc.overrideMaterial = shDepthMat; sc.background = null;
    R.setRenderTarget(shRT);
    R.clear();
    R.render(sc, shCam);
    R.setRenderTarget(prevRT);
    sc.overrideMaterial = prevOv; sc.background = prevBg;
    SHU.uShOn.value = 1;
  }

  // materials: one hull material per model (own baked AO texture, shared program and shadow uniforms)
  const aoCache = new Map();   // shared models (the Swarm) bake their AO once
  const AO = Array.from({ length: NMODEL }, (_, mi) => {
    if (!FEATURES.shipAO) return null;
    const h = modelAt(mi).hull;
    if (!aoCache.has(h)) aoCache.set(h, bakeAO(h));
    return aoCache.get(h);
  });
  const hullMats = AO.map((ao, mi) => {
    const m = makeHullMaterial(ctx, ao, SHU);
    // the Swarm (critic: "gris-vert clair, pas de la chitine noire"): near-black, glossy, strong reflections
    const swarmOrArch = SHIPS[SHIP_IDS[Math.floor(mi / NSTYLE)]].swarm || SHIPS[SHIP_IDS[Math.floor(mi / NSTYLE)]].arch;
    m.userData.U.uBand.value = swarmOrArch ? -1 : mi % NSTYLE;   // paint bands per faction style
    if (SHIPS[SHIP_IDS[Math.floor(mi / NSTYLE)]].swarm) { m.userData.U.uSteelK.value = 0.32; m.roughness = 0.3; m.metalness = 0.3; m.envMapIntensity = 0.7; }   // dark diffuse + sharp highlights (high metalness only mirrored the bright sky)
    return m;
  });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true });
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(CYAN).multiplyScalar(0.7), transparent: true, opacity: 0.55,
    blending: THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const barBgMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false });
  const barFillMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  // engine flame: white-hot core (<= 1.6 before bloom), faction-tinted body, additive
  const flameMat = new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: `
      varying float vT; varying float vR; varying vec3 vCol;
      void main() {
        vT = clamp(-position.x, 0.0, 1.0);
        vR = clamp(length(position.yz), 0.0, 1.0);
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #else
          vCol = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying float vT; varying float vR; varying vec3 vCol;
      void main() {
        float fade = max(0.0, 1.0 - vT);
        float body = fade * fade * (1.0 - vR * vR);
        float core = pow(fade, 3.0) * pow(max(0.0, 1.0 - 1.6 * vR), 2.0);
        vec3 col = vCol * 1.1 * body * 0.9 + vec3(1.0, 0.96, 0.88) * core * 1.5;
        gl_FragColor = vec4(col, 1.0);
      }`,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
  });

  // per-type instanced meshes
  const hulls = [], glows = [];
  const MIS = Array.from({ length: NMODEL }, (_, i) => i);
  for (const mi of MIS) {
    const md = modelAt(mi);
    hulls.push(new Inst(group, md.hull, hullMats[mi], true, SH_LAYER, true));
    glows.push(new Inst(group, md.glow, glowMat, true));
  }
  const ENG_N = MIS.map((mi) => modelAt(mi).eng.length / 4);
  const NAV_N = MIS.map((mi) => modelAt(mi).nav.length / 4);
  const PLUME_LEN = MIS.map((mi) => modelAt(mi).len);
  const PLUME_FULL_TI = MIS.map((mi) => PLUME_FULL[SHIP_IDS[Math.floor(mi / NSTYLE)]] ?? 1.0);
  const flames = new Inst(group, FLAME_GEO, flameMat, true);
  const rings = new Inst(group, RING_GEO, ringMat, false);
  const barBg = new Inst(group, BAR_GEO, barBgMat, true);
  const barFill = new Inst(group, BAR_GEO, barFillMat, true);

  // trails (additive Points)
  const tex = makeGlowTexture();

  // volumetric engine plume: soft falloff along length and width, white-blue core at the nozzle fading to the faction
  // colour, flicker noise. Instance colour = faction colour x intensity; the output is clamped at 1.6 (no white blobs).
  const plumeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying float vU; varying float vC; varying vec3 vCol; varying float vSeed;
      void main() {
        vU = clamp(-position.x, 0.0, 1.0);                                   // 0 at the nozzle, 1 at the tip
        vC = clamp(2.0 * max(abs(position.y), abs(position.z)), 0.0, 1.0);  // 0 on the axis, 1 at the edge
        vec3 ip = instanceMatrix[3].xyz;
        vSeed = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453);
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #else
          vCol = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      varying float vU; varying float vC; varying vec3 vCol; varying float vSeed;
      void main() {
        float along = 1.0 - vU;
        float fall = max(0.0, 1.0 - vC * vC);
        float n = 0.5 + 0.5 * sin(uTime * 41.0 + vSeed * 31.0 + vU * 9.0) * sin(uTime * 23.0 + vC * 5.0 + vSeed * 17.0);
        float flick = 0.8 + 0.2 * n;
        float body = pow(along, 1.3) * fall * flick;
        float core = pow(along, 5.0) * pow(max(0.0, 1.0 - 1.8 * vC), 2.0);
        float peak = max(max(vCol.r, vCol.g), vCol.b);
        vec3 hot = vec3(0.85, 0.95, 1.0) * min(1.0, peak);
        vec3 c = mix(vCol, hot, smoothstep(0.4, 1.0, along));
        vec3 outc = c * body * 0.9 + hot * core * 1.1;
        gl_FragColor = vec4(min(outc, vec3(1.6)), 1.0);
      }`,
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const plumes = new Inst(group, PLUME_GEO, plumeMat, true);
  // navigation lights: additive glow sprites (billboards), colour per instance
  const navMat = new THREE.MeshBasicMaterial({
    map: tex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const navs = new Inst(group, BAR_GEO, navMat, true);
  // rank chevrons: gold billboards above the ship
  const chevMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.0, 0.78, 0.26).multiplyScalar(1.3), transparent: true, opacity: 0.95,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const chev = new Inst(group, CHEV_GEO, chevMat, false);
  // piloted outline: soft cyan halo + pulsing ring (billboards)
  const haloMat = new THREE.MeshBasicMaterial({
    map: tex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const pHalo = new Inst(group, BAR_GEO, haloMat, true);
  const pRingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide, toneMapped: false,
  });
  const pRing = new Inst(group, RING_BILL_GEO, pRingMat, true);
  // team footprint (readability pass, critic: "can't tell my ships from the enemy's"): a thin flat ring in the
  // owner's faction colour under every ship; selected ships keep the brighter cyan selection ring on top
  const TEAM_RING_GEO = new THREE.RingGeometry(0.93, 1, 40).rotateX(-PI / 2);
  const teamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide, toneMapped: false,
  });
  const teamRings = new Inst(group, TEAM_RING_GEO, teamMat, true);
  const markMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const markBgMat = new THREE.MeshBasicMaterial({ color: 0x02060c, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const markMine = new Inst(group, MARK_MINE_GEO, markMat, true), markFoe = new Inst(group, MARK_FOE_GEO, markMat, true);
  const markMineBg = new Inst(group, MARK_MINE_GEO, markBgMat, false), markFoeBg = new Inst(group, MARK_FOE_GEO, markBgMat, false);
  // drawn last, over everything (strategic icons), outline first
  const markOrder = () => {
    for (const [m, o] of [[markMineBg, 30], [markFoeBg, 30], [markMine, 31], [markFoe, 31], [labels, 32]]) if (m.mesh) m.mesh.renderOrder = o;
  };
  const _cM = new THREE.Color(), _mb = new THREE.Matrix4(), _mp = new THREE.Vector3(), _mv = new THREE.Vector3();
  const countTex = typeof document !== 'undefined' ? makeCountAtlas() : null;
  const labelMat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: countTex } },
    vertexShader: `attribute vec4 aHit; varying vec2 vUv;
void main(){ float c = aHit.x; vUv = (vec2(mod(c, 4.0), 3.0 - floor(c / 4.0)) + uv) / 4.0;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D uTex; varying vec2 vUv;
void main(){ vec4 t = texture2D(uTex, vUv); if (t.a < 0.02) discard; gl_FragColor = vec4(t.rgb, t.a); }`,
    transparent: true, depthTest: false, depthWrite: false,
  });
  const labels = new Inst(group, LABEL_GEO, labelMat, false, 0, true);
  // critic r1 #1: markers that overlap on screen merge into one, with the number of ships next to it
  const marks = [];   // pool of per-ship marker candidates, reused every frame
  let markN = 0;
  const clus = [];
  const MARK_NEAR = 360, MARK_FULL = 640;   // camera distance: markers fade in between these
  const _cT = new THREE.Color();
  const _nm = new THREE.Matrix4(), _cG = new THREE.Color(), _cPl = new THREE.Color();
  const _cN = new THREE.Color(), _cHalo = new THREE.Color();
  const ptMat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: tex }, uScale: { value: 300 } },
    vertexShader: `
      attribute float aSize; attribute vec3 aCol; uniform float uScale; varying vec3 vCol;
      void main() {
        vCol = aCol;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 0.0, 200.0);
      }`,
    fragmentShader: `
      uniform sampler2D uTex; varying vec3 vCol;
      void main() {
        float a = texture2D(uTex, gl_PointCoord).a;
        gl_FragColor = vec4(vCol * a, 1.0);
      }`,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
  });
  const ptGeo = new THREE.BufferGeometry();
  const points = new THREE.Points(ptGeo, ptMat);
  points.frustumCulled = false;
  points.visible = false;
  group.add(points);
  let ptCap = 0, ptN = 0;
  let pPos = new Float32Array(0), pCol = new Float32Array(0), pSize = new Float32Array(0);
  function growPts(n) {
    if (n <= ptCap) return;
    let c = Math.max(4096, ptCap * 2);
    while (c < n) c *= 2;
    const np = new Float32Array(c * 3), nc = new Float32Array(c * 3), ns = new Float32Array(c);
    np.set(pPos); nc.set(pCol); ns.set(pSize);
    pPos = np; pCol = nc; pSize = ns; ptCap = c;
    ptGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
    ptGeo.setAttribute('aCol', new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
    ptGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage));
  }
  growPts(4096);
  function addPt(x, y, z, sz, r, g, b) {
    if (ptN >= ptCap) growPts(ptN + 1);
    const i = ptN++;
    pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
    pCol[i * 3] = r; pCol[i * 3 + 1] = g; pCol[i * 3 + 2] = b;
    pSize[i] = sz;
  }

  // state
  const counts = new Int32Array(NMODEL);
  const state = new Map();            // ship id -> { ref, prevYaw, bank, seen, hist }
  let frame = 0, head = 0, lastRec = -1e9;
  let lastWorld = null;

  // scratch
  const _mm = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  const _p = new THREE.Vector3(), _sv = new THREE.Vector3();
  const _cH = new THREE.Color(), _cP = new THREE.Color(), _cBg = new THREE.Color();
  const _ev = new THREE.Vector3(), _fs = new THREE.Vector3(), _fm = new THREE.Matrix4();
  const camQ = new THREE.Quaternion(), camR = new THREE.Vector3(), camU = new THREE.Vector3();
  const _rv = new THREE.Vector3(), _rp = new THREE.Vector3(), _po = new THREE.Vector3();
  _cBg.setRGB(0.04, 0.06, 0.1);

  function pushBar(cx, cy, cz, W, H, ratio, fill) {
    _p.set(cx, cy, cz); _sv.set(W, H, 1); _mm.compose(_p, camQ, _sv);
    barBg.push(_mm, _cBg);
    const r = Math.max(0.0001, Math.min(1, ratio));
    const off = -(W * (1 - r)) * 0.5;
    _p.set(cx + camR.x * off, cy + camR.y * off, cz + camR.z * off);
    _sv.set(W * r, H * 0.78, 1); _mm.compose(_p, camQ, _sv);
    barFill.push(_mm, fill);
  }

  let rimLook = null;
  /* ---------- wrecks (2026-12-03, player: "ship explosions"): a dying hull breaks in two burning halves ----------
   * Each model's hull is split once across its length (triangles sorted by centroid x). The halves drift apart,
   * tumble, trail fire and smoke from the torn face (fx 'fx:burn'), then blow up ('fx:blast'). Small craft tumble
   * whole for a moment. Scorched paint through the instance colour; they cast shadows like the ships. */
  const WRECK_MAX = 48;
  const wrecks = [];
  const halfCache = new Map();   // mi -> [back, front] geometries
  const wreckInst = new Map();   // mi * 2 + half -> Inst
  function halves(mi) {
    let hv = halfCache.get(mi);
    if (hv) return hv;
    const src = modelAt(mi).hull;
    const g = src.index ? src.toNonIndexed() : src;
    g.computeBoundingBox();
    const bb = g.boundingBox, cut = bb.min.x + (bb.max.x - bb.min.x) * (0.42 + 0.16 * hsh(mi + 0.5));
    const P = g.attributes.position, tri = P.count / 3;
    const side = new Uint8Array(tri);
    let nf = 0;
    for (let t = 0; t < tri; t++) { const cx = (P.getX(t * 3) + P.getX(t * 3 + 1) + P.getX(t * 3 + 2)) / 3; side[t] = cx > cut ? 1 : 0; nf += side[t]; }
    hv = [0, 1].map((h) => {
      const n = (h ? nf : tri - nf) * 3;
      const out = new THREE.BufferGeometry();
      for (const name of Object.keys(g.attributes)) {
        if (name === 'aHit') continue;   // per-instance, not per-vertex
        const a = g.attributes[name], sz = a.itemSize, arr = new a.array.constructor(Math.max(3, n) * sz);
        let o = 0;
        for (let t = 0; t < tri; t++) {
          if (side[t] !== h) continue;
          for (let v = 0; v < 3; v++) for (let c = 0; c < sz; c++) arr[o++] = a.array[(t * 3 + v) * sz + c];
        }
        out.setAttribute(name, new THREE.BufferAttribute(arr, sz, a.normalized));
      }
      out.userData.cut = cut;
      return out;
    });
    if (g !== src) g.dispose();
    halfCache.set(mi, hv);
    return hv;
  }
  const wreckMats = new Map();   // scorched steel: darker, matte
  function wreckMat(mi) {
    let m = wreckMats.get(mi);
    if (!m) { m = makeHullMaterial(ctx, AO[mi], SHU); m.userData.U.uBand.value = hullMats[mi].userData.U.uBand.value; m.userData.U.uSteelK.value = 0.42; m.roughness = 0.8; m.metalness = 0.35; wreckMats.set(mi, m); }
    return m;
  }
  const _wq = new THREE.Quaternion(), _wq2 = new THREE.Quaternion(), _wv = new THREE.Vector3(), _wc = new THREE.Color();
  /** sim 'kill' events -> wrecks */
  function consume(events) {
    for (const e of events) {
      if (e.type === 'hit' && e.shipId != null) {
        const info = state.get(e.shipId);
        const sh = info && info.ref;
        if (!sh || sh.dead) continue;
        const def = SHIPS[sh.type], sz = def ? def.size : 2, pw = Math.min(1, (e.power || 0) * 6);
        if (info.kvx === undefined) { info.kx = info.kz = info.kr = info.kvx = info.kvz = info.kvr = 0; info.hit = 0; }
        info.hit = Math.min(1.6, info.hit + 0.35 + pw * 1.4);
        info.hitSh = e.shield && !e.hull ? 1 : 0;
        if (e.hull) info.burn = Math.min(1, (info.burn || 0) + 0.25 + pw);   // a glowing scar that cools in ~1.5 s
        const d = e.dir || { x: 0, z: 0 }, cy = Math.cos(sh.yaw || 0), sy = Math.sin(sh.yaw || 0);
        info.hdx = d.x * cy + d.z * sy;            // shot direction in the hull's frame (x forward, z lateral)
        info.hdz = -d.x * sy + d.z * cy;
        // jolt: light craft are thrown about, capital ships barely shiver
        const imp = (3 + pw * 22) / Math.sqrt(sz);   // round 3: ~1-2 % of the hull length, capital ships rock too
        info.kvx += d.x * imp; info.kvz += d.z * imp;
        info.kvr += (info.hdz >= 0 ? 1 : -1) * imp * 0.18;
        // heavy hull hits blow chips and a puff of fire out of the side that was struck
        if (e.hull && pw > 0.15) {
          const r = sz * RENDER.shipScale * 0.45;
          bus.emit('fx:chips', { x: sh.pos.x - d.x * r, y: (sh.pos.y || 0) + 0.3 * sz, z: sh.pos.z - d.z * r, s: sz, power: pw, dx: -d.x, dz: -d.z });
        }
        continue;
      }
      if (e.type !== 'kill' || !e.pos || TI[e.victimType] === undefined) continue;
      if (wrecks.length >= WRECK_MAX) continue;
      const def = SHIPS[e.victimType];
      if (!def || def.size >= 12) continue;   // nests and dreadnoughts keep their own death
      const mi = modelIndex(e.victimType, e.victimOwner);
      const big = def.size >= 2.8, yaw = e.yaw || 0;
      const fx = Math.cos(yaw), fz = Math.sin(yaw);
      const v = e.vel || { x: 0, y: 0, z: 0 };
      halves(mi);
      for (let h = 0; h < 2; h++) {
        const dir = h ? 1 : -1;
        const sep = big ? 3 + def.size * 0.9 : 0.6;   // the halves fly clearly apart (drag slows them)
        const ax = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
        const life = big ? (h ? 2.2 : 3.2) + Math.random() * 1.4 + def.size * 0.15 : 0.7 + Math.random() * 0.6;
        wrecks.push({
          mi, h, owner: e.victimOwner, size: def.size, big,
          pos: new THREE.Vector3(e.pos.x, e.pos.y || 0, e.pos.z),
          vel: new THREE.Vector3(v.x * 0.55 + fx * dir * sep, (Math.random() - 0.3) * (big ? 1.2 : 3), v.z * 0.55 + fz * dir * sep),
          q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -yaw, 0, 'YXZ')),
          axis: ax, spin: (big ? 0.5 + Math.random() * 0.7 : 2.5 + Math.random() * 3) * (Math.random() < 0.5 ? -1 : 1) / Math.sqrt(def.size * 0.6),
          t: 0, life, burn: 0,
        });
        if (!big && h === 0) { wrecks[wrecks.length - 1].solo = true; }   // a fighter tumbles whole: its two halves move as one
      }
      if (!big) { const a = wrecks[wrecks.length - 2], b = wrecks[wrecks.length - 1]; b.vel.copy(a.vel); b.spin = a.spin; b.axis = a.axis; b.life = a.life; }
      else {
        // the hull bursts open: fireballs along the length (outside the halves, so they are not hidden inside the hull)
        const L = (modelAt(mi).len || 4) * RENDER.shipScale;
        for (let k = 0; k < 3; k++) {
          const u = (k - 1) * 0.32 * L, up = 0.25 * def.size;
          bus.emit('fx:blast', { x: e.pos.x + fx * u, y: (e.pos.y || 0) + up, z: e.pos.z + fz * u, size: def.size * (k === 1 ? 0.5 : 0.32) });
        }
      }
    }
  }
  function stepWrecks(dt) {
    const used = new Set();
    for (const k of wreckInst.keys()) wreckInst.get(k).begin();
    for (let i = wrecks.length - 1; i >= 0; i--) {
      const r = wrecks[i];
      r.t += dt;
      r.pos.addScaledVector(r.vel, dt);
      r.vel.multiplyScalar(Math.exp(-(r.big ? 0.45 : 0.15) * dt));
      _wq2.setFromAxisAngle(r.axis, r.spin * dt);
      r.q.premultiply(_wq2);
      const sc = RENDER.shipScale;
      const cut = halves(r.mi)[r.h].userData.cut;
      // the torn face, in world space
      _wv.set(cut, 0, 0).multiplyScalar(sc).applyQuaternion(r.q).add(r.pos);
      r.burn -= dt;
      if (r.burn <= 0) {
        r.burn = r.big ? 0.05 + 0.05 * Math.random() : 0.08;
        bus.emit('fx:burn', { x: _wv.x, y: _wv.y, z: _wv.z, s: r.size, heat: 1 - r.t / r.life });
      }
      if (r.t >= r.life) {
        bus.emit('fx:blast', { x: r.big ? _wv.x : r.pos.x, y: r.big ? _wv.y : r.pos.y, z: r.big ? _wv.z : r.pos.z, size: r.big ? r.size * 0.75 : r.size * 0.6 });
        wrecks.splice(i, 1);
        continue;
      }
      const key = r.mi * 2 + r.h;
      let inst = wreckInst.get(key);
      if (!inst) { inst = new Inst(group, halves(r.mi)[r.h], wreckMat(r.mi), true, SH_LAYER); wreckInst.set(key, inst); inst.reserve(WRECK_MAX); inst.begin(); }
      if (!used.has(key)) used.add(key);
      if (inst.n >= inst.cap) continue;
      _sv.set(sc, sc, sc);
      _mm.compose(r.pos, r.q, _sv);
      // scorched: the paint darkens as it burns
      const fc = factionCols(r.owner);
      const k = 0.55 - 0.3 * Math.min(1, r.t / 1.5);
      inst.push(_mm, _wc.copy(fc.paint).multiplyScalar(k));
    }
    for (const inst of wreckInst.values()) inst.end();
  }

  function update(w, dt) {
    if (!w) return;
    if (ctx.look && ctx.look !== rimLook) { rimLook = ctx.look; SHU_ALL.uRim.value.set(ctx.look.a).lerp(new THREE.Color(0.7, 0.8, 1.0), 0.45).multiplyScalar(0.3); }
    const alpha = w.alpha ?? 1;
    const t = w.t;
    frame++;
    if (w !== lastWorld) { state.clear(); lastWorld = w; lastRec = -1e9; wrecks.length = 0; }
    const ships = w.ships;
    const engOn = FEATURES.engineTrails;

    // pass 1: counts and capacity
    counts.fill(0);
    let total = 0, totalEng = 0, totalNav = 0;
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i];
      if (s.dead || s.hid) continue;
      if (TI[s.type] === undefined) continue;
      const ti = modelIndex(s.type, s.owner);
      { counts[ti]++; total++; totalEng += ENG_N[ti]; totalNav += NAV_N[ti]; }
    }
    for (let k = 0; k < NMODEL; k++) {
      hulls[k].reserve(counts[k]); glows[k].reserve(counts[k]);
      hulls[k].begin(); glows[k].begin();
    }
    flames.reserve(engOn ? totalEng : 0); flames.begin();
    plumes.reserve(engOn ? totalEng : 0); plumes.begin();
    navs.reserve(totalNav); navs.begin();
    chev.reserve(total * 3); chev.begin();
    pHalo.reserve(total); pRing.reserve(total); pHalo.begin(); pRing.begin();
    teamRings.reserve(total); teamRings.begin();
    for (const m of [markMine, markFoe, markMineBg, markFoeBg, labels]) { m.reserve(total); m.begin(); }
    markN = 0;
    const vw = (ctx.renderer.domElement.clientWidth || 800);
    markOrder();
    // marker size: ~10 px tall on any screen (a fraction of the view height at the ship's distance)
    const vh = (ctx.renderer.domElement.clientHeight || 400);
    const markF = 2 * Math.tan(((ctx.camera.fov || 50) * PI) / 360) * Math.min(0.03, Math.max(0.014, 10 / vh));
    const cine = typeof document !== 'undefined' && document.body.classList.contains('bcam-on');   // battle camera: no team discs in film shots
    rings.reserve(total); barBg.reserve(total * 2); barFill.reserve(total * 2);
    rings.begin(); barBg.begin(); barFill.begin();

    // trail sampling clock
    const rec = t - lastRec >= REC_DT || t < lastRec;
    if (rec) { head = (head + 1) % TRAIL_N; lastRec = t; }

    // camera basis for billboards
    const cam = ctx.camera;
    camQ.copy(cam.quaternion);
    camR.set(1, 0, 0).applyQuaternion(camQ);
    camU.set(0, 1, 0).applyQuaternion(camQ);
    const viewH = ctx.renderer.domElement.height;
    const uScale = viewH / (2 * Math.tan((cam.fov * PI) / 360));
    ptMat.uniforms.uScale.value = uScale;
    plumeMat.uniforms.uTime.value = t;
    const cp = cam.position;

    ptN = 0;
    const sel = w.selection.ships;

    // pass 2: write instances
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i];
      if (s.dead || s.hid) continue;   // exploration pass: enemy ships out of sight are not drawn
      if (TI[s.type] === undefined) continue;
      const ti = modelIndex(s.type, s.owner);
      const def = SHIPS[s.type];
      const size = def.size;

      let info = state.get(s.id);
      const px = s.ppos.x + (s.pos.x - s.ppos.x) * alpha;
      const py = s.ppos.y + (s.pos.y - s.ppos.y) * alpha;
      const pz = s.ppos.z + (s.pos.z - s.ppos.z) * alpha;
      if (!info || info.ref !== s) {
        info = { ref: s, prevYaw: s.yaw, bank: 0, seen: 0, hist: new Float32Array(TRAIL_N * 3) };
        for (let k = 0; k < TRAIL_N; k++) { info.hist[k * 3] = px; info.hist[k * 3 + 1] = py; info.hist[k * 3 + 2] = pz; }
        state.set(s.id, info);
      }
      info.seen = frame;

      // bank from yaw rate
      let dy = s.yaw - info.prevYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      info.prevYaw = s.yaw;
      const rate = dt > 0 ? dy / dt : 0;
      const target = Math.max(-0.6, Math.min(0.6, rate * 0.25));
      info.bank += (target - info.bank) * Math.min(1, dt * 5);

      if (rec) {
        const o = head * 3;
        info.hist[o] = px; info.hist[o + 1] = py; info.hist[o + 2] = pz;
      }

      // per-ship life: +-5 % scale, slight hue drift on the paint (deterministic per id)
      const h0 = hsh(s.id), h1 = hsh(s.id + 0.37), h2 = hsh(s.id + 0.71), h3 = hsh(s.id + 1.13);
      const vs = 1 + 0.05 * (h0 * 2 - 1);

      // spawn scale-in
      const age = t - (s.bornT ?? -1e9);
      const k01 = age <= 0 ? 0 : age >= SPAWN_T ? 1 : 1 - Math.pow(1 - age / SPAWN_T, 3);
      const sc = Math.max(0.001, k01) * RENDER.shipScale * vs * (s.scale || 1);   // s.scale: mothership x1.5

      // hull + glow instance matrix
      const bob = Math.sin(t * 1.6 + s.id * 0.91) * (0.12 + size * 0.02);
      const py2 = py + bob;
      // impact pass: the hull jolts along the shot and rolls a little, on a damped spring; the hit flash decays fast
      if (info.kvx !== undefined) {
        const k = Math.min(dt, 0.05);
        info.kvx += (-140 * info.kx - 16 * info.kvx) * k; info.kvz += (-140 * info.kz - 16 * info.kvz) * k; info.kvr += (-120 * info.kr - 12 * info.kvr) * k;
        info.kx += info.kvx * k; info.kz += info.kvz * k; info.kr += info.kvr * k;
        info.hit *= Math.exp(-11 * dt);
        info.burn = (info.burn || 0) * Math.exp(-2.0 * dt);
      }
      const kx = info.kx || 0, kz = info.kz || 0, kr = info.kr || 0;
      _q.setFromEuler(_e.set(info.bank + kr, -s.yaw, kr * 0.5, 'YXZ'));
      _p.set(px + kx, py2, pz + kz);
      _sv.set(sc, sc, sc);
      _mm.compose(_p, _q, _sv);
      const fc = factionCols(s.owner);
      _cP.copy(fc.paint);
      _cP.r *= 1 + 0.07 * (h1 * 2 - 1);
      _cP.g *= 1 + 0.07 * (h2 * 2 - 1);
      _cP.b *= 1 + 0.07 * (h3 * 2 - 1);
      const hf0 = info.hit || 0;
      hulls[ti].push(_mm, _cP, hf0 > 0.01 ? Math.min(1.6, hf0) : 0, info.hitSh ? 2 : Math.min(1, info.burn || 0), info.hdx || 0, info.hdz || 0);
      // battle damage: below 60 % hull a ship trails smoke, then fire, from a few points of its hull (close to the camera only)
      const hf = s.hullMax > 0 ? s.hull / s.hullMax : 1;
      if (hf < 0.6 && !s.piloted) {
        const ddx = px - cp.x, ddy = py2 - cp.y, ddz = pz - cp.z;
        if (ddx * ddx + ddy * ddy + ddz * ddz < 650 * 650) {
          info.smk = (info.smk ?? hsh(s.id) * 0.3) - dt;
          if (info.smk <= 0) {
            const dmg = 1 - hf / 0.6;
            info.smk = 0.16 - 0.1 * dmg;
            const L = modelAt(ti).len || 1, pick = (info.smkN = ((info.smkN || 0) + 1) % 3);
            const hp = hsh(s.id * 3.1 + pick);
            _wv.set((hp - 0.5) * L * 0.7, 0.15 * L * hsh(s.id + pick), (hsh(s.id * 1.7 + pick) - 0.5) * L * 0.25).multiplyScalar(sc).applyQuaternion(_q).add(_p);
            bus.emit('fx:burn', { x: _wv.x, y: _wv.y, z: _wv.z, s: size * 1.1, heat: dmg, dmg: true });
          }
        }
      }

      // status: disabled (IEM) ships blink their glow at x0.2 and their engines with it; afterburner or pilot boost
      const disabled = (s.disabledUntil ?? -1e9) > t;
      const gm = disabled ? ((Math.sin(t * 11 + s.id * 1.3) * Math.sin(t * 3.7 + s.id) > -0.1) ? 1 : 0.2) : 1;
      _cG.copy(fc.mul).multiplyScalar(gm);
      glows[ti].push(_mm, _cG);
      let boost = !disabled && !!(s.pilot && s.pilot.boost);
      if (!disabled && s.buffs) {
        for (let b = 0; b < s.buffs.length; b++) {
          const bf = s.buffs[b];
          if (bf.id === 'afterburner' && bf.until > t) { boost = true; break; }
        }
      }

      // navigation lights (all classes since the close-up pass): model-space offsets moved by the hull matrix, 1 Hz blink
      if (NAV_N[ti] > 0) {
        const nav = MODEL_LIST[ti].nav;
        const NS = Math.max(0.6, size * 0.14) * sc;
        for (let k = 0; k < nav.length; k += 4) {
          _ev.set(nav[k], nav[k + 1], nav[k + 2]).applyMatrix4(_mm);
          const ph0 = t + hsh(s.id) + (k >> 2) * 0.33;
          const on = ph0 - Math.floor(ph0) < 0.16;
          _cN.copy(NAV_COL[nav[k + 3]]).multiplyScalar(on ? 1.5 : 0.12);
          _sv.set(NS, NS, 1);
          _nm.compose(_ev, camQ, _sv);
          navs.push(_nm, _cN);
        }
      }

      const vx = s.vel.x, vy = s.vel.y, vz = s.vel.z;
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
      const f = Math.min(1, sp / def.speed);

      if (engOn) {
        // engine flames: cone from each nozzle, length grows with speed (flicker for life)
        const eng = MODEL_LIST[ti].eng;
        for (let e = 0; e < eng.length; e += 4) {
          _ev.set(eng[e], eng[e + 1], eng[e + 2]).applyMatrix4(_mm);
          const er = eng[e + 3] * sc;
          const flick = 0.93 + 0.07 * Math.sin(t * 41 + s.id * 3.1 + e);
          const L = er * (3.4 + 4.6 * f) * flick;   // close-up pass: engines burn visibly at idle too
          _fs.set(L, er * (0.85 + 0.25 * f), er * (0.85 + 0.25 * f));
          _fm.compose(_ev, _q, _fs);
          flames.push(_fm, fc.base);

          // volumetric plume: length ~ speed (idle short, full = PLUME_FULL x hull length), x1.6 when boosting
          const boostK = boost ? 1.6 : 1;
          const pw = er * (2.2 + 0.9 * f) * (boost ? 1.25 : 1);
          const pl = PLUME_LEN[ti] * sc * (0.26 + (PLUME_FULL_TI[ti] - 0.26) * f) * boostK * (0.95 + 0.05 * flick) * (1 + 2.5 * (techMult(w, s.owner, 'speed') - 1));   // propulsion research: longer plumes
          _fs.set(pl, pw, pw);
          _fm.compose(_ev, _q, _fs);
          plumes.push(_fm, _cPl.copy(fc.base).multiplyScalar(boostK * gm));
        }
        if (sp > 2 && !s.piloted) {   // the piloted ship: the plume reads better than a string of trail dots
          for (let k = 0; k < TRAIL_N; k++) {
            const idx = (head - k + TRAIL_N) % TRAIL_N;
            const fade = 1 - k / TRAIL_N;
            addPt(info.hist[idx * 3], info.hist[idx * 3 + 1], info.hist[idx * 3 + 2],
              (size * 0.9 * fade + 0.4) * sc, fc.base.r * 0.7 * fade, fc.base.g * 0.7 * fade, fc.base.b * 0.7 * fade);
          }
        }
      }

      // rank chevrons (veterans): gold billboards stacked above the ship, only when the camera is within 600 units
      const rank = s.rank | 0;
      if (rank > 0 && !cine) {
        const ddx = px - cp.x, ddy = py2 - cp.y, ddz = pz - cp.z;
        if (ddx * ddx + ddy * ddy + ddz * ddz < 220 * 220) {   // readability pass: only close up (was 600)
          const S = Math.max(0.9, size * 0.3) * sc * 0.8;
          const b0 = py2 + size * 0.55 * sc + 2.2;
          const nC = Math.min(3, rank);
          for (let r = 0; r < nC; r++) {
            _p.set(px, b0 + r * S * 1.2, pz);
            _sv.set(S, S, 1);
            _nm.compose(_p, camQ, _sv);
            chev.push(_nm);
          }
        }
      }

      // piloted ship: cyan halo + pulsing outline ring (replaces the selection ring)
      if (s.piloted) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
        const Rh = Math.max(2.5, size * 1.5) * sc;
        _p.set(px, py2, pz);
        // lead: from the chase camera the billboard ring framed the whole screen → faint halo only, no ring
        _sv.set(Rh * 1.1, Rh * 1.1, 1);
        _nm.compose(_p, camQ, _sv);
        pHalo.push(_nm, _cHalo.setRGB(0.3, 1.0, 0.95).multiplyScalar(0.06 + 0.04 * pulse));
      }

      const selected = sel.has(s.id) && !s.piloted;
      if (!selected && !s.piloted && !cine) {
        // start pass: never smaller than ~1 % of the camera distance, so the team colour still reads when zoomed out
        const cdx = px - cp.x, cdy = py2 - cp.y, cdz = pz - cp.z;
        const R = Math.max(Math.max(2.2, size * 1.15) * sc, Math.sqrt(cdx * cdx + cdy * cdy + cdz * cdz) * 0.011);
        _q.identity();
        _p.set(px, py2 - 0.6 - size * 0.2, pz);
        _sv.set(R, 1, R);
        _mm.compose(_p, _q, _sv);
        const mf0 = Math.min(1, Math.max(0, (Math.sqrt(cdx * cdx + cdy * cdy + cdz * cdz) - MARK_NEAR) / (MARK_FULL - MARK_NEAR)));
        // the flat disc fades out as the side marker takes over (far away a disc is a thin, noisy ellipse)
        if (mf0 < 0.99) teamRings.push(_mm, _cT.copy(fc.base).multiplyScalar((s.owner === 0 ? 1.1 : 0.95) * (1 - mf0)));   // critic r2: mine as visible as theirs
      }
      if (!s.piloted && !cine) {
        const cdx = px - cp.x, cdy = py2 - cp.y, cdz = pz - cp.z;
        const dist = Math.sqrt(cdx * cdx + cdy * cdy + cdz * cdz);
        const mf = Math.min(1, Math.max(0, (dist - MARK_NEAR) / (MARK_FULL - MARK_NEAR)));
        if (mf > 0.01) {
          let mk = marks[markN];
          if (!mk) mk = marks[markN] = { p: new THREE.Vector3(), sx: 0, sy: 0, M: 0, wpp: 1, top: 0, owner: 0, sel: false, mf: 0, col: new THREE.Color() };
          markN++;
          mk.M = dist * markF * (0.3 + 0.7 * mf) * (size >= 3.4 ? 1.2 : size < 2 ? 0.85 : 1);   // capital ships a little larger, fighters smaller
          mk.p.set(px, py2, pz);
          mk.top = size * 0.8 * sc;   // critic r1 #2: clear of the hull, not on it
          mk.owner = s.owner; mk.sel = selected; mk.mf = mf; mk.col.copy(fc.base);
          _mv.copy(mk.p).project(cam);
          mk.sx = _mv.x * 0.5 * vw; mk.sy = _mv.y * 0.5 * vh;
          mk.wpp = dist * markF / Math.min(0.03, Math.max(0.014, 10 / vh)) / vh;   // world units per CSS pixel there
        }
      }
      if (selected) {
        const R = Math.max(2.5, size * 1.25) * sc;
        _q.identity();
        _p.set(px, py2 - 0.6 - size * 0.2, pz);
        _sv.set(R, 1, R);
        _mm.compose(_p, _q, _sv);
        rings.push(_mm);
      }

      const hasSh = s.shieldMax > 0;
      const damaged = s.hull < s.hullMax - 0.5 || (hasSh && s.shield < s.shieldMax - 0.5);
      // one thin bar, about the ship's width, only for damaged ships.
      // Fill = (hull + shield) / (hullMax + shieldMax); cyan while shields hold, then green->red with hull.
      if (damaged && !s.piloted && !cine) {   // the piloted ship shows its own bars in the cockpit HUD
        const W = Math.max(2.2, size * 1.05) * sc;
        const H = Math.max(0.35, W * 0.07);
        const hr = Math.max(0, Math.min(1, s.hull / s.hullMax));
        const tot = Math.max(0, Math.min(1, (s.hull + (hasSh ? s.shield : 0)) / (s.hullMax + (hasSh ? s.shieldMax : 0))));
        const cX = px, cY = py2 + size * 0.55 * sc + 1.2, cZ = pz;
        if (hasSh && s.shield > s.shieldMax * 0.05) { if (s.owner === 0) _cH.setRGB(0.3, 1.1, 1.3); else _cH.setRGB(1.15, 1.05, 1.25); }
        else _cH.setRGB(1.3 * (1 - hr) + 0.1, 1.2 * hr + 0.1, 0.12);
        if ((info.hit || 0) > 0.05 && !info.hitSh) { const k = Math.min(1, info.hit * 0.9); _cH.setRGB(_cH.r + (1.7 - _cH.r) * k, _cH.g + (0.3 - _cH.g) * k, _cH.b + (0.2 - _cH.b) * k); }   // impact: red flash
        pushBar(cX, cY, cZ, W, H, tot, _cH);
      }
    }

    // side markers (critic r2): merge per owner on what is drawn — two markers of one side whose icons would touch become
    // one, with the count; groups of opposite sides that would overlap are pushed apart on screen (yours left, theirs right)
    let nc = 0;
    const pxOf = (g) => g.M / g.wpp * 1.75;   // icon height in CSS px (shape ~1.7 tall, outline included)
    for (let i = 0; i < markN; i++) {
      const mk = marks[i];
      let c = null;
      for (let j = 0; j < nc; j++) {
        const g = clus[j];
        if (g.owner !== mk.owner) continue;
        const lim = 0.95 * Math.max(pxOf(g), mk.M / mk.wpp * 1.75);
        if (Math.abs(g.sx - mk.sx) < lim && Math.abs(g.sy - mk.sy) < lim) { c = g; break; }
      }
      if (!c) {
        c = clus[nc] || (clus[nc] = { p: new THREE.Vector3(), sx: 0, sy: 0, top: 0, n: 0, M: 0, wpp: 1, hullTop: 0, owner: 0, sel: false, mf: 0, col: null, ox: 0, oy: 0, dead: false });
        nc++;
        c.p.copy(mk.p); c.sx = mk.sx; c.sy = mk.sy; c.top = mk.sy; c.n = 1; c.M = mk.M; c.wpp = mk.wpp; c.hullTop = mk.top;
        c.owner = mk.owner; c.sel = mk.sel; c.mf = mk.mf; c.col = mk.col; c.ox = 0; c.oy = 0; c.dead = false;
        continue;
      }
      c.n++; c.p.add(mk.p);
      c.sx += (mk.sx - c.sx) / c.n; c.sy += (mk.sy - c.sy) / c.n; c.top = Math.max(c.top, mk.sy);
      c.M = Math.max(c.M, mk.M); c.hullTop = Math.max(c.hullTop, mk.top); c.sel = c.sel || mk.sel; c.mf = Math.max(c.mf, mk.mf);
    }
    // the centres moved as ships joined: merge groups of one side that now touch (two passes are enough in practice)
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < nc; i++) {
      const a = clus[i]; if (a.dead) continue;
      for (let j = i + 1; j < nc; j++) {
        const b = clus[j]; if (b.dead || b.owner !== a.owner) continue;
        const lim = 0.95 * Math.max(pxOf(a), pxOf(b));
        if (Math.abs(a.sx - b.sx) >= lim || Math.abs(a.sy - b.sy) >= lim) continue;
        const n = a.n + b.n;
        a.sx = (a.sx * a.n + b.sx * b.n) / n; a.sy = (a.sy * a.n + b.sy * b.n) / n; a.top = Math.max(a.top, b.top);
        a.p.add(b.p); a.n = n; a.M = Math.max(a.M, b.M); a.hullTop = Math.max(a.hullTop, b.hullTop);
        a.sel = a.sel || b.sel; a.mf = Math.max(a.mf, b.mf); b.dead = true;
      }
    }
    // opposite sides: push apart horizontally until the icons (and the count beside them) no longer overlap
    for (let i = 0; i < nc; i++) {
      const a = clus[i]; if (a.dead) continue;
      for (let j = i + 1; j < nc; j++) {
        const b = clus[j]; if (b.dead || b.owner === a.owner) continue;
        const ha = pxOf(a), hb = pxOf(b);
        const ya = a.top + ha * 0.5, yb = b.top + hb * 0.5;
        if (Math.abs(ya - yb) > (ha + hb) * 0.55) continue;
        const need = (ha + hb) * 0.5 + (a.n > 1 || b.n > 1 ? 18 : 4), d = (b.sx + b.ox) - (a.sx + a.ox);
        if (Math.abs(d) >= need) continue;
        const side = d !== 0 ? Math.sign(d) : (a.owner === 0 ? 1 : -1), push = (need - Math.abs(d)) * 0.5;
        a.ox -= side * push; b.ox += side * push;
      }
    }
    for (let j = 0; j < nc; j++) {
      const c = clus[j];
      if (c.dead) continue;
      const M = c.M * (c.n > 1 ? 1.12 : 1), mine = c.owner === 0;
      // above the topmost ship of the group (critic r2 #4), clear of its hull
      _mp.copy(c.p).multiplyScalar(1 / c.n)
        .addScaledVector(camU, (c.top - c.sy) * c.wpp + c.hullTop + M * 0.3)
        .addScaledVector(camR, c.ox * c.wpp);
      _sv.set(M, M, 1);
      _nm.compose(_mp, camQ, _sv);
      _p.copy(_mp).addScaledVector(camU, -M * (MARK_K - 1) * 0.55);
      _sv.set(M * MARK_K, M * MARK_K, 1);
      _mb.compose(_p, camQ, _sv);
      // critic r1 #4: full colour (the fade is in the size), the dark outline always behind it
      if (c.sel) _cM.setRGB(0.95, 1.0, 1.0);
      else _cM.copy(c.col).multiplyScalar(mine ? 1.0 : 0.95);
      (mine ? markMineBg : markFoeBg).push(_mb);
      (mine ? markMine : markFoe).push(_nm, _cM);
      if (c.n > 1 && c.mf > 0.5) {   // the count only once the marker is full size (smaller, it cannot be read)
        _p.copy(_mp).addScaledVector(camU, M * 0.8).addScaledVector(camR, M * 1.55);
        _sv.set(M * 1.5, M * 1.5, 1);
        _mb.compose(_p, camQ, _sv);
        labels.push(_mb, null, Math.min(c.n, 16) - 2);
      }
    }

    // flush
    for (let k = 0; k < NMODEL; k++) { hulls[k].end(); glows[k].end(); }
    stepWrecks(dt);
    renderShadow(total > 0 || wrecks.length > 0);
    flames.end();
    plumes.end(); navs.end(); chev.end(); pHalo.end(); pRing.end(); teamRings.end();
    markMine.end(); markFoe.end(); markMineBg.end(); markFoeBg.end(); labels.end();
    rings.end(); barBg.end(); barFill.end();
    if (engOn && ptN > 0) {
      ptGeo.setDrawRange(0, ptN);
      ptGeo.attributes.position.needsUpdate = true;
      ptGeo.attributes.aCol.needsUpdate = true;
      ptGeo.attributes.aSize.needsUpdate = true;
      points.visible = true;
    } else {
      points.visible = false;
    }

    // forget ships that disappeared
    for (const [id, info] of state) if (info.seen !== frame) state.delete(id);
  }

  /** Ray pick: closest ship (interpolated position) whose pick sphere the ray hits. Returns id or null. */
  function pick(raycaster) {
    if (!lastWorld || !raycaster) return null;
    const ray = raycaster.ray;
    const alpha = lastWorld.alpha ?? 1;
    let best = null, bestT = Infinity;
    for (const s of lastWorld.ships) {
      if (s.dead || s.hid) continue;
      _rp.set(
        s.ppos.x + (s.pos.x - s.ppos.x) * alpha,
        s.ppos.y + (s.pos.y - s.ppos.y) * alpha,
        s.ppos.z + (s.pos.z - s.ppos.z) * alpha,
      );
      const r = Math.max(6, SHIPS[s.type].size * 2.2);
      if (ray.distanceSqToPoint(_rp) > r * r) continue;
      const tt = _rv.subVectors(_rp, ray.origin).dot(ray.direction);
      if (tt >= 0 && tt < bestT) { bestT = tt; best = s.id; }
    }
    return best;
  }

  /** Interpolated position of a ship. Returns a SHARED scratch Vector3 (copy it if kept), or null. */
  function positionOf(id) {
    if (!lastWorld) return null;
    const s = lastWorld.shipsById.get(id);
    if (!s || s.dead) return null;
    const alpha = lastWorld.alpha ?? 1;
    return _po.set(
      s.ppos.x + (s.pos.x - s.ppos.x) * alpha,
      s.ppos.y + (s.pos.y - s.ppos.y) * alpha,
      s.ppos.z + (s.pos.z - s.ppos.z) * alpha,
    );
  }

  function dispose() {
    for (const i of wreckInst.values()) i.dispose();
    for (const m of wreckMats.values()) m.dispose();
    for (const hv of halfCache.values()) for (const g of hv) g.dispose();
    wrecks.length = 0;
    for (const i of hulls) i.dispose();
    for (const i of glows) i.dispose();
    flames.dispose(); rings.dispose(); barBg.dispose(); barFill.dispose();
    plumes.dispose(); navs.dispose(); chev.dispose(); pHalo.dispose(); pRing.dispose(); teamRings.dispose(); teamMat.dispose(); TEAM_RING_GEO.dispose();
    markMine.dispose(); markFoe.dispose(); markMineBg.dispose(); markFoeBg.dispose(); markMat.dispose(); markBgMat.dispose(); labels.dispose(); labelMat.dispose(); if (countTex) countTex.dispose();
    plumeMat.dispose(); navMat.dispose(); chevMat.dispose(); haloMat.dispose(); pRingMat.dispose();
    ctx.layers.world.remove(group);
    ptGeo.dispose();
    ptMat.dispose();
    tex.dispose();
    for (const m of hullMats) m.dispose();
    for (const a of AO) if (a) a.tex.dispose();
    if (shRT) { shRT.depthTexture.dispose(); shRT.dispose(); }
    shDepthMat.dispose();
    flameMat.dispose(); glowMat.dispose(); ringMat.dispose(); barBgMat.dispose(); barFillMat.dispose();
    state.clear();
    lastWorld = null;
  }

  return { update, dispose, pick, positionOf, consume };
}
