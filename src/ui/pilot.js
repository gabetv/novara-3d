// NOVARA 3D — mode pilotage direct (ENGAGE.md §3, agent 3).
// F : entrer dans le vaisseau joueur le plus puissant de la sélection (ou sortir).
// ZQSD / WASD (par position physique : KeyW/KeyS poussée, KeyA/KeyD virage, KeyQ/KeyE strafe) et flèches,
// Maj = boost, clic gauche maintenu = tir, souris = visée (aide à la visée : cône de 6° autour du curseur),
// clic droit = capacité de classe, F ou Échap = sortir, molette = distance de la caméra de poursuite.
import * as THREE from 'three';
import { SHIPS } from '../data.js';
import { bus } from '../core/util.js';
import { t, addStrings } from '../core/i18n.js';

addStrings({
  fr: {
    'pilot.ab.fighter': 'Postcombustion',
    'pilot.ab.interceptor': 'IEM',
    'pilot.ab.cruiser': 'Salve de missiles',
    'pilot.ab.destroyer': 'Canon principal',
    'pilot.ab.generic': 'capacité',
    'pilot.title': 'PILOTAGE — {name}',
    'pilot.hint': 'Z/S : avancer · Q/D : tourner · Espace / C : monter / descendre · Maj : boost · clic : tir · clic droit : {ability} · F / Échap : quitter',
    'pilot.hull': 'COQUE',
    'pilot.shield': 'BOUCLIER',
    'pilot.speed': 'VITESSE',
    'pilot.alt': 'ALT',
    'pilot.abilityUnavailable': 'Capacité indisponible',
    'pilot.abilityNotReady': 'Capacité pas encore prête',
    'pilot.selectFirst': 'Sélectionnez un vaisseau pour le piloter (F)',
    'pilot.shipLost': 'VAISSEAU PERDU',
    'pilot.exit': 'Quitter',
    'pilot.fire': 'TIR',
    'pilot.boost': 'BOOST',
    'pilot.touchHint': 'Le vaisseau avance seul. Pouce à gauche : gauche / droite pour tourner, haut / bas pour monter et descendre. TIR à droite (automatique sur une cible verrouillée).',
  },
  en: {
    'pilot.ab.fighter': 'Afterburner',
    'pilot.ab.interceptor': 'EMP',
    'pilot.ab.cruiser': 'Missile salvo',
    'pilot.ab.destroyer': 'Main cannon',
    'pilot.ab.generic': 'ability',
    'pilot.title': 'PILOTING — {name}',
    'pilot.hint': 'W/S: thrust · A/D: turn · Space / C: up / down · Shift: boost · click: fire · right click: {ability} · F / Esc: exit',
    'pilot.hull': 'HULL',
    'pilot.shield': 'SHIELD',
    'pilot.speed': 'SPEED',
    'pilot.alt': 'ALT',
    'pilot.abilityUnavailable': 'Ability unavailable',
    'pilot.abilityNotReady': 'Ability not ready yet',
    'pilot.selectFirst': 'Select a ship to pilot it (F)',
    'pilot.shipLost': 'SHIP LOST',
    'pilot.exit': 'Exit',
    'pilot.fire': 'FIRE',
    'pilot.boost': 'BOOST',
    'pilot.touchHint': 'The ship flies on its own. Left thumb: left / right to turn, up / down to climb and dive. FIRE on the right (automatic on a locked target).',
  },
});

const PRIORITY = { dreadnought: 6, destroyer: 4, frigate: 3, cruiser: 3, bomber: 2, interceptor: 2, fighter: 1 };
const ABILITY_KEY = { fighter: 'pilot.ab.fighter', interceptor: 'pilot.ab.interceptor', cruiser: 'pilot.ab.cruiser', destroyer: 'pilot.ab.destroyer', dreadnought: 'pilot.ab.destroyer' };
const abilityName = (type) => t(ABILITY_KEY[type] || 'pilot.ab.generic');
const AIM_HALF_DEG = 6;               // cône d'aide à la visée (demi-angle)
const CHASE_K_MIN = 0.6, CHASE_K_MAX = 2.6;
const HOLD_S = 1.0;                   // caméra figée sur l'explosion après la perte du vaisseau
const DEG = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const isTyping = (t) => !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || !!t.isContentEditable);

const STYLE = `
.pilot-hud{position:fixed;inset:0;pointer-events:none;z-index:60;color:#c9fbf7;font-family:system-ui,sans-serif;text-shadow:0 0 6px rgba(94,242,232,.55)}
.pilot-hud .ph-cross{position:absolute;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border:1.5px solid #5ef2e8;border-radius:50%;box-shadow:0 0 8px rgba(94,242,232,.7)}
.pilot-hud .ph-cross i{position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;background:#5ef2e8}
.pilot-hud .ph-lock{position:absolute;left:0;top:0;width:0;height:0;display:none}
.pilot-hud .ph-lock i{position:absolute;left:-22px;top:-22px;width:44px;height:44px;border:2px solid #ff4d6d;box-shadow:0 0 10px rgba(255,77,109,.6);transform:rotate(45deg)}
.pilot-hud .ph-title{position:absolute;left:50%;top:76px;transform:translateX(-50%);font-weight:700;font-size:14px;letter-spacing:.2em;white-space:nowrap}
.pilot-hud .ph-bars{position:absolute;left:50%;bottom:28px;transform:translateX(-50%);width:min(340px,70vw)}
.pilot-hud .ph-row{display:flex;align-items:center;gap:8px;font-size:11px;font-weight:600;letter-spacing:.12em;margin:5px 0}
.pilot-hud .ph-row span{width:82px}
.pilot-hud .ph-bar{flex:1;height:8px;border:1px solid rgba(94,242,232,.6);background:rgba(4,10,20,.55)}
.pilot-hud .ph-bar i{display:block;width:100%;height:100%;transform-origin:left center;background:#5ef2e8}
.pilot-hud .ph-sh{background:#7fd8ff !important}
.pilot-hud .ph-speed{position:absolute;right:18px;bottom:18px;text-align:right;font-size:12px;letter-spacing:.14em}
.pilot-hud .ph-speed b{display:block;font-size:30px;letter-spacing:0;font-variant-numeric:tabular-nums}
.pilot-hud .ph-speed small{display:block;margin-top:3px;font-size:12px;letter-spacing:.1em;opacity:.85}
.pilot-hud .ph-hint{position:absolute;left:18px;bottom:18px;font-size:12px;letter-spacing:.06em;opacity:.85}
body.piloting, body.piloting *{cursor:none !important}
.pilot-hud .ph-exit{position:absolute;right:14px;top:62px;pointer-events:auto;cursor:pointer !important;padding:8px 14px;min-height:40px;border-radius:6px;border:1px solid rgba(94,242,232,.6);background:rgba(4,10,20,.75);color:#dff9ff;font:700 13px 'Exo 2',sans-serif;letter-spacing:.12em;text-transform:uppercase}
.pilot-hud .ph-touch{display:none}
.pilot-hud.touch .ph-touch{display:block}
.pilot-hud.touch .ph-hint{display:none}
.pilot-hud.touch .ph-speed{bottom:auto;top:110px}
.pilot-hud.touch .ph-bars{bottom:10px;width:min(260px,40vw)}
.pilot-hud.touch .ph-title{top:58px;font-size:12px}
.pilot-hud .ph-steer{position:absolute;left:0;top:50px;bottom:0;width:58%;pointer-events:auto;touch-action:none}
.pilot-hud .ph-steer-tip{position:absolute;left:max(24px,env(safe-area-inset-left));bottom:160px;max-width:min(240px,34vw);font-size:12px;line-height:1.35;background:rgba(4,10,20,.55);padding:6px 8px;border-radius:6px;letter-spacing:.06em;color:#c9fbf7;opacity:.85;transition:opacity .4s}
.pilot-hud .ph-steer.used .ph-steer-tip{opacity:0}
.pilot-hud .ph-joy{position:absolute;left:max(18px,env(safe-area-inset-left));bottom:18px;width:128px;height:128px;pointer-events:none;border-radius:50%;border:2px solid rgba(94,242,232,.55);background:radial-gradient(circle,rgba(94,242,232,.12),rgba(4,10,20,.35));pointer-events:auto;touch-action:none}
.pilot-hud .ph-knob{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#9ff9f3,#2fb7ae);box-shadow:0 0 14px rgba(94,242,232,.6)}
.pilot-hud .ph-btn{position:absolute;pointer-events:auto;touch-action:none;border-radius:50%;border:2px solid rgba(94,242,232,.6);background:rgba(4,10,20,.55);color:#dff9ff;font:700 12px 'Exo 2',sans-serif;letter-spacing:.08em}
.pilot-hud .ph-btn.on{background:rgba(94,242,232,.35);box-shadow:0 0 16px rgba(94,242,232,.6)}
.pilot-hud .ph-fire{right:max(22px,env(safe-area-inset-right));bottom:26px;width:96px;height:96px;border-color:rgba(255,120,140,.8);font-size:15px}
.pilot-hud .ph-fire.on{background:rgba(255,77,109,.4);box-shadow:0 0 18px rgba(255,77,109,.6)}
.pilot-hud .ph-ab{right:max(130px,calc(env(safe-area-inset-right) + 112px));bottom:22px;width:66px;height:66px;font-size:10px;line-height:1.1;padding:4px}
.pilot-hud .ph-boost{right:max(40px,env(safe-area-inset-right));bottom:136px;width:62px;height:62px;font-size:11px}
body.piloting #hud .hud-panel:not(.top-bar){display:none !important}
`;

export function createPilot(ctx, world, views, controls) {
  const camera = ctx.camera;
  const dom = ctx.dom;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _hit = new THREE.Vector3();
  const _p = new THREE.Vector3();      // projection scratch
  const _c = new THREE.Vector3();      // view-space scratch
  const _tgt = new THREE.Vector3();
  const _look = new THREE.Vector3();
  const shipPos = new THREE.Vector3();
  const camPos = new THREE.Vector3();  // smoothed chase camera position (applied by the override)
  const lookPos = new THREE.Vector3(); // smoothed look target
  const hasOverride = typeof controls.setCameraOverride === 'function';

  let disposed = false;
  let ctlWasOn = true;
  let active = false;                  // a ship is being piloted
  let phase = 'off';                   // 'off' | 'pilot' | 'hold' (camera frozen on the explosion)
  let ship = null, shipId = null;
  let holdLeft = 0;
  let baseFov = 45, fovNow = 45;
  let chaseK = 1, roll = 0;
  let mx = -1, my = -1;
  let fireHeld = false;
  let lockId = null, lockX = 0, lockY = 0;
  const keys = new Set();
  const savedSel = [];
  let hud = null;
  let abilityMod = null;
  let lastSpeed = -1, lastHull = -1, lastSh = -1, lastCrossX = NaN, lastCrossY = NaN, lastLockShown = false;
  let lastLockX = NaN, lastLockY = NaN, lastAlt = NaN;

  let absPromise = null;
  const loadAbilities = () => {
    if (!absPromise) absPromise = import('../sim/abilities.js').catch((e) => { console.error('[pilot] abilities', e); return null; });
    return absPromise;
  };

  function notify(text, kind) {
    if (world.events && world.events.length < 4000) world.events.push({ type: 'notify', text, kind: kind || 'info', factionId: 0 });
  }

  /* ---------- camera override ---------- */
  // Called by controls.update() in place of its own placement. Applies the smoothed chase state computed in update().
  const overrideFn = (cam) => {
    if (phase === 'off' || disposed) return;
    cam.position.copy(camPos);
    cam.lookAt(lookPos);
    if (roll) cam.rotateZ(roll);
    cam.updateMatrixWorld();
  };

  // Hands the camera back to the rig, aimed at the look point, without a visible jump.
  function releaseOverride(cp, look) {
    if (hasOverride) controls.setCameraOverride(null);
    const dx = cp.x - look.x, dy = cp.y - look.y, dz = cp.z - look.z;
    const hz = Math.hypot(dx, dz) || 1;
    const d = clamp(Math.hypot(dx, dy, dz), 60, 1500);
    const yaw = Math.atan2(dz, dx);
    const pitch = Math.atan2(dy, hz);
    if (controls.focus) controls.focus({ x: look.x, y: 0, z: look.z }, d, true, yaw);
    if (controls.flyTo) controls.flyTo({ x: look.x, y: 0, z: look.z }, d, yaw, pitch, 0.6);
  }

  /* ---------- HUD ---------- */
  function ensureStyle() {
    if (document.getElementById('pilot-style')) return;
    const st = document.createElement('style');
    st.id = 'pilot-style';
    st.textContent = STYLE;
    document.head.appendChild(st);
  }

  // Fills the translated HUD texts (title, hint, labels). Called on build and on language change.
  function refreshHudText() {
    if (!hud || !ship) return;
    const T = SHIPS[ship.type];
    hud.title.textContent = t('pilot.title', { name: T ? T.name : ship.type });
    hud.hint.textContent = t('pilot.hint', { ability: abilityName(ship.type) });
    hud.lHull.textContent = t('pilot.hull');
    hud.lShield.textContent = t('pilot.shield');
    hud.lSpeed.textContent = t('pilot.speed');
    const r = hud.root;
    r.querySelector('.ph-exit').textContent = '✕ ' + t('pilot.exit');
    r.querySelector('.ph-fire').textContent = t('pilot.fire');
    r.querySelector('.ph-ab').textContent = abilityName(ship.type);
    r.querySelector('.ph-boost').textContent = t('pilot.boost');
    r.querySelector('.ph-steer-tip').textContent = t('pilot.touchHint');
  }

  /* ---------- touch controls (phones): virtual stick + fire / ability / boost buttons, exit button ---------- */
  const joy = { id: null, x: 0, y: 0 };
  let touchFire = false, touchBoost = false, touchOn = false;
  const isTouchDevice = () => document.body.classList.contains('mobile') ||
    (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints || 0) > 0 && !matchMedia('(hover: hover)').matches;
  function touchMode(on) { touchOn = !!on; if (hud) hud.root.classList.toggle('touch', touchOn); }
  function bindTouch(root) {
    const ex = root.querySelector('.ph-exit');
    ex.addEventListener('click', (e) => { e.stopPropagation(); exit(); });
    // floating stick: the whole left zone listens; the stick appears under the thumb
    const zone = root.querySelector('.ph-steer'), pad = root.querySelector('.ph-joy'), knob = root.querySelector('.ph-knob');
    const R = 52;
    let cx = 0, cy = 0;
    const setKnob = () => { knob.style.transform = 'translate(' + (joy.x * R) + 'px,' + (joy.y * R) + 'px)'; };
    const move = (e) => {
      let dx = (e.clientX - cx) / R, dy = (e.clientY - cy) / R;
      const L = Math.hypot(dx, dy);
      if (L > 1) { dx /= L; dy /= L; }
      joy.x = Math.abs(dx) < 0.08 ? 0 : dx; joy.y = Math.abs(dy) < 0.08 ? 0 : dy; setKnob();
    };
    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      touchMode(true);
      joy.id = e.pointerId; cx = e.clientX; cy = e.clientY;
      const zr = zone.getBoundingClientRect();
      pad.style.left = (cx - zr.left - 64) + 'px'; pad.style.top = (cy - zr.top - 64) + 'px'; pad.style.bottom = 'auto';
      zone.classList.add('used');
      try { zone.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      move(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === joy.id) { e.stopPropagation(); move(e); } });
    const up = (e) => {
      if (e.pointerId !== joy.id) return;
      joy.id = null; joy.x = 0; joy.y = 0; setKnob();
      pad.style.left = ''; pad.style.top = ''; pad.style.bottom = '';
    };
    zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up);
    if (isTouchDevice()) touchMode(true);
    const hold = (sel, set) => {
      const b = root.querySelector(sel);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); set(true); b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } });
      const off = () => { set(false); b.classList.remove('on'); };
      b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off);
    };
    hold('.ph-fire', (v) => { touchFire = v; });
    hold('.ph-boost', (v) => { touchBoost = v; });
    root.querySelector('.ph-ab').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); useAbility(); });
  }
  const offLang = bus.on('lang', () => refreshHudText());

  function buildHud() {
    ensureStyle();
    const root = document.createElement('div');
    root.className = 'pilot-hud';
    root.innerHTML =
      '<div class="ph-cross"><i></i></div>' +
      '<div class="ph-lock"><i></i></div>' +
      '<div class="ph-title"></div>' +
      '<div class="ph-bars">' +
        '<div class="ph-row"><span class="ph-l-hull"></span><div class="ph-bar"><i class="ph-hull"></i></div></div>' +
        '<div class="ph-row"><span class="ph-l-sh"></span><div class="ph-bar"><i class="ph-sh"></i></div></div>' +
      '</div>' +
      '<div class="ph-speed"><b>0</b><span class="ph-l-speed"></span><small class="ph-alt"></small></div>' +
      '<div class="ph-hint"></div>' +
      '<button class="ph-exit"></button>' +
      '<div class="ph-touch"><div class="ph-steer"><span class="ph-steer-tip"></span><div class="ph-joy"><i class="ph-knob"></i></div></div>' +
        '<button class="ph-btn ph-fire"></button><button class="ph-btn ph-ab"></button><button class="ph-btn ph-boost"></button></div>';
    document.body.appendChild(root);
    const q = (s) => root.querySelector(s);
    hud = {
      root, cross: q('.ph-cross'), lock: q('.ph-lock'), hull: q('.ph-hull'), sh: q('.ph-sh'), speed: q('.ph-speed b'),
      title: q('.ph-title'), hint: q('.ph-hint'), lHull: q('.ph-l-hull'), lShield: q('.ph-l-sh'), lSpeed: q('.ph-l-speed'),
    };
    refreshHudText();
    bindTouch(root);
    lastSpeed = lastHull = lastSh = -1;
    lastCrossX = lastCrossY = lastLockX = lastLockY = NaN;
    lastLockShown = false;
  }

  function destroyHud() {
    if (hud && hud.root.parentNode) hud.root.parentNode.removeChild(hud.root);
    hud = null;
  }

  function updateHud() {
    if (!hud) return;
    if (mx >= 0 && (mx !== lastCrossX || my !== lastCrossY)) {
      hud.cross.style.transform = 'translate(' + mx + 'px,' + my + 'px)';
      lastCrossX = mx; lastCrossY = my;
    }
    const show = lockId != null;
    if (show !== lastLockShown) { hud.lock.style.display = show ? 'block' : 'none'; lastLockShown = show; }
    if (show && (lockX !== lastLockX || lockY !== lastLockY)) {
      hud.lock.style.transform = 'translate(' + lockX + 'px,' + lockY + 'px)';
      lastLockX = lockX; lastLockY = lockY;
    }
    const hr = clamp(ship.hull / ship.hullMax, 0, 1);
    const sr = ship.shieldMax > 0 ? clamp(ship.shield / ship.shieldMax, 0, 1) : 0;
    if (Math.abs(hr - lastHull) > 0.002) { hud.hull.style.transform = 'scaleX(' + hr + ')'; lastHull = hr; }
    if (Math.abs(sr - lastSh) > 0.002) { hud.sh.style.transform = 'scaleX(' + sr + ')'; lastSh = sr; }
    const sp = Math.round(Math.hypot(ship.vel.x, ship.vel.z));
    if (sp !== lastSpeed) { hud.speed.textContent = String(sp); lastSpeed = sp; }
    const alt = Math.round(ship.pos.y);
    if (alt !== lastAlt) { lastAlt = alt; const el = hud.root.querySelector('.ph-alt'); if (el) el.textContent = t('pilot.alt') + ' ' + (alt > 0 ? '+' : '') + alt; }
  }

  /* ---------- aim assist ---------- */
  // Enemy ship closest to the cursor inside the aim cone (sticky on the current lock). Sets aimId/lockId.
  function updateAim(a) {
    const r = dom.getBoundingClientRect();
    const W = r.width || 1, H = r.height || 1;
    const px = mx < 0 ? r.left + W / 2 : mx;
    const py = my < 0 ? r.top + H / 2 : my;
    const cone = document.body.classList.contains('mobile') ? AIM_HALF_DEG * 2.4 : AIM_HALF_DEG;   // touch: no mouse aim
    const coneR = (H * 0.5) * Math.tan(cone * DEG) / Math.tan(camera.fov * 0.5 * DEG);
    camera.updateMatrixWorld();
    let best = null, bestD = Infinity, bx = 0, by = 0;
    const ships = world.ships;
    for (let i = 0; i < ships.length; i++) {
      const o = ships[i];
      if (o.dead || o.owner === ship.owner) continue;
      const pp = o.ppos || o.pos;
      _p.set(pp.x + (o.pos.x - pp.x) * a, pp.y + (o.pos.y - pp.y) * a, pp.z + (o.pos.z - pp.z) * a);
      _c.copy(_p).applyMatrix4(camera.matrixWorldInverse);
      if (_c.z >= 0) continue;                       // behind the camera
      _p.project(camera);
      const sx = r.left + (_p.x + 1) * 0.5 * W;
      const sy = r.top + (1 - _p.y) * 0.5 * H;
      const dx = sx - px, dy = sy - py, d2 = dx * dx + dy * dy;
      const thr = o.id === lockId ? coneR * 1.5 : coneR;   // hysteresis: keep the lock a little longer
      if (d2 <= thr * thr && d2 < bestD) { bestD = d2; best = o; bx = sx; by = sy; }
    }
    lockId = best ? best.id : null;
    lockX = bx; lockY = by;
    ship.pilot.aimId = lockId;
  }

  // Ground (y = 0) point under the cursor, written to _hit; false when none.
  function groundAtCursor() {
    const r = dom.getBoundingClientRect();
    const px = mx < 0 ? r.left + (r.width || 1) / 2 : mx;
    const py = my < 0 ? r.top + (r.height || 1) / 2 : my;
    ndc.set(((px - r.left) / (r.width || 1)) * 2 - 1, -((py - r.top) / (r.height || 1)) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return !!raycaster.ray.intersectPlane(groundPlane, _hit);
  }

  /* ---------- ability ---------- */
  function useAbility() {
    if (!active || !ship) return;
    const id = shipId;
    let target = null;
    if (lockId != null) target = { shipId: lockId };
    else if (groundAtCursor()) target = { point: { x: _hit.x, y: 0, z: _hit.z } };
    loadAbilities().then((m) => {
      if (!m || typeof m.useShipAbility !== 'function') { notify(t('pilot.abilityUnavailable'), 'bad'); return; }
      const res = m.useShipAbility(world, [id], target);
      if (res && res.ok === false && res.error) notify(res.error, 'bad');
      else if (res && res.used === 0) notify(t('pilot.abilityNotReady'), 'bad');
    });
  }

  /* ---------- enter / exit ---------- */
  function teardown() {
    active = false;
    if (ship) { ship.piloted = false; ship.pilot = null; }
    if (world.pilotId === shipId) world.pilotId = null;
    const sel = world.selection.ships;
    sel.clear();
    for (const id of savedSel) {
      const o = world.shipsById.get(id);
      if (o && !o.dead) sel.add(id);
    }
    savedSel.length = 0;
    bus.emit('selection', world.selection);
    destroyHud();
    dropStreaks();
    document.body.classList.remove('piloting');
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
    keys.clear();
    fireHeld = false; touchFire = false; touchBoost = false; joy.id = null; joy.x = 0; joy.y = 0; touchOn = false;
    if (controls.setEnabled && ctlWasOn) controls.setEnabled(true);
    ship = null; shipId = null; lockId = null;
  }

  function enter(id) {
    if (disposed) return false;
    const s = world.shipsById ? world.shipsById.get(id) : null;
    if (!s || s.dead || s.owner !== 0) return false;
    if (active) teardown();
    ship = s; shipId = id; active = true; phase = 'pilot';
    s.piloted = true;
    s.pilot = { thrust: 0, strafe: 0, turn: 0, boost: false, fire: false, aimId: null };
    world.pilotId = id;
    savedSel.length = 0;
    for (const sid of world.selection.ships) savedSel.push(sid);
    world.selection.ships.clear();
    bus.emit('selection', world.selection);
    baseFov = camera.fov; fovNow = baseFov;
    chaseK = 1; roll = 0; lockId = null;
    // start the chase spring from the current camera so the entry glides in
    camPos.copy(camera.position);
    const a = world.alpha == null ? 1 : world.alpha;
    const pp = s.ppos || s.pos;
    lookPos.set(pp.x + (s.pos.x - pp.x) * a, 0, pp.z + (s.pos.z - pp.z) * a);
    if (hasOverride) controls.setCameraOverride(overrideFn);
    ctlWasOn = !controls.getState || controls.getState().enabled !== false;
    if (controls.setEnabled) controls.setEnabled(false);
    document.body.classList.add('piloting');
    buildHud();
    return true;
  }

  function exit() {
    if (!active) return;
    teardown();
    phase = 'off';
    releaseOverride(camPos, lookPos);
  }

  function selectBest() {
    let best = null, bp = -1;
    for (const id of world.selection.ships) {
      const s = world.shipsById.get(id);
      if (!s || s.dead || s.owner !== 0) continue;
      const pr = PRIORITY[s.type] || 0;
      if (pr > bp) { bp = pr; best = id; }
    }
    return best;
  }

  function bestOverall() {
    let best = null, bp = -1;
    for (const s of world.ships) {
      if (s.dead || s.owner !== 0) continue;
      const pr = (PRIORITY[s.type] || 0) * 1000 + (s.hull / (s.hullMax || 1)) * 100;
      if (pr > bp) { bp = pr; best = s.id; }
    }
    return best;
  }
  function toggle() {
    if (active) { exit(); return; }
    const id = selectBest() ?? bestOverall();
    if (id == null) { notify(t('pilot.selectFirst'), 'info'); return; }
    enter(id);
  }

  /* ---------- speed streaks (pilot pass: "un vrai effet de vitesse") ---------- */
  const STREAK_N = 140, BOX = 70;
  let streaks = null;
  const stP = new Float32Array(STREAK_N * 3);
  function ensureStreaks() {
    if (streaks) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAK_N * 6), 3));
    const m = new THREE.LineBasicMaterial({ color: new THREE.Color(0.75, 0.9, 1.0), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    streaks = new THREE.LineSegments(g, m);
    streaks.frustumCulled = false;
    streaks.renderOrder = 5;
    (ctx.scene || camera.parent).add(streaks);
    for (let i = 0; i < STREAK_N; i++) {
      stP[i * 3] = camPos.x + (Math.random() - 0.5) * 2 * BOX;
      stP[i * 3 + 1] = camPos.y + (Math.random() - 0.5) * 2 * BOX * 0.6;
      stP[i * 3 + 2] = camPos.z + (Math.random() - 0.5) * 2 * BOX;
    }
  }
  function updateStreaks(dt, sp01, boost) {
    ensureStreaks();
    const k = clamp((sp01 - 0.15) / 0.85, 0, 1) * (boost ? 1.4 : 1);
    streaks.material.opacity = Math.min(0.85, 0.55 * k);
    streaks.visible = k > 0.01;
    if (!streaks.visible) return;
    const vx = ship.vel.x, vy = ship.vel.y || 0, vz = ship.vel.z;
    const v = Math.hypot(vx, vy, vz) || 1;
    const L = 2 + 10 * k;
    const A = streaks.geometry.attributes.position.array;
    for (let i = 0; i < STREAK_N; i++) {
      let x = stP[i * 3], y = stP[i * 3 + 1], z = stP[i * 3 + 2];
      // keep the dust in a box around the camera (wrap), the ship flies through it
      if (x - camPos.x > BOX) x -= 2 * BOX; else if (camPos.x - x > BOX) x += 2 * BOX;
      if (y - camPos.y > BOX * 0.6) y -= 1.2 * BOX; else if (camPos.y - y > BOX * 0.6) y += 1.2 * BOX;
      if (z - camPos.z > BOX) z -= 2 * BOX; else if (camPos.z - z > BOX) z += 2 * BOX;
      stP[i * 3] = x; stP[i * 3 + 1] = y; stP[i * 3 + 2] = z;
      const o = i * 6;
      A[o] = x; A[o + 1] = y; A[o + 2] = z;
      A[o + 3] = x - (vx / v) * L; A[o + 4] = y - (vy / v) * L; A[o + 5] = z - (vz / v) * L;
    }
    streaks.geometry.attributes.position.needsUpdate = true;
  }
  function dropStreaks() {
    if (!streaks) return;
    if (streaks.parent) streaks.parent.remove(streaks);
    streaks.geometry.dispose(); streaks.material.dispose();
    streaks = null;
  }

  /* ---------- per-frame ---------- */
  function applyChase(dt) {
    const pc = ship.pilot;
    const a = world.alpha == null ? 1 : world.alpha;
    const pp = ship.ppos || ship.pos;
    shipPos.set(pp.x + (ship.pos.x - pp.x) * a, pp.y + (ship.pos.y - pp.y) * a, pp.z + (ship.pos.z - pp.z) * a);
    const T = SHIPS[ship.type];
    const size = T ? T.size : 2;
    const fx = Math.cos(ship.yaw), fz = Math.sin(ship.yaw);
    // desired camera: behind and above, distance proportional to ship size, height 35 % of the distance
    const spd = Math.hypot(ship.vel.x, ship.vel.z);
    const sp01 = clamp(spd / ((T ? T.speed : 30) * 3.2), 0, 1);
    const D = (14 + size * 6) * chaseK * (1 + 0.35 * sp01);
    _tgt.set(shipPos.x - fx * D, shipPos.y + D * 0.35, shipPos.z - fz * D);
    // look a little ahead, towards the velocity
    _look.set(
      shipPos.x + fx * (4 + size) + ship.vel.x * 0.25,
      shipPos.y + (ship.vel.y || 0) * 0.35,
      shipPos.z + fz * (4 + size) + ship.vel.z * 0.25,
    );
    const kp = 1 - Math.exp(-dt * 6), kl = 1 - Math.exp(-dt * 9);
    camPos.lerp(_tgt, kp);
    lookPos.lerp(_look, kl);
    // roll into turns
    const rollT = -pc.turn * 0.09;
    roll += (rollT - roll) * (1 - Math.exp(-dt * 5));
    // FOV opens while boosting
    const fovT = baseFov + 14 * sp01 + (pc.boost ? 8 : 0);
    updateStreaks(dt, sp01, pc.boost);
    fovNow += (fovT - fovNow) * (1 - Math.exp(-dt * 4));
    if (Math.abs(camera.fov - fovNow) > 0.01) { camera.fov = fovNow; camera.updateProjectionMatrix(); }
    if (!hasOverride) overrideFn(camera);
  }

  function readInput() {
    const pc = ship.pilot;
    const k = keys;
    pc.thrust = ((k.has('KeyW') || k.has('ArrowUp')) ? 1 : 0) - ((k.has('KeyS') || k.has('ArrowDown')) ? 1 : 0);
    pc.turn = ((k.has('KeyD') || k.has('ArrowRight')) ? 1 : 0) - ((k.has('KeyA') || k.has('ArrowLeft')) ? 1 : 0);
    pc.strafe = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
    pc.climb = ((k.has('Space') || k.has('PageUp')) ? 1 : 0) - ((k.has('KeyC') || k.has('ControlLeft') || k.has('PageDown')) ? 1 : 0);
    pc.boost = k.has('ShiftLeft') || k.has('ShiftRight') || touchBoost;
    pc.fire = fireHeld || touchFire;
    if (touchOn) {
      // touch: the ship cruises on its own; the thumb steers (down = brake), auto-fire on the locked target
      if (!pc.thrust) pc.thrust = 0.85;
      pc.turn = clamp(pc.turn + joy.x * 1.25, -1, 1);
      if (!pc.climb) pc.climb = clamp(-joy.y * 1.2, -1, 1);   // thumb up = climb
      if (lockId != null) pc.fire = true;
    }
  }

  function update(dt) {
    if (disposed) return;
    dt = clamp(dt || 0, 0, 0.1);
    if (phase === 'hold') {
      holdLeft -= dt;
      if (holdLeft <= 0) { phase = 'off'; releaseOverride(camPos, lookPos); }
      else if (!hasOverride) overrideFn(camera);
      return;
    }
    if (phase !== 'pilot' || !active) return;
    if (world.outcome) { exit(); return; }
    if (!ship || ship.dead || world.shipsById.get(shipId) !== ship) {
      // ship lost: clean exit, banner, camera held on the explosion for HOLD_S
      const p = ship ? ship.pos : lookPos;
      lookPos.set(p.x, 0, p.z);
      teardown();
      phase = 'hold';
      holdLeft = HOLD_S;
      bus.emit('banner', { text: t('pilot.shipLost'), kind: 'bad' });
      if (!hasOverride) overrideFn(camera);
      return;
    }
    readInput();
    updateAim(world.alpha == null ? 1 : world.alpha);
    applyChase(dt);
    updateHud();
  }

  /* ---------- DOM listeners ---------- */
  function onKeyDown(e) {
    if (disposed || isTyping(e.target)) return;
    const c = e.code;
    if (c === 'KeyF') {
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggle();
      return;
    }
    if (!active) return;
    if (c === 'Escape') { exit(); return; }
    keys.add(c);
    if (c.indexOf('Arrow') === 0 || c === 'Space' || c === 'PageUp' || c === 'PageDown') e.preventDefault();
  }
  function onKeyUp(e) { keys.delete(e.code); }
  function onPointerMove(e) { if (e.pointerType === 'touch') return; mx = e.clientX; my = e.clientY; }
  function onPointerDown(e) {
    if (active && !disposed && e.pointerType === 'touch' && !touchOn) touchMode(true);
    if (!active || disposed || e.pointerType === 'touch') return;
    if (e.target instanceof Element && e.target.closest('.ph-exit')) return;
    if (e.button === 0) fireHeld = true;
    else if (e.button === 2) useAbility();
  }
  function onPointerUp(e) { if (e.button === 0) fireHeld = false; }
  function onWheel(e) {
    if (!active || disposed) return;
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16; else if (e.deltaMode === 2) dy *= 400;
    dy = clamp(dy, -400, 400);
    chaseK = clamp(chaseK * Math.exp(dy * 0.0012), CHASE_K_MIN, CHASE_K_MAX);
  }
  function onBlur() { keys.clear(); fireHeld = false; }
  function onContextMenu(e) { if (active) e.preventDefault(); }

  const listeners = [
    ['keydown', onKeyDown], ['keyup', onKeyUp], ['pointermove', onPointerMove],
    ['pointerdown', onPointerDown], ['pointerup', onPointerUp], ['blur', onBlur],
    ['contextmenu', onContextMenu],
  ];
  for (const [type, fn] of listeners) window.addEventListener(type, fn);
  window.addEventListener('wheel', onWheel, { passive: true });

  return {
    update,
    enter,
    exit,
    toggle,
    /** enter the strongest ship of the selection, else of the whole fleet */
    enterBest() { const id = selectBest() ?? bestOverall(); return id != null && enter(id); },
    dispose() {
      if (disposed) return;
      if (active) teardown();
      offLang();
      if (phase !== 'off') { phase = 'off'; if (hasOverride) controls.setCameraOverride(null); }
      disposed = true;
      for (const [type, fn] of listeners) window.removeEventListener(type, fn);
      window.removeEventListener('wheel', onWheel);
      document.body.classList.remove('piloting');
      const st = document.getElementById('pilot-style');
      if (st && st.parentNode) st.parentNode.removeChild(st);
    },
    get active() { return active; },
  };
}
