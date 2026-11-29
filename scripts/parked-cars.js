// Cars taken out of the front parking stalls at the owner's request (Nov 2026):
// the Cybertruck nosed in north of the doors, the orange PT Cruiser at the
// doors and the blue BMW M3 convertible south of them. All three are part of
// the Blender model (scripts are not allowed to edit the .glb), so they are
// removed when the page loads: instanced parts by their centre, merged meshes
// by cutting the triangles whose centre lies in a car's stall box (a shared
// mesh keeps its flat, low triangles: the lot surface and its paint).
//
// Boxes are [x0, y0, z0, x1, y1, z1] in the storefront frame (storefront.js),
// found by probing the loaded model (from x 12.2: clear of the curb, the car
// bumpers start at 12.3). The two silver BMW sedans in the outer
// stalls (z -7.6 and 8.0) share the convertible's instanced parts and stay.
export const REMOVED_CARS = Object.freeze([
  Object.freeze({ id: 'cybertruck', box: Object.freeze([12.2, -0.5, -3.7, 18.4, 2.8, -1.1]) }),
  Object.freeze({ id: 'pt-cruiser', box: Object.freeze([12.2, -0.5, -1.05, 17.0, 2.4, 1.35]) }),
  Object.freeze({ id: 'bmw-m3-convertible', box: Object.freeze([12.2, -0.5, 1.45, 17.3, 2.0, 4.15]) })
]);

// Ground, paint and posts that share the stalls with the cars. Only these
// names are protected: the model's merged meshes carry misleading names (the
// PT Cruiser's seats sit in one called "Amazon_Hub_locker_graphic_a").
const KEEP = /Wheel_stop|Stall|Accessible|Lot-|paving|Walk|walk|Curb|curb|island|sidewalk|Delineator/;
// In a merged mesh, a flat triangle at ground level is the lot or its paint
// and stays (the lot in these stalls is at y 0.03-0.12; the cars' floor pans
// and undertrays, flat at 0.27-0.36, go).
const GROUND = Object.freeze({ maxY: 0.22, minUp: 0.9 });

const inBox = (b, x, y, z) => x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5];

// Remove a mesh's triangles whose centre lies in a stall box (all of them for
// a mesh named after a car; the ground's flat, low triangles stay otherwise).
// The geometry keeps its vertex data and gets a new index, as the page's own
// cutter does. Returns the number of triangles removed.
function cutStalls(mesh, frame, boxes, THREE, keepGround) {
  const g = mesh.geometry, pos = g?.attributes?.position;
  if (!pos) return 0;
  const m = new THREE.Matrix4().multiplyMatrices(frame, mesh.matrixWorld);
  if (!g.boundingBox) g.computeBoundingBox();
  const bb = g.boundingBox.clone().applyMatrix4(m);
  if (!boxes.some(b => bb.max.x >= b[0] && bb.min.x <= b[3] && bb.max.y >= b[1] && bb.min.y <= b[4] && bb.max.z >= b[2] && bb.min.z <= b[5])) return 0;
  const index = g.index ? g.index.array : null, tris = index ? index.length / 3 : pos.count / 3;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), E = new THREE.Vector3();
  const kept = []; let removed = 0;
  for (let t = 0; t < tris; t++) {
    const a = index ? index[t * 3] : t * 3, b = index ? index[t * 3 + 1] : t * 3 + 1, c = index ? index[t * 3 + 2] : t * 3 + 2;
    A.fromBufferAttribute(pos, a).applyMatrix4(m); B.fromBufferAttribute(pos, b).applyMatrix4(m); C.fromBufferAttribute(pos, c).applyMatrix4(m);
    const cx = (A.x + B.x + C.x) / 3, cy = (A.y + B.y + C.y) / 3, cz = (A.z + B.z + C.z) / 3;
    let cut = boxes.some(bx => inBox(bx, cx, cy, cz));
    if (cut && keepGround) {
      N.subVectors(B, A).cross(E.subVectors(C, A));
      const up = N.length() > 0 ? Math.abs(N.y) / N.length() : 0;
      if (up > GROUND.minUp && Math.max(A.y, B.y, C.y) < GROUND.maxY) cut = false;
    }
    if (cut) removed++; else kept.push(a, b, c);
  }
  if (!removed) return 0;
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(g.attributes)) out.setAttribute(name, attr);
  out.setIndex(kept); out.boundingBox = g.boundingBox; out.boundingSphere = g.boundingSphere;
  if (g.groups.length) out.addGroup(0, kept.length, g.groups[0].materialIndex); // the model's meshes have one material each
  mesh.geometry = out;
  return removed;
}

// frame maps world to the storefront frame; THREE is passed in so this file
// stays testable in node.
export function removeParkedCars(root, { frame, THREE, cars = REMOVED_CARS }) {
  const boxes = cars.map(c => c.box);
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  let instances = 0, triangles = 0;
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh || KEEP.test(o.name)) return;
    if (o.isInstancedMesh) {
      let hit = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld).premultiply(frame); v.setFromMatrixPosition(m4);
        if (boxes.some(b => inBox(b, v.x, v.y, v.z))) { o.setMatrixAt(i, zero); instances++; hit = true; }
      }
      if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere?.(); }
      return;
    }
    // Meshes named after a car go entirely; shared meshes keep their flat, low ground.
    triangles += cutStalls(o, frame, boxes, THREE, !/Car_at_storefront|PT_Cruiser|Conv_body|Cybertruck/i.test(o.name));
  });
  return { instances, triangles };
}
