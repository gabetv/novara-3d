// NOVARA 3D — the hologram room: a small separate scene for diplomatic cinematics (phase 5, rebuilt 2026-12-03,
// player: "the diplomacy 3D is not up to the level").
// A command deck in front of a wide curved viewport on open space (the empire's star and a planet outside), a ring of
// slanted consoles with living screens, a lit floor, and a hexagonal holo-table that projects a turning map of the
// system. The leaders are holograms in their empire's colour, projected by a light cone from the table: scanlines,
// a fresnel rim, slice glitches, a base that fades into the beam, rising motes. Original designs: Orion's archon
// (swept horns, high collar), Vael's queen (finned crown, veil), Nyx (no face: a mask core inside rings of sensor
// eyes), the Novara commander (peaked cap, visor, shoulder boards). API unchanged: scene, camera, setCast, bridge,
// update, reset, resize.
import * as THREE from 'three';

/* ---------- hologram material: rim + scanlines + glitch + base fade ---------- */
const HVS = `uniform float uTime; uniform float uBase; uniform float uGlitch;
varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vH;
float h1(float n){ return fract(sin(n * 91.7) * 43758.5453); }
void main(){
  vec3 p = position;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  // slice glitch: thin horizontal bands slide sideways for a few frames
  float band = floor(wp.y * 6.0);
  float g = step(0.965, h1(band + floor(uTime * 9.0))) * uGlitch;
  wp.x += (h1(band * 3.1 + floor(uTime * 9.0)) - 0.5) * 0.35 * g;
  vW = wp.xyz; vH = wp.y - uBase;
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const HFS = `uniform vec3 uCol; uniform float uTime; uniform float uOn; uniform float uTop;
varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vH;
void main(){
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  float rim = pow(1.0 - ndv, 2.2);
  float fill = 0.12 + 0.22 * ndv * ndv;                      // faces toward the eye keep a soft body
  float scan = 0.62 + 0.38 * smoothstep(0.35, 0.5, abs(fract(vW.y * 14.0 - uTime * 1.3) - 0.5) * 2.0);
  float sweep = smoothstep(0.0, 0.05, fract(vW.y * 0.22 - uTime * 0.18)) * 0.4 + 0.6;
  float flick = 0.92 + 0.08 * sin(uTime * 41.0) * sin(uTime * 17.0);
  float base = smoothstep(0.0, 0.55, vH);                       // melts into the projection beam
  float reveal = step(vH, uTop);                               // scan-in from the table up
  float edge = smoothstep(uTop - 0.12, uTop, vH) * reveal;      // bright line at the scan front
  vec3 c = uCol * (fill + rim * 1.9) * scan * sweep * flick * base * reveal * uOn + uCol * edge * 2.5 * uOn;
  gl_FragColor = vec4(c, 1.0);
}`;
function holoMat(col) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(col) }, uTime: { value: 0 }, uOn: { value: 0 }, uBase: { value: 1.1 }, uTop: { value: -1 }, uGlitch: { value: 1 } },
    vertexShader: HVS, fragmentShader: HFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

/* ---------- leader busts (about 3 units tall) ---------- */
function lathe(pts, seg = 20) { return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg); }
function horn(side) {
  const c = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.22 * side, 1.95, 0.02), new THREE.Vector3(0.42 * side, 2.25, -0.12),
    new THREE.Vector3(0.52 * side, 2.62, -0.38), new THREE.Vector3(0.44 * side, 2.92, -0.7),
  ]);
  const g = new THREE.TubeGeometry(c, 16, 0.07, 6, false);
  // taper towards the tip
  const P = g.attributes.position, seg = 17, rad = 7;
  for (let i = 0; i < seg; i++) {
    const k = 1 - (i / (seg - 1)) * 0.85, cp = c.getPoint(i / (seg - 1));
    for (let j = 0; j < rad; j++) {
      const v = i * rad + j;
      P.setXYZ(v, cp.x + (P.getX(v) - cp.x) * k, cp.y + (P.getY(v) - cp.y) * k, cp.z + (P.getZ(v) - cp.z) * k);
    }
  }
  g.computeVertexNormals();
  return g;
}
function bust(kind, mat) {
  const g = new THREE.Group();
  const add = (geo, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); g.add(m); return m;
  };
  // torso: a smooth chest and shoulders (lathe, flattened front-to-back), neck
  // audit (critic: "block shoulders, cube head"): a rounded chest, upper arms, a sphere skull with a jaw
  add(lathe([[0, 0], [0.9, 0], [1.12, 0.18], [1.2, 0.46], [1.13, 0.74], [0.9, 0.93], [0.55, 1.02], [0.27, 1.06], [0, 1.07]], 36), 0, 0, 0, 1, 1, 0.6);
  for (const sx of [-1, 1]) add(new THREE.CapsuleGeometry(0.27, 0.55, 6, 14), sx * 1.08, 0.42, 0, 1, 1, 0.9, 0, 0, sx * 0.12);
  add(lathe([[0.2, 0], [0.24, 0.2], [0.2, 0.42]], 12), 0, 1.0, 0);
  // head: skull + jaw + nose line + brow
  const headY = 1.68;
  add(new THREE.SphereGeometry(0.4, 28, 20), 0, headY + 0.06, -0.02, 0.9, 1.05, 1.0);                 // skull
  add(new THREE.SphereGeometry(0.3, 24, 14, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), 0, headY - 0.06, 0.06, 1.0, 1.15, 1.0);   // jaw and chin
  add(new THREE.ConeGeometry(0.06, 0.2, 4), 0, headY - 0.02, 0.38, 1, 1, 0.8, Math.PI / 2 + 0.25, 0, 0);   // nose
  for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.055, 10, 8), sx * 0.14, headY + 0.07, 0.33);    // eyes
  if (kind === 'nyx') {
    g.clear();
    // no face: a faceted mask core, two counter-rotating rings of sensor eyes, a spine of plates
    add(lathe([[0, 0], [0.9, 0.05], [1.0, 0.5], [0.7, 0.95], [0, 1.0]], 8), 0, 0, 0, 1, 1, 0.7);
    add(new THREE.IcosahedronGeometry(0.42, 1), 0, headY, 0, 0.85, 1.15, 0.6);
    add(new THREE.OctahedronGeometry(0.16, 0), 0, headY + 0.05, 0.3);
    const ringA = new THREE.Group(), ringB = new THREE.Group();
    ringA.position.y = headY; ringB.position.y = headY; g.add(ringA, ringB);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), mat); e.position.set(Math.cos(a) * 0.82, 0.06 * Math.sin(k * 2.1), Math.sin(a) * 0.82); ringA.add(e);
      const f = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), mat); f.position.set(Math.cos(a + 0.35) * 1.1, 0.25, Math.sin(a + 0.35) * 1.1); ringB.add(f);
    }
    ringA.add(new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.012, 4, 48), mat)); ringA.children[ringA.children.length - 1].rotation.x = Math.PI / 2;
    ringB.add(new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.01, 4, 48), mat)); ringB.children[ringB.children.length - 1].rotation.x = Math.PI / 2 + 0.25;
    for (let k = 0; k < 5; k++) add(new THREE.BoxGeometry(0.5 - k * 0.07, 0.06, 0.06), 0, 0.95 + k * 0.12, -0.35);
    g.userData.spin = ringA; g.userData.spin2 = ringB;
    return g;
  }
  if (kind === 'orion') {          // swept horns, high angular collar, chest plate
    add(horn(1)); add(horn(-1));
    add(new THREE.CylinderGeometry(0.55, 0.75, 0.55, 6, 1, true), 0, 1.12, -0.06, 1, 1, 0.8);
    add(new THREE.BoxGeometry(0.9, 0.5, 0.06), 0, 0.62, 0.57, 1, 1, 1, -0.12, 0, 0);
    add(new THREE.OctahedronGeometry(0.1, 0), 0, 0.66, 0.62);
    for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), sx * 0.85, 0.82, 0, 1.1, 0.7, 0.9, 0, 0, sx * 0.25);
  } else if (kind === 'vael') {    // finned crown, circlet, veil down the back, gem on the brow
    add(new THREE.TorusGeometry(0.4, 0.025, 6, 28), 0, headY + 0.24, 0, 1, 1, 1, Math.PI / 2 - 0.1, 0, 0);
    for (let k = -3; k <= 3; k++) {
      const hgt = 0.45 + (3 - Math.abs(k)) * 0.18;
      add(new THREE.ConeGeometry(0.06, hgt, 4), k * 0.12, headY + 0.3 + hgt * 0.5, -0.05 - Math.abs(k) * 0.03, 1, 1, 0.4, -0.15, 0, -k * 0.12);
    }
    add(new THREE.OctahedronGeometry(0.07, 0), 0, headY + 0.2, 0.38);
    add(lathe([[0.4, 0], [0.62, -0.6], [0.9, -1.3], [1.05, -1.7]], 16), 0, headY + 0.25, -0.12, 1, 1, 0.6);   // veil
    add(new THREE.TorusGeometry(0.3, 0.03, 6, 20), 0, 1.06, 0.05, 1, 1, 1, Math.PI / 2 + 0.2, 0, 0);           // necklace
  } else {                          // Novara commander: peaked cap with a visor, shoulder boards, collar, medals
    add(lathe([[0, 0], [0.46, 0], [0.5, 0.1], [0.47, 0.2], [0.3, 0.24], [0, 0.25]], 18), 0, headY + 0.3, -0.02, 1, 1, 1.05, -0.08, 0, 0);
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 18, 1, false, -Math.PI / 2 - 0.9, 1.8), 0, headY + 0.3, 0.06, 1, 1, 1.2, 0.12, 0, 0);   // visor
    add(new THREE.BoxGeometry(0.12, 0.08, 0.02), 0, headY + 0.42, 0.44);   // cap badge
    for (const sx of [-1, 1]) {
      add(new THREE.BoxGeometry(0.55, 0.07, 0.38), sx * 0.78, 0.98, 0, 1, 1, 1, 0, 0, sx * -0.15);
      for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(0.05, 0.02, 0.34), sx * (0.6 + k * 0.1), 1.03, 0, 1, 1, 1, 0, 0, sx * -0.15);
    }
    add(new THREE.CylinderGeometry(0.32, 0.4, 0.22, 12, 1, true), 0, 1.06, 0);
    for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(0.08, 0.12, 0.02), -0.42 + k * 0.11, 0.62, 0.6, 1, 1, 1, -0.15, 0, 0);
  }
  return g;
}

export const LEADER_KIND = { 0: 'novara', 1: 'orion', 2: 'vael', 3: 'nyx' };

/* ---------- room pieces ---------- */
// the viewport: open space with a star, a planet with an atmosphere rim and a faint nebula (procedural, no texture)
const SPACE_VS = `varying vec3 vD; void main(){ vD = normalize((modelMatrix * vec4(position, 1.0)).xyz - vec3(0.0, 3.0, 0.0)); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
const SPACE_FS = `uniform vec3 uTint; uniform float uTime; varying vec3 vD;
float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main(){
  vec3 d = normalize(vD);
  vec3 c = vec3(0.004, 0.006, 0.014);
  float neb = n3(d * 3.0) * 0.6 + n3(d * 7.0) * 0.3;
  c += uTint * pow(neb, 3.0) * 0.12;
  float st = h(floor(d * 260.0));
  c += vec3(0.9, 0.95, 1.0) * step(0.9965, st) * (0.6 + 0.6 * sin(uTime * 2.0 + st * 40.0));
  // the planet: lower right, lit from the left, thin atmosphere
  vec3 pc = normalize(vec3(0.55, -0.32, -1.0));
  float pd = acos(clamp(dot(d, pc), -1.0, 1.0));
  float R = 0.42;
  if (pd < R) {
    vec3 n = normalize(d - pc * cos(pd));
    float lit = clamp(dot(normalize(cross(pc, vec3(0, 1, 0))), n) * -1.0 * 0.8 + 0.25, 0.0, 1.0);
    float bands = 0.5 + 0.5 * sin(dot(d, vec3(2.0, 9.0, 1.0)) * 8.0 + n3(d * 12.0) * 3.0);
    c = mix(vec3(0.05, 0.07, 0.1), uTint * 0.6 + vec3(0.12, 0.1, 0.08) * bands, 0.6) * lit;
  }
  c += uTint * 0.9 * exp(-pow((pd - R) * 28.0, 2.0)) * 0.55;
  // the star, upper left
  vec3 sd = normalize(vec3(-0.75, 0.32, -1.0));
  float s = max(dot(d, sd), 0.0);
  c += vec3(1.0, 0.85, 0.6) * (pow(s, 1400.0) * 2.2 + pow(s, 90.0) * 0.12);
  gl_FragColor = vec4(c, 1.0);
}`;
// console screens: scrolling bars and a sweeping trace in cyan
const SCREEN_FS = `uniform float uTime; uniform float uSeed; varying vec2 vUv;
float h(float n){ return fract(sin(n * 78.233) * 43758.5453); }
void main(){
  vec2 uv = vUv;
  float row = floor(uv.y * 9.0);
  float w = 0.25 + 0.7 * h(row + floor(uTime * 0.7 + uSeed));
  float bar = step(uv.x, w) * step(0.25, fract(uv.y * 9.0)) * step(fract(uv.y * 9.0), 0.75);
  float trace = smoothstep(0.02, 0.0, abs(uv.y - 0.5 - 0.3 * sin(uv.x * 12.0 + uTime * 2.0 + uSeed)));
  float grid = step(0.97, fract(uv.x * 10.0)) * 0.2 + step(0.95, fract(uv.y * 9.0)) * 0.1;
  float side = step(0.55, uv.x);
  vec3 c = vec3(0.25, 0.95, 1.1) * (bar * 0.55 * (1.0 - side) + trace * side * 1.2 + grid);
  c *= 0.85 + 0.15 * sin(uv.y * 300.0);
  gl_FragColor = vec4(c, 1.0);
}`;
const SCREEN_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// floor: dark plates, glowing seams in rings and spokes, a pool of light under the table
const FLOOR_FS = `uniform float uTime; varying vec3 vW;
void main(){
  float r = length(vW.xz), a = atan(vW.z, vW.x);
  float ring = smoothstep(0.04, 0.0, abs(fract(r * 0.5) - 0.5) - 0.46);
  float spoke = smoothstep(0.03, 0.0, abs(fract(a * 24.0 / 6.2831853) - 0.5) - 0.47) * step(3.6, r);
  vec3 base = vec3(0.028, 0.034, 0.046) * (0.8 + 0.2 * step(0.5, fract(a * 12.0 / 6.2831853 + floor(r * 0.5) * 0.5)));
  float pool = exp(-r * r * 0.05) * (0.9 + 0.1 * sin(uTime * 2.0));
  float pulse = smoothstep(0.3, 0.0, abs(r - mod(uTime * 2.4, 16.0))) * 0.5;
  vec3 c = base + vec3(0.15, 0.6, 0.75) * (ring + spoke) * (0.1 + pulse * 0.6) * smoothstep(16.0, 6.0, r) + vec3(0.03, 0.12, 0.15) * pool;
  gl_FragColor = vec4(c, 1.0);
}`;
const FLOOR_VS = `varying vec3 vW; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
// projection beam from the table to a leader
const BEAM_FS = `uniform vec3 uCol; uniform float uOn; uniform float uTime; varying vec2 vUv;
void main(){
  float y = vUv.y;
  float a = (1.0 - y) * (0.45 + 0.55 * y) ;
  float streak = 0.7 + 0.3 * sin(vUv.x * 60.0 + uTime * 3.0) * sin(vUv.x * 23.0 - uTime * 1.3);
  gl_FragColor = vec4(uCol * a * streak * 0.22 * uOn, 1.0);
}`;

export function createHologramRoom() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020409);
  scene.fog = new THREE.Fog(0x020409, 18, 46);
  scene.userData.bloom = { strength: 0.6, threshold: 0.7, exposure: 1.0 };   // read by ctx.renderOther
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 200);
  const disposables = [];
  const keep = (o) => { disposables.push(o); return o; };

  // lights: cool fill, the table's cyan key, a warm rim from the viewport's star
  scene.add(new THREE.HemisphereLight(0x5f7aa8, 0x07090f, 0.9));
  const key = new THREE.PointLight(0x5ef2e8, 120, 30, 2); key.position.set(0, 3.2, 0); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffc690, 0.9); rim.position.set(-8, 6, -12); scene.add(rim);

  const steel = keep(new THREE.MeshStandardMaterial({ color: 0x2a3444, roughness: 0.38, metalness: 0.75, flatShading: true }));
  const darkSteel = keep(new THREE.MeshStandardMaterial({ color: 0x141a24, roughness: 0.5, metalness: 0.7, flatShading: true }));
  const strip = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.2, 1.35) }));
  const warmStrip = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.75, 0.35) }));

  // floor
  const floorMat = keep(new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: FLOOR_VS, fragmentShader: FLOOR_FS }));
  const floor = new THREE.Mesh(keep(new THREE.CircleGeometry(17, 64)), floorMat); floor.rotation.x = -Math.PI / 2; scene.add(floor);

  // the viewport: a curved window behind the table (the camera looks towards -z), ribs and a sill
  const spaceMat = keep(new THREE.ShaderMaterial({ uniforms: { uTint: { value: new THREE.Color(0.3, 0.5, 0.9) }, uTime: { value: 0 } }, vertexShader: SPACE_VS, fragmentShader: SPACE_FS, side: THREE.BackSide, fog: false }));
  const win = new THREE.Mesh(keep(new THREE.CylinderGeometry(15, 15, 11, 48, 1, true, Math.PI * 0.62, Math.PI * 0.76)), spaceMat);
  win.position.y = 5.6; scene.add(win);
  for (let k = 0; k <= 8; k++) {
    const a = Math.PI * 0.62 + (k / 8) * Math.PI * 0.76;
    const rib = new THREE.Mesh(keep(new THREE.BoxGeometry(0.35, 11.4, 0.5)), darkSteel);
    rib.position.set(Math.sin(a) * 14.8, 5.6, Math.cos(a) * 14.8); rib.rotation.y = a; scene.add(rib);
  }
  const roughSteel = keep(new THREE.MeshStandardMaterial({ color: 0x1c2430, roughness: 0.85, metalness: 0.4, flatShading: true }));   // no hot specular streak along the sill
  const sill = new THREE.Mesh(keep(new THREE.CylinderGeometry(15.2, 15.2, 0.5, 48, 1, false, Math.PI * 0.62, Math.PI * 0.76)), roughSteel); sill.position.y = 0.25; scene.add(sill);
  const head = new THREE.Mesh(keep(new THREE.CylinderGeometry(15.2, 15.2, 0.7, 48, 1, false, Math.PI * 0.62, Math.PI * 0.76)), steel); head.position.y = 11.2; scene.add(head);
  const sillLight = new THREE.Mesh(keep(new THREE.CylinderGeometry(14.7, 14.7, 0.03, 48, 1, true, Math.PI * 0.62, Math.PI * 0.76)), strip); sillLight.position.y = 0.55; scene.add(sillLight);

  // back wall (behind the camera side) and ceiling ring with light strips
  const wallMat = keep(new THREE.MeshStandardMaterial({ color: 0x141a24, roughness: 0.5, metalness: 0.7, flatShading: true, side: THREE.BackSide }));
  const wall = new THREE.Mesh(keep(new THREE.CylinderGeometry(15.5, 15.5, 11.5, 40, 1, true, Math.PI * 1.38, Math.PI * 1.24)), wallMat); wall.position.y = 5.7; scene.add(wall);
  for (let k = 0; k < 3; k++) {
    const r = new THREE.Mesh(keep(new THREE.TorusGeometry(6 + k * 3.2, 0.05, 4, 64)), k === 1 ? warmStrip : strip);
    r.rotation.x = Math.PI / 2; r.position.y = 9.5 - k * 0.4; scene.add(r);
  }

  // consoles: a ring of slanted desks with living screens (left and right of the table, not in front of the window)
  const screens = [];
  const deskGeo = keep(new THREE.BoxGeometry(2.2, 1.0, 0.9)), screenGeo = keep(new THREE.PlaneGeometry(1.9, 0.75));
  for (let k = 0; k < 8; k++) {
    const a = Math.PI * ((k < 4 ? 0.3 : 1.4) + (k % 4) * 0.1);   // two banks, left and right of the table
    const R = 8.2;
    const desk = new THREE.Group();
    desk.position.set(Math.sin(a) * R, 0, Math.cos(a) * R); desk.rotation.y = a + Math.PI;
    const body = new THREE.Mesh(deskGeo, steel); body.position.y = 0.5; desk.add(body);
    const top = new THREE.Mesh(deskGeo, darkSteel); top.scale.set(1, 0.1, 0.9); top.position.set(0, 1.05, 0.05); top.rotation.x = -0.45; desk.add(top);
    const sm = keep(new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uSeed: { value: k * 7.3 } }, vertexShader: SCREEN_VS, fragmentShader: SCREEN_FS }));
    screens.push(sm);
    const scr = new THREE.Mesh(screenGeo, sm); scr.position.set(0, 1.12, 0.1); scr.rotation.x = -0.45; scr.translateZ(0.06); desk.add(scr);
    const edge = new THREE.Mesh(keep(new THREE.BoxGeometry(2.2, 0.04, 0.04)), strip); edge.position.set(0, 0.02, 0.46); desk.add(edge);
    scene.add(desk);
  }

  // the holo-table: a bevelled hexagon, an emitter ring, and a turning map of the system above it
  const table = new THREE.Mesh(keep(new THREE.CylinderGeometry(2.7, 3.1, 1.0, 6)), steel); table.position.y = 0.5; scene.add(table);
  const tableTop = new THREE.Mesh(keep(new THREE.CylinderGeometry(2.6, 2.7, 0.08, 6)), darkSteel); tableTop.position.y = 1.04; scene.add(tableTop);
  const emitter = new THREE.Mesh(keep(new THREE.TorusGeometry(2.35, 0.045, 6, 6)), strip); emitter.rotation.x = Math.PI / 2; emitter.rotation.z = Math.PI / 6; emitter.position.y = 1.09; scene.add(emitter);
  const ring2 = new THREE.Mesh(keep(new THREE.TorusGeometry(1.6, 0.02, 4, 64)), strip); ring2.rotation.x = Math.PI / 2; ring2.position.y = 1.1; scene.add(ring2);
  const mapMat = holoMat(0x5ef2e8); mapMat.uniforms.uBase.value = 0.9; mapMat.uniforms.uTop.value = 99; mapMat.uniforms.uOn.value = 0.8; mapMat.uniforms.uGlitch.value = 0;
  keep(mapMat);
  const map = new THREE.Group(); map.position.y = 1.35; scene.add(map);
  map.add(new THREE.Mesh(keep(new THREE.IcosahedronGeometry(0.16, 1)), mapMat));
  const orbits = [];
  for (let k = 0; k < 5; k++) {
    const r = 0.45 + k * 0.38;
    const o = new THREE.Mesh(keep(new THREE.TorusGeometry(r, 0.006, 3, 72)), mapMat); o.rotation.x = Math.PI / 2; map.add(o);
    const p = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(0.05 + 0.02 * (k % 3), 0)), mapMat);
    const piv = new THREE.Group(); piv.rotation.y = k * 1.9; p.position.x = r; piv.add(p); map.add(piv);
    orbits.push({ piv, sp: 0.5 / (1 + k * 0.6) });
  }

  // rising motes
  const MOTES = 90;
  const moteGeo = keep(new THREE.BufferGeometry());
  const mp = new Float32Array(MOTES * 3), ms = new Float32Array(MOTES);
  for (let i = 0; i < MOTES; i++) { ms[i] = Math.random(); }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  const moteMat = keep(new THREE.PointsMaterial({ color: new THREE.Color(0.4, 1.2, 1.3), size: 0.06, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
  const motes = new THREE.Points(moteGeo, moteMat); scene.add(motes);

  const beamGeo = keep(new THREE.CylinderGeometry(0.9, 0.35, 1, 24, 1, true));
  const actors = [];
  let time = 0;
  function clearActors() {
    for (const a of actors) { scene.remove(a.g); scene.remove(a.beam); a.m.dispose(); a.bm.dispose(); a.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    actors.length = 0;
  }
  /** place one or two leaders on the table: [{ fid, color }] */
  function setCast(list) {
    clearActors();
    if (list[0]) spaceMat.uniforms.uTint.value.set(list[list.length - 1].color).multiplyScalar(0.8);
    list.forEach((c, i) => {
      const m = holoMat(c.color);
      const g = bust(LEADER_KIND[c.fid] || 'orion', m);
      const two = list.length > 1;
      const x = two ? (i === 0 ? -1.15 : 1.15) : 0;
      const s = two ? 0.82 : 1.05;
      g.position.set(x, 1.35, 0);
      g.rotation.y = two ? (i === 0 ? 0.55 : -0.55) : 0;
      g.scale.setScalar(s);
      m.uniforms.uBase.value = 1.35;
      scene.add(g);
      const bm = new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Color(c.color) }, uOn: { value: 0 }, uTime: { value: 0 } }, vertexShader: SCREEN_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(beamGeo, bm);
      beam.position.set(x, 1.1 + 1.6 * s, 0); beam.scale.set(s, 3.2 * s, s);   // narrow at the emitter, wide at the bust
      scene.add(beam);
      actors.push({ g, m, bm, beam, on: 0, delay: 0.3 + i * 0.5, top: 3.4 * s, base: 1.35 });
    });
  }
  let bridgeBeam = null;
  function bridge(on) {   // alliance: a braided light bridge between the two leaders
    if (bridgeBeam) { scene.remove(bridgeBeam); bridgeBeam.geometry.dispose(); bridgeBeam.material.dispose(); bridgeBeam = null; }
    if (!on || actors.length < 2) return;
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.75, 2.5, 0.2), new THREE.Vector3(0, 3.1, 0.45), new THREE.Vector3(0.75, 2.5, 0.2)]);
    bridgeBeam = new THREE.Mesh(new THREE.TubeGeometry(c, 32, 0.045, 6, false), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.6, 0.9) }));
    scene.add(bridgeBeam);
  }
  function update(dt, shotT) {
    time += dt;
    floorMat.uniforms.uTime.value = time; spaceMat.uniforms.uTime.value = time;
    for (const sm of screens) sm.uniforms.uTime.value = time;
    emitter.rotation.z += dt * 0.25; ring2.rotation.z -= dt * 0.5;
    map.rotation.y += dt * 0.15; mapMat.uniforms.uTime.value = time;
    for (const o of orbits) o.piv.rotation.y += dt * o.sp;
    for (const a of actors) {
      const live = time > a.delay;
      a.on = Math.min(1, a.on + dt * 0.9 * (live ? 1 : 0));
      const flick = a.on < 1 ? (Math.random() < 0.25 ? 0.4 : 1) : 0.88 + 0.12 * Math.sin(time * 3);
      a.m.uniforms.uTime.value = time; a.m.uniforms.uOn.value = Math.min(1, a.on * 1.4) * flick;
      a.m.uniforms.uTop.value = a.top * Math.min(1, a.on * 1.15);   // scan-in from the table up (relative to the base)
      a.m.uniforms.uGlitch.value = a.on < 1 ? 3 : 1;
      a.bm.uniforms.uOn.value = a.on; a.bm.uniforms.uTime.value = time;
      a.g.position.y = a.base + 0.05 * Math.sin(time * 1.3);
      a.g.rotation.y += Math.sin(time * 0.4) * 0.0015;
      if (a.g.userData.spin) a.g.userData.spin.rotation.y += dt * 0.7;
      if (a.g.userData.spin2) a.g.userData.spin2.rotation.y -= dt * 0.45;
    }
    // motes rise through the beams
    for (let i = 0; i < MOTES; i++) {
      ms[i] += dt * (0.12 + 0.1 * ((i * 7) % 5) / 5);
      if (ms[i] > 1) ms[i] -= 1;
      const a = actors.length ? actors[i % actors.length] : null;
      const cx = a ? a.g.position.x : 0;
      const ang = i * 2.39996 + time * 0.3, r = 0.3 + 0.9 * ((i * 13) % 7) / 7;
      mp[i * 3] = cx + Math.cos(ang) * r * 0.7; mp[i * 3 + 1] = 1.1 + ms[i] * 3.6; mp[i * 3 + 2] = Math.sin(ang) * r * 0.5;
    }
    moteGeo.attributes.position.needsUpdate = true;
    if (bridgeBeam) bridgeBeam.material.color.setRGB(1.5 + 0.4 * Math.sin(time * 6), 1.4, 0.8);
    // a slow dolly in, low angle, the viewport and its planet behind the leaders
    const k = Math.min(1, shotT / 7), e = k * k * (3 - 2 * k);
    const two = actors.length > 1;
    const ang = 0.32 - 0.24 * e, dist = (two ? 9.2 : 8.2) - 2.0 * e;
    camera.position.set(Math.sin(ang) * dist, 2.9 + 0.4 * (1 - e), Math.cos(ang) * dist);
    camera.lookAt(0, 2.75, -0.6);
  }
  return {
    scene, camera, setCast, bridge, update,
    reset() { time = 0; clearActors(); bridge(false); },
    resize() { camera.aspect = window.innerWidth / Math.max(1, window.innerHeight); camera.updateProjectionMatrix(); },
  };
}
