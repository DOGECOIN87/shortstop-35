// The Blender export lists some surfaces twice in its merged meshes: the same
// quad again (sometimes split along the other diagonal), or the two faces of a
// zero-thickness panel (the dumpster enclosure's gate and lid). Drawn on top
// of each other, the copies fight in the depth buffer and the surface blinks
// between their colours as the camera moves.
//
// Within each mesh, a triangle lying in the same plane as triangles already
// kept, and wholly covered by them, is a copy and is dropped, as long as the
// two look the same there (same palette cell or texture mapping) or face the
// same way. Grass is considered first, so where the model lays grass over
// other ground the grass is what stays.
//
// The two faces of a panel coloured differently on each side (a roof sheet
// with its ceiling under it, the underside of a slab lying on the lot) are
// both needed. On a two-sided material each would be drawn from both sides
// and they would fight from both, so those faces are moved to a one-sided
// copy of the material instead: each is then drawn only from its own side.
//
// The lists are worked out offline (tools/dedupe-model.mjs writes
// scripts/model-duplicates.js; tests/model-dedupe.mjs checks they still match
// the .glb), so the page only rebuilds a few index buffers when it loads.
export const DEDUPE = Object.freeze({
  bucket: 0.01,      // triangles are grouped by plane in 1 cm / 0.01 buckets ...
  normalDot: 0.99999,// ... and compared only when their normals agree this closely
  planeEps: 0.003,   // ... and their planes are within 3 mm (positions are quantised in the .glb)
  coverEps: 0.0015,  // a sample point counts as covered within 1.5 mm (relative to the kept triangle's size)
  lookEps: 0.002,    // texture coordinates this close look the same
  cell: 2.0,         // grid for finding kept triangles near a point (m)
  // Ground lying just under other ground (an upward face wholly covered by
  // another upward face of the same mesh 0.5-50 mm above it) cannot be seen,
  // but at a distance the two swap in the depth buffer: dropped as well.
  under: Object.freeze([0.0005, 0.05]), upY: 0.95,
  // The model also lays a grass sheet under its paving: 20-60 cm under the
  // lot, 5-20 cm under the frontage road and I-35 (about 35,000 m2). Grass
  // wholly covered by any other upward face (not a car) this far above it is
  // dropped across meshes; deeper grass (under the I-35 deck) can be seen.
  buried: Object.freeze([0.0005, 0.6]),
  grass: Object.freeze([0.703, 0.711]) // palette u of the lawn cell (scripts/lawn.js)
});

// One mesh's copies and two-coloured faces.
// xyz: positions in metres (x, y, z per vertex); index: triangle corners (or
// null); uv: texture coordinates (u, v per vertex, or null); twoSided: the
// material draws both faces. Returns { drop, faces }: triangle numbers, in order.
export function coveredTriangles(xyz, index, uv, twoSided, D = DEDUPE) {
  const P = xyz.length / 3, n = index ? index.length / 3 : P / 3;
  const X = new Float64Array(P), Y = new Float64Array(P), Z = new Float64Array(P);
  for (let i = 0; i < P; i++) { X[i] = xyz[3 * i]; Y[i] = xyz[3 * i + 1]; Z[i] = xyz[3 * i + 2]; }
  const vi = (t, k) => index ? index[t * 3 + k] : t * 3 + k;
  // Group triangles by plane. FS: which way the triangle faces against its
  // group's shared normal (+1 or -1; always +1 on a one-sided material).
  const groups = new Map(), NX = new Float32Array(n), NY = new Float32Array(n), NZ = new Float32Array(n), PD = new Float64Array(n), FS = new Int8Array(n);
  for (let t = 0; t < n; t++) {
    const a = vi(t, 0), b = vi(t, 1), c = vi(t, 2);
    const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], wx = X[c] - X[a], wy = Y[c] - Y[a], wz = Z[c] - Z[a];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const L = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (L < 1e-9) continue;                                    // degenerate: leave it
    nx /= L; ny /= L; nz /= L;
    let s = 1;
    if (twoSided) { s = Math.abs(nx) > 1e-6 ? Math.sign(nx) : Math.abs(ny) > 1e-6 ? Math.sign(ny) : Math.sign(nz); nx *= s; ny *= s; nz *= s; }
    const d = nx * X[a] + ny * Y[a] + nz * Z[a];
    // exact numeric key (no collisions): quantised normal and offset packed below 2^52
    const q = D.bucket, key = (((Math.round(nx / q) + 1024) * 2048 + Math.round(ny / q) + 1024) * 2048 + Math.round(nz / q) + 1024) * 524288 + Math.round(d / q) + 262144;
    NX[t] = nx; NY[t] = ny; NZ[t] = nz; PD[t] = d; FS[t] = s;
    const grp = groups.get(key);
    if (grp === undefined) groups.set(key, t); else if (typeof grp === 'number') groups.set(key, [grp, t]); else grp.push(t);
  }
  const drop = new Uint8Array(n), face = new Uint8Array(n);
  const C = D.cell, e = D.coverEps;
  const grass = t => { if (!uv) return 0; const u = (uv[2 * vi(t, 0)] + uv[2 * vi(t, 1)] + uv[2 * vi(t, 2)]) / 3; return u > D.grass[0] && u < D.grass[1] ? 1 : 0; };
  for (const grp of groups.values()) {
    if (typeof grp === 'number') continue;                          // alone in its plane (most triangles)
    const GR = new Map(grp.map(t => [t, grass(t)]));
    grp.sort((p, q) => (GR.get(q) - GR.get(p)) || (p - q));       // grass first, then file order
    const h = grp[0], ax = Math.abs(NX[h]) >= Math.abs(NY[h]) && Math.abs(NX[h]) >= Math.abs(NZ[h]) ? 0 : Math.abs(NY[h]) >= Math.abs(NZ[h]) ? 1 : 2;
    const U = ax === 0 ? Y : X, V = ax === 2 ? Y : Z;
    const grid = new Map(), box = new Map();
    // barycentric weights of (pu, pv) in kept triangle k, or null when k is not in t's plane or the point is outside it
    const weights = (k, pu, pv, t) => {
      if (NX[k] * NX[t] + NY[k] * NY[t] + NZ[k] * NZ[t] < D.normalDot || Math.abs(PD[k] - PD[t]) > D.planeEps) return null;
      const bb = box.get(k);
      if (pu < bb[0] - e || pu > bb[1] + e || pv < bb[2] - e || pv > bb[3] + e) return null;
      const a = vi(k, 0), b = vi(k, 1), c = vi(k, 2);
      const area2 = (U[b] - U[a]) * (V[c] - V[a]) - (U[c] - U[a]) * (V[b] - V[a]);
      if (Math.abs(area2) < 1e-12) return null;
      // with an absolute tolerance in metres along each edge
      const w0 = ((U[b] - pu) * (V[c] - pv) - (U[c] - pu) * (V[b] - pv)) / area2;
      const w1 = ((U[c] - pu) * (V[a] - pv) - (U[a] - pu) * (V[c] - pv)) / area2;
      const w2 = 1 - w0 - w1;
      const h0 = Math.abs(area2) / Math.hypot(U[c] - U[b], V[c] - V[b]), h1 = Math.abs(area2) / Math.hypot(U[a] - U[c], V[a] - V[c]), h2 = Math.abs(area2) / Math.hypot(U[b] - U[a], V[b] - V[a]);
      return w0 * h0 >= -e && w1 * h1 >= -e && w2 * h2 >= -e ? [w0, w1, w2] : null;
    };
    // plain barycentric weights of (pu, pv) in triangle t
    const bary = (t, pu, pv) => {
      const a = vi(t, 0), b = vi(t, 1), c = vi(t, 2), area2 = (U[b] - U[a]) * (V[c] - V[a]) - (U[c] - U[a]) * (V[b] - V[a]);
      const w0 = ((U[b] - pu) * (V[c] - pv) - (U[c] - pu) * (V[b] - pv)) / area2, w1 = ((U[c] - pu) * (V[a] - pv) - (U[a] - pu) * (V[c] - pv)) / area2;
      return [w0, w1, 1 - w0 - w1];
    };
    // k (weights w at the point) looks like t there: the same texture coordinates
    const sameLook = (k, w, t, pu, pv) => {
      if (!uv) return true;
      const m = bary(t, pu, pv);
      for (let j = 0; j < 2; j++) {
        const mine = m[0] * uv[2 * vi(t, 0) + j] + m[1] * uv[2 * vi(t, 1) + j] + m[2] * uv[2 * vi(t, 2) + j];
        const theirs = w[0] * uv[2 * vi(k, 0) + j] + w[1] * uv[2 * vi(k, 1) + j] + w[2] * uv[2 * vi(k, 2) + j];
        if (Math.abs(mine - theirs) > D.lookEps) return false;
      }
      return true;
    };
    const cellKey = (i, j) => (i + 32768) * 65536 + j + 32768;
    // every sample of t (centre, corners, edge midpoints) lies in a kept triangle that passes ok(k, w, pu, pv)
    const coveredBy = (t, ok) => {
      const a = vi(t, 0), b = vi(t, 1), c = vi(t, 2);
      const at = (pu, pv) => { for (const k of grid.get(cellKey(Math.floor(pu / C), Math.floor(pv / C))) || []) { if (k === t) continue; const w = weights(k, pu, pv, t); if (w && ok(k, w, pu, pv)) return true; } return false; };
      // centre first: an ordinary neighbour fails there at once (its corners and
      // edges are shared with the triangles beside it, so they always pass)
      return at((U[a] + U[b] + U[c]) / 3, (V[a] + V[b] + V[c]) / 3)
        && at(U[a], V[a]) && at(U[b], V[b]) && at(U[c], V[c])
        && at((U[a] + U[b]) / 2, (V[a] + V[b]) / 2) && at((U[b] + U[c]) / 2, (V[b] + V[c]) / 2) && at((U[c] + U[a]) / 2, (V[c] + V[a]) / 2);
    };
    const kept = [];
    for (const t of grp) {
      if (kept.length && coveredBy(t, (k, w, pu, pv) => FS[k] === FS[t] || sameLook(k, w, t, pu, pv))) { drop[t] = 1; continue; }
      kept.push(t);
      const a = vi(t, 0), b = vi(t, 1), c = vi(t, 2), bb = [Math.min(U[a], U[b], U[c]), Math.max(U[a], U[b], U[c]), Math.min(V[a], V[b], V[c]), Math.max(V[a], V[b], V[c])];
      box.set(t, bb);
      const u0 = Math.floor(bb[0] / C), u1 = Math.floor(bb[1] / C), v0 = Math.floor(bb[2] / C), v1 = Math.floor(bb[3] / C);
      if ((u1 - u0 + 1) * (v1 - v0 + 1) > 4096) continue;      // a huge sheet: skip indexing it
      for (let i = u0; i <= u1; i++) for (let j = v0; j <= v1; j++) { const k = cellKey(i, j); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(t); }
    }
    // kept faces wholly covered by a differently coloured face on the other side
    if (twoSided && kept.length > 1) for (const t of kept) if (coveredBy(t, (k, w, pu, pv) => FS[k] !== FS[t] && !sameLook(k, w, t, pu, pv))) face[t] = 1;
  }
  const out = { drop: [], faces: [] };
  for (let t = 0; t < n; t++) { if (drop[t]) out.drop.push(t); else if (face[t]) out.faces.push(t); }
  return out;
}

// Upward faces (local +Y; the generator only asks for meshes whose node is
// not tilted) wholly covered by another upward face of the same mesh lying
// D.under metres above them. skip: triangles already dropped (not covers).
// Returns triangle numbers, in order.
export function coveredFromAbove(xyz, index, skip = new Set(), D = DEDUPE) {
  const n = index ? index.length / 3 : xyz.length / 9, vi = (t, k) => index ? index[t * 3 + k] : t * 3 + k;
  const X = k => xyz[3 * k], Y = k => xyz[3 * k + 1], Z = k => xyz[3 * k + 2], C = D.cell;
  const up = [], grid = new Map(), cellKey = (i, j) => (i + 32768) * 65536 + j + 32768;
  for (let t = 0; t < n; t++) {
    if (skip.has(t)) continue;
    const a = vi(t, 0), b = vi(t, 1), c = vi(t, 2);
    const ux = X(b) - X(a), uy = Y(b) - Y(a), uz = Z(b) - Z(a), wx = X(c) - X(a), wy = Y(c) - Y(a), wz = Z(c) - Z(a);
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, L = Math.hypot(nx, ny, nz);
    if (L < 1e-9 || ny / L < D.upY) continue;
    up.push(t);
    const x0 = Math.floor(Math.min(X(a), X(b), X(c)) / C), x1 = Math.floor(Math.max(X(a), X(b), X(c)) / C);
    const z0 = Math.floor(Math.min(Z(a), Z(b), Z(c)) / C), z1 = Math.floor(Math.max(Z(a), Z(b), Z(c)) / C);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 4096) continue;
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = cellKey(i, j); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(t); }
  }
  // height of triangle k above (x, z), or NaN when (x, z) is outside it (1.5 mm tolerance)
  const e = D.coverEps;
  const heightAt = (k, x, z) => {
    const a = vi(k, 0), b = vi(k, 1), c = vi(k, 2);
    const d = (Z(b) - Z(c)) * (X(a) - X(c)) + (X(c) - X(b)) * (Z(a) - Z(c));
    if (Math.abs(d) < 1e-12) return NaN;
    const w0 = ((Z(b) - Z(c)) * (x - X(c)) + (X(c) - X(b)) * (z - Z(c))) / d, w1 = ((Z(c) - Z(a)) * (x - X(c)) + (X(a) - X(c)) * (z - Z(c))) / d, w2 = 1 - w0 - w1;
    const h0 = Math.abs(d) / Math.hypot(X(c) - X(b), Z(c) - Z(b)), h1 = Math.abs(d) / Math.hypot(X(a) - X(c), Z(a) - Z(c)), h2 = Math.abs(d) / Math.hypot(X(b) - X(a), Z(b) - Z(a));
    return w0 * h0 >= -e && w1 * h1 >= -e && w2 * h2 >= -e ? w0 * Y(a) + w1 * Y(b) + w2 * Y(c) : NaN;
  };
  const out = [];
  for (const t of up) {
    const a = vi(t, 0), b = vi(t, 1), c = vi(t, 2);
    const covered = (x, y, z) => {
      for (const k of grid.get(cellKey(Math.floor(x / C), Math.floor(z / C))) || []) {
        if (k === t) continue;
        const h = heightAt(k, x, z) - y;
        if (h >= D.under[0] && h <= D.under[1]) return true;
      }
      return false;
    };
    const P = [[X(a), Y(a), Z(a)], [X(b), Y(b), Z(b)], [X(c), Y(c), Z(c)]], m = (p, q) => p.map((v, i) => (v + q[i]) / 2);
    const pts = [P.reduce((s, p) => s.map((v, i) => v + p[i] / 3), [0, 0, 0]), ...P, m(P[0], P[1]), m(P[1], P[2]), m(P[2], P[0])];
    if (pts.every(p => covered(...p))) out.push(t);
  }
  return out;
}

// Across meshes: which `lower` faces (flat world-space triangles, 9 numbers
// each) are wholly covered by `cover` faces lying D.buried metres above them.
// Both are taken to face up (the caller filters). Returns lower indices.
export function buriedUnder(lower, cover, D = DEDUPE) {
  const C = D.cell, grid = new Map(), cellKey = (i, j) => (i + 32768) * 65536 + j + 32768;
  for (let k = 0, n = cover.length / 9; k < n; k++) {
    const o = 9 * k, x0 = Math.floor(Math.min(cover[o], cover[o + 3], cover[o + 6]) / C), x1 = Math.floor(Math.max(cover[o], cover[o + 3], cover[o + 6]) / C);
    const z0 = Math.floor(Math.min(cover[o + 2], cover[o + 5], cover[o + 8]) / C), z1 = Math.floor(Math.max(cover[o + 2], cover[o + 5], cover[o + 8]) / C);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 4096) continue;
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const key = cellKey(i, j); let l = grid.get(key); if (!l) grid.set(key, l = []); l.push(k); }
  }
  const e = D.coverEps;
  const heightAt = (k, x, z) => {
    const o = 9 * k, ax = cover[o], az = cover[o + 2], bx = cover[o + 3], bz = cover[o + 5], cx = cover[o + 6], cz = cover[o + 8];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) return NaN;
    const w0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, w1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w2 = 1 - w0 - w1;
    const h0 = Math.abs(d) / Math.hypot(cx - bx, cz - bz), h1 = Math.abs(d) / Math.hypot(ax - cx, az - cz), h2 = Math.abs(d) / Math.hypot(bx - ax, bz - az);
    return w0 * h0 >= -e && w1 * h1 >= -e && w2 * h2 >= -e ? w0 * cover[o + 1] + w1 * cover[o + 4] + w2 * cover[o + 7] : NaN;
  };
  const covered = (x, y, z) => {
    for (const k of grid.get(cellKey(Math.floor(x / C), Math.floor(z / C))) || []) { const h = heightAt(k, x, z) - y; if (h >= D.buried[0] && h <= D.buried[1]) return true; }
    return false;
  };
  const out = [];
  for (let t = 0, n = lower.length / 9; t < n; t++) {
    const o = 9 * t, P = [[lower[o], lower[o + 1], lower[o + 2]], [lower[o + 3], lower[o + 4], lower[o + 5]], [lower[o + 6], lower[o + 7], lower[o + 8]]];
    const m = (p, q) => p.map((v, i) => (v + q[i]) / 2);
    const pts = [P.reduce((s, p) => s.map((v, i) => v + p[i] / 3), [0, 0, 0]), ...P, m(P[0], P[1]), m(P[1], P[2]), m(P[2], P[0])];
    if (pts.every(p => covered(...p))) out.push(t);
  }
  return out;
}

// Rebuild a mesh without the dropped triangles, moving the listed faces to a
// one-sided copy beside it (same name, transform, shadows and material
// otherwise). The geometry keeps its vertex data and gets a new index, as the
// page's other cutters do. Returns { dropped, faces, faceMesh }.
export function splitTriangles(mesh, drop, faces, THREE) {
  const g = mesh.geometry, pos = g?.attributes?.position, none = { dropped: 0, faces: 0, faceMesh: null };
  if (!pos || (!drop.length && !faces.length) || g.groups.length > 1 || Array.isArray(mesh.material)) return none;
  const index = g.index ? g.index.array : null, n = index ? index.length / 3 : pos.count / 3, mark = new Uint8Array(n);
  for (const t of drop) if (t < n) mark[t] = 1;
  for (const t of faces) if (t < n && !mark[t]) mark[t] = 2;
  const kept = [], moved = [];
  for (let t = 0; t < n; t++) if (mark[t] !== 1) (mark[t] ? moved : kept).push(index ? index[t * 3] : t * 3, index ? index[t * 3 + 1] : t * 3 + 1, index ? index[t * 3 + 2] : t * 3 + 2);
  const make = list => {
    const out = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) out.setAttribute(name, attr);
    out.setIndex(list); out.boundingBox = g.boundingBox; out.boundingSphere = g.boundingSphere;
    if (g.groups.length === 1) out.addGroup(0, list.length, g.groups[0].materialIndex);
    return out;
  };
  mesh.geometry = make(kept);
  let faceMesh = null;
  if (moved.length) {
    const m = mesh.material.clone();
    m.side = THREE.FrontSide; m.shadowSide = THREE.DoubleSide;      // seen from its own side only; shadows as before
    faceMesh = new THREE.Mesh(make(moved), m);
    faceMesh.name = mesh.name; faceMesh.userData.oneSidedFaces = true;
    faceMesh.position.copy(mesh.position); faceMesh.quaternion.copy(mesh.quaternion); faceMesh.scale.copy(mesh.scale);
    faceMesh.castShadow = mesh.castShadow; faceMesh.receiveShadow = mesh.receiveShadow; faceMesh.renderOrder = mesh.renderOrder;
    mesh.parent?.add(faceMesh);
  }
  return { dropped: n - (kept.length + moved.length) / 3, faces: moved.length / 3, faceMesh };
}

// The same, found and applied in one go (tests, small meshes).
export function dedupeMesh(mesh, THREE, D = DEDUPE) {
  const g = mesh.geometry, pos = g?.attributes?.position;
  if (!pos || mesh.isInstancedMesh || g.groups.length > 1) return { dropped: 0, faces: 0, faceMesh: null };
  const xyz = new Float64Array(pos.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); xyz[3 * i] = v.x; xyz[3 * i + 1] = v.y; xyz[3 * i + 2] = v.z; }
  const t = g.attributes.uv, uv = t ? Float64Array.from({ length: t.count * 2 }, (_, i) => i % 2 ? t.getY(i >> 1) : t.getX(i >> 1)) : null;
  const twoSided = mesh.material?.side === THREE.DoubleSide;
  const { drop, faces } = coveredTriangles(xyz, g.index ? g.index.array : null, uv, twoSided, D);
  return splitTriangles(mesh, drop, faces, THREE);
}

// Runs of [first, count] to triangle numbers, and back.
export const unrun = runs => { const out = []; for (let i = 0; i < runs.length; i += 2) for (let k = 0; k < runs[i + 1]; k++) out.push(runs[i] + k); return out; };
export const toRuns = list => { const r = []; for (const t of list) { const j = r.length - 2; if (j >= 0 && r[j] + r[j + 1] === t) r[j + 1]++; else r.push(t, 1); } return r; };

// The page: apply the precomputed lists (scripts/model-duplicates.js) to the
// loaded model. Meshes are found through the loader's own record of which glTF
// mesh and primitive each came from, so names do not matter.
// Returns { meshes, triangles, faces }.
export function applyModelDuplicates(gltf, root, THREE, data) {
  const assoc = gltf?.parser?.associations, stats = { meshes: 0, triangles: 0, faces: 0 };
  if (!assoc) return stats;
  const targets = [];
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const a = assoc.get(o), key = a && a.meshes !== undefined ? `${a.meshes}/${a.primitives ?? 0}` : null;
    if (key && (data.drop[key] || data.faces[key])) targets.push([o, key]);
  });
  for (const [o, key] of targets) {
    const r = splitTriangles(o, unrun(data.drop[key] || []), unrun(data.faces[key] || []), THREE);
    if (r.dropped || r.faces) { stats.meshes++; stats.triangles += r.dropped; stats.faces += r.faces; }
  }
  return stats;
}
