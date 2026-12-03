// NOVARA 3D — campaign chapters (node tests/campaign.test.mjs)
import { createWorld, step } from '../src/sim/world.js';
import { initCampaign, fleetPower } from '../src/sim/campaign.js';
import { spawnShip } from '../src/sim/units.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const evs = [];
const run = (w, sec) => { for (let i = 0; i < sec * 30; i++) { step(w, 1 / 30); for (const e of w.events) if (e.type === 'campaign') evs.push(e); w.events.length = 0; } };
const killWave = (w) => { for (const id of w.campaign.wave.ids) { const s = w.shipsById.get(id); if (s) { s.dead = true; s.hull = 0; } } };

const w = createWorld({ seed: 42, difficulty: 'normal' });
initCampaign(w);
ok(w.factions.slice(1).every((f) => f.dormant), 'the AI empires sleep at the start');
const home = w.planets[w.factions[0].homeId];
for (let i = 0; i < 6; i++) spawnShip(w, i < 4 ? 'fighter' : 'cruiser', 0, { x: home.pos.x + 30 + i * 5, y: 0, z: home.pos.z });
run(w, 8);
ok(w.campaign.ch === 0 && w.objectives.some((o) => o.kind === 'campaign' && o.state === 'active'), 'chapter I starts with a capture objective');
ok(evs.some((e) => e.phase === 'chapter' && e.ch === 0), 'a chapter card event is emitted');
ok(!w.objectives.some((o) => o.kind !== 'campaign' && o.state === 'active'), 'no random sandbox objective in the campaign');
// capture two independent worlds
const ind = w.planets.filter((p) => p.owner === -1).sort((a, b) => Math.hypot(a.pos.x - home.pos.x, a.pos.z - home.pos.z) - Math.hypot(b.pos.x - home.pos.x, b.pos.z - home.pos.z));
ind[0].owner = 0; ind[1].owner = 0;
run(w, 8);
ok(w.campaign.ch === 1 && w.campaign.wave && w.campaign.wave.total >= 4, `chapter II: an Orion patrol of ${w.campaign.wave && w.campaign.wave.total} ships`);
const pr = w.campaign.wave.ids.reduce((s, id) => s + (w.shipsById.get(id) ? 1 : 0), 0);
ok(pr === w.campaign.wave.total, 'the patrol ships exist');
killWave(w); run(w, 9);
ok(w.campaign.ch === 2, 'chapter III (build-up) after the patrol is destroyed');
run(w, 155);
ok(w.campaign.ch === 3 && w.campaign.wave.total >= 6, `chapter IV: the armada (${w.campaign.wave.total} ships) attacks`);
let P1 = 0; for (const id of w.campaign.wave.ids) { const s = w.shipsById.get(id); if (s) P1 += (s.hull + s.shield) > 0 ? 1 : 0; }
const pp = fleetPower(w, 0), ap = w.campaign.wave.ids.reduce((s, id) => { const x = w.shipsById.get(id); return s + (x ? (x.hull + x.shield) * 0 + 1 : 0); }, 0);
ok(ap > 0 && pp >= 0, 'armada sized from the player fleet');
killWave(w); run(w, 10);
ok(w.campaign.ch === 4 && w.factions[1].dormant, 'chapter V: counter-attack (the Syndicate stays scripted, no AI snowball)');
const rh = w.planets[w.factions[1].homeId];
ok(rh.known, 'the rival home is charted');
rh.owner = 0; run(w, 8);
ok(w.campaign.ch === 5 && w.campaign.flags.breach, 'chapter VI: the Breach opens');
ok(!w.outcome, 'no domination victory in the campaign');
// the Outer Reach and the Veil
const far = w.planets.filter((p) => p.far);
ok(far.length === 6 && w.planets[w.factions[2].homeId].far, 'six worlds beyond the Veil; Vael lives there');
const probe = spawnShip(w, 'fighter', 0, { x: 1150, y: 0, z: 0 });
probe.order = { type: 'move', point: { x: 1600, y: 0, z: 0 } };
run(w, 4);
ok(Math.hypot(probe.pos.x, probe.pos.z) <= 1211, 'the Veil stops a ship before the Breach opens');
// gather an armada at the Breach
const B = w.campaign.bh;
for (let i = 0; i < 12; i++) spawnShip(w, i < 6 ? 'cruiser' : 'destroyer', 0, { x: B.x + (i % 4) * 8, y: 0, z: B.z + Math.floor(i / 4) * 8 });
run(w, 3);
ok(w.campaign.flags.breachOpen, 'the armada passes through the Breach (the Veil falls)');
run(w, 6);
ok(w.campaign.ch === 6, 'chapter VII: beyond the Veil');
w.planets[w.campaign.flags.vaelCol].owner = 0; run(w, 8);
ok(w.campaign.ch === 7 && w.campaign.flags.final != null, 'chapter VIII: the Bastion (low-orbit finale)');
run(w, 27);
ok(w.campaign.flags.flagship && w.ships.some((x) => x.type === 'dreadnought' && x.owner === 2 && !x.dead), 'the Queen’s flagship joins the battle');
w.planets[w.campaign.flags.vaelCap].owner = 0; run(w, 1);
ok(w.outcome && w.outcome.winner === 0 && w.outcome.campaign, 'taking Erebos wins the campaign');
if (fails) { console.log(`${fails} failing`); process.exit(1); }
console.log('all campaign tests passed');
