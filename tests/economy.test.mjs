// Tests for src/sim/economy.js. Run: node tests/economy.test.mjs
import assert from 'node:assert/strict';
import { register } from 'node:module';

// Redirects missing units/combat/ai modules to tests/stubs (no-op when the real files exist).
register('./stubs/hooks.mjs', import.meta.url);

const { createWorld, step } = await import('../src/sim/world.js');
const E = await import('../src/sim/economy.js');
const { ECON } = await import('../src/config.js');
const { BUILDINGS, PLANET_TYPES } = await import('../src/data.js');

function setup() {
  const w = createWorld({ seed: 12345, difficulty: 'normal' });
  const f = w.factions[0];
  const p = w.planets.find((q) => q.owner === 0 && q.home);
  // fixture = original home layout these tests were written for (lead later gave homes turret lvl 2 + a dome)
  p.slots[3] = { b: 'turret', lvl: 1 };
  if (p.slots[4]) p.slots[4] = { b: null, lvl: 0 };
  E.refreshDefense(w, p, true);
  f.res = { metal: 1e6, crystal: 1e6, deut: 1e6 };
  return { w, f, p };
}
const freeSlot = (p) => p.slots.findIndex((s) => !s.b);

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('income accrues from buildings and base income', () => {
  const { w, f, p } = setup();
  const bonus = PLANET_TYPES[p.type].bonus;
  // home: metalMine lvl 2, crystalMine lvl 1
  const expMetal = 2.2 * 2 * Math.pow(1.18, 1) * (bonus.metal || 1) + ECON.baseIncome.metal;
  const expCrystal = BUILDINGS.crystalMine.income.crystal * 1 * (bonus.crystal || 1) + ECON.baseIncome.crystal;
  const before = { ...f.res };
  E.stepEconomy(w, 2);
  assert.ok(Math.abs(f.income.metal - expMetal) < 1e-9, `income.metal ${f.income.metal} != ${expMetal}`);
  assert.ok(Math.abs(f.income.crystal - expCrystal) < 1e-9);
  assert.ok(Math.abs(f.res.metal - before.metal - 2 * expMetal) < 1e-6);
  assert.ok(Math.abs(f.res.crystal - before.crystal - 2 * expCrystal) < 1e-6);
});

test('planetIncome is zero for neutral planets and scales AI income', () => {
  const { w } = setup();
  const neutral = w.planets.find((q) => q.owner === -1);
  assert.deepEqual(E.planetIncome(w, neutral), { metal: 0, crystal: 0, deut: 0 });
  const aiHome = w.planets.find((q) => q.owner === 1 && q.home);
  const base = E.planetIncome(w, aiHome).metal;
  w.diff = { ...w.diff, aiIncome: 2 };
  assert.ok(Math.abs(E.planetIncome(w, aiHome).metal - 2 * base) < 1e-9);
});

test('cost and time formulas', () => {
  assert.deepEqual(E.buildingCost('metalMine', 1), { metal: 60, crystal: 20, deut: 0 });
  assert.equal(E.buildingCost('metalMine', 2).metal, 99);
  assert.ok(Math.abs(E.buildingTime('metalMine', 2) - 8 * 1.45) < 1e-9);
});

test('orderBuild pays, queues, then completes with event and notify', () => {
  const { w, f, p } = setup();
  const slot = freeSlot(p);
  const cost = E.buildingCost('deutRig', 1);
  const before = { ...f.res };
  const r = E.orderBuild(w, p.id, slot, 'deutRig');
  assert.deepEqual(r, { ok: true, error: null });
  assert.equal(p.queue.length, 1);
  for (const k of ['metal', 'crystal', 'deut']) assert.equal(f.res[k], before[k] - cost[k]);

  E.stepEconomy(w, 5);
  assert.equal(p.queue.length, 1);
  assert.ok(Math.abs(p.queue[0].t - (12 - 5)) < 1e-9);
  assert.equal(p.slots[slot].b, null);

  E.stepEconomy(w, 7.5);
  assert.equal(p.queue.length, 0);
  assert.deepEqual({ b: p.slots[slot].b, lvl: p.slots[slot].lvl }, { b: 'deutRig', lvl: 1 });
  assert.ok(w.events.some((e) => e.type === 'built' && e.b === 'deutRig' && e.planetId === p.id));
  const name = BUILDINGS.deutRig.name;
  assert.ok(w.events.some((e) => e.type === 'notify' && e.text === `${name} niv. 1 terminé — ${p.name}` && e.kind === 'good'));
});

test('upgrade accounts for queued levels, occupied slot rules, max level', () => {
  const { w, p } = setup();
  assert.deepEqual(E.orderBuild(w, p.id, 0), { ok: true, error: null });
  assert.equal(p.queue.at(-1).toLvl, 3);
  assert.equal(E.orderBuild(w, p.id, 0, 'metalMine').ok, true);
  assert.equal(p.queue.at(-1).toLvl, 4);
  assert.equal(E.orderBuild(w, p.id, 0, 'crystalMine').error, 'Emplacement occupé');
  E.stepEconomy(w, 60);
  assert.equal(p.slots[0].lvl, 4);
  assert.equal(p.queue.length, 0);
  p.slots[0].lvl = ECON.maxLevel;
  assert.equal(E.orderBuild(w, p.id, 0).error, 'Niveau maximum atteint');
});

test('max:1 buildings: shipyard already present, shieldDome only once even when queued', () => {
  const { w, p } = setup();
  const [a, b] = p.slots.map((s, i) => i).filter((i) => !p.slots[i].b);
  assert.equal(E.orderBuild(w, p.id, a, 'shipyard').error, 'Déjà construit sur cette planète');
  assert.equal(E.orderBuild(w, p.id, a, 'shieldDome').ok, true);
  assert.equal(E.orderBuild(w, p.id, b, 'shieldDome').error, 'Déjà construit sur cette planète');
  const ids = E.slotActions(w, p, b).map((x) => x.b);
  assert.ok(!ids.includes('shieldDome'));
  assert.ok(!ids.includes('shipyard'));
});

test('orderBuild rejects neutral planets and unknown buildings', () => {
  const { w } = setup();
  const neutral = w.planets.find((q) => q.owner === -1);
  assert.equal(E.orderBuild(w, neutral.id, 0, 'metalMine').ok, false);
  const { w: w2, p } = setup();
  assert.equal(E.orderBuild(w2, p.id, freeSlot(p), 'nope').error, 'Bâtiment inconnu');
});

test('orderShip requires shipyard level, pays per ship, clamps to queue room', () => {
  const { w, f, p } = setup();
  assert.equal(E.orderShip(w, p.id, 'interceptor', 1).error, 'Chantier orbital requis (niv. 2)');
  assert.deepEqual(E.availableShips(p), ['fighter']);

  const before = f.res.metal;
  const r = E.orderShip(w, p.id, 'fighter', 3);
  assert.equal(r.ok, true);
  assert.equal(r.queued, 3);
  assert.equal(f.res.metal, before - 3 * 45);

  const mine = () => w.ships.filter((s) => s.owner === 0).length;
  const n0 = mine();
  E.stepEconomy(w, 19);
  assert.equal(p.queue.length, 0);
  assert.equal(mine(), n0 + 3);
  assert.equal(w.stats.shipsBuilt, 3);
  assert.equal(w.events.filter((e) => e.type === 'notify' && e.text.startsWith('Production terminée')).length, 1);
  const last = w.ships[w.ships.length - 1];
  assert.equal(last.order.type, 'defend');

  p.rally = { x: 1, y: 0, z: 2 };
  E.orderShip(w, p.id, 'fighter', 1);
  E.stepEconomy(w, 7);
  const rallied = w.ships[w.ships.length - 1];
  assert.equal(rallied.order.type, 'move'); // real units.js adds groupSpeed/gid to orders
  assert.deepEqual({ ...rallied.order.point }, { x: 1, y: 0, z: 2 });
  p.rally = null;

  const { w: w2, p: p2 } = setup();
  const q = E.orderShip(w2, p2.id, 'fighter', 99);
  assert.equal(q.queued, ECON.maxQueue);
  assert.equal(E.orderShip(w2, p2.id, 'fighter', 1).error, 'File pleine');
});

test('cancelQueue refunds and cascades later builds on the same slot', () => {
  const { w, f, p } = setup();
  const before = { ...f.res };
  E.orderBuild(w, p.id, freeSlot(p), 'metalMine');
  E.orderShip(w, p.id, 'fighter', 1);
  const r = E.cancelQueue(w, p.id, 0);
  assert.equal(r.ok, true);
  assert.equal(r.refund.metal, 60);
  assert.equal(p.queue.length, 1);
  assert.equal(f.res.metal, before.metal - 45);
  E.cancelQueue(w, p.id, 0);
  assert.equal(p.queue.length, 0);
  assert.deepEqual(f.res, before);

  E.orderBuild(w, p.id, 0);            // upgrade 0 -> 3
  E.orderBuild(w, p.id, 0);            // upgrade 3 -> 4
  E.cancelQueue(w, p.id, 0);
  assert.equal(p.queue.length, 0);
  assert.equal(E.cancelQueue(w, p.id, 5).ok, false);
});

test('slotActions shapes: empty slot lists buildings, occupied slot lists upgrade', () => {
  const { w, f, p } = setup();
  const acts = E.slotActions(w, p, freeSlot(p));
  const ids = acts.map((a) => a.b);
  assert.ok(ids.includes('deutRig') && ids.includes('shieldDome'));
  assert.ok(!ids.includes('shipyard'));
  for (const a of acts) {
    assert.deepEqual(Object.keys(a).sort(), ['b', 'cost', 'lvl', 'ok', 'reason', 'time']);
    assert.equal(a.lvl, 1);
    assert.equal(a.ok, true);
    assert.equal(a.reason, null);
  }
  const occ = E.slotActions(w, p, 0);
  assert.equal(occ.length, 1);
  assert.equal(occ[0].b, 'metalMine');
  assert.equal(occ[0].lvl, 3);
  assert.equal(occ[0].ok, true);

  p.slots[0].lvl = ECON.maxLevel;
  assert.equal(E.slotActions(w, p, 0)[0].reason, 'Niveau maximum atteint');
  assert.equal(E.slotActions(w, p, 0)[0].ok, false);

  f.res.metal = 0;
  const poor = E.slotActions(w, p, freeSlot(p));
  assert.ok(poor.every((a) => !a.ok && a.reason === 'Ressources insuffisantes'));
  assert.deepEqual(E.slotActions(w, p, 999), []);
});

test('refreshDefense: growth adds delta, fill sets max, shrink clamps', () => {
  const { w, p } = setup();
  assert.equal(p.defense.turretHpMax, 450);
  assert.equal(p.defense.dps, 14);
  assert.equal(p.defense.range, BUILDINGS.turret.turret.range); // 120 since the critic-round-1 rescale
  p.defense.turretHp = 100;
  p.slots[3].lvl = 2;
  E.refreshDefense(w, p);
  assert.equal(p.defense.turretHpMax, 900);
  assert.equal(p.defense.turretHp, 550);
  assert.equal(p.defense.dps, 28);
  E.refreshDefense(w, p, true);
  assert.equal(p.defense.turretHp, 900);
});

test('shield dome regenerates at regen * lvl per second', () => {
  const { w, p } = setup();
  p.slots[4] = { b: 'shieldDome', lvl: 1 };
  E.refreshDefense(w, p, true);
  assert.equal(p.defense.domeMax, 1600);
  assert.equal(p.defense.dome, 1600);
  p.defense.dome = 0;
  E.stepEconomy(w, 1);
  assert.ok(Math.abs(p.defense.dome - BUILDINGS.shieldDome.dome.regen) < 1e-9);
});

test('full step runs with the stubs', () => {
  const { w } = setup();
  for (let i = 0; i < 30; i++) step(w, 1 / 30);
  assert.ok(w.t > 0.99);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log('ok   -', name);
  } catch (e) {
    failed++;
    console.log('FAIL -', name, '\n       ', e.message.split('\n')[0]);
  }
}
console.log(failed ? `${failed} test(s) en échec` : `Tous les tests passent (${tests.length})`);
process.exitCode = failed ? 1 : 0;
