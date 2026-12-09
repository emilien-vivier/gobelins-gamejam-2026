// Painterly grass for three.js: instanced clump cards, gusting wind,
// paintable density, a pusher object and a trail that grows back.
import * as THREE from 'three';

export const PALETTES = {
  meadow: { deep:'#3f5227', mid:'#6f8436', light:'#a4ad49', tip:'#cdc968', soil:'#6e5a38', petal:'#eef0f2' },
  spring: { deep:'#335a30', mid:'#5c8f3c', light:'#93bb4c', tip:'#d2dc76', soil:'#6a5236', petal:'#ffe3ea' },
  golden: { deep:'#6a5424', mid:'#a58a34', light:'#cfae48', tip:'#ecd27a', soil:'#7a5a36', petal:'#fff3d6' },
  autumn: { deep:'#58331f', mid:'#94522a', light:'#bd7c34', tip:'#e0ad55', soil:'#5c4030', petal:'#f3e2c8' },
  dusk:   { deep:'#243c3c', mid:'#3f6458', light:'#648a68', tip:'#9fb58a', soil:'#463c38', petal:'#cfd6ff' },
};

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function terrainHeight(x, z) {
  return 0.16 * Math.sin(x * 0.55 + 1.3) * Math.cos(z * 0.47) + 0.07 * Math.sin(x * 1.3 + z * 0.9);
}

// ---- brush-stroke atlas, painted at runtime --------------------------------
// 2x2 cells: 0 short tuft, 1 tall tuft, 2 flowers, 3 broad leaves.
// R = painted value, G = petal mask, A = coverage.
export function createClumpAtlas(seed = 7, cell = 256) {
  const rand = mulberry32(seed);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = cell * 2;
  const g = canvas.getContext('2d');

  const stroke = (x0, y0, x1, y1, width, bend, value) => {
    const mx = (x0 + x1) / 2 + bend, my = (y0 + y1) / 2;
    const v = Math.round(value * 255);
    g.fillStyle = `rgb(${v},0,0)`;
    g.beginPath();
    g.moveTo(x0 - width / 2, y0);
    g.quadraticCurveTo(mx - width * 0.55, my, x1, y1);
    g.quadraticCurveTo(mx + width * 0.55, my, x0 + width / 2, y0);
    g.fill();
  };

  const tuft = (ox, oy, count, minH, maxH, width, spread) => {
    for (let i = 0; i < count; i++) {
      const u = rand() - 0.5;
      const x = ox + cell * (0.5 + u * 0.55);
      const base = oy + cell * (0.97 - rand() * 0.08);
      const h = cell * (minH + rand() * (maxH - minH)) * (1 - Math.abs(u) * 0.5);
      const lean = u * cell * spread + (rand() - 0.5) * cell * 0.5;
      const tx = Math.min(ox + cell - 6, Math.max(ox + 6, x + lean));
      stroke(x, base, tx, base - h, cell * width * (0.6 + rand() * 0.8),
             (rand() - 0.5) * cell * 0.42, 0.25 + 0.75 * (i / count) * (0.6 + rand() * 0.4));
    }
  };

  tuft(0, 0, 70, 0.24, 0.72, 0.040, 0.75);
  tuft(cell, 0, 46, 0.35, 0.92, 0.032, 0.65);

  // flowers: thin stems with dabbed petals
  tuft(0, cell, 14, 0.25, 0.50, 0.045, 0.5);
  for (let i = 0; i < 9; i++) {
    const x = cell * (0.16 + rand() * 0.68), y = cell + cell * (0.18 + rand() * 0.48);
    stroke(cell * 0.5 + (x - cell * 0.5) * 0.4, cell * 1.95, x, y, cell * 0.016, (rand() - 0.5) * 20, 0.4);
    const r = cell * (0.022 + rand() * 0.018);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2 + rand();
      g.fillStyle = `rgb(${200 + Math.floor(rand() * 55)},255,0)`;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.6, r, r * 0.6, a, 0, Math.PI * 2);
      g.fill();
    }
  }

  tuft(cell, cell, 56, 0.16, 0.52, 0.072, 1.0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

// ---- shaders ----------------------------------------------------------------
const COMMON = /* glsl */`
precision highp float;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ return noise(p) * 0.55 + noise(p * 2.17) * 0.3 + noise(p * 4.6) * 0.15; }
uniform vec3 uDeep, uMid, uLight, uTip, uSoil, uPetal;
// shared by ground and blades so the clumps melt into the soil layer
vec3 meadowColor(vec2 xz, float t){
  float broad = fbm(xz * 0.42);
  float patchy = fbm(xz * 1.25 + 17.0);
  vec3 c = mix(uDeep, uMid, smoothstep(0.0, 0.55, t));
  c = mix(c, uLight, smoothstep(0.4, 0.85, t) * (0.35 + 0.65 * smoothstep(0.3, 0.7, broad)));
  c = mix(c, uTip, smoothstep(0.6, 1.0, t) * smoothstep(0.42, 0.72, patchy));
  c = mix(c, uTip * vec3(1.02, 0.94, 0.8), smoothstep(0.56, 0.74, fbm(xz * 0.8 + 41.0)) * 0.55);
  return c * (0.86 + 0.3 * broad);
}
`;

const BLADE_VERT = /* glsl */`
in vec3 position;
in vec2 uv;
in vec4 aRoot;   // xyz root, w size
in vec4 aRand;   // threshold, type, phase, lean
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform vec3 cameraPosition;
uniform sampler2D uMask;
uniform float uSize, uDensity, uTime, uWindStrength, uWindScale, uPushRadius, uPush, uChaos;
uniform vec2 uWindDir;
uniform vec3 uPusher;
out vec2 vUv;
out vec2 vXZ;
out float vH, vGust, vRand, vType, vCrush;
${COMMON}
void main(){
  vec3 root = aRoot.xyz;
  vec4 mask = textureLod(uMask, root.xz / uSize + 0.5, 0.0);
  float grow = smoothstep(aRand.x - 0.08, aRand.x + 0.08, mask.r * uDensity * 1.16 - 0.08);
  float h = uv.y;
  float crush = mask.g;

  // camera-facing card whose up axis tips partly with the view
  vec3 toCam = normalize(cameraPosition - root);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
  vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), cross(toCam, right), 0.45));
  float size = aRoot.w * grow * (1.0 + uChaos * (fract(aRand.z * 7.31) - 0.4) * 0.7);
  // random roll around the root, mirrored half the time, plus a droopy curl
  float roll = aRand.w * uChaos * 1.5;
  float mirror = fract(aRand.z * 13.7) < 0.5 ? -1.0 : 1.0;
  vec2 card = mat2(cos(roll), -sin(roll), sin(roll), cos(roll)) * vec2(position.x * mirror, position.y);
  vec3 p = root + right * card.x * size + up * (card.y * size * (1.0 - 0.85 * crush));
  p += right * aRand.w * h * h * size * 0.5;
  p += vec3(toCam.x, 0.0, toCam.z) * (fract(aRand.z * 3.17) - 0.5) * h * size * uChaos;

  // wind: large gusts travelling downwind, plus a fast per-clump flutter
  vec2 side = vec2(-uWindDir.y, uWindDir.x);
  vec2 q = vec2(dot(root.xz, uWindDir), dot(root.xz, side) * 1.7) * uWindScale;
  float gust = smoothstep(0.25, 0.8, fbm(q - vec2(uTime * 1.1, 0.0)));
  float sway = sin(uTime * 2.3 + aRand.z * 6.283 + q.x * 3.0);
  float flutter = sin(uTime * 7.0 + aRand.z * 40.0 + position.x * 5.0) * 0.12;
  float amount = uWindStrength * (gust * 0.85 + sway * 0.14 + flutter * (0.3 + gust));
  float bend = h * h * size;
  p.xz += (uWindDir * amount + side * flutter * uWindStrength * 0.35) * bend * 0.75;
  p.y  -= amount * amount * bend * 0.22;

  // pusher (uPush > 0 parts the grass, < 0 draws it in)
  vec2 away = root.xz - uPusher.xz;
  float d = length(away);
  float f = 1.0 - smoothstep(uPushRadius * 0.35, uPushRadius, d);
  p.xz += away / max(d, 0.001) * f * uPush * h * size * 0.9;
  p.y  -= f * abs(uPush) * h * size * 0.45;

  vUv = (uv + vec2(mod(aRand.y, 2.0), 1.0 - floor(aRand.y / 2.0))) * 0.5;
  vXZ = root.xz;
  vH = h; vGust = gust * uWindStrength; vRand = aRand.z; vType = aRand.y; vCrush = crush;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}
`;

const BLADE_FRAG = /* glsl */`
precision highp float;
in vec2 vUv;
in vec2 vXZ;
in float vH, vGust, vRand, vType, vCrush;
uniform sampler2D uAtlas;
uniform float uTime;
uniform vec2 uWindDir;
out vec4 outColor;
${COMMON}
void main(){
  vec4 tex = texture(uAtlas, vUv);
  // keep coverage when mipmaps thin the strokes out
  vec2 px = vUv * vec2(textureSize(uAtlas, 0));
  float lod = max(0.0, 0.5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))));
  float alpha = tex.a * (1.0 + lod * 0.28);
  if (alpha < 0.42) discard;
  // textures are not premultiplied, so recover edge texels
  float value = tex.r;
  float petal = smoothstep(0.4, 0.7, tex.g);
  float t = clamp(vH * 0.85 + value * 0.5 - 0.12 + (vRand - 0.5) * 0.28, 0.0, 1.0);
  vec3 c = meadowColor(vXZ, t);
  if (vType > 2.5) c = mix(c, uMid * 1.08, 0.3);
  c *= 1.0 + (fract(vRand * 91.7) - 0.5) * 0.24;
  c = mix(c, uPetal * (0.82 + 0.2 * value), petal);
  // gust sheen and slow cloud shadows
  c += uTip * smoothstep(0.35, 1.0, vGust) * vH * vH * 0.22;
  c *= 0.84 + 0.24 * smoothstep(0.3, 0.7, noise(vXZ * 0.22 - uWindDir * uTime * 0.12));
  c *= 1.0 - 0.18 * vCrush;
  outColor = vec4(c, smoothstep(0.42, 0.6, alpha));
}
`;

const GROUND_VERT = /* glsl */`
precision highp float;
in vec3 position;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec2 vXZ;
void main(){ vXZ = position.xz; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }
`;

const GROUND_FRAG = /* glsl */`
precision highp float;
in vec2 vXZ;
uniform sampler2D uMask;
uniform float uSize, uTime, uBrush;
uniform vec2 uWindDir, uCursor;
out vec4 outColor;
${COMMON}
void main(){
  vec4 mask = texture(uMask, vXZ / uSize + 0.5);
  // ragged outline
  vec2 e = abs(vXZ) / (uSize * 0.5);
  if (max(e.x, e.y) + (fbm(vXZ * 1.8) - 0.5) * 0.16 > 0.99) discard;
  // stretched noise reads as brush dabs
  float dab = fbm(vec2(vXZ.x * 7.0 + noise(vXZ * 2.0) * 3.0, vXZ.y * 3.0));
  vec3 grass = meadowColor(vXZ, 0.12 + dab * 0.7);
  vec3 soil = uSoil * (0.8 + 0.4 * dab);
  float cover = smoothstep(0.08, 0.5, mask.r + (fbm(vXZ * 3.0) - 0.5) * 0.35);
  vec3 c = mix(soil, grass, cover * (1.0 - 0.75 * mask.g));
  c *= 0.84 + 0.24 * smoothstep(0.3, 0.7, noise(vXZ * 0.22 - uWindDir * uTime * 0.12));
  if (uBrush > 0.0) c = mix(c, vec3(1.0, 0.98, 0.75), (1.0 - smoothstep(0.0, 0.05, abs(length(vXZ - uCursor) - uBrush))) * 0.8);
  outColor = vec4(c, 1.0);
}
`;

// ---- the system -------------------------------------------------------------
export class GrassField extends THREE.Group {
  constructor(options = {}) {
    super();
    this.params = {
      size: 12, perSquareMetre: 48, bunchRange: 0.5, bunchScale: 0.35,
      flowerMix: 0.5, bladeSize: 0.56, seed: 500, maskResolution: 128,
      ...options,
    };
    const res = this.params.maskResolution;
    this.maskData = new Uint8Array(res * res * 4);
    for (let i = 0; i < res * res; i++) { this.maskData[i * 4] = 255; this.maskData[i * 4 + 3] = 255; }
    this.density = new Float32Array(res * res).fill(1);
    this.trail = new Float32Array(res * res);
    this.mask = new THREE.DataTexture(this.maskData, res, res);
    this.mask.magFilter = this.mask.minFilter = THREE.LinearFilter;
    this.mask.needsUpdate = true;

    const u = (v) => ({ value: v });
    this.uniforms = {
      uAtlas: u(options.atlas || createClumpAtlas()), uMask: u(this.mask),
      uSize: u(this.params.size), uDensity: u(1), uTime: u(0),
      uWindStrength: u(0.8), uWindScale: u(0.5), uWindDir: u(new THREE.Vector2(1, 0)),
      uPusher: u(new THREE.Vector3(999, 0, 999)), uPushRadius: u(1.2), uPush: u(0.8), uChaos: u(0.7),
      uCursor: u(new THREE.Vector2()), uBrush: u(0),
      uDeep: u(new THREE.Vector3()), uMid: u(new THREE.Vector3()), uLight: u(new THREE.Vector3()),
      uTip: u(new THREE.Vector3()), uSoil: u(new THREE.Vector3()), uPetal: u(new THREE.Vector3()),
    };
    this.windSpeed = 1.9;
    this.setPalette('meadow');

    this.bladeMaterial = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: this.uniforms,
      vertexShader: BLADE_VERT, fragmentShader: BLADE_FRAG,
      side: THREE.DoubleSide, alphaToCoverage: true,
    });
    this.groundMaterial = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: this.uniforms,
      vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, side: THREE.DoubleSide,
    });
    this.add(new THREE.Mesh(this.#groundGeometry(), this.groundMaterial));
    this.scatter();
  }

  // colours go straight to the shader as sRGB, bypassing colour management
  setPalette(name) {
    const p = typeof name === 'string' ? PALETTES[name] : name;
    for (const [key, hex] of Object.entries(p)) {
      const n = parseInt(hex.slice(1), 16);
      this.uniforms['u' + key[0].toUpperCase() + key.slice(1)].value
        .set((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
    }
  }

  /** Wind direction in degrees, 0 = +X. */
  setWindDirection(deg) {
    const a = (deg * Math.PI) / 180;
    this.uniforms.uWindDir.value.set(Math.cos(a), Math.sin(a));
  }

  #groundGeometry() {
    const n = 64, size = this.params.size;
    const pos = new Float32Array((n + 1) ** 2 * 3), index = [];
    for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = (i / n - 0.5) * size, z = (j / n - 0.5) * size;
      pos[k++] = x; pos[k++] = terrainHeight(x, z); pos[k++] = z;
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + n + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(index);
    return geo;
  }

  /** Rebuild placement. Call after changing seed, bunching or flower mix. */
  scatter(changes = {}) {
    Object.assign(this.params, changes);
    const { size, perSquareMetre, bunchRange, bunchScale, flowerMix, bladeSize, seed } = this.params;
    const rand = mulberry32(seed);
    const count = Math.round(size * size * perSquareMetre);
    const cells = Math.ceil(Math.sqrt(count));
    const cellSize = size / cells;
    // bunch centres on a jittered grid; clumps are pulled towards the nearest
    const bunch = 0.5 + bunchScale * 2.2;
    const bn = Math.ceil(size / bunch) + 2;
    const centres = Array.from({ length: bn * bn }, (_, k) => ({
      x: -size / 2 + ((k % bn) - 0.5 + rand()) * bunch,
      z: -size / 2 + (Math.floor(k / bn) - 0.5 + rand()) * bunch,
      height: 0.65 + rand() * 0.75,
      flowers: rand() < flowerMix * 0.55,
      leafy: rand() < 0.2,
    }));

    const roots = new Float32Array(count * 4), rnd = new Float32Array(count * 4);
    let n = 0;
    for (let i = 0; i < count; i++) {
      let x = -size / 2 + ((i % cells) + rand()) * cellSize;
      let z = -size / 2 + (Math.floor(i / cells) + rand()) * cellSize;
      if (z > size / 2) continue;
      const gx = Math.floor((x + size / 2) / bunch), gz = Math.floor((z + size / 2) / bunch);
      let best = null, bd = Infinity;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const c = centres[(gz + dz) * bn + gx + dx];
        if (!c) continue;
        const d = Math.hypot(c.x - x, c.z - z);
        if (d < bd) { bd = d; best = c; }
      }
      const closeness = 1 - smooth(0, bunch * 0.7, bd);
      x += (best.x - x) * bunchRange * 0.45;
      z += (best.z - z) * bunchRange * 0.45;
      const edge = Math.max(Math.abs(x), Math.abs(z)) / (size / 2);
      if (edge > 0.95 + rand() * 0.05) continue;

      let type = rand() < 0.3 ? 1 : 0;
      if (best.leafy && rand() < 0.6) type = 3;
      if (best.flowers && closeness > 0.2 && rand() < flowerMix * 0.32) type = 2;
      else if (rand() < flowerMix * 0.012) type = 2;

      const tall = 1 + (best.height * (0.5 + closeness) - 1) * bunchRange;
      roots.set([x, terrainHeight(x, z) - 0.02, z,
                 bladeSize * tall * (0.7 + rand() * 0.6) * (type === 2 ? 0.95 : 1)], n * 4);
      rnd.set([rand(), type, rand(), (rand() - 0.5) * 1.2], n * 4);
      n++;
    }

    // one card, 4 vertical segments so it can bend
    const seg = 4, pos = [], uv = [], index = [];
    for (let j = 0; j <= seg; j++) for (let i = 0; i <= 1; i++) {
      pos.push(i - 0.5, j / seg, 0); uv.push(i, j / seg);
    }
    for (let j = 0; j < seg; j++) { const a = j * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    geo.setIndex(index);
    geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(roots.subarray(0, n * 4), 4));
    geo.setAttribute('aRand', new THREE.InstancedBufferAttribute(rnd.subarray(0, n * 4), 4));
    geo.instanceCount = n;

    if (this.blades) { this.blades.geometry.dispose(); this.blades.geometry = geo; }
    else {
      this.blades = new THREE.Mesh(geo, this.bladeMaterial);
      this.blades.frustumCulled = false; // positions live in instance data
      this.add(this.blades);
    }
    this.instanceCount = n;
  }

  /** mode: 'paint' | 'erase' | 'smooth'. x/z in field space, flow 0..1. */
  brush(x, z, radius, flow, mode) {
    const res = this.params.maskResolution, size = this.params.size;
    const cx = (x / size + 0.5) * res, cz = (z / size + 0.5) * res, r = (radius / size) * res;
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(res - 1, cz + r); j++)
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(res - 1, cx + r); i++) {
        const w = (1 - smooth(0.4, 1, Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / r)) * flow;
        if (w <= 0) continue;
        const k = j * res + i;
        let v = this.density[k];
        if (mode === 'paint') v += w * 0.25;
        else if (mode === 'erase') v -= w * 0.25;
        else {
          const at = (a, b) => this.density[Math.min(res - 1, Math.max(0, b)) * res + Math.min(res - 1, Math.max(0, a))];
          v += ((at(i - 2, j) + at(i + 2, j) + at(i, j - 2) + at(i, j + 2)) / 4 - v) * w;
        }
        this.density[k] = Math.min(1, Math.max(0, v));
        this.maskData[k * 4] = this.density[k] * 255;
      }
    this.mask.needsUpdate = true;
  }

  fill(value = 1) {
    this.density.fill(value);
    this.trail.fill(0);
    for (let k = 0; k < this.density.length; k++) { this.maskData[k * 4] = value * 255; this.maskData[k * 4 + 1] = 0; }
    this.mask.needsUpdate = true;
  }

  /** Flatten a trail under a character or object; it recovers in update(). */
  trample(x, z, radius = 0.45) {
    const res = this.params.maskResolution, size = this.params.size;
    const cx = (x / size + 0.5) * res, cz = (z / size + 0.5) * res, r = (radius / size) * res;
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(res - 1, cz + r); j++)
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(res - 1, cx + r); i++) {
        const w = 1 - smooth(0.5, 1, Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / r);
        const k = j * res + i;
        this.trail[k] = Math.max(this.trail[k], w);
      }
  }

  update(dt) {
    this.uniforms.uTime.value += dt * this.windSpeed;
    let dirty = false;
    for (let k = 0; k < this.trail.length; k++) {
      if (this.trail[k] <= 0 && this.maskData[k * 4 + 1] === 0) continue;
      this.trail[k] = Math.max(0, this.trail[k] - dt * 0.22);
      this.maskData[k * 4 + 1] = this.trail[k] * 255;
      dirty = true;
    }
    if (dirty) this.mask.needsUpdate = true;
  }
}
