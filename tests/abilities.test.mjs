// Tests for src/sim/abilities.js — run with: node tests/abilities.test.mjs
import assert from 'node:assert/strict';
import { createWorld, step } from '../src/sim/world.js';
import { spawnShip, issueOrder } from '../src/sim/units.js';
import { damageShip } from '../src/sim/combat.js';
import { POWERS, usePower, useShipAbility, stepAbilities, powerState, abilityState } from '../src/sim/abilities.js';

const DT = 1 / 30;
let failed = 0;
const results = [];

function test(name, fn) {
  try { fn(); results.push(`ok   ${name}`); }
  catch (e) { failed++; results.push(`FAIL ${name}\n     ${e.message}`); }
}

function run(w, seconds) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) step(w, DT);
}

/** Empty battlefield: no ships, no planet turrets, so only the ships under test act. */
function isolate(w) {
  w.ships.length = 0;
  w.shipsById.clear();
  w.selection.ships.clear();
  w.events.length = 0;
  for (const p of w.planets) { p.defense.dps = 0; p.defense.dome = 0; p.defense.domeMax = 0; }
  return w;
}

function world(seed = 101) {
  return isolate(createWorld({ seed, difficulty: 'normal' }));
}

const hp = (s) => s.hull + s.shield;

test('energy regenerates at 1/s and is capped at max', () => {
  const w = world();
  const c = w.factions[0].cmd;
  c.energy = 40;
  run(w, 3);
  assert.ok(Math.abs(c.energy - 43) < 0.05, `energy ${c.energy}`);
  c.energy = 99.9;
  run(w, 1);
  assert.equal(c.energy, c.max);
});

test('kill events credit +5 energy once, even when they stay in w.events', () => {
  const w = world();
  const c = w.factions[0].cmd;
  c.energy = 40;
  stepAbilities(w, DT);
  const base = c.energy;
  w.events.push({ type: 'kill', killerId: 1, killerOwner: 0, killerType: 'fighter', victimId: 2, victimType: 'fighter', victimOwner: 1, pos: { x: 0, y: 0, z: 0 }, piloted: false });
  stepAbilities(w, DT);
  assert.ok(Math.abs(c.energy - (base + 5 + DT)) < 1e-6, `after kill ${c.energy} vs ${base}`);
  const afterKill = c.energy;
  stepAbilities(w, DT);   // same event still in the array: no second bonus
  assert.ok(Math.abs(c.energy - (afterKill + DT)) < 1e-6, 'kill counted twice');
});

test('insufficient energy and cooldown give French errors', () => {
  const w = world();
  const c = w.factions[0].cmd;
  c.energy = 10;
  const low = usePower(w, 0, 'orbitalStrike', { point: { x: 500, y: 0, z: 0 } });
  assert.equal(low.ok, false);
  assert.equal(low.error, 'Énergie insuffisante');
  c.energy = 100;
  assert.equal(usePower(w, 0, 'orbitalStrike', { point: { x: 500, y: 0, z: 0 } }).ok, true);
  assert.equal(c.energy, 55);
  const again = usePower(w, 0, 'orbitalStrike', { point: { x: 500, y: 0, z: 0 } });
  assert.equal(again.error, 'En recharge');
  const ps = powerState(w, 0).find((p) => p.id === 'orbitalStrike');
  assert.ok(ps.readyIn > 49 && ps.readyIn <= 50, `readyIn ${ps.readyIn}`);
});

test('orbital strike cripples a clustered group after 2 s (balance pass: no longer one-shots it) and emits start/impact/end', () => {
  const w = world();
  w.factions[0].cmd.energy = 100;
  const P = { x: 500, y: 0, z: 0 };
  const foes = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    foes.push(spawnShip(w, 'fighter', 1, { x: P.x + Math.cos(a) * 8, y: 0, z: P.z + Math.sin(a) * 8 }));
  }
  w.events.length = 0;
  assert.equal(usePower(w, 0, 'orbitalStrike', { point: P }).ok, true);
  run(w, 1);
  assert.ok(foes.every((s) => !s.dead), 'killed too early');
  run(w, 1.1);
  // every ship in the blast loses at least 40 % of its hull+shield; a full-health group is not erased in one strike
  for (const s of foes) {
    const full = s.hullMax + s.shieldMax, left = Math.max(0, s.hull) + Math.max(0, s.shield);
    assert.ok(s.dead || left <= full * 0.6, `only ${Math.round(full - left)} damage`);
  }
  assert.ok(foes.some((s) => !s.dead), 'the whole group was erased');
  const phases = w.events.filter((e) => e.type === 'ability' && e.id === 'orbitalStrike').map((e) => e.phase);
  assert.ok(phases.includes('start') && phases.includes('impact') && phases.includes('end'), phases.join(','));
});

test('shield power: damage taken halved, shield recharged, expires after 8 s', () => {
  const w = world();
  w.factions[0].cmd.energy = 100;
  const s = spawnShip(w, 'fighter', 0, { x: 400, y: 0, z: 0 });
  const max = s.shieldMax;
  s.shield = 0;
  assert.equal(usePower(w, 0, 'emergencyShield', { shipIds: [s.id] }).ok, true);
  stepAbilities(w, DT);
  assert.equal(s.mods.damageTaken, 0.5);
  assert.ok(Math.abs(s.shield - max) < 1e-9, `shield ${s.shield} vs ${max}`);
  s.hull = 70;
  s.shield = 0;
  // damage through the regular combat rules: 20 raw → 10 taken
  damageShip(w, s, 20, 1, null);
  assert.ok(Math.abs(s.hull - 60) < 1e-9, `hull ${s.hull}`);
  run(w, 8.2);
  assert.equal(s.mods.damageTaken, 1, 'shield buff did not expire');
});

test('warp: ships are immobile while charging and teleport after 2.5 s, keeping formation', () => {
  const w = world();
  w.factions[0].cmd.energy = 100;
  const A = { x: 300, y: 0, z: 0 };
  const ships = [0, 1, 2].map((i) => spawnShip(w, 'fighter', 0, { x: A.x, y: 0, z: A.z + i * 8 }));
  const P = { x: 300, y: 0, z: 250 };
  const ids = ships.map((s) => s.id);
  assert.equal(usePower(w, 0, 'warpJump', { point: P, shipIds: ids }).ok, true);
  run(w, 1);
  for (const s of ships) {
    assert.ok(Math.hypot(s.pos.x - A.x, s.pos.z - (A.z + ships.indexOf(s) * 8)) < 0.5, 'moved while charging');
  }
  run(w, 1.7);   // total 2.7 s
  for (const s of ships) {
    assert.ok(Math.hypot(s.pos.x - P.x, s.pos.z - P.z) < 20, `not teleported: ${s.pos.x},${s.pos.z}`);
    assert.ok(Math.abs(s.ppos.x - s.pos.x) < 1 && Math.abs(s.ppos.z - s.pos.z) < 1, 'interpolation streak');
  }
  // formation spacing kept (8 units apart on z in the original group)
  const dz = ships[2].pos.z - ships[0].pos.z;
  assert.ok(Math.abs(dz - 16) < 1.5, `formation spacing ${dz}`);
});

test('warp rejects a target beyond 700 with a French error', () => {
  const w = world();
  w.factions[0].cmd.energy = 100;
  const s = spawnShip(w, 'fighter', 0, { x: 300, y: 0, z: 0 });
  const r = usePower(w, 0, 'warpJump', { point: { x: 300, y: 0, z: 900 }, shipIds: [s.id] });
  assert.equal(r.error, 'Hors de portée');
});

test('EMP disables enemy fighters within 70 for 3 s only', () => {
  const w = world();
  const I = spawnShip(w, 'interceptor', 0, { x: 250, y: 0, z: 0 });
  const near = [0, 1, 2].map((i) => spawnShip(w, 'fighter', 1, { x: 250 + 30, y: 0, z: i * 6 }));
  const far = spawnShip(w, 'fighter', 1, { x: 250 + 150, y: 0, z: 0 });
  const r = useShipAbility(w, [I.id], null);
  assert.equal(r.ok, true);
  run(w, 2.5);
  for (const s of near) assert.ok(s.disabledUntil != null && w.t < s.disabledUntil, 'not disabled');
  assert.equal(far.disabledUntil, undefined, 'far fighter disabled');
  run(w, 0.7);
  for (const s of near) assert.ok(!(w.t < s.disabledUntil), 'still disabled after 3 s');
  assert.equal(useShipAbility(w, [I.id], null).error, 'En recharge');
});

test('main cannon hits for 1400 after 2 s of charge', () => {
  const w = world();
  const D = spawnShip(w, 'destroyer', 0, { x: 200, y: 0, z: 0 });
  const T = spawnShip(w, 'destroyer', 1, { x: 200, y: 0, z: 200 });
  const full = hp(T);
  assert.equal(useShipAbility(w, [D.id], { shipId: T.id }).ok, true);
  run(w, 1);
  assert.equal(hp(T), full, 'hit during charge');
  run(w, 1.1);
  assert.ok(Math.abs(hp(T) - (full - 1400)) < 1e-6, `after cannon ${hp(T)} vs ${full - 1400}`);
});

test('missile barrage: AoE on the area only, after its flight time', () => {
  const w = world();
  const C = spawnShip(w, 'cruiser', 0, { x: 200, y: 0, z: 0 });
  const P = { x: 200, y: 0, z: 100 };
  const near = [spawnShip(w, 'fighter', 1, { x: P.x + 12, y: 0, z: P.z }), spawnShip(w, 'fighter', 1, { x: P.x - 12, y: 0, z: P.z })];
  const far = spawnShip(w, 'fighter', 1, { x: P.x, y: 0, z: P.z - 400 });
  const full = hp(near[0]);
  assert.equal(useShipAbility(w, [C.id], { point: P }).ok, true);
  run(w, 1);
  assert.ok(near.every((s) => hp(s) === full), 'hit before impact');
  run(w, 0.5);
  assert.ok(near.some((s) => hp(s) < full), 'AoE did not hit the area');
  assert.equal(hp(far), far.hullMax + far.shieldMax, 'far ship hit');
  // out of range
  assert.equal(useShipAbility(w, [C.id], { point: { x: 200, y: 0, z: 900 } }).ok, false);
});

test('mods: afterburner speed ×2.2 for 4 s then back to 1; rank bonuses applied', () => {
  const w = world();
  const F = spawnShip(w, 'fighter', 0, { x: 300, y: 0, z: 0 });
  assert.equal(useShipAbility(w, [F.id], null).ok, true);
  stepAbilities(w, DT);
  assert.ok(Math.abs(F.mods.speed - 2.2) < 1e-9, `speed ${F.mods.speed}`);
  run(w, 4.2);
  assert.equal(F.mods.speed, 1, 'speed buff did not expire');
  assert.equal(F.mods.damage, 1);
  F.rank = 2;
  stepAbilities(w, DT);
  assert.ok(Math.abs(F.mods.damage - 1.16) < 1e-9, `damage ${F.mods.damage}`);
  assert.ok(Math.abs(F.mods.damageTaken - 0.8836) < 1e-9, `taken ${F.mods.damageTaken}`);
  const st = abilityState(w, [F.id]);
  assert.equal(st.id, 'afterburner');
  assert.equal(st.total, 1);
});

test('AI uses a power in a 10-minute headless match, at most one per 25 s', () => {
  const w = createWorld({ seed: 2026, difficulty: 'normal' });
  const starts = [];
  const steps = Math.round(600 / DT);
  for (let i = 0; i < steps && !w.outcome; i++) {
    step(w, DT);
    for (const e of w.events) {
      if (e.type === 'ability' && e.phase === 'start' && e.owner >= 1) starts.push({ t: w.t, owner: e.owner, id: e.id });
    }
    w.events.length = 0;   // consumed each frame, as main.js does
  }
  assert.ok(starts.length >= 1, 'no AI power used in 10 min');
  for (const owner of [1, 2, 3]) {
    const mine = starts.filter((s) => s.owner === owner);
    for (let k = 1; k < mine.length; k++) {
      assert.ok(mine[k].t - mine[k - 1].t >= 25 - 1e-6, `AI ${owner} used powers ${mine[k].t - mine[k - 1].t} s apart`);
    }
  }
});

test('powerState lists the five powers with affordability', () => {
  const w = world();
  w.factions[0].cmd.energy = 30;
  const ps = powerState(w, 0);
  assert.equal(ps.length, 5);
  assert.equal(ps.find((p) => p.id === 'orbitalStrike').affordable, false);
  assert.equal(ps.find((p) => p.id === 'repairDrones').affordable, true);
  assert.deepEqual(ps.map((p) => p.id), ['orbitalStrike', 'stasisField', 'reinforcements', 'repairDrones', 'sabotage']);
  assert.equal(POWERS.warpJump.cost, 35);   // the older powers stay defined (switch), just not in the active set
});

test('stasis field freezes enemy ships in the area for 5 s (no move, no fire), not allies', () => {
  const w = world();
  w.factions[0].cmd.energy = 100;
  const P = { x: 520, y: 0, z: 40 };
  const foe = spawnShip(w, 'cruiser', 1, { x: P.x + 10, y: 0, z: P.z });
  const far = spawnShip(w, 'cruiser', 1, { x: P.x + 300, y: 0, z: P.z });
  const ally = spawnShip(w, 'cruiser', 0, { x: P.x - 10, y: 0, z: P.z });
  assert.equal(usePower(w, 0, 'stasisField', { point: P }).ok, true);
  run(w, 0.2);
  assert.equal(foe.mods.speed, 0);
  assert.ok(foe.mods.fireRate < 0.01);
  assert.equal(far.mods.speed, 1);
  assert.equal(ally.mods.speed, 1);
  run(w, 5.2);
  assert.equal(foe.mods.speed, 1, 'stasis ended');
});

test('reinforcements jump in near your planets after 2 s; refused far from them', () => {
  const w = world();
  w.factions[0].cmd.energy = 100;
  const home = w.planets[w.factions[0].homeId];
  assert.equal(usePower(w, 0, 'reinforcements', { point: { x: 5000, y: 0, z: 5000 } }).ok, false);
  const before = w.ships.filter((s) => s.owner === 0 && !s.dead).length;
  const P = { x: home.pos.x + home.radius + 40, y: 0, z: home.pos.z };
  assert.equal(usePower(w, 0, 'reinforcements', { point: P }).ok, true);
  run(w, 1);
  assert.equal(w.ships.filter((s) => s.owner === 0 && !s.dead).length, before, 'too early');
  run(w, 1.2);
  assert.ok(w.ships.filter((s) => s.owner === 0 && !s.dead).length >= before + 4);
});

test('sabotage drops an enemy planet dome and silences its turrets for 12 s', () => {
  const w = world();
  w.factions[0].cmd.energy = 100;
  const p = w.planets.find((q) => q.owner === 1 && q.home);
  p.defense.dome = 800; p.defense.turretHp = Math.max(400, p.defense.turretHp);
  const t0 = p.defense.turretHp;
  assert.equal(usePower(w, 0, 'sabotage', { point: { x: 9999, y: 0, z: 9999 } }).ok, false);
  assert.equal(usePower(w, 0, 'sabotage', { point: p.pos }).ok, true);
  assert.equal(p.defense.dome, 0);
  assert.ok(p.defense.turretHp < t0 * 0.7);
  assert.ok(p.sabotageUntil > w.t + 11);
});

test('support frigates repair damaged allies in range', () => {
  const w = world();
  const P = { x: 600, y: 0, z: -300 };
  spawnShip(w, 'frigate', 0, P);
  const hurt = spawnShip(w, 'cruiser', 0, { x: P.x + 20, y: 0, z: P.z });
  hurt.hull = hurt.hullMax * 0.5;
  const h0 = hurt.hull;
  run(w, 2);
  assert.ok(hurt.hull > h0 + 10, `repaired ${Math.round(hurt.hull - h0)}`);
});

test('ship orders still work with a warp group (no crash in a full step)', () => {
  const w = world();
  w.factions[0].cmd.energy = 100;
  const ships = [0, 1].map((i) => spawnShip(w, 'fighter', 0, { x: 300, y: 0, z: i * 8 }));
  issueOrder(w, ships.map((s) => s.id), { type: 'move', point: { x: 320, y: 0, z: 40 } });
  usePower(w, 0, 'warpJump', { point: { x: 320, y: 0, z: 300 }, shipIds: ships.map((s) => s.id) });
  run(w, 4);
  assert.ok(ships.every((s) => !s.dead));
});

console.log(results.join('\n'));
console.log(failed ? `\n${failed} test(s) FAILED` : '\nall abilities tests passed');
process.exitCode = failed ? 1 : 0;
