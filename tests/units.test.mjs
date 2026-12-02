// Tests for src/sim/units.js — run with: node tests/units.test.mjs
import assert from 'node:assert/strict';
import { spawnShip, stepUnits, issueOrder, formationOffsets } from '../src/sim/units.js';
import { SHIPS } from '../src/data.js';

const DT = 1 / 30;
let failed = 0;
const results = [];

function test(name, fn) {
  try { fn(); results.push(`ok   ${name}`); }
  catch (e) { failed++; results.push(`FAIL ${name}\n     ${e.message}`); }
}

function makeWorld() {
  const planets = [
    { id: 0, name: 'Alpha', type: 'terran', radius: 10, orbit: { r: 300, speed: 0.05, phase: 0, incl: 0 }, pos: { x: 300, y: 0, z: 0 }, owner: -1, home: false, slots: [], queue: [], defense: {}, capture: { by: -1, p: 0 }, rally: null, spin: 0 },
    { id: 1, name: 'Beta', type: 'ocean', radius: 8, orbit: { r: 150, speed: 0.02, phase: 2, incl: 0 }, pos: { x: 0, y: 0, z: 150 }, owner: -1, home: false, slots: [], queue: [], defense: {}, capture: { by: -1, p: 0 }, rally: null, spin: 0 },
  ];
  return {
    seed: 1, t: 0, speed: 1, difficulty: 'normal', diff: {}, alpha: 1,
    factions: [{ id: 0, name: 'A', player: true }, { id: 1, name: 'B', player: false }],
    planets, ships: [], shipsById: new Map(), nextId: 1, events: [],
    selection: { ships: new Set(), planetId: null }, outcome: null,
    stats: { shipsBuilt: 0, shipsLost: 0, kills: 0, planetsCaptured: 0, planetsLost: 0 },
  };
}

function run(w, steps) {
  for (let i = 0; i < steps; i++) { w.t += DT; stepUnits(w, DT); }
}

const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('spawnShip builds a full ship facing away from the sun', () => {
  const w = makeWorld();
  const s = spawnShip(w, 'fighter', 0, { x: 0, y: 0, z: -100 });
  assert.equal(s.type, 'fighter');
  assert.equal(s.owner, 0);
  assert.equal(s.hull, SHIPS.fighter.hull);
  assert.equal(s.shield, SHIPS.fighter.shield);
  assert.equal(s.order.type, 'idle');
  assert.deepEqual(s.form, { x: 0, y: 0, z: 0 });
  assert.ok(Math.abs(s.yaw - (-Math.PI / 2)) < 1e-9, 'yaw should point away from the sun');
  assert.notEqual(s.pos, s.ppos);
  assert.ok(w.shipsById.get(s.id) === s && w.ships.includes(s));
  assert.equal(w.events[w.events.length - 1].type, 'spawn');
  assert.ok(s.cd >= 0 && s.cd <= SHIPS.fighter.weapon.cooldown);
});

test('move order arrives within tolerance and then stays still (no jitter)', () => {
  const w = makeWorld();
  const s = spawnShip(w, 'fighter', 0, { x: 0, y: 0, z: 0 });
  const target = { x: 200, y: 0, z: 50 };
  issueOrder(w, [s.id], { type: 'move', point: target });
  let arrivedAt = -1;
  for (let i = 0; i < 30 * 60; i++) {
    w.t += DT; stepUnits(w, DT);
    if (s.order.type === 'idle') { arrivedAt = i; break; }
  }
  assert.ok(arrivedAt > 0, 'ship never arrived');
  assert.ok(dist2(s.pos, target) < 1.5, `final distance ${dist2(s.pos, target)} too large`);
  assert.ok(Math.hypot(s.vel.x, s.vel.z) < 0.5, 'ship should be nearly stopped');
  const before = { x: s.pos.x, z: s.pos.z };
  run(w, 90);
  const drift = Math.hypot(s.pos.x - before.x, s.pos.z - before.z);
  assert.ok(drift < 1e-3, `stopped ship drifted/jittered by ${drift}`);
});

test('stop order halts the ship at its current position', () => {
  const w = makeWorld();
  const s = spawnShip(w, 'interceptor', 0, { x: 0, y: 0, z: 0 });
  issueOrder(w, [s.id], { type: 'move', point: { x: 500, y: 0, z: 0 } });
  run(w, 60);
  issueOrder(w, [s.id], { type: 'stop' });
  run(w, 120);
  const before = { x: s.pos.x, z: s.pos.z };
  run(w, 30);
  assert.equal(s.order.type, 'idle');
  assert.ok(Math.hypot(s.pos.x - before.x, s.pos.z - before.z) < 1e-3);
});

test('moving ship never exceeds its max speed and turns at a bounded rate', () => {
  const w = makeWorld();
  const s = spawnShip(w, 'destroyer', 0, { x: 0, y: 0, z: 0 });
  s.yaw = Math.PI;   // facing away from the target
  issueOrder(w, [s.id], { type: 'move', point: { x: 400, y: 0, z: 0 } });
  let maxV = 0, maxTurn = 0, prevYaw = s.yaw;
  for (let i = 0; i < 30 * 40; i++) {
    w.t += DT; stepUnits(w, DT);
    maxV = Math.max(maxV, Math.hypot(s.vel.x, s.vel.z));
    let dy = Math.abs(((s.yaw - prevYaw) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
    maxTurn = Math.max(maxTurn, dy / DT);
    prevYaw = s.yaw;
  }
  assert.ok(maxV <= SHIPS.destroyer.speed + 0.5, `speed ${maxV} above max`);
  assert.ok(maxTurn <= SHIPS.destroyer.turn + 0.05, `turn rate ${maxTurn} above max`);
});

test('formationOffsets: spacing, y range, biggest ships central', () => {
  const types = ['destroyer', 'destroyer', 'cruiser', 'cruiser', 'interceptor', 'fighter', 'fighter', 'fighter', 'fighter', 'fighter'];
  const offs = formationOffsets(types);
  assert.equal(offs.length, types.length);
  for (let i = 0; i < offs.length; i++) {
    assert.ok(offs[i].y >= -6 && offs[i].y <= 6, 'y out of range');
    for (let j = i + 1; j < offs.length; j++) {
      const need = Math.max(4, (SHIPS[types[i]].size + SHIPS[types[j]].size) * 1.2);
      const d = Math.hypot(offs[i].x - offs[j].x, offs[i].z - offs[j].z);
      assert.ok(d >= need - 1e-3, `pair ${i},${j} at ${d} < ${need}`);
    }
  }
  const dest = offs.slice(0, 2).map((o) => Math.hypot(o.x, o.z));
  const fight = offs.slice(5).map((o) => Math.hypot(o.x, o.z));
  assert.ok(Math.min(...dest) < Math.max(...fight), 'destroyers should be closer to the centre');
  const nums = formationOffsets(5, 6);
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
    assert.ok(Math.hypot(nums[i].x - nums[j].x, nums[i].z - nums[j].z) >= 6 - 1e-3);
  }
});

test('group move keeps formation spacing and everyone arrives at point+form', () => {
  const w = makeWorld();
  const ids = [];
  for (let i = 0; i < 8; i++) ids.push(spawnShip(w, 'fighter', 0, { x: -40 + (i % 4) * 8, y: 0, z: (i >> 2) * 8 }).id);
  const big = spawnShip(w, 'cruiser', 0, { x: -40, y: 0, z: 30 }).id;
  ids.push(big);
  const point = { x: 0, y: 0, z: -350 };
  issueOrder(w, ids, { type: 'move', point });
  const ships = ids.map((id) => w.shipsById.get(id));
  const gs = Math.min(...ships.map((s) => SHIPS[s.type].speed));
  for (const s of ships) assert.equal(s.order.groupSpeed, gs);
  run(w, 30 * 40);
  let minPair = Infinity;
  for (let i = 0; i < ships.length; i++) for (let j = i + 1; j < ships.length; j++) {
    minPair = Math.min(minPair, dist2(ships[i].pos, ships[j].pos));
  }
  assert.ok(minPair > 3.5, `ships collided: min distance ${minPair}`);
  for (const s of ships) {
    assert.equal(s.order.type, 'idle', `ship ${s.id} did not arrive`);
    const goal = { x: point.x + s.form.x, z: point.z + s.form.z };
    assert.ok(dist2(s.pos, goal) < 3, `ship ${s.id} off its slot by ${dist2(s.pos, goal)}`);
  }
});

test('orbit around a moving planet keeps radius and planet-relative position', () => {
  const w = makeWorld();
  const p = w.planets[0];
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(spawnShip(w, 'fighter', 0, { x: 300 + 30, y: 0, z: i * 5 }).id);
  issueOrder(w, ids, { type: 'attackPlanet', planetId: 0 });
  const R = p.radius * 1.9 + 8;
  const errs = [];
  for (let i = 0; i < 30 * 60; i++) {
    w.t += DT;
    const a = p.orbit.phase + p.orbit.speed * w.t;
    p.pos.x = Math.cos(a) * p.orbit.r; p.pos.z = Math.sin(a) * p.orbit.r;
    stepUnits(w, DT);
    if (i > 30 * 40) for (const id of ids) errs.push(Math.abs(dist2(w.shipsById.get(id).pos, p.pos) - R));
  }
  const mean = errs.reduce((x, y) => x + y, 0) / errs.length;
  const max = Math.max(...errs);
  assert.ok(mean < 4, `mean orbit radius error ${mean}`);
  assert.ok(max < 12, `max orbit radius error ${max}`);
});

test('attack order closes to weapon range of the target and stays there', () => {
  const w = makeWorld();
  const a = spawnShip(w, 'cruiser', 0, { x: 0, y: 0, z: 0 });
  const b = spawnShip(w, 'fighter', 1, { x: 0, y: 0, z: -200 });
  issueOrder(w, [a.id], { type: 'attack', shipId: b.id });
  run(w, 30 * 60);
  const d = dist2(a.pos, b.pos);
  const R = 0.8 * SHIPS.cruiser.weapon.range;
  assert.ok(d < SHIPS.cruiser.weapon.range, `not in weapon range: ${d}`);
  assert.ok(Math.abs(d - R) < 25, `distance ${d} far from ${R}`);
});

test('ships never enter the sun or planets', () => {
  const w = makeWorld();
  const s = spawnShip(w, 'fighter', 0, { x: 100, y: 0, z: 5 });
  issueOrder(w, [s.id], { type: 'move', point: { x: -100, y: 0, z: 0 } });
  let minR = Infinity;
  for (let i = 0; i < 30 * 30; i++) {
    w.t += DT; stepUnits(w, DT);
    minR = Math.min(minR, Math.hypot(s.pos.x, s.pos.z));
  }
  assert.ok(minR >= 46.9, `entered sun: r=${minR}`);
  const t = w.planets[1];
  const q = spawnShip(w, 'fighter', 0, { x: t.pos.x, y: 0, z: t.pos.z - 30 });
  issueOrder(w, [q.id], { type: 'move', point: { x: t.pos.x, y: 0, z: t.pos.z + 30 } });
  let minP = Infinity;
  for (let i = 0; i < 30 * 15; i++) {
    w.t += DT; stepUnits(w, DT);
    minP = Math.min(minP, Math.hypot(q.pos.x - t.pos.x, q.pos.z - t.pos.z));
  }
  assert.ok(minP >= t.radius + 4 - 1e-6, `penetrated planet: ${minP}`);
});

test('two idle ships spawned on the same spot separate and then stay still', () => {
  const w = makeWorld();
  const a = spawnShip(w, 'fighter', 0, { x: 0, y: 0, z: -100 });
  const b = spawnShip(w, 'fighter', 0, { x: 0, y: 0, z: -100 });
  run(w, 30 * 5);
  assert.ok(dist2(a.pos, b.pos) >= 3.8, 'ships still overlap');
  const pa = { x: a.pos.x, z: a.pos.z };
  run(w, 60);
  assert.ok(Math.hypot(a.pos.x - pa.x, a.pos.z - pa.z) < 1e-3, 'idle ship keeps tugging');
});

test('performance: 600 ships under 2 ms per step', () => {
  const w = makeWorld();
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const types = Object.keys(SHIPS);
  const ids = [];
  for (let i = 0; i < 600; i++) {
    const a = rnd() * Math.PI * 2, r = 60 + rnd() * 260;
    const s = spawnShip(w, types[i % types.length], i % 4, { x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r });
    ids.push(s.id);
  }
  for (let g = 0; g < 4; g++) {
    const grp = ids.filter((_, i) => i % 4 === g);
    const mode = g % 3;
    if (mode === 0) issueOrder(w, grp, { type: 'move', point: { x: 0, y: 0, z: 0 } });
    else if (mode === 1) issueOrder(w, grp, { type: 'attackPlanet', planetId: g % 2 });
    // mode 2 stays idle
  }
  run(w, 30);   // warm-up
  const steps = 60;
  const t0 = process.hrtime.bigint();
  run(w, steps);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / steps;
  results.push(`     perf: ${ms.toFixed(3)} ms per step (600 ships)`);
  assert.ok(ms < 2, `600 ships took ${ms.toFixed(3)} ms per step`);
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) failed` : '\nall tests passed');
process.exitCode = failed ? 1 : 0;
