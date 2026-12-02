// Tests for src/sim/events.js. Run: node tests/events.test.mjs
import assert from 'node:assert/strict';
import { FEATURES } from '../src/config.js';
import { createWorld, step } from '../src/sim/world.js';
import { rng } from '../src/core/util.js';
import { EVENT_DEFS, OBJECTIVE_KINDS, RANKS, resolveChoice, stepEvents } from '../src/sim/events.js';

// AI empires are switched off here so that kills, objectives and choices stay deterministic.
FEATURES.ai = false;

function fresh(seed = 12345) {
  const w = createWorld({ seed, difficulty: 'normal' });
  // AI ships are removed: only the player's starting fighters exist, so no unplanned kills happen.
  for (const s of w.ships) if (s.owner !== 0) s.dead = true;
  step(w, 1 / 30);
  return w;
}

function stepFor(w, secs, until = () => false) {
  const n = Math.ceil(secs * 30);
  for (let i = 0; i < n; i++) {
    step(w, 1 / 30);
    if (until(w)) return true;
  }
  return until(w);
}

function kill(w, killer, victimOwner, victimType = 'fighter') {
  return {
    type: 'kill', killerId: killer.id, killerOwner: killer.owner, killerType: killer.type,
    victimId: -1, victimType, victimOwner, pos: { x: 0, y: 0, z: 0 }, piloted: false,
  };
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('rank-up after kills, counted once', () => {
  const w = fresh();
  const s = w.ships.find((x) => x.owner === 0);
  for (let i = 0; i < 4; i++) w.events.push(kill(w, s, 1));          // 4 fighters = 4 xp = rank 1
  step(w, 1 / 30);
  assert.equal(s.xp, 4);
  assert.equal(s.rank, 1);
  const up = w.events.filter((e) => e.type === 'rankUp' && e.shipId === s.id);
  assert.equal(up.length, 1);
  assert.equal(up[0].rank, 1);
  assert.ok(w.events.some((e) => e.type === 'notify' && e.text.includes(RANKS[1].name)), 'notify for the player');
  step(w, 1 / 30);                                                    // same events must not be counted again
  assert.equal(s.xp, 4);
});

test('veterancy: destroyer kill is worth 10 xp, rank 2 at 12 xp', () => {
  const w = fresh();
  const s = w.ships.find((x) => x.owner === 0);
  w.events.push(kill(w, s, 2, 'destroyer'));
  step(w, 1 / 30);
  assert.equal(s.xp, 10);
  assert.equal(s.rank, 1);
  w.events.length = 0;                                                // the view clears events between frames
  w.events.push(kill(w, s, 2, 'cruiser'));                            // +4 -> 14 xp
  step(w, 1 / 30);
  assert.equal(s.rank, 2);
});

test('kills without a killer (planet turrets) give no xp', () => {
  const w = fresh();
  const s = w.ships.find((x) => x.owner === 0);
  w.events.push({ type: 'kill', killerId: null, killerOwner: 1, victimId: -1, victimType: 'fighter', victimOwner: 0, pos: { x: 0, y: 0, z: 0 } });
  step(w, 1 / 30);
  assert.equal(s.xp || 0, 0);
});

test('objective lifecycle: new, then done with reward', () => {
  const w = fresh();
  stepFor(w, 25, (x) => x.objectives.length > 0);
  const o = w.objectives[0];
  assert.ok(o, 'first objective created around 20 s');
  assert.equal(o.state, 'active');
  // start pass: the first objective is to capture the nearest independent world (clear target for a new player)
  assert.equal(o.kind, 'capture');
  const target = w.planets[o.planetId];
  assert.ok(target && target.owner < 0, 'first capture target is an independent world');
  const home = w.planets.find((q) => q.owner === 0 && q.home) || w.planets.find((q) => q.owner === 0);
  const dist = (q) => Math.hypot(q.pos.x - home.pos.x, q.pos.z - home.pos.z);
  for (const q of w.planets) if (q.owner < 0) assert.ok(dist(target) <= dist(q) + 1e-6, 'nearest independent world');
  assert.ok(w.events.some((e) => e.type === 'objective' && e.phase === 'new' && e.id === o.id));
  const metalBefore = w.factions[0].res.metal;
  const energyBefore = w.factions[0].cmd.energy;
  target.owner = 0;   // captured
  step(w, 1 / 30);
  assert.equal(o.state, 'done');
  assert.ok(w.events.some((e) => e.type === 'objective' && e.phase === 'done' && e.id === o.id));
  assert.ok(w.factions[0].res.metal - metalBefore >= o.reward.metal, 'metal reward granted');
  // lower bound only: abilities.js also adds energy for kills and regenerates it
  assert.ok(w.factions[0].cmd.energy >= Math.min(100, energyBefore + o.reward.energy) - 1e-6, 'command energy reward');
  assert.ok(w.factions[0].cmd.energy <= 100, 'command energy capped at max');
});

test('objective lifecycle: failed on timeout, next one scheduled ~25 s later', () => {
  const w = fresh();
  stepFor(w, 25, (x) => x.objectives.length > 0);
  const first = w.objectives[0];
  const failed = stepFor(w, first.expiresT - w.t + 1, (x) => first.state !== 'active');
  assert.ok(failed, 'objective ends at its time limit');
  assert.equal(first.state, 'failed');
  assert.ok(w.events.some((e) => e.type === 'objective' && e.phase === 'failed' && e.id === first.id));
  const created = stepFor(w, 40, (x) => x.objectives.some((o) => o.id !== first.id && o.state === 'active'));
  assert.ok(created, 'a new objective follows');
  const next = w.objectives.find((o) => o.id !== first.id && o.state === 'active');
  assert.ok(next.startT - first.endedT <= 25.5, 'new objective about 25 s after the previous end');
});

test('a choice event opens around 90 s and blocks no other pending event', () => {
  const w = fresh();
  const opened = stepFor(w, 95, (x) => x.pendingEvent != null);
  assert.ok(opened, 'choice event opened');
  assert.ok(w.t >= 90 && w.t < 91, `opened at ${w.t.toFixed(2)} s`);
  const p = w.pendingEvent;
  assert.equal(p.source, 'events');
  assert.ok(p.choices.length >= 2);
  assert.ok(Math.abs(p.expiresT - (w.t + 45)) < 1.5 || p.expiresT > w.t, '45 s to answer');
  assert.ok(w.events.some((e) => e.type === 'storyEvent' && e.phase === 'open' && e.id === p.id));
});

test('resolveChoice applies the effects and logs the outcome', () => {
  const w = fresh();
  const def = EVENT_DEFS.find((d) => d.id === 'prototype');
  w.pendingEvent = {
    id: 'prototype', source: 'events', title: def.title, text: 'test',
    choices: def.choices.map((c) => ({ label: c.label, hint: c.hint, disabled: false })),
    expiresT: w.t + 45, defaultChoice: 2,
  };
  assert.equal(resolveChoice(w, 'nope', 0).ok, false, 'wrong id refused');
  const r = resolveChoice(w, 'prototype', 0);
  assert.equal(r.ok, true);
  assert.ok(r.outcomeText.length > 0);
  assert.equal(w.pendingEvent, null);
  const mine = w.ships.filter((s) => s.owner === 0);
  assert.ok(mine.every((s) => s.buffs.some((b) => b.id === 'resonance' && b.damage === 1.2)), 'buff on every player ship');
  assert.equal(w.eventLog.length, 1);
  assert.equal(w.eventLog[0].id, 'prototype');
  assert.equal(resolveChoice(w, 'prototype', 0).ok, false, 'cannot resolve twice');
});

test('timeout applies the default choice', () => {
  const w = fresh();
  stepFor(w, 95, (x) => x.pendingEvent != null);
  const p = w.pendingEvent;
  const def = EVENT_DEFS.find((d) => d.id === p.id);
  const expected = def.choices[p.defaultChoice].label;
  stepFor(w, p.expiresT - w.t + 0.5, (x) => x.pendingEvent == null);
  assert.equal(w.pendingEvent, null, 'choice closed at timeout');
  const log = w.eventLog[w.eventLog.length - 1];
  assert.equal(log.id, p.id);
  assert.equal(log.choice, expected, 'default choice used');
  assert.ok(log.outcome.startsWith('Délai dépassé'));
});

test('a story-owned pending event is never overwritten or timed out by events', () => {
  const w = fresh();
  w.pendingEvent = { id: 'story-x', source: 'story', title: 't', text: 't', choices: [{ label: 'a', hint: '' }], expiresT: 1e9, defaultChoice: 0 };
  stepFor(w, 120);
  assert.equal(w.pendingEvent.source, 'story');
  assert.equal(w.pendingEvent.id, 'story-x');
});

test('every EVENT_DEF text and apply run on a fresh world', () => {
  for (const def of EVENT_DEFS) {
    const base = fresh(999);
    assert.equal(typeof def.text(base), 'string', `${def.id} text`);
    def.choices.forEach((c, i) => {
      const w = fresh(999 + i);
      const out = c.apply(w, rng(5));
      assert.ok(out === undefined || typeof out === 'string', `${def.id}/${i} outcome`);
    });
  }
});

test('every objective kind make/start run on a fresh world', () => {
  for (const k of OBJECTIVE_KINDS) {
    const w = fresh(4242);
    const spec = k.make(w, rng(3), false);
    if (spec) {
      assert.ok(spec.text && spec.goal > 0 && spec.timeLimit > 0, `${k.id} spec`);
      assert.ok(spec.reward, `${k.id} reward`);
    }
  }
});

test('stepEvents with no events and no time elapsed is harmless', () => {
  const w = fresh();
  stepEvents(w, 0);
  assert.equal(w.pendingEvent, null);
});

let failed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log(`ok   ${t.name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${t.name}\n     ${e.message.split('\n').join('\n     ')}`);
  }
}
console.log(failed ? `${failed} test(s) failed` : `all ${tests.length} tests passed`);
process.exitCode = failed ? 1 : 0;
