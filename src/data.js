// NOVARA 3D — game data (lead). IDs are fixed: every module relies on them.

export const FACTIONS = [
  { id: 0, name: 'Union de Novara', leader: 'Commandant', color: '#5ef2e8', player: true },
  { id: 1, name: "Syndicat d'Orion", leader: 'Archonte Vex', color: '#ff4d6d', player: false },
  { id: 2, name: 'Hégémonie Vael', leader: 'Reine Ishara', color: '#ffa53d', player: false },
  { id: 3, name: 'Collectif Nyx', leader: 'Intelligence Nyx', color: '#a879ff', player: false },
];
export const NEUTRAL = { id: -1, name: 'Monde indépendant', color: '#8a94a8' };
// The Swarm (2026-12-02): self-replicating machines, the common enemy of every empire (sim/swarm.js). Owner id -2.
export const SWARM = { id: -2, name: 'La Nuée', color: '#9dff4a', paint: '#20261c' };

// Planet types. palette = [light, mid, dark] (from the concept art), bonus multiplies income.
export const PLANET_TYPES = {
  volcanic: { label: 'Volcanique', palette: ['#ffb36b', '#d2402a', '#3a0d0a'], bonus: { metal: 1.3 }, slots: [4, 6] },
  desert:   { label: 'Désertique', palette: ['#ffe2a8', '#d9893d', '#4a2a10'], bonus: { crystal: 1.3 }, slots: [4, 6] },
  terran:   { label: 'Tempérée',   palette: ['#9fe8a0', '#2f8f6f', '#1d4fa0'], bonus: {}, slots: [5, 7] },
  ocean:    { label: 'Océanique',  palette: ['#a8f0ff', '#2563c9', '#0a1640'], bonus: { deut: 1.5 }, slots: [3, 5] },
  ice:      { label: 'Glaciaire',  palette: ['#ffffff', '#9cc8e8', '#2b4a6a'], bonus: { deut: 1.3 }, slots: [3, 5] },
  gas:      { label: 'Géante gazeuse', palette: ['#e6c8ff', '#8a4fd1', '#241040'], bonus: { deut: 2.0 }, slots: [2, 3], ringed: true },
};

// Buildings occupy one slot each. cost(level) = baseCost * factor^(level-1); time(level) = baseTime * 1.45^(level-1) (s).
export const BUILDINGS = {
  metalMine:    { name: 'Mine de métal', icon: 'metal', baseCost: { metal: 60, crystal: 20, deut: 0 }, factor: 1.65, baseTime: 8,
                  income: { metal: 2.2 }, desc: 'Extrait le métal de la croûte planétaire.' },
  crystalMine:  { name: 'Synthétiseur de cristal', icon: 'crystal', baseCost: { metal: 70, crystal: 35, deut: 0 }, factor: 1.7, baseTime: 10,
                  income: { crystal: 1.7 }, desc: 'Fait croître des cristaux sous dôme.' },
  deutRig:      { name: 'Plateforme de deutérium', icon: 'deut', baseCost: { metal: 140, crystal: 60, deut: 0 }, factor: 1.7, baseTime: 12,
                  income: { deut: 0.7 }, desc: 'Filtre le deutérium des océans et des gaz.' },
  shipyard:     { name: 'Chantier orbital', icon: 'ship', baseCost: { metal: 220, crystal: 120, deut: 0 }, factor: 1.9, baseTime: 18, max: 1,
                  desc: 'Construit les vaisseaux. Chaque niveau débloque une classe et accélère la production de 25 %.' },
  turret:       { name: 'Tourelle à plasma', icon: 'defense', baseCost: { metal: 160, crystal: 60, deut: 0 }, factor: 1.6, baseTime: 12,
                  turret: { hp: 450, dps: 14, range: 120 }, desc: 'Défend l\'orbite. Doit être détruite avant toute capture.' },
  shieldDome:   { name: 'Dôme bouclier', icon: 'shield', baseCost: { metal: 300, crystal: 300, deut: 60 }, factor: 1.8, baseTime: 22, max: 1,
                  dome: { hp: 1600, regen: 18 }, desc: 'Absorbe les tirs visant la planète et se régénère.' },
};
export const BUILDING_IDS = Object.keys(BUILDINGS);

// Ships. weapon: damage per shot, cooldown (s), range. vs: damage multipliers against ship types / 'planet'.
export const SHIPS = {
  fighter: {
    name: 'Chasseur', cost: { metal: 45, crystal: 12, deut: 0 }, time: 5, shipyard: 1,
    hull: 70, shield: 15, speed: 36, turn: 3.2, size: 1.6,
    weapon: { kind: 'laser', damage: 7, cooldown: 0.55, range: 68 }, vs: { destroyer: 0.5, planet: 0.6 },
    desc: 'Rapide et bon marché. Excelle en essaim.',
  },
  interceptor: {
    name: 'Intercepteur', cost: { metal: 90, crystal: 32, deut: 0 }, time: 7, shipyard: 2,
    hull: 120, shield: 35, speed: 42, turn: 3.6, size: 2.0,
    weapon: { kind: 'laser', damage: 9, cooldown: 0.45, range: 78 }, vs: { fighter: 2.2, planet: 0.4 },
    desc: 'Chasseur de chasseurs. Fond sur les essaims.',
  },
  bomber: {
    name: 'Bombardier', cost: { metal: 120, crystal: 35, deut: 10 }, time: 8, shipyard: 2,
    hull: 170, shield: 40, speed: 26, turn: 2.0, size: 2.8,
    weapon: { kind: 'heavy', damage: 34, cooldown: 1.5, range: 72 },
    vs: { planet: 3.0, fighter: 0.3, interceptor: 0.3, bomber: 0.5, cruiser: 0.6, frigate: 0.6, destroyer: 0.6, dreadnought: 0.6 },
    desc: 'Pulvérise tourelles et dômes. Vulnérable aux chasseurs : à escorter.',
  },
  cruiser: {
    name: 'Croiseur', cost: { metal: 260, crystal: 95, deut: 30 }, time: 14, shipyard: 3,
    hull: 650, shield: 160, speed: 22, turn: 1.4, size: 4.2,
    weapon: { kind: 'heavy', damage: 42, cooldown: 1.4, range: 105 }, vs: { interceptor: 1.8, fighter: 0.7 },
    desc: 'Polyvalent et robuste. Colonne vertébrale de la flotte.',
  },
  frigate: {
    name: 'Frégate de soutien', cost: { metal: 210, crystal: 90, deut: 40 }, time: 12, shipyard: 3,
    hull: 420, shield: 220, speed: 24, turn: 1.6, size: 3.6,
    weapon: { kind: 'laser', damage: 6, cooldown: 0.8, range: 90 }, vs: { planet: 0.5 },
    repair: { frac: 0.015, min: 6, range: 100, max: 4 },
    desc: 'Répare en continu les vaisseaux alliés proches (4 à la fois).',
  },
  destroyer: {
    name: 'Destroyer lourd', cost: { metal: 720, crystal: 300, deut: 160 }, time: 28, shipyard: 4,
    hull: 2400, shield: 650, speed: 14, turn: 0.7, size: 8.5,
    weapon: { kind: 'beam', damage: 150, cooldown: 2.2, range: 140 }, vs: { cruiser: 1.7, planet: 2.0, fighter: 0.35 },
    desc: 'Vaisseau amiral. Brise les lignes et les défenses planétaires.',
  },
  // ---- phase 6: the Architects' Guardian (unlocked by waking the Architects' yard, sim/architects.js) ----
  guardian: {
    name: 'Gardien des Architectes', cost: { metal: 620, crystal: 480, deut: 180 }, time: 30, shipyard: 3, arch: true, unlocked: false,
    hull: 1100, shield: 900, speed: 30, turn: 1.6, size: 5.0,
    weapon: { kind: 'beam', damage: 70, cooldown: 1.2, range: 135 }, vs: { planet: 1.4, fighter: 0.8 },
    desc: 'Vaisseau des Architectes remis en service : bouclier immense, rayon précis, rapide pour sa taille.',
  },
  // ---- the Swarm (owner -2, never built in a shipyard: shipyard 99) ----
  swarmer: {
    name: 'Essaimeur', cost: { metal: 0, crystal: 0, deut: 0 }, time: 1, shipyard: 99, swarm: true,
    hull: 55, shield: 0, speed: 40, turn: 3.6, size: 1.5,
    weapon: { kind: 'laser', damage: 6, cooldown: 0.5, range: 58 }, vs: { planet: 0.8 },
    desc: 'Drone de la Nuée. Chaque vaisseau qu’il détruit devient un nouveau drone.',
  },
  weaver: {
    name: 'Tisseur', cost: { metal: 0, crystal: 0, deut: 0 }, time: 1, shipyard: 99, swarm: true,
    hull: 380, shield: 60, speed: 24, turn: 1.8, size: 3.4,
    weapon: { kind: 'heavy', damage: 22, cooldown: 1.1, range: 82 }, vs: { planet: 1.8, fighter: 0.6 },
    desc: 'Machine de la Nuée qui dévore les bâtiments pour se répliquer.',
  },
  nest: {
    name: 'Nid de la Nuée', cost: { metal: 0, crystal: 0, deut: 0 }, time: 1, shipyard: 99, swarm: true,
    hull: 24000, shield: 3000, speed: 0.01, turn: 0.05, size: 16,   // balance: died within a minute to passing fleets
    weapon: { kind: 'beam', damage: 55, cooldown: 1.5, range: 150 }, vs: { fighter: 0.8, interceptor: 0.8 },
    desc: 'Le cœur de la Nuée : il fabrique les drones. Détruisez-le et les machines s’éteignent.',
  },
  dreadnought: {
    name: 'Cuirassé', cost: { metal: 1500, crystal: 650, deut: 380 }, time: 50, shipyard: 5,
    hull: 7000, shield: 1800, speed: 10, turn: 0.45, size: 13,
    weapon: { kind: 'beam', damage: 240, cooldown: 2.3, range: 170 },
    vs: { planet: 1.8, fighter: 0.4, interceptor: 0.5, bomber: 0.6, cruiser: 1.4, frigate: 1.3, destroyer: 1.5, dreadnought: 1.2 },
    desc: 'Vaisseau-amiral colossal (chantier niveau 5) : rayon à longue portée, très lent.',
  },
};
export const SHIP_IDS = Object.keys(SHIPS);
/** ships a shipyard can build (the Swarm's machines are not) */
export const BUILD_IDS = SHIP_IDS.filter((id) => !SHIPS[id].swarm);

export const PLANET_NAMES = [
  'Volcanis', 'Terra Prime', 'Icebound', 'Desertum', 'Nebula X', 'Ember Minor', 'Aurelia', 'Xanadu IV',
  'Kessar', 'Thalassa', 'Orionis', 'Vael Secundus', 'Nyxara', 'Pyros', 'Glacius', 'Halcyon', 'Morrow', 'Seraph',
];

/* ---------- FR/EN (lead): name/label/desc/leader become getters that follow the current language ---------- */
import { tr } from './core/i18n.js';
function loc(obj, field, en) {
  const v = { fr: obj[field], en };
  Object.defineProperty(obj, field, { get: () => tr(v), enumerable: true, configurable: true });
}
/** Re-attach a localized getter on a copy (world.js copies FACTIONS with spread, which freezes getters). */
export function localizeFaction(copy) {
  const src = FACTIONS[copy.id];
  if (!src) return copy;
  for (const f of ['name', 'leader']) {
    const d = Object.getOwnPropertyDescriptor(src, f);
    if (d && d.get) Object.defineProperty(copy, f, { get: d.get, enumerable: true, configurable: true });
  }
  return copy;
}
[['Novara Union', 'Commander'], ['Orion Syndicate', 'Archon Vex'], ['Vael Hegemony', 'Queen Ishara'], ['Nyx Collective', 'Nyx Intelligence']]
  .forEach(([n, l], i) => { loc(FACTIONS[i], 'name', n); loc(FACTIONS[i], 'leader', l); });
loc(NEUTRAL, 'name', 'Independent world');
loc(SWARM, 'name', 'The Swarm');
Object.entries({ volcanic: 'Volcanic', desert: 'Desert', terran: 'Temperate', ocean: 'Oceanic', ice: 'Glacial', gas: 'Gas giant' })
  .forEach(([k, en]) => loc(PLANET_TYPES[k], 'label', en));
Object.entries({
  metalMine: ['Metal mine', 'Extracts metal from the planetary crust.'],
  crystalMine: ['Crystal synthesizer', 'Grows crystals under a dome.'],
  deutRig: ['Deuterium rig', 'Filters deuterium from oceans and gases.'],
  shipyard: ['Orbital shipyard', 'Builds ships. Each level unlocks a class and speeds up production by 25%.'],
  turret: ['Plasma turret', 'Defends the orbit. Must be destroyed before any capture.'],
  shieldDome: ['Shield dome', 'Absorbs shots aimed at the planet and regenerates.'],
}).forEach(([k, [n, d]]) => { loc(BUILDINGS[k], 'name', n); loc(BUILDINGS[k], 'desc', d); });
Object.entries({
  fighter: ['Fighter', 'Fast and cheap. Excels in swarms.'],
  interceptor: ['Interceptor', 'Fighter hunter. Tears through swarms.'],
  cruiser: ['Cruiser', 'Versatile and sturdy. The backbone of the fleet.'],
  destroyer: ['Heavy destroyer', 'Flagship. Breaks battle lines and planetary defenses.'],
  guardian: ['Architects’ Guardian', 'An Architects’ ship back in service: huge shield, precise beam, fast for its size.'],
  swarmer: ['Swarmer', 'Swarm drone. Every ship it destroys becomes a new drone.'],
  weaver: ['Weaver', 'Swarm machine that devours buildings to replicate.'],
  nest: ['Swarm nest', 'The heart of the Swarm: it builds the drones. Destroy it and the machines shut down.'],
}).forEach(([k, [n, d]]) => { loc(SHIPS[k], 'name', n); loc(SHIPS[k], 'desc', d); });
