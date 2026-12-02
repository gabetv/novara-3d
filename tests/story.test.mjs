// Tests for src/story/story.js (mode histoire de ÆON). Run: node tests/story.test.mjs
import { FEATURES } from '../src/config.js';
import assert from 'node:assert/strict';
FEATURES.happenings = false;   // these tests check the story rules, not the random system happenings

// localStorage en mémoire (node n'en a pas) : le profil persiste entre les tests comme dans un navigateur.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  clear: () => store.clear(),
};

const { createWorld, step } = await import('../src/sim/world.js');
const { spawnShip } = await import('../src/sim/units.js');
const S = await import('../src/story/story.js');
const L = await import('../src/story/lines.js');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** Avance `sec` secondes de simulation. Collecte les répliques si `lines` est fourni. */
function run(w, sec, { hook, lines } = {}) {
  const n = Math.round(sec * 30);
  for (let i = 0; i < n && !w.outcome; i++) {
    if (hook) hook(w, i);
    step(w, 1 / 30);
    if (lines) for (const e of w.events) if (e.type === 'narrator') lines.push(e);
    w.events.length = 0;
  }
}

/** Action du joueur (changement de sélection) : remet le compteur d'inaction à zéro. */
function ping(w) {
  w.selection.planetId = w.selection.planetId === 5 ? null : 5;
}
const pingEvery60s = (w, i) => { if (i % 1800 === 1799) ping(w); };

test('intro : ÆON parle, à un rythme raisonnable', () => {
  localStorage.clear();
  const w = createWorld({ seed: 11 });
  S.initStory(w);
  const lines = [];
  run(w, 30, { lines });
  assert.ok(lines.length >= 2, `au moins 2 répliques en 30 s (reçu ${lines.length})`);
  assert.ok(lines.length <= 6, `pas de spam : au plus 1 réplique / 6 s (reçu ${lines.length})`);
  assert.equal(lines[0].id, 'wake');
  assert.ok(lines.every((e) => e.text.length <= 140), 'répliques ≤ 140 caractères');
  assert.equal(w.story.node, 'order');
  assert.equal(w.story.order.id, 'capture');
  assert.ok(w.story.order.text.length > 0, 'l’ordre de capture est affiché');
});

test('Le Silence : 180 s sans action', () => {
  localStorage.clear();
  const w = createWorld({ seed: 12 });
  S.initStory(w);
  run(w, 170);
  assert.equal(w.outcome, null, 'pas de fin avant 180 s');
  run(w, 15);
  assert.ok(w.outcome, 'fin atteinte');
  assert.equal(w.outcome.ending.id, 'silence');
  assert.equal(w.outcome.winner, -1);
  const p = S.loadProfile();
  assert.equal(p.cycle, 2, 'le cycle suivant est enregistré');
  assert.equal(p.endings.silence, true);
});

test('Insubordination : trois ordres désobéis (flotte près de la planète interdite)', () => {
  localStorage.clear();
  const w = createWorld({ seed: 13 });
  S.initStory(w);
  let placed = false;
  const hook = (ww, i) => {
    pingEvery60s(ww, i);
    const st = ww.story;
    if (!placed && st.order && st.order.id === 'forbid') {
      placed = true;
      const p = ww.planets[st.order.planetId];
      for (let k = 0; k < 3; k++) {
        spawnShip(ww, 'fighter', 0, { x: p.pos.x + p.radius + 60, y: 0, z: p.pos.z + k * 6 });
      }
    }
  };
  run(w, 700, { hook });
  assert.ok(w.outcome, 'fin atteinte');
  assert.equal(w.outcome.ending.id, 'insubordination');
  assert.equal(w.outcome.winner, -1);
  assert.equal(S.loadProfile().endings.insubordination, true);
});

test('Icare : un vaisseau piloté plonge dans le soleil', () => {
  localStorage.clear();
  const w = createWorld({ seed: 14 });
  S.initStory(w);
  const s = spawnShip(w, 'fighter', 0, { x: 150, y: 0, z: 0 });
  s.yaw = Math.PI;                       // face le soleil
  s.hull = s.hullMax = 1e6;              // pilote « blindé » : on teste la règle, pas le combat
  s.shield = s.shieldMax = 1e6;
  s.piloted = true;
  s.pilot = { thrust: 1, strafe: 0, turn: 0, boost: false, fire: false, aimId: null };
  w.pilotId = s.id;
  run(w, 15, { hook: (ww) => { ww.pilotId = s.id; } });
  assert.ok(w.outcome, 'fin atteinte');
  assert.equal(w.outcome.ending.id, 'icare');
  assert.equal(S.loadProfile().endings.icare, true);
});

test('profil : aller-retour, cycle et galerie des fins', () => {
  localStorage.clear();
  S.saveProfile({ cycle: 3, flags: {}, endings: { icare: true }, stats: {} });
  const p = S.loadProfile();
  assert.equal(p.cycle, 3);
  const w = createWorld({ seed: 15 });
  S.initStory(w);
  assert.equal(w.story.cycle, 3, 'w.story reprend le cycle du profil');
  const cat = S.endingsCatalog();
  const icare = cat.find((e) => e.id === 'icare');
  assert.equal(icare.seen, true);
  assert.equal(icare.title, 'Icare');
  const pacte = cat.find((e) => e.id === 'pacte');
  assert.equal(pacte.seen, false);
  assert.equal(pacte.title, '???', 'fin secrète non vue : titre masqué');
  assert.ok(cat.length >= 7, `au moins 7 fins (${cat.length})`);
  assert.ok(cat.filter((e) => e.secret).length >= 3, 'au moins 3 fins secrètes');
});

test('profil illisible : repart de zéro sans lever', () => {
  store.set('novara3d_story', '{pas du json');
  const p = S.loadProfile();
  assert.equal(p.cycle, 1);
  store.delete('novara3d_story');
});

test('Le Pacte : négociation puis épargne jusqu’au bout', () => {
  localStorage.clear();
  const w = createWorld({ seed: 16 });
  S.initStory(w);
  // on avance par petits pas jusqu'à l'ouverture du choix-clé (il expire après 60 s)
  for (let i = 0; i < 700 * 30 && !(w.pendingEvent && w.pendingEvent.kind === 'key'); i++) {
    pingEvery60s(w, i);
    step(w, 1 / 30);
    w.events.length = 0;
  }
  assert.ok(!w.outcome, 'la partie continue pendant le choix');
  assert.equal(w.story.node, 'key', `nœud : ${w.story.node}`);
  const pe = w.pendingEvent;
  assert.ok(pe && pe.source === 'story' && pe.choices.length >= 3);
  const r = S.resolveStoryChoice(w, pe.id, 0);
  assert.equal(r.ok, true);
  assert.equal(w.factions[1].ai.pact, true, 'Orion marqué comme trêve');
  w.factions[2].alive = false;
  w.factions[3].alive = false;
  run(w, 2, { hook: pingEvery60s });
  assert.ok(w.outcome, 'fin atteinte');
  assert.equal(w.outcome.ending.id, 'pacte');
  assert.equal(w.outcome.winner, 0);
  assert.equal(S.loadProfile().endings.pacte, true);
});

test('Boucle : au cycle 5, ÆON propose de rompre la boucle', () => {
  localStorage.clear();
  S.saveProfile({ cycle: 5, flags: {}, endings: {}, stats: {} });
  const w = createWorld({ seed: 17 });
  S.initStory(w);
  const pe = w.pendingEvent;
  assert.ok(pe && pe.id.startsWith('story.boucle'), 'offre de boucle ouverte');
  const r = S.resolveStoryChoice(w, pe.id, 0);
  assert.equal(r.ok, true);
  assert.equal(w.outcome.ending.id, 'boucle');
  assert.equal(w.outcome.winner, 0);
  assert.equal(S.loadProfile().cycle, 6);
});

test('réponses invalides : jamais d’exception', () => {
  localStorage.clear();
  const w = createWorld({ seed: 18 });
  assert.doesNotThrow(() => S.stepStory(w, 1 / 30));          // pas de w.story
  assert.equal(S.resolveStoryChoice(w, 'n-importe-quoi', 0).ok, false);
  S.initStory(w);
  assert.equal(S.resolveStoryChoice(w, 'absent', 0).ok, false);
});

test('données : répliques ≤ 140 car., ~120 répliques, fins cohérentes', () => {
  let n = 0;
  for (const [key, pool] of Object.entries(L.LINES)) {
    for (const l of pool) {
      n++;
      assert.ok(typeof l.t === 'string' && l.t.length > 0, `texte vide dans ${key}`);
      assert.ok(l.t.length <= 140, `trop long (${l.t.length}) dans ${key} : ${l.t.slice(0, 40)}`);
    }
  }
  assert.ok(n >= 100, `au moins 100 répliques (${n})`);
  const ids = Object.keys(L.ENDINGS);
  assert.ok(ids.length >= 7);
  for (const id of ids) assert.ok(L.LINES['ending.' + id], `réplique de fin manquante : ${id}`);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}\n     ${e && e.message ? e.message.split('\n')[0] : e}`);
  }
}
console.log(failed ? `\n${failed} test(s) en échec` : `\nTous les tests passent (${tests.length}).`);
process.exitCode = failed ? 1 : 0;
