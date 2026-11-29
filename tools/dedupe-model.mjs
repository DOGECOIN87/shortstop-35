// node tools/dedupe-model.mjs
// Finds the triangles the Blender export lists twice (see scripts/model-dedupe.js)
// and writes their numbers to scripts/model-duplicates.js, which the page
// applies after loading the model. Run it again whenever the .glb changes;
// tests/model-dedupe.mjs fails until the list matches the file.
import fs from 'node:fs';
import { readGlb } from './glb.mjs';
import * as THREE from '../vendor/three.module.js';
import { coveredTriangles, coveredFromAbove, buriedUnder, toRuns, DEDUPE } from '../scripts/model-dedupe.js';
import { LAWN } from '../scripts/lawn.js';
import { PAVEMENT } from '../scripts/pavement.js';

export const MODEL = 'assets/web-station/shortstop_detailed.glb';

// { drop, faces }: per 'mesh/primitive' key, runs of [first, count]; plus a summary.
export async function findDuplicates(file = new URL(`../${MODEL}`, import.meta.url)) {
  const { gltf, attr, sha256, bytes } = await readGlb(file);
  const prims = [];
  for (const node of gltf.nodes) {
    // instanced props (trees, stops) and the flag (re-meshed by the page) are left alone
    if (node.mesh === undefined || node.extensions?.EXT_mesh_gpu_instancing) continue;
    const s = node.scale || [1, 1, 1], q = node.rotation || [0, 0, 0, 1], car = /^Car at /.test(node.name || '');
    const world = new THREE.Matrix4().compose(new THREE.Vector3(...(node.translation || [0, 0, 0])), new THREE.Quaternion(...q), new THREE.Vector3(...s));
    gltf.meshes[node.mesh].primitives.forEach((prim, p) => {
      const mat = gltf.materials[prim.material] || {};
      if (/flag/i.test(mat.name || '')) return;
      const raw = attr(prim.attributes.POSITION), xyz = Float32Array.from(raw);
      for (let i = 0; i < xyz.length; i += 3) { xyz[i] *= s[0]; xyz[i + 1] *= s[1]; xyz[i + 2] *= s[2]; }
      const uv = prim.attributes.TEXCOORD_0 !== undefined ? attr(prim.attributes.TEXCOORD_0) : null;
      const index = prim.indices !== undefined ? attr(prim.indices) : null;
      const r = coveredTriangles(xyz, index, uv, !!mat.doubleSided), key = `${node.mesh}/${p}`;
      // ground just under other ground (where the node is not tilted, so local +Y is up; not the parked cars)
      if (Math.abs(q[0]) < 1e-6 && Math.abs(q[2]) < 1e-6 && !car) {
        const skip = new Set([...r.drop, ...r.faces]);
        r.drop = [...r.drop, ...coveredFromAbove(xyz, index, skip)].sort((a, b) => a - b);
      }
      prims.push({ key, node, mat, raw, world, uv, index, r, car, n: index ? index.length / 3 : raw.length / 9 });
    });
  }
  // Grass buried under paving (across meshes, world space): lower = upward grass
  // faces of the lawn material; cover = upward faces of the paving the page
  // keeps (roads, walks, curbs, the I-35 concrete and the lot concrete cell),
  // never objects it later cuts or hides (islands, the pay station, the canopy).
  const PAVING = new Set([PAVEMENT.asphaltMaterial, PAVEMENT.walkMaterial, PAVEMENT.curbMaterial, 'SS I-35 concrete pavement']);
  const lotCell = (P, ids) => P.mat.name === PAVEMENT.lotMaterial && P.uv && ids.every(i => Math.abs(P.uv[2 * i] - PAVEMENT.lotCell) < PAVEMENT.cellTolerance);
  const lower = [], lowerAt = [], cover = [], v = new THREE.Vector3(), w = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const P of prims) {
    if (P.car) continue;
    const dropped = new Set(P.r.drop), lawnMat = P.mat.name === LAWN.material && P.uv;
    for (let t = 0; t < P.n; t++) {
      if (dropped.has(t)) continue;
      const ids = [0, 1, 2].map(k => P.index ? P.index[3 * t + k] : 3 * t + k);
      ids.forEach((i, k) => w[k].set(P.raw[3 * i], P.raw[3 * i + 1], P.raw[3 * i + 2]).applyMatrix4(P.world));
      v.crossVectors(w[1].clone().sub(w[0]), w[2].clone().sub(w[0]));
      const L = v.length();
      if (L < 1e-9 || v.y / L < DEDUPE.upY) continue;
      const flat = [...w[0].toArray(), ...w[1].toArray(), ...w[2].toArray()];
      if (lawnMat && ids.every(i => P.uv[2 * i] > LAWN.cellMin && P.uv[2 * i] < LAWN.cellMax)) { lower.push(...flat); lowerAt.push([P, t]); }
      else if (PAVING.has(P.mat.name) || lotCell(P, ids)) cover.push(...flat);
    }
  }
  for (const k of buriedUnder(new Float64Array(lower), new Float64Array(cover))) { const [P, t] = lowerAt[k]; P.r.drop.push(t); P.r.buried = (P.r.buried || 0) + 1; }
  const drop = {}, faces = {}, rows = [];
  for (const { key, node, mat, r, n } of prims) {
    r.drop = [...new Set(r.drop)].sort((a, b) => a - b);
    if (!r.drop.length && !r.faces.length) continue;
    if (r.drop.length) drop[key] = toRuns(r.drop);
    if (r.faces.length) faces[key] = toRuns(r.faces);
    rows.push({ key, node: node.name, material: mat.name, dropped: r.drop.length, buried: r.buried || 0, faces: r.faces.length, of: n });
  }
  return { sha256, bytes, drop, faces, rows };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { sha256, bytes, drop, faces, rows } = await findDuplicates();
  const total = rows.reduce((s, r) => s + r.dropped, 0), two = rows.reduce((s, r) => s + r.faces, 0);
  const list = o => Object.entries(o).map(([k, v]) => `    '${k}': [${v.join(', ')}]`).join(',\n');
  const src = `// Written by tools/dedupe-model.mjs from ${MODEL}; do not edit by hand.
// What the page fixes in the model on load (scripts/model-dedupe.js), per glTF
// mesh/primitive as runs of [first triangle, count]: \`drop\`, triangles the
// export lists twice, ground just under other ground and grass buried under
// the paving (${total}); \`faces\`, the two faces of panels coloured
// differently on each side, drawn one-sided (${two}).
${rows.sort((a, b) => b.dropped + b.faces - a.dropped - a.faces).map(r => `//   ${r.key} ${r.node} (${r.material}): ${r.dropped} dropped${r.buried ? ` (${r.buried} buried grass)` : ''}${r.faces ? `, ${r.faces} one-sided` : ''} of ${r.of}`).join('\n')}
export const MODEL_DUPLICATES = Object.freeze({
  model: '${MODEL}',
  bytes: ${bytes},
  sha256: '${sha256}',
  drop: {
${list(drop)}
  },
  faces: {
${list(faces)}
  }
});
`;
  fs.writeFileSync(new URL('../scripts/model-duplicates.js', import.meta.url), src);
  console.log(`scripts/model-duplicates.js: ${total} dropped and ${two} one-sided triangles in ${rows.length} meshes`);
}
