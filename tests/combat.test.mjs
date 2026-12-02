// Tests for src/sim/combat.js — run with: node tests/combat.test.mjs
// Hand-built world (no dependency on other sim modules). Ships do not move unless a test moves them.
import assert from 'node:assert/strict';
import { stepCombat, shipPower, planetThreat, isPlanetCapturableBy } from '../src/sim/combat.js';
import { SHIPS } from '../src/data.js';
import { COMBAT } from '../src/config.js';

const DT = 1 / 30;
let nid = 1;

function makeWorld() {
  return {
    t: 0, speed: 1,
    factions: [0, 1, 2, 3].map((id) => ({ id, name: `Faction${id}`, alive: true, player: id === 0 })),
    planets: [], ships: [], shipsById: new Map(), nextId: 1000,
    events: [], selection: { ships: new Set(), planetId: null }, outcome: null,
    stats: { shipsBuilt: 0, shipsLost: 0, kills: 0, planetsCaptured: 0, planetsLost: 0 },
  };
}

function addShip(w, type, owner, x, z, order = { type: 'idle' }, y = 0) {
  const d = SHIPS[type];
  const s = {
    id: nid++, type, owner, pos: { x, y, z }, ppos: { x, y, z }, vel: { x: 0, y: 0, z: 0 }, yaw: 0,
    hull: d.hull, hullMax: d.hull, shield: d.shield, shieldMax: d.shield, lastHitT: -1e9,
    order, targetId: null, targetPlanetId: null, cd: 0, form: { x: 0, y: 0, z: 0 }, dead: false, bornT: 0,
  };
  w.ships.push(s);
  w.shipsById.set(s.id, s);
  return s;
}

function addPlanet(w, o = {}) {
  const id = w.planets.length;
  const turretHp = o.turretHp ?? 0;
  const p = {
    id, name: `P${id}`, type: 'terran', radius: o.radius ?? 8,
    orbit: { r: 300, speed: 0, phase: 0, incl: 0 },
    pos: { x: o.x ?? 0, y: 0, z: o.z ?? 0 },
    owner: o.owner ?? -1, home: false, slots: [], queue: [],
    defense: {
      turretHp, turretHpMax: o.turretHpMax ?? turretHp, dome: o.dome ?? 0, domeMax: o.dome ?? 0,
      dps: o.dps ?? 0, range: o.range ?? 0,
    },
    capture: { by: -1, p: 0 }, rally: null, spin: 0,
  };
  w.planets.push(p);
  return p;
}

/** One sim step: advance time, run combat, drop dead ships (as world.step does). */
function step(w) {
  w.t += DT;
  stepCombat(w, DT);
  w.ships = w.ships.filter((s) => {
    if (s.dead) { w.shipsById.delete(s.id); return false; }
    return true;
  });
}

function alive(w, owner) { return w.ships.filter((s) => !s.dead && s.owner === owner).length; }

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('20 fighters beat 5 fighters', () => {
  const w = makeWorld();
  for (let i = 0; i < 20; i++) addShip(w, 'fighter', 0, (i % 5) * 4, Math.floor(i / 5) * 4 - 6);
  for (let i = 0; i < 5; i++) addShip(w, 'fighter', 1, 30 + (i % 5) * 3, i * 3 - 6);
  let n = 0;
  while (n < 3000 && alive(w, 0) > 0 && alive(w, 1) > 0) { step(w); n++; }
  assert.equal(alive(w, 1), 0, 'the 5 fighters should all be dead');
  assert.ok(alive(w, 0) >= 10, `the 20 fighters should keep most of their fleet, got ${alive(w, 0)}`);
  assert.equal(w.stats.kills, 5);
  assert.equal(w.stats.shipsLost, 20 - alive(w, 0));
});

test('vs multipliers apply (interceptor vs fighter x2.2, fighter vs planet x0.6)', () => {
  const w = makeWorld();
  const inter = addShip(w, 'interceptor', 0, 0, 0);
  const fighter = addShip(w, 'fighter', 1, 30, 0);
  // Fighter has 15 shield: 9 * 2.2 = 19.8 damage -> shield 0, hull 70 - 4.8.
  step(w);
  assert.equal(fighter.shield, 0);
  assert.ok(Math.abs(fighter.hull - 65.2) < 1e-6, `hull ${fighter.hull}`);
  assert.ok(inter.hull < inter.hullMax + 1e-9);

  const w2 = makeWorld();
  const f2 = addShip(w2, 'fighter', 0, 26, 0, { type: 'attackPlanet', planetId: 0 });
  const p = addPlanet(w2, { owner: 1, turretHp: 100, radius: 8 });
  step(w2);
  assert.ok(Math.abs(p.defense.turretHp - (100 - 7 * 0.6)) < 1e-6, `turretHp ${p.defense.turretHp}`);
  assert.equal(f2.order.type, 'attackPlanet');
});

test('shields absorb first, then hull; shields regen after the delay', () => {
  const w = makeWorld();
  addShip(w, 'fighter', 0, 0, 0);            // shooter, 7 dmg per 0.55 s
  const target = addShip(w, 'fighter', 1, 30, 0);
  target.shield = 3;
  step(w);                                  // 7 dmg: 3 absorbed, 4 to hull
  assert.equal(target.shield, 0);
  assert.ok(Math.abs(target.hull - 66) < 1e-6, `hull ${target.hull}`);
  assert.equal(target.lastHitT, w.t);

  // Regen: no regen inside the delay, then ~8 %/s of max.
  const w2 = makeWorld();
  const idle = addShip(w2, 'fighter', 1, 500, 500);
  idle.shield = 5;
  idle.lastHitT = w2.t;
  for (let i = 0; i < 30; i++) step(w2);
  assert.equal(idle.shield, 5, 'no regen before the delay');
  w2.t += COMBAT.shieldRegenDelay;
  idle.lastHitT = w2.t - COMBAT.shieldRegenDelay;
  for (let i = 0; i < 30; i++) step(w2);
  const expected = 5 + SHIPS.fighter.shield * COMBAT.shieldRegenRate * 1.0;
  assert.ok(Math.abs(idle.shield - expected) < 0.2, `shield ${idle.shield} expected ~${expected}`);
});

test('planet turret kills an approaching fighter before it reaches the planet', () => {
  const w = makeWorld();
  // dps 60 = three turret levels: 30 dmg per 0.5 s, so the fighter (85 effective HP) dies in ~1.5 s.
  addPlanet(w, { owner: 1, turretHp: 450, dps: 60, range: 85, radius: 8 });
  const f = addShip(w, 'fighter', 0, 400, 0, { type: 'move', point: { x: 0, y: 0, z: 0 } });
  let n = 0;
  while (!f.dead && n < 3000) {
    // Move the fighter toward the planet at its speed; combat is what is under test.
    const dx = -f.pos.x, dz = -f.pos.z, L = Math.hypot(dx, dz) || 1;
    f.ppos = { ...f.pos };
    f.pos.x += (dx / L) * SHIPS.fighter.speed * DT;
    f.pos.z += (dz / L) * SHIPS.fighter.speed * DT;
    step(w);
    n++;
  }
  assert.ok(f.dead, 'fighter should die');
  assert.ok(f.pos.x > 0, `fighter should die before reaching the planet centre, x=${f.pos.x}`);
  assert.ok(w.events.some((e) => e.type === 'fire' && e.weapon === 'turret'), 'turret fire events emitted');
  assert.equal(w.stats.kills, 0, 'a kill by a faction-1 planet is not a player kill');
  assert.equal(w.stats.shipsLost, 1);
});

test('capture of an undefended neutral planet takes about captureTime', () => {
  const w = makeWorld();
  const p = addPlanet(w, { owner: -1, radius: 8, turretHp: 0 });
  addShip(w, 'fighter', 0, 30, 0);
  const steps24 = Math.round(24 / DT);
  for (let i = 0; i < steps24; i++) step(w);
  assert.equal(p.owner, -1, 'not captured after 24 s');
  assert.ok(p.capture.p > 0.9, `progress ${p.capture.p}`);
  for (let i = 0; i < Math.round(2.5 / DT); i++) step(w);
  assert.equal(p.owner, 0, 'captured after ~25 s');
  assert.equal(w.stats.planetsCaptured, 1);
  assert.deepEqual(p.capture, { by: -1, p: 0 });
  assert.ok(w.events.some((e) => e.type === 'captured' && e.owner === 0 && e.prev === -1));
  assert.ok(w.events.some((e) => e.type === 'notify' && e.kind === 'good' && /capturée/.test(e.text)));
});

test('capture is blocked when another faction is present (contested)', () => {
  const w = makeWorld();
  const p = addPlanet(w, { owner: -1, radius: 8, turretHp: 0 });
  addShip(w, 'fighter', 0, 30, 0);
  // Blocker of faction 1 out of weapon range (60 > 48) that never fires and never dies.
  const blocker = addShip(w, 'fighter', 1, -30, 0);
  blocker.cd = Infinity;
  blocker.hull = blocker.shield = 1e9;
  blocker.hullMax = blocker.shieldMax = 1e9;
  for (let i = 0; i < Math.round(60 / DT); i++) step(w);
  assert.equal(p.owner, -1, 'contested planet must not be captured');
  assert.equal(p.capture.p, 0);
  assert.equal(w.stats.planetsCaptured, 0);
});

test('faction elimination sets outcome when AIs are gone', () => {
  const w = makeWorld();
  // Player keeps home planet 0. Faction 1 owns planet 1 only; factions 2 and 3 own nothing.
  addPlanet(w, { owner: 0, x: 1000, z: 0, turretHp: 0 });
  const target = addPlanet(w, { owner: 1, radius: 8, turretHp: 0 });
  addShip(w, 'fighter', 0, target.pos.x + 30, 0);
  let n = 0;
  while (!w.outcome && n < 2000) { step(w); n++; }
  assert.ok(w.outcome, 'outcome should be set');
  assert.equal(w.outcome.winner, 0);
  assert.equal(w.factions[1].alive, false);
  assert.equal(w.factions[2].alive, false);
  assert.equal(w.factions[3].alive, false);
  assert.ok(w.events.some((e) => e.type === 'notify' && /anéanti/.test(e.text)));
});

test('player loses when it owns no planet, even with ships left', () => {
  const w = makeWorld();
  addPlanet(w, { owner: 1, x: 300, z: 0 });
  addShip(w, 'fighter', 0, 0, 0);
  addShip(w, 'fighter', 1, 0, 300);
  step(w);
  assert.deepEqual(w.outcome && { winner: w.outcome.winner }, { winner: -1 });
});

test('shipPower and planetThreat are sane', () => {
  const w = makeWorld();
  const f = addShip(w, 'fighter', 1, 0, 0);
  const c = addShip(w, 'cruiser', 1, 0, 0);
  assert.ok(shipPower(f) > 0);
  assert.ok(shipPower(c) > shipPower(f), 'cruiser stronger than fighter');
  assert.equal(shipPower(null), 0);
  const p = addPlanet(w, { owner: 0, x: 50, z: 0 });
  assert.ok(planetThreat(w, p, 0) > 0, 'enemy ships near the planet threaten it');
  assert.equal(planetThreat(w, p, 1), 0, 'a faction does not threaten itself');
  const w2 = makeWorld();
  const p2 = addPlanet(w2, { owner: 0, x: 50, z: 0 });
  assert.equal(isPlanetCapturableBy(w2, p2, 1), true, 'empty undefended planet is capturable');
  addShip(w2, 'fighter', 0, 50, 0);
  assert.equal(isPlanetCapturableBy(w2, p2, 1), false, 'owner ship in orbit blocks capture');
});

test('performance: 600 ships at 30 Hz under 3 ms per step', () => {
  const run = (spread) => {
    const w = makeWorld();
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 600; i++) {
      const s = addShip(w, ['fighter', 'interceptor', 'cruiser', 'destroyer'][i % 4], i % 4, (rnd() * 2 - 1) * spread, (rnd() * 2 - 1) * spread);
      // Tanky so the battle keeps going for the whole measurement.
      s.hull = s.hullMax = 1e9;
      s.shield = s.shieldMax = 1e9;
    }
    for (let i = 0; i < 12; i++) {
      addPlanet(w, { owner: i % 4 - 1, x: (rnd() * 2 - 1) * spread, z: (rnd() * 2 - 1) * spread, turretHp: 450, dps: 14, range: 85 });
    }
    return w;
  };
  for (const spread of [400, 60]) {
    const w = run(spread);
    for (let i = 0; i < 30; i++) { w.events.length = 0; step(w); }
    let total = 0;
    const N = 90;
    for (let i = 0; i < N; i++) {
      w.events.length = 0;
      const t0 = performance.now();
      step(w);
      total += performance.now() - t0;
    }
    const avg = total / N;
    console.log(`  perf spread=${spread}: ${avg.toFixed(3)} ms/step`);
    assert.ok(avg < 3, `average ${avg.toFixed(2)} ms per step (spread ${spread})`);
  }
});

let failures = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log(`ok   - ${t.name}`);
  } catch (e) {
    failures++;
    console.log(`FAIL - ${t.name}\n       ${e.message}`);
  }
}
console.log(failures ? `${failures} failing` : `all ${tests.length} tests passed`);
process.exitCode = failures ? 1 : 0;
