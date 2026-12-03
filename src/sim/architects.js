// NOVARA 3D — phase 6 (2026-12-02): a technology zone. Pure JS, never imports three.js.
// An extinct civilisation of our own invention, the Architects, left a sleeping city-ship beside the island of one
// ocean world (or temperate, if no ocean). Once the world is found, its rooms can be woken one by one from the
// surface view (like an expedition: the world must be yours or have one of your ships in orbit, costs deuterium and
// time). Rooms: control (wakes the city, required first), shield generator (a huge dome on that world while you own
// it), transit arch (jump a fleet between your home world and the city), archives (two free technology levels), and
// the Architects' yard (unlocks the Guardian, a unique ship). Original designs and names only.
import { SHIPS } from '../data.js';
import { rng } from '../core/util.js';
import { addStrings, t as tx } from '../core/i18n.js';
import { addEvent, notify } from './world.js';
import { issueOrder } from './units.js';
import { grantFreeTech } from './tech.js';
import { refreshDefense } from './economy.js';
import { canReach } from './expeditions.js';

addStrings({
  fr: {
    'ar.city': 'Cité des Architectes', 'ar.found': 'Une cité des Architectes repose sur {p}',
    'ar.found.sub': 'Une civilisation disparue a laissé sa technologie. Visitez la surface pour réveiller ses salles.',
    'ar.r.control': 'Salle de contrôle', 'ar.r.control.d': 'Réveille la cité : lumières, énergie, accès aux autres salles.',
    'ar.r.shield': 'Générateur de bouclier', 'ar.r.shield.d': 'Tant que la planète est à vous : un dôme immense (bouclier ×3, régénération rapide).',
    'ar.r.arch': 'Arche de transit', 'ar.r.arch.d': 'Saut instantané d’une flotte entre votre monde natal et la cité (recharge 90 s).',
    'ar.r.archives': 'Archives', 'ar.r.archives.d': 'Le savoir des Architectes : deux niveaux de technologie gratuits.',
    'ar.r.yard': 'Chantier des Architectes', 'ar.r.yard.d': 'Débloque le Gardien, un vaisseau unique (chantier niveau 3).',
    'ar.wake': 'Réveiller ({d} deutérium, {s})', 'ar.waking': 'Réveil en cours : {p} %', 'ar.awake': 'Active',
    'ar.needControl': 'Réveillez d’abord la salle de contrôle',
    'ar.done': '{r} de la cité des Architectes est active !',
    'ar.jump.toCity': 'Ouvrir l’arche : flotte du monde natal → cité', 'ar.jump.toHome': 'Ouvrir l’arche : flotte de la cité → monde natal',
    'ar.jump.cd': 'Arche en recharge : {s} s', 'ar.jump.none': 'Aucun vaisseau disponible près du départ', 'ar.jumped': 'Saut par l’arche : {n} vaisseaux',
  },
  en: {
    'ar.city': 'City of the Architects', 'ar.found': 'A city of the Architects lies on {p}',
    'ar.found.sub': 'A vanished civilisation left its technology behind. Visit the surface to wake its rooms.',
    'ar.r.control': 'Control room', 'ar.r.control.d': 'Wakes the city: lights, power, access to the other rooms.',
    'ar.r.shield': 'Shield generator', 'ar.r.shield.d': 'While the planet is yours: a huge dome (shield ×3, fast regeneration).',
    'ar.r.arch': 'Transit arch', 'ar.r.arch.d': 'Instant jump of a fleet between your home world and the city (90 s recharge).',
    'ar.r.archives': 'Archives', 'ar.r.archives.d': 'The Architects’ knowledge: two free technology levels.',
    'ar.r.yard': 'Architects’ yard', 'ar.r.yard.d': 'Unlocks the Guardian, a unique ship (shipyard level 3).',
    'ar.wake': 'Wake ({d} deuterium, {s})', 'ar.waking': 'Waking: {p}%', 'ar.awake': 'Active',
    'ar.needControl': 'Wake the control room first',
    'ar.done': '{r} of the Architects’ city is active!',
    'ar.jump.toCity': 'Open the arch: home fleet → city', 'ar.jump.toHome': 'Open the arch: city fleet → home world',
    'ar.jump.cd': 'Arch recharging: {s} s', 'ar.jump.none': 'No ship available near the departure', 'ar.jumped': 'Arch jump: {n} ships',
  },
});

export const ROOMS = ['control', 'shield', 'arch', 'archives', 'yard'];
const COST = { control: 40, shield: 80, arch: 100, archives: 70, yard: 110 };   // audit: deuterium was a wall (590 -> 400)
const TIME = { control: 25, shield: 35, arch: 40, archives: 30, yard: 45 };
export const roomName = (r) => tx(`ar.r.${r}`);
export const roomDesc = (r) => tx(`ar.r.${r}.d`);
export const roomCost = (r) => COST[r];
export const roomTime = (r) => TIME[r];

export function initArchitects(w) {
  if (SHIPS.guardian) SHIPS.guardian.unlocked = false;   // SHIPS is shared: reset for every new world
  const r = rng(((w.seed >>> 0) ^ 0xa4c417) >>> 0);
  const home = w.planets[w.factions[0].homeId];
  const pool = w.planets.filter((p) => !p.home && (p.type === 'ocean' || p.type === 'terran'));
  if (!pool.length) { w.arch = null; return; }
  // not the nearest worlds: it is worth an expedition
  pool.sort((a, b) => Math.hypot(b.pos.x - home.pos.x, b.pos.z - home.pos.z) - Math.hypot(a.pos.x - home.pos.x, a.pos.z - home.pos.z));
  const p = pool[Math.floor(r() * Math.min(3, pool.length))];
  p.trait = 'architects';
  refreshDefense(w, p, true);   // audit: a 'fortified moon' bonus must not survive the trait swap
  w.arch = { pid: p.id, rooms: Object.fromEntries(ROOMS.map((k) => [k, { state: 'sleep', t: 0, total: 0 }])), found: false, jumpCd: 0 };
}

export const archPlanet = (w) => (w.arch ? w.planets[w.arch.pid] : null);
export const roomsAwake = (w) => (w.arch ? ROOMS.filter((k) => w.arch.rooms[k].state === 'awake').length : 0);

export function roomCheck(w, room) {
  const A = w.arch;
  if (!A) return '?';
  const R = A.rooms[room];
  if (R.state !== 'sleep') return tx('ar.awake');
  if (room !== 'control' && A.rooms.control.state !== 'awake') return tx('ar.needControl');
  const p = archPlanet(w);
  if (!canReach(w, p)) return tx('ex.need');
  if (w.factions[0].res.deut < COST[room]) return tx('col.err.res');
  return null;
}
export function wakeRoom(w, room) {
  const why = roomCheck(w, room);
  if (why) return { ok: false, error: why };
  w.factions[0].res.deut -= COST[room];
  const R = w.arch.rooms[room];
  R.state = 'waking'; R.t = TIME[room]; R.total = TIME[room];
  addEvent(w, { type: 'archRoom', room, phase: 'start' });
  return { ok: true, error: null };
}

function applyRoom(w, room) {
  const p = archPlanet(w);
  if (room === 'archives') { grantFreeTech(w, 0); grantFreeTech(w, 0); }
  if (room === 'yard' && SHIPS.guardian) SHIPS.guardian.unlocked = true;
  if (room === 'shield') refreshDefense(w, p);
}

/** the city's shield room: a huge dome on the city's world while the player owns it (economy.refreshDefense asks) */
export function archDomeBonus(w, p) {
  return w && w.arch && p && p.id === w.arch.pid && p.owner === 0 && w.arch.rooms.shield.state === 'awake' ? 3 : 1;
}

export function stepArchitects(w, dt) {
  const A = w.arch;
  if (!A) return;
  const p = archPlanet(w);
  if (!A.found && p.known) {
    A.found = true;
    addEvent(w, { type: 'happening', kind: 'architects', phase: 'start', pos: { ...p.pos }, planetId: p.id, title: tx('ar.found', { p: p.name }), sub: tx('ar.found.sub') });
  }
  if (A.jumpCd > 0) A.jumpCd = Math.max(0, A.jumpCd - dt);
  for (const k of ROOMS) {
    const R = A.rooms[k];
    if (R.state !== 'waking') continue;
    R.t -= dt;
    if (R.t <= 0) {
      R.state = 'awake'; R.t = 0;
      applyRoom(w, k);
      addEvent(w, { type: 'archRoom', room: k, phase: 'done', pos: { ...p.pos } });
      notify(w, tx('ar.done', { r: roomName(k) }), 'good', 0, 'arch');
    }
  }
}

/** transit arch: every player ship near the departure (not piloted) jumps next to the other end */
export function archJump(w, toCity) {
  const A = w.arch;
  if (!A || A.rooms.arch.state !== 'awake') return { ok: false, error: '?' };
  if (A.jumpCd > 0) return { ok: false, error: tx('ar.jump.cd', { s: Math.ceil(A.jumpCd) }) };
  const home = w.planets[w.factions[0].homeId], city = archPlanet(w);
  const from = toCity ? home : city, to = toCity ? city : home;
  const R2 = (from.radius * 4 + 120) ** 2;
  const ships = w.ships.filter((s) => !s.dead && s.owner === 0 && !s.piloted && (s.pos.x - from.pos.x) ** 2 + (s.pos.z - from.pos.z) ** 2 < R2);
  if (!ships.length) return { ok: false, error: tx('ar.jump.none') };
  const d = to.radius * 2.6 + 14;
  ships.forEach((s, i) => {
    const a = (i / ships.length) * Math.PI * 2;
    s.pos.x = to.pos.x + Math.cos(a) * d; s.pos.z = to.pos.z + Math.sin(a) * d; s.pos.y = 0;
    s.ppos.x = s.pos.x; s.ppos.z = s.pos.z; s.vel.x = s.vel.z = 0;
  });
  issueOrder(w, ships.map((s) => s.id), { type: 'defend', planetId: to.id });
  A.jumpCd = 90;
  addEvent(w, { type: 'archJump', from: { ...from.pos }, to: { ...to.pos }, n: ships.length });
  notify(w, tx('ar.jumped', { n: ships.length }), 'good', 0, 'arch');
  return { ok: true, error: null };
}

export function roomProgress(w, room) {
  const R = w.arch && w.arch.rooms[room];
  return R && R.state === 'waking' ? 1 - R.t / R.total : R && R.state === 'awake' ? 1 : 0;
}
