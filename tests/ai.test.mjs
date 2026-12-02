// Headless AI match: 30 simulated minutes, seed 3, dt = 1/30.
// Run: node tests/ai.test.mjs   (exits non-zero on failure)
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'src', 'sim');
const needed = ['economy.js', 'units.js', 'combat.js', 'ai.js', 'world.js'];
const missing = needed.filter((f) => !existsSync(join(src, f)));
if (missing.length) {
  console.error('Modules manquants, test non exécuté :', missing.join(', '));
  process.exit(2);
}

const { createWorld, step } = await import('../src/sim/world.js');
const { aiDebug } = await import('../src/sim/ai.js');

const SIM_SECONDS = 30 * 60;
const DT = 1 / 30;
const STEPS = Math.round(SIM_SECONDS / DT);
const SAMPLE_EVERY = 300; // report every 5 simulated minutes

const w = createWorld({ seed: 3, difficulty: 'normal' });
const ai = {};
for (const f of w.factions) {
  if (f.player) continue;
  ai[f.id] = {
    spawned: 0,
    captured: 0,
    attacked: false,
    metalMineEver: false,
    shipyardEver: false,
  };
}
const t0 = Date.now();
let nextSample = SAMPLE_EVERY;
const rows = [];

function scanEvents() {
  for (const ev of w.events) {
    if (ev.type === 'spawn' && ai[ev.owner]) ai[ev.owner].spawned++;
    if (ev.type === 'captured' && ev.owner > 0 && ai[ev.owner]) {
      ai[ev.owner].captured++;
      if (ev.prev === -1) ai[ev.owner].neutralCaptured = (ai[ev.owner].neutralCaptured || 0) + 1;
    }
  }
  w.events.length = 0;
}

function sampleAttacks() {
  for (const s of w.ships) {
    if (s.dead || !ai[s.owner]) continue;
    if (s.order && s.order.type === 'attackPlanet') ai[s.owner].attacked = true;
  }
}

function sampleBuildings() {
  for (const p of w.planets) {
    if (p.owner <= 0 || !ai[p.owner]) continue;
    for (const s of p.slots) {
      if (s.b === 'metalMine') ai[p.owner].metalMineEver = true;
      if (s.b === 'shipyard') ai[p.owner].shipyardEver = true;
    }
  }
}

for (let i = 0; i < STEPS && !w.outcome; i++) {
  step(w, DT);
  scanEvents();
  if (i % 30 === 0) { sampleAttacks(); sampleBuildings(); }
  if (w.t >= nextSample) {
    nextSample += SAMPLE_EVERY;
    rows.push({ t: Math.round(w.t), dbg: aiDebug(w) });
  }
}
const wall = ((Date.now() - t0) / 1000).toFixed(1);

// Per-faction report
console.log(`\nSimulation: ${Math.round(w.t)} s en ${wall} s réels, outcome=${JSON.stringify(w.outcome)}`);
const final = aiDebug(w);
console.log('\nFaction                planètes  vaisseaux  res(M/C/D)                  attaque  capt.  (spawn cumulés)');
for (const d of final) {
  const a = ai[d.id];
  console.log(
    `${(d.name + ' (' + d.id + ')').padEnd(22)} ${String(d.planets).padStart(8)} ${String(d.ships).padStart(10)}  ` +
    `${Math.round(d.res.metal)}/${Math.round(d.res.crystal)}/${Math.round(d.res.deut)}`.padEnd(28) +
    `${String(a.attacked).padStart(7)} ${String(a.captured).padStart(6)}   (${a.spawned})`
  );
}
console.log('\nÉvolution (planètes / vaisseaux par faction):');
for (const r of rows) {
  console.log(`t=${String(r.t).padStart(4)}s  ` + r.dbg.map((d) => `${d.id}:${d.planets}p/${d.ships}v`).join('  '));
}

// Assertions
let failures = 0;
function check(name, fn) {
  try { fn(); console.log('OK   ' + name); }
  catch (e) { failures++; console.log('FAIL ' + name + '\n     ' + e.message.split('\n')[0]); }
}

for (const d of final) {
  const a = ai[d.id];
  check(`${d.name}: a construit des mines`, () => assert.ok(a.metalMineEver, 'aucune mine de métal jamais construite'));
  check(`${d.name}: a produit des vaisseaux`, () => assert.ok(a.spawned > 0, 'aucun vaisseau produit'));
  check(`${d.name}: chantier orbital construit`, () => assert.ok(a.shipyardEver, 'aucun chantier'));
}
check('au moins une planète neutre capturée par une IA', () => {
  const total = Object.values(ai).reduce((n, a) => n + (a.neutralCaptured || 0), 0);
  assert.ok(total >= 1, 'aucune capture de planète neutre');
});
check('au moins une IA a attaqué', () => {
  assert.ok(Object.values(ai).some((a) => a.attacked), 'aucune attaque lancée');
});

console.log(failures ? `\n${failures} échec(s)` : '\nTous les tests passent');
process.exit(failures ? 1 : 0);
