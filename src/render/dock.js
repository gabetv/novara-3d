// NOVARA 3D — the orbital shipyard up close (2026-12-03, player: "une zone en 3D où on construit les vaisseaux et
// tourelles, en vue plus proche"). A separate scene rendered through the same composer (like the surface view).
// High above the planet (its curved horizon and atmosphere fill the lower frame): a long truss dock with floodlights,
// a control tower, three berths (one per build lane) with moving crane arms. Each ship in production is printed
// along its length: a cyan hologram of the whole ship, the real hull revealed behind a moving clipping plane, welding
// sparks at the cut. When a ship is done it slides out of its berth, lights its engines and leaves. A defence
// platform on the side assembles turrets the same way. Read-only over the world.
import * as THREE from 'three';
import { PLANET_TYPES } from '../data.js';
import { buildModel } from './shipModels.js';
import { MODELS } from './surfaceModels.js';
import { makeMats } from './surfaceModels.js';
import { envTexture } from './ships.js';

const BERTHS = [-16, 0, 16];

export function createDockView(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02040a);
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / Math.max(1, window.innerHeight), 0.5, 4000);
  renderer.localClippingEnabled = true;
  const SM = makeMats();
  // audit pass (critic: "a test object, grey boxes"): reflective steel lit by the ships' space studio environment
  scene.environment = envTexture(renderer);
  const mats = {
    frame: new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.32, metalness: 0.75, flatShading: true, envMapIntensity: 0.9 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.45, metalness: 0.7, flatShading: true, envMapIntensity: 0.8 }),
    plate: new THREE.MeshStandardMaterial({ color: 0x5c6676, roughness: 0.55, metalness: 0.6, flatShading: true, envMapIntensity: 0.7 }),
    beam: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.45, 0.32), transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    stripe: new THREE.MeshStandardMaterial({ color: 0xf2b134, roughness: 0.5, metalness: 0.2, flatShading: true }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.6, 1.2) }),
    cyan: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.4, 1.6) }),
    holo: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.0, 1.3), wireframe: true, transparent: true, opacity: 0.22, depthWrite: false }),
  };
  let root = null, st = null, time = 0;
  const cam = { yaw: 0.9, pitch: 0.5, dist: 62, goal: 62 };

  function stars() {
    const n = 2500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u); pos[i * 3] = s * Math.cos(a) * 1800; pos[i * 3 + 1] = Math.abs(u) * 1800; pos[i * 3 + 2] = s * Math.sin(a) * 1800; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 2, sizeAttenuation: false }));
  }

  function build(w, p) {
    if (root) close();
    root = new THREE.Group(); scene.add(root);
    const T = PLANET_TYPES[p.type] || {};
    const pal = T.palette || ['#9fe8a0', '#2f8f6f', '#1d4fa0'];
    // light: warm sun, cool fill from the planet
    const sun = new THREE.DirectionalLight(0xfff0dc, 2.6); sun.position.set(60, 50, 40); root.add(sun);
    root.add(new THREE.HemisphereLight(0x8fb0e0, new THREE.Color(pal[1]).multiplyScalar(0.6), 0.7));
    root.add(stars());
    // the planet below: a huge faceted sphere and an atmosphere rim
    const pg = new THREE.IcosahedronGeometry(900, 4);
    const P = pg.attributes.position, cols = new Float32Array(P.count * 3), c = new THREE.Color();
    for (let i = 0; i < P.count; i += 3) {
      const n = Math.sin(P.getX(i) * 0.011) * Math.cos(P.getZ(i) * 0.013) + Math.sin(P.getY(i) * 0.02);
      c.set(n > 0.3 ? pal[0] : n > -0.4 ? pal[1] : pal[2]).multiplyScalar(0.85 + 0.15 * Math.random());
      for (let j = 0; j < 3; j++) { cols[(i + j) * 3] = c.r; cols[(i + j) * 3 + 1] = c.g; cols[(i + j) * 3 + 2] = c.b; }
    }
    pg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const planet = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }));
    planet.position.set(0, -960, -260); root.add(planet);
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(930, 64, 32), new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color(pal[0]).lerp(new THREE.Color(0x6fb8ff), 0.5) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: 'uniform vec3 uC; varying vec3 vN; varying vec3 vV; void main(){ float r = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0); gl_FragColor = vec4(uC * r * 1.4, 1.0); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    atmo.position.copy(planet.position); root.add(atmo);

    // the dock: two long rails, cross trusses, floodlights, a control tower, berth clamps
    const dock = new THREE.Group(); root.add(dock);
    const box = (w2, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w2, h, d), m); o.position.set(x, y, z); dock.add(o); return o; };
    for (const z of [-9, 9]) {
      box(64, 1.2, 1.2, mats.frame, 0, -4, z); box(64, 1.2, 1.2, mats.frame, 0, 6, z);
      for (let x = -30; x <= 30; x += 6) { box(0.6, 10, 0.6, mats.frame, x, 1, z); const d = box(0.3, 11.5, 0.3, mats.dark, x + 3, 1, z); d.rotation.z = 0.55; }
      box(64, 0.25, 0.4, mats.stripe, 0, -3.3, z);
      for (let x = -28; x <= 28; x += 14) { box(0.8, 0.5, 0.8, mats.lamp, x, 6.8, z); }
    }
    for (let x = -30; x <= 30; x += 10) { box(0.8, 0.8, 18, mats.frame, x, 6, 0); box(0.8, 0.8, 18, mats.frame, x, -4, 0); }
    const tower = new THREE.Group(); tower.position.set(-36, 0, 0); dock.add(tower);
    { const t1 = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 16, 8), mats.frame); tower.add(t1); const t2 = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.2, 3, 8), mats.dark); t2.position.y = 9; tower.add(t2); const t3 = new THREE.Mesh(new THREE.CylinderGeometry(3.65, 3.65, 0.6, 8), mats.cyan); t3.position.y = 9.4; tower.add(t3); }
    // crane arms, one per berth, riding on the upper rails
    const cranes = BERTHS.map((x) => {
      const g = new THREE.Group(); g.position.set(x, 6, 0); dock.add(g);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 19), mats.stripe); g.add(beam);
      const arm = new THREE.Group(); arm.position.set(0, -0.5, 0); g.add(arm);
      const a1 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4, 0.5), mats.frame); a1.position.y = -2; arm.add(a1);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), mats.lamp); tip.position.y = -4.2; arm.add(tip);
      return { g, arm, tip, x };
    });
    // berth decks: grated plates under each berth with a cyan edge, maintenance gantries on the sides
    for (const x of BERTHS) {
      box(11, 0.4, 16, mats.plate, x, -4.6, 0);
      for (const zz of [-8.1, 8.1]) { const e = box(11, 0.12, 0.12, mats.cyan, x, -4.35, zz); e.scale.x = 1; }
      for (const sx of [-5.2, 5.2]) { box(0.5, 7, 0.5, mats.dark, x + sx, -1, -6); box(0.5, 7, 0.5, mats.dark, x + sx, -1, 6); box(0.4, 0.4, 12.5, mats.dark, x + sx, 2.4, 0); }
      for (let k = -2; k <= 2; k++) box(0.25, 0.25, 0.25, mats.lamp, x + (k % 2 ? 5.2 : -5.2), -4.2, k * 3);
    }
    // floodlight cones from the upper rail lamps down onto the berths (faint additive volumes)
    const coneGeo = new THREE.ConeGeometry(4.5, 11, 20, 1, true);
    for (const x of BERTHS) for (const zz of [-9, 9]) {
      const cone = new THREE.Mesh(coneGeo, mats.beam); cone.position.set(x, 1.2, zz * 0.62); cone.rotation.x = (zz > 0 ? -1 : 1) * 0.55; dock.add(cone);
    }
    // the defence platform beside the dock
    const plat = new THREE.Group(); plat.position.set(40, -6, 8); root.add(plat);
    { const d = new THREE.Mesh(new THREE.CylinderGeometry(7, 7.5, 1.4, 6), mats.frame); plat.add(d); const r = new THREE.Mesh(new THREE.TorusGeometry(7.1, 0.15, 4, 6), mats.cyan); r.rotation.x = Math.PI / 2; r.position.y = 0.75; plat.add(r); }
    const turret = MODELS.turret(SM); turret.group.scale.setScalar(1.6); turret.group.position.y = 0.6; plat.add(turret.group);
    const turretHolo = turret.group.clone(true); turretHolo.traverse((o) => { if (o.isMesh) o.material = mats.holo; }); plat.add(turretHolo);
    // sparks pool
    const sparkGeo = new THREE.BufferGeometry(); const SP = 160; const sp = new Float32Array(SP * 3); const sv = new Float32Array(SP * 3); const sl = new Float32Array(SP);
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: new THREE.Color(2.2, 1.6, 0.8), size: 3, sizeAttenuation: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    root.add(sparks);
    st = { p, berths: BERTHS.map(() => ({ item: null, model: null, moored: null })), cranes, leaving: [], turret, turretHolo, sparks, sp, sv, sl, spHead: 0 };
    const MOOR = ['cruiser', 'frigate', 'bomber'];
    st.berths.forEach((b, i) => {
      const m = shipModel(MOOR[i], p.owner);
      m.plane.constant = 1e6; m.holo.visible = false;
      m.g.position.set(BERTHS[i], 1, 0); m.g.rotation.y = Math.PI / 2;
      root.add(m.g); b.moored = m;
    });
    cam.yaw = 0.32; cam.pitch = 0.46; cam.goal = window.innerWidth < 900 ? 58 : 50; cam.dist = cam.goal + 30;   // audit: closer, oblique, looking down into the berths
  }

  function shipModel(type, owner) {
    const md = buildModel(type, owner >= 0 && owner < 4 ? owner : 0);
    const plane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xb8c2ce, roughness: 0.3, metalness: 0.7, flatShading: false, envMapIntensity: 1.0, clippingPlanes: [plane], clipShadows: true });
    const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, clippingPlanes: [plane] });
    const g = new THREE.Group();
    const hull = new THREE.Mesh(md.hull, hullMat), glow = new THREE.Mesh(md.glow, glowMat), holo = new THREE.Mesh(md.hull, mats.holo);
    g.add(hull, glow, holo);
    const k = Math.min(1.6, 12 / Math.max(1, md.len));   // big ships are shown smaller, small ones bigger
    g.scale.setScalar(k * 1.3);
    return { g, md, plane, hullMat, glowMat, holo, len: md.len * k * 1.3, k: k * 1.3 };
  }
  function disposeModel(m) { m.md.hull.dispose(); m.md.glow.dispose(); m.hullMat.dispose(); m.glowMat.dispose(); }

  function spark(x, y, z) {
    const S = st, i = S.spHead; S.spHead = (S.spHead + 1) % S.sl.length;
    S.sp[i * 3] = x; S.sp[i * 3 + 1] = y; S.sp[i * 3 + 2] = z;
    S.sv[i * 3] = (Math.random() - 0.5) * 8; S.sv[i * 3 + 1] = Math.random() * 6; S.sv[i * 3 + 2] = (Math.random() - 0.5) * 8; S.sl[i] = 0.6;
  }

  function update(w, dt) {
    if (!st) return;
    time += dt;
    const p = w.planets[st.p.id];
    const ships = p.queue.filter((it) => it.kind === 'ship').slice(0, BERTHS.length);
    st.berths.forEach((b, i) => {
      const it = ships[i] || null;
      if (b.item && b.item !== it && b.model) {            // done (or cancelled): the ship leaves its berth
        if (!p.queue.includes(b.item)) st.leaving.push({ m: b.model, t: 0 }); else { root.remove(b.model.g); disposeModel(b.model); }
        b.model = null;
      }
      b.item = it;
      if (b.moored) b.moored.g.visible = !it;   // a moored ship waits in an idle berth
      if (it && !b.model) {
        b.model = shipModel(it.ship, p.owner);
        b.model.g.position.set(BERTHS[i], 1, 0); b.model.g.rotation.y = Math.PI / 2;
        root.add(b.model.g);
      }
      if (b.model) {
        const prog = Math.max(0, Math.min(1, 1 - it.t / it.total));
        // the cut plane moves from the tail to the nose (ship forward = +X in model space, here world -Z)
        const z0 = b.model.g.position.z + b.model.len * 0.55, z1 = b.model.g.position.z - b.model.len * 0.55;
        const zc = z0 + (z1 - z0) * prog;
        b.model.plane.normal.set(0, 0, -1); b.model.plane.constant = zc;
        b.model.holo.material.opacity = 0.22;
        const cr = st.cranes[i];
        cr.g.position.z = zc; cr.arm.rotation.x = 0.4 * Math.sin(time * 3 + i);
        if (Math.random() < dt * 40) spark(BERTHS[i] + (Math.random() - 0.5) * 3, 1 + (Math.random() - 0.5) * 2, zc);
      }
    });
    for (let k = st.leaving.length - 1; k >= 0; k--) {
      const L = st.leaving[k]; L.t += dt;
      L.m.plane.constant = 1e6; L.m.holo.visible = false;
      L.m.g.position.z -= dt * (4 + L.t * L.t * 30); L.m.g.position.y += dt * 2;
      if (L.t > 3.5) { root.remove(L.m.g); disposeModel(L.m); st.leaving.splice(k, 1); }
    }
    // the defence platform: a turret build in the queue assembles there
    const tq = p.queue.find((it) => it.kind === 'build' && (it.b === 'turret' || it.b === 'shieldDome'));
    const hasTur = p.slots.some((s) => s.b === 'turret');
    st.turret.group.visible = !!tq || hasTur;
    st.turretHolo.visible = !!tq;
    st.turret.group.scale.set(1.6, 1.6 * (tq ? Math.max(0.05, 1 - tq.t / tq.total) : 1), 1.6);
    if (st.turret.anim) st.turret.anim(time, dt);
    if (tq && Math.random() < dt * 25) spark(40 + (Math.random() - 0.5) * 3, -5 + 3 * (1 - tq.t / tq.total) * 2, 8);
    // sparks
    const S = st;
    for (let i = 0; i < S.sl.length; i++) {
      if (S.sl[i] <= 0) { S.sp[i * 3 + 1] = -9999; continue; }
      S.sl[i] -= dt; S.sv[i * 3 + 1] -= 12 * dt;
      S.sp[i * 3] += S.sv[i * 3] * dt; S.sp[i * 3 + 1] += S.sv[i * 3 + 1] * dt; S.sp[i * 3 + 2] += S.sv[i * 3 + 2] * dt;
    }
    S.sparks.geometry.attributes.position.needsUpdate = true;
    // camera: slow orbit around the dock
    cam.yaw += dt * 0.04;
    cam.dist += (cam.goal - cam.dist) * Math.min(1, dt * 3);
    const cp = Math.cos(cam.pitch);
    camera.position.set(Math.sin(cam.yaw) * cp * cam.dist, 2 + Math.sin(cam.pitch) * cam.dist, Math.cos(cam.yaw) * cp * cam.dist);
    camera.lookAt(2, 0, 0);
  }

  function close() {
    if (!root) return;
    for (const b of (st ? st.berths : [])) { if (b.model) disposeModel(b.model); if (b.moored) disposeModel(b.moored); }
    for (const L of (st ? st.leaving : [])) disposeModel(L.m);
    scene.remove(root);
    root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });   // (shared ship geometries were disposed above; a second dispose is harmless)
    root = null; st = null;
  }

  return {
    scene, camera,
    get planetId() { return st ? st.p.id : null; },
    open(w, p) { build(w, p); },
    close,
    update,
    orbit(dx, dy) { cam.yaw -= dx * 0.006; cam.pitch = Math.max(0.05, Math.min(1.2, cam.pitch + dy * 0.004)); },
    zoom(k) { cam.goal = Math.max(28, Math.min(140, cam.goal * k)); },
    resize() { camera.aspect = window.innerWidth / Math.max(1, window.innerHeight); camera.updateProjectionMatrix(); },
  };
}
