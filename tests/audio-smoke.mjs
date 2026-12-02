// Smoke test for src/audio.js: every method must run in node without throwing,
// both without an AudioContext (no-op path) and with a mock one (graph + scheduling path).
// Run: node tests/audio-smoke.mjs
import { createAudio } from '../src/audio.js';

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('ok   ', name); }
  catch (e) { failures++; console.log('FAIL ', name, '-', e && e.message); }
}

// Fake AudioContext: any unknown property returns a chainable mock.
function mock() {
  const target = function () {};
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'then') return undefined;
      return mock();
    },
    apply() { return mock(); },
  });
}
class FakeCtx {
  constructor() {
    this.state = 'suspended';
    this.sampleRate = 48000;
    this._t = 0;
    this.destination = mock();
    return new Proxy(this, { get: (t, k) => (k in t ? t[k] : mock()) });
  }
  get currentTime() { this._t += 0.01; return this._t; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  createBuffer(channels, len) { const d = new Float32Array(len); return { getChannelData: () => d }; }
}

const camera = { position: { x: 0, y: 300, z: 0 }, quaternion: { x: -0.7, y: 0, z: 0, w: 0.7 } };
const events = [
  { type: 'fire', from: { x: 0, y: 0, z: 0 }, to: { x: 10, y: 0, z: 0 }, owner: 0, weapon: 'laser', hit: true },
  { type: 'fire', from: { x: 5, y: 0, z: 0 }, to: { x: 10, y: 0, z: 0 }, owner: 1, weapon: 'heavy', hit: false },
  { type: 'fire', from: { x: 5, y: 0, z: 0 }, to: { x: 10, y: 0, z: 0 }, owner: 2, weapon: 'beam', hit: true },
  { type: 'fire', from: { x: 5, y: 0, z: 0 }, to: { x: 10, y: 0, z: 0 }, owner: 3, weapon: 'turret', hit: true },
  { type: 'fire', from: { x: 1e6, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 }, owner: 1, weapon: 'laser', hit: true },
  { type: 'hit', pos: { x: 1, y: 0, z: 1 }, owner: 0, shield: true },
  { type: 'hit', pos: { x: 1, y: 0, z: 1 }, owner: 0, shield: false },
  { type: 'explode', pos: { x: 0, y: 0, z: 50 }, size: 8, owner: 1 },
  { type: 'explode', pos: { x: 0, y: 0, z: 50 }, size: 1, owner: 1 },
  { type: 'spawn', pos: { x: 0, y: 0, z: 0 }, shipId: 1, owner: 0 },
  { type: 'built', planetId: 0, b: 'metalMine', lvl: 1, owner: 0 },
  { type: 'captured', planetId: 1, owner: 0, prev: -1 },
  { type: 'captured', planetId: 2, owner: 1, prev: 0 },
  { type: 'notify', text: 'x', kind: 'warn', factionId: 0 },
  { type: 'notify', text: 'x', kind: 'good' },
  { type: 'domeHit', planetId: 0, pos: { x: 0, y: 0, z: 0 } },
  { type: 'turretDown', planetId: 0 },
  { type: 'unknown' }, null, 42, { type: 'fire' }, { type: 'explode' },
];

// 1. No AudioContext (node): everything must be a silent no-op.
delete globalThis.AudioContext;
delete globalThis.webkitAudioContext;
check('no AudioContext: all methods run without throwing', () => {
  const a = createAudio();
  a.consume(events, {});
  a.update(0.016, camera, {});
  a.unlock();
  a.consume(events, {});
  a.update(NaN, null, {});
  a.setVolume(0.4);
  if (a.getVolume() !== 0.4) throw new Error('volume not stored');
  a.dispose();
  a.consume(events, {});
  a.update(0.016, camera, {});
  a.unlock();
});

check('setVolume ignores garbage and clamps', () => {
  const a = createAudio();
  a.setVolume(2);
  if (a.getVolume() !== 1) throw new Error('no clamp to 1');
  a.setVolume('abc');
  if (a.getVolume() !== 1) throw new Error('garbage accepted');
  a.setVolume(-3);
  if (a.getVolume() !== 0) throw new Error('no clamp to 0');
  a.dispose();
});

check('volume read from localStorage (mocked)', () => {
  globalThis.localStorage = { getItem: () => '0.3', setItem() {} };
  try {
    const a = createAudio();
    if (a.getVolume() !== 0.3) throw new Error('got ' + a.getVolume());
    a.dispose();
  } finally { delete globalThis.localStorage; }
});

check('localStorage throwing does not break createAudio', () => {
  globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  try {
    const a = createAudio();
    a.setVolume(0.5);
    a.dispose();
  } finally { delete globalThis.localStorage; }
});

// 2. Mock AudioContext: exercises graph building, voices, music scheduling, pruning.
globalThis.AudioContext = FakeCtx;
check('mock AudioContext: consume before unlock is silent', () => {
  const a = createAudio();
  a.consume(events, {});
  a.update(0.016, camera, {});
  a.dispose();
});

check('mock AudioContext: unlock + 1500 frames of combat-like events', () => {
  const a = createAudio();
  a.unlock();
  a.unlock();
  for (let f = 0; f < 1500; f++) {
    // Heavy combat for the first 500 frames, then calm, to exercise intensity and pruning.
    const batch = f < 500 ? events.concat(events) : [];
    a.consume(batch, {});
    a.update(1 / 60, camera, {});
  }
  a.setVolume(0.5);
  a.dispose();
  a.consume(events, {});
  a.update(0.016, camera, {});
  a.unlock();
});

check('mock AudioContext: camera missing and no events', () => {
  const a = createAudio();
  a.unlock();
  a.consume([], {});
  a.consume(undefined, {});
  a.update(0.016, undefined, {});
  a.dispose();
});

// 3. New event types (ENGAGE §7/§8): abilities, rankUp, objective, storyEvent, kill, narrator, pilot engine.
const newEvents = [
  { type: 'ability', id: 'orbitalStrike', phase: 'start', owner: 0, pos: { x: 0, y: 0, z: 0 } },
  { type: 'ability', id: 'orbitalStrike', phase: 'charge', owner: 0, pos: { x: 0, y: 0, z: 0 } },
  { type: 'ability', id: 'orbitalStrike', phase: 'impact', owner: 1, pos: { x: 0, y: 0, z: 40 } },
  { type: 'ability', id: 'mainCannon', phase: 'start', owner: 0, pos: { x: 0, y: 0, z: 0 } },
  { type: 'ability', id: 'mainCannon', phase: 'impact', owner: 2, pos: { x: 0, y: 0, z: 40 } },
  { type: 'ability', id: 'warpJump', phase: 'start', owner: 0 },
  { type: 'ability', id: 'warpJump', phase: 'impact', owner: 0 },
  { type: 'ability', id: 'emergencyShield', phase: 'start', owner: 0 },
  { type: 'ability', id: 'repairDrones', phase: 'start', owner: 0 },
  { type: 'ability', id: 'overcharge', phase: 'start', owner: 0 },
  { type: 'ability', id: 'afterburner', phase: 'start', owner: 0 },
  { type: 'ability', id: 'emp', phase: 'start', owner: 3, pos: { x: 0, y: 0, z: 10 } },
  { type: 'ability', id: 'missileBarrage', phase: 'start', owner: 0 },
  { type: 'ability', id: 'missileBarrage', phase: 'impact', owner: 0 },
  { type: 'ability', id: 'unknownPower', phase: 'start', owner: 1 },
  { type: 'ability', id: 'overcharge', phase: 'end', owner: 0 },
  { type: 'ability' }, { type: 'ability', id: 'emp', phase: 'start', owner: 2, pos: { x: 1e7, y: 0, z: 0 } },
  { type: 'rankUp', shipId: 4, owner: 0, rank: 2, pos: { x: 0, y: 0, z: 0 } },
  { type: 'rankUp', shipId: 9, owner: 1, rank: 1, pos: { x: 0, y: 0, z: 0 } },
  { type: 'objective', phase: 'new', id: 'o1', text: 'x' },
  { type: 'objective', phase: 'done', id: 'o1', text: 'x' },
  { type: 'objective', phase: 'failed', id: 'o2', text: 'x' },
  { type: 'storyEvent', phase: 'open', id: 'e1' },
  { type: 'storyEvent', phase: 'resolved', id: 'e1', choice: 0 },
  { type: 'kill', killerId: 7, killerOwner: 0, killerType: 'fighter', victimId: 8, victimType: 'fighter', victimOwner: 1, pos: { x: 0, y: 0, z: 0 }, piloted: true },
  { type: 'kill', killerId: 3, killerOwner: 1, victimId: 8, victimType: 'fighter', victimOwner: 0, pos: { x: 0, y: 0, z: 0 }, piloted: false },
  { type: 'narrator', id: 'n1', text: 'Bienvenue, commandant.', mood: 'calme', priority: 'normal' },
  { type: 'narrator', id: 'n2', text: 'Ne touchez pas à la planète.', mood: 'agacé', priority: 'high' },
  { type: 'narrator', id: 'n3', text: 42 },
];

const pilotShip = { id: 7, owner: 0, piloted: true, dead: false, pos: { x: 0, y: 0, z: 0 }, vel: { x: 20, y: 0, z: 10 }, pilot: { thrust: 1, boost: true } };
const pilotWorld = { pilotId: 7, ships: [pilotShip], shipsById: new Map([[7, pilotShip]]) };

// No AudioContext + speech disabled: new events are silent and never throw.
check('no AudioContext: new event types are no-ops', () => {
  const a = createAudio();
  a.consume(newEvents, pilotWorld);
  a.update(0.016, camera, pilotWorld);
  a.unlock();
  a.consume(newEvents, pilotWorld);
  a.update(0.016, camera, pilotWorld);
  a.dispose();
});

check('no AudioContext: narrator with speech unavailable does not throw', () => {
  const a = createAudio();
  a.consume([{ type: 'narrator', text: 'Test', priority: 'high' }], {});
  a.dispose();
});

// Speech path: voice enabled + mock speechSynthesis; must cancel on high-priority line, duck music, never throw.
check('narrator voice: fr-FR utterance, cancel on high priority, no throw without ctx', () => {
  const spoken = [];
  let cancels = 0;
  let speaking = false;
  globalThis.localStorage = { getItem: (k) => (k === 'novara3d_voice' ? '1' : null), setItem() {} };
  globalThis.speechSynthesis = {
    get speaking() { return speaking; },
    getVoices: () => [{ lang: 'en-US', name: 'en' }, { lang: 'fr-FR', name: 'fr' }],
    speak(u) { spoken.push(u); speaking = true; },
    cancel() { cancels++; speaking = false; },
  };
  globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  try {
    const a = createAudio();
    a.consume([{ type: 'narrator', text: 'Premier', priority: 'normal' }], {});
    if (spoken.length !== 1) throw new Error('first line not spoken');
    if (spoken[0].lang !== 'fr-FR' || spoken[0].rate !== 1.02 || spoken[0].pitch !== 0.8) throw new Error('bad utterance settings');
    if (spoken[0].voice === undefined || spoken[0].voice.name !== 'fr') throw new Error('fr voice not picked');
    a.consume([{ type: 'narrator', text: 'Normal ignoré', priority: 'normal' }], {});
    if (spoken.length !== 1) throw new Error('normal line should be dropped while speaking');
    a.consume([{ type: 'narrator', text: 'Urgent', priority: 'high' }], {});
    if (cancels !== 1 || spoken.length !== 2) throw new Error('high priority did not cancel previous');
    a.dispose();
  } finally {
    delete globalThis.localStorage;
    delete globalThis.speechSynthesis;
    delete globalThis.SpeechSynthesisUtterance;
  }
});

check('narrator voice disabled by default: nothing spoken', () => {
  let spoke = 0;
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.speechSynthesis = { speaking: false, speak() { spoke++; }, getVoices: () => [], cancel() {} };
  globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  try {
    const a = createAudio();
    a.consume([{ type: 'narrator', text: 'Silence', priority: 'normal' }], {});
    if (spoke !== 0) throw new Error('spoke while voice disabled');
    a.dispose();
  } finally {
    delete globalThis.localStorage;
    delete globalThis.speechSynthesis;
    delete globalThis.SpeechSynthesisUtterance;
  }
});

// Mock AudioContext: graph path with new events, pilot engine fade in/out, ducking, no throw.
globalThis.AudioContext = FakeCtx;
check('mock AudioContext: new events + pilot engine + ducking over 600 frames', () => {
  const a = createAudio();
  a.unlock();
  for (let f = 0; f < 600; f++) {
    a.consume(f % 50 === 0 ? newEvents : [], pilotWorld);
    a.update(1 / 60, camera, pilotWorld);
  }
  // Stop piloting: engine must fade out without throwing.
  const idle = { pilotId: null, ships: [], shipsById: new Map() };
  for (let f = 0; f < 60; f++) a.update(1 / 60, camera, idle);
  a.dispose();
});

check('mock AudioContext: malformed new events do not throw', () => {
  const a = createAudio();
  a.unlock();
  a.consume([{ type: 'ability', id: 42, phase: {} }, { type: 'kill' }, { type: 'objective' }, { type: 'storyEvent' },
    { type: 'rankUp', owner: 0 }, { type: 'narrator', text: null }, { type: 'narrator' }], null);
  a.update(0.016, camera, { pilotId: 'nope', shipsById: null });
  a.update(0.016, camera, { pilotId: 3, shipsById: new Map([[3, { piloted: true, vel: null, pilot: null }]]) });
  a.dispose();
});

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exitCode = 1;
} else {
  console.log('\nall audio smoke checks passed');
}
