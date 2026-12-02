// NOVARA 3D — Swarm nest dressing (2026-12-02). Read-only over the world (sim/swarm.js owns the data).
// The nest itself is a ship model (render/ships.js, shipModels.nest). Around it: a tall acid-green light column that
// reads from across the system, a breathing glow, and a slow ring of half-built parts orbiting it (the assembly line).
import * as THREE from 'three';
import { RENDER } from '../config.js';

const GREEN = new THREE.Color(0.6, 1.5, 0.3);

export function createSwarmViews(ctx) {
  const group = new THREE.Group();
  group.name = 'swarm';
  group.visible = false;
  ctx.scene.add(group);

  // light column: brightest at its core and at the base, fading sideways (view-angle rim) and upwards — a beam, not a band
  const pillarMat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: GREEN.clone() }, opacity: { value: 0.16 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uCol; uniform float opacity; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(abs(dot(vN, vV)), 3.0); float up = pow(1.0 - vUv.y, 2.2); gl_FragColor = vec4(uCol * opacity * 2.6 * rim * up, 1.0); }',
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const pillarGeo = new THREE.CylinderGeometry(3, 12, 1, 24, 1, true);
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.scale.set(1, 260, 1); pillar.position.y = 130;
  group.add(pillar);

  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(200,255,140,0.9)'); grd.addColorStop(0.3, 'rgba(120,255,60,0.35)'); grd.addColorStop(1, 'rgba(60,200,20,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const haloTex = new THREE.CanvasTexture(c);
  const haloMat = new THREE.SpriteMaterial({ map: haloTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const halo = new THREE.Sprite(haloMat);
  group.add(halo);

  // assembly ring: dark plates with a green edge, tumbling slowly around the nest
  const N = 40;
  const partGeo = new THREE.OctahedronGeometry(1, 0);
  const partMat = new THREE.MeshStandardMaterial({ color: 0x1c2218, emissive: new THREE.Color(0.12, 0.3, 0.05), emissiveIntensity: 0.6, roughness: 0.45, metalness: 0.7, flatShading: true });
  const parts = new THREE.InstancedMesh(partGeo, partMat, N);
  parts.visible = false;   // cut after the visual check: read as flat green confetti, not machine parts
  group.add(parts);
  const seeds = Array.from({ length: N }, (_, i) => ({ a: (i / N) * Math.PI * 2, r: 1 + ((i * 0.618) % 1) * 0.35, y: Math.sin(i * 2.3) * 0.25, s: 0.6 + ((i * 0.37) % 1) * 1.2, sp: 0.6 + ((i * 0.29) % 1) * 0.5 }));
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  let time = 0;

  function update(w, dt) {
    time += dt;
    const S = w.swarm;
    const nest = S && (S.state === 'active') ? w.shipsById.get(S.nestId) : null;
    group.visible = !!(nest && !nest.dead && !nest.hid);
    if (!group.visible) return;
    const k = RENDER.shipScale || 1, R = 16 * k;
    group.position.set(nest.pos.x, 0, nest.pos.z);
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.2);
    halo.scale.setScalar(R * (2.4 + 0.3 * pulse));
    haloMat.opacity = 0.18 + 0.1 * pulse;   // a breath of light, never a glare over the structure
    pillarMat.uniforms.opacity.value = 0.1 + 0.07 * pulse;
    const frac = nest.hull / nest.hullMax;   // a wounded nest flickers
    if (frac < 0.5) haloMat.opacity *= 0.6 + 0.4 * Math.abs(Math.sin(time * 9));
    for (let i = 0; i < N && parts.visible; i++) {
      const q = seeds[i], a = q.a + time * 0.12 * q.sp;
      _p.set(Math.cos(a) * R * 1.9 * q.r, R * q.y, Math.sin(a) * R * 1.9 * q.r);
      _e.set(time * q.sp, time * 0.7 * q.sp + i, 0); _q.setFromEuler(_e);
      _s.set(q.s * k * 1.3, q.s * k * 0.9, q.s * k * 1.0);
      parts.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    if (parts.visible) parts.instanceMatrix.needsUpdate = true;
  }

  return {
    update,
    dispose() {
      ctx.scene.remove(group);
      pillarGeo.dispose(); pillarMat.dispose(); haloTex.dispose(); haloMat.dispose(); partGeo.dispose(); partMat.dispose();
    },
  };
}
