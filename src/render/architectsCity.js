// NOVARA 3D — the city of the Architects (phase 6, rebuilt 2026-12-03, player: "améliore la cité en 3D").
// Original design: a floating city-ship of nacre and bronze on a dark foundation ring, a six-armed star of stepped
// platforms around a segmented central spire (buttress fins, glass bands, a crown deck, a needle, three inner
// spires). Each arm carries a cluster of tapered towers with glass bands and bronze caps, a ribbed glass hall or a
// skybridge, and a pier with mooring lights. Hundreds of windows, the light lines and a halo in the sea wake with the
// control room; archive tablets circle the crown deck; a cradle holds a Guardian frame; a pointed transit arch opens a
// rippling veil; a hexagon-patterned dome covers everything when the shield room is awake.
import * as THREE from 'three';

const VEIL_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const VEIL_FS = `uniform float uTime; uniform float uOn; varying vec2 vUv;
void main(){
  vec2 p = vUv - vec2(0.5, 0.35);
  float r = length(p * vec2(1.0, 0.8));
  float w = 0.5 + 0.5 * sin(r * 38.0 - uTime * 4.0);
  float edge = smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
  vec3 c = mix(vec3(0.1, 0.45, 0.9), vec3(0.75, 0.97, 1.0), w) * (0.35 + 0.65 * w);
  gl_FragColor = vec4(c * uOn * edge, 1.0);
}`;
// shield dome: a hexagon lattice that brightens towards the rim and ripples upwards
const DOME_VS = 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }';
const DOME_FS = `uniform float uTime; uniform float uOn; varying vec3 vN; varying vec3 vV; varying vec3 vP;
vec2 hexd(vec2 p){ vec2 r = vec2(1.0, 1.7320508); vec2 h = r * 0.5; vec2 a = mod(p, r) - h; vec2 b = mod(p - h, r) - h; return dot(a, a) < dot(b, b) ? a : b; }
void main(){
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
  vec2 uv = vec2(atan(vP.z, vP.x) * 9.0, asin(clamp(vP.y, -1.0, 1.0)) * 9.0);
  vec2 h = hexd(uv);
  float line = smoothstep(0.42, 0.5, max(abs(h.x) * 0.866 + abs(h.y) * 0.5, abs(h.y)));
  float wave = smoothstep(0.0, 0.08, fract(vP.y * 1.5 - uTime * 0.25)) * smoothstep(0.25, 0.08, fract(vP.y * 1.5 - uTime * 0.25));
  vec3 c = vec3(0.35, 0.78, 1.0) * (rim * 1.1 + line * (0.05 + rim * 0.6) + wave * 0.1 * rim);
  gl_FragColor = vec4(c * uOn, 1.0);
}`;
// halo in the sea around the city's base
const HALO_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const HALO_FS = `uniform float uTime; uniform float uOn; varying vec2 vUv;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float ring = smoothstep(0.55, 0.72, r) * (1.0 - smoothstep(0.72, 1.0, r));
  float pulse = 0.75 + 0.25 * sin(uTime * 1.2 - r * 8.0);
  gl_FragColor = vec4(vec3(0.2, 0.65, 1.0) * ring * pulse * uOn * 0.8, 1.0);
}`;

export function buildArchitectsCity() {
  const g = new THREE.Group();
  const M = {
        // real nacre: an ivory base with a thin-film rainbow sheen that shifts with the view angle
    nacre: new THREE.MeshPhysicalMaterial({ color: 0xdccdb4, roughness: 0.3, metalness: 0.15, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 520], clearcoat: 0.6, clearcoatRoughness: 0.15, envMapIntensity: 1.0, flatShading: true }),
        nacreL: new THREE.MeshPhysicalMaterial({ color: 0xd9cbd8, roughness: 0.28, metalness: 0.2, iridescence: 1, iridescenceIOR: 1.4, iridescenceThicknessRange: [300, 700], clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 1.0, flatShading: true }),
    nacreG: new THREE.MeshPhysicalMaterial({ color: 0xc9d8cf, roughness: 0.28, metalness: 0.2, iridescence: 1, iridescenceIOR: 1.4, iridescenceThicknessRange: [200, 600], clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 1.0, flatShading: true }),
    pearl: new THREE.MeshPhysicalMaterial({ color: 0x6a88aa, roughness: 0.28, metalness: 0.35, iridescence: 0.7, iridescenceIOR: 1.3, iridescenceThicknessRange: [250, 600], clearcoat: 0.5, envMapIntensity: 0.95, flatShading: true }),
        bronze: new THREE.MeshStandardMaterial({ color: 0xb07a32, roughness: 0.32, metalness: 1, envMapIntensity: 1.25, flatShading: true }),
    base: new THREE.MeshStandardMaterial({ color: 0x3d6f86, roughness: 0.5, metalness: 0.5, flatShading: true }),
        glass: new THREE.MeshPhysicalMaterial({ color: 0x0e4a64, emissive: new THREE.Color(0.02, 0.1, 0.16), roughness: 0.02, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6, flatShading: true }),
    dglass: new THREE.MeshStandardMaterial({ color: 0xbfe8ff, roughness: 0.04, metalness: 0.6, transparent: true, opacity: 0.32, depthWrite: false, flatShading: true }),
    line: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 0.2, 0.25) }),
    win: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.12, 0.14, 0.16) }),
  };
  const add = (parent, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
    o.castShadow = m !== M.line && m !== M.win && m !== M.dglass; o.receiveShadow = true; parent.add(o); return o;
  };
  const windows = [];   // [x, y, z, rotY] for the instanced window lights

  /** tapered hexagonal tower: segments with glass bands, a bronze ring and a pointed cap; windows on its faces */
  function tower(parent, x, z, h, r, seed, top = 'cone') {
    const t = new THREE.Group(); t.position.set(x, 0, z); parent.add(t);
    const segs = 3;
    let y = 0, rr = r;
    for (let i = 0; i < segs; i++) {
      const sh = (h * (i === 0 ? 0.42 : 0.29)), r2 = rr * 0.86;
      add(t, new THREE.CylinderGeometry(r2, rr, sh, 6), i % 2 ? M.pearl : [M.nacre, M.nacreL, M.nacreG][(seed + i) % 3], 0, y + sh / 2, 0);
      for (let k = 0; k < 6; k++) {   // windows: two rows per segment, on each face
        const a = (k / 6) * Math.PI * 2 + Math.PI / 6, fr = (rr + r2) / 2 * 0.87 + 0.03;
        for (let row = 0; row < 2; row++) if (((seed + k + row + i) % 5) !== 0) windows.push([x + Math.cos(a) * fr, y + sh * (0.3 + row * 0.38), z + Math.sin(a) * fr, -a + Math.PI / 2, parent]);
      }
      y += sh;
      if (i < segs - 1) { add(t, new THREE.CylinderGeometry(r2 * 1.02, r2 * 1.02, 0.5, 6), M.glass, 0, y + 0.25, 0); y += 0.5; }
      rr = r2;
    }
    add(t, new THREE.CylinderGeometry(rr * 1.18, rr * 1.18, 0.45, 12), M.bronze, 0, y + 0.22, 0);
    if (top === 'dome') { add(t, new THREE.SphereGeometry(rr * 1.05, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.glass, 0, y + 0.45, 0); add(t, new THREE.OctahedronGeometry(0.2, 0), M.line, 0, y + 0.55 + rr * 1.05, 0); }
    else if (top === 'terrace') { add(t, new THREE.CylinderGeometry(rr * 1.6, rr * 1.2, 0.4, 12), M.pearl, 0, y + 0.65, 0); add(t, new THREE.TorusGeometry(rr * 1.55, 0.06, 4, 24), M.line, 0, y + 0.88, 0, Math.PI / 2); add(t, new THREE.CylinderGeometry(0.05, 0.05, 2.4, 5), M.bronze, 0, y + 2.0, 0); }
    else { add(t, new THREE.ConeGeometry(rr * 0.95, h * 0.22, 6), M.bronze, 0, y + 0.45 + h * 0.11, 0); add(t, new THREE.OctahedronGeometry(0.22, 0), M.line, 0, y + 0.6 + h * 0.22, 0); }
    return t;
  }

  /* -- foundation and hub -- */
  add(g, new THREE.CylinderGeometry(25, 21, 3.2, 24), M.base, 0, -2.4, 0);                     // foundation ring, just under the waterline (reads through the sea)
  const hubTiers = [[11, 1.6], [8.2, 1.6], [5.8, 1.4]];
  let hy = 0;
  hubTiers.forEach(([r, h], i) => {
    add(g, new THREE.CylinderGeometry(r * 0.96, r, h, 24), i % 2 ? M.pearl : M.nacre, 0, hy + h / 2, 0);
    add(g, new THREE.TorusGeometry(r * 0.97, 0.12, 6, 48), M.bronze, 0, hy + h, 0, Math.PI / 2);
    add(g, new THREE.TorusGeometry(r * 0.9, 0.05, 4, 48), M.line, 0, hy + h + 0.06, 0, Math.PI / 2);
    hy += h;
  });

  /* -- the six arms -- */
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const arm = new THREE.Group(); arm.rotation.y = -a; g.add(arm);
    for (let tier = 0; tier < 2; tier++) {
      const L = 26 - tier * 7, h = 1.5, wdt = 7 - tier * 2.2, y = tier * 1.5;
      const geo = new THREE.BoxGeometry(L, h, wdt);
      const P = geo.attributes.position;
      for (let i = 0; i < P.count; i++) if (P.getX(i) > 0) P.setZ(i, P.getZ(i) * 0.45);   // tapered tip
      geo.computeVertexNormals();
      add(arm, geo, tier ? M.pearl : M.nacre, L / 2, y + h / 2, 0);
      add(arm, new THREE.BoxGeometry(L * 0.92, 0.12, 0.3), M.line, L / 2, y + h + 0.06, wdt * 0.32);
      add(arm, new THREE.BoxGeometry(L * 0.92, 0.12, 0.3), M.line, L / 2, y + h + 0.06, -wdt * 0.32);
      add(arm, new THREE.BoxGeometry(L, 0.18, 0.22), M.bronze, L / 2, y + 0.1, wdt / 2 - 0.05);
    }
    // tower cluster on the arm (in arm space: x along the arm)
    const tx = 14, th = 9 + (k % 3) * 2.5;
    const TOPS = ['cone', 'dome', 'terrace'];
    const towers = new THREE.Group(); arm.add(towers); towers.position.y = 3;
    tower(towers, tx, 0, th, 1.7, k, TOPS[k % 3]);
    tower(towers, tx + 4.4, 1.3, th * 0.6, 1.15, k + 2, TOPS[(k + 1) % 3]);
    // ribbed glass hall or a skybridge towards the spire
    if (k % 2) {
      const hall = new THREE.Group(); hall.position.set(8, 3, 0); arm.add(hall);
      add(hall, new THREE.SphereGeometry(2.6, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.dglass, 0, 0, 0);
      for (let r = 0; r < 6; r++) add(hall, new THREE.TorusGeometry(2.62, 0.07, 4, 16, Math.PI), M.nacre, 0, 0, 0, 0, (r / 6) * Math.PI, 0);
      add(hall, new THREE.CylinderGeometry(2.7, 2.7, 0.3, 18), M.bronze, 0, 0.1, 0);
    } else {
      add(arm, new THREE.BoxGeometry(9, 0.35, 0.9), M.pearl, 8.5, 9.5, 0);
      add(arm, new THREE.BoxGeometry(9, 0.06, 0.12), M.line, 8.5, 9.72, 0);
    }
    // pier into the sea with mooring lights
    add(arm, new THREE.BoxGeometry(8, 0.35, 1.8), M.pearl, 29, 0.2, 0);
    for (const sx of [26, 32]) for (const sz of [-0.8, 0.8]) { add(arm, new THREE.CylinderGeometry(0.08, 0.1, 1.6, 6), M.bronze, sx, 1.0, sz); add(arm, new THREE.OctahedronGeometry(0.16, 0), M.line, sx, 1.9, sz); }
    void c; void s;
  }

  /* -- the central spire -- */
  const sp = new THREE.Group(); sp.position.y = hy; g.add(sp);
  for (let k = 0; k < 6; k++) {   // buttress fins
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.7, 26, 5.5), M.nacre);
    const P = fin.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) if (P.getY(i) > 0) P.setZ(i, P.getZ(i) * 0.15);
    fin.geometry.computeVertexNormals();
    fin.position.set(Math.cos(a) * 6.2, 13, Math.sin(a) * 6.2); fin.rotation.y = -a; fin.castShadow = true; sp.add(fin);
  }
  let sy = 0, srad = 6.2;
  for (let i = 0; i < 4; i++) {
    const h = [16, 13, 10, 8][i], r2 = srad * 0.8;
    add(sp, new THREE.CylinderGeometry(r2, srad, h, 6), i % 2 ? M.pearl : i ? M.nacreL : M.nacre, 0, sy + h / 2, 0);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + Math.PI / 6, fr = (srad + r2) / 2 * 0.87 + 0.03; for (let row = 0; row < 3; row++) windows.push([Math.cos(a) * fr, hy + sy + h * (0.2 + row * 0.28), Math.sin(a) * fr, -a + Math.PI / 2]); }
    for (let k = 0; k < 6; k++) {   // bronze ribs along the six edges of the segment
      const a = (k / 6) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.28, h, 0.28), M.bronze);
      const rm = (srad + r2) / 2;
      rib.position.set(Math.cos(a) * rm, sy + h / 2, Math.sin(a) * rm); rib.rotation.y = -a;
      rib.rotateZ(Math.atan2(srad - r2, h) * (k % 2 ? 1 : 1) * 0);   // vertical ribs (the taper is small)
      rib.castShadow = true; sp.add(rib);
    }
    sy += h;
    add(sp, new THREE.CylinderGeometry(r2 * 1.35, r2 * 1.05, 0.5, 12), M.pearl, 0, sy + 0.1, 0);   // balcony ledge (setback)
    add(sp, new THREE.TorusGeometry(r2 * 1.35, 0.1, 4, 24), M.bronze, 0, sy + 0.36, 0, Math.PI / 2);
    add(sp, new THREE.CylinderGeometry(r2 * 1.03, r2 * 1.03, 0.7, 6), M.glass, 0, sy + 0.35, 0);
    sy += 0.7;
    srad = r2;
    if (i === 1) {   // the crown deck: a wide disc with a bronze rim, spikes and a hovering ring
      add(sp, new THREE.CylinderGeometry(8.5, 7.2, 0.9, 24), M.pearl, 0, sy + 0.45, 0);
      add(sp, new THREE.TorusGeometry(8.5, 0.28, 6, 48), M.bronze, 0, sy + 0.9, 0, Math.PI / 2);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; add(sp, new THREE.ConeGeometry(0.3, 2.6, 5), M.bronze, Math.cos(a) * 8.2, sy + 2.2, Math.sin(a) * 8.2); }
      add(sp, new THREE.TorusGeometry(6.4, 0.18, 6, 48), M.line, 0, sy + 4.2, 0, Math.PI / 2);
      sy += 0.6;
    }
  }
  add(sp, new THREE.ConeGeometry(srad, 14, 6), M.nacreG, 0, sy + 7, 0);
  add(sp, new THREE.CylinderGeometry(srad * 1.08, srad * 1.08, 1.2, 6), M.bronze, 0, sy + 0.6, 0);   // bronze collar under the needle
  const crown = add(sp, new THREE.OctahedronGeometry(1.2, 0), M.line, 0, sy + 15, 0);
  for (const s of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.TorusGeometry(7, 0.55, 5, 24, Math.PI * 0.62), M.nacre);
    blade.position.set(0, sy - 2, 0); blade.rotation.set(0, s > 0 ? 0 : Math.PI, Math.PI * 0.19);
    blade.castShadow = true; sp.add(blade);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(7.55, 0.12, 4, 24, Math.PI * 0.62), M.line);
    edge.position.copy(blade.position); edge.rotation.copy(blade.rotation); sp.add(edge);
  }
  const crownRing = add(sp, new THREE.TorusGeometry(2.6, 0.16, 6, 40), M.bronze, 0, sy + 19, 0, Math.PI / 2);
  const haloL = add(sp, new THREE.TorusGeometry(2.2, 0.08, 4, 40), M.line, 0, sy + 19, 0, Math.PI / 2);
  for (let k = 0; k < 3; k++) {   // inner spires
    const a = (k / 3) * Math.PI * 2 + 0.4, h = 20 + k * 3;
    add(sp, new THREE.CylinderGeometry(0.35, 1.3, h, 6), M.pearl, Math.cos(a) * 8.6, h / 2, Math.sin(a) * 8.6);
    add(sp, new THREE.OctahedronGeometry(0.35, 0), M.line, Math.cos(a) * 8.6, h + 0.35, Math.sin(a) * 8.6);
  }
  add(sp, new THREE.BoxGeometry(0.14, sy, 0.14), M.line, 0, sy / 2, srad + 0.9);
  const haloBaseY = crownRing.position.y;
  const deckY = hy + 16 + 0.7 + 0.5 + 13 + 0.7 + 0.5 + 0.9;   // crown deck height (for the archive tablets)

  /* -- window lights (one instanced mesh) -- */
  const wq = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.5, 0.06), M.win, windows.length);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
  // tower windows were recorded in their cluster's space (inside a rotated arm): bring them into city space
  g.updateMatrixWorld(true);
  const _pq = new THREE.Quaternion(), _ps = new THREE.Vector3(), _pp = new THREE.Vector3();
  windows.forEach(([x, y, z, ry, parent], i) => {
    _e.set(0, ry, 0); _q.setFromEuler(_e); _p.set(x, y, z);
    if (parent) { parent.matrixWorld.decompose(_pp, _pq, _ps); _p.applyMatrix4(parent.matrixWorld); _q.premultiply(_pq); }
    wq.setMatrixAt(i, _m.compose(_p, _q, _s));
  });
  g.add(wq);

  /* -- archives, yard, transit arch -- */
  const tablets = new THREE.Group(); tablets.position.y = deckY + 2.2; g.add(tablets);
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; const tb = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.9, 0.1), M.line); tb.position.set(Math.cos(a) * 10.5, Math.sin(k * 1.7) * 0.5, Math.sin(a) * 10.5); tb.rotation.y = -a + Math.PI / 2; tablets.add(tb); }

  const yard = new THREE.Group(); yard.position.set(Math.cos(2 * Math.PI / 3) * 20, 3, Math.sin(2 * Math.PI / 3) * 20); yard.rotation.y = -2 * Math.PI / 3; g.add(yard);
  for (const z of [-2.6, 0, 2.6]) add(yard, new THREE.TorusGeometry(2.6, 0.16, 6, 18, Math.PI), M.bronze, 0, 0, z, 0, Math.PI / 2, 0);
  const hullF = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.3, 8.5, 6), new THREE.MeshStandardMaterial({ color: 0xe6eef5, roughness: 0.3, metalness: 0.5, flatShading: true, transparent: true, opacity: 0.3 }));
  hullF.rotation.z = Math.PI / 2; hullF.position.y = 1.5; yard.add(hullF);

  const arch = new THREE.Group(); arch.scale.setScalar(1.6); arch.position.set(Math.cos(4 * Math.PI / 3) * 23, 3, Math.sin(4 * Math.PI / 3) * 23); arch.rotation.y = -4 * Math.PI / 3 + Math.PI / 2; g.add(arch);
  add(arch, new THREE.BoxGeometry(9, 0.4, 3.4), M.pearl, 0, 0.2, 0);
  for (let st = 0; st < 3; st++) add(arch, new THREE.BoxGeometry(5 - st * 0.8, 0.25, 0.7), M.nacre, 0, 0.5 + st * 0.25, 2.2 + st * 0.0 - st * 0.55);
  const outline = new THREE.Shape();
  outline.moveTo(-3.6, 0); outline.quadraticCurveTo(-3.6, 6.2, 0, 9.4); outline.quadraticCurveTo(3.6, 6.2, 3.6, 0); outline.lineTo(-3.6, 0);
  const hole = new THREE.Path();
  hole.moveTo(-2.8, 0); hole.quadraticCurveTo(-2.8, 5.6, 0, 8.3); hole.quadraticCurveTo(2.8, 5.6, 2.8, 0); hole.lineTo(-2.8, 0);
  const frameShape = outline.clone ? outline : outline; frameShape.holes = [hole];
  const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(frameShape, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.12, bevelSegments: 1, curveSegments: 14 }), M.nacre);
  frame.position.set(0, 0.4, -0.45); frame.castShadow = true; arch.add(frame);
  const trim = new THREE.Mesh(new THREE.ExtrudeGeometry((() => { const sh = new THREE.Shape(); sh.moveTo(-2.8, 0); sh.quadraticCurveTo(-2.8, 5.6, 0, 8.3); sh.quadraticCurveTo(2.8, 5.6, 2.8, 0); sh.lineTo(2.6, 0); sh.quadraticCurveTo(2.6, 5.4, 0, 8.0); sh.quadraticCurveTo(-2.6, 5.4, -2.6, 0); sh.lineTo(-2.8, 0); return sh; })(), { depth: 1.1, bevelEnabled: false, curveSegments: 14 }), M.bronze);
  trim.position.set(0, 0.4, -0.55); arch.add(trim);
  const veilShape = new THREE.Shape(); veilShape.moveTo(-2.6, 0); veilShape.quadraticCurveTo(-2.6, 5.4, 0, 8.0); veilShape.quadraticCurveTo(2.6, 5.4, 2.6, 0); veilShape.lineTo(-2.6, 0);
  const veilGeo = new THREE.ShapeGeometry(veilShape, 14);
  { const P = veilGeo.attributes.position, uv = new Float32Array(P.count * 2); for (let i = 0; i < P.count; i++) { uv[i * 2] = (P.getX(i) + 2.6) / 5.2; uv[i * 2 + 1] = P.getY(i) / 8.0; } veilGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  const veilMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uOn: { value: 0 } }, vertexShader: VEIL_VS, fragmentShader: VEIL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const veil = new THREE.Mesh(veilGeo, veilMat); veil.position.y = 0.4; arch.add(veil);

  /* -- sea halo and shield dome -- */
  const haloMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uOn: { value: 0 } }, vertexShader: HALO_VS, fragmentShader: HALO_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), haloMat); halo.rotation.x = -Math.PI / 2; halo.position.y = -0.15; g.add(halo);
  const domeMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uOn: { value: 0 } }, vertexShader: DOME_VS, fragmentShader: DOME_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(41, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), domeMat); dome.position.y = -1; g.add(dome);
  const anchor = add(g, new THREE.TorusGeometry(41, 0.5, 6, 96), M.bronze, 0, -0.2, 0, Math.PI / 2);
  const anchorL = add(g, new THREE.TorusGeometry(41, 0.18, 4, 96), M.line, 0, 0.35, 0, Math.PI / 2);

  /* -- life once the city wakes: skiffs circling the spire, boats crossing the lagoon -- */
  const skiffs = [];
  const skiffGeo = new THREE.SphereGeometry(0.9, 10, 6); skiffGeo.scale(1.8, 0.35, 0.9);
  for (let k = 0; k < 5; k++) {
    const sk = new THREE.Group();
    add(sk, skiffGeo, M.nacre, 0, 0, 0);
    add(sk, new THREE.SphereGeometry(0.45, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), M.glass, 0.3, 0.2, 0);
    add(sk, new THREE.BoxGeometry(0.5, 0.08, 1.9), M.bronze, -0.7, 0, 0);
    add(sk, new THREE.OctahedronGeometry(0.14, 0), M.line, -1.6, 0, 0);
    sk.visible = false; g.add(sk);
    skiffs.push({ o: sk, r: 13 + k * 3.2, y: 10 + ((k * 7) % 5) * 4.5, sp: (k % 2 ? 1 : -1) * (0.22 + k * 0.03), ph: k * 1.3, boat: false });
  }
  for (let k = 0; k < 3; k++) {
    const bt = new THREE.Group();
    const hull = new THREE.SphereGeometry(0.8, 10, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); hull.scale(2.2, 0.6, 0.9);
    add(bt, hull, M.pearl, 0, 0.35, 0);
    add(bt, new THREE.BoxGeometry(1.4, 0.5, 0.9), M.nacre, -0.2, 0.6, 0);
    add(bt, new THREE.BoxGeometry(0.06, 0.06, 1.0), M.line, 0.6, 0.9, 0);
    bt.visible = false; g.add(bt);
    skiffs.push({ o: bt, r: 36 + k * 2.2, y: 0.1, sp: (k % 2 ? 1 : -1) * 0.05, ph: k * 2.1 + 0.5, boat: true });
  }
  const dimL = new THREE.Color(0.15, 0.2, 0.25), liveL = new THREE.Color(0.45, 1.3, 2.0);
  const dimW = new THREE.Color(0.12, 0.14, 0.16), liveW = new THREE.Color(1.5, 1.25, 0.85);
  let time = 0;
  /** a slender nacre bridge with bronze rails and light posts, from a point on the island (world) to a pier (world) */
  function addBridge(A, B) {
    const o = g.position, a = new THREE.Vector3(A.x - o.x, A.y - o.y + 0.15, A.z - o.z), b = new THREE.Vector3(B.x - o.x, 0.4, B.z - o.z);
    const len = a.distanceTo(b), N = Math.max(10, Math.round(len / 1.4)), rise = Math.min(3.2, len * 0.12);
    const at = (t) => new THREE.Vector3().lerpVectors(a, b, t).setY(a.y + (b.y - a.y) * t + rise * Math.sin(Math.PI * t));
    const br = new THREE.Group(); g.add(br);
    const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const p0 = at(i / N), p1 = at((i + 1) / N), mid = p0.clone().add(p1).multiplyScalar(0.5), l = p0.distanceTo(p1);
      const seg = new THREE.Group(); seg.position.copy(mid); seg.lookAt(p1); br.add(seg);   // local z runs along the deck
      add(seg, new THREE.BoxGeometry(2.4, 0.32, l + 0.04), M.pearl, 0, 0, 0);
      add(seg, new THREE.BoxGeometry(1.5, 0.05, l + 0.04), M.line, 0, 0.18, 0);              // the light path down the middle
      for (const sx of [-1.15, 1.15]) add(seg, new THREE.BoxGeometry(0.12, 0.14, l + 0.04), M.bronze, sx, 0.62, 0);
      add(seg, new THREE.BoxGeometry(2.0, 0.22, l * 0.9), M.nacre, 0, -0.3, 0);               // keel under the deck
      if (i % 3 === 0) for (const sx of [-1.15, 1.15]) { add(seg, new THREE.CylinderGeometry(0.05, 0.07, 0.62, 5), M.bronze, sx, 0.31, 0); add(seg, new THREE.OctahedronGeometry(0.12, 0), M.line, sx, 0.75, 0); }
    }
    // two tapered piers into the reef, with a bronze collar at the waterline
    for (const t of [0.33, 0.66]) {
      const p = at(t), h = p.y + 3.4;
      add(br, new THREE.CylinderGeometry(0.55, 1.0, h, 6), M.nacre, p.x, p.y - h / 2 - 0.2, p.z);
      add(br, new THREE.TorusGeometry(0.85, 0.1, 4, 12), M.bronze, p.x, 0.05, p.z, Math.PI / 2);
    }
    // a gate on the island side: two small pylons with a glowing lintel
    const d = b.clone().sub(a).setY(0).normalize(); side.crossVectors(up, d);
    for (const s of [-1, 1]) add(br, new THREE.CylinderGeometry(0.22, 0.32, 3.2, 6), M.nacre, a.x + side.x * 1.4 * s, a.y + 1.6, a.z + side.z * 1.4 * s);
    const lintel = add(br, new THREE.BoxGeometry(3.2, 0.18, 0.18), M.line, a.x, a.y + 3.1, a.z); lintel.rotation.y = Math.atan2(side.x, side.z) + Math.PI / 2;
    return br;
  }
  return {
    group: g,
    addBridge,
    height: deckY + 30,
    /** rooms: { control, shield, arch, archives, yard } -> 'sleep' | 'waking' | 'awake' */
    update(dt, rooms) {
      time += dt;
      const on = (k) => (rooms && rooms[k] === 'awake' ? 1 : rooms && rooms[k] === 'waking' ? 0.35 + 0.25 * Math.sin(time * 6) : 0);
      const ctl = on('control');
      M.line.color.copy(dimL).lerp(liveL, ctl * (0.85 + 0.15 * Math.sin(time * 1.3)));
      M.win.color.copy(dimW).lerp(liveW, ctl);
      crown.rotation.y += dt * 0.6;
      crownRing.position.y = haloL.position.y = haloBaseY + 0.6 * Math.sin(time * 0.9);
      crownRing.rotation.z = haloL.rotation.z = time * 0.3;
      tablets.visible = on('archives') > 0;
      tablets.rotation.y += dt * 0.2;
      hullF.material.opacity = 0.2 + 0.5 * on('yard');
      veilMat.uniforms.uTime.value = time; veilMat.uniforms.uOn.value = on('arch');
      haloMat.uniforms.uTime.value = time; haloMat.uniforms.uOn.value = ctl;
      domeMat.uniforms.uTime.value = time; domeMat.uniforms.uOn.value = on('shield') * 0.7;
      dome.visible = anchor.visible = anchorL.visible = on('shield') > 0;
      for (const S of skiffs) {
        S.o.visible = ctl > 0.5;
        if (!S.o.visible) continue;
        const a = S.ph + time * S.sp;
        S.o.position.set(Math.cos(a) * S.r, S.y + (S.boat ? 0.08 * Math.sin(time * 1.7 + S.ph) : 0.8 * Math.sin(time * 0.7 + S.ph)), Math.sin(a) * S.r);
        S.o.rotation.y = -a - Math.sign(S.sp) * Math.PI / 2;   // nose along the orbit
        if (!S.boat) S.o.rotation.z = 0.12 * Math.sign(S.sp);
      }
    },
  };
}
