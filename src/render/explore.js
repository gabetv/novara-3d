// NOVARA 3D — exploration views (2026-12-02): solid belt rocks (w.rocks) and relics (w.relics).
// Relics must be spotted from far away: each one has a tall light pillar and a slow ring; caches are gold crystals,
// beacons cyan crystals, derelicts are dark broken hulls with sparks. Read-only over the world.
import * as THREE from 'three';
import { buildModel } from './shipModels.js';
import { chartedAt } from '../sim/fog.js';

const COL = { cache: new THREE.Color(1.0, 0.78, 0.3), beacon: new THREE.Color(0.35, 0.95, 1.0), derelict: new THREE.Color(1.0, 0.5, 0.25) };

export function createExploreViews(ctx, world) {
  const group = new THREE.Group();
  group.name = 'explore';
  ctx.scene.add(group);

  /* -- solid rocks: bigger, rounder, darker than the decorative belt -- */
  let rocks = null;
  if (world.rocks && world.rocks.length) {
    const g = new THREE.DodecahedronGeometry(1, 1);
    const P = g.attributes.position;   // lumpy: push vertices in/out a little
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const n = 1 + 0.18 * Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3 - x * 2.1);
      P.setXYZ(i, x * n, y * n * 0.82, z * n);
    }
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: 0x47423d, roughness: 0.95, metalness: 0.05, flatShading: true });   // audit: darker, desaturated
    rocks = new THREE.InstancedMesh(g, m, world.rocks.length);
    rocks.name = 'solidRocks';
    group.add(rocks);
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

  /* -- relics -- */
  const crystalGeo = new THREE.OctahedronGeometry(1, 0);
  const ringGeo = new THREE.TorusGeometry(1, 0.04, 6, 48);
  const pillarGeo = new THREE.CylinderGeometry(0.6, 1.6, 1, 12, 1, true);
  let wreckGeo = null;
  const wreckMat = new THREE.MeshStandardMaterial({ color: 0x3a3e46, roughness: 0.7, metalness: 0.5, flatShading: true });
  const views = new Map();

  function makeView(rel) {
    const c = COL[rel.type] || COL.cache;
    const g = new THREE.Group();
    g.position.set(rel.pos.x, rel.pos.y || 0, rel.pos.z);
    let core;
    if (rel.type === 'derelict') {
      if (!wreckGeo) wreckGeo = buildModel('cruiser', 1).hull;
      core = new THREE.Mesh(wreckGeo, wreckMat);
      core.scale.setScalar(0.9);
      core.rotation.set(0.5, rel.id * 1.3, 0.35);
    } else {
      core = new THREE.Mesh(crystalGeo, new THREE.MeshStandardMaterial({
        color: c, emissive: c.clone().multiplyScalar(0.9), emissiveIntensity: 1.2, roughness: 0.25, metalness: 0.3, flatShading: true,
      }));
      core.scale.set(3.2, 4.6, 3.2);
    }
    g.add(core);
    const ringMat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.scale.setScalar(9);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    const pillarMat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.scale.set(1, 90, 1);
    pillar.position.y = 45;
    g.add(pillar);
    group.add(g);
    return { g, core, ring, pillar, ringMat, pillarMat, type: rel.type, ph: rel.id * 0.77 };
  }

  /* -- comet: bright icy head, glowing halo, long tail pointing away from the sun -- */
  const comet = new THREE.Group();
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(7, 1), new THREE.MeshStandardMaterial({ color: 0xdfefff, emissive: 0x6fb6ff, emissiveIntensity: 1.4, roughness: 0.4, flatShading: true }));
  // soft radial halo (sprite) instead of a hard sphere
  const hc = document.createElement('canvas'); hc.width = hc.height = 128;
  const hg = hc.getContext('2d'), grd = hg.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.18, 'rgba(190,225,255,0.7)'); grd.addColorStop(0.5, 'rgba(120,180,255,0.18)'); grd.addColorStop(1, 'rgba(80,140,255,0)');
  hg.fillStyle = grd; hg.fillRect(0, 0, 128, 128);
  const haloMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(hc), color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.setScalar(72);
  // tail: additive cone whose opacity fades from the head to the end and towards its silhouette
  const tailMat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(0.55, 0.8, 1.0) }, uA: { value: 0.34 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uCol; uniform float uA; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float along = pow(vUv.y, 1.8); float rim = pow(abs(dot(vN, vV)), 1.5); gl_FragColor = vec4(uCol * uA * along * rim, 1.0); }',
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const tailGeo = new THREE.ConeGeometry(1, 1, 18, 1, true);
  tailGeo.translate(0, -0.5, 0);
  const tail = new THREE.Mesh(tailGeo, tailMat);
  comet.add(head, halo, tail);
  comet.visible = false;
  group.add(comet);
  const _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3();

  let time = 0;
  function update(w, dt) {
    time += dt;
    const C = w.hap && w.hap.comet;
    comet.visible = !!C;
    if (C) {
      comet.position.set(C.pos.x, 4, C.pos.z);
      head.rotation.y += dt * 0.6; head.rotation.x += dt * 0.3;
      halo.scale.setScalar(C.r * 2.2 * (1 + 0.06 * Math.sin(time * 5)));
      // tail: away from the sun (origin), length 160
      _dir.set(C.pos.x, 0, C.pos.z).normalize();
      tail.quaternion.setFromUnitVectors(_up, _dir.negate());
      tail.scale.set(C.r * 0.9, 170, C.r * 0.9);
      tailMat.uniforms.uA.value = 0.3 + 0.08 * Math.sin(time * 7);
    }
    if (rocks && w.rocks) {
      for (let i = 0; i < w.rocks.length; i++) {
        const k = w.rocks[i];
        _e.set(k.s * 0.37 + time * 0.05, k.s + time * 0.03, k.s * 0.11);
        _q.setFromEuler(_e);
        _p.set(k.x, k.y, k.z);
        _s.setScalar(k.r);
        rocks.setMatrixAt(i, _m.compose(_p, _q, _s));
      }
      rocks.instanceMatrix.needsUpdate = true;
    }
    const live = new Set();
    for (const rel of w.relics || []) {
      live.add(rel.id);
      let v = views.get(rel.id);
      if (!v) { v = makeView(rel); views.set(rel.id, v); }
      v.g.visible = chartedAt(w, rel.pos.x, rel.pos.z);   // relics in uncharted space wait to be found
      const t = time + v.ph;
      if (v.type === 'derelict') v.core.rotation.y += dt * 0.08;
      else { v.core.rotation.y += dt * 0.9; v.core.position.y = 1.5 * Math.sin(t * 1.6); }
      v.ring.rotation.z += dt * 0.6;
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
      v.ring.scale.setScalar(9 + 2.5 * pulse);
      v.ringMat.opacity = 0.35 + 0.3 * pulse;
      v.pillarMat.opacity = 0.12 + 0.1 * pulse;
    }
    for (const [id, v] of views) {
      if (live.has(id)) continue;
      group.remove(v.g);
      v.ringMat.dispose(); v.pillarMat.dispose();
      if (v.type !== 'derelict') v.core.material.dispose();
      views.delete(id);
    }
  }

  return {
    update,
    dispose() {
      ctx.scene.remove(group);
      for (const v of views.values()) { v.ringMat.dispose(); v.pillarMat.dispose(); if (v.type !== 'derelict') v.core.material.dispose(); }
      views.clear();
      if (rocks) { rocks.geometry.dispose(); rocks.material.dispose(); }
      crystalGeo.dispose(); ringGeo.dispose(); pillarGeo.dispose(); wreckMat.dispose();
    },
  };
}
