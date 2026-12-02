// NOVARA 3D — ship showroom (lead). Same scene/lighting as the game, fixed camera shots for critic renders.
// URL: tools/ships.html?shot=hero|lineup|fleet|<shipType>&f=<faction 0-3>&yaw=<deg>&pitch=<deg>&d=<dist mult>
// window.SR.shot(name, opts) switches shots; window.SR.ready is true after the first frames.
import { createScene } from '../src/render/scene.js';
import { createShipViews } from '../src/render/ships.js';
import { createWorld } from '../src/sim/world.js';
import { spawnShip } from '../src/sim/units.js';
import { RENDER, FEATURES } from '../src/config.js';

const q0 = new URLSearchParams(location.search);
if (q0.get('sh') === '0') FEATURES.shipShadows = false;   // A/B: ?sh=0 no sun shadows, ?ao=0 no baked AO
if (q0.get('ao') === '0') FEATURES.shipAO = false;
if (q0.has('dbg')) RENDER.hullDebug = Number(q0.get('dbg'));
const container = document.getElementById('viewport');
const ctx = createScene(container);
const { camera } = ctx;
const world = createWorld({ seed: 11 });
world.ships.length = 0; world.shipsById.clear(); world.planets.length = 0;
world.alpha = 1; world.t = 10;
const views = createShipViews(ctx, world);
const LEN = { fighter: 5.5, interceptor: 5.8, bomber: 9, cruiser: 19, frigate: 14.5, destroyer: 38, dreadnought: 72 };   // model length (units), refined by shot fit

const q = new URLSearchParams(location.search);
const ORIGIN = { x: 600, y: 0, z: 0 };   // away from the sun, sun-lit

function clear() { world.ships.length = 0; world.shipsById.clear(); }
function put(type, owner, dx, dz, yaw = 0, dy = 0) {
  const s = spawnShip(world, type, owner, { x: ORIGIN.x + dx, y: dy, z: ORIGIN.z + dz });
  s.yaw = yaw; s.bornT = -100; s.vel = { x: Math.cos(yaw) * 6, y: 0, z: Math.sin(yaw) * 6 };
  return s;
}
function look(cx, cy, cz, yawDeg, pitchDeg, dist) {
  const yw = (yawDeg * Math.PI) / 180, pt = (pitchDeg * Math.PI) / 180;
  camera.position.set(cx + Math.cos(yw) * Math.cos(pt) * dist, cy + Math.sin(pt) * dist, cz + Math.sin(yw) * Math.cos(pt) * dist);
  camera.lookAt(cx, cy, cz);
  camera.updateMatrixWorld();
}

const SHOTS = {
  // the hero: one capital ship, 3/4 front, 40° above, filling ~70 % of the frame
  hero(o) {
    clear(); const type = o.type || 'destroyer';
    put(type, o.f, 0, 0, ((o.sy ?? 120) * Math.PI) / 180);   // sy = ship heading (deg), sun lies along -X
    const L = LEN[type] * RENDER.shipScale;
    look(ORIGIN.x, 0, ORIGIN.z, o.yaw ?? 70, o.pitch ?? 38, L * 1.05 * (o.d ?? 1));
  },
  // the four classes side by side for one faction
  lineup(o) {
    clear(); const S = RENDER.shipScale;
    put('destroyer', o.f, 0, 0, 0);
    put('cruiser', o.f, -10 * S, 30 * S, 0);
    put('interceptor', o.f, 8 * S, 44 * S, 0);
    put('fighter', o.f, -4 * S, 52 * S, 0);
    look(ORIGIN.x, 0, ORIGIN.z + 26 * S, o.yaw ?? 60, o.pitch ?? 35, 80 * S * (o.d ?? 1));
  },
  // the three classes added 2026-12-02 (bomber, frigate, dreadnought) side by side
  newclasses(o) {
    clear(); const S = RENDER.shipScale;
    put('dreadnought', o.f, 0, 0, 0);
    put('frigate', o.f, 20 * S, 42 * S, 0);
    put('bomber', o.f, 34 * S, 58 * S, 0);
    look(ORIGIN.x + 10 * S, 0, ORIGIN.z + 28 * S, o.yaw ?? 55, o.pitch ?? 32, 120 * S * (o.d ?? 1));
  },
  // mixed fleet in formation, game-like distance
  fleet(o) {
    clear(); const S = RENDER.shipScale;
    put('destroyer', o.f, 0, 0, 0);
    for (const s of [-1, 1]) put('cruiser', o.f, -14 * S, 22 * S * s, 0);
    for (let i = 0; i < 6; i++) put('interceptor', o.f, 18 * S + (i % 3) * 7 * S, (i < 3 ? -1 : 1) * (14 + (i % 3) * 5) * S, 0, (i % 2) * 3);
    for (let i = 0; i < 10; i++) put('fighter', o.f, 30 * S + (i % 5) * 6 * S, ((i % 5) - 2) * 7 * S + (i < 5 ? -4 : 4) * S, 0, (i % 3) * 2);
    look(ORIGIN.x + 10 * S, 0, ORIGIN.z, o.yaw ?? 40, o.pitch ?? 30, 95 * S * (o.d ?? 1));
  },
};
for (const t of Object.keys(LEN)) {
  SHOTS[t] = (o) => SHOTS.hero({ ...o, type: t });
}

let cur = null;
function shot(name, opts = {}) {
  const o = { f: 0, ...opts };
  (SHOTS[name] || SHOTS.hero)(o);
  cur = name;
  document.getElementById('lbl').textContent = `${name} · faction ${o.f}`;
  for (let i = 0; i < 3; i++) { views.update(world, 1 / 60); ctx.render(1 / 60); }
}
const num = (k) => (q.has(k) ? Number(q.get(k)) : undefined);
shot(q.get('shot') || 'hero', { f: Number(q.get('f') || 0), yaw: num('yaw'), pitch: num('pitch'), d: num('d'), sy: num('sy') });

window.addEventListener('resize', () => { ctx.resize(); shot(cur); });
function frame() {
  requestAnimationFrame(frame);
  views.update(world, 1 / 60);
  ctx.render(1 / 60);
}
requestAnimationFrame(frame);
/** Render a shot at w x h and save it as tools/shots/<file> (via the dev server). */
async function save(file, name, opts = {}, w = 1600, h = 900) {
  const r = ctx.renderer, canvas = r.domElement;
  const ow = container.clientWidth, oh = container.clientHeight;
  container.style.width = w + 'px'; container.style.height = h + 'px';
  r.setPixelRatio(1); ctx.resize();
  shot(name, opts);
  for (let i = 0; i < 4; i++) { views.update(world, 1 / 60); ctx.render(1 / 60); }
  const data = canvas.toDataURL(file.endsWith('.png') ? 'image/png' : 'image/jpeg', 0.9);
  container.style.width = ''; container.style.height = '';
  ctx.resize(); shot(cur);
  const res = await fetch('/__shot/' + file, { method: 'POST', body: data });
  return res.status + ' ' + Math.round(data.length / 1024) + 'KB';
}
window.SR = { shot, save, ctx, world, views, ready: true, render() { views.update(world, 1 / 60); ctx.render(1 / 60); } };
