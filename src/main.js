// NOVARA 3D — boot + main loop (lead).
import { FEATURES, SIM, QUALITY } from './config.js';
import { createWorld, step } from './sim/world.js';
import { createScene } from './render/scene.js';
import { createPlanetViews } from './render/planets.js';
import { createShipViews } from './render/ships.js';
import { createFx } from './render/fx.js';
import { createExploreViews } from './render/explore.js';
import { createFogViews } from './render/fog.js';
import { createSwarmViews } from './render/swarm.js';
import { createSurfaceView } from './render/surface.js';
import { createDockView } from './render/dock.js';
import { initColony, launchColony, autoColony } from './sim/surface.js';
import { createCinema } from './ui/cinema.js';
import { createBattleCam } from './ui/battlecam.js';
import { createCampaignUI } from './ui/campaignui.js';
import { createBlackHole } from './render/blackhole.js';
import { SHIPS } from './data.js';
import { createControls } from './ui/controls.js';
import { createHud } from './ui/hud.js';
import { bus } from './core/util.js';
import { createAudio } from './audio.js';
import { createPilot } from './ui/pilot.js';
import { initStory } from './story/story.js';
import { initCampaign } from './sim/campaign.js';
import { createPerf, runBenchmark } from './perf.js';

// mobile pass: phones / tablets (touch-first, or ?mobile=1 to force) get the compact HUD and a lighter renderer
{
  const qs = new URLSearchParams(location.search);
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width || 9999, screen.height || 9999) < 600;
  const mobile = qs.get('mobile') === '1' || (qs.get('mobile') !== '0' && coarse && (small || !matchMedia('(hover: hover)').matches));
  if (mobile) {
    document.body.classList.add('mobile');
    QUALITY.pixelRatioMax = Math.min(QUALITY.pixelRatioMax, 1.5);
    FEATURES.shipShadows = false;   // one extra 2048² depth pass: too much for a phone GPU
    FEATURES.spaceDust = false;
    FEATURES.godRays = false;
    FEATURES.lensFlare = false;
    // play in landscape: starting a game asks for fullscreen + a landscape lock (Android Chrome; iOS ignores it and
    // the portrait lock screen in hud.css asks the player to turn the phone instead)
    const goFull = () => {
      const el = document.documentElement;
      if (document.fullscreenElement || !el.requestFullscreen) return;
      el.requestFullscreen({ navigationUI: 'hide' })
        .then(() => (screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape') : null))
        .catch(() => {});
    };
    document.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest('[data-act="story"],[data-act="skirmish"],[data-act="again"],[data-act="next"]')) goFull();
    }, true);
  }
}
// installable app (manifest.webmanifest + sw.js): offline play once opened; on GitHub Pages / https only
// (never on the local dev server, where a cache would hide edits) unless ?sw=1
if ('serviceWorker' in navigator && (location.protocol === 'https:' || new URLSearchParams(location.search).get('sw') === '1')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch((e) => console.warn('[sw]', e)); });
}
const PORTRAIT = typeof matchMedia === 'function' ? matchMedia('(orientation: portrait)') : null;
const portraitLocked = () => document.body.classList.contains('mobile') && PORTRAIT && PORTRAIT.matches;
// URL switches for A/B performance checks: ?shadows=0 (no ship sun shadows), ?ao=0 (no baked ship AO)
{
  const qs = new URLSearchParams(location.search);
  if (qs.get('shadows') === '0') FEATURES.shipShadows = false;
  if (qs.get('ao') === '0') FEATURES.shipAO = false;
}

const container = document.getElementById('viewport');
const hudRoot = document.getElementById('hud');

const ctx = createScene(container);          // { renderer, scene, camera, composer, render(dt), resize(), dom }
let world = null, views = null, controls = null, pilot = null, acc = 0, mode = 'menu';
let surfaceOn = false;           // ground view (colony phase or a visit from orbit)
const surfaceView = createSurfaceView(ctx.renderer);
let dockOn = false;               // the orbital shipyard up close
const dockView = createDockView(ctx.renderer);
let timeScale = 1, slowmoLeft = 0;                 // 'fx:slowmo' (big kills)
const audio = (() => { try { return createAudio(); } catch (e) { console.error('[audio]', e); return null; } })();
const unlockAudio = () => { if (audio && audio.unlock) audio.unlock(); };
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);
window.addEventListener('nv:slowmo', (e) => bus.emit('fx:slowmo', e.detail || {}));
bus.on('fx:slowmo', ({ scale = 0.35, duration = 0.6 } = {}) => { timeScale = scale; slowmoLeft = duration; });

function buildViews() {
  if (views) { if (views.bh) views.bh.dispose(); views.planets.dispose(); views.ships.dispose(); views.fx.dispose(); if (views.explore) views.explore.dispose(); if (views.fog) views.fog.dispose(); if (views.swarm) views.swarm.dispose(); }
  if (controls) controls.dispose();
  views = {
    planets: createPlanetViews(ctx, world),
    ships: createShipViews(ctx, world),
    fx: createFx(ctx, world),
    explore: createExploreViews(ctx, world),
    fog: createFogViews(ctx, world),
    swarm: createSwarmViews(ctx, world),
    bh: createBlackHole(ctx, world),   // campaign: the Breach and the Veil
  };
  if (bcam) bcam.reset();
  controls = createControls(ctx, world, views);
  if (pilot) pilot.dispose();
  pilot = createPilot(ctx, world, views, controls);
  hud.setWorld(world, controls);
}

const api = {
  /** start a real match */
  start({ difficulty = 'normal', seed, story = false, colony, campaign = false } = {}) {
    world = createWorld({ difficulty, seed });
    if (campaign) { try { initCampaign(world); } catch (e) { console.error('[campaign]', e); } }
    document.body.classList.toggle('campaign', !!campaign);   // campaign-only HUD rules (hud.css)
    if (ctx.setSystem) ctx.setSystem(world.seed);   // phase 1: the system's sky and colour grade
    if (story) { try { initStory(world); } catch (e) { console.error('[story]', e); } }
    acc = 0; mode = 'play';
    buildViews();
    const home = world.planets[world.factions[0].homeId];
    // colony pass: a new game starts on the ground of Novara Prime; the space war begins at lift-off
    if (FEATURES.colony && colony !== false) {
      initColony(world);
      api.enterSurface(home.id);
      surfaceView.startLanding(7);   // audit pass: the start is a landing, not a static island
      cinema.landing(7.5);
      return;
    }
    api.spaceIntro();
  },
  /** camera dive from the charted pocket onto the home world (start of the space war) */
  spaceIntro() {
    const home = world.planets[world.factions[0].homeId];
    // camera on the sun side of the home planet, slightly off-axis so the terminator shows
    const yaw = Math.atan2(home.pos.z, home.pos.x) + Math.PI - 1.05;   // graphics pass: side-lit, terminator in view
    if (controls.flyTo) {
      // intro: wide shot of the whole system, then a 3.5 s dive onto the home planet
      // exploration pass: the wide shot shows the small charted pocket in the uncharted dust
      const Z = world.fog && world.fog.view;
      controls.focus(Z ? { x: Z.x, y: 0, z: Z.z } : { x: 0, y: 0, z: 0 }, 1500, true, yaw - 1.2);
      controls.flyTo(home.pos, home.radius * 4.6, yaw, 0.82, 3.5);
    } else controls.focus(home.pos, home.radius * 4.6, true, yaw);
    bus.emit('game:start', world);
  },
  /** go down to a planet's surface (colony phase, or a visit from orbit) */
  enterSurface(pid) {
    if (bcam) bcam.reset();
    const p = world && world.planets[pid];
    if (!p) return;
    const fromOrbit = world.phase !== 'colony';
    surfaceView.open(world, p, fromOrbit);
    if (fromOrbit) {   // phase 2: atmospheric entry (heat glow and streaks over the falling camera)
      const el = document.getElementById('reentry') || Object.assign(document.createElement('div'), { id: 'reentry' });
      if (!el.parentNode) document.body.appendChild(el);
      el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
    }
    surfaceOn = true;
    controls.setEnabled(false);
    if (hud.surfaceReset) hud.surfaceReset();
  },
  exitSurface() {
    if (!surfaceOn) return;
    const pid = surfaceView.planetId;
    surfaceView.close();
    surfaceOn = false;
    controls.setEnabled(true);
    document.body.classList.remove('surface');
    const p = world && world.planets[pid];
    if (p && world.phase !== 'colony') controls.focus(p.pos, p.radius * 4.6, false, Math.atan2(p.pos.z, p.pos.x) + Math.PI - 1.1);
  },
  /** lift-off: rocket cinematic on the ground, then the colony becomes the home economy and the space war starts */
  launch() {
    if (!world || world.phase !== 'colony' || !world.colony.done || surfaceView.launching) return;
    surfaceView.startLaunch(() => {
      launchColony(world);
      api.exitSurface();
      api.spaceIntro();
      hud.onLaunch();
    });
  },
  skipColony() {
    if (!world || world.phase !== 'colony') return;
    autoColony(world);
    api.launch();
  },
  get surfaceView() { return surfaceView; },
  get dockView() { return dockView; },
  /** the orbital shipyard of one of the player's planets, up close */
  enterDock(pid) {
    if (bcam) bcam.reset();
    const p = world && world.planets[pid];
    if (!p || p.owner !== 0) return;
    if (surfaceOn) api.exitSurface();
    dockView.open(world, p);
    dockOn = true;
    controls.setEnabled(false);
    if (hud.dockReset) hud.dockReset();
  },
  exitDock() {
    if (!dockOn) return;
    dockView.close();
    dockOn = false;
    controls.setEnabled(true);
    document.body.classList.remove('docked');
  },
  get surfaceOn() { return surfaceOn; },
  get canvas() { return ctx.dom; },
  menu() {
    if (bcam) bcam.reset();
    if (surfaceOn) { surfaceView.close(); surfaceOn = false; document.body.classList.remove('surface'); }
    if (dockOn) { dockView.close(); dockOn = false; document.body.classList.remove('docked'); }
    world = createWorld({ difficulty: 'normal', seed: 7 });
    if (ctx.setSystem) ctx.setSystem(world.seed);
    world.speed = 1; mode = 'menu';
    buildViews();
    controls.setEnabled(false);
    controls.focus({ x: 0, y: 0, z: 0 }, 1250, true);
    hud.showMenu();
  },
  get world() { return world; },
  get mode() { return mode; },
  get audio() { return audio; },
  get pilot() { return pilot; },
  setSpeed(s) { if (world) world.speed = s; },
};

const hud = createHud(hudRoot, api);
// phase 5: cinematics (hologram room for diplomacy, camera shots in space)
const cinema = createCinema({ hudRoot, getWorld: () => world, getControls: () => controls });
hud.setScenes(cinema);
const bcam = FEATURES.battleCam ? createBattleCam({ hudRoot, ctx, getWorld: () => world, getControls: () => controls }) : null;
if (bcam) hud.setBattleCam(bcam);
const campUI = createCampaignUI({ hudRoot });
window.NV3 = { api, ctx, get world() { return world; }, get controls() { return controls; }, get views() { return views; }, step, FEATURES, cinema, get bcam() { return bcam; } };

/* ---------- loop ---------- */
let last = performance.now(), fpsT = 0, fpsN = 0, fps = 0, simMs = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  advance(dt);
  perf.frameEnd(dt, world);
}
/** Dev/test hook: advance the game by `seconds` of wall time in 1/30 s frames, then render (works in hidden tabs). */
window.NV3.advance = (seconds = 1, frameDt = 1 / 30) => {
  const n = Math.max(1, Math.round(seconds / frameDt));
  for (let i = 0; i < n; i++) advance(frameDt, i < n - 1);
  return world ? { t: +world.t.toFixed(1), ships: world.ships.length } : null;
};
function advance(dt, skipRender) {
  if (world) {
    const t0 = performance.now();
    if (slowmoLeft > 0) { slowmoLeft -= dt; if (slowmoLeft <= 0) timeScale = 1; }
    if (!world.outcome && world.speed > 0 && !portraitLocked()) {
      acc += dt * world.speed * timeScale;
      let n = 0;
      while (acc >= SIM.dt && n < SIM.maxStepsPerFrame) { step(world, SIM.dt); acc -= SIM.dt; n++; }
      if (n === SIM.maxStepsPerFrame) acc = 0;
    }
    world.alpha = Math.min(1, acc / SIM.dt);
    simMs = performance.now() - t0;
    if (dockOn) dockView.update(world, dt);
    else if (surfaceOn) surfaceView.update(world, dt);
    else {
      if (bcam && mode === 'play') bcam.update(dt);
      if (pilot) pilot.update(dt);
      controls.update(dt);
      views.planets.update(world, dt);
      views.ships.update(world, dt);
      views.explore.update(world, dt);
      views.fog.update(world, dt);
      views.swarm.update(world, dt);
      views.bh.update(world, dt);
    }
    // phase 5: moments that deserve a cinematic
    if (mode === 'play' && !surfaceOn && !dockOn) for (const ev of world.events) {
      const camFree = !(controls.userIdle && controls.userIdle() < 3);   // audit: no automatic flight right after a touch
      if (ev.type === 'campaign' && ev.phase === 'breach' && ev.pos && controls.flyTo && camFree) controls.flyTo(ev.pos, 520, Math.atan2(ev.pos.z, ev.pos.x) + 2.2, 0.42, 3.2);   // the Breach tears open
      else if (ev.type === 'campaign' && ev.phase === 'transit' && ev.to && controls.flyTo && camFree) controls.flyTo(ev.to, 300, Math.atan2(ev.to.z, ev.to.x) + 2.6, 0.5, 2.4);   // follow the armada out
      else if (ev.type === 'campaign' && ev.phase === 'flagship' && ev.pos && controls.flyTo && camFree) controls.flyTo(ev.pos, 420, Math.atan2(ev.pos.z, ev.pos.x) + 2.0, 0.38, 2.6);
      else if (ev.type === 'contact') cinema.contact(ev.fid);
      else if (ev.type === 'captured' && ev.owner === 0 && world.planets[ev.planetId]) cinema.capture(world.planets[ev.planetId]);
      else if (ev.type === 'happening' && ev.phase === 'start' && ev.kind === 'raid' && ev.pos && world.planets[ev.planetId] && world.planets[ev.planetId].owner === 0) cinema.raid(ev.pos, (world.factions[ev.owner] || {}).name || '', world.planets[ev.planetId].name);
      else if (ev.type === 'happening' && ev.phase === 'start' && ev.kind === 'mothership' && ev.pos) cinema.mothership(ev.pos);
      else if (ev.type === 'happening' && ev.phase === 'start' && ev.kind === 'comet' && ev.pos) cinema.comet(ev.pos);
      else if (ev.type === 'happening' && ev.phase === 'start' && ev.kind === 'storm') cinema.storm();
      else if (ev.type === 'spawn' && ev.owner === 0 && world.shipsById.get(ev.shipId)) {
        const s = world.shipsById.get(ev.shipId);
        world._firstOf = world._firstOf || {};
        if (!world._firstOf[s.type] && world.t > 5 && ['cruiser', 'destroyer', 'dreadnought', 'guardian', 'frigate'].includes(s.type)) { world._firstOf[s.type] = true; cinema.shipLaunch(ev.pos, SHIPS[s.type].name); }
      }
      else if (ev.type === 'happening' && ev.kind === 'swarm' && ev.phase === 'start' && ev.pos) cinema.swarmWake(ev.pos);
      else if (ev.type === 'happening' && ev.kind === 'architects' && ev.pos) cinema.architects(ev.pos, world.planets[ev.planetId] ? world.planets[ev.planetId].name : '');
    }
    if (bcam && mode === 'play' && !surfaceOn && !dockOn) bcam.consume(world.events);
    campUI.consume(world.events);
    if (views.ships.consume && !surfaceOn && !dockOn) views.ships.consume(world.events);   // wrecks
    views.fx.consume(world.events);
    hud.consume(world.events);
    if (audio) { try { audio.consume(world.events, world); audio.update(dt, ctx.camera, world); } catch (e) { console.error('[audio]', e); } }
    world.events.length = 0;
    views.fx.update(dt);
    hud.update(dt);
    campUI.update(dt);
    if (world.outcome && mode === 'play' && !world._outcomeShown) {
      world._outcomeShown = true;
      const home = world.planets[world.factions[0].homeId];
      if (surfaceOn) api.exitSurface();
      cinema.ending(world.outcome.winner === 0, home, () => hud.showOutcome(world.outcome));   // phase 5: a last shot first
    }
    cinema.update(dt);
  }
  if (skipRender) return;
  const r0 = performance.now();
  if (cinema.holoOn) ctx.renderOther(cinema.scene, cinema.camera, dt);
  else if (dockOn) ctx.renderOther(dockView.scene, dockView.camera, dt);
  else if (surfaceOn) ctx.renderOther(surfaceView.scene, surfaceView.camera, dt); else ctx.render(dt);
  perf.markSim(simMs);
  perf.markRender(performance.now() - r0);
}
// F3 = performance overlay (perf.js); adaptive quality runs from real rAF frame times only.
const perf = createPerf(ctx);
window.NV3.perf = perf;
window.addEventListener('resize', () => { ctx.resize(); surfaceView.resize(); cinema.resize(); dockView.resize(); });

api.menu();
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('bench')) setTimeout(() => runBenchmark(api, perf), 1200);
