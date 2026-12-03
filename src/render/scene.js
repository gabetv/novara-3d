// NOVARA 3D — renderer, lights, post-processing, sky/nebula/stars and the sun (agent 5 / wow pass A).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FEATURES, QUALITY, MAP } from '../config.js';
import { FACTIONS, NEUTRAL } from '../data.js';

const SKY_RADIUS = 4000;
const STAR_RADIUS = 3800;
const DUST_COUNT = 600;
const DUST_BOX = 420;
const GIANT_POS = [-600, 250, -2800];    // backdrop gas giant, ~2900 from origin (outside the play area)
const GIANT_RADIUS = 700;
const FLARE_DIST = 900;                  // lens-flare sprites are drawn on a plane this far in front of the camera

// Star layers: dense dust, medium stars, and a few big blue-white stars (the first `glints` get cross glints).
const STAR_LAYERS = [
  { n: 9000, size: [0.9, 1.3], bright: 0.45, palette: 'mix', band: 0.75 },   // faint field, crowded along the galactic band
  { n: 1400, size: [1.3, 2.0], bright: 0.8, palette: 'mix', band: 0.4 },
  { n: 160, size: [2.0, 2.8], bright: 1.05, palette: 'mix' },
  { n: 14, size: [2.6, 3.4], bright: 1.4, palette: 'blue', glints: 5 },
];
// phase 1: one look per system (nebula colours, deep-space tint, split-toning)
const SYSTEM_LOOKS = [
  { a: '#1f86d6', b: '#8b3fd6', deep: '#03060f', shadow: '#2a4ad0', high: '#ffd2a0' },   // azure and violet
  { a: '#d6452a', b: '#e0a040', deep: '#0b0405', shadow: '#6a1a3a', high: '#ffe0b0' },   // ember
  { a: '#21b38a', b: '#2a6fd0', deep: '#020908', shadow: '#164a5a', high: '#eaffd0' },   // emerald
  { a: '#c03fa0', b: '#3f4fd0', deep: '#07030c', shadow: '#4a2080', high: '#ffd0e8' },   // magenta
  { a: '#d0a030', b: '#1aa6b8', deep: '#080703', shadow: '#1a4a60', high: '#fff0c0' },   // gold and teal
];
const BAND_N = [0.30, 1.0, 0.45].map((v, _, a) => v / Math.hypot(...a));

// Feature switch helper: a feature is on unless explicitly set to false in config.js.
const on = (k) => FEATURES[k] !== false;

// Deterministic RNG (mulberry32) so the starfield and sun facets are the same every run.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Ashima / Stefan Gustavson 3D simplex noise (MIT).
const GLSL_NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm(vec3 p){
  float s=0.0, a=0.5;
  for(int i=0;i<5;i++){ s+=a*snoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; }
  return s;
}
`;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// Sky rework (lead, 2026-12-02, player: "starry background not pretty"): near-black space, a soft desaturated
// galactic band with filament dust lanes, and only two faint localized nebula clouds. Calm on purpose: the play
// field (ships, planets, effects) must read against it. Luminance capped at 0.09 (linear), far below bloom.
const SKY_FRAG = /* glsl */ `
uniform float uTime;
uniform float uNebula;
uniform vec3 uNebA;
uniform vec3 uNebB;
uniform vec3 uDeep;
uniform vec3 uSeed;
uniform vec3 cNavy;
uniform vec3 cViolet;
uniform vec3 cMagenta;
uniform vec3 cTeal;
uniform vec3 cTealLight;
varying vec3 vDir;
${GLSL_NOISE}
void main(){
  vec3 d = normalize(vDir);
  vec3 bandN = normalize(vec3(0.30, 1.0, 0.45));
  float bandD = dot(d, bandN);
  float warp = 0.08 * fbm(d * 2.2 + vec3(3.0));
  float core = exp(-pow((bandD + warp) / 0.11, 2.0));          // bright narrow core of the band
  float halo = exp(-pow((bandD + warp) / 0.32, 2.0));          // wide faint glow around it
  vec3 col = vec3(0.0035, 0.005, 0.011);                         // deep space
  float grain = 0.5 + 0.5 * fbm(d * 7.0);                         // star-cloud texture inside the band
  vec3 bandCol = mix(vec3(0.030, 0.034, 0.050), vec3(0.060, 0.052, 0.046), core);   // blue edges, warm core
  col += bandCol * (halo * 0.55 + core * 0.9) * (0.55 + 0.75 * grain);
  // filament dust lanes along the band
  float lanes = smoothstep(0.52, 0.78, 0.5 + 0.5 * fbm(d * vec3(5.0, 14.0, 5.0) + vec3(1.3, 0.0, 4.1)));
  col *= 1.0 - 0.75 * lanes * halo;
  if (uNebula > 0.5) {
    // phase 1 (No Man's Sky bar): every system has its own sky — two large coloured nebula masses with lit
    // filaments and dark dust lanes, a tinted deep-space base (never pure black). Stays below the bloom threshold.
    col += uDeep;
    vec3 q = d * 1.6 + uSeed;
    float n1 = 0.5 + 0.5 * fbm(q);
    float n2 = 0.5 + 0.5 * fbm(q * 2.3 + vec3(4.1, uTime * 0.003, 1.7));
    float mass = smoothstep(0.42, 0.82, n1);
    float fil = pow(smoothstep(0.55, 0.95, n2), 1.6) * mass;
    vec3 neb = mix(uNebA, uNebB, smoothstep(0.3, 0.75, n2));
    neb = mix(neb, vec3(dot(neb, vec3(0.333))), 0.25);
    col += neb * (mass * 0.3 + fil * 1.2) * 0.16;
    col *= 0.45 + 0.55 * smoothstep(0.22, 0.62, n1);   // dark voids between the clouds: structure, not a flat wash
    float dust = smoothstep(0.5, 0.8, 0.5 + 0.5 * fbm(d * 5.5 + uSeed.zxy));
    col *= 1.0 - 0.55 * dust * mass;
    // glow towards the system's bright side (a distant cluster)
    col += uNebA * 0.05 * pow(max(0.0, dot(d, normalize(uSeed))), 6.0);
  }
  float L = dot(col, vec3(0.2126, 0.7152, 0.0722));
  if (L > 0.16) col *= 0.16 / L;
  gl_FragColor = vec4(col, 1.0);
}`;

const STAR_VERT = /* glsl */ `
uniform float uTime;
uniform float uPR;
attribute float aSize;
attribute float aPhase;
attribute float aGlint;
attribute vec3 aColor;
varying vec3 vColor;
varying float vTw;
varying float vGlint;
void main(){
  vColor = aColor;
  vGlint = aGlint;
  vTw = 0.94 + 0.06 * sin(uTime * (0.7 + aPhase * 1.9) + aPhase * 37.0);   // space: almost no twinkle
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uPR;
}`;

const STAR_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vTw;
varying float vGlint;
void main(){
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  float core = smoothstep(0.42, 0.05, d);
  float glow = exp(-d * d * 30.0) * 0.18;
  float a = (core * core + glow) * vTw;
  vec3 col = vColor * a;
  if (vGlint > 0.5) {
    // soft cross glint: long thin horizontal + vertical spikes (may exceed the bloom threshold on purpose)
    float sp = exp(-abs(p.x) * 60.0) * exp(-abs(p.y) * 9.0) + exp(-abs(p.y) * 60.0) * exp(-abs(p.x) * 9.0);
    col += vColor * sp * 0.45 * vTw + vec3(0.75, 0.85, 1.0) * exp(-d * d * 160.0) * 0.5;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

// Sun: flat facets (normal from screen derivatives), per-facet vertex colour, bright facing core.
const SUN_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSeed;
varying vec3 vColor;
varying vec3 vViewPos;
varying float vSeed;
void main(){
  vColor = aColor;
  vSeed = aSeed;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const SUN_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uCore;
varying vec3 vColor;
varying vec3 vViewPos;
varying float vSeed;
void main(){
  vec3 n = normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
  vec3 v = normalize(-vViewPos);
  if (dot(n, v) < 0.0) n = -n;
  float facing = clamp(dot(n, v), 0.0, 1.0);
  float core = pow(facing, 2.2);
  float flick = 0.94 + 0.06 * sin(uTime * (1.1 + vSeed * 1.7) + vSeed * 40.0);
  vec3 col = mix(vColor * 1.35, uCore * 1.7, core * 0.55) * flick;
  // Limb facets go redder, like the concept's crystalline edges.
  col = mix(col, vColor * vec3(1.0, 0.45, 0.15) * 0.9, pow(1.0 - facing, 4.0) * 0.4);
  gl_FragColor = vec4(col, 1.0);
}`;

// Animated god-ray corona: a camera-facing quad with rotating radial streaks, additive.
const GOD_VERT = /* glsl */ `
uniform float uSize;
varying vec2 vUv;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mv.xy += position.xy * uSize;
  gl_Position = projectionMatrix * mv;
}`;

const GOD_FRAG = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform vec3 uTint;
varying vec2 vUv;
void main(){
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;                 // 0 at the sun centre, 1 at the quad edge
  float a = atan(p.y, p.x) + uTime * 0.035;  // slow rotation
  float s1 = pow(0.5 + 0.5 * sin(a * 9.0 + 0.8 * sin(a * 4.0 - uTime * 0.15)), 6.0);
  float s2 = pow(0.5 + 0.5 * sin(a * 17.0 - uTime * 0.09), 10.0);
  float s3 = pow(0.5 + 0.5 * sin(a * 3.0 + uTime * 0.05), 3.0);
  float rays = (0.55 * s1 + 0.35 * s2 + 0.25 * s3) * smoothstep(0.2, 0.3, r) * pow(max(1.0 - r, 0.0), 1.6);
  gl_FragColor = vec4(uTint * rays * uIntensity, 1.0);
}`;

// Parallax dust: points wrap inside a box that follows the camera (wrap done in the shader, one draw).
const DUST_VERT = /* glsl */ `
uniform float uTime;
uniform vec3 uCam;
uniform float uBox;
uniform float uPR;
attribute float aSize;
attribute float aSeed;
varying float vA;
void main(){
  vec3 drift = vec3(0.9, 0.25, 0.55) * (0.6 + aSeed) * uTime;
  vec3 rel = mod(position + drift - uCam + 0.5 * uBox, uBox) - 0.5 * uBox;
  vec3 w = uCam + rel;
  vec4 mv = viewMatrix * vec4(w, 1.0);
  float d = -mv.z;
  float edge = min(min(0.5 * uBox - abs(rel.x), 0.5 * uBox - abs(rel.y)), 0.5 * uBox - abs(rel.z));
  vA = smoothstep(3.0, 25.0, d) * smoothstep(0.0, 40.0, edge);
  gl_PointSize = min(14.0, aSize * uPR * 260.0 / max(d, 1.0));
  gl_Position = projectionMatrix * mv;
}`;

const DUST_FRAG = /* glsl */ `
varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * vA;
  gl_FragColor = vec4(vec3(0.7, 0.85, 1.0) * a * 0.6, 1.0);
}`;

// Backdrop gas giant: banded texture, sun-side lighting and a violet/teal rim light. Depth written, drawn before the world.
const GIANT_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
void main(){
  vUv = uv;
  vN = mat3(modelMatrix) * normal;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const GIANT_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uSun;
uniform vec3 uRim;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float ndl = dot(N, normalize(uSun));
  float lit = smoothstep(-0.3, 0.6, ndl);
  vec3 base = texture2D(uMap, vUv).rgb;
  base = mix(vec3(dot(base, vec3(0.2126, 0.7152, 0.0722))), base, 0.45) * 0.55;   // backdrop: calm, not competing
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 col = base * (0.08 + 0.92 * lit);
  col += uRim * fres * (0.3 + 0.7 * lit) * 0.5;
  gl_FragColor = vec4(col, 1.0);
}`;

// Colour grading after bloom: vibrance + saturation, soft S-curve, vignette. Linear HDR in, tone mapping happens in OutputPass.
const GRADE_VERT = /* glsl */ `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GRADE_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uSat;
uniform float uVib;
uniform float uContrast;
uniform float uVig;
uniform float uAspect;
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
uniform float uGrain;
uniform float uTime;
varying vec2 vUv;
float gh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec4 tex = texture2D(tDiffuse, vUv);
  vec3 c = tex.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float sat = (mx - mn) / max(mx, 1e-4);
  float k = uSat * (1.0 + uVib * (1.0 - clamp(sat, 0.0, 1.0)));
  c = max(mix(vec3(l), c, k), 0.0);
  vec3 cc = clamp(c, 0.0, 1.0);
  vec3 s = cc * cc * (3.0 - 2.0 * cc);
  c = c + (mix(cc, s, uContrast) - cc);
  vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0);
  float vig = 1.0 - uVig * smoothstep(0.3, 0.95, length(d) * 1.1);
  // split toning: the system's colour in the shadows, warm light in the highlights (phase 1)
  float lum = dot(clamp(c, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
  c += uShadowTint * (1.0 - smoothstep(0.0, 0.35, lum)) * 0.06 + uHighTint * smoothstep(0.45, 1.0, lum) * 0.05;
  c += (gh(vUv * 913.0 + fract(uTime * 7.3)) - 0.5) * uGrain;
  gl_FragColor = vec4(c * vig, tex.a);
}`;

function makeCoronaTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0.0, 'rgba(255,250,225,1)');
  grd.addColorStop(0.12, 'rgba(255,214,120,0.95)');
  grd.addColorStop(0.3, 'rgba(255,140,50,0.5)');
  grd.addColorStop(0.55, 'rgba(255,80,30,0.16)');
  grd.addColorStop(1.0, 'rgba(255,60,20,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Lens-flare sprite textures: soft glow, thin ring, hexagon.
function makeFlareTexture(kind) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (kind === 'glow') {
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.35)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
  } else if (kind === 'ring') {
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = 10;
    g.shadowColor = 'rgba(255,255,255,1)';
    g.shadowBlur = 14;
    g.beginPath();
    g.arc(S / 2, S / 2, S * 0.36, 0, Math.PI * 2);
    g.stroke();
  } else {
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 8;
    g.shadowColor = 'rgba(255,255,255,1)';
    g.shadowBlur = 12;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + (i * Math.PI) / 3;
      const x = S / 2 + Math.cos(a) * S * 0.34;
      const y = S / 2 + Math.sin(a) * S * 0.34;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Lens-flare elements along the sun -> screen-centre line. t=0 at the sun, t=1 at screen centre.
const FLARES = [
  { kind: 'glow', t: 0.0, px: 520, a: 0.4, tint: [1.0, 0.8, 0.5] },
  // readability pass (player: "effects hard to read"): hexagon/ring ghosts removed, they crossed the play field
];

function makeGiantTexture() {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  const px = img.data;
  const r = rng(77);
  // Palette ramp (sRGB): deep purple -> orange -> cream -> magenta -> brick.
  const stops = [
    [0.0, [28, 12, 52]], [0.22, [92, 44, 140]], [0.42, [226, 116, 58]], [0.55, [255, 190, 120]],
    [0.7, [120, 46, 120]], [0.85, [214, 96, 80]], [1.0, [40, 18, 70]],
  ];
  const LUT = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 1;
    while (k < stops.length - 1 && t > stops[k][0]) k++;
    const a = stops[k - 1], b = stops[k];
    const f = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
    for (let j = 0; j < 3; j++) LUT[i * 3 + j] = a[1][j] + (b[1][j] - a[1][j]) * f;
  }
  const TAU = Math.PI * 2;
  for (let y = 0; y < H; y++) {
    const v = y / H;
    const bandT = 0.5 + 0.5 * Math.sin(v * TAU * 9 + 1.8 * Math.sin(v * TAU * 3 + 1.1) + 0.6 * Math.sin(v * TAU * 23));
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const swirl = 0.13 * Math.sin(u * TAU * 3 + v * TAU * 2.5) + 0.07 * Math.sin(u * TAU * 8 - v * TAU * 6) + (r() - 0.5) * 0.05;
      const t = Math.min(0.999, Math.max(0, bandT * 0.85 + swirl + 0.05));
      const li = Math.floor(t * 255) * 3;
      const i = (y * W + x) * 4;
      px[i] = LUT[li];
      px[i + 1] = LUT[li + 1];
      px[i + 2] = LUT[li + 2];
      px[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function buildSun(seed) {
  const R = MAP.sunRadius;
  let geo = new THREE.IcosahedronGeometry(R, 2);
  if (geo.index) geo = geo.toNonIndexed();
  const pos = geo.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const cRed = new THREE.Color('#c8281a');
  const cOrange = new THREE.Color('#ff7a1a');
  const cYellow = new THREE.Color('#ffd23a');
  const tmp = new THREE.Color();
  const rnd = rng(seed);
  for (let f = 0; f < count; f += 3) {
    const cx = (pos.getX(f) + pos.getX(f + 1) + pos.getX(f + 2)) / 3 / R;
    const cy = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3 / R;
    const cz = (pos.getZ(f) + pos.getZ(f + 1) + pos.getZ(f + 2)) / 3 / R;
    const wave = Math.sin(cx * 2.7 + 1.3) * 0.5 + Math.sin(cy * 3.9 + cz * 2.2) * 0.5;
    const h = rnd();
    let t = 0.55 + 0.22 * wave + (h - 0.5) * 0.35 - Math.abs(cy) * 0.12;
    t = Math.min(1, Math.max(0, t));
    if (t < 0.5) tmp.lerpColors(cRed, cOrange, t * 2);
    else tmp.lerpColors(cOrange, cYellow, (t - 0.5) * 2);
    const bright = 0.9 + rnd() * 0.2;
    for (let k = 0; k < 3; k++) {
      const i = f + k;
      colors[i * 3] = tmp.r * bright;
      colors[i * 3 + 1] = tmp.g * bright;
      colors[i * 3 + 2] = tmp.b * bright;
      seeds[i] = h;
    }
  }
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCore: { value: new THREE.Color('#fff6d0') } },
    vertexShader: SUN_VERT,
    fragmentShader: SUN_FRAG,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sun';
  return { mesh, mat };
}

function buildStars(rnd, starMat) {
  const group = new THREE.Group();
  const blue = [new THREE.Color('#b8d4ff'), new THREE.Color('#e4ecff')];
  const mix = [new THREE.Color('#f4f6ff'), new THREE.Color('#d6e4ff'), new THREE.Color('#fff0d8'), new THREE.Color('#ffd2a6')];
  for (const layer of STAR_LAYERS) {
    const n = layer.n;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const phase = new Float32Array(n);
    const glint = new Float32Array(n);
    const glints = layer.glints || 0;
    for (let i = 0; i < n; i++) {
      let z, a, r, tries = 0;
      do {   // layer.band = share of stars pulled toward the galactic band
        z = rnd() * 2 - 1; a = rnd() * Math.PI * 2; r = Math.sqrt(1 - z * z);
        const bd = Math.cos(a) * r * BAND_N[0] + z * BAND_N[1] + Math.sin(a) * r * BAND_N[2];
        if (rnd() < (1 - (layer.band || 0)) + (layer.band || 0) * Math.exp(-bd * bd / 0.03)) break;
      } while (++tries < 30);
      pos[i * 3] = Math.cos(a) * r * STAR_RADIUS;
      pos[i * 3 + 1] = z * STAR_RADIUS;
      pos[i * 3 + 2] = Math.sin(a) * r * STAR_RADIUS;
      let c;
      if (layer.palette === 'blue') {
        c = blue[Math.floor(rnd() * blue.length)];
      } else {
        const roll = rnd();
        c = roll < 0.45 ? mix[0] : roll < 0.7 ? mix[1] : roll < 0.9 ? mix[2] : mix[3];
      }
      col[i * 3] = c.r * layer.bright;
      col[i * 3 + 1] = c.g * layer.bright;
      col[i * 3 + 2] = c.b * layer.bright;
      size[i] = layer.size[0] + rnd() * (layer.size[1] - layer.size[0]);
      phase[i] = rnd();
      if (i < glints) {
        glint[i] = 1;
        size[i] = 16 + rnd() * 4;   // room for the (short) cross spikes
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geo.setAttribute('aGlint', new THREE.BufferAttribute(glint, 1));
    const pts = new THREE.Points(geo, starMat);
    pts.frustumCulled = false;
    pts.renderOrder = -999;
    group.add(pts);
  }
  return group;
}

export function createScene(container) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr0 = Math.min(window.devicePixelRatio || 1, QUALITY.pixelRatioMax);

  // Renderer
  // audit (phones): no canvas antialias on touch devices (the composer target does the work, or nothing)
  const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: !COARSE, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pr0);
  renderer.setSize(w, h);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, w / Math.max(1, h), 1, 8000);
  camera.position.set(0, 380, 760);
  camera.lookAt(0, 0, 0);

  // Lights: warm point light at the sun (no decay so distant planets are lit alike),
  // plus cool hemisphere/ambient fill so night sides read deep blue, not black.
  const sunLight = new THREE.PointLight(0xfff1dd, 3.2, 0, 0);
  sunLight.position.set(0, 0, 0);
  scene.add(sunLight);
  const hemi = new THREE.HemisphereLight(0x3b4f9a, 0x120a24, 0.8);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0x2a3560, 0.5);
  scene.add(ambient);

  // Sky: inverted sphere following the camera, plus starfield.
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uNebula: { value: FEATURES.nebula ? 1 : 0 },
      uNebA: { value: new THREE.Color('#2a7fd0') }, uNebB: { value: new THREE.Color('#9a3fd0') },
      uDeep: { value: new THREE.Color(0.006, 0.008, 0.02) }, uSeed: { value: new THREE.Vector3(0.4, 0.7, -0.6) },
      cNavy: { value: new THREE.Color('#050818') },
      cViolet: { value: new THREE.Color('#6a2fb0') },
      cMagenta: { value: new THREE.Color('#c03fa0') },
      cTeal: { value: new THREE.Color('#1aa6b8') },
      cTealLight: { value: new THREE.Color('#5fe0e8') },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 48, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1000;

  const starMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPR: { value: pr0 } },
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const stars = buildStars(rng(1337), starMat);

  const skyGroup = new THREE.Group();
  skyGroup.add(sky);
  skyGroup.add(stars);
  scene.add(skyGroup);

  // Backdrop gas giant: far outside the play area, drawn before the world (renderOrder -998, transparent
  // queue so the starfield behind it is covered, depth tested against the world).
  let giant = null, giantMat = null;
  if (on('backdropPlanet')) {
    giantMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: makeGiantTexture() },
        uSun: { value: new THREE.Vector3(-GIANT_POS[0], -GIANT_POS[1], -GIANT_POS[2]) },
        uRim: { value: new THREE.Color(0.45, 0.7, 1.0) },
      },
      vertexShader: GIANT_VERT,
      fragmentShader: GIANT_FRAG,
      transparent: true,
      depthWrite: false,
    });
    giant = new THREE.Mesh(new THREE.SphereGeometry(GIANT_RADIUS, 96, 64), giantMat);
    giant.position.set(GIANT_POS[0], GIANT_POS[1], GIANT_POS[2]);
    giant.rotation.z = 0.28;
    giant.frustumCulled = false;
    giant.renderOrder = -998;
    scene.add(giant);
  }

  // Sun
  const sun = buildSun(4242);
  scene.add(sun.mesh);
  const coronaTex = makeCoronaTexture();
  const corona = new THREE.Sprite(new THREE.SpriteMaterial({
    map: coronaTex, color: new THREE.Color(1.6, 1.1, 0.6), blending: THREE.AdditiveBlending,
    transparent: true, depthWrite: false,
  }));
  corona.scale.setScalar(MAP.sunRadius * 6);
  corona.renderOrder = 1;
  scene.add(corona);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: coronaTex, color: new THREE.Color(0.8, 0.3, 0.12), opacity: 0.3,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  halo.scale.setScalar(MAP.sunRadius * 14);
  halo.renderOrder = 1;
  scene.add(halo);

  // God rays: rotating radial streaks around the sun.
  let godMat = null;
  if (on('godRays')) {
    godMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: MAP.sunRadius * 10 },
        uIntensity: { value: 0.32 },
        uTint: { value: new THREE.Color(1.0, 0.62, 0.28) },
      },
      vertexShader: GOD_VERT,
      fragmentShader: GOD_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const rays = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), godMat);
    rays.frustumCulled = false;
    rays.renderOrder = 1;
    scene.add(rays);
  }

  // Lens flare: procedural glow / ring / hexagon sprites along the sun -> screen-centre axis.
  // (Built with sprites rather than Lensflare.js: its occlusion read-back copies from the MSAA composer target.)
  let flareGroup = null, flareSprites = null;
  const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3();
  const _ndc = new THREE.Vector3(), _sz = new THREE.Vector2();
  if (on('lensFlare')) {
    flareGroup = new THREE.Group();
    const texes = { glow: makeFlareTexture('glow'), ring: makeFlareTexture('ring'), hex: makeFlareTexture('hex') };
    flareSprites = FLARES.map((f) => {
      const m = new THREE.SpriteMaterial({
        map: texes[f.kind],
        color: new THREE.Color(f.tint[0], f.tint[1], f.tint[2]),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        opacity: f.a,
      });
      const s = new THREE.Sprite(m);
      s.renderOrder = 3;
      flareGroup.add(s);
      return s;
    });
    scene.add(flareGroup);
  }
  function updateFlare() {
    if (!flareGroup) return;
    _ndc.set(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
    if (_ndc.z > -1) { flareGroup.visible = false; return; }   // sun behind the camera
    _ndc.applyMatrix4(camera.projectionMatrix);
    const edge = Math.max(Math.abs(_ndc.x), Math.abs(_ndc.y));
    const fade = 1 - Math.min(1, Math.max(0, (edge - 1.0) / 0.6));
    if (fade <= 0.001) { flareGroup.visible = false; return; }
    flareGroup.visible = true;
    const e = camera.matrixWorld.elements;
    _right.set(e[0], e[1], e[2]);
    _up.set(e[4], e[5], e[6]);
    _fwd.set(-e[8], -e[9], -e[10]);
    const halfH = FLARE_DIST * Math.tan((camera.fov * Math.PI) / 360);
    const halfW = halfH * camera.aspect;
    renderer.getSize(_sz);
    const screenH = Math.max(1, _sz.y);
    for (let i = 0; i < FLARES.length; i++) {
      const f = FLARES[i];
      const s = flareSprites[i];
      const k = 1 - f.t;
      const px = _ndc.x * k, py = _ndc.y * k;
      s.position.copy(camera.position).addScaledVector(_fwd, FLARE_DIST)
        .addScaledVector(_right, px * halfW).addScaledVector(_up, py * halfH);
      s.scale.setScalar((f.px / (screenH * 0.5)) * halfH);
      s.material.opacity = f.a * fade;
    }
  }

  // Parallax dust around the camera (one Points draw, wrapping done in the shader).
  let dustMat = null;
  if (on('spaceDust')) {
    const r = rng(9001);
    const dpos = new Float32Array(DUST_COUNT * 3);
    const dsize = new Float32Array(DUST_COUNT);
    const dseed = new Float32Array(DUST_COUNT);
    for (let i = 0; i < DUST_COUNT; i++) {
      dpos[i * 3] = (r() - 0.5) * DUST_BOX;
      dpos[i * 3 + 1] = (r() - 0.5) * DUST_BOX;
      dpos[i * 3 + 2] = (r() - 0.5) * DUST_BOX;
      dsize[i] = 0.8 + r() * 1.6;
      dseed[i] = r();
    }
    const dgeo = new THREE.BufferGeometry();
    dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    dgeo.setAttribute('aSize', new THREE.BufferAttribute(dsize, 1));
    dgeo.setAttribute('aSeed', new THREE.BufferAttribute(dseed, 1));
    dustMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: camera.position },
        uBox: { value: DUST_BOX },
        uPR: { value: pr0 },
      },
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dust = new THREE.Points(dgeo, dustMat);
    dust.frustumCulled = false;
    dust.renderOrder = 5;
    scene.add(dust);
  }

  // Post-processing: MSAA render target (EffectComposer targets have no antialiasing by default).
  const rt = new THREE.WebGLRenderTarget(w * pr0, h * pr0, { type: THREE.HalfFloatType, samples: COARSE ? 0 : 4 });   // audit: MSAA off on phones
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr0);
  composer.setSize(w, h);
  const mainPass = new RenderPass(scene, camera);
  composer.addPass(mainPass);
  let bloom = null;
  if (FEATURES.bloom) {
    bloom = new UnrealBloomPass(new THREE.Vector2(COARSE ? w / 2 : w, COARSE ? h / 2 : h), QUALITY.bloomStrength, QUALITY.bloomRadius, QUALITY.bloomThreshold);   // audit: half-res bloom on phones
    composer.addPass(bloom);
  }
  let grade = null;
  if (on('grading')) {
    grade = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uSat: { value: 1.1 },   // readability pass: 1.25 -> 1.1 (neon everywhere)
        uVib: { value: 0.35 },
        uContrast: { value: 0.22 },
        uVig: { value: 0.3 },
        uAspect: { value: w / Math.max(1, h) },
        uShadowTint: { value: new THREE.Color(0.2, 0.35, 0.8) }, uHighTint: { value: new THREE.Color(1.0, 0.8, 0.55) },
        uGrain: { value: 0.018 }, uTime: { value: 0 },
      },
      vertexShader: GRADE_VERT,
      fragmentShader: GRADE_FRAG,
    });
    composer.addPass(grade);
  }
  composer.addPass(new OutputPass());

  // Layers for other modules
  const layers = { world: new THREE.Group(), fx: new THREE.Group() };
  layers.world.name = 'world';
  layers.fx.name = 'fx';
  scene.add(layers.world);
  scene.add(layers.fx);

  const palette = {
    cyan: '#5ef2e8',
    factions: FACTIONS.map((f) => f.color),
    neutral: NEUTRAL.color,
  };

  const ctx = {
    THREE,
    renderer,
    scene,
    camera,
    composer,
    bloom,
    container,
    dom: renderer.domElement,
    layers,
    palette,
    time: 0,
    render(dt) {
      const d = Math.min(0.25, Math.max(0, dt || 0));
      ctx.time += d;
      skyMat.uniforms.uTime.value = ctx.time;
      starMat.uniforms.uTime.value = ctx.time;
      sun.mat.uniforms.uTime.value = ctx.time;
      if (godMat) godMat.uniforms.uTime.value = ctx.time;
      if (dustMat) dustMat.uniforms.uTime.value = ctx.time;
      skyGroup.position.copy(camera.position);
      stars.rotation.y += d * 0.002;
      sun.mesh.rotation.y += d * 0.035;
      sun.mesh.rotation.x += d * 0.008;
      updateFlare();
      renderer.shadowMap.enabled = false;
      composer.render(d);
    },
    /** phase 1: the sky and the colour grade of a system (deterministic from the world seed) */
    setSystem(seed) {
      const P = SYSTEM_LOOKS[(seed >>> 0) % SYSTEM_LOOKS.length];
      const r = rng((seed ^ 0x51a7) >>> 0);
      skyMat.uniforms.uNebA.value.set(P.a); skyMat.uniforms.uNebB.value.set(P.b);
      skyMat.uniforms.uDeep.value.set(P.deep);
      skyMat.uniforms.uSeed.value.set(r() * 2 - 1, r() * 0.8 - 0.2, r() * 2 - 1);
      if (grade) { grade.uniforms.uShadowTint.value.set(P.shadow); grade.uniforms.uHighTint.value.set(P.high); }
      hemi.color.set(P.a).lerp(new THREE.Color(0x3b4f9a), 0.5);
      ctx.look = P;
      bakeSky();
    },
    /** surface pass (2026-12-02): render another scene (planet ground) through the same post-processing chain */
    renderOther(sc, cam, dt) {
      const d = Math.min(0.25, Math.max(0, dt || 0));
      ctx.time += d;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      mainPass.scene = sc; mainPass.camera = cam;
      const exp = renderer.toneMappingExposure;
      const bs = sc.userData && sc.userData.bloom;   // a scene may ask for its own glow (the hologram room)
      renderer.toneMappingExposure = bs && bs.exposure ? bs.exposure : 0.95;
      if (bloom) { bloom.strength = bs ? bs.strength : 0.32; bloom.threshold = bs ? bs.threshold : 0.92; }   // daylight: glow only on lamps, flames and crystals
      composer.render(d);
      if (bloom) { bloom.strength = QUALITY.bloomStrength; bloom.threshold = QUALITY.bloomThreshold; }
      renderer.toneMappingExposure = exp;
      mainPass.scene = scene; mainPass.camera = camera;
    },
    resize() {
      const nw = window.innerWidth;
      const nh = window.innerHeight;
      const pr = Math.min(window.devicePixelRatio || 1, QUALITY.pixelRatioMax);
      renderer.setPixelRatio(pr);
      renderer.setSize(nw, nh);
      composer.setPixelRatio(pr);
      composer.setSize(nw, nh);
      if (bloom) bloom.setSize(nw, nh);
      if (grade) grade.uniforms.uAspect.value = nw / Math.max(1, nh);
      camera.aspect = nw / Math.max(1, nh);
      camera.updateProjectionMatrix();
      starMat.uniforms.uPR.value = pr;
      if (dustMat) dustMat.uniforms.uPR.value = pr;
    },
  };

  // audit (performance): the nebula sky (30 noise calls per pixel) is baked once per system into a cube map;
  // the sphere is then hidden and the cube map is the scene background (stars stay live)
  const skyRT = new THREE.WebGLCubeRenderTarget(COARSE ? 512 : 1024, { type: THREE.HalfFloatType });
  const skyCam = new THREE.CubeCamera(1, SKY_RADIUS * 2, skyRT);
  const skyScene = new THREE.Scene();
  function bakeSky() {
    try {
      const parent = sky.parent;
      skyScene.add(sky); sky.visible = true; sky.position.set(0, 0, 0);
      skyCam.update(renderer, skyScene);
      if (parent) parent.add(sky);
      sky.visible = false;
      scene.background = skyRT.texture;
    } catch (e) { sky.visible = true; scene.background = null; console.warn('[sky bake]', e); }
  }
  bakeSky();
  renderer.compile(scene, camera);
  return ctx;
}
