// NOVARA 3D — the Breach (campaign, 2026-12-03): a black hole at the edge of the system, the only way through the
// Veil to the Outer Reach, and its exit on the far side. Original design: a black core, a thin photon ring, a tilted
// accretion disk (white-hot inside, orange then deep red outside, turning streaks, one side brighter where the matter
// comes towards the camera), a second, lensed image of the disk arching over the top, and matter spiralling in. The
// Veil itself is a faint violet shimmer along a ring until the Breach opens. Read-only over w.campaign.
import * as THREE from 'three';

const DISK_VS = `varying vec2 vP; varying vec3 vW;
void main(){ vP = position.xy; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const DISK_FS = `uniform float uTime; uniform float uR0; uniform float uR1; uniform vec3 uCam; uniform vec3 uC; uniform float uOn;
varying vec2 vP; varying vec3 vW;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  float r = length(vP), a = atan(vP.y, vP.x);
  float u = clamp((r - uR0) / (uR1 - uR0), 0.0, 1.0);
  // matter turns faster inside: streaks sheared by the differential rotation
  float rot = a + uTime * (1.6 / (0.25 + u * 2.0));
  float streak = n2(vec2(rot * 6.0, u * 28.0)) * 0.6 + n2(vec2(rot * 15.0, u * 70.0)) * 0.4;
  vec3 hot = vec3(1.6, 1.45, 1.2), mid = vec3(1.5, 0.62, 0.18), cool = vec3(0.55, 0.12, 0.05);
  vec3 col = u < 0.35 ? mix(hot, mid, u / 0.35) : mix(mid, cool, (u - 0.35) / 0.65);
  // relativistic beaming: the side moving towards the eye is brighter
  vec3 tang = normalize(vec3(-sin(a), 0.0, cos(a)));
  vec3 toEye = normalize(uCam - vW);
  float beam = 0.55 + 0.75 * clamp(dot(tang, toEye) * 0.5 + 0.5, 0.0, 1.0);
  float edge = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.75, 1.0, u));
  float a2 = edge * (0.45 + 0.75 * streak) * beam * uOn * 0.42;   // below the bloom's white-out
  gl_FragColor = vec4(col * a2, 1.0);
}`;
const HALO_VS = `varying vec2 vUv; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy; gl_Position = projectionMatrix * mv; }`;
const HALO_FS = `uniform float uTime; uniform float uOn; uniform vec3 uC; varying vec2 vUv;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float ring = exp(-pow((r - 0.36) * 38.0, 2.0)) * 0.9;               // photon ring
  float glow = exp(-pow((r - 0.45) * 7.0, 2.0)) * 0.16;               // lensed glow around it
  float outer = (1.0 - smoothstep(0.4, 1.0, r)) * 0.04;
  float mask = smoothstep(0.31, 0.35, r);                              // nothing glows in front of the black core
  float flick = 0.92 + 0.08 * sin(uTime * 3.0 + r * 20.0);
  vec3 c = vec3(1.4, 1.2, 0.95) * ring + uC * (glow + outer);
  gl_FragColor = vec4(c * flick * uOn * mask, 1.0);
}`;
const VEIL_FS = `uniform float uTime; uniform float uOn; varying vec2 vUv;
void main(){
  float a = vUv.x * 6.2831853, y = vUv.y;
  float band = sin(y * 3.14159);
  float w = 0.5 + 0.5 * sin(a * 40.0 + uTime * 0.7 + sin(a * 7.0 + uTime * 0.3) * 2.0);
  float c = band * band * (0.25 + 0.75 * w) * uOn;
  gl_FragColor = vec4(vec3(0.42, 0.25, 0.75) * c * 0.35, 1.0);
}`;
const UV_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export function createBlackHole(ctx, world) {
  const group = new THREE.Group();
  group.visible = false;
  ctx.scene.add(group);
  const R = 26;
  const add = (m) => { group.add(m); return m; };
  const mats = [];
  const keepM = (m) => { mats.push(m); return m; };
  const U = { uTime: { value: 0 }, uOn: { value: 0 }, uCam: { value: new THREE.Vector3() }, uC: { value: new THREE.Color(1.0, 0.55, 0.25) } };

  const hole = new THREE.Group(); group.add(hole);
  const core = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), keepM(new THREE.MeshBasicMaterial({ color: 0x000000 })));
  hole.add(core);
  // accretion disk, tilted, and its lensed image arching over the top
  const diskMat = keepM(new THREE.ShaderMaterial({ uniforms: { ...U, uR0: { value: R * 1.35 }, uR1: { value: R * 4.6 } }, vertexShader: DISK_VS, fragmentShader: DISK_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const disk = new THREE.Mesh(new THREE.RingGeometry(R * 1.35, R * 4.6, 160, 1), diskMat);
  disk.rotation.x = -Math.PI / 2 + 0.22; hole.add(disk);
  const lensMat = keepM(diskMat.clone()); lensMat.uniforms = { ...U, uR0: { value: R * 1.2 }, uR1: { value: R * 2.4 } };
  const lens = new THREE.Mesh(new THREE.RingGeometry(R * 1.2, R * 2.4, 120, 1, 0, Math.PI), lensMat);
  hole.add(lens);   // turned to face the camera each frame (a billboard arch)
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(R * 6, R * 6), keepM(new THREE.ShaderMaterial({ uniforms: U, vertexShader: HALO_VS, fragmentShader: HALO_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  halo.renderOrder = 2; hole.add(halo);
  // matter falling in
  const N = 420, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) seed[i] = Math.random();
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(pg, keepM(new THREE.PointsMaterial({ color: new THREE.Color(0.9, 0.5, 0.25), size: 1.6, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })));
  hole.add(pts);
  // the exit on the far side: a smaller bright blue swirl
  const exit = new THREE.Group(); group.add(exit);
  const exitMat = keepM(diskMat.clone()); exitMat.uniforms = { ...U, uR0: { value: 6 }, uR1: { value: 28 }, uC: { value: new THREE.Color(0.4, 0.7, 1.0) } };
  const exitDisk = new THREE.Mesh(new THREE.RingGeometry(6, 28, 96, 1), exitMat); exitDisk.rotation.x = -Math.PI / 2; exit.add(exitDisk);   // smaller, calmer than the Breach
  const exitCore = new THREE.Mesh(new THREE.SphereGeometry(4.5, 24, 16), keepM(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.75, 1.1) })));
  exit.add(exitCore);
  // the Veil: a faint violet shimmer ring until the Breach opens
  const veilMat = keepM(new THREE.ShaderMaterial({ uniforms: U, vertexShader: UV_VS, fragmentShader: VEIL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const veil = new THREE.Mesh(new THREE.CylinderGeometry(1250, 1250, 90, 256, 1, true), veilMat);
  ctx.scene.add(veil); veil.visible = false;

  let t = 0;
  const _v = new THREE.Vector3();
  function update(w, dt) {
    const C = w && w.campaign;
    veil.visible = !!(C && !C.flags.breachOpen && C.ch >= 0);
    if (!C || !C.flags.breach) { group.visible = false; return; }
    group.visible = true;
    t += dt;
    U.uTime.value = t;
    U.uOn.value = Math.min(1, U.uOn.value + dt * 0.4);   // the Breach tears open over ~2.5 s
    U.uCam.value.copy(ctx.camera.position);
    hole.position.set(C.bh.x, 0, C.bh.z);
    exit.position.set(C.exit.x, 0, C.exit.z);
    exit.visible = !!C.flags.breachOpen || C.ch >= 5;
    exitDisk.rotation.z += dt * 0.6;
    const s = 0.2 + 0.8 * U.uOn.value;
    hole.scale.setScalar(s);
    // the lensed arch faces the camera (around the vertical axis) and sits behind the hole
    _v.copy(ctx.camera.position).sub(hole.position); _v.y = 0;
    lens.rotation.set(0, Math.atan2(_v.x, _v.z), 0);
    lens.position.set(-_v.x, 0, -_v.z).setLength(R * 0.2);
    // matter spirals in along the disk plane
    for (let i = 0; i < N; i++) {
      const k = (seed[i] + t * (0.05 + 0.08 * seed[(i * 7) % N])) % 1;
      const r = R * (4.8 - 3.4 * k), a = seed[i] * 40 + t * (0.8 / (r / R)) + k * 6;
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = (seed[(i * 3) % N] - 0.5) * 3 * (1 - k) + Math.sin(a) * r * 0.22; pos[i * 3 + 2] = Math.sin(a) * r;
    }
    pg.attributes.position.needsUpdate = true;
  }
  return {
    update,
    dispose() {
      ctx.scene.remove(group); ctx.scene.remove(veil);
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      veil.geometry.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
