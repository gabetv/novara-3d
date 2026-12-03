// NOVARA 3D — planet surface scene (2026-12-02). A separate three.js scene rendered through the same composer when the
// player is on the ground (colony phase, or a visit from orbit). Read-only over the world (sim/surface.js owns it).
// - a hexagonal island of faceted tiles coloured from the planet type (ore veins glow orange, crystal fields violet,
//   seas animated, mountains as rock stacks), trees / ice spikes / boulders on empty land;
// - a sea (or sand, ice sheet, lava, cloud sea) to the horizon in haze, a gradient sky with a big moon or gas giant;
// - buildings (render/surfaceModels.js) rising out of a hologram while they are built, a dust puff when done;
// - life: drones flying between the buildings, rovers driving around, clouds drifting with their shadows;
// - an orbit camera (drag to turn, pinch / wheel to zoom) and tile picking; the rocket launch cinematic.
import * as THREE from 'three';
import { PLANET_TYPES } from '../data.js';
import { rng } from '../core/util.js';
import { surfaceOf, slotTile, HEX_R } from '../sim/surface.js';
import { poiOn } from '../sim/expeditions.js';
import { buildArchitectsCity } from './architectsCity.js';
import { MODELS, SLOT_MODEL, makeMats } from './surfaceModels.js';
import { buildTerrain, scatterDeco, buildIslets, buildLotLines, drapeHex, makeSea } from './terrain.js';

const S = 4;                                   // hex radius (world units)
const CITY_AT = { x: -42, z: -60 };            // behind the island as seen by the default camera              // phase 6: the Architects' city, beside the island
export const hexPos = (q, r) => ({ x: S * Math.sqrt(3) * (q + r / 2), z: S * 1.5 * r });
function hexRound(fq, fr) {
  let x = fq, z = fr, y = -x - z;
  let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
  const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz; else if (dy > dz) ry = -rx - rz; else rz = -rx - ry;
  return [rx, rz];
}

/* per planet type: ground colours, sea kind, sky */
const LOOK = {
  terran: { land: 0x5f9a4c, land2: 0x7cb25a, cliff: 0x6b6256, sea: 'water', seaCol: 0x1f6fa8, sky: [0x3c7fd0, 0xbfe0f5], deco: 'tree' },
  ocean: { land: 0x6fae5a, land2: 0xd9c98e, cliff: 0x77706a, sea: 'water', seaCol: 0x1a5fa0, sky: [0x2f78d0, 0xc5e8f8], deco: 'palm' },
  desert: { land: 0xd8a35d, land2: 0xe8bf7a, cliff: 0xa8683a, sea: 'sand', seaCol: 0xd9a865, sky: [0xd98a4e, 0xf6d9a8], deco: 'rock' },
  ice: { land: 0xdde9f2, land2: 0xb8d3e8, cliff: 0x8fa6bd, sea: 'ice', seaCol: 0x9ec9e6, sky: [0x6a9ad8, 0xe6f2fb], deco: 'spike' },
  volcanic: { land: 0x6a5048, land2: 0x7c5c4a, cliff: 0x3e302c, sea: 'lava', seaCol: 0x2a1410, sky: [0x5a2a2a, 0xd8784a], deco: 'rock' },
  gas: { land: 0x8a7aa8, land2: 0xa597c2, cliff: 0x5e5276, sea: 'cloud', seaCol: 0xe2d6f2, sky: [0x6a4fa8, 0xe6c8ff], deco: 'spike' },
};

export function createSurfaceView(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / Math.max(1, window.innerHeight), 0.3, 1500);
  const M = makeMats();
  let root = null, built = null, time = 0, curW = null;
  const cam = { yaw: 0.6, pitch: 0.63, dist: 52, tx: 0, tz: 0, goalDist: 52 };
  let launch = null;

  // environment for reflections (PBR materials look like real metal and glass)
  let envTex = null;
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x34465e);
    const hemi = new THREE.HemisphereLight(0x9fb8d8, 0x2a2018, 1.2);
    env.add(hemi);
    envTex = pm.fromScene(env, 0.04).texture;
    pm.dispose();
  } catch (e) { envTex = null; }

  /** a small environment map from the planet's sky (zenith, horizon glow, a dark sea below, the sun): PBR metal looks real */
  let skyEnvTex = null;
  function skyEnv(L) {
    try {
      if (skyEnvTex) { skyEnvTex.dispose(); skyEnvTex = null; }
      const es = new THREE.Scene();
      const m = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { uTop: { value: new THREE.Color(L.sky[0]) }, uLow: { value: new THREE.Color(L.sky[1]) }, uSea: { value: new THREE.Color(L.seaCol).multiplyScalar(0.55) } },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 uTop, uLow, uSea; varying vec3 vP; void main(){ vec3 c = vP.y > 0.0 ? mix(uLow * 1.25, uTop, smoothstep(0.0, 0.7, vP.y)) : mix(uLow * 0.9, uSea, smoothstep(0.0, -0.25, vP.y)); float s = pow(max(dot(vP, normalize(vec3(0.8, 0.55, 0.3))), 0.0), 220.0); gl_FragColor = vec4(c + vec3(6.0, 5.2, 4.2) * s, 1.0); }' });
      es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), m));
      const pm = new THREE.PMREMGenerator(renderer);
      skyEnvTex = pm.fromScene(es, 0).texture;
      pm.dispose(); m.dispose(); es.children[0].geometry.dispose();
      return skyEnvTex;
    } catch (e) { return null; }
  }

  function clear() {
    if (!root) return;
    scene.remove(root);
    const keep = new Set(Object.values(M));
    root.traverse((o) => {
      if (o.isLight && o.dispose) o.dispose();   // audit: frees the sun's shadow map (it leaked on every visit)
      if (o.isInstancedMesh) o.dispose();             // instance buffers of the vegetation
      if (o.geometry) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) if (!keep.has(m) && m !== smokeM && m !== ashM) m.dispose();
    });
    if (built && built.T) built.T.depthTex.dispose();
    root = null; built = null;
  }

  /* -- build the whole scene for one planet -- */
  function build(w, p) {
    curW = w;
    clear();
    root = new THREE.Group();
    scene.add(root);
    const L = LOOK[p.type] || LOOK.terran;
    const T = PLANET_TYPES[p.type] || {};
    const r = rng(((w.seed >>> 0) ^ Math.imul(p.id + 11, 0x51ed27)) >>> 0);
    scene.environment = skyEnv(L) || envTex;   // metals and glass reflect this planet's own sky
    const skyTop = new THREE.Color(L.sky[0]), skyLow = new THREE.Color(L.sky[1]);
    scene.fog = new THREE.Fog(skyLow, 130, 420);
    scene.background = skyLow.clone();

    // sun + fill
    const sun = new THREE.DirectionalLight(0xffdcae, 2.5);
    sun.position.set(48, 34, 18);
    sun.castShadow = true;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);   // audit: phones get a lighter shadow map
    Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 160 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    root.add(sun, sun.target);
    root.add(new THREE.HemisphereLight(skyTop, new THREE.Color(L.land).multiplyScalar(0.4), 0.6));   // shadows stay readable
    const rim = new THREE.DirectionalLight(0x9fc8ff, 0.55);   // cool back light: silhouettes stand out from the sea
    rim.position.set(-40, 25, -35); root.add(rim);

    // sky dome: gradient, faint stars near the zenith, a big moon / gas giant and the sun disc
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTop: { value: skyTop }, uLow: { value: skyLow } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uTop; uniform vec3 uLow; varying vec3 vP; float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); } void main(){ float k = smoothstep(-0.05, 0.6, vP.y); vec3 c = mix(uLow, uTop, k); vec3 q = floor(vP * 260.0); float s = step(0.9985, h(q)) * smoothstep(0.35, 0.9, vP.y); gl_FragColor = vec4(c + s * 0.8, 1.0); }',
    });
    root.add(new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat));
    const bodyCol = new THREE.Color((T.palette && T.palette[0]) || '#ffffff');
    const moon = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 20), new THREE.MeshBasicMaterial({ color: p.type === 'gas' ? 0xf1d6a8 : 0xd8c8f2, fog: false, transparent: true, opacity: 0.85 }));
    moon.position.set(-420, 260, -560);
    root.add(moon);
    const ring = new THREE.Mesh(new THREE.RingGeometry(120, 190, 64), new THREE.MeshBasicMaterial({ color: 0xe8d8ff, side: THREE.DoubleSide, transparent: true, opacity: 0.35, fog: false }));
    ring.position.copy(moon.position); ring.rotation.set(1.2, 0.3, 0.2);
    root.add(ring);
    const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(28, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.94, 0.82), fog: false }));
    sunDisc.position.set(480, 620, 300); sunDisc.lookAt(0, 0, 0);
    root.add(sunDisc);
    void bodyCol;

    // island: one continuous faceted landscape (render/terrain.js) — flat building pads on the hex tiles that blend into
    // each other, beaches, mountains on rock tiles, lagoons on water tiles; the sea is a shader that reads its depth
    const Sf = surfaceOf(w, p);
    if (w.phase !== 'colony') slotTile(w, p, 0);   // the planet's buildings stand on their tiles (any owner)
    const tileTop = [];
    for (const t of Sf.tiles) tileTop[t.i] = t.kind === 'water' ? -0.55 : t.kind === 'rock' ? 0.6 : 0.4 + t.h * 0.6;
    const rocks = Sf.tiles.filter((t) => t.kind === 'rock');
    const lt = rocks.length ? rocks[0] : Sf.tiles.find((t) => t.kind === 'land' && !t.b && Math.max(Math.abs(t.q), Math.abs(t.r), Math.abs(-t.q - t.r)) === HEX_R);
    const flatTiles = new Set(poiOn(w, p.id).map((q) => q.tile));
    if (lt) flatTiles.add(lt.i);
    // (coarse: the phone profile, declared with the sun's shadow map above)
    const tseed = ((w.seed >>> 0) ^ Math.imul(p.id + 5, 0x2c1b3c6d)) >>> 0;
    // the Architects' city stands on a shallow reef: turquoise water and surf around its foundation
    const hasCity = !!(w.arch && w.arch.pid === p.id);
    const reefH = (x, z) => { const dx = x - CITY_AT.x, dz = z - CITY_AT.z, an = Math.atan2(dz, dx), d = Math.hypot(dx, dz) - 4.5 * Math.sin(an * 3 + 0.7) - 2.5 * Math.sin(an * 5 - 1.3) - 1.5 * Math.sin(an * 9 + 2.1); return -1.25 - 6.5 * Math.pow(Math.min(1, Math.max(0, (d - 25) / 14)), 1.4) - 0.35 * Math.sin(x * 0.3) * Math.sin(z * 0.27); };
    const TR = buildTerrain({ Sf, S, tileTop: tileTop.slice(), L, type: p.type, seed: tseed, coarse, peakSkip: flatTiles, extraH: hasCity ? reefH : null, depthExt: hasCity ? 112 : 0 });
    for (const pk of TR.peaks) tileTop[pk.i] = TR.H(pk.x, pk.z);   // a mountain tile's "top" is its summit (drones, selection)
    root.add(TR.mesh);
    const sea = makeSea({ L, depthTex: TR.depthTex, ext: TR.ext, sunDir: sun.position, fog: scene.fog, skyLow, coarse });
    root.add(sea);
    const lots = buildLotLines({ T: TR, Sf, S });
    root.add(lots);

    // tile dressing: forests, bushes, boulders, ore chunks, crystal clusters — instanced, hidden per tile under buildings
    const D = scatterDeco({ T: TR, Sf, S, type: p.type, seed: tseed, coarse, crystalMat: M.violetGlow });
    root.add(D.group);
    const tileDeco = D.tileDeco;

    // selection marker: a glowing hex ring lying on the ground of a tile
    const sel = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.6, 1.7), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    sel.visible = false; sel.renderOrder = 3; root.add(sel);
    const hintMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.4, 0.6), transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
    const hints = new THREE.Group(); root.add(hints);

    // ---- phase 2: islets on the horizon, one landmark per planet type
    const foam = [];
    root.add(buildIslets({ L, type: p.type, seed: tseed }));
    const cliffM = new THREE.MeshStandardMaterial({ color: L.cliff, flatShading: true, roughness: 0.95 });
    let landmark = null;
    {
      if (lt) {
        const { x, z } = hexPos(lt.q, lt.r);
        const g = new THREE.Group(); g.position.set(x, tileTop[lt.i], z); root.add(g);
        const dg = tileDeco.get(lt.i); if (dg) dg.visible = false;
        const glow = (c) => new THREE.MeshBasicMaterial({ color: c });
        if (p.type === 'volcanic') {          // a smoking volcano with a lava crater
          const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 4.2, 7, 9), cliffM); cone.position.y = 3.5; cone.castShadow = true; g.add(cone);
          const lava = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.2, 9), glow(new THREE.Color(2.4, 0.8, 0.2))); lava.position.y = 7; g.add(lava);
          landmark = { g, kind: 'smoke', at: new THREE.Vector3(x, tileTop[lt.i] + 7.2, z), smoke: [] };
        } else if (p.type === 'desert') {     // a wind-carved stone arch
          for (const sx of [-1.8, 1.8]) { const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 6, 6), cliffM); pil.position.set(sx, 3, 0); pil.castShadow = true; g.add(pil); }
          const arch = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.8, 6, 12, Math.PI), cliffM); arch.position.y = 5.8; arch.castShadow = true; g.add(arch);
          landmark = { g };
        } else if (p.type === 'ice') {        // a cluster of glowing ice spires
          const iceM = new THREE.MeshStandardMaterial({ color: 0xcfefff, roughness: 0.15, metalness: 0.2, flatShading: true, emissive: new THREE.Color(0.1, 0.25, 0.4), transparent: true, opacity: 0.9 });
          for (let k = 0; k < 6; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.7 + k * 0.12, 4 + k * 1.3, 5), iceM); const a2 = k * 1.1; sp.position.set(Math.cos(a2) * 1.4, (4 + k * 1.3) / 2, Math.sin(a2) * 1.4); sp.rotation.z = Math.cos(a2) * 0.2; sp.castShadow = true; g.add(sp); }
          landmark = { g };
        } else if (p.type === 'gas') {        // floating rocks
          for (let k = 0; k < 4; k++) { const fr = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2 + k * 0.4, 0), cliffM); fr.position.set(Math.cos(k * 1.6) * 2.5, 5 + k * 1.5, Math.sin(k * 1.6) * 2.5); fr.castShadow = true; g.add(fr); }
          landmark = { g, kind: 'float', y0: g.position.y };
        } else {                              // terran / ocean: a giant ancient tree with a firefly
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.4, 7, 7), new THREE.MeshStandardMaterial({ color: 0x6a4a30, flatShading: true, roughness: 0.9 })); trunk.position.y = 3.5; trunk.castShadow = true; g.add(trunk);
          const crownM = new THREE.MeshStandardMaterial({ color: 0x4f9a48, flatShading: true, roughness: 0.8 });
          for (let k = 0; k < 5; k++) { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(2.4 - k * 0.15, 0), crownM); c.position.set(Math.cos(k * 1.3) * 1.6, 7.4 + (k % 2) * 1.1, Math.sin(k * 1.3) * 1.6); c.castShadow = true; g.add(c); }
          const firefly = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), glow(new THREE.Color(1.8, 1.6, 0.6)));
          firefly.position.set(1.5, 5, 1); g.add(firefly);
          landmark = { g, kind: 'tree', firefly };
        }
      }
    }

    // ---- phase 3: sites to explore (ruins, wreck, anomaly, escape pod) with a light beacon while unexplored
    const poiViews = [];
    for (const q of poiOn(w, p.id)) {
      const t = Sf.tiles[q.tile];
      const { x, z } = hexPos(t.q, t.r);
      const g = new THREE.Group(); g.position.set(x, tileTop[t.i], z); root.add(g);
      const dg = tileDeco.get(t.i); if (dg) dg.visible = false;
      const stone = new THREE.MeshStandardMaterial({ color: 0xcfc6b0, flatShading: true, roughness: 0.9 });
      const glyph = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.4, 1.8) });
      let spin = null;
      if (q.kind === 'ruins') {
        for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2, h = 1.2 + ((k * 37) % 5) * 0.45; const c = new THREE.Mesh(new THREE.BoxGeometry(0.7, h, 0.7), stone); c.position.set(Math.cos(a) * 2.3, h / 2, Math.sin(a) * 2.3); c.rotation.set(0.1 * Math.sin(k), a, 0.12 * Math.cos(k * 2)); c.castShadow = true; g.add(c); }
        const slab = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.4, 6), stone); slab.position.y = 0.2; slab.castShadow = true; g.add(slab);
        const gl = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.85, 6), glyph); gl.rotation.x = -Math.PI / 2; gl.position.y = 0.42; g.add(gl);
      } else if (q.kind === 'wreck') {
        const hullM = new THREE.MeshStandardMaterial({ color: 0x4a4f58, flatShading: true, roughness: 0.6, metalness: 0.5 });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 6, 7), hullM); body.rotation.set(0.25, 0.6, Math.PI / 2 - 0.35); body.position.y = 0.6; body.castShadow = true; g.add(body);
        const wing = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.15, 1.4), hullM); wing.position.set(0.6, 0.4, 1.4); wing.rotation.set(0.3, 0.4, -0.2); wing.castShadow = true; g.add(wing);
        const scorch = new THREE.Mesh(new THREE.CircleGeometry(3, 10), new THREE.MeshBasicMaterial({ color: 0x1a1612, transparent: true, opacity: 0.55, depthWrite: false })); scorch.rotation.x = -Math.PI / 2; scorch.position.y = 0.05; g.add(scorch);
      } else if (q.kind === 'anomaly') {
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), new THREE.MeshStandardMaterial({ color: 0x101820, emissive: new THREE.Color(0.2, 0.7, 1.0), emissiveIntensity: 0.9, flatShading: true, metalness: 0.6, roughness: 0.2 }));
        core.position.y = 2.6; g.add(core);
        const ringM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.3, 1.8) });
        const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.05, 6, 32), ringM); r1.position.y = 2.6; g.add(r1);
        const r2 = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.04, 6, 32), ringM); r2.position.y = 2.6; r2.rotation.x = Math.PI / 2; g.add(r2);
        spin = [core, r1, r2];
      } else {
        const podM = new THREE.MeshStandardMaterial({ color: 0xe8e2d8, flatShading: true, roughness: 0.5 });
        const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.6, 1.2, 4, 8), podM); pod.rotation.z = 1.2; pod.position.y = 0.6; pod.castShadow = true; g.add(pod);
        const chute = new THREE.Mesh(new THREE.CircleGeometry(1.6, 8), new THREE.MeshStandardMaterial({ color: 0xf08a3a, side: THREE.DoubleSide, flatShading: true })); chute.rotation.x = -Math.PI / 2 + 0.2; chute.position.set(-1.8, 0.1, 0.4); g.add(chute);
      }
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.9, 30, 10, 1, true), new THREE.MeshBasicMaterial({ color: q.kind === 'ruins' || q.kind === 'anomaly' ? new THREE.Color(0.4, 1.3, 1.6) : new THREE.Color(1.6, 1.2, 0.4), transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      beacon.position.y = 15; g.add(beacon);
      const scan = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.9, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.5, 1.6), transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
      scan.rotation.x = -Math.PI / 2; scan.position.y = 0.3; scan.visible = false; g.add(scan);
      poiViews.push({ q, g, beacon, scan, spin });
    }

    // ---- phase 6: the city of the Architects floats beside the island of its world
    let city = null;
    if (w.arch && w.arch.pid === p.id) {
      city = buildArchitectsCity();
      city.group.position.set(CITY_AT.x, -0.4, CITY_AT.z);
      root.add(city.group);
      root.add(reefMesh(reefH, L));
      // a bridge from the island's shore to the city's nearest pier
      const ang = Math.atan2(-CITY_AT.z, -CITY_AT.x), armA = Math.round(ang / (Math.PI / 3)) * (Math.PI / 3);
      const pier = new THREE.Vector3(CITY_AT.x + Math.cos(armA) * 33, 0, CITY_AT.z + Math.sin(armA) * 33);
      const dir = new THREE.Vector3(-pier.x, 0, -pier.z).normalize();
      let land = pier.clone();
      for (let s = 0; s < 80; s++) { land.addScaledVector(dir, 0.5); if (TR.H(land.x, land.z) > 0.15) break; }
      land.addScaledVector(dir, 1.2); land.y = TR.H(land.x, land.z);
      city.addBridge(land, pier);
    }

    // life: drones, rovers, clouds
    const drones = [];
    const droneG = new THREE.Group(); root.add(droneG);
    for (let k = 0; k < 5; k++) {
      const d = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.5), M.white); body.castShadow = true; d.add(body);
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const rot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 10), M.dark); rot.position.set(a * 0.38, 0.1, b * 0.38); d.add(rot); }
      const lt = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), k % 2 ? M.cyan : M.redLight); lt.position.y = -0.12; d.add(lt);
      droneG.add(d);
      drones.push({ o: d, a: null, b: null, t: 1, speed: 0.12 + r() * 0.1, lt });
    }
    const rovers = [];
    for (let k = 0; k < 3; k++) {
      const v = new THREE.Group();
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.4, 0.7), M.white); b.position.y = 0.45; b.castShadow = true; v.add(b);
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.6), M.glass); c.position.set(0.3, 0.75, 0); v.add(c);
      for (const x of [-0.4, 0, 0.4]) for (const z of [-0.4, 0.4]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 10), M.black); wh.rotation.x = Math.PI / 2; wh.position.set(x, 0.18, z); v.add(wh); }
      const lt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.4), M.win); lt.position.set(0.56, 0.5, 0); v.add(lt);
      root.add(v);
      rovers.push({ o: v, a: null, b: null, t: 1, speed: 0.05 + r() * 0.04 });
    }
    const clouds = [];
    const cloudM = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1, transparent: true, opacity: 0.92 });
    for (let k = 0; k < 6; k++) {
      const c = new THREE.Group();
      for (let j = 0; j < 4; j++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1.8 + r() * 1.6, 0), cloudM); m.position.set(j * 2 - 3, r() * 0.8, r() * 1.6 - 0.8); m.scale.y = 0.6; m.castShadow = true; c.add(m); }
      c.position.set(r.range(-90, 90), 22 + r() * 10, r.range(-90, 90));
      root.add(c);
      clouds.push(c);
    }

    if (city) for (const c of clouds) c.position.y += 34;   // the city's spires rise into the sky: clouds stay above them
    built = { p, Sf, tileTop, tileDeco, sel, hints, hintMat, buildings: new Map(), drones, rovers, clouds, sea, T: TR, lots, sun, puffs: [], foam, landmark, poiViews, city };
    sync(w);
  }

  /* -- buildings: create / update the model on each tile from the world state -- */
  function wantOn(w, t) {
    // colony building, or the economic slot standing on that tile (space phase)
    const p = built.p;
    if (t.slot != null && p.slots[t.slot]) {
      const sl = p.slots[t.slot];
      const q = p.queue.find((it) => it.kind === 'build' && it.slot === t.slot);
      const b = sl.b || (q ? q.b : null);
      if (!b) return null;
      return { key: `s:${b}`, model: SLOT_MODEL[b], lvl: sl.lvl || 1, prog: q && !sl.b ? 1 - q.t / q.total : 1, up: q && sl.b ? 1 - q.t / q.total : null };
    }
    if (!t.b) return null;
    return { key: `c:${t.b}`, model: t.b, lvl: t.lvl, prog: t.t > 0 ? 1 - t.t / t.total : 1, up: null };
  }
  function sync(w) {
    const B = built;
    if (!B) return;
    for (const t of B.Sf.tiles) {
      const want = wantOn(w, t);
      let cur = B.buildings.get(t.i);
      if (cur && (!want || cur.key !== want.key)) { root.remove(cur.wrap); B.buildings.delete(t.i); cur = null; }
      if (want && !cur && MODELS[want.model]) {
        const md = MODELS[want.model](M);
        const wrap = new THREE.Group();
        const { x, z } = hexPos(t.q, t.r);
        wrap.position.set(x, B.tileTop[t.i], z);
        wrap.rotation.y = (t.i * 1.047) % (Math.PI * 2);
        md.group.scale.setScalar(1);
        wrap.userData.base = 1.12;   // buildings fill more of their tile
        wrap.add(md.group);
        // hologram ghost shown while building
        const ghost = md.group.clone(true);
        ghost.traverse((o) => { if (o.isMesh) { o.material = M.holo; o.castShadow = false; } });
        wrap.add(ghost);
        root.add(wrap);
        cur = { key: want.key, wrap, md, ghost, was: want.prog };
        B.buildings.set(t.i, cur);
        const dg = B.tileDeco.get(t.i); if (dg) dg.visible = false;   // clear the trees under it
      }
      if (cur) {
        const prog = want.prog;
        const building = prog < 1;
        cur.ghost.visible = building || (want.up != null);
        const k = building ? Math.max(0.04, prog) : 1;
        cur.md.group.scale.set(1, k, 1);
        const lv = (cur.wrap.userData.base || 1) * (1 + 0.06 * Math.min(4, (want.lvl || 1) - 1));
        cur.wrap.scale.setScalar(lv);
        if (cur.was < 1 && prog >= 1) puff(cur.wrap.position);
        cur.was = prog;
      }
      const dg = B.tileDeco.get(t.i); if (dg && !want) dg.visible = true;
    }
  }

  function puff(at) {
    const g = new THREE.Group(); g.position.copy(at);
    const m = new THREE.MeshStandardMaterial({ color: 0xd8cbb8, flatShading: true, transparent: true, opacity: 0.8, roughness: 1 });
    for (let k = 0; k < 10; k++) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), m); const a = (k / 10) * Math.PI * 2; s.position.set(Math.cos(a) * 1.5, 0.4, Math.sin(a) * 1.5); s.userData.v = [Math.cos(a) * 3, 1.2, Math.sin(a) * 3]; g.add(s); }
    root.add(g);
    built.puffs.push({ g, m, t: 0 });
  }

  /* -- per frame -- */
  const _v = new THREE.Vector3();
  function tileCentre(i) { const t = built.Sf.tiles[i]; const { x, z } = hexPos(t.q, t.r); return _v.set(x, built.tileTop[i], z).clone(); }
  function pickTarget() {
    // half the flights go to a building, the others survey the island
    const ids = [...built.buildings.keys()];
    if (ids.length > 1 && Math.random() < 0.5) return tileCentre(ids[Math.floor(Math.random() * ids.length)]);
    const land = built.Sf.tiles.filter((t) => t.kind !== 'water');
    return tileCentre(land[Math.floor(Math.random() * land.length)].i);
  }
  function update(w, dt) {
    if (!built) return;
    time += dt;
    sync(w);
    for (const b of built.buildings.values()) if (b.md.anim) b.md.anim(time, dt);
    // sea waves
    built.sea.material.uniforms.uTime.value = time;   // waves, foam and glints run on the GPU
    // drones hop between buildings on arcs; rovers drive on the ground
    for (const d of built.drones) {
      if (d.t >= 1) { d.a = d.b ? d.b.clone() : tileCentre(0); d.b = pickTarget(); d.t = 0; d.len = Math.max(4, d.a.distanceTo(d.b)); }
      d.t = Math.min(1, d.t + (dt * 6) / d.len * d.speed * 10);
      const e = d.t * d.t * (3 - 2 * d.t);
      d.o.position.lerpVectors(d.a, d.b, e); d.o.position.y += 5 + 3 * Math.sin(Math.PI * e);
      d.o.rotation.y = Math.atan2(d.b.x - d.a.x, d.b.z - d.a.z);
      d.lt.visible = (time * 2 + d.speed * 10) % 1 < 0.5;
    }
    for (const v of built.rovers) {
      if (v.t >= 1) { v.a = v.b ? v.b.clone() : tileCentre(0); const tt = built.Sf.tiles.filter((t) => t.kind !== 'water' && t.kind !== 'rock'); const t = tt[Math.floor(Math.random() * tt.length)]; v.b = tileCentre(t.i); v.b.x += 1.8; v.t = 0; v.len = Math.max(3, v.a.distanceTo(v.b)); }
      v.t = Math.min(1, v.t + (dt * 3.5) / v.len);
      v.o.position.lerpVectors(v.a, v.b, v.t); v.o.position.y = Math.max(-0.4, built.T.H(v.o.position.x, v.o.position.z)) + 0.05 * Math.sin(time * 9);   // rovers follow the ground
      v.o.rotation.y = Math.atan2(-(v.b.z - v.a.z), v.b.x - v.a.x);
    }
    for (const c of built.clouds) { c.position.x += dt * 1.6; if (c.position.x > 110) c.position.x = -110; }
    if (built.city && curW && curW.arch) { const rs = {}; for (const k in curW.arch.rooms) rs[k] = curW.arch.rooms[k].state; built.city.update(dt, rs); }
    for (const v of built.poiViews) {   // phase 3: site beacons and the expedition scan
      const running = v.q.state === 'running';
      v.beacon.visible = v.q.state === 'open';
      v.beacon.material.opacity = 0.16 + 0.08 * Math.sin(time * 2 + v.q.id);
      v.scan.visible = running;
      if (running) { const k = (time * 0.6) % 1; v.scan.scale.setScalar(0.4 + k * 1.2); v.scan.material.opacity = 0.9 * (1 - k); }
      if (v.spin) { v.spin[0].rotation.y += dt * 0.8; v.spin[1].rotation.z += dt * 0.6; v.spin[2].rotation.y += dt * 0.9; v.spin[0].position.y = 2.6 + 0.3 * Math.sin(time * 1.5); }
    }
    for (let k = 0; k < built.foam.length; k++) built.foam[k].scale.setScalar(1 + 0.035 * Math.sin(time * 1.2 + k));
    const LM = built.landmark;
    if (LM && LM.kind === 'smoke') {
      if (Math.random() < dt * 6) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), ashM); s.position.copy(LM.at); s.userData.v = new THREE.Vector3((Math.random() - 0.5) * 1.2, 2.2, (Math.random() - 0.5) * 1.2); root.add(s); LM.smoke.push(s); }
      for (let i = LM.smoke.length - 1; i >= 0; i--) { const s = LM.smoke[i]; s.position.addScaledVector(s.userData.v, dt); s.scale.multiplyScalar(1 + dt * 0.35); if (s.position.y > LM.at.y + 16) { root.remove(s); s.geometry.dispose(); LM.smoke.splice(i, 1); } }
    } else if (LM && LM.kind === 'float') LM.g.position.y = LM.y0 + 0.6 * Math.sin(time * 0.8);
    else if (LM && LM.kind === 'tree') LM.firefly.position.set(1.5 * Math.cos(time * 0.7), 5 + Math.sin(time * 1.3), 1.5 * Math.sin(time * 0.7));
    if (descent > 0) { descent = Math.max(0, descent - dt); cam.pitch = (cityView ? 0.38 : 0.63) + 0.75 * Math.pow(descent / DESCENT, 2); }
    for (let i = built.puffs.length - 1; i >= 0; i--) {
      const P2 = built.puffs[i]; P2.t += dt;
      for (const s of P2.g.children) { const v = s.userData.v; s.position.x += v[0] * dt; s.position.y += v[1] * dt; s.position.z += v[2] * dt; s.scale.setScalar(1 + P2.t * 1.5); }
      P2.m.opacity = Math.max(0, 0.8 - P2.t * 0.8);
      if (P2.t > 1) { root.remove(P2.g); P2.m.dispose(); built.puffs.splice(i, 1); }
    }
    // launch cinematic
    if (launch) stepLaunch(dt);
    if (landing) stepLanding(dt);
    if (!built) return;   // the launch can close the ground view from its own callback
    // camera
    {
      const fn = cityView ? 260 : 130, ff = cityView ? 820 : 420;
      if (scene.fog.near !== fn) { scene.fog.near = fn; scene.fog.far = ff; built.sea.material.uniforms.uFogNear.value = fn; built.sea.material.uniforms.uFogFar.value = ff; }
      const S2 = built.sun, wide = cityView ? 62 : 34, sc = S2.shadow.camera;
      S2.target.position.set(cam.tx, 0, cam.tz); S2.position.set(cam.tx + 48 * (cityView ? 1.8 : 1), 34 * (cityView ? 1.8 : 1), cam.tz + 18 * (cityView ? 1.8 : 1));
      if (sc.right !== wide) { sc.left = sc.bottom = -wide; sc.right = sc.top = wide; sc.far = cityView ? 300 : 160; sc.updateProjectionMatrix(); }
    }
    cam.dist += (cam.goalDist - cam.dist) * Math.min(1, dt * (descent > 0 ? 2.2 : 6));
    const cp = Math.cos(cam.pitch);
    camera.position.set(cam.tx + Math.sin(cam.yaw) * cp * cam.dist, Math.sin(cam.pitch) * cam.dist, cam.tz + Math.cos(cam.yaw) * cp * cam.dist);
    if (landing && landing.look) camera.lookAt(landing.look);
    else if (launch && launch.look) camera.lookAt(launch.look); else camera.lookAt(cam.tx, cityView ? 31 : -2.5, cam.tz);   // the city's spire fits in the frame   // aim a little below the deck: the island sits mid-frame
    if (!launch && !landing) cam.yaw += dt * 0.012;   // a slow drift: the colony is alive
  }

  /* -- picking & selection -- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6), hit = new THREE.Vector3();
  function pick(cx, cy, dom) {
    if (!built) return null;
    const rc = dom.getBoundingClientRect();
    ndc.set(((cx - rc.left) / rc.width) * 2 - 1, -((cy - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (built.city) {   // phase 6: the city is picked as a whole (-1)
      const c = new THREE.Vector3(CITY_AT.x, 6, CITY_AT.z);
      if (ray.ray.distanceSqToPoint(c) < 24 * 24) return -1;
    }
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    const fq = (Math.sqrt(3) / 3 * hit.x - hit.z / 3) / S, fr = (2 / 3 * hit.z) / S;
    const [q, r] = hexRound(fq, fr);
    const t = built.Sf.at.get(`${q},${r}`);
    return t ? t.i : null;
  }
  function select(i) {
    if (!built) return;
    if (i == null || i < 0) { built.sel.visible = false; return; }
    const t = built.Sf.tiles[i], { x, z } = hexPos(t.q, t.r);
    built.sel.geometry.dispose();
    built.sel.geometry = drapeHex(built.T.H, x, z, S * 0.8, S * 0.95, 0.12);
    built.sel.visible = true;
  }
  /** green outlines on the tiles where something can be built */
  function hint(list) {
    if (!built) return;
    const H = built.hints;
    while (H.children.length) { const o = H.children.pop(); o.geometry.dispose(); }
    for (const i of list || []) {
      const t = built.Sf.tiles[i], { x, z } = hexPos(t.q, t.r);
      const m = new THREE.Mesh(drapeHex(built.T.H, x, z, 0, S * 0.9, 0.09), built.hintMat); m.renderOrder = 2; H.add(m);
    }
  }

  /* -- launch cinematic: ignition, lift-off, camera follows up into the sky -- */
  /** colony opening: the landing module comes down on its thrusters (colony phase only) */
  let landing = null;
  function startLanding(dur = 7) {
    if (!built) return;
    if (curW) sync(curW);
    const hq = built.buildings.get(built.Sf.at.get('0,0').i);   // the landing module stands on the centre tile
    if (!hq) return;
    const flames = new THREE.Group();
    const fm = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.3, 0.5), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; const f = new THREE.Mesh(new THREE.ConeGeometry(0.42, 3.2, 10, 1, true), fm); f.rotation.x = Math.PI; f.position.set(Math.cos(a) * 0.7, -0.4, Math.sin(a) * 0.7); flames.add(f); }
    flames.position.y = 1.4; hq.wrap.add(flames);
    landing = { t: 0, dur, hq, flames, fm, y0: hq.wrap.position.y, dust: false };
    hq.wrap.position.y = landing.y0 + 70;
    cam.pitch = 0.32; cam.goalDist = 46; cam.dist = 40; descent = 0;
  }
  function stepLanding(dt) {
    const L = landing; L.t += dt;
    const k = Math.min(1, L.t / (L.dur * 0.75));
    const e = 1 - Math.pow(1 - k, 3);                    // decelerates onto the pad
    L.hq.wrap.position.y = L.y0 + 70 * (1 - e);
    L.hq.wrap.rotation.y += dt * 0.25 * (1 - e);
    for (const f of L.flames.children) f.scale.set(1, 0.8 + 0.4 * Math.random() + 1.2 * (1 - e), 1);
    if (k >= 1 && !L.dust) { L.dust = true; puff(L.hq.wrap.position); puff(L.hq.wrap.position); }
    if (k >= 1) L.fm.opacity = Math.max(0, L.fm.opacity - dt * 1.2);
    // camera: low and close on the falling lander, then rises to the strategic view
    const look = L.hq.wrap.position;
    cam.tx += (look.x - cam.tx) * Math.min(1, dt * 3); cam.tz += (look.z - cam.tz) * Math.min(1, dt * 3);
    if (L.t > L.dur * 0.8) { cam.goalDist = window.innerWidth < 900 ? 54 : 57; cam.pitch += (0.63 - cam.pitch) * Math.min(1, dt * 1.5); }
    landing.look = new THREE.Vector3(look.x, look.y + 2, look.z);
    if (L.t >= L.dur) { L.hq.wrap.remove(L.flames); L.fm.dispose(); L.hq.wrap.position.y = L.y0; landing = null; }
  }

  function startLaunch(onDone) {
    if (!built) { onDone(); return; }
    if (curW) sync(curW);   // "skip" builds the colony at once: make sure the astroport model exists
    let portB = null;
    for (const b of built.buildings.values()) if (b.md.rocket) portB = b;
    if (!portB) { onDone(); return; }
    portB.wrap.updateMatrixWorld(true);
    launch = { t: 0, B: portB, onDone, look: new THREE.Vector3(), smoke: [] };
    portB.md.flame.visible = true;
  }
  const smokeM = new THREE.MeshStandardMaterial({ color: 0xeeeeee, flatShading: true, transparent: true, opacity: 0.85, roughness: 1 });
  const ashM = new THREE.MeshStandardMaterial({ color: 0x4a4240, flatShading: true, transparent: true, opacity: 0.5, roughness: 1, depthWrite: false });
  function stepLaunch(dt) {
    const L2 = launch; L2.t += dt;
    const rk = L2.B.md.rocket;
    const t = Math.max(0, L2.t - 1.2);                                   // 1.2 s of ignition on the pad
    rk.position.y = 0.42 + 2.2 * t * t * t + 3 * t * t;
    for (const a of L2.B.md.arms) a.rotation.y = Math.min(1.2, L2.t * 1.5);
    if (Math.random() < 0.45) {   // smoke billows
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8 + Math.random(), 0), smokeM);
      const wp = new THREE.Vector3(0, 0, 0); rk.localToWorld(wp);
      s.position.copy(wp); s.userData.v = new THREE.Vector3((Math.random() - 0.5) * 6, t > 0 ? -2 : 1.5, (Math.random() - 0.5) * 6);
      root.add(s); L2.smoke.push(s);
    }
    for (const s of L2.smoke) { s.position.addScaledVector(s.userData.v, dt); s.userData.v.multiplyScalar(1 - dt * 0.8); if (s.scale.x < 3.2) s.scale.multiplyScalar(1 + dt * 0.6); }
    const wp = new THREE.Vector3(0, 3, 0); rk.localToWorld(wp);
    L2.look.copy(wp);
    cam.goalDist = 60 + t * 18; cam.pitch = Math.max(0.15, 0.72 - t * 0.12);
    if (L2.t > 5.6) {
      for (const s of L2.smoke) root.remove(s);
      const cb = L2.onDone; launch = null; cb();
    }
  }

  /* -- camera input from the UI -- */
  function orbit(dx, dy) { cam.yaw -= dx * 0.006; cam.pitch = Math.max(0.28, Math.min(1.35, cam.pitch + dy * 0.004)); }
  function zoom(k) { cam.goalDist = Math.max(22, Math.min(110, cam.goalDist * k)); }
  function focusTile(i) { if (!built || i == null) return; if (i < 0) { cam.tx = CITY_AT.x + 6; cam.tz = CITY_AT.z + 8; cam.goalDist = 112; cam.pitch = 0.38; cityView = true; return; } if (cityView) { cityView = false; cam.goalDist = window.innerWidth < 900 ? 54 : 57; cam.pitch = 0.63; }   // back from the city to the island
    const c = tileCentre(i); cam.tx += (c.x - cam.tx) * 0.5; cam.tz += (c.z - cam.tz) * 0.5; }
  // phase 2: arriving from orbit, the camera falls from high above the clouds down to the colony
  const DESCENT = 2.6;
  let descent = 0, cityView = false;
  function reset(fromOrbit) { cityView = false; cam.tx = 0; cam.tz = 0; cam.goalDist = window.innerWidth < 900 ? 54 : 57; cam.pitch = 0.63; cam.dist = fromOrbit ? 420 : cam.goalDist + 30; descent = fromOrbit ? DESCENT : 0; }

  return {
    scene, camera,
    get planetId() { return built ? built.p.id : null; },
    open(w, p, fromOrbit) { build(w, surfaceOf(w, p) && p); reset(fromOrbit); if (built && built.city) { cam.tx = -32; cam.tz = -44; cam.goalDist = 112; cam.pitch = 0.38; cityView = true; } },   // audit: the whole spire in frame
    get descending() { return descent > 0; },
    close() { clear(); launch = null; },
    update, pick, select, hint, orbit, zoom, focusTile, startLaunch, startLanding,
    get landing() { return !!landing; },
    get launching() { return !!launch; },
    resize() { camera.aspect = window.innerWidth / Math.max(1, window.innerHeight); camera.updateProjectionMatrix(); },
    slotTile,
    HEX_R,
  };
}

/** the seabed around the Architects' city: a shallow sandy reef that drops into the deep (seen through the shallow water) */
function reefMesh(reefH, L) {
  const g = new THREE.CircleGeometry(46, 48, 0, Math.PI * 2);
  g.rotateX(-Math.PI / 2);
  // add rings of vertices: CircleGeometry is a fan, so rebuild it as a polar grid
  const R = 20, A = 56, pos = [], col = [], sand = new THREE.Color(0xd9c89a), teal = new THREE.Color(L.seaCol), c = new THREE.Color();
  const pt = (i, j) => { const r = (i / R) * 46, a = (j / A) * Math.PI * 2; const x = CITY_AT.x + Math.cos(a) * r, z = CITY_AT.z + Math.sin(a) * r; return [x, reefH(x, z), z]; };
  for (let i = 0; i < R; i++) for (let j = 0; j < A; j++) {
    const a = pt(i, j), b = pt(i + 1, j), cc = pt(i + 1, j + 1), d = pt(i, j + 1);
    for (const tri of [[a, b, cc], [a, cc, d]]) {
      const y = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
      c.copy(sand).lerp(teal, Math.min(1, Math.max(0, (-y - 1.3) / 5))).multiplyScalar(0.9 + 0.2 * Math.abs(Math.sin(i * 7.1 + j * 3.3)));
      for (const v of tri) { pos.push(...v); col.push(c.r, c.g, c.b); }
    }
  }
  g.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  m.receiveShadow = true;
  return m;
}
