// NOVARA 3D — planet surfaces and the colony phase (node tests/surface.test.mjs)
import { createWorld, step } from '../src/sim/world.js';
import { initColony, colonyBuild, colonyCheck, colonyStats, colonyDemolish, autoColony, launchColony, surfaceOf, slotTile, HEX } from '../src/sim/surface.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const run = (w, sec) => { for (let i = 0; i < sec * 30; i++) { step(w, 1 / 30); w.events.length = 0; } };

{
  const w = createWorld({ seed: 7 });
  const a = surfaceOf(w, w.planets[3]).tiles.map((t) => t.kind).join();
  const w2 = createWorld({ seed: 7 });
  ok(a === surfaceOf(w2, w2.planets[3]).tiles.map((t) => t.kind).join(), 'surfaces are deterministic');
  ok(HEX.length === 37, 'a hex island of 37 tiles');
}

{
  const w = createWorld({ seed: 7 });
  initColony(w);
  const S = surfaceOf(w, w.planets[w.colony.pid]);
  ok(w.phase === 'colony' && S.at.get('0,0').b === 'hq', 'colony phase starts with the landing module at the centre');
  run(w, 5);
  ok(w.t === 0 && w.ships.every((s) => s.order.type === 'idle'), 'the space war is frozen meanwhile');
  const m0 = w.factions[0].res.metal;
  ok(m0 > 260, `the landing module produces (${Math.round(m0)} metal)`);
  const ore = S.tiles.find((t) => t.kind === 'ore');
  const water = S.tiles.find((t) => t.kind === 'water');
  ok(colonyCheck(w, water.i, 'drill') !== null, 'nothing is built on the sea');
  ok(colonyBuild(w, ore.i, 'drill').ok, 'a drill goes on a metal vein');
  ok(colonyCheck(w, S.tiles.find((t) => !t.b && t.kind === 'land').i, 'port') !== null, 'the astroport needs the laboratory first');
  run(w, 9);
  ok(ore.t === 0 && colonyStats(w).inc.metal > 3, 'the drill finishes and mines');
  const before = w.factions[0].res.metal;
  ok(colonyDemolish(w, ore.i).ok && !ore.b && w.factions[0].res.metal > before, 'a building can be demolished for half its cost');
  autoColony(w);
  ok(w.colony.done && w.colony.skipped, 'skip: a standard colony with an astroport');
  w.colony.skipped = false;   // as if the player had built it: the laboratory's free technology applies
  ok(launchColony(w) && w.phase === 'space', 'lift-off ends the colony phase');
  const home = w.planets[w.colony.pid];
  ok(home.slots[2].b === 'shipyard' && home.slots[0].b === 'metalMine', 'the home world gets its starting economy');
  ok(Object.values(w.factions[0].tech).some((v) => v > 0), 'the laboratory gives a free technology');
  const tiles = home.slots.map((_, i) => slotTile(w, home, i));
  ok(tiles.every(Boolean) && new Set(tiles.map((t) => t.i)).size === tiles.length, 'every slot sits on its own tile');
  ok(tiles[2].b === 'port', 'the shipyard stands on the astroport');
  run(w, 3);
  ok(w.t > 2.9, 'then the space war runs');
}

{
  // a captured planet gets its slot tiles on first visit
  const w = createWorld({ seed: 42 });
  const p = w.planets.find((q) => q.owner === -1);
  const t0 = slotTile(w, p, 0);
  ok(!!t0 && t0.kind !== 'water' && t0.kind !== 'rock', 'slots of any planet land on buildable tiles');
}

console.log(fails ? `\n${fails} test(s) failed` : '\nall surface tests passed');
if (fails) process.exit(1);
{
  // skipping the colony gives no savings and no free technology
  const w = createWorld({ seed: 11 });
  initColony(w);
  w.factions[0].res.metal = 5000;
  autoColony(w);
  launchColony(w);
  ok(w.factions[0].res.metal < 1000 && !Object.values(w.factions[0].tech || {}).some((v) => v > 0), 'skipping the colony: no bonus');
}
