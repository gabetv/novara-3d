// NOVARA 3D — system happenings (2026-12-02): moments that break the routine. Pure JS.
// - raid: an AI faction jumps a strike group in at the edge of the system, straight at one of your worlds.
// - mothership: a colossal flagship (dreadnought x3 hull, drawn x1.5) with escorts; it launches fighter waves at 66 %
//   and 33 % hull; destroying it pays a big bounty.
// - comet: crosses the system in a straight line, burns every ship it touches, leaves resource caches behind.
// - solar storm: 20 s without shields for everybody (and no regen), then a burst of command energy.
// One every ~2.5-3.5 min after the first 4 min. Events: { type: 'happening', kind, phase: 'start'|'end'|'wave', ... }.
import { MAP, FEATURES } from '../config.js';
import { rng } from '../core/util.js';
import { addStrings, t as tx } from '../core/i18n.js';
import { addEvent, notify } from './world.js';
import { spawnShip, issueOrder } from './units.js';
import { addRelicAt } from './explore.js';

addStrings({
  fr: {
    'hap.raid': 'RAID ENNEMI',
    'hap.raid.sub': '{f} attaque {p} : {n} vaisseaux sortent de l’hyperespace',
    'hap.mother': 'VAISSEAU-MÈRE EN APPROCHE',
    'hap.mother.sub': 'Le {f} vise {p}. Abattez-le : grosse récompense',
    'hap.mother.wave': 'Le vaisseau-mère lance une vague de chasseurs',
    'hap.mother.down': 'VAISSEAU-MÈRE DÉTRUIT',
    'hap.mother.reward': 'Prime : +{m} métal, +{c} cristal, +{d} deutérium, +{e} énergie',
    'hap.comet': 'COMÈTE EN APPROCHE',
    'hap.comet.sub': 'Elle brûle tout sur son passage… et laisse des cristaux derrière elle',
    'hap.storm': 'TEMPÊTE SOLAIRE',
    'hap.storm.sub': '20 s sans boucliers pour tout le monde',
    'hap.storm.end': 'Fin de la tempête : +{e} énergie de commandement',
    'hap.boss': 'Vaisseau-mère',
  },
  en: {
    'hap.raid': 'ENEMY RAID',
    'hap.raid.sub': '{f} strikes {p}: {n} ships drop out of hyperspace',
    'hap.mother': 'MOTHERSHIP INBOUND',
    'hap.mother.sub': 'The {f} targets {p}. Bring it down: big bounty',
    'hap.mother.wave': 'The mothership launches a fighter wave',
    'hap.mother.down': 'MOTHERSHIP DESTROYED',
    'hap.mother.reward': 'Bounty: +{m} metal, +{c} crystal, +{d} deuterium, +{e} energy',
    'hap.comet': 'COMET INBOUND',
    'hap.comet.sub': 'It burns everything in its way… and leaves crystals behind',
    'hap.storm': 'SOLAR STORM',
    'hap.storm.sub': '20 s without shields for everybody',
    'hap.storm.end': 'Storm over: +{e} command energy',
    'hap.boss': 'Mothership',
  },
});

const FIRST = 240, GAP_MIN = 150, GAP_MAX = 210;
const EDGE = () => MAP.orbitMax + 180;

export function initHappenings(w) {
  w.hap = { nextT: FIRST, r: rng(((w.seed >>> 0) ^ 0x4a9e11) >>> 0), comet: null, stormUntil: 0, boss: null, lastMother: -1e9, count: 0 };
}

const aliveAIs = (w) => w.factions.filter((f) => f.alive && !f.player && w.planets.some((p) => p.owner === f.id));
const playerPlanets = (w) => w.planets.filter((p) => p.owner === 0);

function edgePoint(towards, r) {
  const a = Math.atan2(towards.z, towards.x) + r.range(-0.35, 0.35);
  return { x: Math.cos(a) * EDGE(), y: 0, z: Math.sin(a) * EDGE() };
}

function startRaid(w, r) {
  const ais = aliveAIs(w), mine = playerPlanets(w);
  if (!ais.length || !mine.length) return false;
  const f = ais[Math.floor(r() * ais.length)];
  // about half the raids hit another empire (AI vs AI chaos), the rest one of your worlds
  const others = w.planets.filter((p) => p.owner >= 0 && p.owner !== f.id && p.owner !== 0);
  const target = others.length && r() < 0.5 ? others[Math.floor(r() * others.length)] : mine[Math.floor(r() * mine.length)];
  const n = Math.min(10, 3 + Math.floor(w.t / 150));   // balance: was 4 + t/120 up to 14
  const pool = w.t < 420 ? ['fighter', 'fighter', 'interceptor'] : w.t < 780 ? ['interceptor', 'fighter', 'bomber', 'cruiser'] : ['cruiser', 'interceptor', 'bomber', 'destroyer'];
  const at = edgePoint(target.pos, r);
  const ids = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const s = spawnShip(w, pool[i % pool.length], f.id, { x: at.x + Math.cos(a) * 14, y: 0, z: at.z + Math.sin(a) * 14 });
    if (s) { s.noAI = true; ids.push(s.id); }
  }
  issueOrder(w, ids, { type: 'attackPlanet', planetId: target.id });
  addEvent(w, { type: 'happening', kind: 'raid', phase: 'start', owner: f.id, pos: at, planetId: target.id, n: ids.length,
    title: tx('hap.raid'), sub: tx('hap.raid.sub', { f: f.name, p: target.name, n: ids.length }) });
  return true;
}

function startMothership(w, r) {
  const ais = aliveAIs(w), mine = playerPlanets(w);
  if (!ais.length || !mine.length) return false;
  const f = ais.reduce((a, b) => (w.planets.filter((p) => p.owner === b.id).length > w.planets.filter((p) => p.owner === a.id).length ? b : a));
  const target = w.planets[w.factions[0].homeId] && w.planets[w.factions[0].homeId].owner === 0 ? w.planets[w.factions[0].homeId] : mine[0];
  const at = edgePoint(target.pos, r);
  const boss = spawnShip(w, 'dreadnought', f.id, at);
  if (!boss) return false;
  boss.boss = true; boss.noAI = true; boss.scale = 1.5;
  boss.hullMax *= 3; boss.hull = boss.hullMax; boss.shieldMax *= 2; boss.shield = boss.shieldMax;
  const ids = [boss.id];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const s = spawnShip(w, 'fighter', f.id, { x: at.x + Math.cos(a) * 30, y: 0, z: at.z + Math.sin(a) * 30 });
    if (s) { s.noAI = true; ids.push(s.id); }
  }
  issueOrder(w, ids, { type: 'attackPlanet', planetId: target.id });
  w.hap.boss = { id: boss.id, owner: f.id, waves: 0, name: tx('hap.boss') };
  w.hap.lastMother = w.t;
  addEvent(w, { type: 'happening', kind: 'mothership', phase: 'start', owner: f.id, pos: at, shipId: boss.id,
    title: tx('hap.mother'), sub: tx('hap.mother.sub', { f: f.name, p: target.name }) });
  return true;
}

function startComet(w, r) {
  const a = r() * Math.PI * 2, off = r.range(-260, 260);
  const dir = { x: -Math.cos(a), z: -Math.sin(a) };
  const side = { x: -dir.z, z: dir.x };
  const L = EDGE() + 150;
  const pos = { x: Math.cos(a) * L + side.x * off, y: 0, z: Math.sin(a) * L + side.z * off };
  w.hap.comet = { pos, vel: { x: dir.x * 34, y: 0, z: dir.z * 34 }, r: 36, life: (2 * L) / 34, dropped: 0 };
  addEvent(w, { type: 'happening', kind: 'comet', phase: 'start', pos: { ...pos }, title: tx('hap.comet'), sub: tx('hap.comet.sub') });
  return true;
}

function startStorm(w) {
  w.hap.stormUntil = w.t + 20;
  for (const s of w.ships) if (!s.dead) s.shield = 0;
  addEvent(w, { type: 'happening', kind: 'storm', phase: 'start', title: tx('hap.storm'), sub: tx('hap.storm.sub') });
  return true;
}

export function stepHappenings(w, dt) {
  const H = w.hap;
  if (!H || w.outcome || FEATURES.happenings === false || w.campaign) return;   // campaign: scripted encounters only
  // ---- running happenings
  if (H.comet) {
    const c = H.comet;
    c.pos.x += c.vel.x * dt; c.pos.z += c.vel.z * dt; c.life -= dt;
    for (const s of w.ships) {
      if (s.dead) continue;
      if ((s.pos.x - c.pos.x) ** 2 + (s.pos.z - c.pos.z) ** 2 < c.r * c.r) {
        s.shield = 0;
        s.hull -= 80 * dt;
        if (s.hull <= 0 && !s.dead) { s.hull = 0; s.dead = true; addEvent(w, { type: 'kill', killerId: null, killerOwner: -1, victimId: s.id, victimType: s.type, victimOwner: s.owner, pos: { ...s.pos } }); }
      }
    }
    // crystals left in the wake (three caches along the way)
    const done = 1 - c.life / ((2 * (EDGE() + 150)) / 34);
    if (c.dropped < 3 && done > 0.3 + c.dropped * 0.2 && Math.hypot(c.pos.x, c.pos.z) < MAP.orbitMax) {
      c.dropped++;
      addRelicAt(w, 'cache', { x: c.pos.x - c.vel.x * 1.5, y: 0, z: c.pos.z - c.vel.z * 1.5 });
    }
    if (c.life <= 0) { H.comet = null; addEvent(w, { type: 'happening', kind: 'comet', phase: 'end' }); }
  }
  if (H.stormUntil > 0 && w.t >= H.stormUntil) {
    H.stormUntil = 0;
    for (const f of w.factions) if (f.cmd) f.cmd.energy = Math.min(f.cmd.max || 100, f.cmd.energy + 40);
    addEvent(w, { type: 'happening', kind: 'storm', phase: 'end' });
    notify(w, tx('hap.storm.end', { e: 40 }), 'good', 0, 'hap');
  }
  if (H.boss) {
    const b = w.shipsById.get(H.boss.id);
    if (!b || b.dead) {
      // the mothership is gone: the player gets the bounty if it was not just lost in a comet
      const f = w.factions[0];
      const m = 900, c = 550, d = 300, e = 60;
      f.res.metal += m; f.res.crystal += c; f.res.deut += d;
      if (f.cmd) f.cmd.energy = Math.min(f.cmd.max || 100, f.cmd.energy + e);
      addEvent(w, { type: 'happening', kind: 'mothership', phase: 'end', title: tx('hap.mother.down'), sub: tx('hap.mother.reward', { m, c, d, e }), pos: b ? { ...b.pos } : null });
      H.boss = null;
    } else {
      const frac = b.hull / b.hullMax;
      if ((H.boss.waves === 0 && frac < 0.66) || (H.boss.waves === 1 && frac < 0.33)) {
        H.boss.waves++;
        const ids = [];
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const s = spawnShip(w, 'fighter', b.owner, { x: b.pos.x + Math.cos(a) * 26, y: 0, z: b.pos.z + Math.sin(a) * 26 });
          if (s) { s.noAI = true; ids.push(s.id); }
        }
        addEvent(w, { type: 'happening', kind: 'mothership', phase: 'wave', pos: { ...b.pos } });
        notify(w, tx('hap.mother.wave'), 'bad', 0, 'hap');
      }
    }
  }
  // ---- schedule the next one
  if (w.t < H.nextT) return;
  const r = H.r;
  H.nextT = w.t + r.range(GAP_MIN, GAP_MAX);
  const kinds = ['raid', 'comet', 'storm', 'raid'];
  if (w.t > 480 && !H.boss && w.t - H.lastMother > 480) kinds.push('mothership', 'mothership');
  if (H.comet) kinds.splice(kinds.indexOf('comet'), 1);
  const k = kinds[Math.floor(r() * kinds.length)];
  const ok = k === 'raid' ? startRaid(w, r) : k === 'mothership' ? startMothership(w, r) : k === 'comet' ? startComet(w, r) : startStorm(w);
  if (ok) H.count++;
}
