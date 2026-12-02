// NOVARA 3D — exploration views (2026-12-02): solid belt rocks (w.rocks) and relics (w.relics).
// Relics must be spotted from far away: each one has a tall light pillar and a slow ring; caches are gold crystals,
// beacons cyan crystals, derelicts are dark broken hulls with sparks. Read-only over the world.
import * as THREE from 'three';
import { buildModel } from './shipModels.js';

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
    const m = new THREE.MeshStandardMaterial({ color: 0x6b6158, roughness: 0.95, metalness: 0.05, flatShading: true });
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

  let time = 0;
  function update(w, dt) {
    time += dt;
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
