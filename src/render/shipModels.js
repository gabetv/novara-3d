// NOVARA 3D — ship models (lead, ship rework 2026-12-02). Original designs: 7 classes x 4 faction styles (bomber, frigate, dreadnought added 2026-12-02).
// Model frame: +X forward, +Y up, Z lateral. Units ≈ the old models (destroyer ~38 long, cruiser ~19, fighters ~5.5).
// Hull parts carry attribute `nvs` = (shade, ao, windows): shade >= 0.97 = faction accent paint, lower = bare metal tone;
// ao = contact darkening at the base of parts; windows = 1 where lit windows may appear (hull sides).
// Glow parts carry `color` (brightness), tinted per faction by the glow instance colour.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI;
export const ACC = 1.0, LIGHT = 0.92, HULL = 0.8, MID = 0.64, DARK = 0.42, BLACK = 0.16;
export const STYLE_IDS = ['novara', 'orion', 'vael', 'nyx'];

let seed = 7;
let PSCALE = 1;   // plating density of the model being built (set per class in buildModel)
const PSCALE_OF = { guardian: 0.9, swarmer: 1.9, weaver: 1.5, nest: 0.6, fighter: 1.9, interceptor: 1.8, bomber: 1.6, cruiser: 1.3, frigate: 1.2, destroyer: 1.0, dreadnought: 0.8 };
function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
const rr = (a, b) => a + (b - a) * rnd();

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
function bake(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _m.compose(_p, _q, _one); g.applyMatrix4(_m); return g;
}
function axisRot(axis) {
  if (axis === 'x') return [0, 0, -PI / 2];
  if (axis === 'z') return [PI / 2, 0, 0];
  return [0, 0, 0];
}
function prep(g) {
  if (g.index) { const n = g.toNonIndexed(); g.dispose(); g = n; }
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.normal) g.deleteAttribute('normal');
  g.computeVertexNormals();
  return g;
}
/**
 * Geometry pass (2026-12-03, critic: "each flat facet lights up whole or not at all"): smooth normals across edges
 * softer than `deg` (the 45° chamfers of the lofts, the steps along a hull, cylinders), sharp edges kept (90° corners,
 * end caps). The rounded chamfers then catch a rolling highlight and plates show gradients. Per part, so separate
 * parts never blend into each other. Non-indexed geometry with face normals in, crease-smoothed normals out.
 */
export const CREASE_DEG = 50;
export function creaseNormals(g, deg = CREASE_DEG) {
  const P = g.attributes.position, n = P.count, T = n / 3, cosA = Math.cos((deg * Math.PI) / 180);
  const fn = new Float32Array(T * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < T; t++) {
    a.fromBufferAttribute(P, t * 3); b.fromBufferAttribute(P, t * 3 + 1); c.fromBufferAttribute(P, t * 3 + 2);
    c.sub(b); a.sub(b); c.cross(a);                     // area-weighted face normal
    fn[t * 3] = c.x; fn[t * 3 + 1] = c.y; fn[t * 3 + 2] = c.z;
  }
  const key = (i) => `${Math.round(P.getX(i) * 1e3)},${Math.round(P.getY(i) * 1e3)},${Math.round(P.getZ(i) * 1e3)}`;
  const groups = new Map();
  for (let i = 0; i < n; i++) { const k = key(i); let l = groups.get(k); if (!l) groups.set(k, (l = [])); l.push(i); }
  const N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const t = (i / 3) | 0;
    const tx = fn[t * 3], ty = fn[t * 3 + 1], tz = fn[t * 3 + 2], tl = Math.hypot(tx, ty, tz) || 1;
    let sx = 0, sy = 0, sz = 0;
    for (const j of groups.get(key(i))) {
      const u = (j / 3) | 0;
      const ux = fn[u * 3], uy = fn[u * 3 + 1], uz = fn[u * 3 + 2], ul = Math.hypot(ux, uy, uz) || 1;
      if ((tx * ux + ty * uy + tz * uz) / (tl * ul) < cosA) continue;
      sx += ux; sy += uy; sz += uz;
    }
    const l = Math.hypot(sx, sy, sz) || 1;
    N[i * 3] = sx / l; N[i * 3 + 1] = sy / l; N[i * 3 + 2] = sz / l;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return g;
}
/** Hull part: crease-smoothed normals + nvs (shade jittered per part, contact AO at the part's base, window flag). */
function fin(g, shade, o = {}) {
  g = creaseNormals(prep(g));
  const pos = g.attributes.position, n = pos.count;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) { const y = pos.getY(i); if (y < minY) minY = y; if (y > maxY) maxY = y; }
  const h = Math.max(1e-3, maxY - minY);
  const ao = o.ao || 0, win = o.win || 0;
  const s = shade >= 0.97 ? shade : Math.min(0.95, shade * (1 + (rnd() - 0.5) * (o.jitter ?? 0.16)));
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i);
    a[i * 4] = s;
    a[i * 4 + 1] = ao > 0 ? 1 - ao * Math.max(0, 1 - (y - minY) / (h * 0.7)) : 1;
    a[i * 4 + 2] = win;
    a[i * 4 + 3] = PSCALE;
  }
  g.setAttribute('nvs', new THREE.BufferAttribute(a, 4));
  return g;
}
function gfin(g, b) {
  g = prep(g);
  const n = g.attributes.position.count, a = new Float32Array(n * 3).fill(b);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/* ---------- loft: chamfered octagonal sections along X ----------
 * section = [x, halfWidth, top, bottom, chamfer]; zc shifts the whole loft laterally. Outward winding, end caps. */
function ring([x, hw, top, bot, c0], zc) {
  const c = Math.max(0, Math.min(c0, hw * 0.95, (top - bot) * 0.48));
  return [[x, top, zc + hw - c], [x, top - c, zc + hw], [x, bot + c, zc + hw], [x, bot, zc + hw - c],
    [x, bot, zc - hw + c], [x, bot + c, zc - hw], [x, top - c, zc - hw], [x, top, zc - hw + c]];
}
function loftGeo(secs, zc = 0) {
  const P = [];
  const R = secs.map((s) => ring(s, zc));
  const tri = (a, b, c) => { P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
  for (let i = 0; i < R.length - 1; i++) {
    const A = R[i], B = R[i + 1];
    for (let k = 0; k < 8; k++) { const k2 = (k + 1) % 8; tri(A[k], A[k2], B[k2]); tri(A[k], B[k2], B[k]); }
  }
  const cap = (Rg, back) => {
    const c = [0, 1, 2].map((j) => Rg.reduce((s, p) => s + p[j], 0) / 8);
    for (let k = 0; k < 8; k++) { const k2 = (k + 1) % 8; if (back) tri(c, Rg[k2], Rg[k]); else tri(c, Rg[k], Rg[k2]); }
  };
  cap(R[0], true); cap(R[R.length - 1], false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  return g;
}

/* ---------- part helpers ---------- */
function L(M, secs, v = HULL, o = {}) { M.hull.push(fin(loftGeo(secs, o.z || 0), v, o)); }
/** Chamfered box centred at (x,y,z). */
function cb(M, w, h, d, x, y, z, v = HULL, o = {}) {
  const c = o.c ?? Math.min(w, h, d) * 0.2;
  M.hull.push(fin(loftGeo([[x - w / 2, d / 2, y + h / 2, y - h / 2, c], [x + w / 2, d / 2, y + h / 2, y - h / 2, c]], z), v, o));
}
function cyl(M, rt, rb, h, seg, x, y, z, axis = 'x', v = MID, o = {}) {
  seg = Math.max(seg, 12);
  M.hull.push(fin(bake(new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, ...axisRot(axis)), v, o));
}
function beam(M, a, b, r, v = DARK, seg = 6) {
  seg = Math.max(seg, 10);
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, _one));
  M.hull.push(fin(g, v));
}
/** Solid tapered plate from root point a to tip point b (span), chord along X (cr at root, ct at tip), thickness t.
 * Lighting pass (critic r5 #3): replaces thin struts/beams used as wings and arms. */
function wing(M, a, b, cr, ct, t, v = HULL, o = {}) {
  const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), X = new THREE.Vector3(1, 0, 0);
  const N = new THREE.Vector3().crossVectors(D, X).normalize();
  const g = new THREE.BoxGeometry(1, 1, 1), P = g.attributes.position, q = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    const w = P.getZ(i) + 0.5, u = P.getX(i), vv = P.getY(i);
    q.copy(A).addScaledVector(D, w).addScaledVector(X, u * (cr + (ct - cr) * w)).addScaledVector(N, vv * t);
    P.setXYZ(i, q.x, q.y, q.z);
  }
  M.hull.push(fin(g, v, o));
}
function gb(M, w, h, d, x, y, z, b = 1) { M.glow.push(gfin(bake(new THREE.BoxGeometry(w, h, d), x, y, z), b)); }
function gdisc(M, r, x, y, z, b = 1, seg = 14) { M.glow.push(gfin(bake(new THREE.CylinderGeometry(r, r, 0.05, seg), x, y, z, ...axisRot('x')), b)); }
function gL(M, secs, b = 1, z = 0) { M.glow.push(gfin(loftGeo(secs, z), b)); }
function nav(M, x, y, z, c) { M.nav.push(x, y, z, c); }

/** Engine bell pointing -X at (x,y,z): housing ring, flared bell, ribs, recessed glow disc, flame anchor. */
function bell(M, x, y, z, r, len = r * 1.3) {
  cyl(M, r * 1.12, r * 1.12, len * 0.35, 14, x + len * 0.2, y, z, 'x', MID);
  cyl(M, r * 0.92, r * 1.18, len, 14, x - len * 0.45, y, z, 'x', DARK);
  for (let k = 0; k < 2; k++) cyl(M, r * 1.22, r * 1.22, len * 0.07, 14, x - len * (0.2 + k * 0.4), y, z, 'x', LIGHT);
  gdisc(M, r * 0.86, x - len * 0.86, y, z, 1);
  M.eng.push(x - len * 0.98, y, z, r * 0.85);
}
/** Turret: low armoured base, chamfered housing, barrels along +X (dir -1 = aft). */
function tur(M, x, y, z, r, nb = 2, blen = r * 2.6, dir = 1, v = LIGHT) {
  cyl(M, r, r * 1.12, r * 0.35, 12, x, y + r * 0.17, z, 'y', MID, { ao: 0.5 });
  cb(M, r * 1.7, r * 0.6, r * 1.3, x - dir * r * 0.1, y + r * 0.62, z, v, { c: r * 0.22 });
  for (let i = 0; i < nb; i++) {
    const dz = nb === 1 ? 0 : (i / (nb - 1) - 0.5) * r * 0.75;
    beam(M, [x + dir * r * 0.6, y + r * 0.62, z + dz], [x + dir * (r * 0.6 + blen), y + r * 0.62, z + dz], r * 0.11, DARK, 6);
    cyl(M, r * 0.16, r * 0.16, r * 0.3, 6, x + dir * (r * 0.6 + blen * 0.65), y + r * 0.62, z + dz, 'x', MID);
  }
}
/** Greebles on a horizontal deck (y = deck top): machinery boxes, vents, conduits. */
function greebTop(M, x0, x1, z0, z1, y, n, hmax, v = MID, s = 1) {
  for (let i = 0; i < n; i++) {
    const w = rr(0.25, 1.4) * s, d = rr(0.25, 1.0) * s, h = rr(0.08, hmax);
    cb(M, w, h, d, rr(x0, x1), y + h / 2, rr(z0, z1), v * rr(0.8, 1.15), { ao: 0.45, c: Math.min(w, h, d) * 0.2, jitter: 0.25 });
  }
  const runs = Math.max(1, n >> 3);
  for (let i = 0; i < runs; i++) {                       // conduits running fore-aft
    const z = rr(z0, z1), xa = rr(x0, (x0 + x1) / 2), xb = rr((x0 + x1) / 2, x1), r = rr(0.05, 0.12) * s;
    beam(M, [xa, y + r, z], [xb, y + r, z], r, DARK, 5);
  }
}
/** Section field k (1 = half-width, 2 = top, 3 = bottom, 4 = chamfer) of a loft at x (linear between sections). */
function secAt(secs, x, k) {
  if (x <= secs[0][0]) return secs[0][k];
  for (let i = 0; i < secs.length - 1; i++) {
    const a = secs[i], b = secs[i + 1];
    if (x <= b[0]) return a[k] + (b[k] - a[k]) * ((x - a[0]) / (b[0] - a[0]));
  }
  return secs[secs.length - 1][k];
}
const hwAt = (secs, x) => secAt(secs, x, 1);
/** Raised armour plates on the top deck and the vertical sides of hull loft H (real relief, not a painted grid). */
function plating(M, H, x0, x1, n, zc = 0, v = HULL, s = 1) {
  for (let i = 0; i < n; i++) {
    const w = rr(1.0, 3.6) * s, x = rr(x0 + w / 2, x1 - w / 2);
    const xa = x - w / 2, xb = x + w / 2;
    const hw = Math.min(hwAt(H, xa), hwAt(H, xb));
    const ch = Math.max(secAt(H, xa, 4), secAt(H, xb, 4));
    const top = Math.max(secAt(H, xa, 2), secAt(H, xb, 2));
    const bot = Math.min(secAt(H, xa, 3), secAt(H, xb, 3));
    const t = rr(0.05, 0.13) * s;
    if (rnd() < 0.55) {                                   // deck plate
      const lim = hw - ch - 0.1;
      if (lim < 0.4) continue;
      const d = Math.min(rr(0.6, 2.4) * s, lim * 2 * 0.9);
      cb(M, w, t, d, x, top + t / 2 - 0.02, zc + rr(-lim + d / 2, lim - d / 2), v, { c: t * 0.6, ao: 0.35, jitter: 0.3 });
    } else {                                              // side plate (both sides, same pattern)
      const y0 = bot + ch + 0.1, y1 = Math.min(secAt(H, xa, 2), secAt(H, xb, 2)) - ch - 0.1;
      if (y1 - y0 < 0.4) continue;
      const h = Math.min(rr(0.4, 1.4) * s, (y1 - y0) * 0.9), y = rr(y0 + h / 2, y1 - h / 2);
      both((sg) => cb(M, w, h, t, x, y, zc + sg * (hw + t / 2 - 0.02), v, { c: t * 0.6, jitter: 0.3 }));
    }
  }
}
/** Greebles on the vertical side of hull loft H (sgn = side, zc = loft offset): they hug the hull as it tapers. */
function greebSide(M, H, x0, x1, y0, y1, sgn, n, dmax, v = MID, s = 1, zc = 0) {
  for (let i = 0; i < n; i++) {
    const w = rr(0.3, 1.6) * s, h = rr(0.15, 0.7) * s, d = rr(0.06, dmax);
    const x = rr(x0 + w / 2, x1 - w / 2);
    const z = zc + sgn * (Math.min(hwAt(H, x - w / 2), hwAt(H, x + w / 2)) - 0.05);
    cb(M, w, h, d + 0.05, x, rr(y0, y1), z + sgn * d / 2, v * rr(0.8, 1.15), { c: Math.min(w, h, d) * 0.25, jitter: 0.25 });
  }
}
/** Armour band wrapping hull loft H between x0..x1, protruding by out, between heights y0..y1. */
function band(M, H, x0, x1, y0, y1, out, v = MID, zc = 0) {
  const xs = [x0, ...H.map((q) => q[0]).filter((x) => x > x0 && x < x1), x1];
  L(M, xs.map((x) => [x, hwAt(H, x) + out, y1, y0, Math.min(out * 0.9, (y1 - y0) * 0.3)]), v, { z: zc });
}
/** Cockpit canopy: tinted glass bubble (3 sections) with two frame ribs that follow its section. */
function canopy(M, x, y, len, w, h) {
  const G = [[x - len / 2, w * 0.6, y + h * 0.55, y - 0.03, w * 0.3], [x - len * 0.1, w, y + h, y - 0.03, w * 0.45], [x + len / 2, w * 0.35, y + h * 0.3, y - 0.03, w * 0.2]];
  L(M, G, BLACK * 1.7, { win: 2 });
  for (const k of [-0.32, 0.12]) {
    const xr = x + len * k, hw = hwAt(G, xr) + 0.02, top = secAt(G, xr, 2) + 0.02;
    L(M, [[xr - 0.03, hw, top, y - 0.02, w * 0.4], [xr + 0.03, hw, top, y - 0.02, w * 0.4]], LIGHT);
  }
}
/** Mirrored helper: fn(s) for s = -1, +1. */
const both = (fn) => { fn(-1); fn(1); };

/* ======================= DESTROYER (capital, ~38 long) ======================= */
function destroyer(M, st) {
  if (st === 'orion') {
    // forked battle-carrier: wide armoured aft body, two forward prongs with a spinal cannon between them
    const H = [[-18, 5.8, 1.8, -2.4, 1.0], [-6, 6.4, 2.1, -2.6, 1.1], [4, 5.2, 1.7, -2.2, 0.9], [8, 3.6, 1.2, -1.6, 0.6]];
    const PR = [[2, 1.7, 1.3, -1.8, 0.5], [12, 1.5, 1.0, -1.5, 0.45], [19, 0.8, 0.5, -0.9, 0.3], [21.5, 0.15, 0.1, -0.4, 0.05]];
    L(M, H, HULL, { win: 1 });
    plating(M, H, -18, 8, 34);
    band(M, H, -16, 5, -0.6, 0.5, 0.3);
    both((s) => {
      L(M, PR, HULL, { z: 3.4 * s, win: 1 });
      plating(M, PR, 2, 18, 10, 3.4 * s, HULL, 0.7);
      L(M, [[13, 0.5, 1.15, 0.9, 0.12], [19.2, 0.3, 0.65, 0.4, 0.08]], ACC, { z: 3.4 * s });
      greebSide(M, PR, 3, 15, -0.9, 0.5, s, 7, 0.22, MID, 1, 3.4 * s);
      gb(M, 0.25, 0.25, 0.25, 21.2, 0.0, 3.4 * s, 0.9);
      greebSide(M, H, -17, 2, -1.4, 0.9, s, 12, 0.25);
      cb(M, 3.5, 3.4, 0.4, -15, 3.2, 4.2 * s, DARK);                          // canted aft fins
      L(M, [[-17.5, 0.25, 6.2, 1.9, 0.08], [-12, 0.25, 4.0, 1.9, 0.08]], HULL, { z: 4.2 * s });
    });
    L(M, [[0, 1.0, 0.6, -0.8, 0.4], [12, 0.7, 0.4, -0.6, 0.3], [15, 0.5, 0.3, -0.5, 0.2]], DARK);     // spinal cannon
    gdisc(M, 0.42, 15.03, -0.1, 0, 1);
    L(M, [[-14, 3.6, 3.2, 1.9, 0.6], [0, 3.2, 3.0, 1.9, 0.6], [5, 1.4, 2.4, 1.8, 0.3]], LIGHT, { win: 1, ao: 0.3 });
    L(M, [[-12, 0.18, 5.6, 3.0, 0.05], [-4, 0.18, 4.0, 3.0, 0.05], [0, 0.12, 3.2, 3.0, 0.04]], DARK);   // dorsal blade
    cb(M, 3.0, 1.5, 2.4, -6, 3.9, 0, LIGHT); cb(M, 2.0, 0.9, 1.6, -6.4, 5.0, 0, HULL);
    cb(M, 0.08, 0.22, 1.80, -4.48, 4.0, 0, BLACK * 1.7, { win: 2, c: 0.02 });
    greebTop(M, -14, 3, -3.0, 3.0, 3.2, 40, 0.6);
    for (const [x, z] of [[-10, -2.2], [-10, 2.2], [1.5, -1.5], [1.5, 1.5]]) tur(M, x, 3.2, z, 0.9, 3, 2.4);
    L(M, [[-20, 4.6, 1.6, -2.4, 0.9], [-17, 5.4, 2.0, -2.6, 1.0]], MID);
    for (const y of [0.4, -1.3]) for (const z of [-2.7, 0, 2.7]) bell(M, -20, y, z, 0.98);
    nav(M, -9, 1.2, -7.0, 0); nav(M, -9, 1.2, 7.0, 1); nav(M, -6.4, 5.8, 0, 2);
    return;
  }
  if (st === 'vael') {
    // long elegant hull, rounded sections, swept crescent wing-blades and a raised crest
    const H = [[-17, 4.2, 1.6, -2.0, 1.6], [-7, 4.8, 2.0, -2.4, 1.9], [5, 3.8, 1.8, -2.0, 1.6], [13, 2.2, 1.2, -1.2, 1.0], [19, 0.9, 0.6, -0.5, 0.4], [21, 0.1, 0.15, -0.1, 0.05]];
    L(M, H, HULL, { win: 1 });
    plating(M, H, -17, 17, 34);
    band(M, H, -15, 9, -0.9, -0.2, 0.22);
    L(M, [[-14, 2.6, 3.0, 1.6, 1.0], [-2, 2.4, 3.3, 1.6, 1.0], [8, 1.0, 2.4, 1.5, 0.45], [11, 0.2, 1.8, 1.5, 0.1]], LIGHT, { ao: 0.3, win: 1 });
    L(M, [[-12, 0.4, 4.6, 3.0, 0.15], [-4, 0.45, 5.2, 3.0, 0.18], [4, 0.3, 3.8, 2.8, 0.12], [9, 0.1, 2.6, 2.2, 0.05]], ACC);   // crest
    both((s) => {
      // crescent wing (critic r5 #3: no more blades on thin struts): three solid stepped panels rooted in the hull,
      // a wing nacelle with its own engine bell
      L(M, [[0, 1.2, 0.6, -0.3, 0.2], [-10, 1.6, 0.5, -0.2, 0.2]], HULL, { z: 5.2 * s });
      L(M, [[-5, 1.1, 0.5, -0.15, 0.15], [-14, 1.3, 0.42, -0.1, 0.15]], HULL, { z: 7.4 * s });
      L(M, [[-10, 0.7, 0.45, -0.05, 0.12], [-18, 0.45, 0.32, 0.0, 0.1]], ACC, { z: 9.2 * s });
      L(M, [[-15.5, 0.6, 0.8, -0.6, 0.25], [-8, 0.65, 0.85, -0.65, 0.25], [-5.5, 0.3, 0.5, -0.3, 0.12]], MID, { z: 6.3 * s });
      bell(M, -16, 0.1, 6.3 * s, 0.55);
      greebSide(M, H, -15, 8, -0.3, 0.4, s, 8, 0.18, MID, 0.8);
    });
    cb(M, 2.6, 1.3, 2.2, -1, 3.9, 0, LIGHT, { c: 0.5 }); cb(M, 1.6, 0.7, 1.4, -1.3, 4.9, 0, HULL, { c: 0.3 });
    cb(M, 0.08, 0.25, 1.70, 0.31, 4.0, 0, BLACK * 1.7, { win: 2, c: 0.02 });
    greebTop(M, -13, 6, -2.2, 2.2, 3.3, 26, 0.45, MID, 0.8);
    for (const [x, z] of [[-9, -1.8], [-9, 1.8], [4, 0]]) tur(M, x, 3.2, z, 0.85, 2, 2.6);
    L(M, [[-19.5, 3.6, 1.4, -2.0, 1.4], [-16.5, 4.3, 1.7, -2.2, 1.6]], MID);
    for (const z of [-2.4, 0, 2.4]) bell(M, -19.5, -0.2, z, 1.15);
    nav(M, -15, 0.4, -9.4, 0); nav(M, -15, 0.4, 9.4, 1); nav(M, -1.3, 5.6, 0, 2);
    return;
  }
  if (st === 'nyx') {
    // obsidian needle: narrow hull, ventral keel blade, crystal spines, glowing seams
    const H = [[-17, 3.4, 1.5, -1.8, 0.7], [-5, 3.9, 1.8, -2.0, 0.8], [8, 2.6, 1.3, -1.4, 0.6], [17, 1.0, 0.6, -0.6, 0.3], [22, 0.1, 0.1, -0.1, 0.03]];
    L(M, H, HULL, { win: 1 });
    plating(M, H, -17, 18, 30, 0, DARK * 1.4);
    L(M, [[-14, 0.3, -1.6, -6.0, 0.1], [-4, 0.35, -1.8, -5.2, 0.12], [6, 0.25, -1.2, -2.6, 0.1], [10, 0.1, -1.0, -1.4, 0.05]], DARK);   // keel blade
    gL(M, [[-12, 0.36, -4.4, -4.6, 0.02], [-2, 0.4, -3.8, -4.0, 0.02]], 0.9);
    L(M, [[-13, 2.0, 2.8, 1.4, 0.4], [3, 1.8, 2.7, 1.4, 0.4], [9, 0.4, 1.8, 1.3, 0.1]], MID, { ao: 0.3, win: 1 });
    // crystal spines along the back, leaning aft
    for (let i = 0; i < 6; i++) {
      const x = -12 + i * 3.2, h = 2.4 + Math.sin(i * 1.3) * 0.9;
      L(M, [[x - 1.0, 0.35, 2.8, 2.6, 0.1], [x + 0.2, 0.3, 2.8 + h * 0.5, 2.6, 0.08], [x + 0.6, 0.05, 2.8 + h, 2.7, 0.02]], ACC);
    }
    both((s) => {
      L(M, [[-10, 0.3, 0.6, -0.6, 0.1], [-2, 0.28, 0.4, -0.5, 0.1], [4, 0.05, 0.1, -0.1, 0.02]], HULL, { z: 4.9 * s });   // side vanes
      beam(M, [-6, 0.0, 3.6 * s], [-6, 0.0, 4.8 * s], 0.22, MID, 6);
      for (let x = -16; x < 8; x += 2) gb(M, 1.7, 0.05, 0.05, x + 1, 0.2, s * (hwAt(H, x + 1) + 0.01), 0.85);   // glowing seam
      greebSide(M, H, -16, 10, -1.1, -0.2, s, 9, 0.18, MID, 0.8);
    });
    greebTop(M, -13, 7, -1.6, 1.6, 2.8, 24, 0.4, DARK, 0.8);
    for (const x of [-8, 1]) tur(M, x, 2.7, 0, 0.8, 2, 2.4, 1, MID);
    cb(M, 2.2, 1.2, 1.6, -3.5, 3.3, 0, MID, { c: 0.4 }); cb(M, 0.08, 0.20, 1.30, -2.38, 3.4, 0, BLACK * 1.7, { win: 2, c: 0.02 });
    L(M, [[-19, 3.0, 1.3, -1.6, 0.7], [-16.5, 3.5, 1.6, -1.9, 0.8]], DARK);
    for (const [y, z] of [[0.4, -1.4], [0.4, 1.4], [-1.0, 0]]) bell(M, -19, y, z, 0.8);
    nav(M, -6, 0.6, -5.3, 0); nav(M, -6, 0.6, 5.3, 1); nav(M, -11.4, 5.6, 0, 2);
    return;
  }
  // NOVARA: naval battleship — tapered armoured hull, stepped superstructure, side hangars, 4 engine bells
  const H = [[-17, 5.0, 1.6, -2.2, 1.0], [-6, 5.6, 1.9, -2.4, 1.1], [6, 4.4, 1.7, -2.0, 1.0], [14, 2.2, 1.1, -1.2, 0.6], [19.5, 0.3, 0.4, -0.3, 0.1]];
  L(M, H, HULL, { win: 1 });
  plating(M, H, -17, 18, 40);
  band(M, H, -16.5, 12, -1.2, -0.3, 0.28);
  L(M, [[-15, 3.6, 3.0, 1.5, 0.6], [-2, 3.4, 3.1, 1.5, 0.6], [6, 2.0, 2.4, 1.4, 0.5], [9.5, 0.5, 1.8, 1.4, 0.15]], LIGHT, { win: 1, ao: 0.25 });
  L(M, [[-15, 2.4, -2.0, -3.4, 0.6], [2, 2.0, -2.0, -3.2, 0.6], [10, 0.5, -1.4, -2.1, 0.2]], MID);
  L(M, [[8, 1.1, 1.75, 1.6, 0.2], [15, 0.6, 1.2, 1.05, 0.15]], ACC);                        // bow accent band
  L(M, [[-14, 0.5, 3.15, 3.05, 0.1], [-6, 0.5, 3.2, 3.1, 0.1]], ACC, { z: 2.6 });
  L(M, [[-14, 0.5, 3.15, 3.05, 0.1], [-6, 0.5, 3.2, 3.1, 0.1]], ACC, { z: -2.6 });
  both((s) => {
    const hz = hwAt(H, -9.5);
    cb(M, 7.5, 1.2, 0.3, -9.5, 0.55, (hz + 0.08) * s, BLACK, { c: 0.05 });         // hangar mouth
    gb(M, 7.0, 0.08, 0.06, -9.5, 0.0, (hz + 0.2) * s, 0.35);                       // hangar threshold lights
    cb(M, 8.2, 0.25, 0.5, -9.5, 1.3, (hz + 0.15) * s, LIGHT, { c: 0.06 });          // hangar lintel
    greebSide(M, H, -16, -13.6, -0.2, 1.1, s, 3, 0.25);
    greebSide(M, H, -5.4, 12, -0.2, 1.1, s, 10, 0.25);
    cb(M, 4, 3.6, 0.45, -15.5, 3.45, 4.2 * s, HULL, { c: 0.1 });                   // aft radiator vanes
    for (let k = 0; k < 4; k++) cb(M, 0.12, 3.0, 0.55, -16.8 + k * 0.85, 3.45, 4.2 * s, DARK, { c: 0.02 });
    beam(M, [-8, 1.6, 3.6 * s], [-8, 2.6, 5.0 * s], 0.12, DARK);
  });
  // superstructure: stepped bridge with a window band, sensor mast, dish
  cb(M, 4.2, 1.6, 3.0, -7.5, 3.8, 0, LIGHT, { c: 0.35, ao: 0.35, win: 1 });
  cb(M, 2.8, 1.1, 2.2, -7.8, 5.15, 0, HULL, { c: 0.3, win: 1 });
  cb(M, 1.6, 0.6, 1.4, -8.0, 6.0, 0, MID, { c: 0.2 });
  cb(M, 0.08, 0.20, 2.10, -6.37, 5.2, 0, BLACK * 1.7, { win: 2, c: 0.02 });
  both((s) => cb(M, 2.4, 0.18, 0.06, -7.8, 5.2, 1.11 * s, BLACK * 1.7, { win: 2, c: 0.02 }));
  beam(M, [-8.2, 6.3, 0], [-8.2, 8.6, 0], 0.07, DARK); beam(M, [-8.9, 7.6, 0], [-7.5, 7.6, 0], 0.05, DARK);
  cyl(M, 0.6, 0.15, 0.3, 10, -9.6, 6.5, 0.8, 'y', LIGHT);
  greebTop(M, -14, 5, -3.0, 3.0, 3.05, 44, 0.55);
  greebTop(M, -18.5, -16, -4.0, 4.0, 2.0, 10, 0.5, DARK);
  for (const [x, z, d] of [[-1.5, -1.6, 1], [-1.5, 1.6, 1], [3.5, 0, 1], [-12.5, 0, -1]]) tur(M, x, 3.05, z, 0.95, 2, 2.8, d);
  L(M, [[-19.2, 4.2, 1.8, -2.6, 0.9], [-16.5, 4.9, 2.0, -2.6, 1.0]], MID);
  for (const y of [0.7, -1.3]) for (const z of [-2.2, 2.2]) bell(M, -19.2, y, z, 0.95);
  nav(M, -6, 1.3, -6.1, 0); nav(M, -6, 1.3, 6.1, 1); nav(M, -8.2, 8.8, 0, 2);
}

/* ======================= CRUISER (~19 long) ======================= */
function cruiser(M, st) {
  if (st === 'orion') {
    const H = [[-9, 3.0, 1.3, -1.3, 0.5], [-1, 3.3, 1.4, -1.4, 0.55], [4, 2.4, 1.1, -1.1, 0.4]];
    L(M, H, HULL, { win: 1 });
    plating(M, H, -9, 4, 16, 0, HULL, 0.6);
    both((s) => {
      L(M, [[1, 0.9, 0.9, -1.0, 0.3], [8, 0.8, 0.7, -0.8, 0.25], [10.5, 0.1, 0.15, -0.3, 0.04]], HULL, { z: 1.7 * s, win: 1 });
      L(M, [[6, 0.3, 0.75, 0.6, 0.05], [9.5, 0.2, 0.4, 0.25, 0.04]], ACC, { z: 1.7 * s });
      L(M, [[-8.5, 0.15, 3.4, 1.0, 0.04], [-5.5, 0.15, 2.2, 1.0, 0.04]], DARK, { z: 2.4 * s });
      greebSide(M, H, -8.5, 3.5, -0.7, 0.6, s, 6, 0.16, MID, 0.7);
    });
    L(M, [[-7, 1.8, 2.2, 1.2, 0.35], [2, 1.6, 2.0, 1.2, 0.35]], LIGHT, { ao: 0.3, win: 1 });
    cb(M, 1.8, 0.9, 1.4, -3, 2.6, 0, LIGHT); cb(M, 0.07, 0.16, 1.10, -2.09, 2.65, 0, BLACK * 1.7, { win: 2, c: 0.02 });
    greebTop(M, -7, 1.5, -1.5, 1.5, 2.2, 18, 0.35, MID, 0.6);
    tur(M, 0.5, 2.2, 0, 0.6, 3, 1.8); tur(M, -6, 2.2, 0, 0.5, 2, 1.4, -1);
    L(M, [[-10.5, 2.6, 1.2, -1.3, 0.5], [-8.8, 3.0, 1.3, -1.3, 0.5]], MID);
    for (const z of [-1.7, 0, 1.7]) bell(M, -10.5, 0, z, 0.64);
    nav(M, -4, 0.6, -3.4, 0); nav(M, -4, 0.6, 3.4, 1); nav(M, -3, 3.3, 0, 2);
    return;
  }
  if (st === 'vael') {
    const H = [[-9, 2.4, 1.2, -1.1, 0.9], [-2, 2.8, 1.4, -1.3, 1.1], [5, 2.0, 1.1, -0.9, 0.8], [9.5, 0.5, 0.4, -0.3, 0.2], [10.5, 0.05, 0.08, -0.05, 0.02]];
    L(M, H, HULL, { win: 1 });
    plating(M, H, -9, 8, 16, 0, HULL, 0.6);
    L(M, [[-7, 1.5, 2.0, 1.0, 0.6], [3, 1.3, 2.1, 1.0, 0.55], [6, 0.2, 1.4, 1.0, 0.08]], LIGHT, { ao: 0.3, win: 1 });
    L(M, [[-6, 0.22, 2.9, 1.9, 0.08], [0, 0.25, 3.2, 1.9, 0.1], [4, 0.08, 2.3, 1.9, 0.03]], ACC);
    both((s) => {
      L(M, [[0, 0.8, 0.35, -0.15, 0.12], [-5, 1.0, 0.3, -0.1, 0.12]], HULL, { z: 3.0 * s });
      L(M, [[-3, 0.7, 0.3, -0.05, 0.1], [-8.5, 0.6, 0.25, 0.0, 0.08]], ACC, { z: 4.4 * s });
      greebSide(M, H, -8, 5, -0.2, 0.3, s, 5, 0.12, MID, 0.6);
    });
    cb(M, 1.6, 0.8, 1.3, -1, 2.4, 0, LIGHT, { c: 0.3 }); cb(M, 0.07, 0.16, 1.00, -0.19, 2.45, 0, BLACK * 1.7, { win: 2, c: 0.02 });
    greebTop(M, -6.5, 3, -1.1, 1.1, 2.05, 12, 0.3, MID, 0.55);
    tur(M, 2.5, 2.05, 0, 0.55, 2, 1.7); tur(M, -5, 2.05, 0, 0.5, 2, 1.4, -1);
    L(M, [[-10.4, 2.0, 1.0, -1.0, 0.8], [-8.8, 2.4, 1.2, -1.1, 0.9]], MID);
    for (const z of [-1.1, 1.1]) bell(M, -10.4, 0, z, 0.78);
    nav(M, -8, 0.2, -4.8, 0); nav(M, -8, 0.2, 4.8, 1); nav(M, -1, 3.0, 0, 2);
    return;
  }
  if (st === 'nyx') {
    const H = [[-9, 1.9, 1.0, -1.0, 0.4], [-1, 2.2, 1.1, -1.1, 0.45], [6, 1.3, 0.7, -0.7, 0.3], [11, 0.06, 0.06, -0.06, 0.02]];
    L(M, H, HULL, { win: 1 });
    plating(M, H, -9, 7, 14, 0, DARK * 1.4, 0.55);
    L(M, [[-7, 0.18, -0.9, -3.4, 0.06], [-1, 0.2, -1.0, -3.0, 0.07], [4, 0.08, -0.6, -1.0, 0.03]], DARK);
    gL(M, [[-6, 0.22, -2.5, -2.62, 0.01], [-1, 0.24, -2.2, -2.32, 0.01]], 0.9);
    L(M, [[-7, 1.1, 1.9, 0.9, 0.25], [3, 1.0, 1.8, 0.9, 0.25]], MID, { ao: 0.3, win: 1 });
    for (let i = 0; i < 4; i++) {
      const x = -6.5 + i * 2.6, h = 1.4 + Math.sin(i * 1.7) * 0.5;
      L(M, [[x - 0.6, 0.2, 1.9, 1.75, 0.06], [x + 0.15, 0.18, 1.9 + h * 0.5, 1.75, 0.05], [x + 0.4, 0.03, 1.9 + h, 1.8, 0.01]], ACC);
    }
    both((s) => {
      for (let x = -8; x < 5; x += 1.5) gb(M, 1.3, 0.04, 0.04, x + 0.75, 0.15, s * (hwAt(H, x + 0.75) + 0.01), 0.85);
      L(M, [[-5, 0.18, 0.3, -0.3, 0.06], [1, 0.05, 0.1, -0.1, 0.02]], HULL, { z: 2.9 * s });
      greebSide(M, H, -8.5, 5, -0.6, 0.0, s, 6, 0.12, MID, 0.6);
    });
    greebTop(M, -6.5, 2.5, -0.8, 0.8, 1.9, 10, 0.25, DARK, 0.55);
    tur(M, 1.5, 1.9, 0, 0.5, 2, 1.5, 1, MID);
    L(M, [[-10.4, 1.7, 0.9, -0.9, 0.4], [-8.8, 2.0, 1.0, -1.0, 0.45]], DARK);
    for (const [y, z] of [[0.3, -0.8], [0.3, 0.8], [-0.5, 0]]) bell(M, -10.4, y, z, 0.42);
    nav(M, -3, 0.3, -3.1, 0); nav(M, -3, 0.3, 3.1, 1); nav(M, -6.1, 3.4, 0, 2);
    return;
  }
  // NOVARA: escort cruiser — armoured hull, raised spine, sponson turrets, 3 bells
  const H = [[-9, 2.6, 1.2, -1.2, 0.5], [-2, 2.9, 1.35, -1.3, 0.55], [4, 2.3, 1.2, -1.1, 0.5], [8, 1.0, 0.6, -0.5, 0.3], [9.6, 0.15, 0.15, -0.1, 0.05]];
  L(M, H, HULL, { win: 1 });
  plating(M, H, -9, 8, 18, 0, HULL, 0.6);
  band(M, H, -8.5, 6, -0.55, -0.1, 0.15);
  L(M, [[-7.5, 1.7, 2.1, 1.1, 0.35], [1, 1.6, 2.2, 1.1, 0.35], [4.5, 0.6, 1.6, 1.1, 0.15]], LIGHT, { ao: 0.3, win: 1 });
  L(M, [[-7.5, 1.2, -1.1, -1.9, 0.3], [3, 1.0, -1.0, -1.7, 0.3]], MID);
  L(M, [[4, 0.7, 1.25, 1.15, 0.1], [7.6, 0.4, 0.68, 0.58, 0.08]], ACC);
  both((s) => {
    const hz = hwAt(H, -5);
    cb(M, 3.4, 0.6, 0.2, -5, 0.4, (hz + 0.05) * s, BLACK, { c: 0.03 });
    gb(M, 3.2, 0.05, 0.04, -5, 0.08, (hz + 0.12) * s, 0.35);
    greebSide(M, H, -8.5, 6, 0.1, 0.8, s, 6, 0.16, MID, 0.7);
    tur(M, 1.2, 1.2, 1.9 * s, 0.45, 2, 1.4);
    L(M, [[-8.8, 0.15, 2.9, 1.2, 0.04], [-6.8, 0.15, 2.0, 1.2, 0.04]], HULL, { z: 1.9 * s });
  });
  cb(M, 2.2, 1.0, 1.7, -3, 2.6, 0, LIGHT, { c: 0.25, ao: 0.3 }); cb(M, 1.4, 0.6, 1.1, -3.2, 3.4, 0, HULL, { c: 0.15 });
  cb(M, 0.07, 0.14, 1.40, -1.89, 2.75, 0, BLACK * 1.7, { win: 2, c: 0.02 });
  beam(M, [-3.3, 3.7, 0], [-3.3, 5.0, 0], 0.04, DARK);
  greebTop(M, -7.5, 3, -1.4, 1.4, 2.15, 22, 0.35, MID, 0.6);
  tur(M, 2.2, 2.15, 0, 0.6, 2, 1.9); tur(M, -6.2, 2.15, 0, 0.5, 2, 1.5, -1);
  L(M, [[-10.4, 2.3, 1.2, -1.3, 0.5], [-8.8, 2.7, 1.3, -1.3, 0.55]], MID);
  for (const z of [-1.3, 0, 1.3]) bell(M, -10.4, 0, z, 0.5);
  nav(M, -4, 0.4, -3.2, 0); nav(M, -4, 0.4, 3.2, 1); nav(M, -3.3, 5.1, 0, 2);
}

/* ======================= INTERCEPTOR (~6 long) ======================= */
function interceptor(M, st) {
  if (st === 'orion') {
    L(M, [[-2.2, 0.45, 0.35, -0.3, 0.12], [0.5, 0.5, 0.4, -0.3, 0.14], [2.6, 0.15, 0.1, -0.1, 0.04]], HULL);
    both((s) => {
      L(M, [[-1.6, 0.18, 0.12, -0.12, 0.04], [1.2, 0.14, 0.1, -0.1, 0.03], [3.0, 0.03, 0.03, -0.03, 0.01]], HULL, { z: 1.5 * s });
      L(M, [[0.8, 0.15, 0.14, 0.04, 0.03], [2.4, 0.08, 0.08, 0.02, 0.02]], ACC, { z: 1.5 * s });
      wing(M, [-0.5, 0, 0.3 * s], [-0.5, 0, 1.45 * s], 1.6, 1.1, 0.14, MID);
      cyl(M, 0.2, 0.24, 0.7, 8, -1.9, 0, 1.5 * s, 'x', DARK);
      gdisc(M, 0.17, -2.27, 0, 1.5 * s, 1); M.eng.push(-2.3, 0, 1.5 * s, 0.18);
    });
    canopy(M, 0.9, 0.36, 1.0, 0.22, 0.16);
    cb(M, 0.5, 0.3, 0.4, -1.4, 0.48, 0, MID, { ao: 0.4 });
    return;
  }
  if (st === 'vael') {
    L(M, [[-2.0, 0.42, 0.35, -0.3, 0.2], [0.6, 0.48, 0.4, -0.32, 0.22], [2.4, 0.12, 0.1, -0.08, 0.05]], HULL);
    // crescent ring-wing: 5 segments on an arc behind the cockpit
    for (let i = 0; i < 6; i++) {
      const a0 = -1.0 + (i / 6) * 2.0, a1 = -1.0 + ((i + 1) / 6) * 2.0;
      const z0 = Math.sin(a0) * 2.4, z1 = Math.sin(a1) * 2.4, x0 = -1.0 - Math.cos(a0) * 0.9 + 0.9, x1 = -1.0 - Math.cos(a1) * 0.9 + 0.9;
      wing(M, [x0 - 0.6, 0.05, z0], [x1 - 0.6, 0.05, z1], 0.55, 0.55, 0.14, i === 0 || i === 5 ? ACC : HULL);
    }
    both((s) => {
      wing(M, [-0.5, 0.0, 0.3 * s], [-1.3, 0.05, 1.9 * s], 0.8, 0.5, 0.1, MID);
      cyl(M, 0.18, 0.22, 0.6, 8, -1.3, 0.05, 2.0 * s, 'x', DARK);
      gdisc(M, 0.15, -1.62, 0.05, 2.0 * s, 1); M.eng.push(-1.65, 0.05, 2.0 * s, 0.16);
    });
    L(M, [[-1.4, 0.2, 0.75, 0.35, 0.08], [0.3, 0.16, 0.6, 0.35, 0.06]], ACC);
    canopy(M, 1.0, 0.36, 1.0, 0.22, 0.16);
    cyl(M, 0.3, 0.34, 0.5, 10, -2.2, 0, 0, 'x', DARK); gdisc(M, 0.26, -2.47, 0, 0, 1); M.eng.push(-2.5, 0, 0, 0.27);
    return;
  }
  if (st === 'nyx') {
    L(M, [[-2.2, 0.32, 0.25, -0.25, 0.1], [0.5, 0.36, 0.28, -0.26, 0.11], [3.0, 0.03, 0.03, -0.03, 0.01]], HULL);
    for (const [a, len] of [[0.0, 2.6], [2.2, 2.2], [-2.2, 2.2]]) {               // three swept blades (top, lower sides)
      const dy = Math.cos(a), dz = Math.sin(a);
      L(M, [[-1.4, 0.06, 0.06, -0.06, 0.02], [0.4, 0.05, 0.05, -0.05, 0.02]], a === 0 ? ACC : HULL, { z: 0 });
      wing(M, [-0.2, dy * 0.25, dz * 0.25], [-1.6, dy * len * 0.6, dz * len * 0.6], 1.2, 0.35, 0.1, a === 0 ? ACC : HULL);
      gb(M, 0.12, 0.12, 0.12, -1.6, dy * len * 0.6, dz * len * 0.6, 0.8);
    }
    gb(M, 2.2, 0.04, 0.04, 0, 0.0, 0.37, 0.8); gb(M, 2.2, 0.04, 0.04, 0, 0.0, -0.37, 0.8);
    cyl(M, 0.24, 0.3, 0.6, 8, -2.4, 0, 0, 'x', DARK); gdisc(M, 0.22, -2.72, 0, 0, 1); M.eng.push(-2.75, 0, 0, 0.24);
    return;
  }
  // NOVARA: twin-boom interceptor — central cockpit pod, pylons to two engine booms, thick-rooted wings with gun pods
  const F = [[-1.9, 0.36, 0.28, -0.24, 0.12], [-0.6, 0.44, 0.36, -0.3, 0.15], [1.0, 0.4, 0.34, -0.28, 0.14], [2.2, 0.16, 0.14, -0.12, 0.06], [2.7, 0.03, 0.03, -0.03, 0.01]];
  L(M, F, HULL);
  plating(M, F, -1.8, 2.0, 7, 0, HULL, 0.32);
  canopy(M, 0.6, 0.33, 1.3, 0.27, 0.2);
  cb(M, 1.5, 0.1, 0.22, -1.05, 0.37, 0, MID, { c: 0.03, ao: 0.4 });           // dorsal spine
  cb(M, 0.6, 0.12, 0.5, -1.75, -0.28, 0, DARK, { c: 0.03 });                   // ventral sensor block
  both((s) => {
    const z = 0.98 * s;
    const B = [[-2.4, 0.27, 0.27, -0.27, 0.09], [1.1, 0.26, 0.26, -0.26, 0.09], [2.0, 0.13, 0.13, -0.13, 0.05], [2.35, 0.03, 0.03, -0.03, 0.01]];
    L(M, B, HULL, { z });
    plating(M, B, -2.3, 1.1, 5, z, HULL, 0.3);
    cyl(M, 0.29, 0.29, 0.1, 12, 0.95, 0, z, 'x', LIGHT);                     // intake ring
    L(M, [[-0.7, 0.1, 0.275, 0.2, 0.02], [0.8, 0.09, 0.275, 0.2, 0.02]], ACC, { z });   // squadron stripe
    bell(M, -2.45, 0, z, 0.25, 0.42);
    L(M, [[-2.35, 0.035, 0.95, 0.2, 0.015], [-1.3, 0.035, 0.32, 0.2, 0.015]], HULL, { z });   // tail fin, raked
    cb(M, 1.3, 0.14, 0.52, -0.7, 0.02, 0.62 * s, MID, { c: 0.04 });            // pylon fuselage -> boom
    // wing: thick inner panel at the boom, thin outer panel, fence, gun pod, attached wingtip light
    L(M, [[-1.3, 0.58, 0.09, -0.09, 0.04], [0.15, 0.46, 0.07, -0.07, 0.03]], HULL, { z: 1.78 * s });
    L(M, [[-0.95, 0.46, 0.05, -0.05, 0.02], [0.55, 0.3, 0.04, -0.04, 0.02]], HULL, { z: 2.7 * s });
    cb(M, 1.2, 0.05, 0.04, -0.75, 0.09, 2.24 * s, DARK, { c: 0.01 });
    cyl(M, 0.085, 0.085, 1.3, 8, -0.1, -0.15, 1.9 * s, 'x', DARK);
    beam(M, [0.55, -0.15, 1.9 * s], [1.25, -0.15, 1.9 * s], 0.03, MID, 5);
    cb(M, 0.5, 0.08, 0.12, -0.1, -0.08, 1.9 * s, MID, { c: 0.02 });            // pod hardpoint
    gb(M, 1.6, 0.03, 0.03, -0.6, 0.05, 1.26 * s, 0.9);                         // close-up pass: boom glow strip
  });
  beam(M, [-1.4, 0.45, 0], [-1.7, 0.95, 0], 0.018, MID);
  nav(M, -0.6, 0.1, -3.2, 0); nav(M, -0.6, 0.1, 3.2, 1);
}

/* ======================= FIGHTER (~5.5 long) ======================= */
function fighter(M, st) {
  if (st === 'orion') {
    L(M, [[-2.3, 0.35, 0.3, -0.25, 0.1], [0.2, 0.4, 0.35, -0.25, 0.12], [2.3, 0.06, 0.05, -0.05, 0.02]], HULL);
    both((s) => {                                                         // inverted gull wings with wingtip guns
      wing(M, [-0.7, 0.15, 0.25 * s], [-1.0, 0.55, 1.2 * s], 1.3, 1.0, 0.11, HULL);
      wing(M, [-1.0, 0.55, 1.2 * s], [-1.3, -0.1, 2.1 * s], 1.0, 0.7, 0.1, HULL);
      L(M, [[-1.9, 0.12, 0.6, 0.45, 0.03], [-0.2, 0.1, 0.62, 0.5, 0.03]], ACC, { z: 1.2 * s });
      beam(M, [-1.6, -0.1, 2.1 * s], [0.6, -0.1, 2.1 * s], 0.075, DARK, 6);
    });
    canopy(M, 0.6, 0.3, 0.9, 0.2, 0.14);
    cyl(M, 0.26, 0.32, 0.5, 8, -2.5, 0, 0, 'x', DARK); gdisc(M, 0.24, -2.77, 0, 0, 1); M.eng.push(-2.8, 0, 0, 0.27);
    return;
  }
  if (st === 'vael') {
    L(M, [[-2.2, 0.32, 0.3, -0.24, 0.15], [0.0, 0.42, 0.38, -0.28, 0.2], [2.2, 0.06, 0.06, -0.05, 0.03]], HULL);
    both((s) => {
      L(M, [[-0.8, 0.35, 0.05, -0.05, 0.02], [0.4, 0.3, 0.04, -0.04, 0.02]], HULL, { z: 0.65 * s });
      L(M, [[-1.6, 0.35, 0.05, -0.05, 0.02], [-0.6, 0.3, 0.04, -0.04, 0.02]], HULL, { z: 1.3 * s });
      L(M, [[-2.4, 0.3, 0.05, -0.05, 0.02], [-1.5, 0.22, 0.04, -0.04, 0.02]], ACC, { z: 1.9 * s });
    });
    canopy(M, 0.5, 0.34, 0.9, 0.2, 0.15);
    cyl(M, 0.26, 0.3, 0.45, 10, -2.4, 0, 0, 'x', DARK); gdisc(M, 0.23, -2.65, 0, 0, 1); M.eng.push(-2.7, 0, 0, 0.26);
    return;
  }
  if (st === 'nyx') {
    L(M, [[-2.2, 0.26, 0.2, -0.2, 0.08], [0.3, 0.3, 0.24, -0.22, 0.1], [2.5, 0.02, 0.02, -0.02, 0.01]], HULL);
    for (const a of [0, 2.094, -2.094]) {
      const dy = Math.cos(a), dz = Math.sin(a);
      wing(M, [-0.2, dy * 0.2, dz * 0.2], [-1.8, dy * 1.7, dz * 1.7], 1.1, 0.3, 0.09, a === 0 ? ACC : HULL);
      gb(M, 0.1, 0.1, 0.1, -1.8, dy * 1.7, dz * 1.7, 0.8);
    }
    gb(M, 1.6, 0.035, 0.035, 0, 0, 0.3, 0.8); gb(M, 1.6, 0.035, 0.035, 0, 0, -0.3, 0.8);
    cyl(M, 0.2, 0.26, 0.5, 8, -2.45, 0, 0, 'x', DARK); gdisc(M, 0.19, -2.72, 0, 0, 1); M.eng.push(-2.75, 0, 0, 0.21);
    return;
  }
  // NOVARA starter fighter (redesign 2026-12-02, player feedback "pas beau"): armoured needle nose and raised cockpit,
  // twin engine nacelles, thick swept wings with a raised armour plate, leading-edge stripe, wingtip cannons,
  // canards and two canted tail fins — reads as a real starfighter from the chase camera
  const F = [[-2.2, 0.3, 0.32, -0.26, 0.1], [-0.6, 0.42, 0.46, -0.34, 0.14], [0.9, 0.34, 0.36, -0.28, 0.12], [2.0, 0.14, 0.16, -0.12, 0.05], [2.9, 0.02, 0.02, -0.02, 0.01]];
  L(M, F, HULL, { win: 1 });
  plating(M, F, -2.0, 1.8, 9, 0, HULL, 0.26);
  L(M, [[1.6, 0.2, 0.2, -0.14, 0.06], [2.55, 0.08, 0.09, -0.07, 0.03], [2.9, 0.02, 0.02, -0.02, 0.01]], ACC);       // painted nose cap
  canopy(M, 0.7, 0.42, 1.2, 0.24, 0.2);
  cb(M, 1.3, 0.22, 0.42, -0.6, 0.5, 0, MID, { c: 0.05, ao: 0.35 });                                                 // dorsal spine
  beam(M, [-1.3, 0.62, 0], [-1.55, 1.0, 0], 0.018, MID);                                                            // antenna
  both((s) => {
    // engine nacelle + bell
    const N = [[-2.5, 0.26, 0.2, -0.3, 0.08], [-0.3, 0.27, 0.21, -0.3, 0.09], [0.4, 0.16, 0.12, -0.2, 0.05]];
    L(M, N, HULL, { z: 0.62 * s });
    plating(M, N, -2.3, -0.4, 3, 0.62 * s, HULL, 0.2);
    L(M, [[0.1, 0.17, 0.08, -0.22, 0.05], [0.55, 0.15, 0.06, -0.2, 0.04]], DARK, { z: 0.62 * s });                   // intake lip
    bell(M, -2.55, -0.05, 0.62 * s, 0.22, 0.36);
    // swept wing: thick root, thin tip, raised armour plate, painted leading-edge stripe, glow line
    wing(M, [-0.3, -0.04, 0.8 * s], [-1.5, -0.1, 2.45 * s], 1.9, 0.75, 0.11, HULL);
    wing(M, [-0.55, 0.05, 0.95 * s], [-1.35, 0.0, 2.0 * s], 1.0, 0.5, 0.05, MID);
    wing(M, [0.55, 0.0, 0.85 * s], [-0.75, -0.06, 2.45 * s], 0.16, 0.12, 0.12, ACC);
    gb(M, 0.9, 0.025, 0.025, -1.55, 0.02, 1.55 * s, 0.85);
    // wingtip cannon + light housing
    cyl(M, 0.06, 0.06, 1.5, 10, -1.0, -0.1, 2.5 * s, 'x', DARK);
    cyl(M, 0.1, 0.1, 0.5, 10, -1.4, -0.1, 2.5 * s, 'x', MID);
    // canard
    wing(M, [1.3, 0.05, 0.28 * s], [0.95, 0.06, 0.78 * s], 0.5, 0.22, 0.05, HULL);
    // canted tail fin on the nacelle
    wing(M, [-2.2, 0.18, 0.62 * s], [-2.55, 0.85, 0.95 * s], 0.8, 0.4, 0.05, HULL);
    gb(M, 1.1, 0.03, 0.03, -0.9, 0.12, 0.43 * s, 0.9);
    // under-wing missile
    cyl(M, 0.06, 0.06, 1.1, 8, -0.95, -0.24, 1.45 * s, 'x', LIGHT); cyl(M, 0.06, 0.015, 0.22, 8, -0.3, -0.24, 1.45 * s, 'x', ACC);
  });
  nav(M, -1.4, -0.1, -2.62, 0); nav(M, -1.4, -0.1, 2.62, 1);
}

/* ======================= BOMBER (~9 long, new class 2026-12-02) ======================= */
function bomber(M, st) {
  if (st === 'orion') {
    // industrial bomb-truck: boxy armoured body, quad engines on stub pylons, belly bomb racks
    const H = [[-4.2, 0.9, 0.7, -0.8, 0.25], [1.5, 1.0, 0.8, -0.9, 0.3], [3.6, 0.6, 0.5, -0.5, 0.2], [4.6, 0.15, 0.1, -0.15, 0.05]];
    L(M, H, HULL, { win: 1 }); plating(M, H, -4, 3, 8, 0, HULL, 0.4);
    canopy(M, 2.6, 0.55, 1.2, 0.35, 0.25);
    both((s) => {
      wing(M, [-1.2, 0, 0.9 * s], [-1.6, -0.1, 3.0 * s], 2.2, 1.4, 0.18, MID);
      for (const z of [1.9, 2.9]) { cyl(M, 0.3, 0.34, 1.6, 10, -2.1, -0.15, z * s, 'x', DARK); bell(M, -2.9, -0.15, z * s, 0.28, 0.4); }
      cb(M, 2.2, 0.25, 0.3, 0.2, -0.95, 0.45 * s, DARK, { c: 0.06 });
      for (let i = 0; i < 3; i++) cyl(M, 0.13, 0.13, 0.7, 8, -0.6 + i * 0.75, -1.2, 0.45 * s, 'x', MID);
    });
    greebTop(M, -3.5, 1.2, -0.6, 0.6, 0.7, 8, 0.25, MID, 0.4);
    nav(M, -1.6, -0.1, -3.1, 0); nav(M, -1.6, -0.1, 3.1, 1);
    return;
  }
  if (st === 'vael') {
    // flying crescent: a broad swept lifting body, central engine and two wingtip pods
    const H = [[-3.8, 0.9, 0.5, -0.4, 0.3], [0.5, 1.1, 0.6, -0.45, 0.35], [3.4, 0.5, 0.35, -0.25, 0.15], [4.4, 0.05, 0.05, -0.05, 0.02]];
    L(M, H, HULL, { win: 1 });
    both((s) => {
      wing(M, [0.3, 0.05, 0.8 * s], [-2.6, 0.05, 3.6 * s], 2.8, 0.9, 0.16, HULL);
      L(M, [[-3.2, 0.25, 0.25, -0.2, 0.08], [-1.4, 0.28, 0.28, -0.22, 0.09], [-0.6, 0.05, 0.05, -0.05, 0.02]], ACC, { z: 3.6 * s });
      bell(M, -3.3, 0.02, 3.6 * s, 0.22, 0.35);
      L(M, [[-1.5, 0.12, 0.62, 0.45, 0.04], [1.5, 0.1, 0.55, 0.42, 0.03]], ACC, { z: 0.75 * s });
    });
    canopy(M, 2.2, 0.45, 1.2, 0.3, 0.22);
    bell(M, -3.9, 0, 0, 0.4, 0.6);
    cb(M, 1.8, 0.3, 0.9, -0.4, -0.55, 0, DARK, { c: 0.1 });
    nav(M, -2.5, 0.1, -3.9, 0); nav(M, -2.5, 0.1, 3.9, 1);
    return;
  }
  if (st === 'nyx') {
    // dark spike with three blade-wings and a slung payload spine
    const H = [[-4.2, 0.55, 0.45, -0.45, 0.2], [0.8, 0.65, 0.5, -0.5, 0.22], [4.8, 0.03, 0.03, -0.03, 0.01]];
    L(M, H, DARK * 1.4, { win: 1 });
    for (const a of [0, 2.094, -2.094]) {
      const dy = Math.cos(a), dz = Math.sin(a);
      wing(M, [-0.5, dy * 0.45, dz * 0.45], [-2.8, dy * 2.6, dz * 2.6], 2.0, 0.5, 0.13, a === 0 ? ACC : HULL);
      gb(M, 0.16, 0.16, 0.16, -2.8, dy * 2.6, dz * 2.6, 0.85);
    }
    L(M, [[-2.6, 0.3, -0.7, -1.3, 0.1], [1.2, 0.34, -0.7, -1.35, 0.11], [2.0, 0.1, -0.85, -1.1, 0.04]], MID);
    gb(M, 3.0, 0.05, 0.05, -0.6, -1.0, 0.36, 0.8); gb(M, 3.0, 0.05, 0.05, -0.6, -1.0, -0.36, 0.8);
    bell(M, -4.3, 0, 0, 0.36, 0.55);
    return;
  }
  // NOVARA: armoured wedge — straight shoulder wings with under-slung nacelles, twin tails, open bomb bay
  const H = [[-4.3, 0.75, 0.55, -0.55, 0.22], [-0.5, 0.95, 0.75, -0.75, 0.28], [2.6, 0.7, 0.6, -0.55, 0.22], [4.4, 0.12, 0.12, -0.1, 0.04]];
  L(M, H, HULL, { win: 1 }); plating(M, H, -4, 3.5, 9, 0, HULL, 0.4);
  band(M, H, -3.8, 2.2, -0.15, 0.2, 0.06);
  canopy(M, 2.4, 0.55, 1.4, 0.32, 0.24);
  cb(M, 2.6, 0.2, 0.9, -0.4, -0.78, 0, BLACK * 1.5, { c: 0.05 });                       // bomb bay
  for (let i = 0; i < 3; i++) gb(M, 0.5, 0.06, 0.7, -1.3 + i * 0.9, -0.86, 0, 0.5);
  both((s) => {
    wing(M, [-0.6, 0.15, 0.85 * s], [-1.1, 0.05, 3.4 * s], 2.4, 1.3, 0.18, HULL);
    L(M, [[-0.8, 0.08, 0.3, 0.2, 0.03], [0.9, 0.07, 0.28, 0.18, 0.02]], ACC, { z: 2.2 * s });
    const z = 2.0 * s;
    L(M, [[-2.8, 0.32, -0.15, -0.75, 0.1], [0.6, 0.34, -0.12, -0.78, 0.1], [1.2, 0.18, -0.3, -0.6, 0.05]], MID, { z });
    bell(M, -2.9, -0.45, z, 0.28, 0.42);
    wing(M, [-3.6, 0.5, 0.45 * s], [-4.2, 1.7, 0.75 * s], 1.0, 0.55, 0.08, HULL);           // twin tails
    tur(M, 0.6, 0.75, 0.45 * s, 0.22, 2, 0.55);
    gb(M, 2.6, 0.04, 0.04, -1.0, 0.15, (hwAt(H, -1.0) + 0.04) * s, 0.9);        // close-up pass: hull glow strip
    greebSide(M, H, -3.8, 2.2, -0.45, 0.4, s, 6, 0.08, MID, 0.35);
  });
  greebTop(M, -3.6, 1.4, -0.5, 0.5, 0.75, 10, 0.18, MID, 0.35);
  beam(M, [-2.6, 0.75, 0], [-2.9, 1.4, 0], 0.025, MID);
  nav(M, -1.1, 0.1, -3.5, 0); nav(M, -1.1, 0.1, 3.5, 1); nav(M, -4.2, 1.75, 0.75, 2);
}

/* ======================= SUPPORT FRIGATE (~14 long, new class) ======================= */
function frigate(M, st) {
  if (st === 'orion') {
    // tug-frigate: thick block hull, two crane arms with repair heads, cargo pods
    const H = [[-6.5, 1.6, 1.1, -1.2, 0.4], [2.5, 1.7, 1.2, -1.2, 0.45], [5.5, 1.0, 0.8, -0.8, 0.3], [7, 0.3, 0.3, -0.3, 0.1]];
    L(M, H, HULL, { win: 1 }); plating(M, H, -6, 5, 12, 0, HULL, 0.5);
    both((s) => {
      for (let i = 0; i < 3; i++) cb(M, 1.4, 0.9, 0.7, -4.5 + i * 1.6, 0.2, (1.7 + 0.35) * s, MID, { c: 0.12 });
      beam(M, [1.5, 1.2, 1.2 * s], [3.2, 2.6, 3.2 * s], 0.16, DARK);
      beam(M, [3.2, 2.6, 3.2 * s], [5.0, 1.8, 3.8 * s], 0.13, DARK);
      cyl(M, 0.32, 0.32, 0.5, 12, 5.0, 1.8, 3.8 * s, 'y', LIGHT);
      gb(M, 0.36, 0.36, 0.36, 5.0, 1.45, 3.8 * s, 1.2);
    });
    cb(M, 2.2, 1.1, 1.8, -2, 1.6, 0, LIGHT, { c: 0.25, ao: 0.3 }); cb(M, 0.07, 0.16, 1.4, -0.89, 1.75, 0, BLACK * 1.7, { win: 2, c: 0.02 });
    for (const z of [-0.9, 0.9]) bell(M, -6.9, 0, z, 0.55);
    nav(M, -3, 0.3, -2.6, 0); nav(M, -3, 0.3, 2.6, 1); nav(M, -2, 2.3, 0, 2);
    return;
  }
  if (st === 'vael') {
    // halo frigate: slender hull through a ring of curved segments that carries the repair emitters
    const H = [[-6.5, 1.2, 0.9, -0.8, 0.5], [1, 1.4, 1.0, -0.9, 0.6], [5.5, 0.7, 0.5, -0.4, 0.3], [7.2, 0.05, 0.05, -0.05, 0.02]];
    L(M, H, HULL, { win: 1 }); plating(M, H, -6, 5, 10, 0, HULL, 0.5);
    const R = 3.4, cx = -1.2;
    for (let i = 0; i < 10; i++) {
      const a0 = (i / 10) * Math.PI * 2, a1 = ((i + 1) / 10) * Math.PI * 2;
      wing(M, [cx, Math.cos(a0) * R, Math.sin(a0) * R], [cx, Math.cos(a1) * R, Math.sin(a1) * R], 0.9, 0.9, 0.18, i % 5 === 0 ? ACC : HULL);
      if (i % 5 === 2) gb(M, 0.3, 0.3, 0.3, cx, Math.cos(a0) * R, Math.sin(a0) * R, 1.2);
    }
    both((s) => wing(M, [cx, 0, 1.2 * s], [cx, 0, (R - 0.1) * s], 0.5, 0.4, 0.12, MID));
    wing(M, [cx, 0.9, 0], [cx, R - 0.1, 0], 0.5, 0.4, 0.12, MID); wing(M, [cx, -0.8, 0], [cx, -R + 0.1, 0], 0.5, 0.4, 0.12, MID);
    L(M, [[-4.5, 0.9, 1.6, 0.9, 0.4], [1.5, 0.8, 1.5, 0.9, 0.35]], LIGHT, { ao: 0.3, win: 1 });
    for (const z of [-0.6, 0.6]) bell(M, -6.9, 0, z, 0.5);
    nav(M, cx, 0, -R - 0.2, 0); nav(M, cx, 0, R + 0.2, 1); nav(M, cx, R + 0.2, 0, 2);
    return;
  }
  if (st === 'nyx') {
    // dark needle with three emitter spines and glowing lattices
    const H = [[-6.8, 0.9, 0.8, -0.8, 0.3], [2, 1.1, 0.9, -0.9, 0.35], [7.2, 0.04, 0.04, -0.04, 0.01]];
    L(M, H, DARK * 1.4, { win: 1 });
    for (const a of [0, 2.094, -2.094]) {
      const dy = Math.cos(a), dz = Math.sin(a);
      wing(M, [-1, dy * 0.8, dz * 0.8], [-3.5, dy * 3.2, dz * 3.2], 2.6, 0.8, 0.14, a === 0 ? ACC : HULL);
      beam(M, [-3.5, dy * 3.2, dz * 3.2], [1.5, dy * 3.0, dz * 3.0], 0.09, DARK);
      gb(M, 0.32, 0.32, 0.32, 1.6, dy * 3.0, dz * 3.0, 1.2);
    }
    for (let x = -5; x < 4; x += 1.4) gb(M, 1.1, 0.05, 0.05, x, 0.2, 0.92, 0.85), gb(M, 1.1, 0.05, 0.05, x, 0.2, -0.92, 0.85);
    bell(M, -7.0, 0, 0, 0.6, 0.8);
    return;
  }
  // NOVARA: support frigate — armoured hull, two articulated repair booms with emitter heads, dorsal sensor dish
  const H = [[-6.5, 1.4, 1.0, -1.0, 0.45], [0, 1.6, 1.15, -1.1, 0.5], [4.5, 1.2, 0.9, -0.8, 0.4], [6.6, 0.4, 0.35, -0.3, 0.12], [7.2, 0.05, 0.05, -0.05, 0.02]];
  L(M, H, HULL, { win: 1 }); plating(M, H, -6, 5.5, 14, 0, HULL, 0.5);
  band(M, H, -6, 4, -0.3, 0.2, 0.1);
  L(M, [[-5, 1.0, 1.8, 1.0, 0.35], [1.5, 0.9, 1.7, 1.0, 0.3]], LIGHT, { ao: 0.3, win: 1 });
  both((s) => {
    cyl(M, 0.42, 0.42, 0.5, 12, -0.5, 0.2, 1.75 * s, 'z', MID);                          // boom shoulder
    beam(M, [-0.5, 0.2, 1.9 * s], [1.6, 1.0, 3.4 * s], 0.17, DARK);
    beam(M, [1.6, 1.0, 3.4 * s], [3.6, 0.5, 3.6 * s], 0.14, DARK);
    cyl(M, 0.26, 0.42, 0.55, 12, 3.9, 0.5, 3.6 * s, 'x', LIGHT);                         // emitter head
    gdisc(M, 0.3, 4.2, 0.5, 3.6 * s, 1.3);
    greebSide(M, H, -5.5, 4, -0.5, 0.5, s, 5, 0.15, MID, 0.6);
  });
  cyl(M, 0.12, 0.12, 0.9, 10, -2.5, 2.2, 0, 'y', DARK);
  cyl(M, 0.9, 0.25, 0.25, 16, -2.5, 2.75, 0, 'y', LIGHT);                                // sensor dish
  cb(M, 1.6, 0.7, 1.2, 1.2, 2.05, 0, LIGHT, { c: 0.2 }); cb(M, 0.07, 0.14, 1.0, 2.03, 2.1, 0, BLACK * 1.7, { win: 2, c: 0.02 });
  greebTop(M, -5, 0, -0.8, 0.8, 1.8, 10, 0.3, MID, 0.5);
  for (const z of [-0.8, 0.8]) bell(M, -6.9, 0, z, 0.55);
  nav(M, -3, 0.3, -2.4, 0); nav(M, -3, 0.3, 2.4, 1); nav(M, -2.5, 3.0, 0, 2);
}

/* ======================= DREADNOUGHT (capital, ~70 long, new class) ======================= */
function dreadnought(M, st) {
  const turrets = (xs, y, zs, r) => { for (const x of xs) for (const z of zs) tur(M, x, y, z, r, 3, r * 3); };
  if (st === 'orion') {
    // fortress-carrier: massive armoured slab, forked bow, flight-deck trench, turret batteries
    const H = [[-34, 9, 3.5, -4.5, 1.6], [-10, 10.5, 4, -5, 1.8], [12, 9, 3.4, -4.2, 1.5], [20, 6, 2.4, -3, 1.0]];
    L(M, H, HULL, { win: 1 }); plating(M, H, -33, 19, 60, 0, HULL, 1.2);
    both((s) => {
      const PR = [[16, 2.6, 2.2, -3.0, 0.8], [30, 2.2, 1.6, -2.4, 0.7], [37, 0.4, 0.3, -0.6, 0.1]];
      L(M, PR, HULL, { z: 4.6 * s, win: 1 }); plating(M, PR, 16, 34, 10, 4.6 * s, HULL, 0.9);
      greebSide(M, H, -32, 18, -3, 2.5, s, 22, 0.5, MID, 1.3);
    });
    cb(M, 40, 0.6, 5, -6, 3.9, 0, BLACK * 1.6, { c: 0.2 });
    for (let i = 0; i < 8; i++) gb(M, 0.6, 0.08, 4.4, -24 + i * 5, 4.25, 0, 0.6);
    turrets([-26, -16, 8], 4.0, [-6.5, 6.5], 1.3);
    cb(M, 7, 5, 6, -18, 6.5, 0, LIGHT, { c: 0.8, ao: 0.3 }); cb(M, 0.1, 0.3, 5, -14.45, 7.6, 0, BLACK * 1.7, { win: 2, c: 0.04 });
    for (const z of [-6, -2, 2, 6]) bell(M, -35, 0, z, 1.6);
    nav(M, -10, 1, -11, 0); nav(M, -10, 1, 11, 1); nav(M, -18, 9.2, 0, 2);
    return;
  }
  if (st === 'vael') {
    // great swan: long curved hull, two sweeping wing-hulls, crescent bridge
    const H = [[-34, 6, 3, -3, 2.5], [-8, 8, 4, -3.6, 3.2], [16, 5.5, 2.8, -2.4, 2.2], [30, 1.6, 1, -0.8, 0.7], [36, 0.1, 0.1, -0.1, 0.05]];
    L(M, H, HULL, { win: 1 }); plating(M, H, -32, 28, 50, 0, HULL, 1.1);
    both((s) => {
      wing(M, [-6, 0, 7 * s], [-26, 0.5, 19 * s], 16, 7, 1.2, HULL);
      L(M, [[-30, 2.2, 1.4, -1.4, 1.0], [-14, 2.6, 1.6, -1.6, 1.1], [-6, 0.6, 0.4, -0.4, 0.2]], ACC, { z: 18 * s });
      bell(M, -31, 0, 18 * s, 1.5);
      L(M, [[-20, 0.5, 4.6, 3.4, 0.2], [10, 0.45, 4.0, 3.2, 0.18]], ACC, { z: 6.4 * s });
    });
    L(M, [[-16, 3.5, 7, 3.5, 1.5], [4, 3.0, 6.6, 3.5, 1.3], [8, 0.6, 5, 3.5, 0.3]], LIGHT, { ao: 0.3, win: 1 });
    turrets([-24, 0, 14], 4.0, [-3.5, 3.5], 1.2);
    for (const z of [-3, 3]) bell(M, -35, 0, z, 1.9);
    nav(M, -26, 0.6, -20, 0); nav(M, -26, 0.6, 20, 1); nav(M, -6, 7.4, 0, 2);
    return;
  }
  if (st === 'nyx') {
    // black monolith: angular spine, a forest of fins, glowing seams, spinal lance
    const H = [[-34, 5.5, 4, -4, 1.0], [0, 7, 5, -5, 1.2], [26, 3, 2.4, -2.4, 0.6], [37, 0.1, 0.1, -0.1, 0.03]];
    L(M, H, DARK * 1.4, { win: 1 }); plating(M, H, -33, 24, 45, 0, DARK * 1.4, 1.0);
    for (let i = 0; i < 9; i++) {
      const x = -30 + i * 6, h = 4 + Math.sin(i * 1.3) * 2.5;
      L(M, [[x - 2, 0.35, 5, 4.6, 0.1], [x + 1, 0.3, 5 + h, 4.6, 0.08], [x + 1.6, 0.05, 5 + h * 0.4, 4.6, 0.02]], i % 3 === 0 ? ACC : HULL);
      both((s) => L(M, [[x - 1.5, 0.3, 0.4, -0.4, 0.1], [x + 1.2, 0.05, 0.2, -0.2, 0.02]], HULL, { z: (7 + h * 0.5) * s }));
    }
    both((s) => { for (let x = -30; x < 22; x += 4) gb(M, 3.4, 0.12, 0.12, x, 0.5, s * (hwAt(H, x) + 0.02), 0.9); });
    beam(M, [10, 0, 0], [40, 0, 0], 0.6, DARK); gb(M, 1.2, 1.2, 1.2, 40.5, 0, 0, 1.3);
    turrets([-22, -8, 6], 5.0, [-3, 3], 1.1);
    for (const [y, z] of [[1.5, -3], [1.5, 3], [-2, 0]]) bell(M, -35, y, z, 1.7);
    return;
  }
  // NOVARA: battleship — stepped armoured superstructure, six heavy turrets, command tower, five-bell engine bank
  const H = [[-34, 7.5, 3, -4, 1.4], [-12, 8.5, 3.6, -4.6, 1.6], [12, 7.5, 3.2, -4, 1.4], [26, 4, 2, -2.6, 0.8], [33, 1.4, 0.8, -1.2, 0.4], [36, 0.15, 0.15, -0.1, 0.05]];
  L(M, H, HULL, { win: 1 }); plating(M, H, -33, 30, 70, 0, HULL, 1.2);
  band(M, H, -33, 24, -1.5, 0, 0.35);
  L(M, [[-28, 5.5, 5.6, 3, 1.1], [14, 5, 5.4, 3, 1.0], [22, 2, 4.2, 3, 0.5]], LIGHT, { ao: 0.3, win: 1 });     // upper deck
  L(M, [[-22, 3.4, 7.8, 5.4, 0.8], [2, 3.0, 7.5, 5.4, 0.7]], HULL, { ao: 0.35, win: 1 });                       // second step
  both((s) => greebSide(M, H, -32, 24, -2.5, 2.5, s, 26, 0.5, MID, 1.3));
  cb(M, 6, 6, 4.5, -14, 10.5, 0, LIGHT, { c: 0.8, ao: 0.3 }); cb(M, 4, 2.5, 3.5, -14.5, 14.5, 0, HULL, { c: 0.5 });  // tower
  cb(M, 0.1, 0.35, 4, -10.95, 11.8, 0, BLACK * 1.7, { win: 2, c: 0.04 });
  beam(M, [-15, 15.8, 0], [-15, 20, 0], 0.18, DARK);
  turrets([10, 18], 5.6, [0], 1.6); turrets([-4, -26], 7.8, [0], 1.5); turrets([4], 5.6, [-3.6, 3.6], 1.1);
  greebTop(M, -26, 12, -4, 4, 5.6, 40, 1.0, MID, 1.3);
  for (const [y, z] of [[0, -5], [0, -2.5], [0, 0], [0, 2.5], [0, 5]]) bell(M, -35, y, z, 1.25);
  nav(M, -14, 1, -9, 0); nav(M, -14, 1, 9, 1); nav(M, -15, 20.2, 0, 2);
}

/* ======================= THE SWARM (2026-12-02, original design) =======================
 * Self-replicating machines: black "chitin" plates around a glowing acid-green core, no cockpit, no hull lines of the
 * empires. Same for every style (owner -2 has its own paint and glow colour in render/ships.js). */
/** swarmer (~4 long): a faceted seed-shaped core, three curved blades swept back like a thrown star, a glowing eye */
function swarmer(M) {
  L(M, [[-1.6, 0.25, 0.25, -0.25, 0.12], [-0.4, 0.62, 0.6, -0.6, 0.3], [0.7, 0.5, 0.48, -0.48, 0.24], [1.7, 0.08, 0.08, -0.08, 0.04]], BLACK * 1.6);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * PI * 2 + 0.5, dy = Math.cos(a), dz = Math.sin(a);
    wing(M, [-0.2, dy * 0.45, dz * 0.45], [-1.5, dy * 1.55, dz * 1.55], 1.2, 0.35, 0.09, ACC);
    wing(M, [-1.5, dy * 1.55, dz * 1.55], [-2.3, dy * 1.2, dz * 1.2], 0.35, 0.08, 0.07, DARK);
    gb(M, 0.9, 0.05, 0.05, -0.9, dy * 1.0, dz * 1.0, 0.9);                           // glowing seam along each blade
  }
  gL(M, [[0.6, 0.22, 0.22, -0.22, 0.1], [1.2, 0.18, 0.18, -0.18, 0.08]], 1.3);       // the eye
  gdisc(M, 0.24, -1.63, 0, 0, 1); M.eng.push(-1.7, 0, 0, 0.26);
}
/** weaver (~9 long): a broken ring of plates around a bright core sphere, four assembler claws reaching forward */
function weaver(M) {
  const n = 8;
  for (let k = 0; k < n; k++) {
    if (k === 2) continue;                                                            // the gap: it never looks finished
    const a = (k / n) * PI * 2, y = Math.cos(a) * 2.2, z = Math.sin(a) * 2.2;
    M.hull.push(fin(bake(new THREE.BoxGeometry(1.6, 0.5, 1.75), -0.4, y, z, a, 0, 0), k % 3 ? BLACK * 1.6 : ACC));
    gb(M, 0.3, 0.12, 1.2, 0.45, y * 0.93, z * 0.93, 0.9);
  }
  M.glow.push(gfin(new THREE.IcosahedronGeometry(1.05, 1), 1.4));                    // core
  for (const [dy, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    beam(M, [0.2, dy * 0.6, dz * 0.6], [2.4, dy * 1.5, dz * 1.5], 0.16, DARK);
    beam(M, [2.4, dy * 1.5, dz * 1.5], [3.9, dy * 0.6, dz * 0.6], 0.12, DARK);
    cb(M, 0.6, 0.3, 0.3, 4.1, dy * 0.45, dz * 0.45, ACC, { c: 0.08 });
    gb(M, 0.18, 0.18, 0.18, 4.4, dy * 0.4, dz * 0.4, 1.2);
  }
  cyl(M, 0.7, 1.0, 1.4, 12, -2.0, 0, 0, 'x', DARK);
  gdisc(M, 0.7, -2.72, 0, 0, 1); M.eng.push(-2.8, 0, 0, 0.75);
}
/** nest (~34 across): a crown of black hexagonal prisms of every height grown around a huge pulsing core */
function nest(M) {
  M.glow.push(gfin(new THREE.IcosahedronGeometry(4.6, 1), 0.75));   // the core glows through the gaps, it does not blind
  for (let k = 0; k < 26; k++) {
    const a = k * 2.399963, el = (rnd() - 0.5) * 2.4, r = rr(4.2, 6.5);
    const dir = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
    const h = rr(5, 14), rad = rr(0.9, 2.1);
    const g = new THREE.CylinderGeometry(rad * 0.75, rad, h, 6);
    g.translate(0, h / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    g.translate(dir.x * r * 0.6, dir.y * r * 0.6, dir.z * r * 0.6);
    M.hull.push(fin(g, k % 5 === 0 ? ACC : BLACK * (1.4 + rnd() * 0.6), { ao: 0.4 }));
    if (k % 2 === 0) {   // a glowing cap on half of them
      const tip = dir.clone().multiplyScalar(r * 0.6 + h + 0.15);
      const gc = new THREE.CylinderGeometry(rad * 0.6, rad * 0.6, 0.3, 6);
      gc.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
      gc.translate(tip.x, tip.y, tip.z);
      M.glow.push(gfin(gc, 1.2));
    }
  }
}

/** phase 6: the Architects' Guardian (~14 long): nacre-white slender hull, two forward prongs framing a light core,
 * swept back fins, blue light lines along the spine. Same for every style (original design). */
function guardian(M) {
  L(M, [[-6.5, 0.6, 0.55, -0.5, 0.3], [-3.5, 1.2, 0.95, -0.8, 0.5], [0.5, 1.0, 0.8, -0.7, 0.45], [3.0, 0.55, 0.45, -0.4, 0.25]], LIGHT, { win: 1 });
  plating(M, [[-6.5, 0.6, 0.55, -0.5, 0.3], [-3.5, 1.2, 0.95, -0.8, 0.5], [0.5, 1.0, 0.8, -0.7, 0.45], [3.0, 0.55, 0.45, -0.4, 0.25]], -6.2, 2.8, 8, 0, LIGHT, 0.4);
  for (const s of [-1, 1]) {
    L(M, [[1.5, 0.32, 0.3, -0.3, 0.14], [5.8, 0.18, 0.18, -0.18, 0.08], [7.2, 0.04, 0.04, -0.04, 0.02]], LIGHT, { z: 0.85 * s });
    gb(M, 4.6, 0.06, 0.06, 4.0, 0.0, 0.62 * s, 1.2);
    wing(M, [-2.5, -0.1, 0.9 * s], [-6.0, -0.35, 3.6 * s], 3.4, 1.0, 0.14, LIGHT);
    gb(M, 2.4, 0.04, 0.05, -4.2, -0.12, 2.2 * s, 1.1);
    wing(M, [-4.5, 0.5, 0.3 * s], [-6.0, 1.9, 0.9 * s], 1.6, 0.6, 0.1, ACC);
  }
  M.glow.push(gfin(bake(new THREE.SphereGeometry(0.55, 14, 10), 4.2, 0, 0), 1.6));
  gb(M, 8.5, 0.06, 0.08, -2.0, 0.98, 0, 1.2);
  canopy(M, 1.0, 0.8, 1.6, 0.4, 0.28);
  for (const z of [-0.5, 0.5]) { bell(M, -6.7, 0, z, 0.38, 0.6); }
}

const BUILD = { fighter, interceptor, bomber, cruiser, frigate, destroyer, dreadnought, swarmer, weaver, nest, guardian };
const SMALL = { fighter: true, interceptor: true, bomber: true };

/** Build one model: { hull, glow, eng, nav, len }. style = 0..3 (faction index). */
export function buildModel(type, style = 0) {
  const st = STYLE_IDS[style] || 'novara';
  seed = 7 + style * 101 + type.length * 13;
  PSCALE = PSCALE_OF[type] || 1;
  const M = { hull: [], glow: [], eng: [], nav: [] };
  BUILD[type](M, st);
  if (SMALL[type] && M.nav.length === 0) {
    // close-up pass: port / starboard lights at the widest point of the hull
    let zMax = 0, xAt = 0;
    for (const g of M.hull) {
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i++) { const z = Math.abs(P.getZ(i)); if (z > zMax) { zMax = z; xAt = P.getX(i); } }
    }
    if (zMax > 0.3) { nav(M, xAt, 0.05, -zMax - 0.05, 0); nav(M, xAt, 0.05, zMax + 0.05, 1); }
  }
  const md = {
    hull: mergeGeometries(M.hull, false),
    glow: mergeGeometries(M.glow, false),
    eng: Float32Array.from(M.eng),
    nav: Float32Array.from(M.nav),
    len: 0,
  };
  for (const g of M.hull) g.dispose();
  for (const g of M.glow) g.dispose();
  md.hull.computeBoundingBox();
  md.len = md.hull.boundingBox.max.x - md.hull.boundingBox.min.x;
  // paint-band pass (2026-12-03): each vertex's position normalised to the model's bounds (x along the length 0..1,
  // y up 0..1, z lateral -1..1), so the hull shader can lay faction paint bands (nose ring, spine, flank stripes)
  {
    const bb = md.hull.boundingBox, P = md.hull.attributes.position, n = P.count;
    const lx = Math.max(1e-3, bb.max.x - bb.min.x), ly = Math.max(1e-3, bb.max.y - bb.min.y), lz = Math.max(1e-3, Math.max(-bb.min.z, bb.max.z));
    const u = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { u[i * 3] = (P.getX(i) - bb.min.x) / lx; u[i * 3 + 1] = (P.getY(i) - bb.min.y) / ly; u[i * 3 + 2] = P.getZ(i) / lz; }
    md.hull.setAttribute('nvu', new THREE.BufferAttribute(u, 3));
  }
  return md;
}

/* ======================= PLANET STRUCTURES (lead, lighting pass 2026-12-02) =======================
 * Same kit and material as the hulls. Frame: +Y = surface normal, base at y = 0, footprint ~7 x 7, ~8 tall.
 * Glow parts are tinted per kind by the caller. Original designs. */
function slab(M, w, d, h, v = DARK * 1.4) {
  const B = [[-w / 2, d / 2, h, -0.6, Math.min(w, d) * 0.16], [w / 2, d / 2, h, -0.6, Math.min(w, d) * 0.16]];
  L(M, B, v);
  cb(M, w + 0.5, 2.2, d + 0.5, 0, -1.25, 0, DARK, { c: 0.15 });                  // foundation skirt, sunk into faceted ground
  return B;
}
function gcyl(M, r, h, x, y, z, b = 1, seg = 16) { M.glow.push(gfin(bake(new THREE.CylinderGeometry(r, r, h, seg), x, y, z), b)); }
const STRUCT = {
  // ore extractor: armoured deck over a glowing pit, headframe tower with sheave wheel, ore silo, crusher hall
  metalMine(M) {
    const B = slab(M, 7.2, 6.4, 0.7);
    plating(M, B, -3.4, 3.4, 10, 0, HULL, 0.45);
    cyl(M, 1.5, 1.5, 0.16, 20, 0, 0.75, 0, 'y', BLACK);                               // pit rim
    gcyl(M, 1.2, 0.1, 0, 0.8, 0, 0.4);                                              // molten ore (kept under bloom)
    for (const [x, z] of [[1.25, 1.25], [-1.25, 1.25], [1.25, -1.25], [-1.25, -1.25]]) {
      beam(M, [x, 0.7, z], [x * 0.42, 6.2, z * 0.42], 0.13, MID);
      cb(M, 0.7, 0.4, 0.7, x, 0.9, z, DARK, { c: 0.1 });                             // leg footing
    }
    for (const y of [2.4, 4.3]) {
      const k = 1.25 - (y - 0.7) / 5.5 * 0.72;
      for (const [a, b] of [[[k, k], [-k, k]], [[-k, k], [-k, -k]], [[-k, -k], [k, -k]], [[k, -k], [k, k]]]) beam(M, [a[0], y, a[1]], [b[0], y, b[1]], 0.07, DARK);
    }
    cb(M, 2.4, 1.3, 2.2, 0, 6.75, 0, LIGHT, { c: 0.25, win: 1, ao: 0.3 });             // winding house
    cb(M, 2.5, 0.28, 2.3, 0, 6.2, 0, ACC, { c: 0.05 });                               // hazard band
    cyl(M, 1.0, 1.0, 0.26, 20, 0, 7.75, 0, 'z', MID);                                  // sheave wheel
    cyl(M, 0.25, 0.25, 0.4, 12, 0, 7.75, 0, 'z', DARK);
    beam(M, [0, 7.3, 0], [0, 0.8, 0], 0.05, DARK);                                     // hoist cable
    cyl(M, 1.05, 1.05, 3.4, 18, 2.45, 2.4, -1.7, 'y', HULL, { ao: 0.25 });             // ore silo
    cyl(M, 0.25, 1.05, 0.7, 18, 2.45, 4.45, -1.7, 'y', MID);
    for (const y of [1.3, 2.6, 3.7]) cyl(M, 1.12, 1.12, 0.12, 18, 2.45, y, -1.7, 'y', LIGHT);
    beam(M, [2.45, 4.7, -1.7], [0.55, 6.1, -0.45], 0.2, MID);                          // conveyor
    cb(M, 2.6, 1.8, 2.0, -2.1, 1.6, 1.6, HULL, { c: 0.2, win: 1, ao: 0.4 });           // crusher hall
    for (let k = 0; k < 4; k++) cb(M, 0.14, 0.9, 1.5, -3.0 + k * 0.6, 2.7, 1.6, DARK, { c: 0.02 });
    greebTop(M, -3.2, 3.2, -2.8, 2.8, 0.7, 12, 0.4, MID, 0.5);
  },
  // crystal synthesizer: ring wall and open rib cage over glowing crystals, three condenser pylons
  crystalMine(M) {
    slab(M, 6.8, 6.8, 0.6);
    cyl(M, 2.3, 2.55, 1.0, 20, 0, 1.1, 0, 'y', HULL, { win: 1, ao: 0.4 });
    cyl(M, 2.62, 2.62, 0.2, 20, 0, 1.55, 0, 'y', ACC);
    for (let i = 0; i < 8; i++) {                                                       // cage ribs (3 segments each)
      const a = (i / 8) * PI * 2, c = Math.cos(a), s2 = Math.sin(a);
      const P = [[2.3, 1.6], [2.0, 3.2], [1.2, 4.4], [0.25, 4.9]];
      for (let k = 0; k < 3; k++) beam(M, [c * P[k][0], P[k][1], s2 * P[k][0]], [c * P[k + 1][0], P[k + 1][1], s2 * P[k + 1][0]], 0.09, MID);
    }
    cyl(M, 0.5, 0.5, 0.3, 12, 0, 4.95, 0, 'y', LIGHT);
    M.glow.push(gfin(bake(new THREE.ConeGeometry(0.42, 3.0, 6), 0, 3.0, 0), 1));
    for (const [x, z, h, rx, rz] of [[0.6, 0.2, 2.0, 0.2, -0.3], [-0.5, 0.4, 1.7, 0.3, 0.3], [0.1, -0.6, 1.8, -0.35, 0.1], [-0.4, -0.4, 1.3, -0.2, 0.35]]) {
      M.glow.push(gfin(bake(new THREE.ConeGeometry(0.24, h, 6), x, 1.6 + h / 2, z, rx, 0, rz), 0.85));
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * PI * 2 + 0.5, x = Math.cos(a) * 3.0, z = Math.sin(a) * 3.0;
      cyl(M, 0.32, 0.45, 3.6, 12, x, 2.4, z, 'y', MID, { ao: 0.3 });
      for (const y of [2.0, 2.9, 3.8]) cyl(M, 0.6, 0.6, 0.12, 14, x, y, z, 'y', LIGHT);
      gcyl(M, 0.2, 0.3, x, 4.35, z, 0.9, 10);
      beam(M, [x * 0.8, 1.4, z * 0.8], [x * 0.95, 1.4, z * 0.95], 0.12, DARK);
    }
  },
  // deuterium rig: two pressure spheres on skirts, derrick with flare stack, pump house, pipe runs
  deutRig(M) {
    slab(M, 7.4, 6.2, 0.6);
    for (const x of [-1.9, 1.9]) {
      cyl(M, 0.95, 1.1, 1.2, 16, x, 1.2, -1.3, 'y', DARK, { ao: 0.4 });
      M.hull.push(fin(bake(new THREE.SphereGeometry(1.35, 18, 12), x, 2.95, -1.3), LIGHT));
      M.glow.push(gfin(bake(new THREE.TorusGeometry(1.37, 0.05, 6, 28), x, 2.95, -1.3, PI / 2, 0, 0), 0.9));
      cyl(M, 0.2, 0.2, 0.4, 10, x, 4.45, -1.3, 'y', MID);
      beam(M, [x, 1.0, -0.2], [x * 0.3, 1.0, 1.3], 0.12, MID);                       // pipes to the pump house
    }
    beam(M, [-1.9, 4.4, -1.3], [1.9, 4.4, -1.3], 0.1, DARK);
    cb(M, 3.0, 1.4, 1.8, 0, 1.3, 1.5, HULL, { c: 0.2, win: 1, ao: 0.4 });              // pump house
    cb(M, 3.1, 0.22, 1.9, 0, 2.1, 1.5, ACC, { c: 0.05 });
    for (const [x, z] of [[2.7, 0.9], [3.4, 0.9], [2.7, 2.3], [3.4, 2.3]]) beam(M, [x, 0.6, z], [3.05, 6.6, 1.6], 0.08, MID);   // derrick
    for (const y of [2.2, 3.8]) cb(M, 0.9, 0.08, 0.08, 3.05, y, 1.6, DARK, { c: 0.01 });
    cyl(M, 0.12, 0.12, 2.2, 8, 3.05, 7.6, 1.6, 'y', DARK);                             // flare stack
    gcyl(M, 0.2, 0.5, 3.05, 8.9, 1.6, 1, 10);
    greebTop(M, -3.4, 3.4, 0.4, 2.8, 0.6, 8, 0.35, MID, 0.5);
  },
  // turret bunker: chamfered casemate, ring mount (the head turns separately)
  turret(M) {
    const B = [[-2.4, 2.4, 1.0, -0.6, 0.8], [2.4, 2.4, 1.0, -0.6, 0.8]];
    L(M, B, HULL, { ao: 0.3 });
    cb(M, 5.3, 2.2, 5.3, 0, -1.25, 0, DARK, { c: 0.15 });
    cyl(M, 1.6, 1.8, 0.6, 20, 0, 1.3, 0, 'y', MID, { ao: 0.4 });
    cyl(M, 1.85, 1.85, 0.12, 20, 0, 1.0, 0, 'y', ACC);
    for (const s of [-1, 1]) cb(M, 1.4, 0.5, 0.5, -1.6, 1.25, s * 1.6, DARK, { c: 0.08 });
  },
  // turret head (pivot at its base, barrels along +X; the caller turns it to +Z)
  turretHead(M) {
    cb(M, 2.6, 1.0, 2.2, -0.2, 0.5, 0, LIGHT, { c: 0.3, ao: 0.3 });
    cb(M, 1.2, 0.5, 1.6, -0.6, 1.2, 0, MID, { c: 0.15 });
    canopy(M, -0.4, 1.45, 0.8, 0.25, 0.18);
    for (const z of [-0.45, 0.45]) {
      beam(M, [0.9, 0.55, z], [4.0, 0.55, z], 0.13, DARK);
      cyl(M, 0.2, 0.2, 0.5, 12, 2.4, 0.55, z, 'x', MID);
      cyl(M, 0.17, 0.17, 0.25, 12, 4.0, 0.55, z, 'x', MID);
    }
    cb(M, 0.8, 0.25, 2.3, -1.35, 0.3, 0, ACC, { c: 0.05 });
  },
};

/** Build a planet structure: { hull, glow } (merged geometries, hull with nvs). kind = building id or 'turretHead'. */
export function buildStructure(kind) {
  if (!STRUCT[kind]) return null;
  seed = 911 + kind.length * 37;
  PSCALE = 1.3;
  const M = { hull: [], glow: [], eng: [], nav: [] };
  STRUCT[kind](M);
  const out = { hull: mergeGeometries(M.hull, false), glow: M.glow.length ? mergeGeometries(M.glow, false) : null };
  for (const g of M.hull) g.dispose();
  for (const g of M.glow) g.dispose();
  return out;
}
