// NOVARA 3D — the Swarm: wake-up, replication, assimilation, nest kill (node tests/swarm.test.mjs)
import { createWorld, step } from '../src/sim/world.js';
import { spawnShip, issueOrder } from '../src/sim/units.js';
import { swarmCount, SW } from '../src/sim/swarm.js';
import { FEATURES } from '../src/config.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const run = (w, sec) => { for (let i = 0; i < sec * 30; i++) { step(w, 1 / 30); w.events.length = 0; } };

{
  const w = createWorld({ seed: 11 });
  ok(w.swarm.state === 'dormant' && w.swarm.at >= 400, `dormant at the start (wakes at ${Math.round(w.swarm.at)} s)`);
  w.swarm.at = 1;
  run(w, 2);
  const nest = w.shipsById.get(w.swarm.nestId);
  ok(w.swarm.state === 'active' && nest && nest.owner === SW, 'the nest wakes up');
  const homes = w.planets.filter((p) => p.home);
  const dmin = Math.min(...homes.map((h) => Math.hypot(h.pos.x - nest.pos.x, h.pos.z - nest.pos.z)));
  ok(dmin > 250, `the nest is far from every home world (${Math.round(dmin)})`);
  ok(swarmCount(w) >= 6, `it starts with escorts (${swarmCount(w)})`);
  // replication: a Swarm drone kills a lone ship -> one more drone
  const n0 = swarmCount(w);
  const prey = spawnShip(w, 'fighter', 2, { x: nest.pos.x + 70, y: 0, z: nest.pos.z });
  prey.hull = 1;
  const d = spawnShip(w, 'swarmer', SW, { x: prey.pos.x + 20, y: 0, z: prey.pos.z }); d.noAI = true;
  run(w, 3);
  ok(prey.dead && swarmCount(w) >= n0 + 2, `what the Swarm kills becomes a drone (${n0} -> ${swarmCount(w)})`);
  ok(w.planets.every((p) => p.owner !== SW), 'the Swarm never owns a planet');
}

{
  const w = createWorld({ seed: 5 });
  w.swarm.at = 1; run(w, 2);
  // assimilation: an undefended world with buildings, 4 machines in orbit
  const p = w.planets.find((q) => q.owner === -1 && q.slots.some((s) => s.b));
  for (const s of p.slots) if (s.b === 'turret') { s.b = null; s.lvl = 0; }
  if (!p.slots.some((s) => s.b)) p.slots[0] = { b: 'metalMine', lvl: 2 };
  p.defense.turretHp = 0; p.defense.turretHpMax = 0;
  const lv0 = p.slots.reduce((a, s) => a + (s.b ? s.lvl : 0), 0);
  for (let i = 0; i < 4; i++) { const s = spawnShip(w, 'weaver', SW, { x: p.pos.x + p.radius * 2, y: 0, z: p.pos.z + i * 3 }); s.noAI = true; s.order = { type: 'attackPlanet', planetId: p.id }; }
  run(w, 10);
  const lv1 = p.slots.reduce((a, s) => a + (s.b ? s.lvl : 0), 0);
  ok(lv1 < lv0, `machines in orbit devour buildings (${lv0} -> ${lv1} levels)`);
}

{
  const w = createWorld({ seed: 9 });
  w.swarm.at = 1; run(w, 2);
  const nest = w.shipsById.get(w.swarm.nestId);
  const m0 = w.factions[0].res.metal;
  const k = spawnShip(w, 'destroyer', 0, { x: nest.pos.x + 60, y: 0, z: nest.pos.z });
  nest.hull = 1; nest.shield = 0;
  issueOrder(w, [k.id], { type: 'attack', shipId: nest.id });
  for (let i = 0; i < 30 * 12 && w.swarm.state === 'active'; i++) { nest.hull = Math.min(nest.hull, 1); nest.shield = 0; step(w, 1 / 30); w.events.length = 0; }
  ok(w.swarm.state === 'dying' || w.swarm.state === 'dead', 'killing the nest ends the Swarm');
  ok(w.factions[0].res.metal > m0 + 500, 'the player gets the bounty');
  run(w, 16);
  ok(swarmCount(w) === 0 && w.swarm.state === 'dead', 'the machines shut down without their nest');
  void k;
}

{
  FEATURES.swarm = false;
  const w = createWorld({ seed: 3 });
  w.swarm.at = 1; run(w, 2);
  ok(w.swarm.state === 'dormant', 'FEATURES.swarm = false keeps it asleep');
  FEATURES.swarm = true;
}

console.log(fails ? `\n${fails} test(s) failed` : '\nall swarm tests passed');
if (fails) process.exit(1);
