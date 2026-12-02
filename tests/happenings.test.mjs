// NOVARA 3D — research and system happenings (node tests/happenings.test.mjs)
import assert from 'node:assert/strict';
import { createWorld, step } from '../src/sim/world.js';
import { spawnShip } from '../src/sim/units.js';
import { orderResearch, techLevel, techMult } from '../src/sim/tech.js';

const results = [];
let failed = 0;
function test(name, fn) {
  try { fn(); results.push(`ok   ${name}`); } catch (e) { failed++; results.push(`FAIL ${name}\n     ${e.message}`); }
}
const run = (w, s) => { for (let t = 0; t < s; t += 1 / 30) step(w, 1 / 30); };

test('research: pays, takes time, then raises the level and upgrades the fleet hull', () => {
  const w = createWorld({ seed: 3 });
  const f = w.factions[0];
  f.res.metal = f.res.crystal = f.res.deut = 5000;
  const s = w.ships.find((x) => x.owner === 0);
  const h0 = s.hullMax;
  assert.equal(orderResearch(w, 0, 'armor').ok, true);
  assert.equal(orderResearch(w, 0, 'weapons').ok, false, 'one research at a time');
  run(w, 20);
  assert.equal(techLevel(w, 0, 'armor'), 0);
  run(w, 25);
  assert.equal(techLevel(w, 0, 'armor'), 1);
  assert.ok(Math.abs(s.hullMax - h0 * 1.15) < 1e-6);
  assert.ok(Math.abs(techMult(w, 0, 'hull') - 1.15) < 1e-9);
});

test('happenings: the first one comes after 4 min and something visible happens', () => {
  const w = createWorld({ seed: 5 });
  w.hap.nextT = 2;
  const before = w.ships.length;
  let seen = null;
  for (let t = 0; t < 4 && !seen; t += 1 / 30) {
    step(w, 1 / 30);
    const e = w.events.find((x) => x.type === 'happening' && x.phase === 'start');
    if (e) seen = e;
    w.events.length = 0;
  }
  assert.ok(seen, 'no happening started');
  if (seen.kind === 'raid' || seen.kind === 'mothership') assert.ok(w.ships.length > before);
  if (seen.kind === 'comet') assert.ok(w.hap.comet);
  if (seen.kind === 'storm') assert.ok(w.hap.stormUntil > w.t);
});

test('comet: burns the ships it touches', () => {
  const w = createWorld({ seed: 5 });
  w.hap.nextT = 1e9;
  w.hap.comet = { pos: { x: 0, y: 0, z: 600 }, vel: { x: 0, y: 0, z: 0 }, r: 36, life: 30, dropped: 3 };
  const s = spawnShip(w, 'cruiser', 1, { x: 0, y: 0, z: 600 });
  const h0 = s.hull;
  run(w, 1);
  assert.ok(s.hull < h0 - 50 || s.dead);
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) FAILED` : '\nall happenings tests passed');
process.exitCode = failed ? 1 : 0;
