// NOVARA 3D — crowd audit (dev): two big fleets meet and fight; measures how much the ships "bump into each other".
// node tools/crowd-sim.mjs [n per side] [seconds]
//  - overlap: share of nearby same-owner pairs whose DRAWN hulls overlap (models are drawn x RENDER.shipScale)
//  - snap: separation corrections (position jumps not explained by the ship's velocity), units per ship per second
//  - jerk: frames where a ship's heading flips more than 25° in one step (twitchy steering)
//  - rams: hostile collisions per minute
import { createWorld, step } from '../src/sim/world.js';
import { spawnShip, issueOrder } from '../src/sim/units.js';
import { SHIPS } from '../src/data.js';
import { RENDER } from '../src/config.js';

const N = Number(process.argv[2] || 60), SEC = Number(process.argv[3] || 60);
const w = createWorld({ seed: 5 });
w.ships.length = 0; w.shipsById.clear();
for (const f of w.factions) if (f.id) f.dormant = true;
const c = { x: 600, z: 0 };
const T = ['fighter', 'fighter', 'fighter', 'interceptor', 'interceptor', 'bomber', 'cruiser', 'frigate', 'destroyer'];
const A = [], B = [];
for (let i = 0; i < N; i++) {
  A.push(spawnShip(w, T[i % T.length], 0, { x: c.x - 160 + (i % 10) * 6, y: 0, z: c.z + Math.floor(i / 10) * 6 - 20 }).id);
  B.push(spawnShip(w, T[i % T.length], 1, { x: c.x + 160 - (i % 10) * 6, y: 0, z: c.z + Math.floor(i / 10) * 6 - 20 }).id);
}
for (const s of w.ships) s.bornT = -99;
issueOrder(w, A, { type: 'move', point: { x: c.x + 40, y: 0, z: c.z } });
issueOrder(w, B, { type: 'move', point: { x: c.x - 40, y: 0, z: c.z } });

const drawn = (s) => SHIPS[s.type].size * RENDER.shipScale * 0.55;   // visual hull radius (approx.)
let mixN = 0, mixD = 0, capGap = 0, capN = 0, big = 0, ovN = 0, ovD = 0, snap = 0, snapN = 0, jerk = 0, jerkN = 0, rams = 0, kills = 0;
const prev = new Map();
const steps = SEC * 30;
for (let k = 0; k < steps; k++) {
  for (const s of w.ships) if (!s.dead) { const q = prev.get(s.id); prev.set(s.id, { x: s.pos.x, z: s.pos.z, yaw: s.yaw, dx: q ? s.pos.x - q.x : 0, dz: q ? s.pos.z - q.z : 0, ok: !!q }); }
  step(w, 1 / 30);
  for (const e of w.events) { if (e.type === 'collide') rams++; if (e.type === 'kill') kills++; }
  w.events.length = 0;
  for (const s of w.ships) {
    if (s.dead) continue;
    const p = prev.get(s.id);
    if (!p) continue;
    const ex = p.x + s.vel.x / 30, ez = p.z + s.vel.z / 30;
    const sj = Math.hypot(s.pos.x - ex, s.pos.z - ez); snap += sj; snapN++;
    // a bump = a sudden change of the per-frame motion (second difference), what the eye reads as a knock
    if (p.ok && Math.hypot((s.pos.x - p.x) - p.dx, (s.pos.z - p.z) - p.dz) > 0.35) big++;
    let dy = Math.abs(s.yaw - p.yaw); if (dy > Math.PI) dy = 2 * Math.PI - dy;
    if (dy > 0.44) jerk++;
    jerkN++;
  }
  if (k % 6 === 0) {
    const live = w.ships.filter((s) => !s.dead);
    // mixing: ships with an enemy hull within 18 units; capital line: nearest enemy distance / own range
    if (k > 30 * 8) for (const a of live) {
      let nd = Infinity;
      for (const b of live) if (b.owner !== a.owner) nd = Math.min(nd, Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z));
      if (nd === Infinity) continue;
      mixD++; if (nd < 18) mixN++;
      if (SHIPS[a.type].size >= 3.4) { capGap += nd / SHIPS[a.type].weapon.range; capN++; }
    }
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      if (a.owner !== b.owner) continue;
      const d = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z), r = drawn(a) + drawn(b);
      if (d > r * 3) continue;
      ovD++; if (d < r) ovN++;
    }
  }
}
console.log(`crowd audit: ${N} vs ${N}, ${SEC}s`);
console.log(`  overlap (drawn hulls, nearby same-side pairs): ${(100 * ovN / Math.max(1, ovD)).toFixed(1)} %`);
console.log(`  separation snaps: ${(snap / Math.max(1, snapN) * 30).toFixed(2)} units/ship/s`);
console.log(`  bumps (motion changes > 0.35 unit/frame): ${(1000 * big / Math.max(1, snapN)).toFixed(2)} per 1000 ship-steps`);
console.log(`  heading jerks (>25° in one step): ${(1000 * jerk / Math.max(1, jerkN)).toFixed(2)} per 1000 ship-steps`);
console.log(`  mixing (an enemy within 18 units): ${(100 * mixN / Math.max(1, mixD)).toFixed(1)} %   capital ships: nearest enemy at ${(capGap / Math.max(1, capN)).toFixed(2)} x their range`);
console.log(`  hostile rams: ${(rams / (SEC / 60)).toFixed(1)} / min, kills ${kills}`);
