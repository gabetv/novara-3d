// NOVARA 3D — phase 3: sites and expeditions on the ground (node tests/expeditions.test.mjs)
import { createWorld, step } from '../src/sim/world.js';
import { spawnShip } from '../src/sim/units.js';
import { poiOn, expeditionCheck, launchExpedition, canReach } from '../src/sim/expeditions.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const run = (w, sec) => { for (let i = 0; i < sec * 30; i++) { step(w, 1 / 30); w.events.length = 0; } };

const w = createWorld({ seed: 7 });
ok(w.poi.length >= 6, `sites on the planets (${w.poi.length})`);
ok(w.poi.every((q) => !w.planets[q.pid].home), 'no site on the home worlds');
const q = w.poi[0], p = w.planets[q.pid];
ok(!canReach(w, p) && expeditionCheck(w, q) !== null, 'a site needs a ship in orbit (or the planet)');
spawnShip(w, 'fighter', 0, { x: p.pos.x + p.radius * 2, y: 0, z: p.pos.z });
w.factions[0].res.deut += 100;
const d0 = w.factions[0].res.deut;
ok(launchExpedition(w, q.id).ok && w.factions[0].res.deut < d0, 'an expedition starts (it costs deuterium)');
ok(launchExpedition(w, q.id).ok === false, 'one expedition per site');
const res0 = { ...w.factions[0].res }, ships0 = w.ships.filter((s) => s.owner === 0).length;
let ended = null;
for (let i = 0; i < 30 * 45 && !ended; i++) { step(w, 1 / 30); ended = w.events.find((e) => e.type === 'expedition' && e.phase === 'end'); w.events.length = 0; }
ok(!!ended && q.state === 'done', 'it reports back and the site is done');
ok(!ended.ok || w.factions[0].res.metal > res0.metal || w.ships.filter((s) => s.owner === 0).length > ships0 || Object.values(w.factions[0].tech).some((v) => v > 0) || w.factions[0].cmd.energy > 0, 'a success brings something back');
ok(poiOn(w, q.pid).length >= 1, 'sites are listed per planet');
run(w, 1);
console.log(fails ? `\n${fails} test(s) failed` : '\nall expedition tests passed');
if (fails) process.exit(1);
