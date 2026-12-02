// Headless battle + full-match smoke test.
import { createWorld, step } from '../src/sim/world.js';
import { spawnShip, issueOrder } from '../src/sim/units.js';

const w = createWorld({ seed: 11 });
w.ships.length = 0; w.shipsById.clear();
const P = { x: 0, y: 0, z: 400 };
const mk = (type, owner, n, ox) => Array.from({ length: n }, () => spawnShip(w, type, owner, { x: P.x + ox + (Math.random() - 0.5) * 40, y: 0, z: P.z + (Math.random() - 0.5) * 60 }).id);
const blue = [...mk('destroyer', 0, 1, -70), ...mk('cruiser', 0, 4, -70), ...mk('fighter', 0, 14, -70), ...mk('interceptor', 0, 8, -70)];
const red = [...mk('destroyer', 1, 1, 70), ...mk('cruiser', 1, 3, 70), ...mk('fighter', 1, 12, 70), ...mk('interceptor', 1, 6, 70)];
issueOrder(w, blue, { type: 'move', point: { x: P.x + 40, y: 0, z: P.z } });
issueOrder(w, red, { type: 'move', point: { x: P.x - 40, y: 0, z: P.z } });
let fires = 0, explodes = 0;
for (let i = 0; i < 30 * 60; i++) {
  step(w, 1 / 30);
  for (const e of w.events) { if (e.type === 'fire') fires++; if (e.type === 'explode') explodes++; }
  w.events.length = 0;
  if (i % 150 === 0) console.log(`t=${w.t.toFixed(0)}s blue=${w.ships.filter((s) => s.owner === 0).length} red=${w.ships.filter((s) => s.owner === 1).length} fires=${fires} explodes=${explodes} orders=${[...new Set(w.ships.map((s) => s.order.type + (s.targetId ? '*' : '')))].join(',')}`);
}

// Full match, idle player, 20 min
const m = createWorld({ seed: 5 });
const t0 = Date.now();
for (let i = 0; i < 30 * 60 * 30 && !m.outcome; i++) { step(m, 1 / 30); m.events.length = 0; }
console.log('match 20 min sim in', Date.now() - t0, 'ms; outcome', JSON.stringify(m.outcome), 't', m.t.toFixed(0));
m.factions.forEach((f) => console.log(' ', f.name, 'planets', m.planets.filter((p) => p.owner === f.id).length, 'ships', m.ships.filter((s) => s.owner === f.id).length, 'res', Math.round(f.res.metal)));
