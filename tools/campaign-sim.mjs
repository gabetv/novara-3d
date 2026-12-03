// NOVARA 3D — campaign pacing harness (dev): plays the whole campaign headless with a "reasonable player" bot and
// prints when each chapter starts, the power of the player's fleet against each scripted wave, losses, and stalls.
// node tools/campaign-sim.mjs [difficulty] [seed] [skill]   skill: 1 = reasonable (default), 0.6 = sloppy, 1.4 = sharp
import { createWorld, step } from '../src/sim/world.js';
import { initCampaign, fleetPower } from '../src/sim/campaign.js';
import { initColony, autoColony, launchColony } from '../src/sim/surface.js';
import { orderBuild, orderShip, availableShips, shipyardLevel, buildingCost, canAfford } from '../src/sim/economy.js';
import { issueOrder } from '../src/sim/units.js';
import { planetThreat } from '../src/sim/combat.js';
import { SHIPS } from '../src/data.js';

const difficulty = process.argv[2] || 'normal', seed = Number(process.argv[3] || 42), skill = Number(process.argv[4] || 1);
const w = createWorld({ seed, difficulty });
initCampaign(w);
initColony(w);
autoColony(w);
launchColony(w);

const log = [];
const say = (m) => { log.push(`${fmt(w.t)}  ${m}`); };
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const P = () => fleetPower(w, 0);
const mine = () => w.ships.filter((s) => !s.dead && s.owner === 0);
const owned = () => w.planets.filter((p) => p.owner === 0);
const lvlOf = (p, b) => p.slots.reduce((m, s) => (s.b === b ? Math.max(m, s.lvl) : m), 0);

/* ---------- economy: a simplified "Auto" manager ---------- */
function economy() {
  for (const p of owned()) {
    if (!p.queue.some((q) => q.kind === 'build')) {
      const wantYard = w.t < 150 ? 1 : w.t < 360 ? 2 : w.t < 660 ? 3 : w.t < 900 ? 4 : 5;
      const yard = p.slots.findIndex((s) => s.b === 'shipyard');
      const empty = p.slots.findIndex((s) => !s.b);
      const tries = [];
      if (yard < 0 && (p.home || w.factions[0].res.metal > 700) && empty >= 0) tries.push([empty, 'shipyard']);
      if (yard >= 0 && shipyardLevel(p) < wantYard) tries.push([yard, 'shipyard']);
      // mines: the lowest of metal / crystal, then a turret when the planet has none
      for (const b of ['metalMine', 'crystalMine', 'deutRig']) {
        const i = p.slots.findIndex((s) => s.b === b);
        if (i >= 0 && p.slots[i].lvl < 5) tries.push([i, b]); else if (i < 0 && empty >= 0) tries.push([empty, b]);
      }
      if (lvlOf(p, 'turret') < 2) { const i = p.slots.findIndex((s) => s.b === 'turret'); tries.push(i >= 0 ? [i, 'turret'] : [empty, 'turret']); }
      tries.sort(() => 0);
      for (const [i, b] of tries) { if (i >= 0 && orderBuild(w, p.id, i, b).ok) break; }
    }
    if (shipyardLevel(p) > 0 && p.queue.filter((q) => q.kind === 'ship').length < 3) {
      const av = availableShips(p).filter((id) => !SHIPS[id].swarm && id !== 'nest' && id !== 'guardian');
      // a mixed fleet: the best hull available most of the time, fighters in between
      const best = av.slice().sort((a, b) => SHIPS[b].shipyard - SHIPS[a].shipyard)[0];
      const pick = Math.random() < 0.65 ? best : av[Math.floor(Math.random() * av.length)];
      orderShip(w, p.id, pick, 1);
    }
  }
}

/* ---------- military: what a player following the objective would do ---------- */
let lastOrder = -99;
function military() {
  const C = w.campaign;
  if (w.t - lastOrder < 6) return;
  lastOrder = w.t;
  const ids = mine().map((s) => s.id);
  if (!ids.length) return;
  const o = C.obj;
  if (C._lastCh !== C.ch) { C._lastCh = C.ch; C.waitFrom = undefined; }
  const tgt = o && o.planetId != null ? w.planets[o.planetId] : null;
  const strength = P() * skill;
  const home = w.planets[w.factions[0].homeId];
  switch (C.ch) {
    case 0: case 4: case 6: case 7: {   // capture: go when clearly stronger than what guards the target
      if (!tgt) return;
      const guard = planetThreat(w, tgt, 0) + ((tgt.defense.turretHp || 0) + (tgt.defense.dome || 0)) * (tgt.defense.dps || 0) / 1000;
      // a human attacks once clearly stronger — or after waiting ~2 min anyway (losses wear the defence down too)
      if (strength > guard * 1.25 + 1 || w.t - (C.waitFrom ?? (C.waitFrom = w.t)) > 120) { issueOrder(w, ids, { type: 'attackPlanet', planetId: tgt.id }); if (w.t - C.waitFrom > 180) C.waitFrom = w.t; }
      else issueOrder(w, ids, { type: 'defend', planetId: (owned().sort((a, b) => Math.hypot(a.pos.x - tgt.pos.x, a.pos.z - tgt.pos.z) - Math.hypot(b.pos.x - tgt.pos.x, b.pos.z - tgt.pos.z))[0] || home).id });
      break;
    }
    case 1: case 3: if (tgt) issueOrder(w, ids, { type: 'defend', planetId: tgt.id }); break;
    case 2: issueOrder(w, ids, { type: 'defend', planetId: home.id }); break;
    case 5: issueOrder(w, ids, { type: 'move', point: { x: C.bh.x, y: 0, z: C.bh.z } }); break;
    default: break;
  }
}

/* ---------- run ---------- */
let lastCh = -2, chStart = 0, wavesSeen = new Set(), lostShips = 0, stall = false;
const MAX = 60 * 60;   // one hour of game time at most
for (let i = 0; i < MAX * 30 && !w.outcome; i++) {
  step(w, 1 / 30);
  for (const e of w.events) {
    if (e.type === 'kill' && e.victimOwner === 0) lostShips++;
    if (e.type === 'captured') say(`   ${e.owner === 0 ? '+' : '-'} ${w.planets[e.planetId].name} (owner ${e.owner})`);
  }
  w.events.length = 0;
  if (i % 15 === 0) economy();
  if (i % 30 === 0) military();
  const C = w.campaign;
  if (C.ch !== lastCh) {
    if (lastCh >= -1) say(`chapter ${lastCh + 1} done in ${fmt(w.t - chStart)}  (fleet ${P().toFixed(1)}, ${mine().length} ships, lost so far ${lostShips})`);
    say(`== CHAPTER ${C.ch + 1}: ${C.obj ? C.obj.text : ''}`);
    lastCh = C.ch; chStart = w.t;
  }
  if (C.wave && !wavesSeen.has(C.wave)) {
    wavesSeen.add(C.wave);
    let wp = 0; for (const id of C.wave.ids) { const s = w.shipsById.get(id); if (s) wp += (s.hull + s.shield) * (SHIPS[s.type].weapon.damage / SHIPS[s.type].weapon.cooldown) / 1000; }
    say(`   wave: ${C.wave.total} ships, power ${wp.toFixed(1)} vs player ${P().toFixed(1)} (x${(wp / Math.max(0.1, P())).toFixed(2)})`);
  }
  if (w.t - chStart > 900 && !stall) { stall = true; say(`!! STALL: chapter ${C.ch + 1} running for 15 min (objective ${C.obj && C.obj.progress}/${C.obj && C.obj.goal})`); }
}
say(w.outcome ? `END: ${w.outcome.winner === 0 ? 'VICTORY' : 'DEFEAT'} at ${fmt(w.t)} (lost ${lostShips} ships)` : `END: still in chapter ${w.campaign.ch + 1} after ${fmt(w.t)}`);
console.log(`campaign pacing — ${difficulty}, seed ${seed}, skill ${skill}`);
console.log(log.join('\n'));
