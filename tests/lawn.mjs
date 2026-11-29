// node --experimental-default-type=module tests/lawn.mjs
// Lawn finish: only the model's lawn palette cell gets the procedural turf
// (patches, clumps, tufts and blades in world metres); the lot concrete, the
// shrub cell and the ground's other colours keep their own look. Checked
// against the real shortstop_detailed.glb.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { MeshoptDecoder } from '../vendor/jsm/libs/meshopt_decoder.module.js';
import { LAWN, FOLIAGE, patchLawnMaterial, applyLawn } from '../scripts/lawn.js';
import { PAVEMENT } from '../scripts/pavement.js';

const inLawn = u => u > LAWN.cellMin && u < LAWN.cellMax;

// --- the real model: which palette cells the ground material uses ------------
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
const area = {}; // palette u (3 dp) -> m2 of upward-facing ground
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
for (const node of gltf.nodes) {
  if (node.mesh === undefined) continue;
  const s = node.scale || [1, 1, 1];
  for (const prim of gltf.meshes[node.mesh].primitives) {
    if (gltf.materials[prim.material].name !== LAWN.material) continue;
    const uv = attr(prim.attributes.TEXCOORD_0), pos = attr(prim.attributes.POSITION);
    const idx = prim.indices !== undefined ? attr(prim.indices) : null, tris = idx ? idx.length / 3 : pos.length / 9;
    for (let t = 0; t < tris; t++) {
      const [a, b, c] = [0, 1, 2].map(k => idx ? idx[3 * t + k] : 3 * t + k);
      A.set(pos[3 * a] * s[0], pos[3 * a + 1] * s[1], pos[3 * a + 2] * s[2]);
      B.set(pos[3 * b] * s[0], pos[3 * b + 1] * s[1], pos[3 * b + 2] * s[2]).sub(A);
      C.set(pos[3 * c] * s[0], pos[3 * c + 1] * s[1], pos[3 * c + 2] * s[2]).sub(A);
      const n = B.cross(C), m2 = n.length() / 2;
      if (m2 > 0 && Math.abs(n.y) > 1.6 * m2) { const u = uv[2 * a].toFixed(3); area[u] = (area[u] || 0) + m2; }
    }
  }
}
const lawnArea = Object.entries(area).filter(([u]) => inLawn(+u)).reduce((s, [, m2]) => s + m2, 0);
assert.ok(lawnArea > 50000, `the lawn cell covers the model's grass (${lawnArea.toFixed(0)} m2)`);
assert.ok(!inLawn(PAVEMENT.lotCell), 'lot concrete is not lawn');
assert.ok(!inLawn(0.715) && !inLawn(0.699), 'shrub foliage and the grey cell next to the lawn keep their colours');
assert.ok(inLawn(0.707), 'scripts/north-yard.js lawns (u = 0.707) get the finish too');
const others = Object.keys(area).filter(u => inLawn(+u));
assert.deepEqual(others, ['0.707'], 'exactly one palette cell is lawn');
// The trees' foliage: instanced blobs of the ground material in the 0.715 cell.
{
  const inFoliage = u => u > FOLIAGE.cellMin && u < FOLIAGE.cellMax;
  assert.ok(FOLIAGE.cellMin >= LAWN.cellMax, 'lawn and foliage cells do not overlap');
  let blobs = 0;
  for (const node of gltf.nodes) {
    const inst = node.extensions?.EXT_mesh_gpu_instancing;
    if (node.mesh === undefined || !inst) continue;
    for (const prim of gltf.meshes[node.mesh].primitives) {
      if (gltf.materials[prim.material].name !== LAWN.material) continue;
      const uv = attr(prim.attributes.TEXCOORD_0);
      if (inFoliage(uv[0]) && inFoliage(uv[uv.length - 2])) blobs += gltf.accessors[inst.attributes.TRANSLATION].count;
    }
  }
  assert.ok(blobs >= 20, `foliage blobs found (${blobs})`);
  assert.ok(!inFoliage(PAVEMENT.lotCell) && !inFoliage(0.707), 'concrete and lawn are not foliage');
}

// --- the material patch -----------------------------------------------------------
{
  const map = new THREE.Texture();
  const m = new THREE.MeshStandardMaterial({ name: LAWN.material, map });
  assert.equal(patchLawnMaterial(m), true);
  assert.equal(patchLawnMaterial(m), false, 'patching twice is a no-op');
  const sh = {
    uniforms: {},
    vertexShader: '#include <common>\nvoid main(){\n#include <begin_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main(){\n#include <map_fragment>\n}'
  };
  m.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /vLawnW = \(modelMatrix \* lw\)\.xyz/, 'world position for the turf');
  assert.match(sh.fragmentShader, /#include <map_fragment>\s*#ifdef USE_MAP/, 'turf follows the palette colour');
  assert.match(sh.fragmentShader, /vMapUv\.x > lnCellMin && vMapUv\.x < lnCellMax/, 'only the lawn cell changes');
  assert.ok(sh.fragmentShader.indexOf('fwidth') < sh.fragmentShader.indexOf('if (vMapUv.x'), 'derivatives taken outside the branch');
  assert.ok(!/texture2D\(|texture\(/.test(sh.fragmentShader.split('#include <map_fragment>')[1]), 'nothing sampled from a texture: no repeat');
  assert.equal(sh.uniforms.lnCellMin.value, LAWN.cellMin); assert.equal(sh.uniforms.lnBlade.value, LAWN.blade);
  assert.match(m.customProgramCacheKey(), /lawn/);
  // foliage: matt, bumped normal and darker undersides, after the right chunks
  const full = {
    uniforms: {}, vertexShader: '#include <common>\nvoid main(){\n#include <begin_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main(){\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_begin>\n#include <normal_fragment_maps>\n}'
  };
  m.onBeforeCompile(full);
  const f = full.fragmentShader;
  assert.ok(f.indexOf('roughnessFactor = fgRough') > f.indexOf('#include <roughnessmap_fragment>'), 'matt foliage after the palette roughness');
  assert.ok(f.indexOf('lnPerturb(-vViewPosition') > f.indexOf('#include <normal_fragment_maps>'), 'bumped after the normal is set');
  assert.ok(f.indexOf('float fgOn = 0.0') < f.indexOf('if (fgOn > 0.5) roughnessFactor'), 'foliage flag declared first');
  assert.equal(full.uniforms.fgRough.value, FOLIAGE.roughness); assert.ok(FOLIAGE.roughness > 0.8);
  // the dry tint is a straw colour darker than white and warmer than the grass
  const [r, g, b] = LAWN.dry; assert.ok(r > b && g > b && r < 1);
}
// Grass is drawn a few depth steps nearer than ground lying on it (no flicker), and only the grass cell.
{
  const m = new THREE.MeshStandardMaterial({ name: LAWN.material, map: new THREE.Texture() });
  patchLawnMaterial(m);
  const sh = { uniforms: {}, vertexShader: '#include <common>\nvoid main(){\n#include <begin_vertex>\n#include <project_vertex>\n}', fragmentShader: '#include <common>\nvoid main(){\n#include <map_fragment>\n}' };
  m.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /if \(vMapUv\.x > lnCellMin && vMapUv\.x < lnCellMax\) gl_Position\.z -= lnDepthBias \* gl_Position\.w;/);
  assert.ok(sh.vertexShader.indexOf('lnDepthBias * gl_Position.w') > sh.vertexShader.indexOf('#include <project_vertex>'), 'bias after projection');
  assert.equal(sh.uniforms.lnDepthBias.value, LAWN.depthBias);
  assert.ok(LAWN.depthBias > 8 * 2 / 2 ** 24 && LAWN.depthBias < 1e-5, 'a few tens of 24-bit depth steps');
}
// The page lifts the near plane with the camera's height (depth precision in the high views).
{
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /const wantNear = window\.__debugNear \?\? THREE\.MathUtils\.clamp\(\(camera\.position\.y - 6\) \* 0\.06, 0\.1, 2\);/);
}
// applyLawn finds the ground material once, ignores others and map-less copies.
{
  const root = new THREE.Group(), map = new THREE.Texture();
  const ground = new THREE.MeshStandardMaterial({ name: LAWN.material, map });
  root.add(new THREE.Mesh(new THREE.BufferGeometry(), ground), new THREE.Mesh(new THREE.BufferGeometry(), ground));
  root.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ name: 'SS Walk concrete', map })));
  root.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ name: LAWN.material })));
  assert.equal(applyLawn(root), 1);
  assert.equal(ground.userData.lawn, true);
}
// The page applies it after the pavement pass (which splits the lot out of the
// same mesh), inside its own try/catch.
{
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const pv = html.indexOf('applyPavement(root'), ln = html.indexOf('applyLawn(root)');
  assert.ok(pv > 0 && ln > pv, 'lawn after pavement');
  assert.match(html, /try \{ console\.info\(`Lawn finish on \$\{applyLawn\(root\)\}/);
}
console.log(`PASS: lawn finish on the lawn cell only (${lawnArea.toFixed(0)} m2 of the real model), world-metre turf with no texture repeat; matt, bumped leaf clumps on the tree foliage`);
