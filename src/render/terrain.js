// NOVARA 3D — ground terrain of a planet surface (2026-12-03). Replaces the stack of hex prisms with one continuous,
// faceted landscape: flat building pads on the hex tiles that blend into each other, beaches, rocky shores, real
// mountains on rock tiles (snow caps on temperate / ice worlds), lagoons on water tiles, an underwater shelf. Also:
// a shader sea (depth colour from a baked depth map, shoreline foam, sun glints, fresnel to the sky; sand / ice / lava /
// cloud variants), instanced vegetation and rocks per planet type (one draw call per kind, hidden per tile when a
// building stands there), small horizon islets, and helpers to drape hex outlines on the ground.
import * as THREE from 'three';
import { rng } from '../core/util.js';

const SQ3 = Math.sqrt(3);
export const SEA_Y = -0.55;
const DEPTH_MAX = 8;          // depth map range (world units)

/* ---------- noise (seeded value noise + fbm) ---------- */
function makeNoise(seed) {
  const P = new Uint8Array(512), r = rng(seed >>> 0);
  for (let i = 0; i < 256; i++) P[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = P[i]; P[i] = P[j]; P[j] = t; }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const g = (x, z) => P[(P[x & 255] + z) & 511] / 255;
  const n2 = (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
    const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    const a = g(xi, zi), b = g(xi + 1, zi), c = g(xi, zi + 1), d = g(xi + 1, zi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;   // 0..1
  };
  const fbm = (x, z, o = 4) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * n2(x * f, z * f); n += a; a *= 0.5; f *= 2.03; } return s / n; };
  const ridge = (x, z) => { let s = 0, a = 0.55, f = 1; for (let i = 0; i < 4; i++) { s += a * (1 - Math.abs(2 * n2(x * f + 17.3 * i, z * f) - 1)); a *= 0.5; f *= 2.1; } return s / 1.0; };
  return { n2, fbm, ridge };
}

function hexRound(fq, fr) {
  const x = fq, z = fr, y = -x - z;
  let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
  const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz; else if (dy > dz) ry = -rx - rz; else rz = -rx - ry;
  return [rx, rz];
}
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* per planet type: beach, seabed, snow line, vegetation */
const GROUND = {
  terran: { sand: 0xd8c690, bed: 0x6d8c78, snow: 6.2, flora: ['conifer', 'broad', 'conifer', 'bush'], rock: 0x7a7266 },
  ocean: { sand: 0xe6d49c, bed: 0x86b0a0, snow: 99, flora: ['palm', 'broad', 'palm', 'bush'], rock: 0x80786e },
  desert: { sand: 0xe9c48a, bed: 0xc49a62, snow: 99, flora: ['cactus', 'boulder', 'boulder', 'shrubDry'], rock: 0xa8683a },
  ice: { sand: 0xe4eef6, bed: 0x9fbfd6, snow: 2.2, flora: ['snowpine', 'iceSpike', 'snowpine', 'boulder'], rock: 0x8fa6bd },
  volcanic: { sand: 0x2e2624, bed: 0x2a1c18, snow: 99, flora: ['deadTree', 'obsidian', 'boulder', 'obsidian'], rock: 0x3a2e2a },
  gas: { sand: 0xbfaed8, bed: 0x8e7bb0, snow: 99, flora: ['shroom', 'gasCrystal', 'shroom', 'gasCrystal'], rock: 0x5e5276 },
};

/**
 * build the terrain for one surface. tiles: Sf.tiles; at: Sf.at; S: hex radius; tileTop: pad height per tile index;
 * peakSkip: set of tile indices that must stay flat (landmark, sites); L: the LOOK palette of surface.js
 */
export function buildTerrain({ Sf, S, tileTop, L, type, seed, coarse, peakSkip, extraH = null, depthExt = 0 }) {
  const G = GROUND[type] || GROUND.terran;
  const N = makeNoise(seed ^ 0x7e11a);
  const R = rng((seed ^ 0x3c6ef372) >>> 0);
  const hexPos = (q, r) => ({ x: S * SQ3 * (q + r / 2), z: S * 1.5 * r });
  const tileOf = (x, z) => { const [q, r] = hexRound((SQ3 / 3 * x - z / 3) / S, (2 / 3 * z) / S); return Sf.at.get(`${q},${r}`) || null; };

  // mountains on rock tiles (not under the landmark or a site to explore)
  const peaks = [];
  for (const t of Sf.tiles) if (t.kind === 'rock' && !peakSkip.has(t.i)) { const c = hexPos(t.q, t.r); peaks.push({ x: c.x, z: c.z, h: 5.2 + R() * 3.2, i: t.i, rot: R() * 6.28 }); }

  // coastline radius around the grid: the outer hexes end at ~22.5-24.8; the shore wanders a little beyond
  const coastR = (x, z) => { const a = Math.atan2(z, x); return 24.5 + 3.2 * (N.fbm(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + 5, 3) - 0.5) * 2; };
  const outside = (x, z) => { const d = Math.hypot(x, z) - coastR(x, z); return d < 0 ? 0.35 - d * 0.02 : 0.35 - d * 0.55 - d * d * 0.012; };
  const level = (x, z) => {
    const t = tileOf(x, z);
    if (!t) return Math.max(-7.5, outside(x, z));
    if (t.kind === 'water') return -2.4;
    return tileTop[t.i];
  };
  // blur the stepwise level field: flat pads in the middle of each tile, slopes across the edges
  const OFF = [];
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + 0.26; OFF.push([Math.cos(a) * 1.35, Math.sin(a) * 1.35, 1]); OFF.push([Math.cos(a + 0.5) * 0.7, Math.sin(a + 0.5) * 0.7, 1.3]); }
  const H = (x, z) => {
    let s = level(x, z) * 2.2, wsum = 2.2;
    for (const [ox, oz, wk] of OFF) { s += level(x + ox, z + oz) * wk; wsum += wk; }
    let h = s / wsum;
    const t = tileOf(x, z);
    let edge = 1;
    if (t && t.kind !== 'water') { const c = hexPos(t.q, t.r); edge = sstep(0.42, 0.92, Math.hypot(x - c.x, z - c.z) / S); }
    h += (N.fbm(x * 0.21, z * 0.21) - 0.5) * (0.06 + 0.7 * edge) + (N.n2(x * 0.9, z * 0.9) - 0.5) * 0.12 * edge;
    for (const pk of peaks) {
      const d = Math.hypot(x - pk.x, z - pk.z) / S;
      if (d > 1.25) continue;
      const f = Math.pow(1 - sstep(0, 1.25, d), 1.25);
      const cx = x * Math.cos(pk.rot) - z * Math.sin(pk.rot), cz = x * Math.sin(pk.rot) + z * Math.cos(pk.rot);
      h += pk.h * f * (0.62 + 0.55 * N.ridge(cx * 0.24, cz * 0.24));
    }
    return h;
  };

  /* ---- the mesh: a grid, faceted, one colour per face ---- */
  const EXT = 46, SEG = coarse ? 104 : 140;
  const grid = new THREE.PlaneGeometry(EXT * 2, EXT * 2, SEG, SEG);
  grid.rotateX(-Math.PI / 2);
  const gp = grid.attributes.position;
  for (let k = 0; k < gp.count; k++) gp.setY(k, H(gp.getX(k), gp.getZ(k)));
  const geo = grid.toNonIndexed();
  grid.dispose();
  const P = geo.attributes.position, cols = new Float32Array(P.count * 3);
  const cLand = new THREE.Color(L.land), cLand2 = new THREE.Color(L.land2), cSand = new THREE.Color(G.sand), cBed = new THREE.Color(G.bed);
  const cRock = new THREE.Color(G.rock), cCliff = new THREE.Color(L.cliff), cSnow = new THREE.Color(0xf4f8fc);
  const cOre = new THREE.Color(0x8a5434), cOreHot = new THREE.Color(0xc2662a), cCry = new THREE.Color(0x7a6ba0), cDeep = new THREE.Color(L.seaCol);
  const c = new THREE.Color(), tmp = new THREE.Color();
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (let k = 0; k < P.count; k += 3) {
    va.fromBufferAttribute(P, k); vb.fromBufferAttribute(P, k + 1); vc.fromBufferAttribute(P, k + 2);
    const x = (va.x + vb.x + vc.x) / 3, y = (va.y + vb.y + vc.y) / 3, z = (va.z + vb.z + vc.z) / 3;
    nrm.subVectors(vc, vb).cross(tmpV.subVectors(va, vb)).normalize();
    const slope = 1 - Math.abs(nrm.y);                   // 0 flat .. 1 vertical
    const t = tileOf(x, z);
    const n1 = N.fbm(x * 0.12 + 3, z * 0.12 - 7, 3), n2 = N.n2(x * 0.7, z * 0.7);
    if (y < SEA_Y - 0.25) {                              // seabed: sand fading into the sea colour with depth
      c.copy(cSand).lerp(cBed, sstep(SEA_Y, SEA_Y - 1.6, y)).lerp(cDeep, sstep(-2, -6.5, y) * 0.7);
    } else {
      c.copy(cLand2).lerp(cLand, sstep(0.35, 0.65, n1));
      if (t && t.kind === 'ore') c.lerp(cOre, 0.55 + 0.25 * n2).lerp(cOreHot, sstep(0.72, 0.9, n2) * 0.5);
      else if (t && t.kind === 'crystal') c.lerp(cCry, 0.42 + 0.2 * n2);
      const beach = 1 - sstep(0.05, 0.55, y - SEA_Y + (n2 - 0.5) * 0.4);
      c.lerp(cSand, beach * (t && t.kind !== 'water' && !(Math.max(Math.abs(t.q), Math.abs(t.r), Math.abs(-t.q - t.r)) === 3) ? 0.5 : 1));
      c.lerp(cRock, sstep(0.3, 0.55, slope));          // steep ground is bare rock
      c.lerp(cCliff, sstep(0.55, 0.8, slope) * 0.6);
      if (y > 2.2) c.lerp(cRock, sstep(2.2, 4.2, y) * 0.8);
      if (y > G.snow) c.lerp(cSnow, sstep(G.snow, G.snow + 1.2, y + (n2 - 0.5) * 1.4) * (1 - sstep(0.55, 0.85, slope) * 0.6));
    }
    c.multiplyScalar(0.94 + 0.12 * N.n2(x * 2.1 + 9, z * 2.1));
    for (let j = 0; j < 3; j++) { cols[(k + j) * 3] = c.r; cols[(k + j) * 3 + 1] = c.g; cols[(k + j) * 3 + 2] = c.b; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 }));
  mesh.receiveShadow = true; mesh.castShadow = true;
  void tmp;

  /* ---- depth map for the sea shader ---- */
  // the depth map may cover a wider area (a reef around the Architects' city): extraH gives the seabed there
  const DX = Math.max(EXT, depthExt), DN = DX > EXT ? (coarse ? 160 : 224) : (coarse ? 96 : 128), dd = new Uint8Array(DN * DN);
  for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) {
    const x = ((i + 0.5) / DN * 2 - 1) * DX, z = ((j + 0.5) / DN * 2 - 1) * DX;
    let hh = Math.abs(x) < EXT && Math.abs(z) < EXT ? H(x, z) : -7.5;
    if (extraH) hh = Math.max(hh, extraH(x, z));
    const d = Math.max(0, SEA_Y - hh);
    dd[j * DN + i] = Math.min(255, Math.round((d / DEPTH_MAX) * 255));
  }
  const depthTex = new THREE.DataTexture(dd, DN, DN, THREE.RedFormat, THREE.UnsignedByteType);
  depthTex.magFilter = THREE.LinearFilter; depthTex.minFilter = THREE.LinearFilter; depthTex.needsUpdate = true;

  return { mesh, H, depthTex, ext: DX, peaks, tileOf, hexPos, N, G };
}
const tmpV = new THREE.Vector3();

/* ---------- vegetation and rocks: merged low-poly models, one InstancedMesh per kind ---------- */
function part(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const ng = (g.index ? g.toNonIndexed() : g); if (ng !== g) g.dispose();
  ng.applyMatrix4(m);
  const n = ng.attributes.position.count, cc = new Float32Array(n * 3), C = new THREE.Color(color);
  for (let i = 0; i < n; i++) { const f = 0.9 + 0.2 * ((i * 7919) % 13) / 13; cc[i * 3] = C.r * f; cc[i * 3 + 1] = C.g * f; cc[i * 3 + 2] = C.b * f; }
  ng.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  ng.deleteAttribute('uv'); ng.deleteAttribute('normal');
  return ng;
}
function merge(parts) {
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; g.dispose(); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}
const TRUNK = 0x5e4330;
const FLORA = {
  conifer: () => merge([
    part(new THREE.CylinderGeometry(0.09, 0.14, 0.9, 5), TRUNK, 0, 0.45),
    part(new THREE.ConeGeometry(0.78, 1.25, 7), 0x2f6b3a, 0, 1.15), part(new THREE.ConeGeometry(0.6, 1.05, 7), 0x347a40, 0, 1.75, 0, 0.4),
    part(new THREE.ConeGeometry(0.4, 0.85, 7), 0x3b8746, 0, 2.3, 0, 0.9)]),
  snowpine: () => merge([
    part(new THREE.CylinderGeometry(0.09, 0.14, 0.9, 5), TRUNK, 0, 0.45),
    part(new THREE.ConeGeometry(0.78, 1.25, 7), 0x2c5a46, 0, 1.15), part(new THREE.ConeGeometry(0.66, 0.5, 7), 0xf2f6fa, 0, 1.6),
    part(new THREE.ConeGeometry(0.5, 1.0, 7), 0x2f6450, 0, 1.95, 0, 0.4), part(new THREE.ConeGeometry(0.34, 0.6, 7), 0xf4f8fc, 0, 2.45)]),
  broad: () => merge([
    part(new THREE.CylinderGeometry(0.08, 0.14, 1.0, 5), TRUNK, 0, 0.5),
    part(new THREE.CylinderGeometry(0.04, 0.06, 0.6, 4), TRUNK, 0.18, 0.95, 0, 0, 0, -0.7),
    part(new THREE.IcosahedronGeometry(0.66, 0), 0x4f9a40, 0, 1.45), part(new THREE.IcosahedronGeometry(0.48, 0), 0x5aa848, 0.42, 1.2, 0.18),
    part(new THREE.IcosahedronGeometry(0.44, 0), 0x468c3c, -0.3, 1.25, -0.25)]),
  bush: () => merge([part(new THREE.IcosahedronGeometry(0.42, 0), 0x4c8f3e, 0, 0.26, 0, 0, 0, 0, 1, 0.7, 1), part(new THREE.IcosahedronGeometry(0.3, 0), 0x5aa04a, 0.3, 0.2, 0.1, 0, 0, 0, 1, 0.7, 1)]),
  palm: () => {
    const ps = [];
    let x = 0, y = 0;
    for (let i = 0; i < 5; i++) { const a = 0.08 + i * 0.07; ps.push(part(new THREE.CylinderGeometry(0.08, 0.11, 0.55, 5), 0x8a6a48, x, y + 0.27, 0, 0, 0, -a)); x += Math.sin(a) * 0.55; y += Math.cos(a) * 0.53; }
    for (let k = 0; k < 7; k++) {   // broad drooping fronds (two segments each)
      const a = (k / 7) * Math.PI * 2 + 0.3, ca = Math.cos(a), sa = Math.sin(a);
      ps.push(part(new THREE.BoxGeometry(0.8, 0.04, 0.34), k % 2 ? 0x3f8f3a : 0x4fa344, x + ca * 0.38, y + 0.02, sa * 0.38, 0, -a, -0.25));
      ps.push(part(new THREE.BoxGeometry(0.7, 0.04, 0.26), k % 2 ? 0x3a8636 : 0x48983f, x + ca * 1.0, y - 0.2, sa * 1.0, 0, -a, -0.75));
    }
    ps.push(part(new THREE.IcosahedronGeometry(0.16, 0), 0x6a4a2a, x, y - 0.1, 0));
    return merge(ps);
  },
  cactus: () => merge([
    part(new THREE.CylinderGeometry(0.2, 0.24, 1.8, 7), 0x5f8a48, 0, 0.9), part(new THREE.SphereGeometry(0.2, 7, 4, 0, 6.3, 0, 1.6), 0x6a9850, 0, 1.8),
    part(new THREE.CylinderGeometry(0.13, 0.13, 0.5, 6), 0x5f8a48, 0.32, 0.9, 0, 0, 0, Math.PI / 2), part(new THREE.CylinderGeometry(0.13, 0.13, 0.6, 6), 0x5f8a48, 0.55, 1.2),
    part(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 6), 0x5f8a48, -0.3, 1.1, 0, 0, 0, Math.PI / 2), part(new THREE.CylinderGeometry(0.11, 0.11, 0.5, 6), 0x5f8a48, -0.48, 1.35)]),
  shrubDry: () => merge([part(new THREE.IcosahedronGeometry(0.34, 0), 0x9a8a4a, 0, 0.2, 0, 0, 0, 0, 1, 0.6, 1), part(new THREE.IcosahedronGeometry(0.24, 0), 0x8a7a40, 0.26, 0.15, 0.1, 0, 0, 0, 1, 0.6, 1)]),
  boulder: () => merge([part(new THREE.DodecahedronGeometry(0.5, 0), 0x8a8278, 0, 0.22, 0, 0.3, 0.5, 0, 1.2, 0.75, 1), part(new THREE.DodecahedronGeometry(0.28, 0), 0x7a7268, 0.5, 0.1, 0.2, 0.6, 0, 0.4)]),
  iceSpike: () => merge([part(new THREE.ConeGeometry(0.3, 1.9, 5), 0xbfe6fa, 0, 0.95, 0, 0.1, 0, 0.08), part(new THREE.ConeGeometry(0.2, 1.1, 5), 0xd6f0ff, 0.32, 0.55, 0.1, 0, 0, -0.3)]),
  deadTree: () => merge([
    part(new THREE.CylinderGeometry(0.06, 0.13, 1.5, 5), 0x2a2220, 0, 0.75), part(new THREE.CylinderGeometry(0.03, 0.06, 0.7, 4), 0x2a2220, 0.22, 1.25, 0, 0, 0, -0.8),
    part(new THREE.CylinderGeometry(0.03, 0.05, 0.6, 4), 0x2a2220, -0.18, 1.1, 0.05, 0, 0, 0.9)]),
  obsidian: () => merge([part(new THREE.OctahedronGeometry(0.4, 0), 0x1c1620, 0, 0.45, 0, 0.2, 0, 0.1, 0.6, 1.6, 0.6), part(new THREE.OctahedronGeometry(0.25, 0), 0x241c2a, 0.3, 0.25, 0.1, 0, 0, -0.4, 0.6, 1.4, 0.6)]),
  shroom: () => merge([
    part(new THREE.CylinderGeometry(0.1, 0.16, 1.4, 6), 0xd8cce8, 0, 0.7), part(new THREE.SphereGeometry(0.7, 8, 4, 0, 6.3, 0, 1.4), 0x9a6fd0, 0, 1.25, 0, 0, 0, 0, 1, 0.55, 1),
    part(new THREE.CylinderGeometry(0.06, 0.1, 0.8, 6), 0xd8cce8, 0.5, 0.4, 0.2), part(new THREE.SphereGeometry(0.36, 8, 4, 0, 6.3, 0, 1.4), 0xb07fe0, 0.5, 0.75, 0.2, 0, 0, 0, 1, 0.55, 1)]),
  gasCrystal: () => merge([part(new THREE.OctahedronGeometry(0.3, 0), 0xc8a8ff, 0, 0.6, 0, 0.1, 0, 0.1, 0.6, 2.2, 0.6), part(new THREE.OctahedronGeometry(0.2, 0), 0xb898f0, 0.26, 0.35, 0.1, 0, 0, -0.35, 0.6, 1.8, 0.6)]),
  ore: () => merge([part(new THREE.DodecahedronGeometry(0.42, 0), 0x7a4a2a, 0, 0.2, 0, 0.4, 0.2, 0), part(new THREE.DodecahedronGeometry(0.26, 0), 0x8a5230, 0.45, 0.12, 0.2, 0.1, 0.5, 0.3)]),
  rockStack: () => merge([part(new THREE.DodecahedronGeometry(0.8, 0), 0x8a8278, 0, 0.4, 0, 0.2, 0.3, 0, 1.1, 0.9, 1), part(new THREE.DodecahedronGeometry(0.5, 0), 0x7a7268, 0.6, 0.25, 0.4, 0.5, 0, 0.2), part(new THREE.DodecahedronGeometry(0.4, 0), 0x948c80, -0.5, 0.2, 0.3, 0, 0.7, 0.4)]),
};

/**
 * scatter vegetation, rocks, ore and crystals. Returns { group, tileDeco: Map<tileIndex, {visible}> }.
 * Each tile's instances can be hidden at once (a building stands there). Instances outside the grid always show.
 */
export function scatterDeco({ T, Sf, S, type, seed, coarse, crystalMat }) {
  const G = T.G, N = T.N, R = rng((seed ^ 0x5bd1e995) >>> 0);
  const group = new THREE.Group();
  const kinds = {};
  const want = (k) => (kinds[k] || (kinds[k] = []));
  const ring = (t) => Math.max(Math.abs(t.q), Math.abs(t.r), Math.abs(-t.q - t.r));
  const isPeak = new Set(T.peaks.map((p) => p.i));
  const tries = coarse ? 1100 : 1700;
  for (let k = 0; k < tries; k++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * 31, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const y = T.H(x, z);
    if (y < SEA_Y + 0.12) continue;
    const t = T.tileOf(x, z);
    const e = 0.6, sl = Math.hypot(T.H(x + e, z) - T.H(x - e, z), T.H(x, z + e) - T.H(x, z - e)) / (2 * e);   // slope
    const dens = N.fbm(x * 0.09 + 11, z * 0.09 - 4, 3);                                                         // forests and clearings
    let kind = null, s = 0.75 + R() * 0.55;
    if (t && t.kind === 'water') continue;
    if (t && t.kind === 'ore') { if (R() < 0.35) kind = 'ore'; else if (R() < 0.15) kind = 'boulder'; }
    else if (t && t.kind === 'crystal') { if (R() < 0.3) kind = 'crystal'; else if (R() < 0.1) kind = G.flora[3]; }
    else if (t && isPeak.has(t.i)) { if (sl < 1.1 && y < G.snow - 0.4 && R() < 0.35) kind = G.flora[0]; else if (R() < 0.12) kind = 'rockStack'; }
    else {
      if (sl > 1.3) { if (R() < 0.25) kind = 'rockStack'; }
      else if (y < SEA_Y + 0.6) { if (R() < 0.12) kind = type === 'ocean' ? 'palm' : 'boulder'; }
      else if (R() < 0.16 + 0.5 * sstep(0.42, 0.66, dens)) kind = G.flora[Math.floor(R() * G.flora.length)];
    }
    if (!kind) continue;
    if (t && !isPeak.has(t.i)) {   // keep the very centre of a pad readable
      const c = T.hexPos(t.q, t.r);
      const dc = Math.hypot(x - c.x, z - c.z) / S;
      if (kind !== 'ore' && kind !== 'crystal' && (dc < 0.62 || (dc < 0.82 && R() < 0.5))) continue;   // the pad stays clear: lots read at phone size
    }
    if (kind === 'crystal') s = 0.7 + R() * 1.1;
    want(kind).push({ x, y: y - 0.05, z, s, ry: R() * 6.28, tilt: (R() - 0.5) * 0.16, tile: t && !(ring(t) > 3) ? t.i : -1, tint: 0.85 + R() * 0.3 });
  }
  const tileDeco = new Map();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  const vegMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0 });
  const oreMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.55, metalness: 0.45, emissive: new THREE.Color(0.75, 0.3, 0.05), emissiveIntensity: 0.4 });
  const iceMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.2, metalness: 0.1, emissive: new THREE.Color(0.08, 0.2, 0.32) });
  const glowMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.3, emissive: new THREE.Color(0.4, 0.2, 0.8), emissiveIntensity: 0.7 });
  for (const kind in kinds) {
    const list = kinds[kind];
    const geo = kind === 'crystal' ? (() => { const g = new THREE.OctahedronGeometry(0.35, 0); g.scale(0.6, 1.9, 0.6); g.translate(0, 0.55, 0); return g; })() : FLORA[kind]();
    const mat = kind === 'crystal' ? crystalMat : kind === 'ore' ? oreMat : kind === 'iceSpike' ? iceMat : kind === 'gasCrystal' || kind === 'shroom' ? glowMat : vegMat;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    im.castShadow = true; im.receiveShadow = kind !== 'crystal';
    const col = new THREE.Color();
    list.forEach((it, i) => {
      e3.set(it.tilt, it.ry, it.tilt * 0.6); q4.setFromEuler(e3);
      m4.compose(v3.set(it.x, it.y, it.z), q4, s3.set(it.s, it.s * (0.9 + 0.2 * ((i * 31) % 7) / 7), it.s));
      im.setMatrixAt(i, m4);
      if (mat !== crystalMat) im.setColorAt(i, col.setScalar(it.tint));
      if (it.tile >= 0) {
        let td = tileDeco.get(it.tile);
        if (!td) { td = makeTileDeco(); tileDeco.set(it.tile, td); }
        td.items.push({ im, i, m: m4.clone() });
      }
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  }
  function makeTileDeco() {
    const td = {
      items: [], on: true,
      get visible() { return td.on; },
      set visible(v) {
        v = !!v; if (v === td.on) return; td.on = v;
        for (const it of td.items) { it.im.setMatrixAt(it.i, v ? it.m : zero); it.im.instanceMatrix.needsUpdate = true; }
      },
    };
    return td;
  }
  return { group, tileDeco };
}

/** small islands on the horizon: displaced low-poly blobs with beach, grass and rock, merged in one mesh */
export function buildIslets({ L, type, seed, count = 9 }) {
  const G = GROUND[type] || GROUND.terran, N = makeNoise(seed ^ 0x1badb00), R = rng((seed ^ 0x2545f491) >>> 0);
  const parts = [], cS = new THREE.Color(G.sand), cL = new THREE.Color(L.land), cR = new THREE.Color(G.rock), c = new THREE.Color();
  for (let k = 0; k < count; k++) {
    const a = R() * Math.PI * 2, d = 78 + R() * 150, s = 4 + R() * 10, hk = 0.35 + R() * 0.6;
    const g = new THREE.IcosahedronGeometry(s, 2).toNonIndexed();
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const n = N.fbm(x * 0.25 + k * 7, z * 0.25 + y * 0.2, 3);
      const f = 0.75 + 0.6 * n;
      P.setXYZ(i, x * f, Math.max(-s * 0.5, y * f * hk) - s * 0.12 * hk, z * f);
    }
    const cols = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i += 3) {
      const y = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3;
      c.copy(y < 0.6 ? cS : cL).lerp(cR, sstep(s * 0.35 * hk, s * 0.7 * hk, y)).multiplyScalar(0.92 + 0.16 * R());
      for (let j = 0; j < 3; j++) { cols[(i + j) * 3] = c.r; cols[(i + j) * 3 + 1] = c.g; cols[(i + j) * 3 + 2] = c.b; }
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    g.rotateY(R() * 6.28);
    g.translate(Math.cos(a) * d, SEA_Y - 0.2, Math.sin(a) * d);
    parts.push(g);
  }
  const geo = merge(parts);
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
}

/** a hex ring (or disc when rIn = 0) lying on the terrain */
export function drapeHex(H, cx, cz, rIn, rOut, lift = 0.07, seg = 4) {
  const pos = [];
  const corner = (k, r) => { const a = Math.PI / 6 + (k * Math.PI) / 3; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; };
  for (let k = 0; k < 6; k++) {
    for (let s = 0; s < seg; s++) {
      const f0 = s / seg, f1 = (s + 1) / seg;
      const lerp = (A, B, f) => [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f];
      const o0 = lerp(corner(k, rOut), corner(k + 1, rOut), f0), o1 = lerp(corner(k, rOut), corner(k + 1, rOut), f1);
      const i0 = rIn > 0 ? lerp(corner(k, rIn), corner(k + 1, rIn), f0) : [cx, cz], i1 = rIn > 0 ? lerp(corner(k, rIn), corner(k + 1, rIn), f1) : [cx, cz];
      const v = (p) => [p[0], H(p[0], p[1]) + lift, p[1]];
      pos.push(...v(o0), ...v(i0), ...v(o1));
      if (rIn > 0) pos.push(...v(o1), ...v(i0), ...v(i1));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** thin hex outlines on every buildable tile: the building lots read on a natural landscape */
export function buildLotLines({ T, Sf, S }) {
  const pos = [], seen = new Set();
  for (const t of Sf.tiles) {
    if (t.kind === 'water' || t.kind === 'rock') continue;
    const c = T.hexPos(t.q, t.r);
    for (let k = 0; k < 6; k++) {
      const a0 = Math.PI / 6 + (k * Math.PI) / 3, a1 = a0 + Math.PI / 3, r = S * 0.97;
      const A = [c.x + Math.cos(a0) * r, c.z + Math.sin(a0) * r], B = [c.x + Math.cos(a1) * r, c.z + Math.sin(a1) * r];
      const key = [Math.round((A[0] + B[0]) * 5), Math.round((A[1] + B[1]) * 5)].join();
      if (seen.has(key)) continue; seen.add(key);
      for (let s = 0; s < 4; s++) {
        const f0 = s / 4, f1 = (s + 1) / 4;
        const x0 = A[0] + (B[0] - A[0]) * f0, z0 = A[1] + (B[1] - A[1]) * f0, x1 = A[0] + (B[0] - A[0]) * f1, z1 = A[1] + (B[1] - A[1]) * f1;
        pos.push(x0, T.H(x0, z0) + 0.08, z0, x1, T.H(x1, z1) + 0.08, z1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.dispose();
  // ribbons (about 0.2 units wide) read on a phone, where 1-pixel lines vanish
  const parts = [];
  for (const t of Sf.tiles) { if (t.kind === 'water' || t.kind === 'rock') continue; const c = T.hexPos(t.q, t.r); parts.push(drapeHex(T.H, c.x, c.z, S * 0.925, S * 0.975, 0.1, 6)); }
  let n = 0; for (const p of parts) n += p.attributes.position.count;
  const arr = new Float32Array(n * 3); let o = 0;
  for (const p of parts) { arr.set(p.attributes.position.array, o); o += p.attributes.position.array.length; p.dispose(); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const lines = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.27, depthWrite: false, side: THREE.DoubleSide }));
  lines.renderOrder = 2;
  return lines;
}

/* ---------- the sea ---------- */
const SEA_VS = `
uniform float uTime, uAmp, uTimeK;
varying vec3 vW;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float t = uTime * uTimeK;
  wp.y += uAmp * (0.22 * sin(wp.x * 0.12 + t * 1.1) + 0.16 * sin(wp.z * 0.15 - t * 0.8) + 0.07 * sin((wp.x + wp.z) * 0.33 + t * 1.9));
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const SEA_FS = `
uniform vec3 uDeep, uShallow, uFoam, uSky, uSunDir, uSunCol, uFogCol;
uniform float uTime, uTimeK, uFogNear, uFogFar, uSpec, uAlpha, uFoamAmt, uLava, uCrack, uExt, uCloud, uDune;
uniform sampler2D uDepth;
varying vec3 vW;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.07; a *= 0.5; } return s; }
void main(){
  float t = uTime * uTimeK;
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if (n.y < 0.0) n = -n;
  vec2 q = vW.xz * 0.35;
  n = normalize(n + vec3(noise(q + t * 0.4) - 0.5, 0.0, noise(q.yx - t * 0.35) - 0.5) * 0.35);
  vec2 uv = vW.xz / (2.0 * uExt) + 0.5;
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  float depth = mix(8.0, texture2D(uDepth, clamp(uv, 0.0, 1.0)).r * 8.0, inside);
  float dk = smoothstep(0.0, 3.2, depth);
  vec3 col = mix(uShallow, uDeep, dk);
  vec3 V = normalize(cameraPosition - vW);
  float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0);
  col = mix(col, uSky, fres * 0.6);
  vec3 H = normalize(V + uSunDir);
  col += uSunCol * pow(max(dot(n, H), 0.0), 160.0) * uSpec * 3.0 + uSunCol * pow(max(dot(n, H), 0.0), 18.0) * uSpec * 0.08;
  // shoreline foam: a band at the waterline and breaking lines walking in
  float wob = noise(vW.xz * 0.45 + t * 0.2) * 2.6;
  float band = 1.0 - smoothstep(0.0, 0.32, depth + (noise(vW.xz * 1.7 + t) - 0.5) * 0.18);
  float lines = smoothstep(0.82, 0.97, sin(depth * 7.0 - t * 2.1 + wob) * 0.5 + 0.5) * (1.0 - smoothstep(0.2, 1.5, depth));
  float foam = clamp(band + lines * 0.7, 0.0, 1.0) * (0.55 + 0.45 * noise(vW.xz * 2.3 - t * 0.6)) * uFoamAmt;
  col = mix(col, uFoam, foam);
  // lava: a dark crust broken by glowing veins, brighter near the shore
  if (uLava > 0.5) {
    float v = abs(fbm(vW.xz * 0.12 + vec2(t * 0.02, -t * 0.015)) * 2.0 - 1.0);
    float glow = (1.0 - smoothstep(0.0, 0.09, v)) + (1.0 - smoothstep(0.0, 1.4, depth)) * 0.8;
    col = mix(uDeep * (0.7 + 0.6 * noise(vW.xz * 0.8)), uShallow * (1.4 + 0.6 * sin(t * 1.3 + vW.x * 0.1)), clamp(glow, 0.0, 1.0));
  }
  // sand sea: wind ripples on the dunes
  if (uDune > 0.5) col *= 0.9 + 0.12 * sin(vW.x * 0.8 + vW.z * 0.3 + fbm(vW.xz * 0.06) * 9.0) - 0.12 * (1.0 - smoothstep(0.0, 1.2, depth));
  // cloud sea: billows lit by the sun, darker in the gaps and in the island's lee
  if (uCloud > 0.5) {
    float b = fbm(vW.xz * 0.045 + vec2(t * 0.02, t * 0.01));
    float lit = clamp(dot(n, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
    col = mix(uDeep * 0.72, uShallow, smoothstep(0.32, 0.72, b)) * (0.78 + 0.32 * lit);
    col = mix(col, uDeep * 0.5, (1.0 - smoothstep(0.0, 2.2, depth)) * 0.6);
  }
  // ice: pale cracks on the sheet
  if (uCrack > 0.5) { float c = abs(fbm(vW.xz * 0.09) * 2.0 - 1.0); col = mix(col * 0.82, col, smoothstep(0.015, 0.05, c)); }
  float fd = length(cameraPosition - vW);
  col = mix(col, uFogCol, smoothstep(uFogNear, uFogFar, fd));
  float a = mix(uAlpha, 1.0, smoothstep(0.0, 2.6, depth));
  gl_FragColor = vec4(col, max(a, foam));
}`;

const SEA = {
  water: { shallow: 0x3fd0c8, deep: null, foam: 0xf4fbff, spec: 1, alpha: 0.42, foamAmt: 1, amp: 1, timeK: 1 },
  sand: { shallow: 0xd49a5e, deep: 0xb07040, dune: 1, foam: 0xf0d6a8, spec: 0.05, alpha: 1, foamAmt: 0, amp: 2.6, timeK: 0.03 },
  ice: { shallow: 0xd8f0fb, deep: 0x9ec9e6, foam: 0xffffff, spec: 0.7, alpha: 1, foamAmt: 0.35, amp: 0.05, timeK: 0, crack: 1 },
  lava: { shallow: 0xff7a1e, deep: 0x2a1410, foam: 0xffb060, spec: 0.15, alpha: 1, foamAmt: 0, amp: 0.4, timeK: 0.6, lava: 1 },
  cloud: { shallow: 0xf6f0ff, deep: 0xa58cd0, foam: 0xffffff, spec: 0.15, alpha: 1, foamAmt: 0, amp: 2.4, timeK: 0.35, cloud: 1 },
};
export function makeSea({ L, depthTex, ext, sunDir, fog, skyLow, coarse }) {
  const K = SEA[L.sea] || SEA.water;
  const deep = new THREE.Color(K.deep != null ? K.deep : L.seaCol);
  const shallow = new THREE.Color(K.shallow);
  if (K.lava) shallow.multiplyScalar(2.2);   // hot enough to bloom
  const mat = new THREE.ShaderMaterial({
    vertexShader: SEA_VS, fragmentShader: SEA_FS, transparent: K.alpha < 1, fog: false,
    uniforms: {
      uTime: { value: 0 }, uTimeK: { value: K.timeK }, uAmp: { value: K.amp },
      uDeep: { value: deep }, uShallow: { value: shallow }, uFoam: { value: new THREE.Color(K.foam) },
      uSky: { value: skyLow.clone() }, uSunDir: { value: sunDir.clone().normalize() }, uSunCol: { value: new THREE.Color(1.0, 0.9, 0.75) },
      uFogCol: { value: fog.color.clone() }, uFogNear: { value: fog.near }, uFogFar: { value: fog.far },
      uSpec: { value: K.spec }, uAlpha: { value: K.alpha }, uFoamAmt: { value: K.foamAmt }, uLava: { value: K.lava ? 1 : 0 }, uCrack: { value: K.crack ? 1 : 0 }, uCloud: { value: K.cloud ? 1 : 0 }, uDune: { value: K.dune ? 1 : 0 },
      uExt: { value: ext }, uDepth: { value: depthTex },
    },
  });
  const geo = new THREE.PlaneGeometry(900, 900, coarse ? 90 : 130, coarse ? 90 : 130);
  geo.rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(geo, mat);
  sea.position.y = SEA_Y;
  sea.renderOrder = 1;
  return sea;
}
