// NOVARA 3D — phase 6 (2026-12-02): the city of the Architects (original design). It floats on the sea beside the
// island of its world: a six-armed star of nacre platforms in three tiers around a tall hexagonal spire with a finned
// crown, six lesser spires, light lines that wake with the rooms, archive tablets circling the spire, a cradle with a
// Guardian frame, a pointed transit arch with a rippling energy veil, and a vast shimmering dome when the shield room
// is awake. Everything is dark and silent while the city sleeps.
import * as THREE from 'three';

const VEIL_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const VEIL_FS = `uniform float uTime; uniform float uOn; varying vec2 vUv;
void main(){
  vec2 p = vUv - vec2(0.5, 0.35);
  float r = length(p * vec2(1.0, 0.8));
  float w = 0.5 + 0.5 * sin(r * 38.0 - uTime * 4.0);
  float edge = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
  vec3 c = mix(vec3(0.1, 0.45, 0.9), vec3(0.7, 0.95, 1.0), w) * (0.35 + 0.65 * w);
  gl_FragColor = vec4(c * uOn * edge * 0.9, 1.0);
}`;
const DOME_VS = 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vP = position; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }';
const DOME_FS = `uniform float uTime; uniform float uOn; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
  float band = 0.5 + 0.5 * sin(vP.y * 0.6 - uTime * 1.5);
  vec3 c = vec3(0.35, 0.75, 1.0) * (rim * 0.9 + band * 0.06);
  gl_FragColor = vec4(c * uOn, 1.0);
}`;

export function buildArchitectsCity() {
  const g = new THREE.Group();
  const nacre = new THREE.MeshStandardMaterial({ color: 0xe9eef3, roughness: 0.22, metalness: 0.45, flatShading: true });
  const pearl = new THREE.MeshStandardMaterial({ color: 0xc9d4e0, roughness: 0.3, metalness: 0.55, flatShading: true });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.55, flatShading: true });
  const lineM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 0.2, 0.25) });   // woken: bright blue
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };

  // hub and three tiers of the six arms
  add(new THREE.CylinderGeometry(9, 10, 2.2, 12), nacre, 0, 0.6, 0);
  add(new THREE.CylinderGeometry(6.5, 7.5, 2.0, 12), pearl, 0, 2.6, 0);
  add(new THREE.CylinderGeometry(4.2, 5.0, 1.8, 12), nacre, 0, 4.4, 0);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    for (let tier = 0; tier < 3; tier++) {
      const L = 24 - tier * 6, h = 1.6 - tier * 0.2, wdt = 5.2 - tier * 1.2, y = 0.5 + tier * 1.9;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(L, h, wdt), tier % 2 ? pearl : nacre);
      // tapered tip: squeeze the far end
      const P = arm.geometry.attributes.position;
      for (let i = 0; i < P.count; i++) if (P.getX(i) > 0) P.setZ(i, P.getZ(i) * 0.35);
      arm.geometry.computeVertexNormals();
      arm.position.set(c * L / 2, y, s * L / 2); arm.rotation.y = -a; arm.castShadow = arm.receiveShadow = true;
      g.add(arm);
      const ln = new THREE.Mesh(new THREE.BoxGeometry(L * 0.9, 0.08, 0.14), lineM);
      ln.position.set(c * L / 2, y + h / 2 + 0.04, s * L / 2); ln.rotation.y = -a; g.add(ln);
    }
    // lesser spire at the end of each arm
    const sh = 8 + (k % 3) * 3;
    add(new THREE.CylinderGeometry(0.25, 1.4, sh, 6), nacre, c * 21, 1 + sh / 2, s * 21);
    const tipL = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), lineM); tipL.position.set(c * 21, 1.3 + sh, s * 21); g.add(tipL);
    // glass galleries between the arms
    add(new THREE.CylinderGeometry(1.6, 1.6, 2.6, 8, 1, false, 0, Math.PI), glass, Math.cos(a + Math.PI / 6) * 9.5, 2.2, Math.sin(a + Math.PI / 6) * 9.5, 0, -a, 0);
  }
  // the central spire with a finned crown
  add(new THREE.CylinderGeometry(0.6, 3.2, 28, 6), nacre, 0, 5 + 14, 0);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.25, 9, 2.2), pearl);
    fin.position.set(Math.cos(a) * 1.2, 30, Math.sin(a) * 1.2); fin.rotation.y = -a; fin.rotation.z = 0.12; fin.castShadow = true; g.add(fin);
  }
  const crown = new THREE.Mesh(new THREE.OctahedronGeometry(1.2, 0), lineM); crown.position.y = 35; g.add(crown);
  const spireLine = new THREE.Mesh(new THREE.BoxGeometry(0.12, 24, 0.12), lineM); spireLine.position.set(0, 18, 1.5); g.add(spireLine);

  // archives: glyph tablets circling the spire
  const tablets = new THREE.Group(); tablets.position.y = 12; g.add(tablets);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; const tb = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 0.12), lineM); tb.position.set(Math.cos(a) * 5, Math.sin(k) * 0.6, Math.sin(a) * 5); tb.rotation.y = -a + Math.PI / 2; tablets.add(tb); }

  // the yard: a cradle with a Guardian frame on arm 2
  const yard = new THREE.Group(); yard.position.set(Math.cos(2 * Math.PI / 3) * 15, 2.6, Math.sin(2 * Math.PI / 3) * 15); yard.rotation.y = -2 * Math.PI / 3; g.add(yard);
  for (const z of [-2.2, 2.2]) { const r = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.18, 6, 16, Math.PI), pearl); r.position.z = z; r.rotation.y = Math.PI / 2; yard.add(r); }
  const hullF = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.2, 8, 6), new THREE.MeshStandardMaterial({ color: 0xdfe8f0, roughness: 0.3, metalness: 0.5, flatShading: true, transparent: true, opacity: 0.35 }));
  hullF.rotation.z = Math.PI / 2; hullF.position.y = 1.4; yard.add(hullF);

  // the transit arch (pointed, not a ring) on arm 4, with its veil
  const arch = new THREE.Group(); arch.position.set(Math.cos(4 * Math.PI / 3) * 16, 3.6, Math.sin(4 * Math.PI / 3) * 16); arch.rotation.y = -4 * Math.PI / 3 + Math.PI / 2; g.add(arch);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.TorusGeometry(6, 0.45, 6, 18, Math.PI / 2.2), nacre);
    leg.position.set(s * 2.6, 0, 0); leg.rotation.set(0, 0, s > 0 ? Math.PI / 2 - 0.05 : Math.PI / 2 + 0.05);
    if (s < 0) leg.scale.x = -1;
    leg.castShadow = true; arch.add(leg);
  }
  const outline = new THREE.Shape();
  outline.moveTo(-3.2, 0); outline.quadraticCurveTo(-3.2, 5.5, 0, 8.2); outline.quadraticCurveTo(3.2, 5.5, 3.2, 0); outline.lineTo(-3.2, 0);
  const veilGeo = new THREE.ShapeGeometry(outline, 12);
  veilGeo.computeBoundingBox();
  { const P = veilGeo.attributes.position, uv = new Float32Array(P.count * 2); for (let i = 0; i < P.count; i++) { uv[i * 2] = (P.getX(i) + 3.2) / 6.4; uv[i * 2 + 1] = P.getY(i) / 8.2; } veilGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  const veilMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uOn: { value: 0 } }, vertexShader: VEIL_VS, fragmentShader: VEIL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const veil = new THREE.Mesh(veilGeo, veilMat); arch.add(veil);

  // the shield dome
  const domeMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uOn: { value: 0 } }, vertexShader: DOME_VS, fragmentShader: DOME_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), domeMat); dome.position.y = -1; g.add(dome);

  const dimC = new THREE.Color(0.15, 0.2, 0.25), liveC = new THREE.Color(0.45, 1.3, 2.0);
  let time = 0;
  return {
    group: g,
    /** rooms: { control, shield, arch, archives, yard } -> 'sleep' | 'waking' | 'awake' */
    update(dt, rooms) {
      time += dt;
      const on = (k) => (rooms && rooms[k] === 'awake' ? 1 : rooms && rooms[k] === 'waking' ? 0.35 + 0.25 * Math.sin(time * 6) : 0);
      const ctl = on('control');
      lineM.color.copy(dimC).lerp(liveC, ctl * (0.85 + 0.15 * Math.sin(time * 1.3)));
      crown.rotation.y += dt * 0.6;
      tablets.visible = on('archives') > 0;
      tablets.rotation.y += dt * 0.25;
      hullF.material.opacity = 0.2 + 0.5 * on('yard');
      veilMat.uniforms.uTime.value = time; veilMat.uniforms.uOn.value = on('arch');
      domeMat.uniforms.uTime.value = time; domeMat.uniforms.uOn.value = on('shield') * 0.8;
      dome.visible = on('shield') > 0;
    },
  };
}
