// NOVARA 3D — RTS camera rig, selection and orders (agent 9, passe « whaou » agent E).
// No OrbitControls: a critically-damped focus/yaw/pitch/dist rig, cinematic flyTo, camera shake,
// idle breathing, ship follow, plus picking, box select, groups and order markers.
// Engagement pass (agent 4): targeting mode (beginTargeting), camera override for the pilot,
// onAbilityKey (R).
import * as THREE from 'three';
import { issueOrder } from '../sim/units.js';
import { notify } from '../sim/world.js';
import { bus } from '../core/util.js';
import { FEATURES } from '../config.js';
import { t, tr, addStrings } from '../core/i18n.js';

addStrings({
  fr: {
    'ctl.tapHint': 'Vaisseaux sélectionnés : touchez l’espace pour les y envoyer, un ennemi pour l’attaquer',
    'ctl.k.lclick': 'Clic gauche', 'ctl.d.lclick': 'Sélectionner (Maj = ajouter ou retirer)',
    'ctl.k.drag': 'Glisser (gauche)', 'ctl.d.drag': 'Sélection par rectangle',
    'ctl.k.dblShip': 'Double-clic vaisseau', 'ctl.d.dblShip': 'Sélectionner les vaisseaux du même type à l\'écran et suivre ce vaisseau',
    'ctl.k.dblPlanet': 'Double-clic planète', 'ctl.d.dblPlanet': 'Survoler et centrer la planète (suivie ensuite)',
    'ctl.k.rclick': 'Clic droit', 'ctl.d.rclick': 'Ordonner : déplacer, attaquer, défendre ou capturer',
    'ctl.k.rclickPlanet': 'Clic droit (planète seule)', 'ctl.d.rclickPlanet': 'Définir le point de ralliement',
    'ctl.k.wheel': 'Molette', 'ctl.d.wheel': 'Zoomer vers le curseur',
    'ctl.k.rotate': 'Clic milieu / Alt + glisser', 'ctl.d.rotate': 'Tourner la caméra',
    'ctl.k.qe': 'Q / E', 'ctl.d.qe': 'Tourner à gauche / à droite',
    'ctl.k.wasd': 'W / A / D / flèches', 'ctl.d.wasd': 'Déplacer la caméra (flèche bas : reculer)',
    'ctl.k.edge': 'Bord de l\'écran', 'ctl.d.edge': 'Défilement vers le bord',
    'ctl.k.space': 'Espace', 'ctl.d.space': 'Centrer sur la sélection',
    'ctl.k.f': 'F', 'ctl.d.f': 'Piloter le vaisseau sélectionné (F ou Échap pour sortir)',
    'ctl.k.r': 'R', 'ctl.d.r': 'Capacité de classe de la sélection (ciblée si besoin)',
    'ctl.k.fkeys': 'F2 à F6', 'ctl.d.fkeys': 'Pouvoirs de commandant (frappe, bouclier, saut, drones, surcharge)',
    'ctl.k.h': 'H', 'ctl.d.h': 'Aller à la planète mère',
    'ctl.k.s': 'S', 'ctl.d.s': 'Arrêter les vaisseaux sélectionnés',
    'ctl.k.ctrlNum': 'Ctrl + 1 à 9', 'ctl.d.ctrlNum': 'Enregistrer un groupe de vaisseaux',
    'ctl.k.numRecall': '1 à 9 (double appui)', 'ctl.d.numRecall': 'Rappeler un groupe (double appui = centrer)',
    'ctl.k.esc': 'Échap', 'ctl.d.esc': 'Tout désélectionner et arrêter le suivi (annule un ciblage)',
    'ctl.tipHint': 'Clic gauche : valider · Clic droit / Échap : annuler',
    'ctl.target': 'Cible',
    'ctl.outOfRange': '{label} — hors de portée',
    'ctl.aimEnemy': '{label} — viser un vaisseau ennemi',
  },
  en: {
    'ctl.tapHint': 'Ships selected: tap space to send them there, an enemy to attack it',
    'ctl.k.lclick': 'Left click', 'ctl.d.lclick': 'Select (Shift = add or remove)',
    'ctl.k.drag': 'Drag (left)', 'ctl.d.drag': 'Box select',
    'ctl.k.dblShip': 'Double-click ship', 'ctl.d.dblShip': 'Select same-type ships on screen and follow this ship',
    'ctl.k.dblPlanet': 'Double-click planet', 'ctl.d.dblPlanet': 'Fly to and centre the planet (then follow it)',
    'ctl.k.rclick': 'Right click', 'ctl.d.rclick': 'Order: move, attack, defend or capture',
    'ctl.k.rclickPlanet': 'Right click (planet only)', 'ctl.d.rclickPlanet': 'Set the rally point',
    'ctl.k.wheel': 'Wheel', 'ctl.d.wheel': 'Zoom toward the cursor',
    'ctl.k.rotate': 'Middle click / Alt + drag', 'ctl.d.rotate': 'Rotate the camera',
    'ctl.k.qe': 'Q / E', 'ctl.d.qe': 'Turn left / right',
    'ctl.k.wasd': 'W / A / D / arrows', 'ctl.d.wasd': 'Move the camera (down arrow: back)',
    'ctl.k.edge': 'Screen edge', 'ctl.d.edge': 'Scroll toward the edge',
    'ctl.k.space': 'Space', 'ctl.d.space': 'Centre on the selection',
    'ctl.k.f': 'F', 'ctl.d.f': 'Pilot the selected ship (F or Esc to exit)',
    'ctl.k.r': 'R', 'ctl.d.r': 'Class ability of the selection (targeted if needed)',
    'ctl.k.fkeys': 'F2 to F6', 'ctl.d.fkeys': 'Commander powers (strike, shield, jump, drones, overload)',
    'ctl.k.h': 'H', 'ctl.d.h': 'Go to the home planet',
    'ctl.k.s': 'S', 'ctl.d.s': 'Stop the selected ships',
    'ctl.k.ctrlNum': 'Ctrl + 1 to 9', 'ctl.d.ctrlNum': 'Save a ship group',
    'ctl.k.numRecall': '1 to 9 (double tap)', 'ctl.d.numRecall': 'Recall a group (double tap = centre)',
    'ctl.k.esc': 'Esc', 'ctl.d.esc': 'Deselect all and stop following (cancels a targeting)',
    'ctl.tipHint': 'Left click: confirm · Right click / Esc: cancel',
    'ctl.target': 'Target',
    'ctl.outOfRange': '{label} — out of range',
    'ctl.aimEnemy': '{label} — aim at an enemy ship',
  },
});

const HELP_IDS = ['lclick', 'drag', 'dblShip', 'dblPlanet', 'rclick', 'rclickPlanet', 'wheel', 'rotate', 'qe', 'wasd',
  'edge', 'space', 'f', 'r', 'fkeys', 'h', 's', 'ctrlNum', 'numRecall', 'esc'];
// Live list: each entry reads its text in the current language when accessed (hud.js reads it when it builds the help).
export const CONTROLS_HELP = HELP_IDS.map((id) => ({
  get k() { return t('ctl.k.' + id); },
  get d() { return t('ctl.d.' + id); },
}));

const DEG = Math.PI / 180;
const PITCH_MIN = 22 * DEG, PITCH_MAX = 80 * DEG, PITCH_DEF = 52 * DEG;
const DIST_MIN = 45, DIST_MAX = 2000, DIST_DEF = 300;
const RADIUS_MAX = 1950;   // campaign: the Outer Reach beyond the Breach
const SMOOTH = 0.14;          // critically-damped spring smoothing time (s): ~0.6 s to settle
const FLY_DEF = 1.2;          // default flyTo duration (s)
const IDLE_S = 6;             // seconds without input before the idle breathing starts
const IDLE_ORBIT = 0.01;      // rad/s of slow orbit while idle
const BREATH = 0.01;          // ±1 % distance breathing while idle
const SHAKE_UNIT = 4;         // strength 1 = ±4 units at dist 200
const SHAKE_ROLL = 0.025;     // max roll (rad) at strength 1
const EDGE = 12;
const DRAG_PX = 5;
const MARK_N = 8, MARK_LIFE = 0.6;
const MARK_COLORS = { move: 0x5fe39a, attack: 0xff4d6d, defend: 0x5ef2e8 };
const MOVE_KEYS = new Set(['w', 'z', 'a', 'd', 'q', 'e', 's', 'h', ' ', 'escape', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
const PAN_KEYS = new Set(['w', 'z', 'a', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
const RED = 0xff3344;
const TICK_AT = 1.2;          // tick marks distance from the reticle centre (ring radius = 1)

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapPi = (a) => {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
};
const isTyping = (t) => !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || !!t.isContentEditable);
const inPanel = (t) => !!t && typeof t.closest === 'function' && !!t.closest('.hud-panel');

// critically-damped smoothing (Unity SmoothDamp form). Returns the new value; the new velocity goes to sdVel.
let sdVel = 0;
function smoothDamp(cv, target, vel, smoothTime, dt) {
  const omega = 2 / smoothTime;
  const x = omega * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cv - target;
  const temp = (vel + omega * change) * dt;
  sdVel = (vel - omega * temp) * e;
  return target + (change + temp) * e;
}

export function createControls(ctx, world, views) {
  const camera = ctx.camera;
  const dom = ctx.dom;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _hit = new THREE.Vector3();
  const _pv = new THREE.Vector3();
  const _cam = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _spot = { x: 0, y: 0, z: 0 };
  const _scr = { x: 0, y: 0 };

  // goal = where the rig is heading, cur = smoothed values actually rendered
  const goal = { tx: 0, tz: 0, yaw: 0, pitch: PITCH_DEF, dist: DIST_DEF };
  const cur = { tx: 0, tz: 0, yaw: 0, pitch: PITCH_DEF, dist: DIST_DEF };
  let vTx = 0, vTz = 0, vYaw = 0, vPitch = 0, vDist = 0; // spring velocities
  let followPlanet = null;
  let followId = null;          // ship id followed (double-click), null when none
  let fly = null;               // active flyTo {t, dur, point, planet, s*, dy, t*, resolve}
  let idle = 0, clockT = 0;     // seconds since last input, global clock for breathing
  let trauma = 0, shakeDecay = 1, shakeT = 0; // camera shake
  let enabled = true;
  let disposed = false;
  let cameraOverride = null;    // setCameraOverride: fn(camera, dt) places the camera (pilot mode)
  let targeting = null;         // beginTargeting state, null when not targeting
  let abilityKeyCb = null;      // onAbilityKey (R)
  let savedCursor = '';
  let tipLastX = NaN, tipLastY = NaN;
  const keys = new Set();
  let pointerIn = false, mx = -1, my = -1, pointerOverPanel = false;
  let drag = null; // {button, x, y, lx, ly, moved, rotate, shift, box}
  let lastClick = { t: 0, key: '', x: 0, y: 0 };
  const groups = new Array(10).fill(null);
  const groupTap = new Array(10).fill(0);
  const listeners = [];
  const on = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    listeners.push([target, type, fn, opts]);
  };

  /* ---------- order markers (pool) ---------- */
  const markerParent = (ctx.layers && ctx.layers.fx) || ctx.scene;
  const ringGeo = new THREE.RingGeometry(0.82, 1, 40);
  ringGeo.rotateX(-Math.PI / 2);
  const markers = [];
  for (let i = 0; i < MARK_N; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 5;
    markerParent.add(mesh);
    markers.push({ mesh, mat, age: 0, active: false });
  }
  let markerIdx = 0;
  function spawnMarker(kind, x, z) {
    const m = markers[markerIdx];
    markerIdx = (markerIdx + 1) % MARK_N;
    m.age = 0; m.active = true;
    m.mat.color.setHex(MARK_COLORS[kind] || 0xffffff);
    m.mesh.position.set(x, 0.4, z);
    m.mesh.visible = true;
  }
  function updateMarkers(dt) {
    for (const m of markers) {
      if (!m.active) continue;
      m.age += dt;
      if (m.age >= MARK_LIFE) {
        m.active = false; m.mesh.visible = false; m.mat.opacity = 0;
        continue;
      }
      const k = m.age / MARK_LIFE;
      const s = 4 + 12 * k;
      m.mesh.scale.set(s, 1, s);
      m.mat.opacity = (1 - k) * 0.9;
    }
  }

  /* ---------- targeting reticle (pooled meshes, one HTML label) ---------- */
  const reticle = new THREE.Group();
  reticle.visible = false;
  reticle.renderOrder = 6;
  markerParent.add(reticle);
  const lineMat = new THREE.MeshBasicMaterial({
    color: 0x5ef2e8, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const fillMat = new THREE.MeshBasicMaterial({
    color: 0x5ef2e8, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const hatchMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.85,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const ringG = new THREE.RingGeometry(0.955, 1, 72); ringG.rotateX(-Math.PI / 2);
  const discG = new THREE.CircleGeometry(0.955, 48); discG.rotateX(-Math.PI / 2);
  const hatchG = new THREE.CircleGeometry(0.955, 48); hatchG.rotateX(-Math.PI / 2);
  const tickG = new THREE.PlaneGeometry(0.34, 0.03); tickG.rotateX(-Math.PI / 2);
  const fillMesh = new THREE.Mesh(discG, fillMat);
  const hatchMesh = new THREE.Mesh(hatchG, hatchMat);
  hatchMesh.visible = false;
  reticle.add(new THREE.Mesh(ringG, lineMat), fillMesh, hatchMesh);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    const tk = new THREE.Mesh(tickG, lineMat);
    tk.position.set(Math.cos(a) * TICK_AT, 0, Math.sin(a) * TICK_AT);
    tk.rotation.y = -a; // long axis radial
    reticle.add(tk);
  }
  let hatchTex = null;
  function hatchTexture() {
    if (hatchTex) return hatchTex;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    if (g) {
      g.strokeStyle = '#ff3344';
      g.lineWidth = 12;
      for (let i = -64; i <= 128; i += 32) {
        g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke();
      }
    }
    hatchTex = new THREE.CanvasTexture(c);
    hatchTex.wrapS = THREE.RepeatWrapping;
    hatchTex.wrapT = THREE.RepeatWrapping;
    hatchTex.repeat.set(4, 4);
    hatchMat.map = hatchTex;
    hatchMat.needsUpdate = true;
    return hatchTex;
  }
  function paintReticle(col) { lineMat.color.set(col); fillMat.color.set(col); }

  const tip = document.createElement('div');
  tip.className = 'target-label';
  tip.style.cssText = 'position:fixed;left:0;top:0;z-index:60;display:none;pointer-events:none;padding:5px 9px;'
    + 'border:1px solid #5ef2e8;border-radius:6px;background:rgba(6,12,22,0.85);color:#e8f6ff;'
    + 'font:600 12px/1.3 system-ui,sans-serif;white-space:nowrap;box-shadow:0 0 12px rgba(0,0,0,0.5);';
  const tipTitle = document.createElement('div');
  const tipHint = document.createElement('div');
  tipHint.style.cssText = 'font-weight:400;font-size:11px;opacity:0.7;margin-top:2px;';
  tipHint.textContent = t('ctl.tipHint');
  tip.appendChild(tipTitle);
  tip.appendChild(tipHint);
  document.body.appendChild(tip);
  // language change: refresh the static tip hint and force the targeting title to be rebuilt
  const offLang = bus.on('lang', () => {
    tipHint.textContent = t('ctl.tipHint');
    if (targeting) targeting.lastReason = undefined;
  });

  /* ---------- camera rig ---------- */
  /** exploration pass: the camera roams the charted zone only (sim/fog.js), so the map grows as you explore */
  function zone() {
    const F = world && world.fog;
    return F && F.view && FEATURES.fogOfWar !== false ? F.view : null;
  }
  function clampGoal() {
    goal.pitch = clamp(goal.pitch, PITCH_MIN, PITCH_MAX);
    const Z = zone();
    goal.dist = clamp(goal.dist, DIST_MIN, Z ? clamp(Z.r * 2.3, 650, DIST_MAX) : DIST_MAX);
    if (Z) {
      const dx = goal.tx - Z.x, dz = goal.tz - Z.z, R = Z.r + 200, d2z = dx * dx + dz * dz;
      if (d2z > R * R) { const s = R / Math.sqrt(d2z); goal.tx = Z.x + dx * s; goal.tz = Z.z + dz * s; }
    }
    const r2 = goal.tx * goal.tx + goal.tz * goal.tz;
    if (r2 > RADIUS_MAX * RADIUS_MAX) {
      const s = RADIUS_MAX / Math.sqrt(r2);
      goal.tx *= s; goal.tz *= s;
    }
    goal.yaw = wrapPi(goal.yaw);
  }

  function snapCur() {
    cur.tx = goal.tx; cur.tz = goal.tz; cur.yaw = goal.yaw;
    cur.pitch = goal.pitch; cur.dist = goal.dist;
    vTx = vTz = vYaw = vPitch = vDist = 0;
  }

  /* ---------- user input & flight ---------- */
  // any user action: resets the idle timer and interrupts a cinematic flight (blends into normal control)
  function userInput() {
    idle = 0;
    cancelFly();
  }

  function cancelFly() {
    if (!fly) return;
    const r = fly.resolve;
    fly = null;
    r(false);
  }

  function focus(point, dist, instant, yaw) {
    if (!point) return;
    cancelFly();
    if (typeof yaw === 'number') goal.yaw = yaw;
    followPlanet = null;
    followId = null;
    const planets = world.planets || [];
    for (let i = 0; i < planets.length; i++) {
      if (planets[i].pos === point) { followPlanet = planets[i]; break; }
    }
    goal.tx = point.x;
    goal.tz = point.z;
    if (dist != null) goal.dist = dist;
    clampGoal();
    if (instant) snapCur();
  }

  /**
   * Cinematic move from the CURRENT camera values to (point, dist, yaw, pitch) over `duration` s (easeInOutCubic).
   * If `point` is a planet's pos object, the target tracks it and the planet is followed when the flight ends.
   * Resolves true at the end, false if interrupted by user input or disposal.
   */
  function flyTo(point, dist, yaw, pitch, duration) {
    let resolveFn = null;
    const done = new Promise((res) => { resolveFn = res; });
    if (!point || disposed || cameraOverride) { resolveFn(false); return done; }
    cancelFly();
    followId = null;
    followPlanet = null;
    let planet = null;
    const planets = world.planets || [];
    for (let i = 0; i < planets.length; i++) {
      if (planets[i].pos === point) { planet = planets[i]; break; }
    }
    const toYaw = typeof yaw === 'number' ? yaw : cur.yaw;
    const toPitch = typeof pitch === 'number' ? clamp(pitch, PITCH_MIN, PITCH_MAX) : cur.pitch;
    const toDist = dist != null ? clamp(dist, DIST_MIN, DIST_MAX) : cur.dist;
    fly = {
      t: 0, dur: Math.max(0.05, Number(duration) || FLY_DEF), point, planet,
      sx: cur.tx, sz: cur.tz, sd: cur.dist, sp: cur.pitch, sy: cur.yaw,
      dy: wrapPi(toYaw - cur.yaw), td: toDist, tp: toPitch, resolve: resolveFn,
    };
    return done;
  }

  function stepFly(dt) {
    const f = fly;
    f.t += dt;
    const u = f.t >= f.dur ? 1 : f.t / f.dur;
    const p = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; // easeInOutCubic
    cur.tx = goal.tx = f.sx + (f.point.x - f.sx) * p;
    cur.tz = goal.tz = f.sz + (f.point.z - f.sz) * p;
    cur.dist = goal.dist = f.sd + (f.td - f.sd) * p;
    cur.pitch = goal.pitch = f.sp + (f.tp - f.sp) * p;
    cur.yaw = goal.yaw = f.sy + f.dy * p;
    vTx = vTz = vYaw = vPitch = vDist = 0;
    if (u >= 1) {
      fly = null;
      if (f.planet) followPlanet = f.planet;
      f.resolve(true);
    }
  }

  // pan in the camera's ground frame; amt = fraction of dist per call (user input only)
  function pan(f, r, amt) {
    cancelFly();
    followId = null;
    const fx = -Math.cos(goal.yaw), fz = -Math.sin(goal.yaw);
    const rx = Math.sin(goal.yaw), rz = -Math.cos(goal.yaw);
    const sp = goal.dist * amt;
    goal.tx += (fx * f + rx * r) * sp;
    goal.tz += (fz * f + rz * r) * sp;
    followPlanet = null;
  }

  function applyKeys(dt) {
    let f = 0, r = 0;
    if (keys.has('w') || keys.has('z') || keys.has('arrowup')) f += 1;
    if (keys.has('arrowdown')) f -= 1;
    if (keys.has('a') || keys.has('arrowleft')) r -= 1;
    if (keys.has('d') || keys.has('arrowright')) r += 1;
    if (f || r) pan(f, r, dt * 0.9);
    if (keys.has('q')) { goal.yaw -= 1.6 * dt; cancelFly(); }
    if (keys.has('e')) { goal.yaw += 1.6 * dt; cancelFly(); }
  }

  function applyEdgePan(dt) {
    if (!pointerIn || pointerOverPanel || drag || !document.hasFocus()) return;
    let f = 0, r = 0;
    if (my <= EDGE) f += 1; else if (my >= window.innerHeight - EDGE) f -= 1;
    if (mx <= EDGE) r -= 1; else if (mx >= window.innerWidth - EDGE) r += 1;
    if (f || r) pan(f, r, dt * 0.6);
  }

  function sstep01(x) { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); }
  function startShipFollow(id) {
    cancelFly();
    followPlanet = null;
    followId = id;
  }

  /* ---------- camera shake (bus 'camera:shake') ---------- */
  const unsubShake = bus.on('camera:shake', (p) => {
    if (disposed) return;
    const s = clamp(Number(p && p.strength) || 0, 0, 1);
    if (s <= 0) return;
    const dur = Math.max(0.05, Number(p && p.duration) || 0.5);
    const rate = 1 / dur;
    shakeDecay = trauma > 0.001 ? Math.min(shakeDecay, rate) : rate; // stacked shakes keep the longest decay
    trauma = Math.min(1, trauma + s);
  });

  // additive decaying shake on the camera position (never fed back into the rig); returns the roll to apply
  function applyShake(dt) {
    if (trauma <= 0) return 0;
    const amt = trauma;
    shakeT += dt;
    const sc = amt * SHAKE_UNIT * (cur.dist / 200);
    camera.position.x += sc * (Math.sin(shakeT * 47.3) * 0.6 + Math.sin(shakeT * 19.1 + 2.0) * 0.4);
    camera.position.y += sc * 0.6 * (Math.sin(shakeT * 37.9 + 1.1) * 0.6 + Math.sin(shakeT * 13.7) * 0.4);
    camera.position.z += sc * (Math.sin(shakeT * 41.7 + 3.0) * 0.6 + Math.sin(shakeT * 23.9 + 0.5) * 0.4);
    const roll = amt * SHAKE_ROLL * Math.sin(shakeT * 29.3 + 0.7);
    trauma = Math.max(0, trauma - shakeDecay * dt);
    return roll;
  }

  function update(dt) {
    if (disposed) return;
    dt = clamp(dt || 0, 0, 0.1);
    clockT += dt;
    if (cameraOverride) {
      // external rig (pilot mode): it places and orients the camera; pan, zoom, rotation, selection and edge pan are off
      try { cameraOverride(camera, dt); } catch (err) { console.error('[controls] camera override', err); }
      const oRoll = applyShake(dt);
      if (oRoll) camera.rotateZ(oRoll);
      camera.updateMatrixWorld();
      updateMarkers(dt);
      updateTargeting(dt);
      return;
    }
    if (enabled) {
      idle += dt;
      applyKeys(dt);
      applyEdgePan(dt);
    } else {
      goal.yaw += 0.03 * dt; // cinematic menu background
    }

    let breath = 0;
    if (fly) {
      stepFly(dt);
    } else {
      if (followId != null) {
        // follow a ship: track its interpolated position; stop silently if it died or vanished
        const s = world.shipsById ? world.shipsById.get(followId) : null;
        if (!s || s.dead) {
          followId = null;
        } else {
          const a = world.alpha == null ? 1 : world.alpha;
          const pp = s.ppos || s.pos;
          goal.tx = pp.x + (s.pos.x - pp.x) * a;
          goal.tz = pp.z + (s.pos.z - pp.z) * a;
        }
      } else if (followPlanet) {
        goal.tx = followPlanet.pos.x; goal.tz = followPlanet.pos.z;
      }
      // idle: slow orbit + ±1 % breathing (not while following a ship); stops instantly on input
      if (enabled && idle >= IDLE_S && followId == null) {
        goal.yaw += IDLE_ORBIT * dt;
        breath = Math.sin(clockT * 0.7) * BREATH;
      }
      clampGoal();
      // critically-damped glide towards the goal
      cur.tx = smoothDamp(cur.tx, goal.tx, vTx, SMOOTH, dt); vTx = sdVel;
      cur.tz = smoothDamp(cur.tz, goal.tz, vTz, SMOOTH, dt); vTz = sdVel;
      cur.dist = smoothDamp(cur.dist, goal.dist, vDist, SMOOTH, dt); vDist = sdVel;
      cur.pitch = smoothDamp(cur.pitch, goal.pitch, vPitch, SMOOTH, dt); vPitch = sdVel;
      const yT = cur.yaw + wrapPi(goal.yaw - cur.yaw);
      cur.yaw = smoothDamp(cur.yaw, yT, vYaw, SMOOTH, dt); vYaw = sdVel;
    }
    if (fly) clampGoal();

    // "wow" pass: the closer the camera, the flatter the view (side-on battles, horizon behind the ships);
    // the strategic top-down angle comes back as you zoom out
    const near = 1 - sstep01((cur.dist - 110) / (700 - 110));
    const pe = Math.max(PITCH_MIN, cur.pitch - near * 22 * DEG);
    const cp = Math.cos(pe);
    const d = cur.dist * (1 + breath);
    camera.position.set(
      cur.tx + d * cp * Math.cos(cur.yaw),
      d * Math.sin(pe),
      cur.tz + d * cp * Math.sin(cur.yaw),
    );

    const roll = applyShake(dt);
    camera.lookAt(cur.tx, 0, cur.tz);
    if (roll) camera.rotateZ(roll);
    camera.updateMatrixWorld();
    updateMarkers(dt);
    updateTargeting(dt);
  }

  /* ---------- picking helpers ---------- */
  function toNDC(cx, cy) {
    const r = dom.getBoundingClientRect();
    ndc.set(((cx - r.left) / (r.width || 1)) * 2 - 1, -((cy - r.top) / (r.height || 1)) * 2 + 1);
    return r;
  }

  // ground (y=0) point under a client pixel, or null
  function groundAt(cx, cy) {
    toNDC(cx, cy);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(groundPlane, _hit) ? _hit : null;
  }

  function pickAt(cx, cy) {
    toNDC(cx, cy);
    raycaster.setFromCamera(ndc, camera);
    let sid = null;
    try { sid = views && views.ships && views.ships.pick ? views.ships.pick(raycaster) : null; } catch (e) { sid = null; }
    if (sid != null) {
      const s = world.shipsById.get(sid);
      if (s && !s.dead) return { kind: 'ship', id: sid, ship: s };
    }
    const list = views && views.planets && views.planets.pickables;
    if (list && list.length) {
      const hits = raycaster.intersectObjects(list, false);
      for (let i = 0; i < hits.length; i++) {
        const pid = hits[i].object.userData ? hits[i].object.userData.planetId : undefined;
        if (pid !== undefined && pid !== null) return { kind: 'planet', id: pid };
      }
    }
    return null;
  }

  // project a ship (interpolated like the renderer) to client px; false when behind the camera
  function projectShip(s, r, out) {
    const a = world.alpha == null ? 1 : world.alpha;
    const pp = s.ppos || s.pos;
    _pv.set(
      pp.x + (s.pos.x - pp.x) * a,
      pp.y + (s.pos.y - pp.y) * a,
      pp.z + (s.pos.z - pp.z) * a,
    );
    _cam.copy(_pv).applyMatrix4(camera.matrixWorldInverse);
    if (_cam.z >= 0) return false;
    _pv.project(camera);
    out.x = r.left + (_pv.x + 1) * 0.5 * r.width;
    out.y = r.top + (1 - _pv.y) * 0.5 * r.height;
    return true;
  }

  /* ---------- selection ---------- */
  const isMine = (s) => !!s && !s.dead && s.owner === 0;
  const emitSel = () => bus.emit('selection', world.selection);

  function mineSelectedIds() {
    const out = [];
    for (const id of world.selection.ships) {
      const s = world.shipsById.get(id);
      if (isMine(s)) out.push(id);
    }
    return out;
  }

  function setShips(ids, additive) {
    const sel = world.selection;
    if (!additive) { sel.ships.clear(); sel.planetId = null; }
    for (const id of ids) sel.ships.add(id);
  }

  function selectPlanet(id, additive) {
    const sel = world.selection;
    if (!additive) sel.ships.clear();
    sel.planetId = id;
  }

  function clearSelection() {
    world.selection.ships.clear();
    world.selection.planetId = null;
  }

  function selectionCentroid(out) {
    let n = 0, x = 0, z = 0;
    for (const id of world.selection.ships) {
      const s = world.shipsById.get(id);
      if (isMine(s)) { x += s.pos.x; z += s.pos.z; n++; }
    }
    if (n) { out.x = x / n; out.y = 0; out.z = z / n; return out; }
    return null;
  }

  function storeGroup(n) {
    groups[n] = Array.from(world.selection.ships);
    emitSel();
  }

  function recallGroup(n) {
    const ids = (groups[n] || []).filter((id) => isMine(world.shipsById.get(id)));
    if (!ids.length) return;
    setShips(ids, false);
    const now = performance.now();
    const double = now - groupTap[n] < 400;
    groupTap[n] = now;
    emitSel();
    if (double) {
      let x = 0, z = 0;
      for (const id of ids) { const s = world.shipsById.get(id); x += s.pos.x; z += s.pos.z; }
      focus({ x: x / ids.length, y: 0, z: z / ids.length }, goal.dist, false);
    }
  }

  function selectSameTypeOnScreen(type) {
    const r = dom.getBoundingClientRect();
    const ids = [];
    for (const s of world.ships) {
      if (!isMine(s) || s.type !== type) continue;
      if (!projectShip(s, r, _scr)) continue;
      if (_scr.x < r.left || _scr.x > r.right || _scr.y < r.top || _scr.y > r.bottom) continue;
      ids.push(s.id);
    }
    setShips(ids, false);
  }

  function focusSelection() {
    const c = selectionCentroid(_spot);
    if (c) { focus({ x: c.x, y: 0, z: c.z }, goal.dist, false); return; }
    const pid = world.selection.planetId;
    const p = pid != null ? world.planets[pid] : null;
    if (p) focus(p.pos, goal.dist, false);
  }

  /* ---------- box select ---------- */
  function createBox() {
    const el = document.createElement('div');
    el.className = 'sel-box';
    el.style.cssText = 'position:absolute;pointer-events:none;z-index:50;border:1px solid #5ef2e8;background:rgba(94,242,232,0.08);left:0;top:0;width:0;height:0;';
    document.body.appendChild(el);
    return el;
  }

  function updateBox(el, x0, y0, x1, y1) {
    const sx = window.scrollX || 0, sy = window.scrollY || 0;
    el.style.left = (Math.min(x0, x1) + sx) + 'px';
    el.style.top = (Math.min(y0, y1) + sy) + 'px';
    el.style.width = Math.abs(x1 - x0) + 'px';
    el.style.height = Math.abs(y1 - y0) + 'px';
  }

  function removeBox(d) {
    if (d && d.box) {
      if (d.box.parentNode) d.box.parentNode.removeChild(d.box);
      d.box = null;
    }
  }

  function finishBox(d, cx, cy, shift) {
    const r = dom.getBoundingClientRect();
    const x0 = Math.min(d.x, cx), x1 = Math.max(d.x, cx);
    const y0 = Math.min(d.y, cy), y1 = Math.max(d.y, cy);
    const ids = [];
    for (const s of world.ships) {
      if (!isMine(s)) continue;
      if (!projectShip(s, r, _scr)) continue;
      if (_scr.x >= x0 && _scr.x <= x1 && _scr.y >= y0 && _scr.y <= y1) ids.push(s.id);
    }
    setShips(ids, shift);
    emitSel();
  }

  /* ---------- click handling ---------- */
  function leftClick(e, shift) {
    const hit = pickAt(e.clientX, e.clientY);
    const now = performance.now();
    const key = hit ? hit.kind + ':' + hit.id : '';
    const dbl = !!key && lastClick.key === key && now - lastClick.t < 350 &&
      Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) < 6;
    lastClick = { t: dbl ? 0 : now, key, x: e.clientX, y: e.clientY };

    if (!hit) {
      if (!shift) clearSelection();
      emitSel();
      return;
    }
    if (hit.kind === 'ship') {
      if (dbl) {
        // double-click: select same-type own ships on screen and follow this ship (any owner)
        if (hit.ship.owner === 0) selectSameTypeOnScreen(hit.ship.type);
        startShipFollow(hit.id);
        emitSel();
        return;
      }
      if (hit.ship.owner !== 0) return; // enemy ships: keep the selection (right-click attacks)
      if (shift) {
        const sel = world.selection.ships;
        if (sel.has(hit.id)) sel.delete(hit.id); else sel.add(hit.id);
      } else {
        setShips([hit.id], false);
      }
      emitSel();
      return;
    }
    // planet
    const p = world.planets[hit.id];
    if (!p) return;
    if (dbl) {
      flyTo(p.pos, p.radius * 6, goal.yaw, goal.pitch, 1.2);
      selectPlanet(p.id, shift);
      emitSel();
      return;
    }
    selectPlanet(p.id, shift);
    emitSel();
  }

  function rightClick(e) {
    const ids = mineSelectedIds();
    if (ids.length) {
      const hit = pickAt(e.clientX, e.clientY);
      if (hit && hit.kind === 'ship' && hit.ship.owner !== 0) {
        issueOrder(world, ids, { type: 'attack', shipId: hit.id });
        spawnMarker('attack', hit.ship.pos.x, hit.ship.pos.z);
      } else if (hit && hit.kind === 'planet') {
        const p = world.planets[hit.id];
        if (!p) return;
        if (p.owner === 0) {
          issueOrder(world, ids, { type: 'defend', planetId: p.id });
          spawnMarker('defend', p.pos.x, p.pos.z);
        } else {
          issueOrder(world, ids, { type: 'attackPlanet', planetId: p.id });
          spawnMarker('attack', p.pos.x, p.pos.z);
        }
      } else {
        const g = groundAt(e.clientX, e.clientY);
        if (!g) return;
        issueOrder(world, ids, { type: 'move', point: { x: g.x, y: 0, z: g.z } });
        spawnMarker('move', g.x, g.z);
      }
      return;
    }
    const pid = world.selection.planetId;
    const p = pid != null ? world.planets[pid] : null;
    if (p && p.owner === 0) {
      const g = groundAt(e.clientX, e.clientY);
      if (!g) return;
      p.rally = { x: g.x, y: 0, z: g.z };
      spawnMarker('move', g.x, g.z);
      bus.emit('rally', p);
    }
  }

  /* ---------- targeting (beginTargeting, cancelTargeting, isTargeting) ---------- */
  function safeCall(fn, arg) {
    if (typeof fn !== 'function') return;
    try { fn(arg); } catch (err) { console.error('[controls] callback', err); }
  }

  function fireAbility() {
    safeCall(abilityKeyCb);
  }

  function hideTargeting() {
    reticle.visible = false;
    tip.style.display = 'none';
  }

  // ends the targeting mode; returns the finished state (or null). Does not call any callback.
  function finishTargeting() {
    const t = targeting;
    if (!t) return null;
    targeting = null;
    hideTargeting();
    dom.style.cursor = savedCursor;
    return t;
  }

  // right click / Échap: ends the mode and tells the caller
  function cancelByUser() {
    const t = finishTargeting();
    if (t) safeCall(t.onCancel);
  }

  function inRangeOf(t, x, z) {
    const r = t.range;
    if (!r || !(r.max >= 0) || !r.from) return true;
    return Math.hypot(x - r.from.x, z - r.from.z) <= r.max;
  }

  // Evaluates the target under a client pixel into t: has (anything under the cursor), px/pz, shipId,
  // reason (1 ok, 2 out of range, 3 no enemy ship under the cursor) and valid (reason 1).
  function evalTarget(cx, cy, t) {
    let ok = false, px = 0, pz = 0, sid = null;
    if (t.kind === 'enemyShip') {
      toNDC(cx, cy);
      raycaster.setFromCamera(ndc, camera);
      try { sid = views && views.ships && views.ships.pick ? views.ships.pick(raycaster) : null; } catch (e) { sid = null; }
      const s = sid != null ? world.shipsById.get(sid) : null;
      if (s && !s.dead && s.owner !== 0) {
        const a = world.alpha == null ? 1 : world.alpha;
        const pp = s.ppos || s.pos;
        px = pp.x + (s.pos.x - pp.x) * a;
        pz = pp.z + (s.pos.z - pp.z) * a;
        ok = true;
      }
    }
    if (!ok) {
      sid = null;
      const g = groundAt(cx, cy);
      if (!g) { t.has = false; return; }
      px = g.x; pz = g.z;
    }
    const inR = inRangeOf(t, px, pz);
    t.has = true;
    t.px = px; t.pz = pz;
    t.shipId = ok ? sid : null;
    t.reason = (t.kind === 'enemyShip' && !ok) ? 3 : (!inR ? 2 : 1);
    t.valid = t.reason === 1;
  }

  function reasonText(tg) {
    if (tg.reason === 2) return t('ctl.outOfRange', { label: tr(tg.label) });
    if (tg.reason === 3) return t('ctl.aimEnemy', { label: tr(tg.label) });
    return tr(tg.label);
  }

  function updateTargeting(dt) {
    const t = targeting;
    if (!t) return;
    t.age += dt;
    if (!pointerIn || pointerOverPanel) { t.has = false; hideTargeting(); return; }
    evalTarget(mx, my, t);
    if (!t.has) { hideTargeting(); return; }
    reticle.visible = true;
    reticle.position.set(t.px, 0.6, t.pz);
    const s = t.radius * (1 + 0.035 * Math.sin(t.age * 6));
    reticle.scale.set(s, 1, s);
    fillMesh.visible = t.valid;
    hatchMesh.visible = !t.valid;
    fillMat.opacity = 0.2 + 0.08 * Math.sin(t.age * 6);
    const red = !t.valid;
    if (red !== t.lastRed) {
      t.lastRed = red;
      paintReticle(red ? RED : t.color);
      tip.style.borderColor = red ? '#ff3344' : t.hex;
    }
    if (t.reason !== t.lastReason) {
      t.lastReason = t.reason;
      tipTitle.textContent = reasonText(t);
    }
    if (tip.style.display !== 'block') tip.style.display = 'block';
    if (mx !== tipLastX || my !== tipLastY) {
      tipLastX = mx; tipLastY = my;
      tip.style.transform = 'translate(' + (mx + 18) + 'px,' + (my + 18) + 'px)';
    }
  }

  function pickTarget(cx, cy) {
    const t = targeting;
    if (!t) return;
    evalTarget(cx, cy, t);
    if (!t.has || !t.valid) return; // invalid: the reticle and the label already say why
    const result = t.kind === 'enemyShip' && t.shipId != null
      ? { shipId: t.shipId }
      : { point: { x: t.px, y: 0, z: t.pz } };
    const done = finishTargeting();
    if (done) safeCall(done.onPick, result);
  }

  /**
   * Ground targeting for a power or ability. kind 'point' and 'allyArea' pick a ground point ({point});
   * 'enemyShip' only accepts an enemy ship under the cursor ({shipId}). range {from:{x,z}, max} marks
   * targets beyond max as invalid (red hatch). Left click validates, right click / Échap cancels.
   */
  function beginTargeting(opts) {
    if (disposed) return;
    const o = opts || {};
    const prev = finishTargeting();
    if (prev) safeCall(prev.onCancel);
    cancelDrag();
    hatchTexture();
    const color = o.color != null ? o.color : 0x5ef2e8;
    targeting = {
      kind: o.kind === 'enemyShip' || o.kind === 'allyArea' ? o.kind : 'point',
      radius: Number(o.radius) > 0 ? Number(o.radius) : 30,
      color,
      hex: '#' + new THREE.Color(color).getHexString(),
      range: o.range || null,
      label: String(tr(o.label) || t('ctl.target')),
      onPick: o.onPick,
      onCancel: o.onCancel,
      age: 0, has: false, valid: false, reason: 1, shipId: null, px: 0, pz: 0,
      lastRed: undefined, lastReason: undefined,
    };
    paintReticle(color);
    tip.style.borderColor = targeting.hex;
    tipLastX = NaN; tipLastY = NaN;
    hideTargeting();
    savedCursor = dom.style.cursor;
    dom.style.cursor = 'crosshair';
  }

  /* ---------- camera override (pilot) ---------- */
  // rebuilds the orbit rig from the camera's current pose so that clearing the override does not jump
  function resyncFromCamera() {
    const P = camera.position;
    camera.getWorldDirection(_fwd);
    let tx, tz;
    if (_fwd.y < -0.02) {
      const k = -P.y / _fwd.y;
      tx = P.x + _fwd.x * k; tz = P.z + _fwd.z * k;
    } else {
      const h = Math.hypot(_fwd.x, _fwd.z) || 1;
      tx = P.x + (_fwd.x / h) * DIST_DEF; tz = P.z + (_fwd.z / h) * DIST_DEF;
    }
    const dx = P.x - tx, dz = P.z - tz;
    const hd = Math.hypot(dx, dz);
    goal.tx = tx; goal.tz = tz;
    goal.yaw = Math.atan2(dz, dx);
    goal.pitch = Math.atan2(P.y, hd);
    goal.dist = Math.hypot(hd, P.y);
    followId = null; followPlanet = null; idle = 0;
    clampGoal();
    snapCur();
  }

  function setCameraOverride(fn) {
    if (typeof fn !== 'function') {
      if (!cameraOverride) return;
      cameraOverride = null;
      resyncFromCamera();
      return;
    }
    cameraOverride = fn;
    cancelFly();
    cancelDrag();
    keys.clear();
    followId = null;
    followPlanet = null;
  }

  /* ---------- DOM listeners ---------- */
  function cancelDrag() {
    if (drag) removeBox(drag);
    drag = null;
  }

  /* ---------- touch (mobile pass): tap = select (or order when ships are selected and the target is hostile),
   * long press = order at that point, one finger = pan, two fingers = pinch zoom + twist rotate ---------- */
  const touches = new Map();   // pointerId -> {x, y}
  let tch = null;              // one-finger gesture state
  let pinch = null;            // two-finger gesture state
  const LONG_MS = 480, TAP_PX = 12;
  const fakeEv = (x, y) => ({ clientX: x, clientY: y, target: dom, shiftKey: false, button: 0, preventDefault() {} });
  function touchCentroid() {
    let x = 0, y = 0;
    for (const t of touches.values()) { x += t.x; y += t.y; }
    return { x: x / touches.size, y: y / touches.size };
  }
  function pinchState() {
    const [a, b] = [...touches.values()];
    return { d: Math.max(20, Math.hypot(b.x - a.x, b.y - a.y)), ang: Math.atan2(b.y - a.y, b.x - a.x), c: touchCentroid() };
  }
  function onTouchDown(e) {
    if (inPanel(e.target)) return;
    if (targeting) { pickTarget(e.clientX, e.clientY); return; }
    if (!enabled || cameraOverride) return;
    e.preventDefault();
    userInput();
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 1) {
      tch = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, fired: false };
      tch.timer = setTimeout(() => {
        if (!tch || tch.moved) return;
        tch.fired = true;
        onTouchLong(tch.x, tch.y);
      }, LONG_MS);
    } else if (touches.size === 2) {
      if (tch) { clearTimeout(tch.timer); tch.moved = true; }
      const st = pinchState();
      pinch = { d0: st.d, dist0: goal.dist, ang: st.ang, c: st.c };
    }
  }
  function onTouchMove(e) {
    const t = touches.get(e.pointerId);
    if (!t) return;
    t.x = e.clientX; t.y = e.clientY;
    if (touches.size >= 2 && pinch) {
      const st = pinchState();
      cancelFly();
      goal.dist = clamp(pinch.dist0 * (pinch.d0 / st.d), DIST_MIN, DIST_MAX);
      let da = st.ang - pinch.ang;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      goal.yaw -= da;
      pinch.ang = st.ang;
      panBy(pinch.c.x, pinch.c.y, st.c.x, st.c.y);
      pinch.c = st.c;
      clampGoal();
      return;
    }
    if (!tch) return;
    if (!tch.moved && Math.hypot(e.clientX - tch.x, e.clientY - tch.y) > TAP_PX) { tch.moved = true; clearTimeout(tch.timer); }
    if (tch.moved && !tch.fired) {
      cancelFly();
      panBy(tch.lx, tch.ly, e.clientX, e.clientY);
      clampGoal();
    }
    tch.lx = e.clientX; tch.ly = e.clientY;
  }
  function onTouchUp(e) {
    if (!touches.has(e.pointerId)) return;
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (touches.size === 0 && tch) {
      clearTimeout(tch.timer);
      const g = tch;
      tch = null;
      if (!g.moved && !g.fired && enabled) onTouchTap(g.x, g.y);
    }
    if (touches.size === 1 && !tch) {   // second finger lifted: keep panning with the remaining one, no tap
      const r = [...touches.values()][0];
      tch = { x: r.x, y: r.y, lx: r.x, ly: r.y, moved: true, fired: false, timer: 0 };
    }
  }
  /** Drag the ground under the finger from screen point (ax, ay) to (bx, by). */
  function panBy(ax, ay, bx, by) {
    const A = groundAt(ax, ay), B = groundAt(bx, by);
    if (!A || !B) return;
    goal.tx -= B.x - A.x; goal.tz -= B.z - A.z;
    followPlanet = null; followId = null;
  }
  /** the enemy ship nearest to a screen point within px pixels (a finger is wide: small ships in a melee are hard to hit) */
  function enemyNear(x, y, px) {
    const r = dom.getBoundingClientRect();
    let best = null, bd = px * px;
    const pt = { x: 0, y: 0 };
    for (const s of world.ships) {
      if (s.dead || s.owner === 0 || s.hid) continue;
      if (!projectShip(s, r, pt)) continue;
      const d = (pt.x - x) ** 2 + (pt.y - y) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  function onTouchTap(x, y) {
    // controls audit (player: "the controls are complicated"): with ships selected, ONE tap gives the order, in simple
    // mode too: on an enemy ship (within 40 px) = attack it, on an enemy world = attack it, on empty space = go there.
    // Without a selection a tap selects / opens the planet sheet as before. The long press stays as a shortcut.
    const ids = mineSelectedIds();
    if (ids.length) {
      const hit = pickAt(x, y);
      const foe = hit && hit.kind === 'ship' && hit.ship.owner !== 0 ? hit.ship : enemyNear(x, y, 40);
      const enemyWorld = hit && hit.kind === 'planet' && world.planets[hit.id] && world.planets[hit.id].owner !== 0;
      if (foe && !(hit && hit.kind === 'ship' && hit.ship.owner === 0)) {
        issueOrder(world, ids, { type: 'attack', shipId: foe.id });
        spawnMarker('attack', foe.pos.x, foe.pos.z);
        if (navigator.vibrate) { try { navigator.vibrate(12); } catch (_) { /* ignore */ } }
        return;
      }
      if (enemyWorld || !hit) {
        rightClick(fakeEv(x, y));   // enemy world = attack it, empty space = move there (with its marker)
        if (navigator.vibrate) { try { navigator.vibrate(12); } catch (_) { /* ignore */ } }
        return;
      }
    }
    leftClick(fakeEv(x, y), false);
    // the first time ships get selected by touch, say how to order them (once per device)
    if (mineSelectedIds().length) {
      let seen = false;
      try { seen = localStorage.getItem('novara.tapHint') === '1'; localStorage.setItem('novara.tapHint', '1'); } catch (_) { /* private mode */ }
      if (!seen) notify(world, t('ctl.tapHint'), 'info', 0);
    }
  }
  function onTouchLong(x, y) {
    // long press = the right click: move to the point, defend my planet, or set the rally point of the selected planet
    rightClick(fakeEv(x, y));
    if (navigator.vibrate) { try { navigator.vibrate(25); } catch (_) { /* ignore */ } }
  }

  function onPointerDown(e) {
    if (disposed) return;
    if (e.pointerType === 'touch') { onTouchDown(e); return; }
    if (targeting) {
      if (inPanel(e.target)) return;
      if (e.button === 0) pickTarget(e.clientX, e.clientY);
      else if (e.button === 2) cancelByUser();
      return;
    }
    if (!enabled || drag || cameraOverride) return;
    if (inPanel(e.target)) return;
    const b = e.button;
    if (b !== 0 && b !== 1 && b !== 2) return;
    userInput();
    if (b === 1) e.preventDefault();
    drag = {
      button: b, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY,
      moved: false, rotate: b === 1 || (b === 0 && e.altKey), shift: e.shiftKey, box: null,
    };
  }

  function onPointerMove(e) {
    if (e.pointerType === 'touch') { if (!disposed) onTouchMove(e); return; }
    mx = e.clientX; my = e.clientY; pointerIn = true;
    idle = 0;
    pointerOverPanel = inPanel(e.target);
    if (!drag || disposed) return;
    if (e.buttons === 0) { cancelDrag(); return; } // button released outside the window
    const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
    drag.lx = e.clientX; drag.ly = e.clientY;
    if (!enabled) return;
    if (drag.rotate) {
      cancelFly();
      goal.yaw -= dx * 0.006;
      goal.pitch += dy * 0.004;
      return;
    }
    const tot = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    if (tot > DRAG_PX) drag.moved = true;
    if (drag.button === 0 && tot > DRAG_PX) {
      if (!drag.box) drag.box = createBox();
      updateBox(drag.box, drag.x, drag.y, e.clientX, e.clientY);
    }
  }

  function onPointerUp(e) {
    if (e.pointerType === 'touch') { onTouchUp(e); return; }
    if (!drag || disposed) return;
    const d = drag;
    drag = null;
    if (e.button !== d.button) { removeBox(d); return; }
    if (d.box) {
      finishBox(d, e.clientX, e.clientY, d.shift || e.shiftKey);
      removeBox(d);
      return;
    }
    if (d.rotate || !enabled) return;
    if (d.button === 0 && !d.moved) leftClick(e, d.shift || e.shiftKey);
    else if (d.button === 2 && !d.moved) rightClick(e);
  }

  function onWheel(e) {
    if (!enabled || disposed || inPanel(e.target)) return;
    e.preventDefault();
    if (cameraOverride) return;
    userInput();
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16; else if (e.deltaMode === 2) dy *= 400;
    dy = clamp(dy, -400, 400); // bound bursts (trackpads) so zoom stays smooth
    const oldD = goal.dist;
    const nd = clamp(oldD * Math.exp(dy * 0.0012), DIST_MIN, DIST_MAX);
    if (Math.abs(nd - oldD) < 1e-3) return; // at min/max: no-op, no jitter
    const ratio = nd / oldD;
    const P = groundAt(e.clientX, e.clientY);
    if (P) {
      // keep the ground point under the cursor fixed while zooming
      goal.tx += (P.x - goal.tx) * (1 - ratio);
      goal.tz += (P.z - goal.tz) * (1 - ratio);
      followPlanet = null;
    }
    goal.dist = nd;
    clampGoal();
  }

  function onContextMenu(e) { e.preventDefault(); }
  function onAuxClick(e) { if (e.button === 1) e.preventDefault(); }

  function onKeyDown(e) {
    if (!enabled || disposed) return;
    if (isTyping(e.target)) return;
    userInput();
    const k = (e.key || '').toLowerCase();
    const code = e.code || '';
    const bare = !e.ctrlKey && !e.metaKey && !e.altKey;
    if (targeting) {
      // targeting: only Échap and camera moves; selection, groups, orders and R are suspended
      if (k === 'escape') { if (!e.repeat) { e.preventDefault(); cancelByUser(); } return; }
      if (bare && PAN_KEYS.has(k)) { if (k.startsWith('arrow')) e.preventDefault(); keys.add(k); }
      return;
    }
    if (cameraOverride) {
      // pilot mode: the rig is off; R still fires the class ability
      if (bare && k === 'r' && !e.repeat) fireAbility();
      return;
    }
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (digit) {
      const n = Number(digit[1]);
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) storeGroup(n); else recallGroup(n);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts alone
    if (MOVE_KEYS.has(k) || k === 'z') {
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      keys.add(k);
    }
    if (e.repeat) return;
    if (k === 'escape') { followId = null; clearSelection(); emitSel(); }
    else if (k === ' ') { e.preventDefault(); focusSelection(); }
    else if (k === 'h') {
      const f0 = world.factions[0];
      const home = f0 ? world.planets[f0.homeId] : null;
      if (home) focus(home.pos, 170, false);
    } else if (k === 's') {
      const ids = mineSelectedIds();
      if (ids.length) issueOrder(world, ids, { type: 'stop' });
    } else if (k === 'r') {
      fireAbility();
    }
  }

  function onKeyUp(e) {
    keys.delete((e.key || '').toLowerCase());
  }

  function onBlur() {
    keys.clear();
    pointerIn = false;
  }

  function onMouseOut(e) {
    if (!e.relatedTarget) pointerIn = false;
  }

  on(dom, 'pointerdown', onPointerDown);
  on(dom, 'wheel', onWheel, { passive: false });
  on(dom, 'contextmenu', onContextMenu);
  on(dom, 'auxclick', onAuxClick);
  on(window, 'pointermove', onPointerMove);
  on(window, 'pointerup', onPointerUp);
  on(window, 'pointercancel', (e) => { if (e.pointerType === 'touch') onTouchUp(e); else cancelDrag(); });
  dom.style.touchAction = 'none';   // the game handles pan / pinch itself
  on(window, 'keydown', onKeyDown);
  on(window, 'keyup', onKeyUp);
  on(window, 'blur', onBlur);
  on(document, 'mouseout', onMouseOut);

  snapCur();

  /* ---------- public API ---------- */
  return {
    update,
    focus,
    /** follow a ship at `dist` (simple mode: watch the fleet fly to its target) */
    followShip(id, dist, yaw) {
      startShipFollow(id);
      if (dist != null) goal.dist = clamp(dist, DIST_MIN, DIST_MAX);
      if (typeof yaw === 'number') goal.yaw = cur.yaw + wrapPi(yaw - cur.yaw);
    },
    flyTo,
    beginTargeting,
    cancelTargeting() { finishTargeting(); },   // programmatic: ends the mode without calling onCancel
    isTargeting() { return !!targeting; },
    setCameraOverride,
    /** seconds since the player last touched / clicked / pressed a key (automatic camera moves wait for ~4 s) */
    userIdle() { return idle; },
    get onAbilityKey() { return abilityKeyCb; },
    set onAbilityKey(fn) { abilityKeyCb = typeof fn === 'function' ? fn : null; },
    setEnabled(v) {
      enabled = !!v;
      if (!enabled) { keys.clear(); cancelDrag(); }
    },
    getState() {
      return {
        target: { x: cur.tx, y: 0, z: cur.tz },
        yaw: cur.yaw,
        pitch: cur.pitch,
        dist: cur.dist,
        follow: followPlanet ? followPlanet.id : null,
        followShip: followId,
        flying: !!fly,
        enabled,
        targeting: !!targeting,
        override: !!cameraOverride,
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (unsubShake) unsubShake();
      cancelFly();
      followId = null;
      followPlanet = null;
      for (const [target, type, fn, opts] of listeners) target.removeEventListener(type, fn, opts);
      listeners.length = 0;
      offLang();
      cancelDrag();
      keys.clear();
      cameraOverride = null;
      finishTargeting();
      for (const m of markers) {
        if (m.mesh.parent) m.mesh.parent.remove(m.mesh);
        m.mat.dispose();
      }
      ringGeo.dispose();
      if (reticle.parent) reticle.parent.remove(reticle);
      ringG.dispose(); discG.dispose(); hatchG.dispose(); tickG.dispose();
      lineMat.dispose(); fillMat.dispose(); hatchMat.dispose();
      if (hatchTex) { hatchTex.dispose(); hatchTex = null; }
      if (tip.parentNode) tip.parentNode.removeChild(tip);
    },
  };
}
