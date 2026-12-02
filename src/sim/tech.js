// NOVARA 3D — research (2026-12-02). Six technologies, 3 levels each, one research at a time per faction.
// Pure JS. Effects are read by the other systems through techMult(w, factionId, kind):
//   damage (combat via ship mods), hull / shield (ships, existing and new), speed (ship mods), energy (command
//   energy regen), income (economy). The AIs research on their own (cheap rule: lowest level first).
import { addStrings, t as tx } from '../core/i18n.js';
import { addEvent, notify } from './world.js';

addStrings({
  fr: {
    'tech.weapons': 'Armement', 'tech.weapons.d': '+15 % de dégâts par niveau',
    'tech.armor': 'Blindage', 'tech.armor.d': '+15 % de coque par niveau (flotte actuelle comprise)',
    'tech.shields': 'Boucliers', 'tech.shields.d': '+20 % de bouclier par niveau',
    'tech.engines': 'Propulsion', 'tech.engines.d': '+10 % de vitesse par niveau, réacteurs plus longs',
    'tech.command': 'Commandement', 'tech.command.d': '+30 % de recharge d’énergie de commandement par niveau',
    'tech.economy': 'Industrie', 'tech.economy.d': '+10 % de revenus par niveau',
    'tech.done': 'Recherche terminée : {name} niveau {lvl}',
    'tech.err.busy': 'Une recherche est déjà en cours',
    'tech.err.max': 'Niveau maximum atteint',
    'tech.err.res': 'Pas assez de ressources',
  },
  en: {
    'tech.weapons': 'Weapons', 'tech.weapons.d': '+15 % damage per level',
    'tech.armor': 'Armour', 'tech.armor.d': '+15 % hull per level (current fleet included)',
    'tech.shields': 'Shields', 'tech.shields.d': '+20 % shield per level',
    'tech.engines': 'Propulsion', 'tech.engines.d': '+10 % speed per level, longer engine plumes',
    'tech.command': 'Command', 'tech.command.d': '+30 % command energy recharge per level',
    'tech.economy': 'Industry', 'tech.economy.d': '+10 % income per level',
    'tech.done': 'Research complete: {name} level {lvl}',
    'tech.err.busy': 'A research is already running',
    'tech.err.max': 'Maximum level reached',
    'tech.err.res': 'Not enough resources',
  },
});

export const TECH_IDS = ['weapons', 'armor', 'shields', 'engines', 'command', 'economy'];
export const TECH_MAX = 3;
const BASE = {
  weapons: { metal: 260, crystal: 260, deut: 80 }, armor: { metal: 340, crystal: 180, deut: 60 },
  shields: { metal: 200, crystal: 320, deut: 90 }, engines: { metal: 220, crystal: 200, deut: 140 },
  command: { metal: 180, crystal: 260, deut: 160 }, economy: { metal: 300, crystal: 220, deut: 40 },
};
const PER = { damage: 0.15, hull: 0.15, shield: 0.2, speed: 0.1, energy: 0.3, income: 0.1 };
const KIND_OF = { damage: 'weapons', hull: 'armor', shield: 'shields', speed: 'engines', energy: 'command', income: 'economy' };

export const techName = (id) => tx(`tech.${id}`);
export const techDesc = (id) => tx(`tech.${id}.d`);
export function techCost(id, lvl) {
  const b = BASE[id], k = Math.pow(1.8, lvl - 1);
  return { metal: Math.round(b.metal * k), crystal: Math.round(b.crystal * k), deut: Math.round(b.deut * k) };
}
export const techTime = (lvl) => Math.round(40 * Math.pow(1.5, lvl - 1));

function techOf(f) { if (!f.tech) f.tech = { weapons: 0, armor: 0, shields: 0, engines: 0, command: 0, economy: 0 }; return f.tech; }
export function techLevel(w, fid, id) { const f = w.factions[fid]; return f ? techOf(f)[id] || 0 : 0; }
/** Multiplier for a kind: damage | hull | shield | speed | energy | income. */
export function techMult(w, fid, kind) {
  const f = w.factions && w.factions[fid];
  if (!f || !f.tech) return 1;
  return 1 + PER[kind] * (f.tech[KIND_OF[kind]] || 0);
}

export function orderResearch(w, fid, id) {
  const f = w.factions[fid];
  if (!f || !TECH_IDS.includes(id)) return { ok: false, error: '?' };
  const T = techOf(f);
  if (f.research) return { ok: false, error: tx('tech.err.busy') };
  if ((T[id] || 0) >= TECH_MAX) return { ok: false, error: tx('tech.err.max') };
  const lvl = (T[id] || 0) + 1, c = techCost(id, lvl);
  if (f.res.metal < c.metal || f.res.crystal < c.crystal || f.res.deut < c.deut) return { ok: false, error: tx('tech.err.res') };
  f.res.metal -= c.metal; f.res.crystal -= c.crystal; f.res.deut -= c.deut;
  const time = techTime(lvl);
  f.research = { id, lvl, t: time, total: time };
  return { ok: true, error: null };
}

/** Armour / shield research also upgrades the ships already flying (same health ratio). */
function upgradeFleet(w, fid, kind, before, after) {
  if (before === after) return;
  const k = after / before;
  for (const s of w.ships) {
    if (s.dead || s.owner !== fid) continue;
    if (kind === 'hull') { s.hullMax *= k; s.hull *= k; } else { s.shieldMax *= k; s.shield *= k; }
  }
}

export function stepTech(w, dt) {
  for (const f of w.factions) {
    if (!f.alive) continue;
    const T = techOf(f);
    if (f.research) {
      f.research.t -= dt;
      if (f.research.t <= 0) {
        const { id, lvl } = f.research;
        const hb = techMult(w, f.id, 'hull'), sb = techMult(w, f.id, 'shield');
        T[id] = lvl;
        f.research = null;
        upgradeFleet(w, f.id, 'hull', hb, techMult(w, f.id, 'hull'));
        upgradeFleet(w, f.id, 'shield', sb, techMult(w, f.id, 'shield'));
        addEvent(w, { type: 'tech', owner: f.id, id, lvl });
        if (f.player) notify(w, tx('tech.done', { name: techName(id), lvl }), 'good', 0, 'tech');
      }
    } else if (!f.player && w.t > 150) {
      // AI: lowest level first, only with a comfortable stock (keeps its fleet budget)
      let best = null;
      for (const id of TECH_IDS) if ((T[id] || 0) < TECH_MAX && (!best || T[id] < T[best])) best = id;
      if (best) {
        const c = techCost(best, (T[best] || 0) + 1);
        if (f.res.metal > c.metal * 2.2 && f.res.crystal > c.crystal * 2.2 && f.res.deut > c.deut * 2) orderResearch(w, f.id, best);
      }
    }
  }
}

/** Ancient ruins (sim/traits.js): the lowest technology gains a free level. Returns the tech id or null. */
export function grantFreeTech(w, fid) {
  const f = w.factions[fid];
  if (!f) return null;
  const T = techOf(f);
  let best = null;
  for (const id of TECH_IDS) if ((T[id] || 0) < TECH_MAX && (!best || (T[id] || 0) < (T[best] || 0))) best = id;
  if (!best) return null;
  if (f.research && f.research.id === best) f.research.lvl = Math.min(TECH_MAX, f.research.lvl + 1);
  const hb = techMult(w, fid, 'hull'), sb = techMult(w, fid, 'shield');
  T[best] = (T[best] || 0) + 1;
  if (f.research && f.research.id === best && f.research.lvl <= T[best]) f.research = null;
  upgradeFleet(w, fid, 'hull', hb, techMult(w, fid, 'hull'));
  upgradeFleet(w, fid, 'shield', sb, techMult(w, fid, 'shield'));
  addEvent(w, { type: 'tech', owner: fid, id: best, lvl: T[best] });
  return best;
}
