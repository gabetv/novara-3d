// NOVARA 3D — ground building models (2026-12-02, player: "prends le temps de faire des beaux modèles 3D").
// Original designs, built from primitives with PBR materials (lit by the surface scene's sun, shadows, environment).
// Footprint: fits a hex tile of radius 4 (keep within ~3.1 of the centre). +Y up, ground at y = 0.
// Each builder returns { group, anim(time, dt) } — anim moves the living parts (wheels, dishes, beams, lights).
import * as THREE from 'three';

export function makeMats() {
  const std = (o) => new THREE.MeshStandardMaterial({ flatShading: true, ...o });
  return {
    white: std({ color: 0xf2f5f8, roughness: 0.5, metalness: 0.0 }),
    panel: std({ color: 0xd3d9e0, roughness: 0.55, metalness: 0.1 }),
    steel: std({ color: 0x8b949f, roughness: 0.32, metalness: 0.75 }),
    dark: std({ color: 0x2c323c, roughness: 0.55, metalness: 0.5 }),
    black: std({ color: 0x15181d, roughness: 0.6, metalness: 0.3 }),
    concrete: std({ color: 0xa9a59b, roughness: 0.92, metalness: 0 }),
    deck: std({ color: 0x6f757d, roughness: 0.8, metalness: 0.2 }),   // building decks: lighter than the hulls' dark steel
    accent: std({ color: 0x1fb8b0, roughness: 0.35, metalness: 0.4 }),         // Novara teal paint
    stripe: std({ color: 0xf2b134, roughness: 0.5, metalness: 0.1 }),          // hazard yellow
    red: std({ color: 0xc8322e, roughness: 0.45, metalness: 0.2 }),
    copper: std({ color: 0xb8713a, roughness: 0.35, metalness: 0.8 }),
    solar: std({ color: 0x1a2f5a, roughness: 0.18, metalness: 0.65, emissive: new THREE.Color(0x0a1a40), emissiveIntensity: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xcfefff, roughness: 0.04, metalness: 0.55, envMapIntensity: 2.2, transparent: true, opacity: 0.3, depthWrite: false }),
    win: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.15, 0.6) }),                // warm windows (bloom)
    cyan: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.6, 1.7) }),
    orangeGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.9, 0.25) }),
    violetGlow: new THREE.MeshStandardMaterial({ color: 0xb98cff, emissive: new THREE.Color(0.55, 0.25, 1.0), emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.1, flatShading: true }),
    greenGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.8, 0.9) }),
    redLight: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.3, 0.25) }),
    plant: std({ color: 0x3f8a4a, roughness: 0.85 }),
    holo: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.2, 1.4), wireframe: true, transparent: true, opacity: 0.35, depthWrite: false }),
  };
}

/* ---------- primitive helpers ---------- */
function mesh(g, m, x = 0, y = 0, z = 0, parent) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true; o.receiveShadow = true;
  if (parent) parent.add(o);
  return o;
}
const box = (p, m, w, h, d, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, p);
const cyl = (p, m, rt, rb, h, seg, x, y, z) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z, p);
const sph = (p, m, r, x, y, z, ws = 16, hs = 10, phiLen = Math.PI * 2, thLen = Math.PI) => mesh(new THREE.SphereGeometry(r, ws, hs, 0, phiLen, 0, thLen), m, x, y, z, p);
/** a strut from a to b */
function strut(p, m, a, b, r = 0.06, seg = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const o = mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), m, 0, 0, 0, p);
  o.position.copy(A).add(B).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return o;
}
/** lattice tower: 4 legs, x-braces every `step` */
function lattice(p, m, w, h, x, z, step = 0.9, r = 0.05) {
  const c = [[-w, -w], [w, -w], [w, w], [-w, w]];
  for (const [a, b] of c) strut(p, m, [x + a, 0, z + b], [x + a * 0.6, h, z + b * 0.6], r);
  for (let y = 0; y < h - 0.01; y += step) {
    const k0 = 1 - 0.4 * (y / h), k1 = 1 - 0.4 * (Math.min(h, y + step) / h);
    for (let i = 0; i < 4; i++) {
      const [a, b] = c[i], [a2, b2] = c[(i + 1) % 4];
      strut(p, m, [x + a * k0, y, z + b * k0], [x + a2 * k1, Math.min(h, y + step), z + b2 * k1], r * 0.7, 4);
    }
  }
}
function pad(p, M, r = 3.0, h = 0.25) {   // hex foundation slab with a darker skirt
  cyl(p, M.concrete, r, r + 0.15, h, 6, 0, h / 2, 0).rotation.y = Math.PI / 6;
  cyl(p, M.deck, r * 0.94, r * 0.94, 0.04, 6, 0, h + 0.02, 0).rotation.y = Math.PI / 6;
}
function lightBulb(p, m, x, y, z, r = 0.09) { const o = sph(p, m, r, x, y, z, 8, 6); o.castShadow = false; return o; }

/* ---------- landing module (colony HQ) ---------- */
function hq(M) {
  const g = new THREE.Group();
  pad(g, M, 3.1);
  // four legs with foot pads
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    strut(g, M.steel, [c * 1.3, 1.9, s * 1.3], [c * 2.4, 0.3, s * 2.4], 0.11);
    strut(g, M.dark, [c * 1.1, 1.3, s * 1.1], [c * 2.2, 0.5, s * 2.2], 0.06);
    cyl(g, M.dark, 0.38, 0.45, 0.12, 10, c * 2.45, 0.32, s * 2.45);
  }
  // octagonal hull, window band, upper deck
  cyl(g, M.white, 1.55, 1.75, 1.3, 8, 0, 2.3, 0);
  cyl(g, M.win, 1.57, 1.6, 0.16, 8, 0, 2.45, 0);
  cyl(g, M.accent, 1.62, 1.62, 0.12, 8, 0, 1.75, 0);
  cyl(g, M.panel, 1.1, 1.5, 0.6, 8, 0, 3.25, 0);
  cyl(g, M.dark, 0.5, 0.7, 0.35, 8, 0, 3.7, 0);
  // thruster bells underneath
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; cyl(g, M.black, 0.22, 0.42, 0.5, 10, Math.cos(a) * 0.7, 1.45, Math.sin(a) * 0.7); }
  // solar wings
  for (const s of [-1, 1]) {
    strut(g, M.steel, [s * 1.5, 3.0, 0], [s * 2.3, 3.2, 0], 0.06);
    const w = box(g, M.solar, 1.6, 0.05, 1.1, s * 3.1, 3.25, 0); w.rotation.z = -s * 0.15;
    box(g, M.steel, 1.7, 0.03, 0.06, s * 3.1, 3.27, 0.56).rotation.z = -s * 0.15;
  }
  // dish and antenna
  const dish = new THREE.Group(); dish.position.set(0.3, 4.0, 0); g.add(dish);
  strut(dish, M.steel, [0, -0.2, 0], [0, 0.4, 0], 0.05);
  const d = sph(dish, M.white, 0.6, 0, 0.55, 0, 16, 8, Math.PI * 2, Math.PI / 2.6); d.rotation.x = Math.PI; d.rotation.z = 0.6;
  strut(dish, M.dark, [0, 0.4, 0], [0.32, 0.85, 0], 0.025);
  const mast = strut(g, M.steel, [-0.5, 3.8, 0.2], [-0.5, 5.2, 0.2], 0.03);
  const beacon = lightBulb(g, M.redLight, -0.5, 5.25, 0.2, 0.1);
  // ramp
  const ramp = box(g, M.panel, 0.9, 0.08, 1.8, 0, 1.05, 2.0); ramp.rotation.x = 0.55;
  void mast;
  return { group: g, anim(t) { dish.rotation.y = t * 0.4; beacon.visible = (t % 1.4) < 0.25; } };
}

/* ---------- habitat: three glass domes on white rings, joined by tubes ---------- */
function hab(M) {
  const g = new THREE.Group();
  pad(g, M, 3.0, 0.2);
  const spots = [[0, 0, 1.35], [1.75, 0.9, 0.95], [-1.6, 1.05, 0.9], [0.2, -1.85, 0.85]];
  const lights = [];
  spots.forEach(([x, z, r], i) => {
    cyl(g, M.white, r * 1.05, r * 1.12, 0.5, 18, x, 0.45, z);
    cyl(g, M.win, r * 1.07, r * 1.07, 0.09, 18, x, 0.5, z);
    cyl(g, M.accent, r * 1.13, r * 1.13, 0.07, 18, x, 0.22, z);
    sph(g, M.glass, r, x, 0.7, z, 20, 10, Math.PI * 2, Math.PI / 2);
    // inside: a little garden and a lit core
    cyl(g, M.plant, r * 0.8, r * 0.85, 0.12, 10, x, 0.75, z);
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + i; mesh(new THREE.ConeGeometry(r * 0.16, r * 0.55, 6), M.plant, x + Math.cos(a) * r * 0.45, 1.05, z + Math.sin(a) * r * 0.45, g); }
    lights.push(lightBulb(g, M.win, x, 0.95 + r * 0.25, z, 0.15));
    const glowRing = mesh(new THREE.TorusGeometry(r * 0.88, 0.035, 4, 24), M.win, x, 0.82, z, g); glowRing.rotation.x = Math.PI / 2; glowRing.castShadow = false;   // warm light strip inside the dome
  });
  for (let i = 1; i < spots.length; i++) {
    const [x, z] = spots[i];
    const tube = strut(g, M.panel, [0, 0.55, 0], [x, 0.55, z], 0.22, 10);
    tube.scale.set(1, 1, 1);
  }
  // antenna mast with blinking tip
  strut(g, M.steel, [1.7, 0.7, -1.2], [1.7, 2.6, -1.2], 0.035);
  const tip = lightBulb(g, M.redLight, 1.7, 2.65, -1.2);
  return { group: g, anim(t) { tip.visible = (t % 1.8) < 0.2; lights.forEach((l, i) => l.scale.setScalar(0.85 + 0.15 * Math.sin(t * 1.3 + i))); } };
}

/* ---------- drill: lattice headframe with a turning sheave wheel, conveyor, glowing ore pit ---------- */
function drill(M) {
  const g = new THREE.Group();
  pad(g, M, 3.0);
  // pit
  cyl(g, M.dark, 1.0, 1.0, 0.3, 14, -0.9, 0.35, 0.6);
  const glow = cyl(g, M.orangeGlow, 0.78, 0.78, 0.05, 14, -0.9, 0.52, 0.6); glow.castShadow = false;
  // headframe
  lattice(g, M.stripe, 0.55, 3.8, -0.9, 0.6, 0.75, 0.06);
  box(g, M.dark, 1.3, 0.25, 1.3, -0.9, 3.85, 0.6);
  const wheel = new THREE.Group(); wheel.position.set(-0.9, 4.25, 0.6); g.add(wheel);
  mesh(new THREE.TorusGeometry(0.5, 0.07, 6, 18), M.steel, 0, 0, 0, wheel);
  for (let k = 0; k < 4; k++) { const s = box(wheel, M.steel, 0.95, 0.05, 0.05, 0, 0, 0); s.rotation.z = (k * Math.PI) / 4; }
  strut(g, M.black, [-0.9, 4.25, 0.6], [-0.9, 0.5, 0.6], 0.025);              // cable
  // drill head going up and down in the pit
  const head = cyl(g, M.copper, 0.25, 0.08, 0.7, 8, -0.9, 1.2, 0.6);
  // conveyor to a hopper and an ore shed
  const conv = box(g, M.dark, 0.5, 0.12, 2.6, 0.55, 1.15, -0.4); conv.rotation.x = -0.45;
  for (let k = 0; k < 3; k++) strut(g, M.steel, [0.35, 0, -0.9 + k * 0.6], [0.35, 0.65 + k * 0.28, -0.9 + k * 0.6], 0.04);
  cyl(g, M.copper, 0.7, 0.35, 0.9, 10, 0.6, 2.0, -1.6);
  box(g, M.panel, 1.6, 1.3, 1.4, 1.6, 0.9, 0.9);
  box(g, M.accent, 1.65, 0.15, 1.45, 1.6, 1.62, 0.9);
  box(g, M.win, 0.6, 0.25, 0.02, 1.6, 1.0, 1.61);
  // ore heap
  for (let k = 0; k < 5; k++) mesh(new THREE.DodecahedronGeometry(0.25 + 0.08 * k, 0), M.copper, 1.4 + (k % 3) * 0.3, 0.3, -1.2 - (k % 2) * 0.35, g);
  return { group: g, anim(t) { wheel.rotation.z = t * 2.2; head.position.y = 1.0 + 0.35 * Math.sin(t * 1.6); glow.material.color.setRGB(2.0 + 0.4 * Math.sin(t * 3), 0.85, 0.25); } };
}

/* ---------- crystal extractor: a growing crystal column in a containment cage, two turning rings ---------- */
function crystal(M) {
  const g = new THREE.Group();
  pad(g, M, 2.9);
  cyl(g, M.dark, 1.5, 1.7, 0.5, 6, 0, 0.5, 0).rotation.y = Math.PI / 6;
  cyl(g, M.steel, 1.2, 1.2, 0.1, 6, 0, 0.8, 0).rotation.y = Math.PI / 6;
  const core = new THREE.Group(); core.position.set(0, 0.8, 0); g.add(core);
  const c1 = mesh(new THREE.OctahedronGeometry(0.6, 0), M.violetGlow, 0, 1.6, 0, core); c1.scale.set(0.8, 2.6, 0.8);
  for (let k = 0; k < 5; k++) { const a = k * 1.256; const c = mesh(new THREE.OctahedronGeometry(0.3, 0), M.violetGlow, Math.cos(a) * 0.55, 0.55, Math.sin(a) * 0.55, core); c.scale.set(0.7, 2.0, 0.7); c.rotation.set(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4); }
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; strut(g, M.steel, [Math.cos(a) * 1.15, 0.8, Math.sin(a) * 1.15], [Math.cos(a) * 0.95, 4.0, Math.sin(a) * 0.95], 0.06); }
  cyl(g, M.white, 1.05, 1.0, 0.25, 6, 0, 4.1, 0).rotation.y = Math.PI / 6;
  const rings = [];
  for (let k = 0; k < 2; k++) { const r = mesh(new THREE.TorusGeometry(1.35 - k * 0.2, 0.06, 6, 28), M.accent, 0, 1.8 + k * 1.2, 0, g); r.rotation.x = Math.PI / 2; rings.push(r); }
  // processing unit + pipes
  box(g, M.panel, 1.1, 1.0, 1.0, 2.0, 0.75, -0.8);
  box(g, M.violetGlow, 0.5, 0.18, 0.02, 2.0, 0.95, -0.29);
  strut(g, M.copper, [1.4, 0.7, -0.6], [0.9, 0.7, -0.3], 0.1);
  return { group: g, anim(t) { core.rotation.y = t * 0.3; rings[0].rotation.z = t * 0.8; rings[1].rotation.z = -t * 1.1; rings[0].position.y = 1.8 + 0.25 * Math.sin(t); } };
}

/* ---------- solar plant: two rows of panels that track the sun, inverter hut ---------- */
function solar(M) {
  const g = new THREE.Group();
  pad(g, M, 3.0, 0.15);
  const pans = [];
  for (let row = 0; row < 2; row++) for (let k = 0; k < 3; k++) {
    const x = -1.6 + k * 1.6, z = -0.9 + row * 1.9;
    strut(g, M.steel, [x, 0.15, z], [x, 0.95, z], 0.06);
    const p = new THREE.Group(); p.position.set(x, 1.0, z); g.add(p);
    box(p, M.solar, 1.45, 0.05, 1.05, 0, 0, 0);
    box(p, M.steel, 1.5, 0.06, 0.05, 0, 0.01, 0.53); box(p, M.steel, 1.5, 0.06, 0.05, 0, 0.01, -0.53);
    box(p, M.steel, 0.04, 0.06, 1.05, 0, 0.01, 0);
    pans.push(p);
  }
  box(g, M.white, 0.8, 0.7, 0.6, 2.2, 0.5, 1.9);
  box(g, M.accent, 0.82, 0.12, 0.62, 2.2, 0.82, 1.9);
  lightBulb(g, M.greenGlow, 2.2, 0.95, 1.6, 0.06);
  return { group: g, anim(t) { for (const p of pans) { p.rotation.x = -0.55 + 0.08 * Math.sin(t * 0.15); p.rotation.z = 0.25 * Math.sin(t * 0.1); } } };
}

/* ---------- deuterium pump: twin pressure tanks, rocking pump jack, pipes to the sea ---------- */
function pump(M) {
  const g = new THREE.Group();
  pad(g, M, 2.9);
  for (const [x, z] of [[-1.2, -0.9], [-1.2, 0.9]]) {
    cyl(g, M.white, 0.75, 0.75, 1.9, 16, x, 1.15, z);
    sph(g, M.white, 0.75, x, 2.1, z, 16, 8, Math.PI * 2, Math.PI / 2);
    cyl(g, M.greenGlow, 0.77, 0.77, 0.1, 16, x, 1.5, z);
    cyl(g, M.accent, 0.78, 0.78, 0.2, 16, x, 0.4, z);
  }
  strut(g, M.copper, [-1.2, 0.6, -0.9], [-1.2, 0.6, 0.9], 0.12);
  // pump jack: A-frame, walking beam with horse head, counterweight
  const jack = new THREE.Group(); jack.position.set(1.1, 0, 0); g.add(jack);
  box(jack, M.dark, 1.6, 0.3, 0.8, 0, 0.3, 0);
  strut(jack, M.stripe, [-0.35, 0.4, -0.3], [0, 1.8, 0], 0.07); strut(jack, M.stripe, [0.35, 0.4, -0.3], [0, 1.8, 0], 0.07);
  strut(jack, M.stripe, [-0.35, 0.4, 0.3], [0, 1.8, 0], 0.07); strut(jack, M.stripe, [0.35, 0.4, 0.3], [0, 1.8, 0], 0.07);
  const beam = new THREE.Group(); beam.position.set(0, 1.85, 0); jack.add(beam);
  box(beam, M.red, 2.4, 0.18, 0.2, 0, 0, 0);
  box(beam, M.red, 0.25, 0.7, 0.24, 1.2, -0.2, 0);
  box(beam, M.dark, 0.5, 0.5, 0.4, -1.1, -0.25, 0);
  const rod = strut(jack, M.steel, [1.25, 1.2, 0], [1.25, 0.3, 0], 0.03);
  strut(g, M.copper, [0.3, 0.3, 0.2], [-0.5, 0.3, 0.6], 0.09);
  return { group: g, anim(t) { beam.rotation.z = 0.28 * Math.sin(t * 1.5); rod.position.y = 0.75 + 0.3 * Math.sin(t * 1.5); } };
}

/* ---------- laboratory: stepped tower, window rings, glass observation dome, turning dish ---------- */
function lab(M) {
  const g = new THREE.Group();
  pad(g, M, 3.0);
  box(g, M.white, 3.0, 0.9, 2.2, 0, 0.7, 0.2);
  box(g, M.win, 3.02, 0.14, 2.22, 0, 0.8, 0.2);
  cyl(g, M.panel, 0.95, 1.1, 2.4, 10, -0.4, 2.3, 0);
  for (let k = 0; k < 3; k++) cyl(g, M.win, 0.97 - k * 0.02, 0.97 - k * 0.02, 0.1, 10, -0.4, 1.7 + k * 0.6, 0);
  cyl(g, M.accent, 1.0, 1.0, 0.18, 10, -0.4, 3.45, 0);
  sph(g, M.glass, 0.9, -0.4, 3.55, 0, 20, 10, Math.PI * 2, Math.PI / 2);
  lightBulb(g, M.cyan, -0.4, 3.85, 0, 0.18);
  // dish on a mast
  strut(g, M.steel, [1.2, 1.15, 0.6], [1.2, 3.0, 0.6], 0.06);
  const dish = new THREE.Group(); dish.position.set(1.2, 3.1, 0.6); g.add(dish);
  const d = sph(dish, M.white, 0.75, 0, 0, 0, 18, 8, Math.PI * 2, Math.PI / 2.4); d.rotation.x = Math.PI * 0.75;
  strut(dish, M.dark, [0, 0, 0], [0, 0.45, 0.45], 0.03);
  // little observatory telescope on the roof
  const tele = cyl(g, M.dark, 0.12, 0.18, 0.9, 8, 0.6, 1.5, -0.4); tele.rotation.z = 0.7;
  return { group: g, anim(t) { dish.rotation.y = t * 0.5; } };
}

/* ---------- astroport: hex launch pad with lights, gantry tower with arms, rocket (separate for the launch) ---------- */
function port(M) {
  const g = new THREE.Group();
  cyl(g, M.concrete, 3.2, 3.35, 0.35, 6, 0, 0.17, 0).rotation.y = Math.PI / 6;
  cyl(g, M.dark, 2.7, 2.7, 0.04, 6, 0, 0.37, 0).rotation.y = Math.PI / 6;
  for (let k = 0; k < 6; k++) {   // yellow edge stripes and landing lights
    const a = (k / 6) * Math.PI * 2;
    const s = box(g, M.stripe, 2.4, 0.03, 0.16, Math.cos(a + Math.PI / 6) * 2.55 * 0.87, 0.4, Math.sin(a + Math.PI / 6) * 2.55 * 0.87); s.rotation.y = -(a + Math.PI / 6) + Math.PI / 2;
    lightBulb(g, M.cyan, Math.cos(a) * 2.95, 0.42, Math.sin(a) * 2.95, 0.08);
  }
  cyl(g, M.black, 0.9, 1.0, 0.1, 16, 0, 0.4, 0);   // flame trench
  // gantry
  lattice(g, M.red, 0.45, 6.2, 1.9, -0.6, 0.8, 0.07);
  box(g, M.dark, 1.0, 0.2, 1.0, 1.9, 6.25, -0.6);
  lightBulb(g, M.redLight, 1.9, 6.5, -0.6, 0.11);
  const arms = [];
  for (const y of [2.4, 4.6]) { const a = box(g, M.steel, 1.4, 0.16, 0.3, 1.2, y, -0.3); arms.push(a); }
  // rocket
  const rocket = new THREE.Group(); rocket.position.set(0, 0.42, 0); g.add(rocket);
  cyl(rocket, M.white, 0.55, 0.6, 4.4, 18, 0, 2.6, 0);
  cyl(rocket, M.black, 0.56, 0.56, 0.35, 18, 0, 3.6, 0);
  cyl(rocket, M.accent, 0.565, 0.565, 0.18, 18, 0, 1.4, 0);
  mesh(new THREE.ConeGeometry(0.55, 1.4, 18), M.white, 0, 5.5, 0, rocket);
  mesh(new THREE.ConeGeometry(0.2, 0.4, 12), M.red, 0, 6.3, 0, rocket);
  box(rocket, M.win, 0.02, 0.18, 0.18, 0.56, 4.6, 0).rotation.y = 0;
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2, fin = box(rocket, M.accent, 0.08, 1.1, 0.9, Math.cos(a) * 0.75, 0.75, Math.sin(a) * 0.75);
    fin.rotation.y = -a;
  }
  cyl(rocket, M.dark, 0.32, 0.5, 0.5, 14, 0, 0.15, 0);
  const flame = mesh(new THREE.ConeGeometry(0.45, 3.0, 14, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.4, 0.5), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }), 0, -1.5, 0, rocket);
  flame.rotation.x = Math.PI; flame.castShadow = false; flame.visible = false;
  return { group: g, rocket, flame, arms, anim(t) { flame.scale.set(1 + 0.12 * Math.sin(t * 40), 1 + 0.2 * Math.sin(t * 33), 1 + 0.12 * Math.sin(t * 37)); } };
}

/* ---------- space-phase slot buildings that have no colony twin ---------- */
function turret(M) {
  const g = new THREE.Group();
  pad(g, M, 2.6);
  cyl(g, M.dark, 1.5, 1.8, 0.9, 8, 0, 0.7, 0);
  cyl(g, M.stripe, 1.52, 1.52, 0.12, 8, 0, 0.9, 0);
  const head = new THREE.Group(); head.position.set(0, 1.3, 0); g.add(head);
  cyl(head, M.steel, 1.0, 1.15, 0.6, 10, 0, 0.1, 0);
  box(head, M.panel, 1.4, 0.7, 1.3, 0, 0.6, 0);
  for (const s of [-0.35, 0.35]) { const b = cyl(head, M.black, 0.12, 0.14, 2.2, 8, 1.4, 0.65, s); b.rotation.z = Math.PI / 2; }
  lightBulb(head, M.redLight, -0.5, 1.0, 0, 0.08);
  return { group: g, anim(t) { head.rotation.y = 0.8 * Math.sin(t * 0.35); } };
}
function domeGen(M) {
  const g = new THREE.Group();
  pad(g, M, 2.8);
  cyl(g, M.white, 0.5, 0.8, 2.6, 8, 0, 1.5, 0);
  const orb = sph(g, M.cyan, 0.38, 0, 3.0, 0, 12, 8); orb.castShadow = false;
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; strut(g, M.steel, [Math.cos(a) * 1.6, 0.3, Math.sin(a) * 1.6], [Math.cos(a) * 0.45, 2.6, Math.sin(a) * 0.45], 0.08); }
  const dome = mesh(new THREE.IcosahedronGeometry(2.9, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.1, 1.3), wireframe: true, transparent: true, opacity: 0.25, depthWrite: false }), 0, 0.2, 0, g);
  dome.castShadow = false;
  return { group: g, anim(t) { orb.scale.setScalar(0.9 + 0.15 * Math.sin(t * 3)); dome.rotation.y = t * 0.1; } };
}

export const MODELS = { hq, hab, drill, crystal, solar, pump, lab, port, turret, domeGen };
/** space-phase slot building -> model */
export const SLOT_MODEL = { metalMine: 'drill', crystalMine: 'crystal', deutRig: 'pump', shipyard: 'port', turret: 'turret', shieldDome: 'domeGen' };
