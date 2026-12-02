// Standalone preview of render/scene.js: placeholder planets to judge lighting, orbit controls to inspect.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createScene } from '../src/render/scene.js';

const container = document.getElementById('viewport');
const ctx = createScene(container);
const { camera, layers, dom } = ctx;

camera.position.set(0, 380, 760);
camera.lookAt(0, 0, 0);

const controls = new OrbitControls(camera, dom);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.update();

const placeholders = [
  { r: 150, color: '#2f8f6f', size: 14 },
  { r: 300, color: '#8a4fd1', size: 20 },
  { r: 500, color: '#d9893d', size: 26 },
];
for (let i = 0; i < placeholders.length; i++) {
  const p = placeholders[i];
  const geo = new THREE.IcosahedronGeometry(p.size, 3);
  const mat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.75, metalness: 0.05, flatShading: true });
  const mesh = new THREE.Mesh(geo, mat);
  const a = i * 2.1;
  mesh.position.set(Math.cos(a) * p.r, 0, Math.sin(a) * p.r);
  layers.world.add(mesh);
}

window.addEventListener('resize', () => ctx.resize());

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  controls.update();
  ctx.render(dt);
}
requestAnimationFrame(frame);
