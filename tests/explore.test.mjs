// NOVARA 3D — exploration: solid asteroids and relics (node tests/explore.test.mjs)
import assert from 'node:assert/strict';
import { createWorld, step } from '../src/sim/world.js';
import { spawnShip } from '../src/sim/units.js';

const results = [];
let failed = 0;
function test(name, fn) {
  try { fn(); results.push(`ok   ${name}`); } catch (e) { failed++; results.push(`FAIL ${name}\n     ${e.message}`); }
}
const run = (w, s) => { for (let t = 0; t < s; t += 1 / 30) step(w, 1 / 30); };

test('the world has belt rocks and a few relics', () => {
  const w = createWorld({ seed: 7 });
  assert.ok(w.rocks.length >= 20);
  assert.ok(w.relics.length >= 4);
  for (const r of w.relics) for (const p of w.planets) assert.ok(Math.hypot(p.pos.x - r.pos.x, p.pos.z - r.pos.z) > p.radius * 2);
});

test('a ship cannot sit inside an asteroid', () => {
  const w = createWorld({ seed: 7 });
  const k = w.rocks[0];
  const s = spawnShip(w, 'cruiser', 0, { x: k.x, y: k.y, z: k.z });
  run(w, 0.2);
  const d = Math.hypot(s.pos.x - k.x, s.pos.z - k.z);
  assert.ok(d >= k.r, `inside: ${d.toFixed(1)} < ${k.r.toFixed(1)}`);
});

test('the first ship near a relic collects it (cache gives resources)', () => {
  const w = createWorld({ seed: 7 });
  const rel = w.relics.find((r) => r.type === 'cache');
  const m0 = w.factions[0].res.metal;
  spawnShip(w, 'fighter', 0, { x: rel.pos.x + 3, y: 0, z: rel.pos.z });
  run(w, 0.1);
  assert.ok(!w.relics.includes(rel), 'relic still there');
  assert.ok(w.factions[0].res.metal > m0 + 200);
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) FAILED` : '\nall explore tests passed');
process.exitCode = failed ? 1 : 0;
