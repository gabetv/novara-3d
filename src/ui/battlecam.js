// NOVARA 3D — battle camera (2026-12-03, player: "make the space battles very cinematic").
// A director that takes the camera while the player's ships fight: letterbox bars, a title card naming the battle,
// then cuts between film shots built from the live ships (establishing orbit, chase, over-the-shoulder two-shot,
// fly-by, long-lens telephoto, low hero angle), a slow-motion kill cam when a big ship blows up, and an aftermath
// pull-back with the toll. It starts on its own when a fight begins (setting "auto"; never while the player is
// busy giving orders), the 🎬 button or C enters / leaves it, any touch on the 3D view gives the camera back.
// It only drives the camera through controls.setCameraOverride (the pilot rig uses the same hook).
import * as THREE from 'three';
import { SHIPS } from '../data.js';
import { RENDER, MAP, FEATURES } from '../config.js';
import { bus } from '../core/util.js';
import { t, addStrings } from '../core/i18n.js';

addStrings({
  fr: {
    'bc.watch': 'Vue cinéma', 'bc.watchTitle': 'Caméra de combat (C)', 'bc.exit': 'Reprendre la main',
    'bc.hint': 'Touchez la vue pour reprendre la main',
    'bc.at': 'Bataille de {p}', 'bc.atV': 'Bataille d’{p}', 'bc.deep': 'Bataille en espace profond',
    'bc.sub': '{a} vaisseaux contre {b}',
    'bc.win': 'Victoire', 'bc.lose': 'Défaite', 'bc.over': 'Fin du combat',
    'bc.toll': '{k} ennemis détruits · {l} pertes',
    'bc.opt': 'Caméra de combat', 'bc.opt.auto': 'automatique', 'bc.opt.manual': 'sur demande',
  },
  en: {
    'bc.watch': 'Cinema view', 'bc.watchTitle': 'Battle camera (C)', 'bc.exit': 'Take back control',
    'bc.hint': 'Touch the view to take back control',
    'bc.at': 'Battle of {p}', 'bc.atV': 'Battle of {p}', 'bc.deep': 'Deep-space battle',
    'bc.sub': '{a} ships against {b}',
    'bc.win': 'Victory', 'bc.lose': 'Defeat', 'bc.over': 'The fighting stops',
    'bc.toll': '{k} enemies destroyed · {l} lost',
    'bc.opt': 'Battle camera', 'bc.opt.auto': 'automatic', 'bc.opt.manual': 'on request',
  },
});

const SCAN_EVERY = 0.3;      // s between battle scans
const CLUSTER_R = 230;       // units: ships in the same fight
const QUIET_END = 2.6;       // s without any duel before the aftermath shot
const IDLE_BEFORE_AUTO = 6;  // s without player input before the camera may take over on its own (audit: was 3)
const MIN_FIGHTERS = 4;      // ships needed for an automatic start
const KILLCAM_GAP = 4.5;     // s between two kill cams
const DUR = { orbit: 5.5, establish: 4.4, chase: 4.4, two: 3.8, flyby: 3.3, tele: 4.0, low: 3.8, kill: 2.5, after: 4.6 };
const WEIGHT = { chase: 3, two: 3.2, flyby: 2, tele: 1.4, low: 1.6, establish: 0.9 };

const UP = new THREE.Vector3(0, 1, 0);
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const damp = (k, dt) => 1 - Math.exp(-k * dt);

export function createBattleCam({ hudRoot, ctx, getWorld, getControls }) {
  const camera = ctx.camera;
  const el = document.createElement('div');
  el.className = 'bcam';
  el.hidden = true;
  el.innerHTML = '<div class="bc-bar top"></div><div class="bc-bar bot"><span class="bc-tag"></span><button class="bc-exit"></button></div>'
    + '<div class="bc-title"><div class="bc-t"></div><div class="bc-line"></div><div class="bc-s"></div></div>';
  hudRoot.appendChild(el);
  const titleEl = el.querySelector('.bc-title'), tT = el.querySelector('.bc-t'), tS = el.querySelector('.bc-s');
  const tag = el.querySelector('.bc-tag'), exitBtn = el.querySelector('.bc-exit');
  // the 🎬 button sits above the "Pilot" button while a fight is on (phones hide the fleet-strength card)
  const goBtn = document.createElement('button');
  goBtn.className = 'bc-go hud-game';
  goBtn.hidden = true;
  goBtn.innerHTML = '<span class="bc-ico">🎬</span><span class="bc-lbl"></span>';
  hudRoot.appendChild(goBtn);

  let mode = 'auto';
  try { mode = localStorage.getItem('novara.bcam') || 'auto'; } catch (_) { /* private mode */ }

  let battle = null;    // { c: Vector3, R, members: [], since, quiet, killed, lost, dismissed, nA, nB, name }
  let on = false;       // director has the camera
  let shot = null;      // { type, t, dur, heroId, tgtId, side, yaw0, anchor, frozen }
  let lastType = '';
  let scanT = 0, lastInput = -1e9, clock = 0, killcamT = -1e9, titleT = -1, baseFov = 45;
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), gEye = new THREE.Vector3(), gLook = new THREE.Vector3();
  let fov = 45, gFov = 45, roll = 0, gRoll = 0, snap = true;
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _f = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3();

  const W = () => getWorld();
  const size = (s) => ((SHIPS[s.type] && SHIPS[s.type].size) || 2) * RENDER.shipScale;
  function ipos(s, out) {
    const w = W(); const a = w && w.alpha != null ? w.alpha : 1; const pp = s.ppos || s.pos;
    return out.set(pp.x + (s.pos.x - pp.x) * a, pp.y + (s.pos.y - pp.y) * a, pp.z + (s.pos.z - pp.z) * a);
  }
  const fwd = (s, out) => out.set(Math.cos(s.yaw || 0), 0, Math.sin(s.yaw || 0));
  const sideOf = (f, out) => out.set(-f.z, 0, f.x);
  const alive = (id) => { const w = W(); const s = id != null && w ? w.shipsById.get(id) : null; return s && !s.dead ? s : null; };
  const busy = () => {
    const b = document.body.classList;
    return b.contains('surface') || b.contains('piloting') || b.contains('cinema-on') || b.contains('tuto-on') || b.contains('docked');
  };

  /* ---------- battle detection: duels (ship -> hostile target) that involve the player ---------- */
  function scan(w) {
    const duel = [];
    for (const s of w.ships) {
      if (s.dead || s.targetId == null) continue;
      const tg = w.shipsById.get(s.targetId);
      if (!tg || tg.dead || tg.owner === s.owner) continue;
      if (s.owner !== 0 && tg.owner !== 0) continue;
      duel.push(s, tg);
    }
    if (!duel.length) return null;
    // seed: the duel nearest the current battle (keeps the same fight), else the biggest of the player's ships
    let seed = duel[0];
    if (battle) {
      let best = Infinity;
      for (const s of duel) { const d = (s.pos.x - battle.c.x) ** 2 + (s.pos.z - battle.c.z) ** 2; if (d < best) { best = d; seed = s; } }
    } else {
      let best = -1;
      for (const s of duel) if (s.owner === 0 && size(s) > best) { best = size(s); seed = s; }
    }
    const members = [];
    const seen = new Set();
    const R2 = CLUSTER_R * CLUSTER_R;
    for (const s of duel) {
      if (seen.has(s.id)) continue;
      if ((s.pos.x - seed.pos.x) ** 2 + (s.pos.z - seed.pos.z) ** 2 > R2) continue;
      seen.add(s.id); members.push(s);
    }
    // bystanders of both sides inside the fight's radius also belong to it
    for (const s of w.ships) {
      if (s.dead || seen.has(s.id)) continue;
      if ((s.pos.x - seed.pos.x) ** 2 + (s.pos.z - seed.pos.z) ** 2 > (CLUSTER_R * 0.6) ** 2) continue;
      seen.add(s.id); members.push(s);
    }
    const c = new THREE.Vector3();
    for (const s of members) c.add(_a.set(s.pos.x, s.pos.y, s.pos.z));
    c.multiplyScalar(1 / members.length);
    let R = 0;
    // spread = RMS distance (a few stragglers must not push the wide shots out to the sun)
    for (const s of members) R += (s.pos.x - c.x) ** 2 + (s.pos.z - c.z) ** 2;
    R = Math.sqrt(R / members.length) * 1.4;
    return { c, R: Math.min(110, Math.max(22, R)), members };
  }

  function battleName(w, c) {
    let best = null, bd = 520;
    for (const p of w.planets) { const d = Math.hypot(p.pos.x - c.x, p.pos.z - c.z) - p.radius; if (d < bd) { bd = d; best = p; } }
    // campaign finale: the battle is named after the capital it is fought for
    const C = w.campaign;
    if (C && C.flags.final != null) { const fp = w.planets[C.flags.final]; if (fp && Math.hypot(fp.pos.x - c.x, fp.pos.z - c.z) < fp.radius * 9) best = fp; }
    if (!best) return t('bc.deep');
    return /^[aeiouyàâäéèêëîïôöûüœh]/i.test(best.name) ? t('bc.atV', { p: best.name }) : t('bc.at', { p: best.name });   // « d’Érèbe », « de Kethis »
  }

  function updateBattle(w, dt) {
    scanT -= dt;
    if (battle) battle.quiet += dt;
    if (scanT > 0) return;
    scanT = SCAN_EVERY;
    const b = scan(w);
    if (b) {
      if (!battle) {
        battle = { c: b.c.clone(), R: b.R, members: b.members, since: clock, quiet: 0, killed: 0, lost: 0, dismissed: false, name: battleName(w, b.c) };
      } else {
        battle.c.lerp(b.c, 0.35); battle.R += (b.R - battle.R) * 0.35; battle.members = b.members; battle.quiet = 0;
      }
      // the title counts every ship of both sides around the fight, not only those already in a duel
      let nA = 0, nB = 0;
      const R2 = Math.max(150, battle.R * 2.2) ** 2;
      for (const s of w.ships) {
        if (s.dead || (s.pos.x - battle.c.x) ** 2 + (s.pos.z - battle.c.z) ** 2 > R2) continue;
        if (s.owner === 0) nA++; else if (s.owner >= 0) nB++;
      }
      battle.nA = nA; battle.nB = nB;
    } else if (battle && battle.quiet > QUIET_END) {
      if (on && shot && shot.type !== 'after') cut('after');
      else if (!on) battle = null;
    }
  }

  /* ---------- shot picking ---------- */
  /** orbit-shot yaw around the fight: the sun well out of frame, the fleets lit from the side (about 70° off the sun) */
  function sideYaw(dist, hk) {
    const c = battle.c, sunA = Math.atan2(-c.z, -c.x);
    let best = sunA + 1.2, bestScore = Infinity;
    for (let k = 0; k < 36; k++) {
      const y = sunA + (k / 36) * Math.PI * 2;
      _d.set(c.x + Math.cos(y) * dist, c.y + dist * hk, c.z + Math.sin(y) * dist);
      const sc = sunCos(_d, c);
      const off = Math.abs(Math.atan2(Math.sin(y - sunA), Math.cos(y - sunA)));   // 0 = camera on the sun side
      const score = (sc > 0.35 ? 10 + sc : 0) + Math.abs(off - 1.2) + Math.random() * 0.35;
      if (score < bestScore) { bestScore = score; best = y; }
    }
    return best;
  }
  function pickHero(pred, preferBig) {
    if (!battle) return null;
    const list = battle.members.filter((s) => !s.dead && pred(s));
    if (!list.length) return null;
    list.sort((a, b) => (preferBig ? size(b) - size(a) : 0) + ((b.targetId != null) - (a.targetId != null)) * 3);
    return list[Math.floor(Math.random() * Math.min(3, list.length))];
  }
  function cut(type, depth = 0) {
    const s = { type, t: 0, dur: DUR[type] || 4, heroId: null, tgtId: null, side: Math.random() < 0.5 ? -1 : 1, yaw0: 0, anchor: new THREE.Vector3(), frozen: false };
    if (type === 'chase' || type === 'two' || type === 'low') {
      const h = type === 'low' ? pickHero((x) => x.owner === 0 && size(x) >= 6, true) : pickHero((x) => x.owner === 0 && x.targetId != null, false) || pickHero((x) => x.owner === 0, true);
      if (!h) return cut(type === 'low' ? 'chase' : 'establish');
      s.heroId = h.id;
      if (type === 'two') {
        // aim at the hero's target, preferably one about to die (the kill then happens on screen)
        const tg = alive(h.targetId);
        if (!tg) return cut('chase');
        s.tgtId = tg.id;
      }
    } else if (type === 'flyby') {
      const h = pickHero((x) => Math.hypot(x.vel.x, x.vel.z) > 6, true);
      if (!h) return cut('two');
      s.heroId = h.id;
      ipos(h, _a); fwd(h, _f); sideOf(_f, _s);
      const sp = Math.max(8, Math.hypot(h.vel.x, h.vel.z)), S = size(h);
      s.anchor.copy(_a).addScaledVector(_f, sp * s.dur * 0.55).addScaledVector(_s, s.side * (S * 2.2 + 7)).addScaledVector(UP, S * 0.5 + 1.5);
    } else if (type === 'tele') {
      s.yaw0 = sideYaw(battle.R * 4 + 260, 0.06);
    } else if (type === 'orbit') {
      const p = finalPlanet();
      if (!p) return cut('establish');
      s.planetId = p.id;
      s.yaw0 = Math.atan2(battle.c.z - p.pos.z, battle.c.x - p.pos.x) + s.side * 0.35;   // above the planet, facing the fight
    } else if (type === 'establish' || type === 'after') {
      // side-lit: the sun (at the origin) a little behind and to the side of the camera
      s.yaw0 = sideYaw((battle.R * 2.3 + 80) * 1.2, 0.3);
    }
    shot = s;
    lastType = type;
    snap = true;
    if (type === 'after') showResult();
    // no frame that stares into the sun (the bloom whites the picture out): turn orbit shots away, re-pick the others
    if (type !== 'kill' && depth < 5) {
      frame(0);
      if (sunCos(gEye, gLook) > 0.78) {
        if (type !== 'establish' && type !== 'after' && type !== 'tele') return cut(['two', 'chase', 'establish', 'flyby'][depth % 4] === type ? 'establish' : ['two', 'chase', 'establish', 'flyby'][depth % 4], depth + 1);
      }
      snap = true;
    }
    return s;
  }
  /** campaign finale: the fight around the capital is filmed in low orbit, the planet's curve under the fleets */
  function finalPlanet() {
    const w = W(), C = w && w.campaign;
    if (!C || C.flags.final == null || !battle) return null;
    const p = w.planets[C.flags.final];
    return p && Math.hypot(p.pos.x - battle.c.x, p.pos.z - battle.c.z) < p.radius * 9 ? p : null;
  }
  function nextShot() {
    const WT = { ...WEIGHT };
    if (finalPlanet()) WT.orbit = 4.5;
    const pool = Object.keys(WT).filter((k) => k !== lastType);
    let sum = 0; for (const k of pool) sum += WT[k];
    let r = Math.random() * sum, pick = pool[0];
    for (const k of pool) { r -= WT[k]; if (r <= 0) { pick = k; break; } }
    cut(pick);
  }

  /* ---------- shot framing (goal eye / look / fov / roll for this frame) ---------- */
  function frame(dt) {
    const sh = shot, k = sh.t / sh.dur, c = battle.c, R = battle.R;
    let eyeK = 5, lookK = 7;
    gRoll = 0;
    switch (sh.type) {
      case 'establish': case 'after': {
        const after = sh.type === 'after';
        const yaw = sh.yaw0 + sh.t * (after ? -0.05 : 0.07);
        const dist = after ? (R * 1.5 + 50) + (R * 1.5 + 110) * ease(k) : (R * 2.3 + 80) * (1.18 - 0.18 * ease(k));
        gEye.set(c.x + Math.cos(yaw) * dist, c.y + dist * (after ? 0.22 + 0.25 * ease(k) : 0.26), c.z + Math.sin(yaw) * dist);
        gLook.copy(c);
        gFov = after ? 46 : 40; eyeK = 3; lookK = 3;
        break;
      }
      case 'chase': case 'two': case 'low': {
        const h = alive(sh.heroId);
        if (!h && !sh.frozen) { sh.frozen = true; sh.dur = Math.min(sh.dur, sh.t + 1.7); }
        if (sh.frozen) { eyeK = 1.2; lookK = 2; break; }   // hero lost: hold on the wreck for a beat
        const S = size(h);
        ipos(h, _a); fwd(h, _f); sideOf(_f, _s);
        sh.anchor.copy(_a);
        if (sh.type === 'chase') {
          gEye.copy(_a).addScaledVector(_f, -(S * 3.0 + 8)).addScaledVector(UP, S * 1.0 + 2.4).addScaledVector(_s, sh.side * (S * 0.8 + 1.6));
          gLook.copy(_a).addScaledVector(_f, S * 4 + 22);
          const tg = alive(h.targetId);
          if (tg) gLook.lerp(ipos(tg, _b), 0.35);
          gFov = 54; eyeK = 3.2; lookK = 5;
          gRoll = -sh.side * 0.04;
        } else if (sh.type === 'two') {
          const tg = alive(sh.tgtId) || alive(h.targetId);
          if (tg) { ipos(tg, _b); sh.tgtId = tg.id; } else _b.copy(_a).addScaledVector(_f, 30);
          _d.subVectors(_a, _b).setY(0);
          if (_d.lengthSq() < 1e-4) _d.copy(_f).negate();
          _d.normalize();
          sideOf(_d, _s);
          gEye.copy(_a).addScaledVector(_d, S * 2.4 + 7).addScaledVector(UP, S * 0.8 + 2.2).addScaledVector(_s, sh.side * (S * 1.3 + 3.5));
          gLook.copy(_a).lerp(_b, 0.68);
          gFov = 42; eyeK = 3.5; lookK = 4;
        } else {
          const push = 1.25 - 0.3 * ease(k);
          gEye.copy(_a).addScaledVector(_f, -S * 1.2 * push).addScaledVector(_s, sh.side * (S * 2.0 + 3) * push).addScaledVector(UP, -(S * 1.1 + 1.5) * push);
          gLook.copy(_a).addScaledVector(UP, S * 0.3).addScaledVector(_f, S * 1.4);
          gFov = 38; eyeK = 2.5; lookK = 3;
          gRoll = sh.side * 0.06;
        }
        break;
      }
      case 'flyby': {
        const h = alive(sh.heroId);
        gEye.copy(sh.anchor).addScaledVector(UP, Math.sin(sh.t * 0.6) * 0.4);
        if (h) gLook.copy(ipos(h, _a));
        gFov = 36; eyeK = 6; lookK = 9;
        gRoll = sh.side * 0.05 * (1 - k);
        break;
      }
      case 'tele': {
        const yaw = sh.yaw0 + sh.t * 0.012;
        const d = R * 4 + 260;   // (sideYaw picked this distance)
        gEye.set(c.x + Math.cos(yaw) * d, c.y + d * 0.06, c.z + Math.sin(yaw) * d);
        gLook.copy(c);
        gFov = 13 + 2 * (1 - ease(k)); eyeK = 3; lookK = 2.2;
        break;
      }
      case 'orbit': {
        const w = W(), p = w.planets[sh.planetId];
        if (!p) break;
        // the fight in front of the planet: the camera behind the fleets (sun at its back), the capital's curve filling
        // the background, a slow sideways glide
        const Rp = p.radius;
        _d.set(c.x - p.pos.x, 0, c.z - p.pos.z);
        if (_d.lengthSq() < 1) _d.set(1, 0, 0);
        _d.normalize(); sideOf(_d, _s);
        const glide = sh.side * (Rp * 0.9 - sh.t * Rp * 0.3);
        gEye.copy(c).addScaledVector(_d, Rp * 1.25).addScaledVector(_s, glide).addScaledVector(UP, Rp * 0.32);
        gLook.set(p.pos.x * 0.5 + c.x * 0.5, (p.pos.y || 0) + Rp * 0.42, p.pos.z * 0.5 + c.z * 0.5);
        gFov = 42; eyeK = 2.5; lookK = 2.5;
        gRoll = sh.side * 0.05;
        break;
      }
      case 'kill': {
        const yaw = sh.yaw0 + sh.t * 0.22, d = sh.dist;
        gEye.set(sh.anchor.x + Math.cos(yaw) * d, sh.anchor.y + d * 0.28, sh.anchor.z + Math.sin(yaw) * d);
        gLook.copy(sh.anchor);
        gFov = 40; eyeK = 6; lookK = 8;
        break;
      }
      default: break;
    }
    // hand-held breath on the close shots
    if (sh.type === 'chase' || sh.type === 'two' || sh.type === 'kill') {
      gLook.x += Math.sin(clock * 1.3) * 0.25; gLook.y += Math.sin(clock * 1.7 + 1) * 0.18;
    }
    // guards: a hull between the lens and the hero, or the sun in the lens, for half a second -> cut
    if (!snap && sh.type !== 'after' && sh.type !== 'kill' && sh.type !== 'establish') {
      const bad = sunCos(eye, look) > 0.86 || ((sh.type === 'chase' || sh.type === 'two' || sh.type === 'flyby') && sh.anchor && blocked(eye.x, eye.y, eye.z, gLook.x, gLook.y, gLook.z));
      sh.badT = bad ? (sh.badT || 0) + dt : 0;
      if (sh.badT > 0.5 && sh.t > 0.8) sh.dur = Math.min(sh.dur, sh.t + 0.05);
    }
    avoidBodies(gEye);
    if (snap) { eye.copy(gEye); look.copy(gLook); fov = gFov; roll = gRoll; snap = false; } else {
      eye.lerp(gEye, damp(eyeK, dt)); look.lerp(gLook, damp(lookK, dt));
      fov += (gFov - fov) * damp(4, dt); roll += (gRoll - roll) * damp(3, dt);
    }
    avoidBodies(eye);
  }
  // a view line from eye to target that no big hull blocks (kill cam): tries yaws around the wanted one
  function blocked(ex, ey, ez, tx, ty, tz) {
    const dx = tx - ex, dy = ty - ey, dz = tz - ez, L2 = dx * dx + dy * dy + dz * dz || 1;
    for (const m of battle.members) {
      if (m.dead) continue;
      const r = size(m) * 0.75;
      if (r < 4) continue;
      const px = m.pos.x - ex, py = m.pos.y - ey, pz = m.pos.z - ez;
      const u = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / L2));
      if (u > 0.92) continue;   // the wreck itself
      const qx = px - dx * u, qy = py - dy * u, qz = pz - dz * u;
      if (qx * qx + qy * qy + qz * qz < r * r) return true;
    }
    return false;
  }
  // cosine between the view direction and the sun (at the origin): > ~0.8 means the sun glares in the frame
  function sunCos(e, l) {
    const vx = l.x - e.x, vy = l.y - e.y, vz = l.z - e.z, vl = Math.hypot(vx, vy, vz) || 1, sl = Math.hypot(e.x, e.y, e.z) || 1;
    return -(vx * e.x + vy * e.y + vz * e.z) / (vl * sl);
  }
  function nearHull(ex, ey, ez) {
    for (const m of battle.members) {
      if (m.dead) continue;
      const r = size(m);
      if (r < 6) continue;
      if ((m.pos.x - ex) ** 2 + (m.pos.y - ey) ** 2 + (m.pos.z - ez) ** 2 < (r * 1.3) ** 2) return true;
    }
    return false;
  }
  function clearYaw(a, d, h, yaw) {
    for (const off of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, Math.PI]) {
      const y = yaw + off;
      const ex = a.x + Math.cos(y) * d, ey = a.y + h, ez = a.z + Math.sin(y) * d;
      if (blocked(ex, ey, ez, a.x, a.y, a.z) || nearHull(ex, ey, ez)) continue;
      if (sunCos(_d.set(ex, ey, ez), a) > 0.75) continue;
      return y;
    }
    return yaw;
  }
  // never inside a planet, the sun or a hull
  function avoidBodies(p) {
    if (battle) for (const m of battle.members) {
      if (m.dead) continue;
      const r = size(m) * (size(m) >= 6 ? 1.35 : 0.9) + 2;   // long capital hulls need a wider berth
      const dx = p.x - m.pos.x, dy = p.y - m.pos.y, dz = p.z - m.pos.z, d = Math.hypot(dx, dy, dz);
      if (d < r && d > 1e-3) p.set(m.pos.x + dx * r / d, m.pos.y + dy * r / d, m.pos.z + dz * r / d);
    }
    const w = W();
    const sun = MAP.sunRadius * 1.4;
    const ds = Math.hypot(p.x, p.y, p.z);
    if (ds < sun) p.multiplyScalar(sun / Math.max(1e-3, ds));
    for (const pl of w.planets) {
      const dx = p.x - pl.pos.x, dy = p.y - (pl.pos.y || 0), dz = p.z - pl.pos.z;
      const d = Math.hypot(dx, dy, dz), m = pl.radius * 1.42 + 3;   // outside the shield dome (radius × 1.35)
      if (d < m) { const f = m / Math.max(1e-3, d); p.set(pl.pos.x + dx * f, (pl.pos.y || 0) + dy * f, pl.pos.z + dz * f); }
    }
  }

  function override(cam, dt) {
    if (!shot || !battle) return;
    frame(dt);
    cam.position.copy(eye);
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
    if (roll) cam.rotateZ(roll);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  /* ---------- enter / leave ---------- */
  function start() {
    const c = getControls();
    if (on || !battle || !c || !c.setCameraOverride || busy()) return false;
    on = true;
    baseFov = camera.fov;
    el.hidden = false;
    document.body.classList.add('bcam-on');
    exitBtn.textContent = '✕ ' + t('bc.exit');
    tag.textContent = '● ' + t('bc.hint');
    c.setCameraOverride(override);
    cut(finalPlanet() ? 'orbit' : 'establish');
    // title card: the battle's name, then who fights whom
    tT.textContent = battle.name;
    tS.textContent = t('bc.sub', { a: battle.nA || 0, b: battle.nB || 0 });
    titleEl.classList.remove('out'); titleEl.classList.add('in');
    titleT = 3.2;
    bus.emit('battlecam', { on: true });
    return true;
  }
  function stop(giveBack = true) {
    if (!on) return;
    on = false;
    el.hidden = true;
    document.body.classList.remove('bcam-on');
    titleEl.classList.remove('in', 'out');
    camera.fov = baseFov; camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    const c = getControls();
    if (c && c.setCameraOverride) c.setCameraOverride(null);
    // back to the strategic view, framing the fight
    if (giveBack && c && c.flyTo && battle) {
      const yaw = Math.atan2(camera.position.z - battle.c.z, camera.position.x - battle.c.x);
      c.flyTo({ x: battle.c.x, y: 0, z: battle.c.z }, Math.max(170, battle.R * 2.6), yaw, 0.9, 1.1);
    }
    if (battle) battle.dismissed = true;
    shot = null;
    bus.emit('battlecam', { on: false });
  }

  function showResult() {
    const b = battle;
    const won = b.lost === 0 || b.members.every((s) => s.dead || s.owner === 0);
    const lostAll = b.members.every((s) => s.dead || s.owner !== 0);
    tT.textContent = lostAll ? t('bc.lose') : won ? t('bc.win') : t('bc.over');
    tS.textContent = t('bc.toll', { k: b.killed, l: b.lost });
    titleEl.classList.remove('out'); void titleEl.offsetWidth; titleEl.classList.add('in');
    titleT = DUR.after - 0.6;
  }

  /* ---------- input: any touch / drag / wheel on the 3D view gives the camera back ---------- */
  const dom = ctx.renderer.domElement;
  const onUser = () => { lastInput = clock; if (on) stop(true); };
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = (e.key || '').toLowerCase();
    if (k === 'c' && !(e.target && /input|textarea/i.test(e.target.tagName))) {
      if (on) stop(true); else if (battle) { battle.dismissed = false; start(); }
      return;
    }
    if (/^(arrow|[wasdqez ]|escape)/.test(k) || k === ' ') onUser();
    else lastInput = clock;
  };
  dom.addEventListener('pointerdown', onUser, true);
  dom.addEventListener('wheel', onUser, { capture: true, passive: true });
  window.addEventListener('keydown', onKey);
  // HUD clicks (orders, menus) count as "busy" for the automatic start, without leaving the cinema view
  const onHud = () => { lastInput = clock; };
  hudRoot.addEventListener('pointerdown', onHud, true);
  exitBtn.addEventListener('click', (e) => { e.stopPropagation(); stop(true); });
  goBtn.addEventListener('click', (e) => { e.stopPropagation(); if (battle) { battle.dismissed = false; start(); } });

  return {
    get on() { return on; },
    get shot() { return shot ? shot.type : null; },
    _shotT() { return shot ? { t: shot.t, dur: shot.dur } : null; },   // tests
    _dbg() { return { eye: eye.toArray().map(Math.round), look: look.toArray().map(Math.round), cam: camera.position.toArray().map(Math.round), sc: +sunCos(eye, look).toFixed(2), c: battle && battle.c.toArray().map(Math.round), yaw0: shot && shot.yaw0 }; },
    /** sim events of this frame: kill cam and the battle's toll */
    consume(events) {
      if (!battle) return;
      for (const e of events) {
        if (e.type !== 'kill' || !e.pos) continue;
        if (Math.hypot(e.pos.x - battle.c.x, e.pos.z - battle.c.z) > battle.R + 90) continue;
        if (e.victimOwner === 0) battle.lost++;
        else if (e.killerOwner === 0) battle.killed++;
        if (!on || !shot || shot.type === 'after' || shot.type === 'kill') continue;
        const vs = (SHIPS[e.victimType] && SHIPS[e.victimType].size) || 2;
        // only big hulls earn a kill cam (a fighter's death is over before the cut lands)
        if (vs < 3.4 || clock - killcamT < KILLCAM_GAP || shot.t < 0.6) continue;
        if (shot.type === 'establish' && titleT > 0.4) continue;   // let the title card play
        const big = vs >= 8;
        killcamT = clock;
        const yawCam = Math.atan2(eye.z - e.pos.z, eye.x - e.pos.x);
        const s = cut('kill');
        s.anchor.set(e.pos.x, e.pos.y || 0, e.pos.z);
        s.dist = vs * RENDER.shipScale * 4.6 + 22;
        s.yaw0 = clearYaw(s.anchor, s.dist, s.dist * 0.28, yawCam);
        if (FEATURES.fxShake) bus.emit('fx:slowmo', { scale: big ? 0.28 : 0.4, duration: big ? 1.3 : 0.8 });
      }
    },
    update(dt) {
      clock += dt;
      const w = W();
      if (!w || w.outcome) { if (on) stop(false); battle = null; goBtn.hidden = true; return; }
      updateBattle(w, dt);
      if (on && busy()) stop(false);
      goBtn.hidden = !battle || on;
      if (!goBtn.hidden) { goBtn.lastChild.textContent = t('bc.watch'); goBtn.title = t('bc.watchTitle'); }
      // automatic start: a real fight, the player is not busy giving orders, not dismissed for this battle
      if (!on && battle && mode === 'auto' && !battle.dismissed && battle.members.length >= MIN_FIGHTERS
        && clock - lastInput > IDLE_BEFORE_AUTO && w.speed > 0 && !busy()
        && !(getControls() && getControls().userIdle && getControls().userIdle() < IDLE_BEFORE_AUTO)) start();
      if (!on) return;
      if (titleT > 0) { titleT -= dt; if (titleT <= 0) titleEl.classList.replace('in', 'out'); }
      if (!shot) return;
      shot.t += dt;
      if (shot.t >= shot.dur) {
        if (shot.type === 'after') { stop(true); battle = null; return; }
        nextShot();
      }
    },
    /** a new world / leaving space: drop everything */
    reset() { if (on) stop(false); battle = null; shot = null; goBtn.hidden = true; },
    cycleMode() { mode = mode === 'auto' ? 'manual' : 'auto'; try { localStorage.setItem('novara.bcam', mode); } catch (_) { /* ignore */ } return mode; },
    modeLabel() { return `${t('bc.opt')} : ${t('bc.opt.' + mode)}`; },
    dispose() {
      dom.removeEventListener('pointerdown', onUser, true);
      dom.removeEventListener('wheel', onUser, { capture: true });
      window.removeEventListener('keydown', onKey);
      hudRoot.removeEventListener('pointerdown', onHud, true);
      el.remove(); goBtn.remove();
    },
  };
}
