// NOVARA 3D — single config file. Every feature is a switch: turn it off, never delete it.
export const FEATURES = {
  orbits: true,          // planets move along their orbits
  bloom: true,           // post-processing glow (render/scene.js)
  nebula: true,          // procedural nebula sky
  grading: true,         // colour grading pass: vibrance/saturation, S-curve, vignette (render/scene.js)
  lensFlare: true,       // sun lens-flare sprites (render/scene.js)
  godRays: true,         // animated god-ray corona around the sun (render/scene.js)
  spaceDust: true,       // near-camera parallax dust points (render/scene.js)
  backdropPlanet: true,  // far banded gas giant backdrop (render/scene.js)
  asteroidBelt: true,    // cosmetic belt (render/planets.js)
  planetBuildings: true, // 3D buildings on planet surfaces
  planetOceans: true,    // smooth ocean sphere / volcanic lava sea (render/planets.js)
  planetClouds: true,    // rotating cloud shell on terran/ocean/ice (render/planets.js)
  cityLights: true,      // night-side city lights on owned planets (render/planets.js)
  engineTrails: true,    // ship engine glow/trails
  shipShadows: true,     // sun shadows cast by ships on themselves and each other (render/ships.js, 1 extra depth pass)
  shipAO: true,          // baked volumetric ambient occlusion in ship recesses (render/ships.js, baked at load)
  fxShake: true,         // camera shake + slow-mo on big explosions (render/fx.js)
  battleCam: true,       // cinematic battle camera: film shots, kill cam, letterbox (ui/battlecam.js)
  fxPowers: true,        // commander powers, ship abilities, rank-up and kill-marker visuals (render/fx.js)
  ai: true,              // AI empires act
  fogOfWar: true,        // exploration pass: small charted pocket at the start, the map grows as you explore (sim/fog.js)
  minimap: true,
  tutorial: true,
  happenings: true,      // raids, mothership, comets, solar storms (sim/happenings.js)
  diplomacy: true,       // phase 4: truces, alliances, trade and tribute with the AI empires (sim/diplomacy.js)
  colony: true,          // new games start on the ground of Novara Prime (sim/surface.js, render/surface.js)
  swarm: true,           // the Swarm, self-replicating machines hostile to everybody (sim/swarm.js)
  debugHud: false,       // fps / ms overlay (press F3)
  adaptiveQuality: true, // perf.js lowers/raises the pixel ratio to keep ~60 FPS
};

export const QUALITY = {
  pixelRatioMax: 2,
  shadows: false,
  bloomStrength: 0.7,   // readability pass (was 0.9): glow everywhere washed the fights out
  bloomRadius: 0.55,
  bloomThreshold: 0.72,
};

export const RENDER = {
  shipScale: 1.8,        // ships are drawn larger than their sim size (RTS readability)
  hullDebug: 0,          // 1 = show ship AO as grey, 2 = show sun shadow (debug only)
  shipKeyElev: 35,       // ships are lit by the sun direction raised this many degrees above the orbital plane
};

export const SIM = {
  dt: 1 / 30,            // fixed simulation step (s)
  maxStepsPerFrame: 8,
  speeds: [0, 1, 2, 4],  // pause, x1, x2, x4
  domination: 2 / 3,     // pace pass: owning this share of the planets wins (an AI reaching it beats you); 0 = off
};
/** planets needed for a domination victory (shared by sim/combat.js and the HUD counter) */
export const dominationNeed = (n) => (SIM.domination > 0 ? Math.ceil(n * SIM.domination) : Infinity);

export const MAP = {
  sunRadius: 46,
  planetCount: 12,
  orbitMin: 170,
  orbitMax: 980,
  orbitPeriodMin: 900,   // seconds for a full orbit (inner planets)
  orbitPeriodMax: 2600,  // (outer planets)
  aiCount: 3,
  beltRadius: 500,
};

export const ECON = {
  startRes: { metal: 500, crystal: 250, deut: 80 },
  baseIncome: { metal: 1.2, crystal: 0.5, deut: 0 },  // per second per owned planet
  maxLevel: 5,
  maxQueue: 10,          // balance pass: 5 → 10 (bigger fleets)
  shipLanes: 1,          // player shipyards build shipLanes + shipyard level ships at once (lvl 1 → 2, lvl 4 → 5); AI: 1
  refundRatio: 1,
  popCap: 90,            // max ships per faction (alive + queued): readable battles and phone-friendly frame rates
};

export const COMBAT = {
  aggroRange: 170,       // idle ships auto-engage enemies within this distance
  orbitDistance: 1.9,     // ships orbit a planet at radius * this + 8
  captureTime: 25,        // seconds for one ship to capture an undefended planet (more ships = faster, max x4)
  shieldRegenDelay: 4,    // s without damage before shields regenerate
  shieldRegenRate: 0.08,  // fraction of max per second
};

export const DIFFICULTY = {
  facile: { aiIncome: 0.75, aiThink: 1.6, aiAggro: 0.6 },
  normal: { aiIncome: 1.0, aiThink: 1.0, aiAggro: 1.0 },
  difficile: { aiIncome: 1.35, aiThink: 0.7, aiAggro: 1.4 },
};
