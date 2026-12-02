// NOVARA 3D — fog of war and planet traits (2026-12-02). Run: node tests/fog.test.mjs
import { createWorld, step } from '../src/sim/world.js';
import { chartedShare, visibleAt, chartedAt } from '../src/sim/fog.js';
import { planetIncome } from '../src/sim/economy.js';
import { issueOrder } from '../src/sim/units.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

for (const seed of [7, 42, 99, 123]) {
  const w = createWorld({ seed });
  const known = w.planets.filter((p) => p.known).length;
  const home = w.planets[w.factions[0].homeId];
  ok(known >= 2 && known <= 7, `seed ${seed}: a small known pocket at the start (${known} planets of ${w.planets.length})`);
  ok(home.known && w.planets[w.firstTargetId].known, `seed ${seed}: home and first target are known`);
  ok(w.planets.filter((p) => p.owner > 0 && p.known).length <= 1, `seed ${seed}: at most one AI empire known at the start`);
  ok(w.fog.view.r < 600, `seed ${seed}: the camera zone starts small (r=${Math.round(w.fog.view.r)})`);
  ok(chartedShare(w) < 0.35, `seed ${seed}: charted share at start ${(chartedShare(w) * 100).toFixed(0)}%`);
}

{
  const w = createWorld({ seed: 7 });
  const home = w.planets[w.factions[0].homeId];
  ok(visibleAt(w, home.pos.x, home.pos.z), 'home is in sight');
  const far = { x: -home.pos.x, z: -home.pos.z };
  ok(!chartedAt(w, far.x, far.z), 'the far side of the system is uncharted');
  const enemyShips = w.ships.filter((s) => s.owner > 0 && !visibleAt(w, s.pos.x, s.pos.z));
  ok(enemyShips.length > 0 && enemyShips.every((s) => s.hid), 'AI ships out of sight are hidden');
  // a fighter flies (teleported) next to an unknown world: it is discovered, the camera zone grows
  const r0 = w.fog.view.r, k0 = w.planets.filter((p) => p.known).length;
  const u = w.planets.find((p) => !p.known);
  const sc = w.ships.find((s) => s.owner === 0);
  sc.pos.x = u.pos.x + 60; sc.pos.z = u.pos.z; sc.ppos.x = sc.pos.x; sc.ppos.z = sc.pos.z;
  for (let i = 0; i < 12; i++) step(w, 1 / 30);
  const k1 = w.planets.filter((p) => p.known).length;
  ok(u.known && k1 > k0, `exploring discovers planets (${k0} -> ${k1})`);
  ok(w.fog.view.r > r0, `the camera zone grows (${Math.round(r0)} -> ${Math.round(w.fog.view.r)})`);
}

{
  // traits: income and capture rewards
  const w = createWorld({ seed: 42 });
  const p = w.planets.find((q) => q.owner === -1 && q.trait === 'crystal') || w.planets.find((q) => q.owner === -1);
  p.trait = 'crystal'; p.owner = 0;
  const a = planetIncome(w, p).crystal; p.trait = null; const b = planetIncome(w, p).crystal;
  ok(a > b * 1.5, `crystal deposits raise crystal income (${b.toFixed(2)} -> ${a.toFixed(2)})`);
  p.owner = -1; p.trait = 'ruins'; p._own = -1;
  for (let i = 0; i < 3; i++) step(w, 1 / 30);
  p.owner = 0;
  step(w, 1 / 30);
  const T = w.factions[0].tech || {};
  ok(Object.values(T).some((v) => v > 0) && p.traitUsed, 'ancient ruins give a free technology level on capture');
  const q = w.planets.find((x) => x !== p && x.owner === -1);
  q.trait = 'yard'; q._own = -1;
  const n0 = w.ships.filter((s) => s.owner === 0).length;
  q.owner = 0; step(w, 1 / 30);
  ok(w.ships.filter((s) => s.owner === 0).length === n0 + 3, 'abandoned shipyard gives 3 ships on capture');
}

console.log(fails ? `\n${fails} test(s) failed` : '\nall fog tests passed');
if (fails) process.exit(1);
