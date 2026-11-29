// node tools/dedupe-model.mjs
// Finds the triangles the Blender export lists twice (see scripts/model-dedupe.js)
// and writes their numbers to scripts/model-duplicates.js, which the page
// applies after loading the model. Run it again whenever the .glb changes;
// tests/model-dedupe.mjs fails until the list matches the file.
import fs from 'node:fs';
import { readGlb } from './glb.mjs';
import { coveredTriangles, toRuns } from '../scripts/model-dedupe.js';

export const MODEL = 'assets/web-station/shortstop_detailed.glb';

// { drop, faces }: per 'mesh/primitive' key, runs of [first, count]; plus a summary.
export async function findDuplicates(file = new URL(`../${MODEL}`, import.meta.url)) {
  const { gltf, attr, sha256, bytes } = await readGlb(file);
  const drop = {}, faces = {}, rows = [];
  for (const node of gltf.nodes) {
    // instanced props (trees, stops) and the flag (re-meshed by the page) are left alone
    if (node.mesh === undefined || node.extensions?.EXT_mesh_gpu_instancing) continue;
    const s = node.scale || [1, 1, 1];
    gltf.meshes[node.mesh].primitives.forEach((prim, p) => {
      const mat = gltf.materials[prim.material] || {};
      if (/flag/i.test(mat.name || '')) return;
      const xyz = attr(prim.attributes.POSITION);
      for (let i = 0; i < xyz.length; i += 3) { xyz[i] *= s[0]; xyz[i + 1] *= s[1]; xyz[i + 2] *= s[2]; }
      const uv = prim.attributes.TEXCOORD_0 !== undefined ? attr(prim.attributes.TEXCOORD_0) : null;
      const index = prim.indices !== undefined ? attr(prim.indices) : null;
      const r = coveredTriangles(xyz, index, uv, !!mat.doubleSided), key = `${node.mesh}/${p}`;
      if (!r.drop.length && !r.faces.length) return;
      if (r.drop.length) drop[key] = toRuns(r.drop);
      if (r.faces.length) faces[key] = toRuns(r.faces);
      rows.push({ key, node: node.name, material: mat.name, dropped: r.drop.length, faces: r.faces.length, of: index ? index.length / 3 : xyz.length / 9 });
    });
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
// export lists twice (${total}); \`faces\`, the two faces of panels coloured
// differently on each side, drawn one-sided (${two}).
${rows.sort((a, b) => b.dropped + b.faces - a.dropped - a.faces).map(r => `//   ${r.key} ${r.node} (${r.material}): ${r.dropped} dropped${r.faces ? `, ${r.faces} one-sided` : ''} of ${r.of}`).join('\n')}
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
