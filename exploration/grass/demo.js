import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GrassField, PALETTES, terrainHeight } from './GrassField.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor('#7c8270');
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 100);
camera.position.set(2.8, 10, 15.5);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.maxPolarAngle = 1.35;
controls.minDistance = 4;
controls.maxDistance = 28;
controls.update();

const grass = new GrassField();
scene.add(grass);

// the pusher: a cube standing in for a character, tractor, animal...
const cube = new THREE.Mesh(
  new THREE.BoxGeometry(1, 1, 1),
  [0x34474f, 0x2b3b43, 0xb9bcb4, 0x22302f, 0x3d535c, 0x2b3b43].map((c) => new THREE.MeshBasicMaterial({ color: c })),
);
scene.add(cube);
const placeCube = (x, z) => {
  cube.position.set(x, terrainHeight(x, z) + 0.55, z);
  grass.uniforms.uPusher.value.copy(cube.position);
  grass.trample(x, z, 0.75);
};
placeCube(-2.4, -2);

// ---- tools ----
let tool = 'orbit', radius = 0.9, flow = 0.6, down = false, paused = false;
const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
let hasHit = false;

function pick(e) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  hasHit = !!raycaster.ray.intersectPlane(plane, hit);
  if (hasHit) grass.uniforms.uCursor.value.set(hit.x, hit.z);
}
const el = renderer.domElement;
el.addEventListener('pointerdown', (e) => { if (e.button === 0) { down = true; pick(e); } });
el.addEventListener('pointermove', pick);
addEventListener('pointerup', () => (down = false));

const $ = (id) => document.getElementById(id);
document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => {
  tool = b.dataset.tool;
  controls.enabled = tool === 'orbit';
  document.querySelectorAll('[data-tool]').forEach((o) => o.setAttribute('aria-pressed', o === b));
}));

const bind = (id, apply, event = 'input') => {
  const input = $(id), out = document.querySelector(`output[for="${id}"]`);
  const run = () => { if (out) out.textContent = Number(input.value).toFixed(input.step >= 1 ? 0 : 2); apply(Number(input.value)); };
  input.addEventListener(event, run);
  if (out) { input.addEventListener('input', () => (out.textContent = Number(input.value).toFixed(input.step >= 1 ? 0 : 2))); out.textContent = Number(input.value).toFixed(input.step >= 1 ? 0 : 2); }
};
bind('density', (v) => (grass.uniforms.uDensity.value = v));
bind('bunchRange', (v) => grass.scatter({ bunchRange: v }), 'change');
bind('bunchScale', (v) => grass.scatter({ bunchScale: v }), 'change');
bind('flowerMix', (v) => grass.scatter({ flowerMix: v }), 'change');
bind('chaos', (v) => (grass.uniforms.uChaos.value = v));
bind('speed', (v) => (grass.windSpeed = v));
bind('strength', (v) => (grass.uniforms.uWindStrength.value = v));
bind('noise', (v) => (grass.uniforms.uWindScale.value = v));
bind('direction', (v) => grass.setWindDirection(v));
bind('push', (v) => (grass.uniforms.uPush.value = v));
bind('reach', (v) => (grass.uniforms.uPushRadius.value = v));
bind('brush', (v) => (radius = v));
bind('flow', (v) => (flow = v));
$('seed').addEventListener('change', (e) => grass.scatter({ seed: Number(e.target.value) || 0 }));
$('randomize').addEventListener('click', () => { const s = Math.floor(Math.random() * 10000); $('seed').value = s; grass.scatter({ seed: s }); });
$('clear').addEventListener('click', () => grass.fill(1));
$('pause').addEventListener('click', (e) => { paused = !paused; e.target.textContent = paused ? 'Play' : 'Pause'; });
for (const [name, p] of Object.entries(PALETTES)) {
  const b = document.createElement('button');
  b.title = b.ariaLabel = name;
  b.style.background = `linear-gradient(160deg, ${p.tip}, ${p.mid} 55%, ${p.deep})`;
  b.addEventListener('click', () => grass.setPalette(name));
  $('palettes').append(b);
}
grass.setWindDirection(Number($('direction').value));

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  grass.uniforms.uBrush.value = hasHit && ['paint', 'erase', 'smooth'].includes(tool) ? radius : 0;
  if (down && hasHit) {
    if (tool === 'cube') placeCube(THREE.MathUtils.clamp(hit.x, -5.5, 5.5), THREE.MathUtils.clamp(hit.z, -5.5, 5.5));
    else if (tool !== 'orbit') grass.brush(hit.x, hit.z, radius, flow * dt * 30, tool);
  }
  grass.trample(cube.position.x, cube.position.z, 0.75);
  const windWas = grass.windSpeed;
  if (paused) grass.windSpeed = 0;
  grass.update(dt);
  grass.windSpeed = windWas;
  controls.update();
  renderer.render(scene, camera);
});
