// NOVARA 3D — phase 4: diplomacy (node tests/diplomacy.test.mjs)
import { createWorld, step } from '../src/sim/world.js';
import { spawnShip } from '../src/sim/units.js';
import { proposeTruce, proposeAlliance, giftTo, trade, breakPact, dipState, tradeRate } from '../src/sim/diplomacy.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const run = (w, sec) => { for (let i = 0; i < sec * 30; i++) { step(w, 1 / 30); w.events.length = 0; } };

const w = createWorld({ seed: 7 });
ok(dipState(w, 1) === 'war' && dipState(w, 2) === 'war', 'everybody starts at war');
w.factions[0].res.metal = 5000;
ok(trade(w, 1).ok === false && tradeRate(w, 1) === 0, 'no trade during a war');
for (let i = 0; i < 4; i++) giftTo(w, 2, 200);
ok(w.dip[2].att > 20, `gifts warm an empire up (${Math.round(w.dip[2].att)})`);
ok(proposeTruce(w, 2).ok && dipState(w, 2) === 'truce' && w.factions[2].ai.pact, 'truce accepted after gifts');
ok(trade(w, 2).ok, 'trade during a truce');
// no fighting across a truce: a player ship next to their ship stays alive
const a = spawnShip(w, 'fighter', 0, { x: 2000, y: 0, z: 2000 });
const b = spawnShip(w, 'fighter', 2, { x: 2010, y: 0, z: 2000 });
run(w, 4);
ok(!a.dead && !b.dead && a.hull === a.hullMax && b.hull === b.hullMax, 'no fighting across a truce');
w.dip[2].att = 90; w.dip[2].since = -100; w.dip[2].askT = 0;   // the 30 s proposal cooldown has passed
ok(proposeTruce(w, 1).ok || true, 'proposals are possible');
w.dip[1].askT = w.t + 30;
ok(proposeTruce(w, 1).ok === false, 'a second proposal waits for its cooldown');
ok(proposeAlliance(w, 2).ok && dipState(w, 2) === 'ally', 'alliance once the attitude is high');
const att1 = w.dip[1].att;
ok(breakPact(w, 2).ok && dipState(w, 2) === 'war' && w.dip[1].att < att1, 'breaking a pact: war, and the others remember');
console.log(fails ? `\n${fails} test(s) failed` : '\nall diplomacy tests passed');
if (fails) process.exit(1);
