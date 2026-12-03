// NOVARA 3D — units: spawning, formations, orders and steering (pure JS, never imports three.js).
import { FEATURES, MAP, COMBAT } from '../config.js';
import { SHIPS } from '../data.js';
import { newId, addShip, addEvent } from './world.js';
import { techMult } from './tech.js';
import { veilConstrain } from './campaign.js';

const TAU = Math.PI * 2;
const GOLDEN = 2.399963229728653;    // golden angle (rad)
const SUN_MIN = MAP.sunRadius + 25;  // ships keep this distance from the sun centre
const DEAD_DIST = 0.4;               // close and nearly still → no motion (no jitter)
const ORBIT_FRAC = 0.35;             // orbit tangential speed as a fraction of max speed
const LEAD = 0.5;                    // strafe lead angle while circling a target (rad)
const CELL = 16;                     // separation grid cell size
const NB = 4096;                     // grid hash buckets (power of two)
const FORM_MIN = 4;                  // minimal spacing between two ships in a formation
const SEP_K = 2.2;                   // readability pass: models are drawn ~4x their sim radius -> space ships by their visible size

/* scratch state, reused every call (no allocation in the hot loop) */
const G = { x: 0, y: 0, z: 0, cap: 0, vx: 0, vz: 0 };   // current steering goal
const gHead = new Int32Array(NB);
const gStamp = new Int32Array(NB);
let gStampId = 0;
let groupCounter = 0;
let gNext = new Int32Array(0), gAct = new Int32Array(0), gCx = new Int32Array(0), gCz = new Int32Array(0);

const wrapAngle = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const clampv = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const sizeOf = (type) => (SHIPS[type] ? SHIPS[type].size : 2);
const bucketOf = (cx, cz) => (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & (NB - 1);

/* ---------- spawning ---------- */
/** Creates a ship at pos, facing away from the sun, and registers it in the world. */
export function spawnShip(w, type, owner, pos) {
  const T = SHIPS[type];
  if (!T) throw new Error(`spawnShip: unknown ship type ${type}`);
  const id = newId(w);
  const x = (pos && pos.x) || 0, y = (pos && pos.y) || 0, z = (pos && pos.z) || 0;
  const s = {
    id, type, owner,
    pos: { x, y, z }, ppos: { x, y, z }, vel: { x: 0, y: 0, z: 0 },
    yaw: Math.atan2(z, x),
    hull: T.hull * techMult(w, owner, 'hull'), hullMax: T.hull * techMult(w, owner, 'hull'),
    shield: T.shield * techMult(w, owner, 'shield'), shieldMax: T.shield * techMult(w, owner, 'shield'), lastHitT: -999,
    order: { type: 'idle' }, targetId: null, targetPlanetId: null,
    cd: ((id * GOLDEN) % 1) * T.weapon.cooldown,
    form: { x: 0, y: 0, z: 0 }, dead: false, bornT: w.t,
    home: { x, y, z },
  };
  addShip(w, s);
  addEvent(w, { type: 'spawn', pos: { x, y, z }, shipId: id, owner });
  return s;
}

/* ---------- formations ---------- */
/**
 * Formation offsets in the local frame (x = forward, z = lateral, y = depth in [-6, 6]).
 * Accepts an array of ship types, or (n, spacing) for n identical ships at a uniform minimal spacing.
 * Biggest ships sit in the centre; pairs are at least max(4, (sizeA+sizeB)*1.2) apart (XZ).
 * Returned offsets are centred on (0,0) and in the same order as the input.
 */
export function formationOffsets(input, spacing = FORM_MIN) {
  const isNum = typeof input === 'number';
  const types = isNum ? null : input;
  const n = isNum ? Math.max(0, Math.floor(input)) : types.length;
  if (!n) return [];
  const sp = isNum ? Math.max(1, spacing) : 0;
  const size = (i) => (types ? sizeOf(types[i]) : 0);
  const minD = (i, j) => (isNum ? sp : Math.max(FORM_MIN, (size(i) + size(j)) * 1.2 * SEP_K));

  // greedy packing: biggest ships first, each takes the first spot on a spiral (from the centre
  // outward) that respects its minimal distance to every ship already placed
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => size(b) - size(a) || a - b);
  const xs = new Float64Array(n), zs = new Float64Array(n);
  const placed = [];
  for (let k = 0; k < n; k++) {
    const i = idx[k];
    for (let m = 0; ; m++) {
      const r = k === 0 ? 0 : 0.8 * Math.sqrt(m);
      const a = m * GOLDEN;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      let ok = true;
      for (const j of placed) {
        if (Math.hypot(x - xs[j], z - zs[j]) < minD(i, j) - 1e-6) { ok = false; break; }
      }
      if (ok || m > 200000) { xs[i] = x; zs[i] = z; break; }
    }
    placed.push(i);
  }
  let mx = 0, mz = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; mz += zs[i]; }
  mx /= n; mz /= n;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const lx = xs[i] - mx, lz = zs[i] - mz;
    const f = (i * 0.618034) % 1;
    const scale = Math.min(1, Math.hypot(lx, lz) / 10);   // centre of a group stays level
    out[i] = { x: lx, y: clampv((f - 0.5) * 12 * scale, -6, 6), z: lz };
  }
  return out;
}

/* ---------- orders ---------- */
/**
 * Issues an order to ship ids. order: {type:'move',point} | {type:'attack',shipId} |
 * {type:'attackPlanet',planetId} | {type:'defend',planetId} | {type:'stop'}.
 * Each ship gets its own copy of the order; move orders get rotated formation offsets.
 */
export function issueOrder(w, shipIds, order) {
  const ships = [];
  for (const id of shipIds) {
    const s = w.shipsById.get(id);
    if (s && !s.dead) ships.push(s);
  }
  const n = ships.length;
  if (!n || !order) return;
  if (order.type === 'stop') { for (const s of ships) goIdle(s); return; }

  let gs = Infinity;
  for (const s of ships) { const T = SHIPS[s.type]; gs = Math.min(gs, T ? T.speed : 10); }

  if (order.type === 'move' && order.point) {
    const pt = order.point;
    const gid = ++groupCounter;   // ships of one move order pass through each other while moving
    let cx = 0, cz = 0;
    for (const s of ships) { cx += s.pos.x; cz += s.pos.z; }
    cx /= n; cz /= n;
    const ddx = pt.x - cx, ddz = pt.z - cz;
    const ang = Math.hypot(ddx, ddz) > 1 ? Math.atan2(ddz, ddx) : ships[0].yaw;
    const cs = Math.cos(ang), sn = Math.sin(ang);
    const offs = formationOffsets(ships.map((s) => s.type));
    const byRadius = Array.from({ length: n }, (_, i) => i)
      .sort((a, b) => Math.hypot(offs[a].x, offs[a].z) - Math.hypot(offs[b].x, offs[b].z));
    const bySize = Array.from({ length: n }, (_, i) => i)
      .sort((a, b) => sizeOf(ships[b].type) - sizeOf(ships[a].type) || ships[a].id - ships[b].id);
    for (let k = 0; k < n; k++) {
      const s = ships[bySize[k]];
      const o = offs[byRadius[k]];
      s.form = { x: o.x * cs - o.z * sn, y: o.y, z: o.x * sn + o.z * cs };
      s.order = { ...order, point: { x: pt.x, y: pt.y || 0, z: pt.z }, groupSpeed: gs, gid };
      s.targetId = null; s.targetPlanetId = null;
    }
    return;
  }

  for (let k = 0; k < n; k++) {
    const s = ships[k];
    s.form = { x: 0, y: 0, z: 0 };
    if (order.type === 'attack') {
      s.order = { ...order, groupSpeed: gs };
      s.targetId = order.shipId ?? null;
      s.targetPlanetId = null;
    } else if (order.type === 'attackPlanet' || order.type === 'defend') {
      s.order = { ...order, groupSpeed: gs, slot: k, slotN: n };
      s.targetId = null;
      s.targetPlanetId = order.planetId ?? null;
    }
  }
}

/* ---------- steering ---------- */
/** Becomes idle. The hold point is the braking point along the current velocity, so the ship stops where it is. */
function goIdle(s) {
  s.order = { type: 'idle', gid: s.order.gid };
  s.targetId = null; s.targetPlanetId = null;
  if (!s.home) s.home = { x: 0, y: 0, z: 0 };
  let hx = s.pos.x, hz = s.pos.z;
  const T = SHIPS[s.type];
  const v = Math.hypot(s.vel.x, s.vel.z);
  if (T && v > 0.5) {
    const brake = (T.speed / 1.5) * 1.8;
    const d = (v * v) / (2 * brake);
    hx += (s.vel.x / v) * d; hz += (s.vel.z / v) * d;
  }
  s.home.x = hx; s.home.y = s.pos.y; s.home.z = hz;
}

function liveEnemy(w, s, id) {
  if (id == null) return null;
  const t = w.shipsById.get(id);
  if (!t || t.dead || t.owner === s.owner) return null;
  return t;
}

/** Attack/engage: approach to 0.8 × weapon range, then circle the target (leading by LEAD rad). */
function chaseGoal(s, T, tg) {
  // crowd pass (audit: "the units bump into each other"): every attacker keeps its own band (0.62-1.0 x range) and
  // its own side of the target, so a pack spreads into a ring instead of stacking on one circle
  const hh = ((s.id * 0.6180339887) % 1);
  // battle audit ("a ball of ships"): capital hulls hold a line at 0.85-1.0 x their (long) range and barely sidestep;
  // light craft dive in to 0.45-0.85 x range and circle. Two fleets then face each other instead of mixing.
  const big = (T.size || 2) >= 3.4;
  const R = (big ? 0.85 + 0.15 * hh : 0.45 + 0.4 * hh) * (T.weapon ? T.weapon.range : 40);
  const lead = big ? 0.12 : 0.6 + 0.8 * hh;
  const dx = s.pos.x - tg.pos.x, dz = s.pos.z - tg.pos.z;
  const d = Math.hypot(dx, dz);
  G.cap = T.speed;
  G.vx = tg.vel ? tg.vel.x : 0; G.vz = tg.vel ? tg.vel.z : 0;
  G.y = tg.pos.y;
  if (d > R * 1.1) {
    const k = R / d;
    G.x = tg.pos.x + dx * k; G.z = tg.pos.z + dz * k;
  } else {
    const a = Math.atan2(dz, dx) + LEAD * ((s.id & 1) ? 1 : -1) * lead;
    G.x = tg.pos.x + Math.cos(a) * R; G.z = tg.pos.z + Math.sin(a) * R;
  }
}

/** Orbit a planet at radius*orbitDistance + 8 (+|form|), at the ship's slot angle, circling at 0.35 × speed. */
function orbitGoal(w, s, T, p, o) {
  const R = p.radius * COMBAT.orbitDistance + 8 + Math.hypot(s.form.x, s.form.z);
  const gs = o.groupSpeed || T.speed;
  const om = ORBIT_FRAC * gs / R;
  const th = (o.slot / Math.max(1, o.slotN)) * TAU + om * w.t;
  const c = Math.cos(th), sn = Math.sin(th);
  const ap = p.orbit.phase + (FEATURES.orbits ? p.orbit.speed * w.t : 0);
  const pv = FEATURES.orbits ? p.orbit.speed * p.orbit.r : 0;
  G.cap = T.speed;
  G.x = p.pos.x + c * R; G.y = p.pos.y; G.z = p.pos.z + sn * R;
  // feed-forward: the goal moves with the planet and rotates around it
  G.vx = -Math.sin(ap) * pv - sn * R * om;
  G.vz = Math.cos(ap) * pv + c * R * om;
}

function idleGoal(w, s, T) {
  const leash = COMBAT.aggroRange * 1.5;
  if (!s.home) s.home = { x: s.pos.x, y: s.pos.y, z: s.pos.z };
  if (s.targetId != null) {
    const tg = liveEnemy(w, s, s.targetId);
    if (tg) {
      const hx = s.home.x - s.pos.x, hz = s.home.z - s.pos.z;
      if (hx * hx + hz * hz <= leash * leash) { chaseGoal(s, T, tg); return; }
    }
    s.targetId = null;   // target dead, gone or out of leash: go back home
  }
  G.cap = T.speed; G.vx = 0; G.vz = 0;
  G.x = s.home.x; G.y = s.home.y; G.z = s.home.z;
}

function resolveGoal(w, s, T) {
  const o = s.order;
  G.vx = 0; G.vz = 0; G.cap = T.speed;
  if (o.type === 'move' && o.point) {
    // battle audit: an advance is an attack-move — a ship moving TOWARD an enemy within its range stops at its
    // engagement band and fights (two lines form) instead of flying through the enemy fleet. A retreat (moving away
    // from the enemy) is never held back.
    if (s.targetId != null && !s.piloted) {
      const tg = liveEnemy(w, s, s.targetId);
      if (tg) {
        const ex = tg.pos.x - s.pos.x, ez = tg.pos.z - s.pos.z, ed = Math.hypot(ex, ez);
        const px = o.point.x - s.pos.x, pz = o.point.z - s.pos.z;
        const rng = T.weapon ? T.weapon.range : 60;
        if (ed < rng * 1.05 && ex * px + ez * pz > 0) { chaseGoal(s, T, tg); return; }
      }
    }
    G.x = o.point.x + s.form.x; G.y = o.point.y + s.form.y; G.z = o.point.z + s.form.z;
    G.cap = Math.min(T.speed, o.groupSpeed || T.speed);
    return;
  }
  if (o.type === 'attack') {
    const tg = liveEnemy(w, s, o.shipId);
    if (tg) { chaseGoal(s, T, tg); return; }
    goIdle(s);
  } else if (o.type === 'attackPlanet' || o.type === 'defend') {
    const p = w.planets[o.planetId];
    if (p) { orbitGoal(w, s, T, p, o); return; }
    goIdle(s);
  }
  idleGoal(w, s, T);
}

/* ---------- lead: engagement hooks (ENGAGE.md) ---------- */
/** Player-piloted ship: direct arcade control from s.pilot = {thrust, strafe, turn, boost}. */
const PILOT_ALT = 160;   // piloted ships can climb / dive this far from the system plane
function pilotShip(w, s, T, dt) {
  const c = s.pilot || {};
  // pilot pass: a piloted ship is faster than its AI-flown sisters, boost really kicks
  const sm = (s.mods ? s.mods.speed : 1) * (c.boost ? 2.2 : 1);
  const maxV = T.speed * 1.6 * sm;
  s.yaw = wrapAngle(s.yaw + (c.turn || 0) * Math.max(1.2, T.turn * 1.3) * dt);
  const fx = Math.cos(s.yaw), fz = Math.sin(s.yaw);
  const acc = T.speed * 1.4 * sm;
  s.vel.x += (fx * (c.thrust || 0) + -fz * (c.strafe || 0)) * acc * dt;
  s.vel.z += (fz * (c.thrust || 0) + fx * (c.strafe || 0)) * acc * dt;
  const drag = Math.exp(-1.6 * dt);
  s.vel.x *= drag; s.vel.z *= drag;
  const v = Math.hypot(s.vel.x, s.vel.z);
  if (v > maxV) { s.vel.x *= maxV / v; s.vel.z *= maxV / v; }
  s.pos.x += s.vel.x * dt; s.pos.z += s.vel.z * dt;
  // up / down (pilot pass): vertical speed follows the climb input, the altitude is kept when released
  const vyT = (c.climb || 0) * T.speed * 0.9 * (c.boost ? 1.5 : 1);
  s.vel.y = (s.vel.y || 0) + (vyT - (s.vel.y || 0)) * Math.min(1, dt * 4);
  s.pos.y = Math.max(-PILOT_ALT, Math.min(PILOT_ALT, s.pos.y + s.vel.y * dt));
}

function steerShip(w, s, dt) {
  const T = SHIPS[s.type];
  if (!T) return;
  if (s.piloted) { pilotShip(w, s, T, dt); return; }
  if (s.pos.y > 0.5 || s.pos.y < -0.5) { s.pos.y += (0 - s.pos.y) * Math.min(1, dt * 0.8); s.vel.y = 0; }   // back to the plane after piloting
  if (s.disabledUntil != null && w.t < s.disabledUntil) {   // EMP: drift, no control
    const k = Math.exp(-1.2 * dt);
    s.vel.x *= k; s.vel.z *= k; s.pos.x += s.vel.x * dt; s.pos.z += s.vel.z * dt;
    return;
  }
  resolveGoal(w, s, T);
  const sm = s.mods ? s.mods.speed : 1;
  G.cap *= sm;

  // never steer into the sun
  const gr = Math.hypot(G.x, G.z);
  if (gr < SUN_MIN) {
    if (gr < 1e-3) G.x = SUN_MIN; else { const k = SUN_MIN / gr; G.x *= k; G.z *= k; }
  }

  const pos = s.pos, vel = s.vel;
  let dx = G.x - pos.x, dz = G.z - pos.z;
  let dist = Math.hypot(dx, dz);
  const speed = Math.hypot(vel.x, vel.z);
  if (s.order.type === 'move' && dist < 1.5 && speed < 1) {   // arrived: hold position as an idle ship
    goIdle(s);
    G.x = pos.x; G.y = pos.y; G.z = pos.z; G.vx = 0; G.vz = 0;
    dx = 0; dz = 0; dist = 0;
  }
  const goalStill = G.vx === 0 && G.vz === 0;

  if (dist < DEAD_DIST && speed < 0.5 && goalStill) {
    vel.x = 0; vel.z = 0;   // dead zone: stay put, no jitter
  } else {
    const accel = T.speed / 1.5;
    // desired velocity = arrival-braked pull toward the goal + goal feed-forward
    let ddx = 0, ddz = 0;
    if (dist > 1e-3) {
      const mag = Math.min(G.cap, Math.sqrt(2 * accel * dist), dist / 1.2);
      ddx = dx / dist * mag; ddz = dz / dist * mag;
    }
    ddx += G.vx; ddz += G.vz;
    const dmag = Math.hypot(ddx, ddz);

    let yaw = s.yaw;
    let want = 0;
    if (dmag > 0.05) {
      const hd = Math.atan2(ddz, ddx);
      const err = wrapAngle(hd - yaw);
      const mt = T.turn * dt;                       // max yaw rate
      yaw = wrapAngle(yaw + clampv(err, -mt, mt));
      want = Math.min(dmag, T.speed * sm) * Math.max(0, Math.cos(wrapAngle(hd - yaw)));
    }
    s.yaw = yaw;

    // forward speed follows the heading; lateral drift is damped quickly
    const fx = Math.cos(yaw), fz = Math.sin(yaw);
    let vf = vel.x * fx + vel.z * fz;
    let lx = vel.x - fx * vf, lz = vel.z - fz * vf;
    const damp = Math.exp(-6 * dt);
    lx *= damp; lz *= damp;
    const rate = (want > vf ? accel : accel * 1.8) * dt;
    vf += clampv(want - vf, -rate, rate);
    vel.x = fx * vf + lx; vel.z = fz * vf + lz;
  }
  pos.x += vel.x * dt; pos.z += vel.z * dt;
  const ny = pos.y + (G.y - pos.y) * Math.min(1, 2 * dt);   // y lerps toward formation depth
  vel.y = (ny - pos.y) / dt; pos.y = ny;
}

/* ---------- separation (uniform grid, same-owner ships only) ---------- */
function ensureGrid(n) {
  if (gNext.length >= n) return;
  const c = Math.max(n, gNext.length * 2, 64);
  gNext = new Int32Array(c); gAct = new Int32Array(c);
  gCx = new Int32Array(c); gCz = new Int32Array(c);
}

const enRoute = (s) => { const o = s.order; return !o.point || Math.hypot(o.point.x + s.form.x - s.pos.x, o.point.z + s.form.z - s.pos.z) > 30; };
function separate(ships) {
  const n = ships.length;
  ensureGrid(n);
  gHead.fill(-1);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const s = ships[i];
    if (s.dead) continue;
    const cx = Math.floor(s.pos.x / CELL), cz = Math.floor(s.pos.z / CELL);
    const b = bucketOf(cx, cz);
    gAct[m] = i; gCx[m] = cx; gCz[m] = cz;
    gNext[m] = gHead[b]; gHead[b] = m;
    m++;
  }
  for (let a = 0; a < m; a++) {
    const sa = ships[gAct[a]];
    const ra = sizeOf(sa.type);
    const stamp = ++gStampId;
    for (let ox = -3; ox <= 3; ox++) {   // 3 cells: covers the widened destroyer spacing (~45)
      for (let oz = -3; oz <= 3; oz++) {
        const b = bucketOf(gCx[a] + ox, gCz[a] + oz);
        if (gStamp[b] === stamp) continue;
        gStamp[b] = stamp;
        for (let j = gHead[b]; j !== -1; j = gNext[j]) {
          if (j <= a) continue;
          const sb = ships[gAct[j]];
          if (sb.owner !== sa.owner) continue;
          const oa = sa.order, ob = sb.order;
          const sameMove = oa.gid !== undefined && oa.gid === ob.gid && (oa.type === 'move' || ob.type === 'move');
          let minD = (ra + sizeOf(sb.type)) * 1.2 * SEP_K;
          if (sameMove) minD *= 0.85;   // a group on the move keeps its formation, but hulls never sit inside each other
          let dx = sb.pos.x - sa.pos.x, dz = sb.pos.z - sa.pos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 >= minD * minD) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
          // moving ships absorb the whole overlap; idle ships share it (and keep their spot)
          const ia = sa.order.type === 'idle', ib = sb.order.type === 'idle';
          let wa = ia ? 0 : 1, wb = ib ? 0 : 1;
          if (wa + wb === 0) { wa = 1; wb = 1; }
          // crowd pass: resolve a share of the overlap per step (smooth drift, no visible snap), all of it when deep
          // per-frame push capped (0.18 unit, 0.5 when hulls really sit inside each other): a gentle drift, never a knock
          const deep = d < minD * 0.3;
          const total = Math.min((minD - d) * (deep ? 0.5 : 0.12), deep ? 0.5 : 0.18);
          const pa = total * wa / (wa + wb), pb = total * wb / (wa + wb);
          const ux = dx / d, uz = dz / d;
          sa.pos.x -= ux * pa; sa.pos.z -= uz * pa;
          sb.pos.x += ux * pb; sb.pos.z += uz * pb;
          // and steer apart: a little lateral velocity, so the next frames keep the gap by themselves
          // a group on the move: a lighter nudge while travelling, none near the end (every ship must settle on its slot)
          const kv = Math.min(4, (minD - d) * 0.9) * (sameMove ? (enRoute(sa) && enRoute(sb) ? 0.35 : 0) : 1);
          sa.vel.x -= ux * kv * wa * 0.5; sa.vel.z -= uz * kv * wa * 0.5;
          sb.vel.x += ux * kv * wb * 0.5; sb.vel.z += uz * kv * wb * 0.5;
          if (ia && sa.home) { sa.home.x -= ux * pa; sa.home.z -= uz * pa; }
          if (ib && sb.home) { sb.home.x += ux * pb; sb.home.z += uz * pb; }
        }
      }
    }
  }
}

/* ---------- planets and sun ---------- */
function constrain(w, ships) {
  const planets = w.planets;
  const np = planets.length;
  for (let i = 0; i < ships.length; i++) {
    const s = ships[i];
    if (s.dead) continue;
    const pos = s.pos, vel = s.vel;
    for (let k = 0; k < np; k++) {
      const p = planets[k];
      const minR = p.radius + 4;
      const dx = pos.x - p.pos.x, dy = pos.y - p.pos.y, dz = pos.z - p.pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= minR * minR) continue;
      let d = Math.sqrt(d2), nx, ny, nz;
      if (d < 1e-4) { nx = 1; ny = 0; nz = 0; } else { nx = dx / d; ny = dy / d; nz = dz / d; }
      pos.x = p.pos.x + nx * minR; pos.y = p.pos.y + ny * minR; pos.z = p.pos.z + nz * minR;
      const vn = vel.x * nx + vel.y * ny + vel.z * nz;
      if (vn < 0) { vel.x -= nx * vn; vel.y -= ny * vn; vel.z -= nz * vn; }
    }
    if (w.campaign) veilConstrain(w, s);   // campaign: the Veil between the two zones
    const r = Math.hypot(pos.x, pos.z);
    if (r < SUN_MIN) {
      let rx, rz;
      if (r < 1e-3) { rx = 1; rz = 0; } else { rx = pos.x / r; rz = pos.z / r; }
      pos.x = rx * SUN_MIN; pos.z = rz * SUN_MIN;
      const vn = vel.x * rx + vel.z * rz;
      if (vn < 0) { vel.x -= rx * vn; vel.z -= rz * vn; }
    }
  }
}

/**
 * One simulation step for all ships: ppos copy, steering per order, same-owner separation,
 * planet/sun collision. Ship-to-ship combat and removal of dead ships are handled elsewhere.
 */
export function stepUnits(w, dt) {
  const ships = w.ships;
  const n = ships.length;
  for (let i = 0; i < n; i++) {
    const s = ships[i], p = s.pos, q = s.ppos;
    q.x = p.x; q.y = p.y; q.z = p.z;
  }
  for (let i = 0; i < n; i++) {
    const s = ships[i];
    if (!s.dead) steerShip(w, s, dt);
  }
  separate(ships);
  constrain(w, ships);
}
