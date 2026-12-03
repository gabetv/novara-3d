// NOVARA 3D — fog of war views (2026-12-02). Read-only over the world (sim/fog.js owns the data).
// - veil: a drifting violet dust cloud lying under the orbital plane over every uncharted cell, with a cyan glow along
//   the frontier of the charted zone (the "map" visibly grows as you explore). The sun is never veiled.
// - signals: each undiscovered world shows as a pulsing "?" beacon at its position (tap it: "explore").
import * as THREE from 'three';
import { FEATURES } from '../config.js';
import { FOG_N, FOG_EXT, fogOn, chartedShare } from '../sim/fog.js';

const VS = `varying vec2 vW;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const FS = `uniform sampler2D uMask; uniform float uTime; uniform float uExt; uniform vec4 uHoles[16]; uniform vec3 uTint;
varying vec2 vW;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int k = 0; k < 4; k++) { s += a * n2(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
void main(){
  vec2 uv = (vW + uExt) / (2.0 * uExt);
  vec2 off = vec2(fbm(vW * 0.006 + 3.1 + uTime * 0.02), fbm(vW * 0.006 - 7.3 - uTime * 0.015)) - 0.5;
  float e = texture2D(uMask, uv + off * 0.03).r;           // 0 = uncharted, 1 = charted (blurred: wide soft frontier)
  // known worlds are never veiled, even when their orbit carries them into uncharted space
  for (int i = 0; i < 16; i++) { vec4 H = uHoles[i]; if (H.z > 0.0) e = max(e, 1.0 - smoothstep(H.z * 0.6, H.z, distance(vW, H.xy))); }
  float r = length(vW);
  // cloud body: two drifting layers, lit wisps over a deep blue murk (reads as dust, not as a black hole)
  float n = fbm(vW * 0.0026 + vec2(uTime * 0.010, -uTime * 0.007));
  float m = fbm(vW * 0.0075 - vec2(uTime * 0.016, uTime * 0.011) + n * 1.7);
  float wisps = smoothstep(0.42, 0.82, n * 0.6 + m * 0.6);
  // uncharted = a solid, visibly textured dust bank (stars hidden, lighter than empty space)
  // strategic-view pass (audit: "a black blob over half the frame"): a lighter, see-through veil with a crisp border
  vec3 col = mix(vec3(0.11, 0.13, 0.21), vec3(0.27, 0.31, 0.47), wisps * 0.85 + n * 0.25);
  col = mix(col, col * uTint * 1.6, 0.3);   // phase 1: the uncharted dust takes the system's nebula colour
  col = mix(col, vec3(0.2, 0.13, 0.3), smoothstep(0.55, 0.9, m) * 0.5);   // a little violet in the dense knots
  float fog = 1.0 - smoothstep(0.08, 0.85, e);
  fog *= smoothstep(120.0, 260.0, r);                      // the sun is always known
  fog *= 1.0 - smoothstep(uExt * 0.82, uExt, r);           // soft outer rim
  float a = fog * (0.6 + 0.16 * wisps);

  // frontier: a wide soft cyan haze where the dust thins out (not a line)
  float edge = smoothstep(0.05, 0.4, e) * (1.0 - smoothstep(0.4, 0.95, e));
  edge *= smoothstep(120.0, 260.0, r) * (0.7 + 0.3 * sin(uTime * 1.1 + n * 7.0)) * (0.5 + 0.8 * wisps);
  col += vec3(0.16, 0.55, 0.85) * edge * 0.35 * (0.4 + m);   // patchy haze
  a = max(a, edge * 0.25);
  // the border itself: one clean cyan line where charted space ends
  float fe = max(fwidth(e), 1e-4);
  float line = (1.0 - smoothstep(0.0, fe * 1.6, abs(e - 0.45))) * smoothstep(120.0, 260.0, r) * (1.0 - smoothstep(uExt * 0.82, uExt, r));
  col = mix(col, vec3(0.45, 0.9, 1.0), line * 0.8);
  a = max(a, line * 0.75);
  gl_FragColor = vec4(col, a);
}`;

function signalTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(150,235,255,0.8)'); grd.addColorStop(0.45, 'rgba(70,160,255,0.18)'); grd.addColorStop(1, 'rgba(40,90,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(160,235,255,0.9)'; g.lineWidth = 4;
  g.beginPath(); g.arc(64, 64, 30, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#e8fbff'; g.font = 'bold 40px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('?', 64, 67);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createFogViews(ctx, world) {
  const group = new THREE.Group();
  group.name = 'fog';
  ctx.scene.add(group);
  const on = fogOn(world);

  const data = new Uint8Array(FOG_N * FOG_N);
  const mask = new THREE.DataTexture(data, FOG_N, FOG_N, THREE.RedFormat, THREE.UnsignedByteType);
  mask.magFilter = THREE.LinearFilter; mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  const veilMat = new THREE.ShaderMaterial({
    uniforms: { uMask: { value: mask }, uTime: { value: 0 }, uExt: { value: FOG_EXT }, uTint: { value: new THREE.Color(0.6, 0.65, 0.9) }, uHoles: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) } },
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
  });
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(FOG_EXT * 2, FOG_EXT * 2), veilMat);
  veil.rotation.x = -Math.PI / 2;
  veil.position.y = -12;
  veil.renderOrder = -2;     // under every other transparent layer (glows, rings, trails stay on top)
  veil.frustumCulled = false;
  veil.visible = on;
  group.add(veil);

  const sigTex = signalTexture();
  const tmpA = new Float32Array(FOG_N * FOG_N), tmpB = new Float32Array(FOG_N * FOG_N);
  function blur(src, dst) {   // separable 5-tap box blur, src -> dst (uses dst as scratch for the row pass)
    const R = 2, N = FOG_N, row = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0, c = 0; for (let k = -R; k <= R; k++) { const x = i + k; if (x >= 0 && x < N) { s += src[j * N + x]; c++; } } row[j * N + i] = s / c; }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0, c = 0; for (let k = -R; k <= R; k++) { const y = j + k; if (y >= 0 && y < N) { s += row[y * N + i]; c++; } } dst[j * N + i] = s / c; }
  }
  const signals = new Map();
  let ver = -1, time = 0, lastLook = null, shareVer = -1, share = 0;

  function update(w, dt) {
    time += dt;
    const cine = document.body.classList.contains('bcam-on');   // battle camera: no '?' beacons in film shots
    if (!fogOn(w)) { veil.visible = false; for (const s of signals.values()) s.visible = false; return; }
    // audit: once (almost) everything is charted the full-screen veil is not drawn any more
    if (w.fog.ver !== shareVer) { shareVer = w.fog.ver; share = chartedShare(w); }
    veil.visible = share < 0.97 && !cine;   // its cyan frontier reads as a giant arc in low film shots
    veilMat.uniforms.uTime.value = time;
    if (ctx.look && ctx.look !== lastLook) { lastLook = ctx.look; veilMat.uniforms.uTint.value.set(ctx.look.a).lerp(new THREE.Color(0.6, 0.65, 0.9), 0.4); }
    const F = w.fog;
    if (F.ver !== ver) {
      ver = F.ver;
      // two box-blur passes (radius 2 cells): the frontier fades over ~150 units instead of a hard cell edge
      for (let k = 0; k < data.length; k++) tmpA[k] = F.exp[k] ? 1 : 0;
      blur(tmpA, tmpB); blur(tmpB, tmpA);
      for (let k = 0; k < data.length; k++) data[k] = Math.round(Math.min(1, tmpA[k] * 1.15) * 255);
      mask.needsUpdate = true;
    }
    const H = veilMat.uniforms.uHoles.value;
    let hi = 0;
    const CB = w.campaign;   // campaign: the Breach and its exit are always in clear space
    if (CB && CB.flags.breach) { H[hi++].set(CB.bh.x, CB.bh.z, 300, 0); if (CB.flags.breachOpen) H[hi++].set(CB.exit.x, CB.exit.z, 260, 0); }
    for (const p of w.planets) if (p.known && hi < H.length) H[hi++].set(p.pos.x, p.pos.z, p.radius * 3.2 + 50, 0);
    for (; hi < H.length; hi++) H[hi].set(0, 0, 0, 0);
    for (const p of w.planets) {
      let s = signals.get(p.id);
      if (p.known || (p.far && !(w.campaign && w.campaign.flags.breachOpen))) { if (s) s.visible = false; continue; }   // beyond the Veil: no beacons before the Breach
      if (!s) {
        s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sigTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff }));
        s.renderOrder = 3;
        signals.set(p.id, s);
        group.add(s);
      }
      s.visible = !cine;
      const k = 0.5 + 0.5 * Math.sin(time * 2.4 + p.id * 1.7);
      s.position.set(p.pos.x, p.pos.y + 6, p.pos.z);
      const cd = ctx.camera.position.distanceTo(s.position);   // stays readable when zoomed out (phones)
      s.scale.setScalar(Math.max(p.radius * 2.6, cd * 0.12) * (0.92 + 0.12 * k));
      s.material.opacity = 0.55 + 0.4 * k;
    }
  }

  return {
    update,
    dispose() {
      ctx.scene.remove(group);
      veil.geometry.dispose(); veilMat.dispose(); mask.dispose(); sigTex.dispose();
      for (const s of signals.values()) s.material.dispose();
      signals.clear();
    },
    get enabled() { return FEATURES.fogOfWar !== false; },
  };
}
