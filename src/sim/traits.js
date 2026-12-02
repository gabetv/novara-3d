// NOVARA 3D — planet traits (2026-12-02, "grosse maj planètes + exploration"). Pure JS, leaf module (no sim imports).
// Every independent world may hide a trait, revealed when it is first explored (sim/fog.js). Traits make each world
// worth something different: richer mines, a fortified moon, ancient ruins that grant a free technology on capture…
import { addStrings, t as tx } from '../core/i18n.js';
import { rng } from '../core/util.js';

addStrings({
  fr: {
    'tr.crystal': 'Gisements de cristal', 'tr.crystal.d': '+60 % de cristal',
    'tr.metal': 'Filons riches', 'tr.metal.d': '+50 % de métal',
    'tr.deut': 'Geysers de deutérium', 'tr.deut.d': '+0,8 deutérium par seconde',
    'tr.ruins': 'Ruines anciennes', 'tr.ruins.d': 'À la capture : une technologie gagne un niveau gratuit',
    'tr.yard': 'Chantier abandonné', 'tr.yard.d': 'À la capture : 3 vaisseaux réparés rejoignent la flotte',
    'tr.moon': 'Lune fortifiée', 'tr.moon.d': 'Défenses +40 %',
    'tr.architects': 'Cité des Architectes', 'tr.architects.d': 'Une technologie disparue à réveiller',
    'tr.fauna': 'Faune géante', 'tr.fauna.d': 'Capture 40 % plus lente, revenus +25 %',
  },
  en: {
    'tr.crystal': 'Crystal deposits', 'tr.crystal.d': '+60% crystal',
    'tr.metal': 'Rich veins', 'tr.metal.d': '+50% metal',
    'tr.deut': 'Deuterium geysers', 'tr.deut.d': '+0.8 deuterium per second',
    'tr.ruins': 'Ancient ruins', 'tr.ruins.d': 'On capture: one technology gains a free level',
    'tr.yard': 'Abandoned shipyard', 'tr.yard.d': 'On capture: 3 repaired ships join the fleet',
    'tr.moon': 'Fortified moon', 'tr.moon.d': 'Defences +40%',
    'tr.architects': 'City of the Architects', 'tr.architects.d': 'A vanished technology to wake',
    'tr.fauna': 'Giant fauna', 'tr.fauna.d': 'Capture 40% slower, income +25%',
  },
});

export const TRAITS = {
  crystal: { color: '#b48cff', income: { crystal: 1.6 } },
  metal: { color: '#ffb35c', income: { metal: 1.5 } },
  deut: { color: '#6dffb0', flat: { deut: 0.8 } },
  ruins: { color: '#ffd666', onCapture: 'tech' },
  yard: { color: '#7fc4ff', onCapture: 'ships' },
  moon: { color: '#c9d4e8', defense: 1.4 },
  architects: { color: '#8fe6ff' },   // phase 6 (sim/architects.js): set on the city's world, no direct effect
  fauna: { color: '#9cff5c', income: { metal: 1.25, crystal: 1.25, deut: 1.25 }, capture: 0.6 },
};
export const TRAIT_IDS = Object.keys(TRAITS);

export const traitName = (id) => (id ? tx(`tr.${id}`) : '');
export const traitDesc = (id) => (id ? tx(`tr.${id}.d`) : '');

/** World creation: hide a trait in most independent worlds (own rng stream). The beginner's first target gets rich veins. */
export function assignTraits(w) {
  const r = rng(((w.seed >>> 0) ^ 0x7a17c0de) >>> 0);
  const bag = ['crystal', 'metal', 'deut', 'ruins', 'yard', 'moon', 'fauna', 'crystal', 'metal', 'ruins'];
  for (const p of w.planets) {
    p.trait = null;
    if (p.home) continue;
    if (p.id === w.firstTargetId) { p.trait = 'metal'; continue; }
    if (r() < 0.78) p.trait = bag[Math.floor(r() * bag.length)];
    if (p.trait === 'deut' && p.type === 'volcanic') p.trait = 'metal';
    if (p.trait === 'fauna' && (p.type === 'gas' || p.type === 'volcanic')) p.trait = 'crystal';
  }
}

/** Income multipliers / additions of a planet's trait (economy.planetIncome). */
export function applyTraitIncome(p, out) {
  const T = p && p.trait && TRAITS[p.trait];
  if (!T) return out;
  if (T.income) for (const k in T.income) out[k] *= T.income[k];
  if (T.flat) for (const k in T.flat) out[k] += T.flat[k];
  return out;
}
export const traitDefense = (p) => (p && p.trait && TRAITS[p.trait] && TRAITS[p.trait].defense) || 1;
export const traitCapture = (p) => (p && p.trait && TRAITS[p.trait] && TRAITS[p.trait].capture) || 1;
