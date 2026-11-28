// node --experimental-default-type=module tests/street-lights.mjs
// Street-light pools: the model's merged lens mesh splits into its three tall
// lamps; each gets a downward, shadowless spot light (desktop only); the
// lights are off by day and the lenses dim by day and glow at night.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { MeshoptDecoder } from '../vendor/jsm/libs/meshopt_decoder.module.js';
import { STREET_LIGHTS as S, lensClusters, addStreetLightPools, streetLightLevels } from '../scripts/street-lights.js';

// Clustering
assert.deepEqual(lensClusters([0, 10, 0, 0.5, 10, 0.2, 20, 11, 0]).length, 2);

// The real model: rebuild the lens mesh in a root group and find the lamps.
await MeshoptDecoder.ready;
const glb = fs.readFileSync(new URL('../assets/web-station/shortstop_detailed.glb', import.meta.url));
const jsonLen = glb.readUInt32LE(12), gltf = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
const bin = glb.subarray(20 + jsonLen + 8, 20 + jsonLen + 8 + glb.readUInt32LE(20 + jsonLen));
const view = i => {
  const bv = gltf.bufferViews[i], ext = bv.extensions?.EXT_meshopt_compression;
  if (!ext) return bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
  const out = new Uint8Array(ext.count * ext.byteStride);
  MeshoptDecoder.decodeGltfBuffer(out, ext.count, ext.byteStride, bin.subarray(ext.byteOffset || 0, (ext.byteOffset || 0) + ext.byteLength), ext.mode, ext.filter || 'NONE');
  return out;
};
const attr = i => {
  const a = gltf.accessors[i], bv = gltf.bufferViews[a.bufferView], raw = view(a.bufferView);
  const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const T = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
  const stride = (bv.byteStride || n * T.BYTES_PER_ELEMENT) / T.BYTES_PER_ELEMENT;
  const arr = new T(raw.buffer, raw.byteOffset + (a.byteOffset || 0), (a.count - 1) * stride + n);
  const norm = v => !a.normalized ? v : T === Int16Array ? Math.max(v / 32767, -1) : T === Uint16Array ? v / 65535 : T === Int8Array ? Math.max(v / 127, -1) : T === Uint8Array ? v / 255 : v;
  const out = new Float32Array(a.count * n);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = norm(arr[k * stride + c]);
  return out;
};
const root = new THREE.Group(); root.position.set(-37.55, -0.4, -5.33);
const lensMat = new THREE.MeshStandardMaterial({ name: S.lensMaterial, emissive: 0xffffff, emissiveIntensity: 20 });
let lensNodes = 0;
gltf.nodes.forEach(node => {
  if (node.mesh === undefined) return;
  for (const prim of gltf.meshes[node.mesh].primitives) {
    if (gltf.materials[prim.material].name !== S.lensMaterial) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(attr(prim.attributes.POSITION), 3));
    const mesh = new THREE.Mesh(g, lensMat);
    if (node.translation) mesh.position.fromArray(node.translation);
    if (node.rotation) mesh.quaternion.fromArray(node.rotation);
    if (node.scale) mesh.scale.fromArray(node.scale);
    root.add(mesh); lensNodes++;
  }
});
assert.ok(lensNodes >= 1, 'the model has the street-light lens mesh');
const pools = addStreetLightPools(root, { lights: true });
assert.equal(pools.lamps.length, 3, `three tall street lights (${pools.lamps.map(p => p.map(v => v.toFixed(1)).join(',')).join(' | ')})`);
for (const [x, y, z] of pools.lamps) assert.ok(y > 11 && y < 14, `lamp head ~12 m up (${y.toFixed(1)})`);
for (let i = 0; i < pools.lamps.length; i++) for (let j = i + 1; j < pools.lamps.length; j++) {
  const a = pools.lamps[i], b = pools.lamps[j]; assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) > 15, 'separate lamps');
}
assert.equal(pools.lights.length, 3);
for (const l of pools.lights) {
  assert.equal(l.castShadow, false, 'no shadow maps');
  assert.ok(l.target.position.y < l.position.y - 5 && Math.abs(l.target.position.x - l.position.x) < 1e-9, 'aimed straight down');
}
assert.equal(addStreetLightPools(new THREE.Group(), { lights: false }).lights.length, 0, 'no lights when asked (phones)');
assert.equal(pools.lenses[0].full, 20);

// Day: lights off, lenses nearly dark; night: full.
const day = streetLightLevels({ day: 1, golden: 0, night: 0 }), night = streetLightLevels({ day: 0, golden: 0, night: 1 }), dusk = streetLightLevels({ day: 0, golden: 1, night: 0 });
assert.equal(day.light, 0); assert.ok(day.lens < 0.1);
assert.equal(night.light, S.night); assert.equal(night.lens, 1);
assert.ok(dusk.light > 0 && dusk.light < night.light && dusk.lens > day.lens);

// The page: desktop lights only, applied from renderLighting.
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.match(html, /streetPools = addStreetLightPools\(root, \{ lights: !mobileRendering \}\)/);
assert.match(html, /streetPools\.lenses\.forEach\(e => e\.material\.emissiveIntensity = e\.full \* L\.lens\)/);
console.log(`PASS: ${pools.lamps.length} street lights found in the model's lens mesh; shadowless pools at dusk and night (desktop); lenses dimmed by day`);
