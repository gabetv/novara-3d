// NOVARA 3D — campaign (2026-12-03, player: "script everything: moments where we capture planets, meet rivals of
// about our level or a bit harder so we have to build armies, big wow battles with a real impact").
// Pure JS, never imports three.js. The campaign replaces the sandbox pacing (random objectives, random choice events,
// raids, domination victory) with chapters. The AI empires sleep until the story wakes them; the rival's fleets are
// scripted waves sized from the player's own fleet power (about even, then a bit stronger), so every battle is a
// real fight. UI: 'campaign' events (chapter cards, render/ui side), objectives in w.objectives (HUD panel).
import { SHIPS } from '../data.js';
import { spawnShip, issueOrder } from './units.js';
import { shipPower } from './combat.js';
import { addEvent, notify, planetPosAt } from './world.js';
import { refreshDefense } from './economy.js';
import { addStrings, t } from '../core/i18n.js';

addStrings({
  fr: {
    'cp.ch1': 'Chapitre I', 'cp.ch1.t': 'Premiers mondes', 'cp.ch1.s': 'Le système est à prendre. Commencez par les mondes indépendants.',
    'cp.ch2': 'Chapitre II', 'cp.ch2.t': 'Le Syndicat', 'cp.ch2.s': 'Une patrouille d’Orion a franchi notre frontière.',
    'cp.ch3': 'Chapitre III', 'cp.ch3.t': 'Avant l’orage', 'cp.ch3.s': 'Orion rassemble une armada. Préparez la flotte.',
    'cp.ch4': 'Chapitre IV', 'cp.ch4.t': 'L’Assaut', 'cp.ch4.s': 'L’armada d’Orion fond sur {p}.',
    'cp.ch5': 'Chapitre V', 'cp.ch5.t': 'Contre-attaque', 'cp.ch5.s': 'Portez la guerre jusqu’à {p}, le monde natal d’Orion.',
    'cp.ch6': 'Chapitre VI', 'cp.ch6.t': 'La Brèche', 'cp.ch6.s': 'Au bord du système, l’espace se déchire…',
    'cp.o.capture': 'Capturez {n} mondes indépendants',
    'cp.o.patrol': 'Détruisez la patrouille d’Orion près de {p}',
    'cp.o.power': 'Renforcez la flotte avant l’arrivée de l’armada',
    'cp.o.assault': 'Défendez {p} : détruisez l’armada',
    'cp.o.retake': 'Reprenez {p}',
    'cp.o.counter': 'Prenez {p}, le monde natal d’Orion',
    'cp.o.breach': 'Envoyez une armada dans la Brèche (puissance {n})',
    'cp.ch7': 'Chapitre VII', 'cp.ch7.t': 'Au-delà du Voile', 'cp.ch7.s': 'La Ceinture extérieure. L’Hégémonie Vael y règne depuis toujours.',
    'cp.ch8': 'Chapitre VIII', 'cp.ch8.t': 'Le Bastion d’Érèbe', 'cp.ch8.s': 'Le vaisseau amiral de la Reine garde Érèbe. Bataille en orbite basse.',
    'cp.o.colony': 'Prenez {p}, l’avant-poste Vael',
    'cp.o.capital': 'Prenez Érèbe, la capitale Vael',
    'cp.n.transit': 'La flotte traverse la Brèche !',
    'cp.n.flagship': 'Le vaisseau amiral de la Reine entre dans la bataille !',
    'cp.n.win': 'Érèbe est tombée. Le système entier est à vous.',
    'cp.n.veil': 'Le Voile bloque le passage : seule la Brèche mène au-delà.',
    'cp.n.funds': 'Le Conseil débloque des fonds de guerre : +{m} métal, +{c} cristal',
    'cp.n.armada': 'Armada d’Orion en approche : {n} vaisseaux !',
    'cp.n.rout': 'L’armada est brisée ! Les survivants battent en retraite.',
    'cp.n.lost': '{p} est tombée. Reprenez-la !',
    'cp.n.orionDown': 'Le Syndicat d’Orion est vaincu.',
  },
  en: {
    'cp.ch1': 'Chapter I', 'cp.ch1.t': 'First worlds', 'cp.ch1.s': 'The system is there for the taking. Start with the independent worlds.',
    'cp.ch2': 'Chapter II', 'cp.ch2.t': 'The Syndicate', 'cp.ch2.s': 'An Orion patrol has crossed our border.',
    'cp.ch3': 'Chapter III', 'cp.ch3.t': 'Before the storm', 'cp.ch3.s': 'Orion is gathering an armada. Ready the fleet.',
    'cp.ch4': 'Chapter IV', 'cp.ch4.t': 'The Assault', 'cp.ch4.s': 'The Orion armada falls upon {p}.',
    'cp.ch5': 'Chapter V', 'cp.ch5.t': 'Counter-attack', 'cp.ch5.s': 'Take the war to {p}, Orion’s home world.',
    'cp.ch6': 'Chapter VI', 'cp.ch6.t': 'The Breach', 'cp.ch6.s': 'At the edge of the system, space is tearing open…',
    'cp.o.capture': 'Capture {n} independent worlds',
    'cp.o.patrol': 'Destroy the Orion patrol near {p}',
    'cp.o.power': 'Strengthen the fleet before the armada arrives',
    'cp.o.assault': 'Defend {p}: destroy the armada',
    'cp.o.retake': 'Retake {p}',
    'cp.o.counter': 'Take {p}, Orion’s home world',
    'cp.o.breach': 'Send an armada into the Breach (power {n})',
    'cp.ch7': 'Chapter VII', 'cp.ch7.t': 'Beyond the Veil', 'cp.ch7.s': 'The Outer Reach. The Vael Hegemony has always ruled here.',
    'cp.ch8': 'Chapter VIII', 'cp.ch8.t': 'The Bastion of Erebos', 'cp.ch8.s': 'The Queen’s flagship guards Erebos. A battle in low orbit.',
    'cp.o.colony': 'Take {p}, the Vael outpost',
    'cp.o.capital': 'Take Erebos, the Vael capital',
    'cp.n.transit': 'The fleet passes through the Breach!',
    'cp.n.flagship': 'The Queen’s flagship joins the battle!',
    'cp.n.win': 'Erebos has fallen. The whole system is yours.',
    'cp.n.veil': 'The Veil blocks the way: only the Breach leads beyond.',
    'cp.n.funds': 'The Council releases war funds: +{m} metal, +{c} crystal',
    'cp.n.armada': 'Orion armada inbound: {n} ships!',
    'cp.n.rout': 'The armada is broken! The survivors fall back.',
    'cp.n.lost': '{p} has fallen. Take it back!',
    'cp.n.orionDown': 'The Orion Syndicate is defeated.',
  },
});

const RIVAL = 1;                       // the Orion Syndicate is the zone-1 rival
const DIFF_K = { facile: 0.85, normal: 1.1, difficile: 1.3 };   // armada strength vs the player's fleet
const CAP = [7, 16, 28];             // ships per wave (readable fights, phone frame rate): heavier hulls fill the rest
const TIERS = [
  ['fighter', 'interceptor', 'interceptor', 'bomber'],
  ['fighter', 'fighter', 'interceptor', 'interceptor', 'bomber', 'cruiser'],
  ['fighter', 'interceptor', 'interceptor', 'bomber', 'cruiser', 'cruiser', 'frigate', 'destroyer'],
];

/** power of a fresh ship of this type (same unit as combat.shipPower) */
function typePower(type) {
  const d = SHIPS[type];
  if (!d) return 0;
  return (d.hull + d.shield) * (d.weapon.damage / d.weapon.cooldown) / 1000;
}
export function fleetPower(w, owner) {
  let p = 0;
  for (const s of w.ships) if (!s.dead && s.owner === owner) p += shipPower(s);
  return p;
}
/** a list of ship types whose total power reaches `power` (capital ships first at the top tier) */
function compose(power, tier, rand, minN = 6) {
  const pool = TIERS[Math.min(TIERS.length - 1, tier)];
  const out = [];
  let p = 0;
  if (tier >= 2 && power > typePower('destroyer') * 2.2) { out.push('destroyer'); p += typePower('destroyer'); }
  const cap = CAP[Math.min(CAP.length - 1, tier)];
  // pacing pass (sim: an armada came out at x3.4 the player's fleet): reach the target, overshoot at most ~8 %
  const lightest = pool.reduce((a, b) => (typePower(b) < typePower(a) ? b : a), pool[0]);
  while (p < power && out.length < cap) {
    let ty = pool[Math.floor(rand() * pool.length)];
    if (p + typePower(ty) > power * 1.08) ty = lightest;
    if (p + typePower(ty) > power * 1.08 && out.length) break;
    out.push(ty); p += typePower(ty);
  }
  // still short (ship cap reached): swap light hulls for heavier ones without passing the target
  const byPow = pool.slice().sort((a, b) => typePower(b) - typePower(a));
  for (let i = 0; i < out.length && p < power * 0.95; i++) {
    for (const h of byPow) {
      const d = typePower(h) - typePower(out[i]);
      if (d > 0 && p + d <= power * 1.08) { p += d; out[i] = h; break; }
    }
  }
  // a wave is a fleet, never one lone hull: light craft fill up to minN (a "patrol" of one cruiser read as nothing)
  while (out.length < minN) out.push(lightest);
  return out;
}

export function initCampaign(w) {
  let seed = (w.seed >>> 0) || 1;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  w.campaign = { ch: -1, t: 0, chT: 0, next: 6, obj: null, wave: null, rand, n: 0, flags: {} };
  for (const f of w.factions) if (!f.player && f.id !== 0) f.dormant = true;   // the empires sleep until the story wakes them
  buildOuterReach(w, rand);
}

/* ---------- the Outer Reach (zone 2): six worlds beyond the Veil, reached through the Breach ---------- */
export const VEIL_R = 1210, REACH_R = 1290;   // zone-1 ships stay inside VEIL_R, zone-2 ships outside REACH_R, until the Breach opens
const FAR = [
  // [name, type, radius, orbit r, angle offset from the Breach, owner (2 Vael, 3 Nyx, -1 independent), role]
  ['Érèbe', 'terran', 62, 1690, 0.12, 2, 'capital'],
  ['Vélura', 'desert', 26, 1440, -0.42, 2, 'colony'],
  ['Nyxara', 'ice', 30, 1620, 0.95, 3, 'capital'],
  ['Kethis', 'volcanic', 24, 1410, 0.62, 3, 'colony'],
  ['Ondal', 'ocean', 27, 1390, 0.2, -1, ''],
  ['Sombral', 'gas', 42, 1560, -0.95, -1, ''],
];
function buildOuterReach(w, rand) {
  const C = w.campaign;
  const home = w.planets[w.factions[0].homeId];
  const a0 = Math.atan2(home.pos.z, home.pos.x) + Math.PI * 0.62;   // the Breach: well away from the player's home
  C.bh = { x: Math.cos(a0) * 1080, z: Math.sin(a0) * 1080, r: 26 };
  C.exit = { x: Math.cos(a0) * 1345, z: Math.sin(a0) * 1345 };
  // the zone-1 homes of Vael and Nyx become independent worlds (their empires live beyond the Veil)
  for (const fid of [2, 3]) {
    const f = w.factions[fid];
    if (!f) continue;
    const old = w.planets[f.homeId];
    if (old) { old.owner = -1; old.home = false; old.name = old.name; refreshDefense(w, old, true); }
    for (const s of w.ships) if (s.owner === fid) { s.dead = true; s.hull = 0; }
  }
  const slots = (n) => Array.from({ length: n }, () => ({ b: null, lvl: 0 }));
  for (const [name, type, radius, r, da, owner, role] of FAR) {
    const id = w.planets.length;
    const p = {
      id, name, type, radius, far: true,
      orbit: { r, speed: (Math.PI * 2) / 14000, phase: a0 + da, incl: 0 },
      pos: { x: 0, y: 0, z: 0 }, owner, home: role === 'capital',
      slots: slots(role === 'capital' ? 8 : 5), queue: [],
      defense: { turretHp: 0, turretHpMax: 0, dome: 0, domeMax: 0, dps: 0, range: 0 },
      capture: { by: -1, p: 0 }, rally: null, spin: 0.02 + rand() * 0.03, known: false,
    };
    if (role === 'capital') {
      p.slots[0] = { b: 'metalMine', lvl: 3 }; p.slots[1] = { b: 'crystalMine', lvl: 2 }; p.slots[2] = { b: 'shipyard', lvl: 3 };
      p.slots[3] = { b: 'turret', lvl: 2 }; p.slots[4] = { b: 'turret', lvl: 2 }; p.slots[5] = { b: 'shieldDome', lvl: 1 };
      if (owner >= 0 && w.factions[owner]) w.factions[owner].homeId = id;
    } else if (role === 'colony') {
      p.slots[0] = { b: 'turret', lvl: 2 }; p.slots[1] = { b: 'metalMine', lvl: 2 };
    } else {
      p.slots[0] = { b: 'turret', lvl: 2 }; p.slots[1] = { b: 'deutRig', lvl: 2 };
    }
    planetPosAt(p, w.t, p.pos);
    w.planets.push(p);
    refreshDefense(w, p, true);
    if (role === 'capital') C.flags[owner === 2 ? 'vaelCap' : 'nyxCap'] = id;
    if (owner === 2 && role === 'colony') C.flags.vaelCol = id;
  }
  // a home guard for each Reach empire (asleep until its chapter)
  for (const fid of [2, 3]) {
    const cap = w.planets[w.factions[fid].homeId];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, d = cap.radius * 2.6 + 14;
      const sh = spawnShip(w, i < 2 ? 'cruiser' : 'interceptor', fid, { x: cap.pos.x + Math.cos(a) * d, y: 0, z: cap.pos.z + Math.sin(a) * d });
      sh.far = true;
    }
  }
}
/** the Veil: an impassable shell between the two zones until the Breach opens (sim/units.js asks) */
export function veilConstrain(w, s) {
  const C = w.campaign;
  if (!C || C.flags.breachOpen) return;
  const r = Math.hypot(s.pos.x, s.pos.z);
  if (!s.far && r > VEIL_R) { const k = VEIL_R / r; s.pos.x *= k; s.pos.z *= k; if (s.owner === 0 && !C.flags.veilNoted) { C.flags.veilNoted = true; notify(w, t('cp.n.veil'), 'warn', 0, 'campaign'); } }
  else if (s.far && r < REACH_R && r > 1e-3) { const k = REACH_R / r; s.pos.x *= k; s.pos.z *= k; }
}

/* ---------- objectives (shown by the HUD like the sandbox ones; no timer unless the chapter has one) ---------- */
function setObjective(w, text, goal, planetId = null, timer = 0) {
  const C = w.campaign;
  if (C.obj && C.obj.state === 'active') { C.obj.state = 'done'; C.obj.endedT = w.t; }
  const o = {
    id: `c${++C.n}`, kind: 'campaign', text, progress: 0, goal, startT: w.t,
    expiresT: timer > 0 ? w.t + timer : Infinity, noTimer: !(timer > 0),
    reward: null, state: 'active', bonus: false, endedT: null, planetId,
  };
  w.objectives.push(o);
  C.obj = o;
  addEvent(w, { type: 'objective', phase: 'new', id: o.id, text });
  return o;
}
function doneObjective(w, reward) {
  const C = w.campaign, o = C.obj;
  if (!o || o.state !== 'active') return;
  o.state = 'done'; o.endedT = w.t;
  if (reward) { const r = w.factions[0].res; r.metal += reward.metal || 0; r.crystal += reward.crystal || 0; r.deut += reward.deut || 0; }
  addEvent(w, { type: 'objective', phase: 'done', id: o.id, text: o.text });
}
function chapter(w, ch, vars = {}) {
  const C = w.campaign;
  C.ch = ch; C.chT = 0;
  addEvent(w, { type: 'campaign', phase: 'chapter', ch, kicker: t(`cp.ch${ch + 1}`), title: t(`cp.ch${ch + 1}.t`), sub: t(`cp.ch${ch + 1}.s`, vars) });
}

/* ---------- scripted waves ---------- */
function spawnWave(w, owner, types, target, from, spread = 1) {
  const dx = target.pos.x - from.x, dz = target.pos.z - from.z, L = Math.hypot(dx, dz) || 1;
  const ux = dx / L, uz = dz / L;
  const D = target.radius * 4 + 300;
  const ids = [];
  const groups = spread > 1 ? 2 : 1;
  types.forEach((ty, i) => {
    const g = i % groups, side = groups > 1 ? (g ? 1 : -1) : 0;
    // the pincer: two groups 50° apart; inside a group, ranks of 6
    const a = Math.atan2(-uz, -ux) + side * 0.45;
    const row = Math.floor(i / groups / 6), col = (i / groups) % 6;
    const cx = target.pos.x + Math.cos(a) * (D + row * 14), cz = target.pos.z + Math.sin(a) * (D + row * 14);
    const px = -Math.sin(a), pz = Math.cos(a);
    const s = spawnShip(w, ty, owner, { x: cx + px * (col - 2.5) * 9, y: (row % 2) * 3, z: cz + pz * (col - 2.5) * 9 });
    s.yaw = Math.atan2(target.pos.z - s.pos.z, target.pos.x - s.pos.x);
    s.campaign = true;
    ids.push(s.id);
  });
  issueOrder(w, ids, { type: 'attackPlanet', planetId: target.id });
  return { ids, total: ids.length, owner, targetId: target.id };
}
function waveAlive(w, wave) {
  let n = 0;
  for (const id of wave.ids) { const s = w.shipsById.get(id); if (s && !s.dead) n++; }
  return n;
}

/* ---------- helpers ---------- */
const playerPlanets = (w) => w.planets.filter((p) => p.owner === 0);
function nearestIndependent(w) {
  const home = w.planets[w.factions[0].homeId];
  let best = null, bs = Infinity;
  for (const p of w.planets) {
    if (p.owner !== -1 || p.far) continue;
    // score: distance plus a heavy price per point of defence (turret hp x dps), so a fortress is never the pick
    const d = Math.hypot(p.pos.x - home.pos.x, p.pos.z - home.pos.z);
    const def = ((p.defense.turretHp || 0) + (p.defense.dome || 0)) * (p.defense.dps || 0) / 1000;
    const sc = d + def * 60 + (p.known ? 0 : 150);
    if (sc < bs) { bs = sc; best = p; }
  }
  return best;
}
/** the player's most exposed world: closest to the rival's home */
function frontWorld(w) {
  const rh = w.planets[w.factions[RIVAL].homeId];
  let best = null, bd = Infinity;
  for (const p of playerPlanets(w)) {
    const d = Math.hypot(p.pos.x - rh.pos.x, p.pos.z - rh.pos.z) - (p.home ? 120 : 0);   // a bit less eager on the capital
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export function stepCampaign(w, dt) {
  const C = w.campaign;
  if (!C || w.outcome) return;
  C.t += dt; C.chT += dt;
  if (C.next > 0) { C.next -= dt; if (C.next <= 0) advance(w); return; }
  const rival = w.factions[RIVAL];
  const o = C.obj;
  switch (C.ch) {
    case 0: {   // First worlds: capture independents
      const owned = playerPlanets(w).length - 1;
      o.progress = Math.min(o.goal, owned);
      const tg = nearestIndependent(w);
      o.planetId = tg ? tg.id : null;
      if (owned >= o.goal) { doneObjective(w, { metal: 350, crystal: 180 }); C.next = 5; }
      break;
    }
    case 1: {   // Contact: destroy the patrol
      const alive = waveAlive(w, C.wave);
      o.progress = C.wave.total - alive;
      if (alive === 0) { doneObjective(w, { metal: 250, crystal: 120, deut: 30 }); C.next = 6; }
      break;
    }
    case 2: {   // Before the storm: build up (timer)
      o.progress = Math.min(o.goal, Math.round(fleetPower(w, 0)));
      if (w.t >= o.expiresT || o.state !== 'active' || fleetPower(w, 0) >= o.goal * 1.25) { doneObjective(w); C.next = 2; }
      break;
    }
    case 3: {   // The Assault
      const alive = waveAlive(w, C.wave);
      o.progress = C.wave.total - alive;
      const tgt = w.planets[C.wave.targetId];
      if (tgt && tgt.owner !== 0 && !C.flags.lostNoted) { C.flags.lostNoted = true; notify(w, t('cp.n.lost', { p: tgt.name }), 'bad', 0, 'campaign'); }
      if (alive <= Math.ceil(C.wave.total * 0.15)) {
        // rout: the last ships flee and vanish at the edge
        for (const id of C.wave.ids) {
          const s = w.shipsById.get(id);
          if (s && !s.dead) issueOrder(w, [id], { type: 'move', point: { x: s.pos.x * 3, y: 0, z: s.pos.z * 3 } });
        }
        notify(w, t('cp.n.rout'), 'good', 0, 'campaign');
        doneObjective(w, { metal: 600, crystal: 320, deut: 80 });
        C.flags.retake = tgt && tgt.owner !== 0 ? tgt.id : null;
        C.next = 8;
      }
      break;
    }
    case 4: {   // Counter-attack: take Orion's home world (and any retake first is optional)
      const rh = w.planets[rival.homeId];
      if (rh && rh.owner === 0) {
        doneObjective(w, { metal: 900, crystal: 500, deut: 150 });
        notify(w, t('cp.n.orionDown'), 'good', 0, 'campaign');
        C.next = 6;
      }
      // a reinforcement wave comes once if the siege drags on
      if (!C.flags.reinf && C.chT > 150) {
        C.flags.reinf = true;
        const P = Math.max(6, fleetPower(w, 0) * 0.3);
        C.reinf = spawnWave(w, RIVAL, compose(P, 1, C.rand), rh, { x: rh.pos.x * 1.6, z: rh.pos.z * 1.6 });
      }
      break;
    }
    case 5: {   // The Breach: gather an armada at the black hole
      const B = C.bh;
      let P = 0;
      const near = [];
      for (const s of w.ships) {
        if (s.dead || s.owner !== 0) continue;
        if ((s.pos.x - B.x) ** 2 + (s.pos.z - B.z) ** 2 < 130 * 130) { P += shipPower(s); near.push(s); }
      }
      o.progress = Math.min(o.goal, Math.round(P));
      if (P >= o.goal) transit(w, near);
      break;
    }
    case 6: {   // Beyond the Veil: take the Vael outpost
      const col = w.planets[C.flags.vaelCol];
      if (col && col.owner === 0) { doneObjective(w, { metal: 800, crystal: 450, deut: 120 }); C.next = 6; }
      break;
    }
    case 7: {   // The Bastion of Erebos: the finale
      const cap = w.planets[C.flags.vaelCap];
      if (!C.flags.flagship && C.chT > 25) {
        C.flags.flagship = true;
        const fl = spawnWave(w, 2, ['dreadnought', 'destroyer'], cap, { x: cap.pos.x * 1.3, z: cap.pos.z * 1.3 });
        for (const id of fl.ids) { const sh = w.shipsById.get(id); if (sh) sh.far = true; }
        C.flagship = fl;
        notify(w, t('cp.n.flagship'), 'bad', 0, 'campaign');
        addEvent(w, { type: 'campaign', phase: 'flagship', pos: { ...cap.pos } });
      }
      if (cap && cap.owner === 0) {
        doneObjective(w);
        notify(w, t('cp.n.win'), 'good', 0, 'campaign');
        w.outcome = { winner: 0, t: w.t, campaign: true };
      }
      break;
    }
    default: break;
  }
}

/** the armada at the Breach jumps to the far side; the Veil falls */
function transit(w, ships) {
  const C = w.campaign, E = C.exit;
  ships.forEach((s, i) => {
    const a = (i / Math.max(1, ships.length)) * Math.PI * 2, d = 30 + (i % 3) * 14;
    s.pos.x = E.x + Math.cos(a) * d; s.pos.z = E.z + Math.sin(a) * d; s.pos.y = 0;
    s.ppos.x = s.pos.x; s.ppos.z = s.pos.z; s.vel.x = s.vel.z = 0;
  });
  issueOrder(w, ships.map((s) => s.id), { type: 'move', point: { x: E.x * 1.05, y: 0, z: E.z * 1.05 } });
  C.flags.breachOpen = true;
  addEvent(w, { type: 'archJump', from: { x: C.bh.x, y: 0, z: C.bh.z }, to: { x: E.x, y: 0, z: E.z }, n: ships.length });
  addEvent(w, { type: 'campaign', phase: 'transit', to: { x: E.x, y: 0, z: E.z } });
  notify(w, t('cp.n.transit'), 'good', 0, 'campaign');
  doneObjective(w, { metal: 500, crystal: 300, deut: 100 });
  C.next = 4;
}

function advance(w) {
  const C = w.campaign;
  const rival = w.factions[RIVAL];
  const k = DIFF_K[w.difficulty] || 1;
  const next = C.ch + 1;
  if (next === 0) {
    chapter(w, 0);
    setObjective(w, t('cp.o.capture', { n: 2 }), 2);
  } else if (next === 1) {
    // the patrol comes at the world the player just took, from the rival's side
    const tgt = frontWorld(w) || w.planets[w.factions[0].homeId];
    const rh = w.planets[rival.homeId];
    const P = Math.max(typePower('fighter') * 4, fleetPower(w, 0) * 0.7 * k);
    C.wave = spawnWave(w, RIVAL, compose(P, 1, C.rand, 5), tgt, rh.pos);
    chapter(w, 1);
    addEvent(w, { type: 'contact', fid: RIVAL, planetId: rh.id });   // first-contact hologram (the Syndicate)
    rival.met = true;
    if (w.fog && w.fog.met) w.fog.met[RIVAL] = true;   // the fog must not play the first contact twice
    setObjective(w, t('cp.o.patrol', { p: tgt.name }), C.wave.total, tgt.id);
  } else if (next === 2) {
    const f = w.factions[0];
    f.res.metal += 700; f.res.crystal += 400; f.res.deut += 60;
    notify(w, t('cp.n.funds', { m: 700, c: 400 }), 'good', 0, 'campaign');
    chapter(w, 2);
    const goal = Math.round(Math.max(fleetPower(w, 0) * 1.8, typePower('cruiser') * 6));
    C.flags.prepGoal = goal;
    setObjective(w, t('cp.o.power'), goal, w.factions[0].homeId, 150);
  } else if (next === 3) {
    const tgt = frontWorld(w) || w.planets[w.factions[0].homeId];
    const rh = w.planets[rival.homeId];
    // a bit stronger than the player's fleet (and never weaker than the build-up goal asked for)
    const P = Math.max(fleetPower(w, 0), typePower('cruiser') * 1.5) * k;   // small floor: the fleet sets the size
    C.wave = spawnWave(w, RIVAL, compose(P, 2, C.rand, 10), tgt, rh.pos, 2);
    chapter(w, 3, { p: tgt.name });
    notify(w, t('cp.n.armada', { n: C.wave.total }), 'bad', 0, 'campaign');
    setObjective(w, t('cp.o.assault', { p: tgt.name }), C.wave.total, tgt.id);
  } else if (next === 4) {
    const rh = w.planets[rival.homeId];
    rh.known = true;         // (the Syndicate stays scripted: an awake AI empire snowballed in the pacing sim)         // the target is charted (the objective pin and the planet are drawn)
    // its home is guarded by a fleet about the size of what the player has left
    // pacing pass: the home guard plus its turrets (the sim stalled 15-25 min at 0.75 x the fleet)
    const P = Math.max(typePower('cruiser') * 1.5, fleetPower(w, 0) * 0.45 * k);
    spawnWave(w, RIVAL, compose(P, 2, C.rand), rh, { x: rh.pos.x * 0.6, z: rh.pos.z * 0.6 });
    chapter(w, 4, { p: rh.name });
    setObjective(w, t('cp.o.counter', { p: rh.name }), 1, rh.id);
  } else if (next === 5) {
    chapter(w, 5);
    C.flags.breach = true;
    addEvent(w, { type: 'campaign', phase: 'breach', pos: { x: C.bh.x, y: 0, z: C.bh.z } });
    const goal = Math.round(Math.max(typePower('cruiser') * 6, fleetPower(w, 0) * 0.7));
    const f = w.factions[0];
    f.res.metal += 600; f.res.crystal += 350; f.res.deut += 80;
    setObjective(w, t('cp.o.breach', { n: goal }), goal);
    C.obj.planetId = null; C.obj.pin = { x: C.bh.x, z: C.bh.z };
  } else if (next === 6) {
    const vael = w.factions[2], col = w.planets[C.flags.vaelCol];
    col.known = true;
    chapter(w, 6);
    addEvent(w, { type: 'contact', fid: 2, planetId: col.id });
    if (w.fog && w.fog.met) w.fog.met[2] = true;
    vael.met = true;
    // pacing pass: an outpost (turrets + this guard) — the sim stalled 20 min at 0.8 x the fleet
    const P = Math.max(typePower('cruiser') * 1.5, fleetPower(w, 0) * 0.5 * k);
    const wv = spawnWave(w, 2, compose(P, 2, C.rand), col, { x: col.pos.x * 1.25, z: col.pos.z * 1.25 });
    for (const id of wv.ids) { const sh = w.shipsById.get(id); if (sh) sh.far = true; }
    setObjective(w, t('cp.o.colony', { p: col.name }), 1, col.id);
  } else if (next === 7) {
    const cap = w.planets[C.flags.vaelCap];
    cap.known = true;
    chapter(w, 7);
    C.flags.final = cap.id;   // the battle camera films this one in low orbit
    // the finale: the armada plus the flagship are about the player's fleet x k in total (the sim lost at x1.15 + flagship)
    const P = Math.max(typePower('destroyer'), fleetPower(w, 0) * 0.8 * k);
    const wv = spawnWave(w, 2, compose(P, 2, C.rand), cap, { x: cap.pos.x * 0.85, z: cap.pos.z * 0.85 }, 2);
    for (const id of wv.ids) { const sh = w.shipsById.get(id); if (sh) sh.far = true; }
    C.wave = wv;
    setObjective(w, t('cp.o.capital'), 1, cap.id);
  }
}
