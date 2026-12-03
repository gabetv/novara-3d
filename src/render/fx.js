// NOVARA 3D — visual effects (agent D, wow pass).
// Tracers leave the shooter's hull edge, travel with a bright head and a fading tail, and hit the target
// hull on arrival (orange flash + sparks, or a cyan hex ripple on shield hits). Beams grow from the muzzle,
// hold on a burning impact point, then fade. Explosions are dense orange -> red -> smoke particle fireballs
// with tumbling shards. Bolts, beams, plasma, shards, rings and sprite flashes are pooled (instanced or
// fixed arrays); particles share one Points ring buffer. consume() and update() allocate nothing in steady
// state. Effects advance with sim speed (world.speed), so they freeze when paused.
import * as THREE from 'three';
import { SHIPS } from '../data.js';
import { RENDER, FEATURES } from '../config.js';
import { bus } from '../core/util.js';
import { eventHidden } from '../sim/fog.js';

const BOLT_MAX = 2400;
const BOLT_SPEED = 260;          // units / s
const BOLT_MIN_TIME = 0.14;      // s
const BOLT_STRIDE = 21;          // 0-2 muzzle, 3-5 end, 6 t, 7 dur, 8 len, 9 width, 10-12 glow col, 13 kind, 14-16 dir, 17-19 core col, 20 length
const PLASMA_MAX = 200;
const BEAM_MAX = 40;
const BEAM_LIFE = 0.45;          // s total: grow 0.06, hold to 0.31, fade out
const BEAM_GROW = 0.06;
const BEAM_HOLD_END = 0.31;
const BEAM_STRIDE = 16;
const PART_MAX = 6000;
const SHARD_MAX = 512;
const SHARD_STRIDE = 16;
const FLASH_MAX = 96;
const SHIELD_MAX = 32;
const RING_MAX = 64;
const PENDING_MAX = 24;
const IMPACT_MAX = 96;
const LSEG_MAX = 1024;           // thin line segments with life (tracer afterglow, EMP arcs, trails, markers)
const ATT_MAX = 96;              // timed power / ship-ability effects; ship-attached ones follow world.shipsById
const IM_SPR = 200, IM_RING = 40, IM_CYL = 24, IM_SPH = 48;   // immediate-mode pools, re-drawn every frame
const MISS_MAX = 24;             // cruiser missiles in flight
const HIT_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
// attachment kinds (ability id + phase -> kind, see onAbility)
const K_SHIELD = 1, K_BURN = 2, K_AURA = 3, K_REPAIR = 4, K_WARN = 5, K_WARP = 6, K_CANNON = 7, K_CBEAM = 8, K_COL = 9, K_CHEV = 10;
const K_STASIS = 11, K_SABO = 12;   // powers rework: stasis bubble, sabotaged planet
const REPAIR_COL = new THREE.Color(0.35, 1.25, 0.6);
const NEUTRAL_HEX = '#c9d3e0';
const PART_DRAG = [2.6, 1.4, 2.0, 0.9];   // by kind: 0 spark, 1 fire, 2 smoke, 3 fountain
const PART_GRAV = [0, 0, 0, 22];          // gravity (units/s^2) by kind: fountain droplets fall back
const SPARK_HOT = [1.0, 0.62, 0.25];      // hot orange sparks
const CYAN = [0.37, 0.95, 0.91];

const ORANGE = new THREE.Color(1.0, 0.55, 0.2);
const WHITE = new THREE.Color(1, 1, 1);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const Q_FLAT = new THREE.Quaternion().setFromAxisAngle(AXIS_X, -Math.PI / 2);

// Muzzle radius (drawn) per weapon kind: average sim size of ships with that weapon x shipScale / 2.
// The fire event carries no shooter id, so the hull-edge offset is derived from the weapon kind.
const KIND_R = {};
{
  const acc = {};
  for (const k in SHIPS) {
    const d = SHIPS[k];
    if (!d || !d.weapon) continue;
    const a = acc[d.weapon.kind] || (acc[d.weapon.kind] = { s: 0, n: 0 });
    a.s += d.size; a.n++;
  }
  for (const k in acc) KIND_R[k] = (acc[k].s / acc[k].n) * RENDER.shipScale * 0.5;
}
// Drawn target radius per weapon kind: where a bolt stops (on the hull, not in its centre).
const TGT_R = { laser: 1.6, heavy: 3.2, beam: 6.5, turret: 2.0 };

// scratch objects (module level: no per-frame allocation)
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _mat = new THREE.Matrix4();
const _col = new THREE.Color();
const _rnd = new THREE.Vector3();
const _ap = new THREE.Vector3();   // ship position (shipAt)
const _tp = new THREE.Vector3();   // target point (targetPoint)
const _cr = new THREE.Vector3();   // camera right / up (camBasis)
const _cu = new THREE.Vector3();

function rr(a, b) { return a + (b - a) * Math.random(); }
function randDir() {
  const z = rr(-1, 1), t = rr(0, Math.PI * 2), r = Math.sqrt(1 - z * z);
  return _rnd.set(r * Math.cos(t), z, r * Math.sin(t));
}
function storeCol(arr, o, c) { arr[o] = c.r; arr[o + 1] = c.g; arr[o + 2] = c.b; }
function putColor(attr, idx, src, off, k) {
  const a = attr.array, j = idx * 3;
  a[j] = src[off] * k; a[j + 1] = src[off + 1] * k; a[j + 2] = src[off + 2] * k;
}
function touch(attr, count) {
  if (count <= 0) return;
  if (attr.clearUpdateRanges) attr.clearUpdateRanges();
  if (attr.addUpdateRange) attr.addUpdateRange(0, count);
  attr.needsUpdate = true;
}
function instanced(geo, mat, n) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  m.instanceColor.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  m.count = 0;
  return m;
}
function makePool(n, make) {
  const items = [];
  for (let i = 0; i < n; i++) items.push(make(i));
  return { items, next: 0 };
}
function nextItem(pool) {
  const it = pool.items[pool.next];
  pool.next = (pool.next + 1) % pool.items.length;
  return it;
}

function makeGlowTexture() {
  const s = 128, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d'), h = s / 2;
  const grd = g.createRadialGradient(h, h, 0, h, h, h);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.2, 'rgba(255,255,255,0.7)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

function makeHexTexture() {
  const s = 256, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const R = s * 0.1, w = Math.sqrt(3) * R;
  g.strokeStyle = 'rgba(94,242,232,1)';
  g.lineWidth = 3;
  g.beginPath();
  for (let row = -1; row < 9; row++) {
    for (let col = -1; col < 9; col++) {
      const x = s * 0.5 + col * w + (row & 1 ? w / 2 : 0);
      const y = s * 0.5 + row * 1.5 * R;
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + k * Math.PI / 3;
        const px = x + R * Math.cos(a), py = y + R * Math.sin(a);
        if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
    }
  }
  g.stroke();
  g.globalCompositeOperation = 'destination-in';
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(0,0,0,1)');
  grd.addColorStop(0.6, 'rgba(0,0,0,0.85)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

const PART_VS = `
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 0.0, 256.0);
}`;
const PART_FS = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float a = max(0.0, 1.0 - dot(c, c));
  a *= a * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor * a, 1.0);
}`;

// Tracer streak: box local z runs tail (0) -> head (1); the head is bright, the tail fades into the faction hue.
const BOLT_VS = `
varying float vT;
varying vec3 vC;
varying float vF;
varying vec3 vV;
void main() {
  vT = position.z + 0.5;
  // battle-camera pass: soft rods instead of glowing bricks (bright where the surface faces the eye)
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vec3 n = normalize(mat3(modelViewMatrix * instanceMatrix) * normal);
  vF = abs(dot(n, normalize(-mv.xyz)));
  vV = mv.xyz;   // a shot grazing the lens does not white the frame out (faded per fragment)
  #ifdef USE_INSTANCING_COLOR
  vC = instanceColor;
  #else
  vC = vec3(1.0);
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const BOLT_FS = `
varying float vT;
varying vec3 vC;
varying float vF;
varying vec3 vV;
void main() {
  float t = clamp(vT, 0.0, 1.0);
  float a = (0.12 + 0.88 * t * t) * (0.15 + 1.25 * vF * vF) * clamp((length(vV) - 3.0) / 26.0, 0.12, 1.0);
  gl_FragColor = vec4(vC * a, 1.0);
}`;

// battle-camera pass: heavy beams as soft glowing tubes (they read as flat slabs in close-ups)
const BEAM_VS = `
varying vec3 vC;
varying float vF;
varying vec3 vV;
void main() {
  #ifdef USE_INSTANCING_COLOR
  vC = instanceColor;
  #else
  vC = vec3(1.0);
  #endif
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vec3 n = normalize(mat3(modelViewMatrix * instanceMatrix) * normal);
  vF = abs(dot(n, normalize(-mv.xyz)));
  vV = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const BEAM_FS = `
varying vec3 vC;
varying float vF;
varying vec3 vV;
void main() {
  gl_FragColor = vec4(vC * (0.05 + 1.35 * vF * vF * vF) * clamp((length(vV) - 4.0) / 40.0, 0.08, 1.0), 1.0);
}`;

// camera-facing billboard quad per instance (scale = instance matrix x-scale), instance colour
const PLASMA_VS = `
varying vec2 vUv;
varying vec3 vCol;
void main() {
  vUv = uv;
  #ifdef USE_INSTANCING_COLOR
  vCol = instanceColor;
  #else
  vCol = vec3(1.0);
  #endif
  float s = length(instanceMatrix[0].xyz);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mv.xy += position.xy * s;
  gl_Position = projectionMatrix * mv;
}`;
const PLASMA_FS = `
varying vec2 vUv;
varying vec3 vCol;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 2.0);
  float core = pow(max(0.0, 1.0 - d * 1.8), 3.0);
  gl_FragColor = vec4(vCol * a + vec3(1.0, 0.8, 0.5) * core * 1.2, 1.0);
}`;

// low-poly debris: flat-shaded tetrahedra with orange emissive edges (barycentric edge test)
const SHARD_VS = `
attribute vec3 bary;
varying vec3 vBary;
varying vec3 vN;
varying float vHeat;
void main() {
  vBary = bary;
  #ifdef USE_INSTANCING_COLOR
  vHeat = instanceColor.r;
  #else
  vHeat = 1.0;
  #endif
  vN = normalize(mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const SHARD_FS = `
uniform vec3 uBase;
varying vec3 vBary;
varying vec3 vN;
varying float vHeat;
void main() {
  // battle-camera pass: torn hull plates whose hot edges cool down (they read as orange wireframes up close)
  float e = min(vBary.x, min(vBary.y, vBary.z));
  float edge = 1.0 - smoothstep(0.0, 0.05, e);
  float ndl = max(dot(normalize(vN), normalize(vec3(0.35, 0.85, 0.4))), 0.0);
  vec3 base = uBase * (0.3 + 0.8 * ndl);
  float h = vHeat * vHeat;
  vec3 glow = vec3(1.0, 0.42, 0.1) * (0.6 + 2.2 * h);
  vec3 col = base + vec3(0.5, 0.16, 0.04) * h * 0.35;
  gl_FragColor = vec4(mix(col, glow, edge * (0.15 + 0.75 * h)), 1.0);
}`;

export function createFx(ctx, world) {
  const layer = ctx.layers.fx;
  const camera = ctx.camera;
  const owned = [];
  const geoms = [];
  let disposed = false;

  const add = (o) => { layer.add(o); owned.push(o); return o; };

  // owner colour table: index owner + 1 (0 = neutral)
  const colors = [new THREE.Color(NEUTRAL_HEX)];
  for (let i = 0; i < 8; i++) {
    const f = world.factions && world.factions[i];
    colors.push(new THREE.Color(f && f.color ? f.color : NEUTRAL_HEX));
  }
  const colorOf = (owner) => {
    const k = owner == null ? 0 : owner + 1;
    return colors[k >= 0 && k < colors.length ? k : 0];
  };
  // battle audit ("the green beams match no side"): the player's teal blooms into green; its shots are pushed to a
  // clear cyan-blue so they read against the enemies' red / orange / violet and the green of the repair links
  const playerShot = new THREE.Color(0.26, 0.56, 1.0);   // clear blue (a teal still bloomed into green)
  const shotColorOf = (owner) => (owner === 0 ? playerShot : colorOf(owner));

  const glowTex = makeGlowTexture();
  const hexTex = makeHexTexture();

  // last shot (fire event) waiting for its hit event: impact lands when the tracer arrives
  const LS = { ok: false, beam: false, x: 0, y: 0, z: 0, dur: 0 };

  // ---------- bolts (laser / heavy streaks, turret plasma) ----------
  const B = new Float32Array(BOLT_MAX * BOLT_STRIDE);
  let bn = 0;
  // tapered 8-sided rod, head (z = +0.5) wider than the tail; the shader fades its silhouette
  const boltGeo = new THREE.CylinderGeometry(0.5, 0.3, 1, 8, 1, false).rotateX(Math.PI / 2);
  geoms.push(boltGeo);
  const boltMat = () => new THREE.ShaderMaterial({ vertexShader: BOLT_VS, fragmentShader: BOLT_FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const boltGlow = add(instanced(boltGeo, boltMat(), BOLT_MAX));
  const boltCore = add(instanced(boltGeo, boltMat(), BOLT_MAX));
  const plasmaGeo = new THREE.PlaneGeometry(1, 1);
  geoms.push(plasmaGeo);
  const plasma = add(instanced(plasmaGeo, new THREE.ShaderMaterial({ vertexShader: PLASMA_VS, fragmentShader: PLASMA_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), PLASMA_MAX));

  // ---------- beams ----------
  const BM = new Float32Array(BEAM_MAX * BEAM_STRIDE);  // 0-2 muzzle, 3-5 dir, 6 len, 7 age, 8-10 outer col, 11-13 core col
  let beamN = 0;
  const beamOuterGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  const beamCoreGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
  geoms.push(beamOuterGeo, beamCoreGeo);
  const beamMat = () => new THREE.ShaderMaterial({ vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beamOuter = add(instanced(beamOuterGeo, beamMat(), BEAM_MAX));
  const beamCore = add(instanced(beamCoreGeo, beamMat(), BEAM_MAX));

  // ---------- particles (one Points system, ring buffer) ----------
  const pPosA = new THREE.BufferAttribute(new Float32Array(PART_MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const pColA = new THREE.BufferAttribute(new Float32Array(PART_MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const pSizeA = new THREE.BufferAttribute(new Float32Array(PART_MAX), 1).setUsage(THREE.DynamicDrawUsage);
  const pAlphaA = new THREE.BufferAttribute(new Float32Array(PART_MAX), 1).setUsage(THREE.DynamicDrawUsage);
  const pPos = pPosA.array, pCol = pColA.array, pSize = pSizeA.array, pAlpha = pAlphaA.array;
  const pVel = new Float32Array(PART_MAX * 3), pBase = new Float32Array(PART_MAX * 3);
  const pLife = new Float32Array(PART_MAX), pMax = new Float32Array(PART_MAX), pS0 = new Float32Array(PART_MAX);
  const pKind = new Uint8Array(PART_MAX);
  let pHead = 0, pHi = 0;
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', pPosA);
  pGeo.setAttribute('aColor', pColA);
  pGeo.setAttribute('aSize', pSizeA);
  pGeo.setAttribute('aAlpha', pAlphaA);
  pGeo.setDrawRange(0, 0);
  geoms.push(pGeo);
  const pMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1000 } },
    vertexShader: PART_VS, fragmentShader: PART_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = add(new THREE.Points(pGeo, pMat));
  points.frustumCulled = false;

  function emitPart(x, y, z, vx, vy, vz, life, size, kind, r, g, b) {
    const i = pHead;
    pHead = (pHead + 1) % PART_MAX;
    if (i >= pHi) pHi = i + 1;
    const i3 = i * 3;
    pPos[i3] = x; pPos[i3 + 1] = y; pPos[i3 + 2] = z;
    pVel[i3] = vx; pVel[i3 + 1] = vy; pVel[i3 + 2] = vz;
    pLife[i] = life; pMax[i] = life; pS0[i] = size; pKind[i] = kind;
    pBase[i3] = r; pBase[i3 + 1] = g; pBase[i3 + 2] = b;
  }

  // ---------- debris shards ----------
  const S = new Float32Array(SHARD_MAX * SHARD_STRIDE); // 0-2 pos, 3-5 vel, 6-8 axis, 9 spin, 10 life, 11 maxLife, 12 scale, 13 t
  let sHead = 0, sHi = 0;
  const shardGeo = new THREE.TetrahedronGeometry(1, 0).toNonIndexed();
  shardGeo.computeVertexNormals();
  const triCount = shardGeo.attributes.position.count / 3;
  const bary = new Float32Array(triCount * 9);
  for (let t = 0; t < triCount; t++) for (let k = 0; k < 3; k++) bary[(t * 3 + k) * 3 + k] = 1;
  shardGeo.setAttribute('bary', new THREE.BufferAttribute(bary, 3));
  geoms.push(shardGeo);
  const shardMat = new THREE.ShaderMaterial({
    uniforms: { uBase: { value: new THREE.Vector3(0.34, 0.33, 0.36) } },
    vertexShader: SHARD_VS, fragmentShader: SHARD_FS,
  });
  const shards = add(instanced(shardGeo, shardMat, SHARD_MAX));

  // ---------- sprite flashes, hex shield bubbles, rings ----------
  const flashPool = makePool(FLASH_MAX, () => {
    const mat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const spr = add(new THREE.Sprite(mat));
    spr.visible = false;
    return { spr, t: 0, life: 0, s0: 1, s1: 1 };
  });
  const shieldPool = makePool(SHIELD_MAX, () => {
    const mat = new THREE.SpriteMaterial({ map: hexTex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const spr = add(new THREE.Sprite(mat));
    spr.visible = false;
    return { spr, t: 0, life: 0, s0: 1, s1: 1 };
  });
  const ringGeo = new THREE.RingGeometry(0.955, 1, 56);
  geoms.push(ringGeo);
  const ringPool = makePool(RING_MAX, () => {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const mesh = add(new THREE.Mesh(ringGeo, mat));
    mesh.visible = false;
    mesh.frustumCulled = false;
    return { mesh, mat, t: 0, life: 0, r0: 1, r1: 1, flat: false };
  });
  const pending = makePool(PENDING_MAX, () => ({ t: 0, life: 0, x: 0, y: 0, z: 0, size: 1 }));
  const impacts = makePool(IMPACT_MAX, () => ({ t: 0, x: 0, y: 0, z: 0, sh: false, on: false }));

  function flash(pool, x, y, z, life, s0, s1, r, g, b, hdr) {
    const f = nextItem(pool);
    f.t = 0; f.life = life; f.s0 = s0; f.s1 = s1;
    f.spr.position.set(x, y, z);
    f.spr.material.color.setRGB(r * hdr, g * hdr, b * hdr);
    f.spr.material.opacity = 1;
    f.spr.scale.setScalar(s0);
    f.spr.visible = true;
  }
  function ring(x, y, z, life, r0, r1, r, g, b, hdr, flat) {
    const q = nextItem(ringPool);
    q.t = 0; q.life = life; q.r0 = r0; q.r1 = r1; q.flat = flat;
    q.mesh.position.set(x, y, z);
    if (flat) q.mesh.quaternion.copy(Q_FLAT);
    q.mat.color.setRGB(r * hdr, g * hdr, b * hdr);
    q.mat.opacity = 1;
    q.mesh.scale.setScalar(r0);
    q.mesh.visible = true;
  }

  // ---------- impacts ----------
  /** Hull hit (orange flash + sparks) or shield hit (cyan hex ripple + sparks) at the moment the tracer arrives. */
  function doImpact(x, y, z, sh) {
    if (sh) {
      for (let k = 0; k < 6; k++) {
        randDir();
        const sp = rr(10, 30);
        emitPart(x, y, z, _rnd.x * sp, _rnd.y * sp, _rnd.z * sp, rr(0.22, 0.4), rr(0.4, 0.7), 0, CYAN[0], CYAN[1], CYAN[2]);
      }
      flash(shieldPool, x, y, z, 0.45, 3, 7, CYAN[0], CYAN[1], CYAN[2], 1.5);
      return;
    }
    // orange burst with a white-hot core: readable at 200 units (>= 6 px)
    flash(flashPool, x, y, z, 0.22, 2.2, 4.4, 1.0, 0.55, 0.2, 1.2);
    flash(flashPool, x, y, z, 0.12, 1.0, 2.0, 1.0, 0.95, 0.85, 1.3);
    for (let k = 0; k < 8; k++) {
      randDir();
      const sp = rr(14, 48);
      emitPart(x, y, z, _rnd.x * sp, _rnd.y * sp, _rnd.z * sp, rr(0.22, 0.42), rr(0.45, 0.85), 0, SPARK_HOT[0], SPARK_HOT[1], SPARK_HOT[2]);
    }
  }
  function scheduleImpact(x, y, z, delay, sh) {
    if (!(delay > 0.001)) { doImpact(x, y, z, sh); return; }
    const q = nextItem(impacts);
    q.t = delay; q.x = x; q.y = y; q.z = z; q.sh = sh; q.on = true;
  }
  function stepImpacts(dt) {
    for (const q of impacts.items) {
      if (!q.on) continue;
      q.t -= dt;
      if (q.t <= 0) { q.on = false; doImpact(q.x, q.y, q.z, q.sh); }
    }
  }

  // ---------- spawning gameplay effects ----------
  function fire(e) {
    LS.ok = false;
    const f = e.from, t = e.to;
    if (!f || !t) return;
    const dx = t.x - f.x, dy = t.y - f.y, dz = t.z - f.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < 1e-3) return;
    const ux = dx / dist, uy = dy / dist, uz = dz / dist;
    const base = shotColorOf(e.owner);
    // start on the shooter's hull edge (turret plasma already starts on the planet surface)
    const muzzle = e.weapon === 'turret' ? 0 : (KIND_R[e.weapon] || 1.5);
    const r = Math.min(muzzle, dist * 0.5);
    const sx = f.x + ux * r, sy = f.y + uy * r, sz = f.z + uz * r;
    if (e.weapon === 'beam') {
      addBeam(sx, sy, sz, ux, uy, uz, dist - r - TGT_R.beam * 0.5, base);
      LS.ok = true; LS.beam = true;
      return;
    }
    // stop on the target's hull edge (not its centre), so the impact is visible
    const tr = Math.min(TGT_R[e.weapon] || 1.5, Math.max(0, dist - r) * 0.5);
    const L = Math.max(0.1, dist - r - tr);
    const ex = sx + ux * L, ey = sy + uy * L, ez = sz + uz * L;
    const kind = e.weapon === 'turret' ? 2 : e.weapon === 'heavy' ? 1 : 0;
    const dur = Math.max(BOLT_MIN_TIME, L / BOLT_SPEED);
    // lasers fire 4 short dashes one after another (readable bursts); heavy and turret shots stay single
    const nd = kind === 0 ? 4 : 1;
    if (bn + nd > BOLT_MAX) { LS.ok = false; return; }
    for (let k = 0; k < nd; k++) {
      const o = bn * BOLT_STRIDE;
      bn++;
      B[o] = sx; B[o + 1] = sy; B[o + 2] = sz;
      B[o + 3] = ex; B[o + 4] = ey; B[o + 5] = ez;
      B[o + 6] = -k * 0.035;            // negative: this dash is not launched yet
      B[o + 7] = dur;
      B[o + 8] = kind === 0 ? 7 : kind === 1 ? 24 : 0;
      B[o + 9] = kind === 0 ? 1.3 : kind === 1 ? 2.1 : 6.5;
      B[o + 13] = kind;
      B[o + 14] = ux; B[o + 15] = uy; B[o + 16] = uz;
      B[o + 20] = L;
      // faction hue kept; head brightness comes from the shader gradient
      if (kind === 1) _col.copy(base).lerp(ORANGE, 0.55).multiplyScalar(1.5);
      else if (kind === 2) _col.copy(base).lerp(WHITE, 0.2).multiplyScalar(1.5);
      else _col.copy(base).multiplyScalar(1.6);
      storeCol(B, o + 10, _col);
      _col.copy(base).lerp(WHITE, kind === 1 ? 0.3 : 0.2).multiplyScalar(1.5);
      storeCol(B, o + 17, _col);
    }
    // thin afterglow from muzzle to impact: the eye links shooter and target for 0.12 s
    emitLine(sx, sy, sz, ex, ey, ez, 0.12, base.r * 0.55, base.g * 0.55, base.b * 0.55);
    LS.ok = true; LS.beam = false; LS.x = ex; LS.y = ey; LS.z = ez; LS.dur = dur;
  }

  function addBeam(sx, sy, sz, ux, uy, uz, len, base) {
    if (beamN >= BEAM_MAX || len < 0.5) return;
    const o = beamN * BEAM_STRIDE;
    beamN++;
    BM[o] = sx; BM[o + 1] = sy; BM[o + 2] = sz;
    BM[o + 3] = ux; BM[o + 4] = uy; BM[o + 5] = uz;
    BM[o + 6] = len; BM[o + 7] = 0;
    _col.copy(base).multiplyScalar(0.9);              // home-planet pass: beam no longer overexposed (was 1.4 / 1.7)
    storeCol(BM, o + 8, _col);
    _col.copy(base).lerp(WHITE, 0.3).multiplyScalar(1.15);
    storeCol(BM, o + 11, _col);
  }

  /** Burning impact point at the end of a beam (one-shot flash + sparks when the beam reaches the target). */
  function beamImpact(o) {
    const len = BM[o + 6];
    const x = BM[o] + BM[o + 3] * len, y = BM[o + 1] + BM[o + 4] * len, z = BM[o + 2] + BM[o + 5] * len;
    flash(flashPool, x, y, z, 0.38, 4.5, 9, 1.0, 0.55, 0.2, 1.4);
    for (let k = 0; k < 8; k++) {
      randDir();
      const sp = rr(12, 34);
      emitPart(x, y, z, _rnd.x * sp, _rnd.y * sp, _rnd.z * sp, rr(0.25, 0.5), rr(0.5, 0.9), 0, SPARK_HOT[0], SPARK_HOT[1], SPARK_HOT[2]);
    }
  }
  function beamSparks(o) {
    const len = BM[o + 6];
    const x = BM[o] + BM[o + 3] * len, y = BM[o + 1] + BM[o + 4] * len, z = BM[o + 2] + BM[o + 5] * len;
    for (let k = 0; k < 2; k++) {
      randDir();
      const sp = rr(10, 28);
      emitPart(x, y, z, _rnd.x * sp, _rnd.y * sp, _rnd.z * sp, rr(0.2, 0.45), rr(0.5, 0.8), 0, SPARK_HOT[0], SPARK_HOT[1], SPARK_HOT[2]);
    }
  }

  function hit(e) {
    const sh = !!e.shield;
    if (LS.ok) {
      LS.ok = false;
      if (LS.beam) return;          // beams burn their own impact point
      scheduleImpact(LS.x, LS.y, LS.z, LS.dur, sh);
      return;
    }
    if (e.pos) scheduleImpact(e.pos.x, e.pos.y, e.pos.z, 0, sh);
  }

  function spawnShard(x, y, z, s) {
    const i = sHead;
    sHead = (sHead + 1) % SHARD_MAX;
    if (i >= sHi) sHi = i + 1;
    const o = i * SHARD_STRIDE;
    const sp = rr(6, 16) * (0.6 + 0.25 * s);
    randDir();
    S[o] = x + _rnd.x * s * 0.35; S[o + 1] = y + _rnd.y * s * 0.35; S[o + 2] = z + _rnd.z * s * 0.35;
    S[o + 3] = _rnd.x * sp; S[o + 4] = _rnd.y * sp; S[o + 5] = _rnd.z * sp;
    randDir();
    S[o + 6] = _rnd.x; S[o + 7] = _rnd.y; S[o + 8] = _rnd.z;
    S[o + 9] = rr(2, 7) * (Math.random() < 0.5 ? -1 : 1);
    const life = rr(1.1, 1.9);
    S[o + 10] = life; S[o + 11] = life;
    S[o + 12] = rr(0.5, 1.0) * (0.5 + 0.22 * s);
    S[o + 13] = 0;
  }

  /** Big hits get a shake; destroyers also get a slow-motion beat when the camera is close. */
  function shakeFor(x, y, z, size) {
    if (!FEATURES.fxShake) return;
    const cp = camera.position;
    const dx = cp.x - x, dy = cp.y - y, dz = cp.z - z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (size >= 8) {
      if (d < 600) {
        bus.emit('camera:shake', { strength: 0.6, duration: 0.6 });
        bus.emit('fx:slowmo', { scale: 0.35, duration: 0.5 });
      }
    } else if (d < 320) {
      // wow pass: a cruiser blowing up close to the camera gets its own short beat
      bus.emit('camera:shake', { strength: 0.42, duration: 0.45 });
      bus.emit('fx:slowmo', { scale: 0.55, duration: 0.3 });
    } else if (d < 900) {
      bus.emit('camera:shake', { strength: 0.25, duration: 0.3 });
    }
  }

  function explode(x, y, z, size, secondary) {
    const s = Math.min(16, Math.max(1.8, (size || 2) * RENDER.shipScale)); // ×shipScale = drawn size
    if (!secondary && (size || 0) >= 4) shakeFor(x, y, z, size);
    // orange fireball flash and a faint orange shock ring (no white veil)
    // readability pass: smaller fireball flash, faint shock ring (the fight must stay readable through it)
    flash(flashPool, x, y, z, 0.4, 1.4 + s * 1.0, 3 + s * 1.5, 1.0, 0.45, 0.12, 0.85);   // audit: orange core, no white-out
    ring(x, y, z, 0.5, 0.5 + s * 0.3, 2 + s * 1.6, 1.0, 0.5, 0.2, 0.3, false);
    // dense fireball: particles that start orange, turn red, then become smoke
    const nFire = Math.min(60, 10 + Math.round(s * 3));
    for (let k = 0; k < nFire; k++) {
      randDir();
      const sp = rr(2, 9) * (0.5 + 0.3 * s);
      emitPart(x + _rnd.x * s * 0.3, y + _rnd.y * s * 0.3, z + _rnd.z * s * 0.3,
        _rnd.x * sp, _rnd.y * sp, _rnd.z * sp, rr(0.5, 0.95), rr(1.0, 1.8) * (0.6 + 0.35 * s), 1, 0, 0, 0);
    }
    const nSpark = Math.min(40, 6 + Math.round(s * 1.6));
    for (let k = 0; k < nSpark; k++) {
      randDir();
      const sp = rr(14, 40) * (0.7 + 0.2 * s);
      emitPart(x, y, z, _rnd.x * sp, _rnd.y * sp, _rnd.z * sp,
        rr(0.3, 0.6), rr(0.4, 0.8) * (0.7 + 0.15 * s), 0, SPARK_HOT[0], SPARK_HOT[1], SPARK_HOT[2]);
    }
    const nSmoke = Math.min(24, 3 + Math.round(s * 0.6));
    for (let k = 0; k < nSmoke; k++) {
      randDir();
      const sp = rr(1, 4) * (0.5 + 0.3 * s);
      emitPart(x, y, z, _rnd.x * sp, _rnd.y * sp, _rnd.z * sp,
        rr(1.2, 1.8), rr(2, 3) * (0.6 + 0.4 * s), 2, 0.22, 0.1, 0.08);
    }
    const nShard = Math.min(18, Math.max(6, Math.round(6 + s * 0.9)));
    for (let k = 0; k < nShard; k++) spawnShard(x, y, z, s);
    if (!secondary && s >= 4) {
      // battle-camera pass: big hulls break up in a chain of blasts (1 for a bomber, up to 5 for a destroyer)
      const n = s >= 12 ? 5 : s >= 7 ? 3 : 1;
      for (let k = 0; k < n; k++) {
        const p = nextItem(pending);
        p.t = 0.22 + k * rr(0.16, 0.3); p.life = 1;
        p.x = x + rr(-1, 1) * s * 1.2; p.y = y + rr(-0.5, 0.5) * s * 0.6; p.z = z + rr(-1, 1) * s * 1.2;
        p.size = s * (k === n - 1 && n > 1 ? 0.95 : 0.6);
      }
    }
  }

  function onSpawn(e) {
    const p = e.pos;
    if (!p) return;
    const c = colorOf(e.owner);
    flash(flashPool, p.x, p.y, p.z, 0.3, 3, 7, c.r, c.g, c.b, 1.6);
    ring(p.x, p.y, p.z, 0.45, 0.5, 7, c.r, c.g, c.b, 1.6, false);
  }

  /** Capture: expanding shockwave rings + an upward fountain of particles in the new owner's colour. */
  function onCaptured(e) {
    const p = world.planets && world.planets[e.planetId];
    if (!p || !p.pos) return;
    const c = colorOf(e.owner);
    const R = p.radius || 10;
    const cx = p.pos.x, cy = p.pos.y, cz = p.pos.z;
    flash(flashPool, cx, cy, cz, 0.7, R * 1.1, R * 2.4, c.r, c.g, c.b, 0.85);   // wow pass: no white-out in the close capture shot
    ring(cx, cy, cz, 1.8, R * 1.1, R * 3.4 + 30, c.r, c.g, c.b, 1.6, true);
    ring(cx, cy, cz, 1.2, R * 1.0, R * 2.2, c.r, c.g, c.b, 1.6, false);
    for (let k = 0; k < 90; k++) {
      randDir();
      if (_rnd.y < 0) _rnd.y = -_rnd.y;          // upper hemisphere
      const vy = rr(22, 46) * (0.8 + 0.02 * R);
      emitPart(cx + _rnd.x * R * 1.02, cy + _rnd.y * R * 1.02, cz + _rnd.z * R * 1.02,
        _rnd.x * rr(3, 10), vy, _rnd.z * rr(3, 10),
        rr(1.4, 2.6), rr(1.2, 2.2) * (0.6 + R * 0.04), 3, c.r, c.g, c.b);
    }
  }

  function onDome(e) {
    const p = e.pos;
    if (!p) return;
    ring(p.x, p.y, p.z, 0.6, 2, 18, CYAN[0], CYAN[1], CYAN[2], 1.6, false);
    flash(flashPool, p.x, p.y, p.z, 0.4, 4, 8, CYAN[0], CYAN[1], CYAN[2], 1.6);
  }

  function onTurretDown(e) {
    const p = world.planets && world.planets[e.planetId];
    if (!p || !p.pos) return;
    randDir();
    const R = p.radius || 10;
    explode(p.pos.x + _rnd.x * R, p.pos.y + _rnd.y * R, p.pos.z + _rnd.z * R, 2.5, false);
  }

  // ---------- thin line segments with life (tracer afterglow, EMP arcs, afterburner streaks, markers) ----------
  const lineP = new Float32Array(LSEG_MAX * 6), lineC = new Float32Array(LSEG_MAX * 6);
  const lineLife = new Float32Array(LSEG_MAX), lineMax = new Float32Array(LSEG_MAX), lineBase = new Float32Array(LSEG_MAX * 3);
  let lineHead = 0, lineHi = 0;
  const linePA = new THREE.BufferAttribute(lineP, 3).setUsage(THREE.DynamicDrawUsage);
  const lineCA = new THREE.BufferAttribute(lineC, 3).setUsage(THREE.DynamicDrawUsage);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', linePA);
  lineGeo.setAttribute('color', lineCA);
  lineGeo.setDrawRange(0, 0);
  geoms.push(lineGeo);
  const lineSeg = add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  lineSeg.frustumCulled = false;

  function emitLine(x0, y0, z0, x1, y1, z1, life, r, g, b) {
    const i = lineHead;
    lineHead = (lineHead + 1) % LSEG_MAX;
    if (i >= lineHi) lineHi = i + 1;
    const j = i * 6;
    lineP[j] = x0; lineP[j + 1] = y0; lineP[j + 2] = z0; lineP[j + 3] = x1; lineP[j + 4] = y1; lineP[j + 5] = z1;
    lineLife[i] = life; lineMax[i] = life;
    const k = i * 3;
    lineBase[k] = r; lineBase[k + 1] = g; lineBase[k + 2] = b;
  }
  function stepLines(dt) {
    for (let i = 0; i < lineHi; i++) {
      const L = lineLife[i];
      let f = 0;
      if (L > 0) { const nl = L - dt; lineLife[i] = nl > 0 ? nl : 0; f = nl > 0 ? nl / lineMax[i] : 0; }
      const k = i * 3, j = i * 6;
      const r = lineBase[k] * f, g = lineBase[k + 1] * f, b = lineBase[k + 2] * f;
      lineC[j] = r; lineC[j + 1] = g; lineC[j + 2] = b; lineC[j + 3] = r; lineC[j + 4] = g; lineC[j + 5] = b;
    }
    lineGeo.setDrawRange(0, lineHi * 2);
    touch(linePA, lineHi * 6); touch(lineCA, lineHi * 6);
  }

  // ---------- immediate-mode pools: rebuilt every frame by stepAtt / stepMissiles ----------
  const imSprites = [], imRings = [], imCyls = [], imSpheres = [];
  for (let i = 0; i < IM_SPR; i++) {
    const sp = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    sp.visible = false; imSprites.push(sp);
  }
  for (let i = 0; i < IM_RING; i++) {
    const m = add(new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })));
    m.visible = false; m.frustumCulled = false; imRings.push(m);
  }
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
  geoms.push(cylGeo);
  for (let i = 0; i < IM_CYL; i++) {
    const m = add(new THREE.Mesh(cylGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })));
    m.visible = false; m.frustumCulled = false; imCyls.push(m);
  }
  const sphGeo = new THREE.SphereGeometry(1, 24, 16);
  geoms.push(sphGeo);
  const hexBubble = makeHexTexture();
  hexBubble.wrapS = hexBubble.wrapT = THREE.RepeatWrapping;
  hexBubble.repeat.set(3, 2);
  for (let i = 0; i < IM_SPH; i++) {
    const m = add(new THREE.Mesh(sphGeo, new THREE.MeshBasicMaterial({ map: hexBubble, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })));
    m.visible = false; m.frustumCulled = false; imSpheres.push(m);
  }
  let nSpr = 0, nRing = 0, nCyl = 0, nSph = 0, nMiss = 0;
  function imBegin() { nSpr = 0; nRing = 0; nCyl = 0; nSph = 0; nMiss = 0; }
  function imSpr(x, y, z, s, r, g, b, op) {
    if (nSpr >= IM_SPR || op <= 0.002) return;
    const m = imSprites[nSpr++];
    m.position.set(x, y, z); m.scale.setScalar(s);
    m.material.color.setRGB(r, g, b); m.material.opacity = Math.min(1, op);
    m.visible = true;
  }
  function imRing(x, y, z, R, flat, r, g, b, op) {
    if (nRing >= IM_RING || op <= 0.002 || R <= 0) return;
    const m = imRings[nRing++];
    m.position.set(x, y, z);
    if (flat) m.quaternion.copy(Q_FLAT); else m.quaternion.copy(camera.quaternion);
    m.scale.setScalar(R);
    m.material.color.setRGB(r, g, b); m.material.opacity = Math.min(1, op);
    m.visible = true;
  }
  function imCyl(ax, ay, az, bx, by, bz, rad, r, g, b, op) {
    if (nCyl >= IM_CYL || op <= 0.002) return;
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-3) return;
    const m = imCyls[nCyl++];
    _dir.set(dx / len, dy / len, dz / len);
    m.quaternion.setFromUnitVectors(AXIS_Y, _dir);
    m.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
    m.scale.set(rad, len, rad);
    m.material.color.setRGB(r, g, b); m.material.opacity = Math.min(1, op);
    m.visible = true;
  }
  function imSphere(x, y, z, R, r, g, b, op) {
    if (nSph >= IM_SPH || op <= 0.002) return;
    const m = imSpheres[nSph++];
    m.position.set(x, y, z); m.scale.setScalar(R);
    m.material.color.setRGB(r, g, b); m.material.opacity = Math.min(1, op);
    m.visible = true;
  }
  function imEnd() {
    for (let i = nSpr; i < IM_SPR; i++) imSprites[i].visible = false;
    for (let i = nRing; i < IM_RING; i++) imRings[i].visible = false;
    for (let i = nCyl; i < IM_CYL; i++) imCyls[i].visible = false;
    for (let i = nSph; i < IM_SPH; i++) imSpheres[i].visible = false;
    missMesh.count = nMiss;
    touch(missMesh.instanceMatrix, nMiss * 16);
  }

  // ---------- attachments: timed power / ability effects ----------
  const ATT = [];
  for (let i = 0; i < ATT_MAX; i++) ATT.push({ k: 0, id: null, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, age: 0, life: 1, aux: 0 });
  let attNext = 0;
  function findAtt(k, id, x, y, z) {
    for (let i = 0; i < ATT_MAX; i++) {
      const a = ATT[i];
      if (a.k !== k) continue;
      if (id != null) { if (a.id === id) return a; continue; }
      if (a.id == null) {
        const dx = a.x - x, dy = a.y - y, dz = a.z - z;
        if (dx * dx + dy * dy + dz * dz < 4) return a;
      }
    }
    return null;
  }
  /** Adds (or refreshes) a timed effect. Ship-attached effects follow the ship; point effects stay put. */
  function attach(k, id, x, y, z, life, aux, tx, ty, tz) {
    let a = findAtt(k, id, x, y, z);
    if (!a) {
      for (let i = 0; i < ATT_MAX && !a; i++) if (ATT[i].k === 0) a = ATT[i];
      if (!a) { a = ATT[attNext]; attNext = (attNext + 1) % ATT_MAX; }
    }
    a.k = k; a.id = id; a.x = x; a.y = y; a.z = z; a.age = 0; a.life = life; a.aux = aux;
    a.tx = tx || 0; a.ty = ty || 0; a.tz = tz || 0;
    return a;
  }
  /** Interpolated display position of a ship (sets _ap); returns the ship or null if gone. */
  function shipAt(id) {
    const s = world.shipsById.get(id);
    if (!s || s.dead) return null;
    const al = world.alpha ?? 1;
    _ap.set(s.ppos.x + (s.pos.x - s.ppos.x) * al, s.ppos.y + (s.pos.y - s.ppos.y) * al, s.ppos.z + (s.pos.z - s.ppos.z) * al);
    return s;
  }
  function camBasis() {
    _cr.set(1, 0, 0).applyQuaternion(camera.quaternion);
    _cu.set(0, 1, 0).applyQuaternion(camera.quaternion);
  }
  /** Short chevron '^' in the camera plane, apex at (cx,cy,cz). */
  function chevron(cx, cy, cz, w, h, r, g, b, life) {
    const lx = cx - _cr.x * w - _cu.x * h, ly = cy - _cr.y * w - _cu.y * h, lz = cz - _cr.z * w - _cu.z * h;
    const rx = cx + _cr.x * w - _cu.x * h, ry = cy + _cr.y * w - _cu.y * h, rz = cz + _cr.z * w - _cu.z * h;
    emitLine(lx, ly, lz, cx, cy, cz, life, r, g, b);
    emitLine(cx, cy, cz, rx, ry, rz, life, r, g, b);
  }

  function stepAtt(dt, live) {
    camBasis();
    for (let i = 0; i < ATT_MAX; i++) {
      const a = ATT[i];
      if (a.k === 0) continue;
      a.age += dt;
      if (a.age >= a.life) { a.k = 0; continue; }
      const f = a.age / a.life;
      let px = a.x, py = a.y, pz = a.z, s = null;
      if (a.id != null) {
        s = shipAt(a.id);
        if (s) { px = _ap.x; py = _ap.y; pz = _ap.z; }
        else if (a.k !== K_CHEV) { a.k = 0; continue; }
      }
      const S = s ? SHIPS[s.type].size * RENDER.shipScale : 1;
      switch (a.k) {
        case K_SHIELD: {   // emergency shield: hex bubble around the ship
          const R = S * 0.62 * (1 + 0.025 * Math.sin(a.age * 7));
          imSphere(px, py, pz, R, 0.8, 1.2, 1.2, 0.5 * Math.min(1, a.age * 5) * Math.min(1, (a.life - a.age) * 2));
          break;
        }
        case K_BURN: {     // afterburner: blue flame at the nozzle and speed streaks behind
          const fx = Math.cos(s.yaw), fz = Math.sin(s.yaw);
          const bx = px - fx * S * 0.55, bz = pz - fz * S * 0.55;
          const fade = Math.min(1, a.age * 6) * Math.min(1, (a.life - a.age) * 1.5);
          imSpr(bx, py, bz, S * (0.8 + 0.3 * Math.random()), 0.45, 0.8, 1.5, 0.85 * fade);
          if (live) {
            const L = rr(8, 18), off = rr(-1, 1) * S * 0.35;
            const x0 = bx - fz * off, z0 = bz + fx * off;
            emitLine(x0, py, z0, x0 - fx * L, py, z0 - fz * L, 0.22, 0.4, 0.75, 1.4);
          }
          break;
        }
        case K_AURA: {     // overcharge: flickering orange aura and crackles
          const fl = 0.5 + 0.5 * Math.random();
          const fade = Math.min(1, a.age * 3) * Math.min(1, (a.life - a.age) * 2);
          imSpr(px, py, pz, S * 2.1 * (0.9 + 0.2 * fl), 1.2, 0.55, 0.18, (0.35 + 0.4 * fl) * fade);
          if (live && Math.random() < 0.5) {
            randDir();
            emitPart(px + _rnd.x * S * 0.7, py + _rnd.y * S * 0.7, pz + _rnd.z * S * 0.7, _rnd.x * 4, _rnd.y * 4, _rnd.z * 4, rr(0.15, 0.3), rr(0.5, 0.9), 0, 1.0, 0.55, 0.2);
          }
          break;
        }
        case K_REPAIR: {   // repair drones: pulsing green disc and orbiting motes
          const R = a.aux;
          const pulse = 0.5 + 0.5 * Math.sin(a.age * 5);
          const fade = Math.min(1, a.age * 2) * Math.min(1, (a.life - a.age) * 1.2);
          imSpr(px, py + 1, pz, R * 2, 0.3, 1.0, 0.45, 0.22 * fade * (0.6 + 0.4 * pulse));
          imRing(px, py + 0.5, pz, R, true, 0.35, 1.2, 0.5, 0.8 * fade * pulse);
          imRing(px, py + 0.5, pz, R * (0.5 + 0.5 * pulse), true, 0.3, 1.1, 0.45, 0.5 * fade);
          for (let k = 0; k < 6; k++) {
            const th = a.age * 1.2 + k * 1.047, rad = R * (0.45 + 0.2 * Math.sin(a.age * 2 + k));
            imSpr(px + Math.cos(th) * rad, py + 4 + 2.5 * Math.sin(a.age * 3 + k), pz + Math.sin(th) * rad, 2.4, 0.5, 1.3, 0.6, fade);
          }
          break;
        }
        case K_STASIS: {   // stasis field: icy translucent bubble with slow rings, fades at the end
          const R = a.aux;
          const fade = Math.min(1, a.age * 3) * Math.min(1, (a.life - a.age) * 1.5);
          const pulse = 0.5 + 0.5 * Math.sin(a.age * 2.2);
          imSpr(px, py, pz, R * 2.1, 0.55, 0.85, 1.3, 0.16 * fade);
          imRing(px, py, pz, R, true, 0.6, 0.95, 1.35, 0.42 * fade);
          imRing(px, py, pz, R * 0.98, false, 0.6, 0.95, 1.35, 0.22 * fade);
          imRing(px, py + R * 0.5, pz, R * 0.85, true, 0.6, 0.95, 1.35, 0.16 * fade * pulse);
          imRing(px, py - R * 0.5, pz, R * 0.85, true, 0.6, 0.95, 1.35, 0.16 * fade * (1 - pulse));
          break;
        }
        case K_SABO: {     // sabotaged planet: flickering red-orange ring with sparks while its defences are down
          const R = a.aux;
          const fade = Math.min(1, a.age * 4) * Math.min(1, (a.life - a.age) * 1.2);
          const fl = Math.random() < 0.15 ? 0.3 : 1;
          imRing(px, py, pz, R, true, 1.4, 0.45, 0.15, 0.6 * fade * fl);
          imRing(px, py, pz, R * 0.9, false, 1.4, 0.45, 0.15, 0.35 * fade * fl);
          if (live && Math.random() < 0.35) {
            randDir();
            emitPart(px + _rnd.x * R * 0.7, py + _rnd.y * R * 0.7, pz + _rnd.z * R * 0.7, _rnd.x * 12, Math.abs(_rnd.y) * 18, _rnd.z * 12, rr(0.3, 0.6), rr(0.6, 1.1), 0, 1.3, 0.55, 0.2);
          }
          break;
        }
        case K_WARN: {     // orbital strike warning: red ground circle pulsing faster, targeting beam from high above
          const R = a.aux, hz = 2 + 9 * f * f;
          const pulse = 0.5 + 0.5 * Math.sin(a.age * hz * 6.2832);
          imRing(px, py + 0.4, pz, R, true, 1.3, 0.18, 0.12, 0.35 + 0.5 * pulse);
          imRing(px, py + 0.4, pz, R * 0.55, true, 1.3, 0.2, 0.12, 0.2 + 0.5 * pulse);
          imSpr(px, py + 0.5, pz, R * 1.1, 1.0, 0.12, 0.08, 0.1 + 0.18 * pulse);
          imCyl(px, py + 420, pz, px, py, pz, 0.7, 1.3, 0.3, 0.2, (0.25 + 0.35 * Math.random()) * Math.min(1, a.age * 4));
          break;
        }
        case K_WARP: {     // jump charge: rings closing in on the ship, glow building
          const R0 = 70 * (1 - f) + 4;
          for (let k = 0; k < 2; k++) imRing(px, py, pz, R0 * (1 + 0.35 * k), false, 0.5, 0.85, 1.15, 0.8 * f * (0.5 + 0.5 * Math.sin(a.age * 12 + k)));
          imSpr(px, py, pz, 6 + 10 * f, 0.6, 1.0, 1.4, 0.2 + 0.6 * f);
          if (live && Math.random() < 0.6) {
            randDir();
            emitPart(px + _rnd.x * R0, py + _rnd.y * R0, pz + _rnd.z * R0, -_rnd.x * R0 * 2.5, -_rnd.y * R0 * 2.5, -_rnd.z * R0 * 2.5, rr(0.2, 0.35), rr(0.5, 0.9), 0, 0.4, 0.7, 1.0);
          }
          break;
        }
        case K_CANNON: {   // main cannon charge: sphere growing at the bow, sparks converging on it
          const bx = px + Math.cos(s.yaw) * S * 0.6, bz = pz + Math.sin(s.yaw) * S * 0.6;
          const g = f * f, rad = 1.0 + 4.5 * g;
          const pulse = 0.7 + 0.3 * Math.sin(a.age * (10 + 30 * f));
          imSpr(bx, py, bz, rad * 3.2, 1.2, 0.7, 0.3, 0.35 * pulse);
          imSpr(bx, py, bz, rad * 1.6, 1.6, 1.4, 0.95, 0.5 + 0.5 * f);
          if (live && Math.random() < 0.8) {
            randDir();
            const R1 = rad * 4 + 6;
            emitPart(bx + _rnd.x * R1, py + _rnd.y * R1, bz + _rnd.z * R1, -_rnd.x * R1 * 1.4, -_rnd.y * R1 * 1.4, -_rnd.z * R1 * 1.4, rr(0.2, 0.35), rr(0.5, 0.9), 0, 1.0, 0.85, 0.5);
          }
          break;
        }
        case K_CBEAM: {    // main cannon beam: thick, fades quickly; glow on the target
          const fin = Math.min(1, a.age * 18), fo = 1 - f;
          const rad = 3.5 * fin * (1 - 0.5 * f);
          imCyl(a.x, a.y, a.z, a.tx, a.ty, a.tz, rad * 2.4, 1.2, 0.55, 0.18, 0.55 * fo * fin);
          imCyl(a.x, a.y, a.z, a.tx, a.ty, a.tz, rad, 1.5, 1.4, 1.05, 0.95 * fo * fin);
          imSpr(a.tx, a.ty, a.tz, 14 * fin, 1.4, 1.0, 0.5, 0.6 * fo);
          break;
        }
        case K_COL: {      // orbital strike column: white-gold core, orange shell
          const fin = Math.min(1, a.age * 10), fo = 1 - f * f;
          const H = 320, rad = 7 * (0.6 + 0.4 * fin);
          imCyl(px, py, pz, px, py + H, pz, rad * 2.6, 1.2, 0.5, 0.18, 0.4 * fo * fin);
          imCyl(px, py, pz, px, py + H, pz, rad, 1.5, 1.4, 1.1, 0.95 * fo);
          imSpr(px, py + 4, pz, 34 * fin, 1.3, 1.0, 0.6, 0.45 * fo);
          break;
        }
        case K_CHEV: {     // rank-up: chevrons rising in the camera plane
          if (live) {
            for (let k = 0; k < 3; k++) {
              const rise = (a.age * 12 + k * 5) % 14;
              chevron(px, py + 6 + rise, pz, 3.2 - k * 0.4, 2.6, 1.5, 1.15, 0.45, 0.08);
            }
          }
          break;
        }
        default: break;
      }
    }
  }

  // ---------- cruiser missiles: quadratic arcs, smoke trail, explosion at arrival ----------
  const MS = new Float64Array(MISS_MAX * 10);   // 0 active, 1 age (negative = not launched), 2 flight, 3-5 src, 6-8 tgt, 9 apex
  const missMesh = add(new THREE.InstancedMesh(boltGeo, new THREE.MeshBasicMaterial({ color: 0xd8dde6 }), MISS_MAX));
  missMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  missMesh.frustumCulled = false;
  missMesh.count = 0;
  function launchMissile(sx, sy, sz, tx, ty, tz, delay) {
    for (let i = 0; i < MISS_MAX; i++) {
      const o = i * 10;
      if (MS[o] !== 0) continue;
      const dx = tx - sx, dy = ty - sy, dz = tz - sz;
      MS[o] = 1; MS[o + 1] = -delay; MS[o + 2] = 1.2;
      MS[o + 3] = sx; MS[o + 4] = sy; MS[o + 5] = sz;
      MS[o + 6] = tx; MS[o + 7] = ty; MS[o + 8] = tz;
      MS[o + 9] = 22 + 0.25 * Math.sqrt(dx * dx + dy * dy + dz * dz);
      return;
    }
  }
  function stepMissiles(dt, live) {
    for (let i = 0; i < MISS_MAX; i++) {
      const o = i * 10;
      if (MS[o] === 0) continue;
      MS[o + 1] += dt;
      const age = MS[o + 1];
      if (age < 0) continue;
      const p = age / MS[o + 2];
      const tx = MS[o + 6], ty = MS[o + 7], tz = MS[o + 8];
      if (p >= 1) {
        MS[o] = 0;
        explode(tx, ty, tz, 2.2, true);
        flash(flashPool, tx, ty, tz, 0.3, 3, 8, 1.2, 0.6, 0.25, 1.3);
        continue;
      }
      const q = 1 - p, sx = MS[o + 3], sy = MS[o + 4], sz = MS[o + 5];
      const mx = (sx + tx) * 0.5, my = (sy + ty) * 0.5 + MS[o + 9], mz = (sz + tz) * 0.5;
      const x = q * q * sx + 2 * q * p * mx + p * p * tx;
      const y = q * q * sy + 2 * q * p * my + p * p * ty;
      const z = q * q * sz + 2 * q * p * mz + p * p * tz;
      const dx = 2 * q * (mx - sx) + 2 * p * (tx - mx);
      const dy = 2 * q * (my - sy) + 2 * p * (ty - my);
      const dz = 2 * q * (mz - sz) + 2 * p * (tz - mz);
      if (nMiss < MISS_MAX) {
        _pos.set(x, y, z);
        _quat.setFromUnitVectors(AXIS_Z, _dir.set(dx, dy, dz).normalize());
        _scale.set(1.2, 1.2, 5);
        _mat.compose(_pos, _quat, _scale);
        missMesh.setMatrixAt(nMiss++, _mat);
      }
      imSpr(x, y, z, 2.6, 1.5, 1.15, 0.7, 1);
      if (live) {
        emitPart(x, y, z, rr(-1.5, 1.5), rr(-1.5, 1.5), rr(-1.5, 1.5), rr(0.6, 0.9), rr(1.6, 2.4), 2, 0.42, 0.42, 0.46);
        if (Math.random() < 0.35) emitPart(x, y, z, rr(-14, 14), rr(-14, 14), rr(-14, 14), rr(0.15, 0.3), rr(0.4, 0.7), 0, SPARK_HOT[0], SPARK_HOT[1], SPARK_HOT[2]);
      }
    }
  }

  /** EMP: crackling electric-blue arcs on every ship that is currently disabled. */
  function stepArcs(live) {
    if (!live) return;
    const al = world.alpha ?? 1;
    for (const s of world.ships) {
      if (s.dead || !(s.disabledUntil > world.t)) continue;
      const R = SHIPS[s.type].size * RENDER.shipScale * 0.55;
      const cx = s.ppos.x + (s.pos.x - s.ppos.x) * al, cy = s.ppos.y + (s.pos.y - s.ppos.y) * al, cz = s.ppos.z + (s.pos.z - s.ppos.z) * al;
      randDir();
      let x0 = cx + _rnd.x * R, y0 = cy + _rnd.y * R, z0 = cz + _rnd.z * R;
      for (let k = 0; k < 3; k++) {
        randDir();
        const x1 = cx + _rnd.x * R, y1 = cy + _rnd.y * R, z1 = cz + _rnd.z * R;
        emitLine(x0, y0, z0, x1, y1, z1, 0.1, 0.5, 0.95, 1.5);
        x0 = x1; y0 = y1; z0 = z1;
      }
    }
  }

  // ---------- power and ability handlers (event -> visuals, data-driven by id and phase) ----------
  function nearCam(x, y, z, d) {
    const cp = camera.position;
    const dx = cp.x - x, dy = cp.y - y, dz = cp.z - z;
    return dx * dx + dy * dy + dz * dz < d * d;
  }
  function shakeAt(x, y, z, strength, duration) {
    if (FEATURES.fxShake && nearCam(x, y, z, 900)) bus.emit('camera:shake', { strength, duration });
  }
  /** Target point of a cannon shot: target ship (current position), target point, or the event position. */
  function targetPoint(e) {
    const t = e.target;
    if (t && t.shipId != null && shipAt(t.shipId)) return _tp.copy(_ap);
    if (t && t.x != null) return _tp.set(t.x, t.y || 0, t.z || 0);
    if (e.pos) return _tp.set(e.pos.x, e.pos.y, e.pos.z);
    return null;
  }

  function orbitalImpact(p, R) {
    const w = findAtt(K_WARN, null, p.x, p.y, p.z);
    if (w) w.k = 0;
    attach(K_COL, null, p.x, p.y, p.z, 1.4, R);
    explode(p.x, p.y, p.z, 9, true);
    flash(flashPool, p.x, p.y + 6, p.z, 0.9, 16, 40, 1.2, 1.05, 0.7, 1.3);
    ring(p.x, p.y, p.z, 1.0, 5, R * 1.5, 1.2, 1.0, 0.6, 1.3, true);
    ring(p.x, p.y, p.z, 0.7, 6, 90, 1.2, 0.5, 0.2, 1.2, false);
    for (let k = 0; k < 40; k++) {
      randDir();
      const sp = rr(16, 50);
      emitPart(p.x, p.y + 2, p.z, _rnd.x * sp, Math.abs(_rnd.y) * sp, _rnd.z * sp, rr(0.4, 0.9), rr(0.6, 1.1), 0, 1.0, 0.85, 0.5);
    }
    shakeAt(p.x, p.y, p.z, 0.8, 0.8);
  }

  function warpArrive(p) {
    flash(flashPool, p.x, p.y, p.z, 0.6, 6, 22, 0.5, 0.8, 1.1, 1.4);
    ring(p.x, p.y, p.z, 0.7, 4, 46, 0.5, 0.85, 1.15, 1.3, true);
    ring(p.x, p.y, p.z, 0.5, 2, 22, 0.6, 0.9, 1.2, 1.3, false);
    for (let k = 0; k < 16; k++) {     // light streaks converging on the arrival point
      randDir();
      const L = rr(25, 60), dx = _rnd.x, dy = _rnd.y, dz = _rnd.z;
      emitLine(p.x + dx * L, p.y + dy * L, p.z + dz * L, p.x + dx * 6, p.y + dy * 6, p.z + dz * 6, rr(0.35, 0.6), 0.6, 0.9, 1.4);
    }
  }

  function onAbility(e) {
    const p = e.pos || null, ids = e.shipIds || null;
    const start = e.phase === 'start', charge = e.phase === 'charge', impact = e.phase === 'impact';
    switch (e.id) {
      case 'orbitalStrike':
        if (!p) break;
        if (start || (charge && !findAtt(K_WARN, null, p.x, p.y, p.z))) attach(K_WARN, null, p.x, p.y, p.z, 2.0, e.radius || 70);
        else if (impact) orbitalImpact(p, e.radius || 70);
        break;
      case 'emergencyShield':
        if (ids && start) for (const id of ids) attach(K_SHIELD, id, 0, 0, 0, 8, 0);
        break;
      case 'warpJump':
        if (ids && (start || charge)) for (const id of ids) attach(K_WARP, id, 0, 0, 0, 2.5, 0);
        if (p && impact) warpArrive(p);
        break;
      case 'repairDrones':
        if (p && start) attach(K_REPAIR, null, p.x, p.y, p.z, 10, e.radius || 90);
        break;
      case 'overcharge':
        if (ids && start) for (const id of ids) attach(K_AURA, id, 0, 0, 0, 10, 0);
        break;
      case 'stasisField':
        if (p && start) {
          const R = e.radius || 80;
          attach(K_STASIS, null, p.x, p.y, p.z, 5, R);
          ring(p.x, p.y, p.z, 0.7, 4, R * 1.1, 0.6, 0.95, 1.35, 1.3, true);
          flash(flashPool, p.x, p.y, p.z, 0.4, 6, R * 0.6, 0.6, 0.9, 1.4, 1.1);
        }
        break;
      case 'reinforcements':
        if (p && (start || charge)) ring(p.x, p.y, p.z, 1.0, 40, 6, 0.6, 0.9, 1.3, 1.2, true);
        if (p && impact) warpArrive(p);
        break;
      case 'sabotage':
        if (p && start) {
          const R = e.radius || 40;
          attach(K_SABO, null, p.x, p.y, p.z, 12, R);
          ring(p.x, p.y, p.z, 0.8, R * 0.6, R * 1.5, 1.4, 0.45, 0.15, 1.3, true);
          flash(flashPool, p.x, p.y, p.z, 0.5, R * 0.5, R * 1.2, 1.3, 0.5, 0.2, 1.0);
        }
        break;
      case 'afterburner':
        if (ids && start) for (const id of ids) attach(K_BURN, id, 0, 0, 0, 4, 0);
        break;
      case 'emp':
        if (p && start) {
          const R = e.radius || 70;
          ring(p.x, p.y, p.z, 0.7, 4, R, 0.4, 0.75, 1.3, 1.2, false);
          ring(p.x, p.y, p.z, 0.9, 3, R * 0.8, 0.4, 0.75, 1.3, 1.2, true);
          flash(flashPool, p.x, p.y, p.z, 0.35, 4, 10, 0.4, 0.8, 1.3, 1.2);
        }
        break;
      case 'missileBarrage':
        if (p && start) {
          const R = e.radius || 35;
          for (let k = 0; k < 10; k++) {
            let sx, sy, sz;
            if (ids && ids.length && shipAt(ids[k % ids.length])) { sx = _ap.x; sy = _ap.y; sz = _ap.z; }
            else { sx = p.x + rr(-8, 8); sy = p.y + 25; sz = p.z + rr(-8, 8); }
            const ang = Math.random() * Math.PI * 2, rad = R * Math.sqrt(Math.random());
            launchMissile(sx, sy, sz, p.x + Math.cos(ang) * rad, p.y, p.z + Math.sin(ang) * rad, k * 0.07 + Math.random() * 0.03);
          }
        }
        break;
      case 'mainCannon': {
        const shooter = ids && ids.length ? ids[0] : null;
        if (start || charge) { if (shooter != null) attach(K_CANNON, shooter, 0, 0, 0, 2.0, 0); }
        else if (impact) {
          // muzzle = bow of the shooting destroyer (read before targetPoint overwrites _ap)
          let mx = p ? p.x : 0, my = p ? p.y : 0, mz = p ? p.z : 0;
          const sh = shooter != null ? shipAt(shooter) : null;
          if (sh) {
            const bow = SHIPS[sh.type].size * RENDER.shipScale * 0.6;
            mx = _ap.x + Math.cos(sh.yaw) * bow; my = _ap.y; mz = _ap.z + Math.sin(sh.yaw) * bow;
          }
          const tp = targetPoint(e);
          if (!tp) break;
          attach(K_CBEAM, null, mx, my, mz, 0.9, 0, tp.x, tp.y, tp.z);
          explode(tp.x, tp.y, tp.z, 12, true);
          flash(flashPool, tp.x, tp.y, tp.z, 0.5, 8, 22, 1.4, 1.2, 0.8, 1.1);
          shakeAt(tp.x, tp.y, tp.z, 0.5, 0.5);
        }
        break;
      }
      default: break;
    }
  }

  function onRankUp(e) {
    const p = e.pos;
    if (!p) return;
    flash(flashPool, p.x, p.y, p.z, 0.55, 3, 9, 1.2, 0.95, 0.4, 1.3);
    ring(p.x, p.y, p.z, 0.8, 1, 12, 1.1, 0.9, 0.4, 1.4, false);
    for (let k = 0; k < 18; k++) {
      randDir();
      const sp = rr(10, 26);
      emitPart(p.x, p.y, p.z, _rnd.x * sp, _rnd.y * sp, _rnd.z * sp, rr(0.5, 0.9), rr(0.5, 0.9), 0, 1.0, 0.82, 0.35);
    }
    attach(K_CHEV, e.shipId != null ? e.shipId : null, p.x, p.y, p.z, 1.8, 0);
  }

  /** Piloted ship's kill: small X-shaped hit marker at the kill position, drawn in the camera plane. */
  function onPilotKill(e) {
    const p = e.pos;
    if (!p) return;
    camBasis();
    for (let k = 0; k < 4; k++) {
      const dx = HIT_DIRS[k][0], dy = HIT_DIRS[k][1];
      const ax = _cr.x * dx + _cu.x * dy, ay = _cr.y * dx + _cu.y * dy, az = _cr.z * dx + _cu.z * dy;
      emitLine(p.x + ax * 1.2, p.y + ay * 1.2, p.z + az * 1.2, p.x + ax * 3.4, p.y + ay * 3.4, p.z + az * 3.4, 0.45, 1.5, 0.9, 0.7);
    }
    flash(flashPool, p.x, p.y, p.z, 0.25, 1.5, 3.5, 1.4, 1.3, 1.1, 1.1);
  }

  function consume(events) {
    if (disposed || !events) return;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (world && eventHidden(world, e)) continue;   // exploration pass: no effects out of sight
      switch (e.type) {
        case 'fire': fire(e); break;
        case 'happening': {    // raid / mothership: hyperspace arrival flash at the edge of the system; boss death burst
          const q = e.pos;
          if (!q) break;
          if (e.phase === 'start' && (e.kind === 'raid' || e.kind === 'mothership')) { warpArrive(q); ring(q.x, q.y, q.z, 1.4, 10, 120, 1.0, 0.35, 0.4, 1.3, true); }
          if (e.kind === 'swarm' && e.phase === 'start') { ring(q.x, q.y, q.z, 2.2, 30, 320, 0.6, 1.4, 0.25, 1.4, true); ring(q.x, q.y, q.z, 1.4, 20, 160, 0.8, 1.6, 0.4, 1.2, true); }
          if (e.kind === 'swarm' && e.phase === 'end') { flash(flashPool, q.x, q.y, q.z, 1.4, 30, 200, 0.7, 1.4, 0.3, 1.6); ring(q.x, q.y, q.z, 2.0, 30, 280, 0.7, 1.4, 0.3, 1.4, true); bus.emit('fx:slowmo', { scale: 0.35, duration: 1.0 }); if (FEATURES.fxShake) bus.emit('camera:shake', { strength: 0.8, duration: 0.8 }); }
          if (e.phase === 'end' && e.kind === 'mothership') { flash(flashPool, q.x, q.y, q.z, 1.2, 20, 160, 1.0, 0.7, 0.4, 1.5); ring(q.x, q.y, q.z, 1.8, 20, 220, 1.0, 0.6, 0.3, 1.4, true); bus.emit('fx:slowmo', { scale: 0.35, duration: 1.0 }); }
          break;
        }
        case 'relic': {        // exploration: the artefact bursts into light when collected
          const q = e.pos;
          if (!q) break;
          const c = e.relicType === 'beacon' ? [0.35, 0.95, 1.0] : e.relicType === 'derelict' ? [1.0, 0.55, 0.25] : [1.0, 0.8, 0.3];
          flash(flashPool, q.x, q.y, q.z, 0.6, 6, 40, c[0], c[1], c[2], 1.4);
          ring(q.x, q.y, q.z, 1.2, 6, 70, c[0], c[1], c[2], 1.3, true);
          for (let k = 0; k < 50; k++) {
            randDir();
            emitPart(q.x, q.y, q.z, _rnd.x * rr(10, 30), Math.abs(_rnd.y) * rr(10, 30), _rnd.z * rr(10, 30), rr(0.8, 1.6), rr(0.8, 1.6), 3, c[0], c[1], c[2]);
          }
          break;
        }
        case 'replicate': {   // the Swarm rebuilds a wreck: green sparks converge, then a small flash
          const q = e.pos;
          if (!q) break;
          for (let k = 0; k < 26; k++) {
            randDir();
            const d = rr(8, 16);
            emitPart(q.x + _rnd.x * d, q.y + _rnd.y * d * 0.5, q.z + _rnd.z * d, -_rnd.x * d * 1.6, -_rnd.y * d * 0.8, -_rnd.z * d * 1.6, 0.6, rr(0.6, 1.1), 3, 0.6, 1.5, 0.3);
          }
          flash(flashPool, q.x, q.y, q.z, 0.35, 2, 14, 0.6, 1.5, 0.3, 1.2);
          break;
        }
        case 'assimilate': {  // the Swarm devours a building: green motes stream up from the surface
          const q = e.pos;
          if (!q) break;
          ring(q.x, q.y, q.z, 1.2, 20, 70, 0.5, 1.4, 0.25, 1.1, true);
          for (let k = 0; k < 40; k++) {
            randDir();
            emitPart(q.x + _rnd.x * 22, q.y + _rnd.y * 22, q.z + _rnd.z * 22, _rnd.x * 10, rr(14, 30), _rnd.z * 10, rr(0.8, 1.4), rr(0.7, 1.3), 3, 0.55, 1.5, 0.3);
          }
          break;
        }
        case 'archJump': {    // phase 6: the transit arch opens at both ends
          for (const q of [e.from, e.to]) {
            if (!q) continue;
            flash(flashPool, q.x, q.y || 0, q.z, 0.7, 10, 90, 0.5, 1.2, 1.8, 1.5);
            ring(q.x, q.y || 0, q.z, 1.4, 10, 140, 0.45, 1.0, 1.6, 1.3, true);
          }
          break;
        }
        case 'discover': {     // exploration: a sensor sweep washes over the newly found world
          const q = e.pos;
          if (!q) break;
          ring(q.x, q.y, q.z, 1.6, 20, 190, 0.35, 0.85, 1.0, 1.2, true);
          ring(q.x, q.y, q.z, 1.1, 10, 110, 0.6, 0.95, 1.0, 1.0, true);
          break;
        }
        case 'traitReward': {  // ruins / abandoned shipyard paid out
          const q = e.pos;
          if (!q) break;
          flash(flashPool, q.x, q.y, q.z, 0.8, 20, 120, 1.0, 0.85, 0.4, 1.4);
          ring(q.x, q.y, q.z, 1.5, 20, 160, 1.0, 0.8, 0.35, 1.3, true);
          break;
        }
        case 'rockHit': {      // the piloted ship scraped an asteroid
          const q = e.pos;
          if (!q) break;
          for (let k = 0; k < 14; k++) {
            randDir();
            emitPart(q.x, q.y, q.z, _rnd.x * 18, _rnd.y * 18, _rnd.z * 18, rr(0.3, 0.6), rr(0.4, 0.8), 0, 1.3, 0.8, 0.45);
          }
          if (FEATURES.fxShake && e.power > 0.15) bus.emit('camera:shake', { strength: 0.2 + 0.5 * e.power, duration: 0.3 });
          break;
        }
        case 'repairBeam': {   // support frigate: thin green link to the ship it repairs
          const f = e.from, t2 = e.to;
          if (!f || !t2) break;
          const dx = t2.x - f.x, dy = t2.y - f.y, dz = t2.z - f.z, L = Math.hypot(dx, dy, dz);
          if (L > 1) addBeam(f.x, f.y, f.z, dx / L, dy / L, dz / L, L, REPAIR_COL);
          break;
        }
        case 'hit': hit(e); break;
        case 'collide': onCollide(e); break;
        case 'explode': if (e.pos) explode(e.pos.x, e.pos.y, e.pos.z, e.size || 2, false); break;
        case 'spawn': onSpawn(e); break;
        case 'captured': onCaptured(e); break;
        case 'domeHit': onDome(e); break;
        case 'turretDown': onTurretDown(e); break;
        case 'ability': if (FEATURES.fxPowers) onAbility(e); break;
        case 'rankUp': if (FEATURES.fxPowers) onRankUp(e); break;
        case 'kill': if (FEATURES.fxPowers && e.piloted) onPilotKill(e); break;
        default: break;
      }
    }
  }

  // ---------- per-frame stepping ----------
  function stepBolts(dt) {
    let gi = 0, pi = 0;
    for (let i = 0; i < bn;) {
      const o = i * BOLT_STRIDE;
      B[o + 6] += dt;
      if (B[o + 6] < 0) { i++; continue; }      // laser dash not launched yet
      if (B[o + 6] >= B[o + 7]) {
        bn--;
        if (i !== bn) B.copyWithin(o, bn * BOLT_STRIDE, bn * BOLT_STRIDE + BOLT_STRIDE);
        continue;
      }
      const p = B[o + 6] / B[o + 7];
      const travel = p * B[o + 20];                       // distance covered from the muzzle
      const hx = B[o] + (B[o + 3] - B[o]) * p;
      const hy = B[o + 1] + (B[o + 4] - B[o + 1]) * p;
      const hz = B[o + 2] + (B[o + 5] - B[o + 2]) * p;
      const dx = B[o + 14], dy = B[o + 15], dz = B[o + 16];
      if (B[o + 13] === 2) {
        if (pi < PLASMA_MAX) {
          _pos.set(hx, hy, hz);
          _quat.identity();
          _scale.setScalar(B[o + 9]);
          _mat.compose(_pos, _quat, _scale);
          plasma.setMatrixAt(pi, _mat);
          putColor(plasma.instanceColor, pi, B, o + 10, 1);
          pi++;
        }
      } else if (gi < BOLT_MAX) {
        // the tail never reaches behind the muzzle: a fresh shot grows out of the hull
        const L = Math.min(B[o + 8], travel + 0.6), w = B[o + 9];
        if (L > 0.05) {
          _pos.set(hx - dx * L * 0.5, hy - dy * L * 0.5, hz - dz * L * 0.5);
          _quat.setFromUnitVectors(AXIS_Z, _dir.set(dx, dy, dz));
          _scale.set(w, w, L);
          _mat.compose(_pos, _quat, _scale);
          boltGlow.setMatrixAt(gi, _mat);
          _scale.set(w * 0.4, w * 0.4, L * 0.92);
          _mat.compose(_pos, _quat, _scale);
          boltCore.setMatrixAt(gi, _mat);
          putColor(boltGlow.instanceColor, gi, B, o + 10, 1);
          putColor(boltCore.instanceColor, gi, B, o + 17, 1);
          gi++;
        }
      }
      i++;
    }
    boltGlow.count = gi; boltCore.count = gi; plasma.count = pi;
    touch(boltGlow.instanceMatrix, gi * 16); touch(boltGlow.instanceColor, gi * 3);
    touch(boltCore.instanceMatrix, gi * 16); touch(boltCore.instanceColor, gi * 3);
    touch(plasma.instanceMatrix, pi * 16); touch(plasma.instanceColor, pi * 3);
  }

  function stepBeams(dt) {
    let oi = 0;
    for (let i = 0; i < beamN;) {
      const o = i * BEAM_STRIDE;
      const age0 = BM[o + 7];
      const age = age0 + dt;
      if (age >= BEAM_LIFE) {
        beamN--;
        if (i !== beamN) BM.copyWithin(o, beamN * BEAM_STRIDE, beamN * BEAM_STRIDE + BEAM_STRIDE);
        continue;
      }
      BM[o + 7] = age;
      if (age0 < BEAM_GROW && age >= BEAM_GROW) beamImpact(o);
      else if (age > BEAM_GROW && age < BEAM_HOLD_END && Math.random() < 0.7) beamSparks(o);
      const len = BM[o + 6];
      const le = len * Math.min(1, age / BEAM_GROW);     // grows from the muzzle to the target
      const fade = age < BEAM_HOLD_END ? 1 : Math.max(0, (BEAM_LIFE - age) / (BEAM_LIFE - BEAM_HOLD_END));
      const hw = 1.25 * (1 + 0.25 * Math.sin(age * 45));  // thin, flickering beam
      _dir.set(BM[o + 3], BM[o + 4], BM[o + 5]);
      _pos.set(BM[o] + BM[o + 3] * le * 0.5, BM[o + 1] + BM[o + 4] * le * 0.5, BM[o + 2] + BM[o + 5] * le * 0.5);
      _quat.setFromUnitVectors(AXIS_Y, _dir);
      _scale.set(hw, le, hw);
      _mat.compose(_pos, _quat, _scale);
      beamOuter.setMatrixAt(oi, _mat);
      _scale.set(hw * 0.35, le, hw * 0.35);
      _mat.compose(_pos, _quat, _scale);
      beamCore.setMatrixAt(oi, _mat);
      putColor(beamOuter.instanceColor, oi, BM, o + 8, fade);
      putColor(beamCore.instanceColor, oi, BM, o + 11, fade);
      oi++;
      i++;
    }
    beamOuter.count = oi; beamCore.count = oi;
    touch(beamOuter.instanceMatrix, oi * 16); touch(beamOuter.instanceColor, oi * 3);
    touch(beamCore.instanceMatrix, oi * 16); touch(beamCore.instanceColor, oi * 3);
  }

  function stepParticles(dt) {
    for (let i = 0; i < pHi; i++) {
      const i3 = i * 3;
      const L0 = pLife[i];
      if (L0 <= 0) { pSize[i] = 0; pAlpha[i] = 0; continue; }
      const L = L0 - dt;
      if (L <= 0) { pLife[i] = 0; pSize[i] = 0; pAlpha[i] = 0; continue; }
      pLife[i] = L;
      const a = 1 - L / pMax[i];
      const kind = pKind[i];
      const k = Math.exp(-PART_DRAG[kind] * dt);
      pVel[i3] *= k; pVel[i3 + 1] *= k; pVel[i3 + 2] *= k;
      pVel[i3 + 1] -= PART_GRAV[kind] * dt;
      pPos[i3] += pVel[i3] * dt; pPos[i3 + 1] += pVel[i3 + 1] * dt; pPos[i3 + 2] += pVel[i3 + 2] * dt;
      if (kind === 0) {
        pSize[i] = pS0[i] * (1 - 0.5 * a);
        pAlpha[i] = 1 - a;
        pCol[i3] = pBase[i3] * 1.6; pCol[i3 + 1] = pBase[i3 + 1] * 1.6; pCol[i3 + 2] = pBase[i3 + 2] * 1.6;
      } else if (kind === 1) {
        // fireball: bright orange -> deep orange -> red -> dark smoke; grows, then fades
        let r, g, b;
        if (a < 0.25) { const q = a / 0.25; r = 1; g = 0.78 - 0.36 * q; b = 0.35 - 0.25 * q; }
        else if (a < 0.6) { const q = (a - 0.25) / 0.35; r = 1 - 0.28 * q; g = 0.42 - 0.26 * q; b = 0.10 - 0.05 * q; }
        else { const q = Math.min(1, (a - 0.6) / 0.4); r = 0.72 - 0.54 * q; g = 0.16 - 0.09 * q; b = 0.05; }
        pCol[i3] = r * 1.5; pCol[i3 + 1] = g * 1.5; pCol[i3 + 2] = b * 1.5;
        pSize[i] = pS0[i] * (0.45 + 0.9 * Math.sqrt(a));
        pAlpha[i] = Math.pow(1 - a, 0.7);
      } else if (kind === 3) {
        // capture fountain: bright at launch, fades as it falls
        pCol[i3] = pBase[i3] * 1.6; pCol[i3 + 1] = pBase[i3 + 1] * 1.6; pCol[i3 + 2] = pBase[i3 + 2] * 1.6;
        pSize[i] = pS0[i] * (1 - 0.4 * a);
        pAlpha[i] = 1 - a * a;
      } else {
        pCol[i3] = pBase[i3]; pCol[i3 + 1] = pBase[i3 + 1]; pCol[i3 + 2] = pBase[i3 + 2];
        pSize[i] = pS0[i] * (0.6 + 1.6 * a);
        pAlpha[i] = 0.5 * (1 - a) * (1 - a);
      }
    }
    pGeo.setDrawRange(0, pHi);
    touch(pPosA, pHi * 3); touch(pColA, pHi * 3); touch(pSizeA, pHi); touch(pAlphaA, pHi);
  }

  function stepShards(dt) {
    const kd = Math.exp(-1.2 * dt);
    for (let i = 0; i < sHi; i++) {
      const o = i * SHARD_STRIDE;
      const life = S[o + 10] - dt;
      S[o + 10] = life;
      S[o + 13] += dt;
      S[o + 3] *= kd; S[o + 4] *= kd; S[o + 5] *= kd;
      S[o] += S[o + 3] * dt; S[o + 1] += S[o + 4] * dt; S[o + 2] += S[o + 5] * dt;
      let sc = S[o + 12];
      if (life <= 0) sc = 0;
      else { const f = life / S[o + 11]; if (f < 0.3) sc *= f / 0.3; }
      _quat.setFromAxisAngle(_axis.set(S[o + 6], S[o + 7], S[o + 8]), S[o + 9] * S[o + 13]);
      _pos.set(S[o], S[o + 1], S[o + 2]);
      _scale.set(sc, sc * 0.3, sc * 0.8);   // flat plates, not pyramids
      _mat.compose(_pos, _quat, _scale);
      shards.setMatrixAt(i, _mat);
      const heat = Math.max(0, 1 - S[o + 13] / 1.1);
      shards.instanceColor.array[i * 3] = heat;
    }
    shards.count = sHi;
    touch(shards.instanceMatrix, sHi * 16);
    touch(shards.instanceColor, sHi * 3);
  }

  function stepPending(dt) {
    for (const p of pending.items) {
      if (p.life <= 0) continue;
      p.t -= dt;
      if (p.t <= 0) { p.life = 0; explode(p.x, p.y, p.z, p.size, true); }
    }
  }

  function stepFlashes(pool, dt) {
    for (const f of pool.items) {
      if (f.life <= 0) continue;
      f.t += dt;
      if (f.t >= f.life) { f.life = 0; f.spr.visible = false; continue; }
      const k = f.t / f.life;
      const e = 1 - (1 - k) * (1 - k);
      f.spr.scale.setScalar(f.s0 + (f.s1 - f.s0) * e);
      f.spr.material.opacity = Math.pow(1 - k, 1.6);
    }
  }

  function stepRings(dt) {
    const cq = camera.quaternion;
    for (const r of ringPool.items) {
      if (r.life <= 0) continue;
      r.t += dt;
      if (r.t >= r.life) { r.life = 0; r.mesh.visible = false; continue; }
      const k = r.t / r.life;
      const e = 1 - (1 - k) * (1 - k);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
      r.mat.opacity = Math.pow(1 - k, 1.3);
      if (!r.flat) r.mesh.quaternion.copy(cq);
    }
  }

  function update(dt) {
    if (disposed) return;
    const speed = world.speed || 0;
    dt = Math.min(dt, 0.1) * speed;
    const live = dt > 0;          // paused: no new particles, effects hold still
    imBegin();
    stepBolts(dt);
    stepBeams(dt);
    stepParticles(dt);
    stepShards(dt);
    stepPending(dt);
    stepImpacts(dt);
    stepFlashes(flashPool, dt);
    stepFlashes(shieldPool, dt);
    stepRings(dt);
    stepMissiles(dt, live);
    stepAtt(dt, live);
    stepArcs(live);
    stepLines(dt);
    imEnd();
    const canvas = ctx.dom || ctx.renderer.domElement;
    pMat.uniforms.uScale.value = canvas.height * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
  }

  /* ---------- wrecks, battle damage and collisions (2026-12-03) ---------- */
  // 'fx:burn': one puff from a burning wreck face or a damaged hull (render/ships.js); heat 1 = fresh fire, 0 = smoke
  const offBurn = bus.on('fx:burn', ({ x, y, z, s = 2, heat = 1, dmg = false }) => {
    const S2 = Math.min(10, s * RENDER.shipScale * 0.35);
    if (heat > 0.15 || !dmg) {
      for (let k = 0; k < (dmg ? 1 : 2); k++) {
        randDir();
        emitPart(x + _rnd.x * S2 * 0.2, y + _rnd.y * S2 * 0.2, z + _rnd.z * S2 * 0.2,
          _rnd.x * 1.5, _rnd.y * 1.5 + 0.6, _rnd.z * 1.5, rr(0.35, 0.6), rr(0.6, 1.1) * (0.5 + S2 * 0.35) * (0.5 + 0.5 * heat), 1, 0, 0, 0);
      }
    }
    randDir();
    emitPart(x, y, z, _rnd.x * 1.2, _rnd.y * 1.2 + 0.8, _rnd.z * 1.2, rr(1.6, 2.8), rr(1.5, 2.4) * (0.6 + S2 * 0.45), 2, 0.2, 0.19, 0.18);
    if (!dmg && Math.random() < 0.25) {   // a few hot sparks from the torn metal
      randDir();
      const sp = rr(6, 14);
      emitPart(x, y, z, _rnd.x * sp, _rnd.y * sp, _rnd.z * sp, rr(0.3, 0.5), rr(0.3, 0.5), 0, SPARK_HOT[0], SPARK_HOT[1], SPARK_HOT[2]);
    }
  });
  // 'fx:chips' (impact pass): a heavy hull hit throws hull chips, hot sparks and a puff of fire out of the struck side
  const offChips = bus.on('fx:chips', ({ x, y, z, s = 2, power = 0.5, dx = 0, dz = 0 }) => {
    const S3 = Math.min(8, s * RENDER.shipScale * 0.5);
    const nS = 12 + Math.round(18 * power);   // round 2: a visible spray, thrown 1-2 hull lengths
    for (let k = 0; k < nS; k++) {
      randDir();
      const sp = rr(14, 40) * (0.6 + power) * (0.5 + S3 * 0.12);
      emitPart(x, y, z, dx * sp * 0.8 + _rnd.x * sp * 0.6, _rnd.y * sp * 0.5, dz * sp * 0.8 + _rnd.z * sp * 0.6, rr(0.25, 0.55), rr(0.3, 0.6), 0, SPARK_HOT[0], SPARK_HOT[1], SPARK_HOT[2]);
    }
    for (let k = 0; k < 1 + Math.round(power * 2); k++) spawnShard(x, y, z, S3 * 0.5);
    // round 3: streaks along the shot (short glowing lines), so the spray reads as fast and heavy
    const nL = 8 + Math.round(12 * power);
    for (let k = 0; k < nL; k++) {
      randDir();
      const L = rr(1.5, 4) * (0.6 + S3 * 0.25), ox = dx * 0.7 + _rnd.x * 0.6, oy = _rnd.y * 0.4, oz = dz * 0.7 + _rnd.z * 0.6;
      const st = rr(0.2, 1.2);
      emitLine(x + ox * st, y + oy * st, z + oz * st, x + ox * (st + L), y + oy * (st + L), z + oz * (st + L), rr(0.18, 0.35), 1.6, 0.9, 0.4);
    }
    flash(flashPool, x, y, z, 0.18, 0.6 + S3 * 0.4, 1.4 + S3 * 0.8, 1.0, 0.55, 0.2, 0.9);
    randDir();
    for (let k = 0; k < 3; k++) {   // fire then smoke, about a tenth of the hull, ~0.8 s
      randDir();
      emitPart(x, y, z, dx * 4 + _rnd.x * 1.5, _rnd.y + 0.6, dz * 4 + _rnd.z * 1.5, rr(0.5, 0.85), rr(1.0, 1.6) * (0.5 + S3 * 0.35), 1, 0, 0, 0);
    }
    for (let k = 0; k < 3; k++) emitPart(x, y, z, dx * 2 + rr(-0.6, 0.6), 0.7 + rr(0, 0.6), dz * 2 + rr(-0.6, 0.6), rr(2.2, 3.2), rr(1.6, 2.6) * (0.5 + S3 * 0.4), 2, 0.2, 0.19, 0.18);   // a smoke plume that drifts 2-3 s
  });
  // 'fx:blast': a wreck half blows up
  const offBlast = bus.on('fx:blast', ({ x, y, z, size = 2 }) => { explode(x, y, z, size, true); if (size >= 3) shakeAt(x, y, z, 0.25, 0.3); });
  /** two hulls rammed each other: a sheet of sparks along the contact, a hot flash, a short shake when close */
  function onCollide(e) {
    const p = e.pos;
    if (!p) return;
    const s = Math.min(8, (e.size || 2) * RENDER.shipScale * 0.5), pw = Math.min(1, (e.power || 10) / 40);
    flash(flashPool, p.x, p.y, p.z, 0.25, 1 + s * 0.6, 2.5 + s * 1.5, 1.0, 0.7, 0.35, 1.3);
    const n = 14 + Math.round(26 * pw);
    for (let k = 0; k < n; k++) {
      randDir();
      const sp = rr(10, 34) * (0.6 + pw);
      emitPart(p.x, p.y, p.z, _rnd.x * sp, _rnd.y * sp * 0.5, _rnd.z * sp, rr(0.25, 0.7), rr(0.3, 0.7), 0, SPARK_HOT[0], SPARK_HOT[1] * 1.1, SPARK_HOT[2]);
    }
    for (let k = 0; k < 3; k++) spawnShard(p.x, p.y, p.z, s * 0.6);
    // audit: no camera shake for a ram (it tied the feeling of a "knock" to every brush); destructions keep theirs
  }

  function dispose() {
    offBurn(); offBlast(); offChips();
    if (disposed) return;
    disposed = true;
    for (const o of owned) {
      layer.remove(o);
      if (o.material && o.material.dispose) o.material.dispose();
    }
    for (const g of geoms) g.dispose();
    glowTex.dispose();
    hexTex.dispose();
    hexBubble.dispose();
    owned.length = 0;
  }

  return { consume, update, dispose };
}
