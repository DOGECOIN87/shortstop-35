// node --experimental-default-type=module tests/model-dedupe.mjs
// Surfaces the export lists twice stop fighting in the depth buffer: a copy
// that looks the same is dropped; the two faces of a panel coloured
// differently on each side are both kept but drawn one-sided. Everything else
// in the mesh is untouched, and the page's precomputed list
// (scripts/model-duplicates.js) still matches the real .glb.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { DEDUPE, dedupeMesh, splitTriangles, applyModelDuplicates, coveredFromAbove, buriedUnder, unrun, toRuns } from '../scripts/model-dedupe.js';
import { MODEL_DUPLICATES } from '../scripts/model-duplicates.js';
import { findDuplicates, MODEL } from '../tools/dedupe-model.mjs';

const twoSided = () => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
const quadUV = (u, n = 4) => Array.from({ length: n }, () => [u, u]).flat();
const mesh = (pos, index, mat = twoSided(), uv = null) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return new THREE.Mesh(g, mat);
};
const idx = m => Array.from(m.geometry.index.array);

// A gate leaf drawn twice (once per side, opposite winding, its own vertices), next to a normal quad.
const LEAF = [
  0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,          // 0-3 the leaf, front
  0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 1, 0,          // 4-7 the leaf again, back (same corners)
  2, 0, 0, 3, 0, 0, 3, 1, 0, 2, 1, 0           // 8-11 a separate quad
];
const LEAF_INDEX = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 7, 5, 8, 9, 10, 8, 10, 11];
{
  const m = mesh(LEAF, LEAF_INDEX);
  assert.deepEqual([dedupeMesh(m, THREE).dropped, dedupeMesh(m, THREE).dropped], [2, 0], 'the back copy of the leaf goes; idempotent');
  assert.deepEqual(idx(m), [0, 1, 2, 0, 2, 3, 8, 9, 10, 8, 10, 11], 'the front and the other quad stay');
}
// The same leaf coloured differently on each side (a roof over its ceiling):
// both faces stay, moved to a one-sided copy of the material beside the mesh.
{
  const parent = new THREE.Group(), m = mesh(LEAF, LEAF_INDEX, twoSided(), [...quadUV(0.2), ...quadUV(0.8), ...quadUV(0.2)]);
  m.name = 'Roof'; m.position.set(1, 2, 3); m.castShadow = true; parent.add(m);
  const r = dedupeMesh(m, THREE);
  assert.deepEqual([r.dropped, r.faces], [0, 4]);
  assert.deepEqual(idx(m), [8, 9, 10, 8, 10, 11], 'the other quad stays in the mesh');
  assert.deepEqual(idx(r.faceMesh), [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 7, 5], 'both faces of the leaf move');
  assert.equal(r.faceMesh.material.side, THREE.FrontSide, 'each face drawn from its own side only');
  assert.equal(r.faceMesh.material.shadowSide, THREE.DoubleSide, 'shadows as before');
  assert.equal(m.material.side, THREE.DoubleSide, 'the mesh keeps its material');
  assert.equal(r.faceMesh.parent, parent); assert.equal(r.faceMesh.name, 'Roof');
  assert.ok(r.faceMesh.position.equals(m.position) && r.faceMesh.castShadow);
  assert.equal(r.faceMesh.geometry.attributes.position, m.geometry.attributes.position, 'vertex data shared');
}
// The same colour on both sides, but a tiled texture: copies that map it the same way go, others are faces.
{
  const uvAt = p => { const out = []; for (let i = 0; i < p.length; i += 3) out.push(p[i] * 0.5, p[i + 1] * 0.5); return out; };
  const m = mesh(LEAF, LEAF_INDEX, twoSided(), uvAt(LEAF));
  assert.equal(dedupeMesh(m, THREE).dropped, 2, 'same mapping: a copy');
}
// On a one-sided material, an opposite-facing copy is a real back face and stays; a same-facing copy goes.
{
  const one = mesh(LEAF, [0, 1, 2, 4, 5, 6, 0, 1, 2], new THREE.MeshStandardMaterial());
  assert.deepEqual([dedupeMesh(one, THREE).dropped, dedupeMesh(one, THREE).faces], [1, 0]);
  assert.deepEqual(idx(one), [0, 1, 2, 4, 5, 6]);
}
// The same quad again, split along the other diagonal (no triangle repeats exactly): the copy goes.
{
  const m = mesh([0, 0, 0, 2, 0, 0, 2, 0, -1, 0, 0, -1], [0, 1, 2, 0, 2, 3, 0, 1, 3, 1, 2, 3]);
  assert.equal(dedupeMesh(m, THREE).dropped, 2);
  assert.deepEqual(idx(m), [0, 1, 2, 0, 2, 3]);
  // two quads side by side in one plane are not duplicates
  const r2 = mesh([0, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0, -1, 2, 0, 0, 2, 0, -1], [0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2], new THREE.MeshStandardMaterial());
  assert.equal(dedupeMesh(r2, THREE).dropped, 0, 'neighbours stay');
  // a small face on the far side of a big one: the small one goes one-sided, the big one stays two-sided
  const big = mesh([0, 0, 0, 4, 0, 0, 4, 0, -4, 0, 0, -4, 1, 0, -1, 1, 0, -2, 2, 0, -2],
    [0, 1, 2, 0, 2, 3, 4, 5, 6], twoSided(), [...quadUV(0.48), ...quadUV(0.76, 3)]);
  const r = dedupeMesh(big, THREE);
  assert.deepEqual([r.dropped, r.faces], [0, 1]);
  assert.deepEqual(idx(big), [0, 1, 2, 0, 2, 3]);
}
// Grass laid over other ground in the same mesh: the ground under it goes, the grass stays.
{
  const m = mesh([0, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0, 0, 1, 0, 0, 1, 0, -1], [0, 1, 2, 3, 4, 5],     // concrete first, then grass
    new THREE.MeshStandardMaterial(), [0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.707, 0.5, 0.707, 0.5, 0.707, 0.5]);
  assert.ok(0.707 > DEDUPE.grass[0] && 0.707 < DEDUPE.grass[1]);
  assert.equal(dedupeMesh(m, THREE).dropped, 1);
  assert.deepEqual(idx(m), [3, 4, 5], 'the grass stays');
}
// Ground lying just under other ground: an upward face wholly covered from
// 0.5-50 mm above goes; one partly covered, one further down, a face under a
// surface it touches, or a downward face (a canopy's ceiling under its deck) stays.
{
  const quad = (x0, z0, x1, z1, y, down = false) => down ? [x0, y, z0, x1, y, z1, x0, y, z1, x0, y, z0, x1, y, z0, x1, y, z1] : [x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0];
  const xyz = new Float64Array([
    ...quad(0, 0, 1, 1, 0),            // 0,1   concrete ...
    ...quad(-0.5, -0.5, 1.5, 1.5, 0.01),// 2,3   ... under grass 1 cm above it: goes
    ...quad(3, 0, 4, 1, 0),            // 4,5   concrete ...
    ...quad(3.5, 0, 5, 1, 0.01),       // 6,7   ... only half under the grass: stays
    ...quad(6, 0, 7, 1, 0),            // 8,9   ground ...
    ...quad(6, 0, 7, 1, 0.15),         // 10,11 ... 15 cm under a curb top: stays
    ...quad(8, 0, 9, 1, 0, true),      // 12,13 a ceiling (downward) ...
    ...quad(8, 0, 9, 1, 0.012)         // 14,15 ... under its deck: stays
  ]);
  assert.deepEqual(coveredFromAbove(xyz, null), [0, 1]);
  assert.deepEqual(coveredFromAbove(xyz, null, new Set([2, 3])), [], 'a dropped face covers nothing');
  assert.ok(DEDUPE.under[1] <= 0.05 && DEDUPE.under[0] > 0, 'only a few cm, never touching');
}
// Grass buried under paving in other meshes: covered from 0.5 mm to 60 cm above
// goes; grass under the elevated highway deck (5 m) or half under a road stays.
{
  const tri = (x0, z0, x1, z1, y) => [x0, y, z0, x0, y, z1, x1, y, z1];
  const grass = new Float64Array([...tri(0, 0, 1, 1, 0), ...tri(3, 0, 4, 1, 0), ...tri(6, 0, 7, 1, 0)]);
  const road = new Float64Array([...tri(-1, -1, 3, 3, 0.35).slice(0, 9), ...[-1, 0.35, -1, 3, 0.35, 3, 3, 0.35, -1],   // a road 35 cm above the first
    ...tri(2.5, -1, 9, 3, 5.5), ...[2.5, 5.5, -1, 9, 5.5, 3, 9, 5.5, -1]]);                                            // a deck 5.5 m above the others
  assert.deepEqual(buriedUnder(grass, road), [0]);
  assert.ok(DEDUPE.buried[1] <= 0.6, 'only grass a little under the paving');
}
// Runs and the applier: meshes found through the loader's associations, not names.
{
  assert.deepEqual(toRuns([3, 4, 5, 9, 11, 12]), [3, 3, 9, 1, 11, 2]);
  assert.deepEqual(unrun([3, 3, 9, 1, 11, 2]), [3, 4, 5, 9, 11, 12]);
  const root = new THREE.Group(), a = mesh(LEAF, LEAF_INDEX), b = mesh(LEAF, LEAF_INDEX), c = mesh(LEAF, LEAF_INDEX);
  root.add(a, b, c);
  const associations = new Map([[a, { meshes: 7, primitives: 0 }], [b, { meshes: 8, primitives: 0 }]]);
  const r = applyModelDuplicates({ parser: { associations } }, root, THREE, { drop: { '7/0': [2, 2] }, faces: { '8/0': [0, 4] } });
  assert.deepEqual(r, { meshes: 2, triangles: 2, faces: 4 });
  assert.equal(a.geometry.index.count, 12); assert.equal(b.geometry.index.count, 6); assert.equal(c.geometry.index.count, 18, 'unlisted mesh untouched');
  assert.equal(root.children.length, 4, 'one one-sided copy added');
  assert.deepEqual(splitTriangles(c, [], [], THREE).dropped, 0);
}

// The stored list matches the model file (run `node tools/dedupe-model.mjs` after changing the .glb).
const fresh = await findDuplicates();
assert.equal(MODEL_DUPLICATES.model, MODEL);
assert.equal(MODEL_DUPLICATES.sha256, fresh.sha256, 'scripts/model-duplicates.js was made from this .glb');
assert.deepEqual(MODEL_DUPLICATES.drop, fresh.drop, 'drop list up to date');
assert.deepEqual(MODEL_DUPLICATES.faces, fresh.faces, 'one-sided list up to date');
const total = l => Object.values(l).reduce((s, r) => s + unrun(r).length, 0);
const dropped = total(fresh.drop), faces = total(fresh.faces);
assert.ok(dropped > 1000 && faces > 100, `the model's duplicates found (${dropped} dropped, ${faces} one-sided)`);
// the flag (re-meshed and waved by the page) and instanced props are not listed
{
  const glb = fs.readFileSync(new URL(`../${MODEL}`, import.meta.url)), L = glb.readUInt32LE(12), gltf = JSON.parse(glb.subarray(20, 20 + L).toString('utf8'));
  for (const key of [...Object.keys(fresh.drop), ...Object.keys(fresh.faces)]) {
    const [m, p] = key.split('/').map(Number), node = gltf.nodes.find(n => n.mesh === m);
    assert.ok(!node.extensions?.EXT_mesh_gpu_instancing, `${key} is not instanced`);
    assert.ok(!/flag/i.test(gltf.materials[gltf.meshes[m].primitives[p].material].name || ''), `${key} is not the flag`);
  }
}
// The page applies it as soon as the model is in the scene, inside its own try/catch.
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.match(html, /import \{ MODEL_DUPLICATES \} from '\.\/scripts\/model-duplicates\.js';/);
assert.match(html, /scene\.add\(root\);\n[\s\S]{0,300}try \{ const d = applyModelDuplicates\(detailed, root, THREE, MODEL_DUPLICATES\);/);
console.log(`PASS: ${dropped} duplicated model triangles dropped and ${faces} two-coloured faces drawn one-sided; the stored list matches the .glb`);
