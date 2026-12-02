// NOVARA 3D — phase 5 (2026-12-02): the hologram room, a small separate scene for diplomatic cinematics.
// A dark command deck, a round holo-table with a slow light ring, and the leaders projected above it as scanline
// holograms in their empire's colour. Original designs: Orion's archon (angular horned crest), Vael's queen (tall
// finned crown), Nyx (no face: a ring of floating sensor eyes around a core), the Novara commander (cap and visor).
import * as THREE from 'three';

const VS = `varying vec3 vN; varying vec3 vV; varying vec3 vW;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`;
const FS = `uniform vec3 uCol; uniform float uTime; uniform float uOn;
varying vec3 vN; varying vec3 vV; varying vec3 vW;
void main(){
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
  float scan = 0.55 + 0.45 * step(0.5, fract(vW.y * 9.0 - uTime * 1.6));
  float band = smoothstep(0.0, 0.08, fract(vW.y * 0.35 - uTime * 0.25)) * 0.35 + 0.65;
  float flick = 0.9 + 0.1 * sin(uTime * 37.0) * sin(uTime * 13.0);
  vec3 c = uCol * (0.18 + rim * 1.4) * scan * band * flick * uOn;
  gl_FragColor = vec4(c, 1.0);
}`;

function holoMat(col) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(col) }, uTime: { value: 0 }, uOn: { value: 0 } },
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

/** a leader bust (about 3 units tall), one style per empire */
function bust(kind, mat) {
  const g = new THREE.Group();
  const add = (geo, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); g.add(m); return m; };
  // shoulders, neck, head
  add(new THREE.CylinderGeometry(0.9, 1.35, 0.9, 10), 0, 0.45, 0);
  add(new THREE.CylinderGeometry(0.22, 0.28, 0.4, 8), 0, 1.05, 0);
  if (kind === 'nyx') {
    add(new THREE.IcosahedronGeometry(0.45, 1), 0, 1.75, 0);
    const eyes = new THREE.Group(); eyes.position.y = 1.75; g.add(eyes);
    for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; const e = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat); e.position.set(Math.cos(a) * 0.85, Math.sin(k * 1.7) * 0.15, Math.sin(a) * 0.85); eyes.add(e); }
    g.userData.spin = eyes;
    return g;
  }
  add(new THREE.SphereGeometry(0.42, 14, 10), 0, 1.65, 0, 0.9, 1.15, 0.95);
  if (kind === 'orion') {          // angular horned crest and a high collar
    add(new THREE.ConeGeometry(0.1, 0.8, 5), -0.32, 2.15, 0, 1, 1, 1, 0, 0, 0.5);
    add(new THREE.ConeGeometry(0.1, 0.8, 5), 0.32, 2.15, 0, 1, 1, 1, 0, 0, -0.5);
    add(new THREE.BoxGeometry(1.5, 0.5, 0.15), 0, 1.05, -0.35, 1, 1, 1, 0.3, 0, 0);
  } else if (kind === 'vael') {    // tall finned crown and a cape line
    for (let k = -2; k <= 2; k++) add(new THREE.ConeGeometry(0.07, 0.55 + (2 - Math.abs(k)) * 0.25, 4), k * 0.14, 2.2 + (2 - Math.abs(k)) * 0.1, -0.05);
    add(new THREE.TorusGeometry(0.42, 0.03, 6, 24), 0, 1.95, 0, 1, 1, 1, Math.PI / 2, 0, 0);
    add(new THREE.ConeGeometry(1.0, 1.6, 10, 1, true), 0, 0.3, -0.25);
  } else {                          // Novara commander: cap with a visor, shoulder boards
    add(new THREE.CylinderGeometry(0.45, 0.45, 0.18, 14), 0, 2.0, 0);
    add(new THREE.BoxGeometry(0.6, 0.04, 0.3), 0, 1.92, 0.35);
    add(new THREE.BoxGeometry(0.5, 0.08, 0.35), -0.75, 0.92, 0); add(new THREE.BoxGeometry(0.5, 0.08, 0.35), 0.75, 0.92, 0);
  }
  return g;
}

export const LEADER_KIND = { 0: 'novara', 1: 'orion', 2: 'vael', 3: 'nyx' };

export function createHologramRoom() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03060c);
  scene.fog = new THREE.Fog(0x03060c, 12, 40);
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 200);
  const deckM = new THREE.MeshStandardMaterial({ color: 0x1a2230, roughness: 0.5, metalness: 0.6, flatShading: true });
  const lightM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.1, 1.3) });
  scene.add(new THREE.HemisphereLight(0x6a8ac0, 0x0a0e16, 1.4));
  const key = new THREE.PointLight(0x5ef2e8, 160, 40, 2); key.position.set(0, 4, 0); scene.add(key);
  const warm = new THREE.PointLight(0xffb070, 90, 40, 2); warm.position.set(-6, 6, 6); scene.add(warm);
  // deck: floor, a ring of console pillars, the holo-table
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 0.4, 32), deckM); floor.position.y = -0.2; scene.add(floor);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 4 + (k % 3), 0.8), deckM); p.position.set(Math.cos(a) * 11, (4 + (k % 3)) / 2, Math.sin(a) * 11); scene.add(p);
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.6, 0.82), lightM); l.position.set(Math.cos(a) * 10.58, 2.2, Math.sin(a) * 10.58); l.rotation.y = -a; scene.add(l);
  }
  const table = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 1.0, 24), deckM); table.position.y = 0.5; scene.add(table);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.05, 8, 64), lightM); ring.rotation.x = Math.PI / 2; ring.position.y = 1.02; scene.add(ring);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.5, 4.5, 32, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.7, 0.9), transparent: true, opacity: 0.018, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  cone.position.y = 3.25; scene.add(cone);

  const actors = [];
  let time = 0;
  function clearActors() { for (const a of actors) scene.remove(a.g); actors.length = 0; }
  /** place one or two leaders on the table: [{ fid, color }] */
  function setCast(list) {
    clearActors();
    list.forEach((c, i) => {
      const m = holoMat(c.color);
      const g = bust(LEADER_KIND[c.fid] || 'orion', m);
      const x = list.length === 1 ? 0 : (i === 0 ? -1.1 : 1.1);
      g.position.set(x, 1.05, 0);
      g.rotation.y = list.length === 1 ? 0 : (i === 0 ? 0.5 : -0.5);
      g.scale.setScalar(list.length === 1 ? 1.1 : 0.85);
      scene.add(g);
      actors.push({ g, m, on: 0, delay: i * 0.4 });
    });
  }
  let beam = null;
  function bridge(on) {   // alliance: a light bridge between the two leaders
    if (beam) { scene.remove(beam); beam = null; }
    if (!on || actors.length < 2) return;
    beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.5, 0.8) }));
    beam.rotation.z = Math.PI / 2; beam.position.set(0, 2.6, 0); scene.add(beam);
  }
  function update(dt, shotT) {
    time += dt;
    ring.rotation.z += dt * 0.4;
    for (const a of actors) {
      a.on = Math.min(1, a.on + dt * 1.2 * (time > a.delay ? 1 : 0));
      a.m.uniforms.uTime.value = time; a.m.uniforms.uOn.value = a.on * (0.85 + 0.15 * Math.sin(time * 3));
      a.g.position.y = 1.05 + 0.06 * Math.sin(time * 1.4);
      if (a.g.userData.spin) a.g.userData.spin.rotation.y += dt * 0.8;
    }
    if (beam) beam.scale.y = 0.8 + 0.2 * Math.sin(time * 6);
    // slow push-in, a little orbit
    const k = Math.min(1, shotT / 6);
    const ang = 0.45 - 0.3 * k, dist = 13 - 3 * k;
    camera.position.set(Math.sin(ang) * dist, 3.8 + 0.6 * (1 - k), Math.cos(ang) * dist);
    camera.lookAt(0, 2.5, 0);
  }
  return {
    scene, camera, setCast, bridge, update,
    reset() { time = 0; clearActors(); bridge(false); },
    resize() { camera.aspect = window.innerWidth / Math.max(1, window.innerHeight); camera.updateProjectionMatrix(); },
  };
}
