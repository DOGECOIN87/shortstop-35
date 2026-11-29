// node --experimental-default-type=module tests/parked-cars.mjs
// The Cybertruck, PT Cruiser and blue convertible leave the front stalls; the
// silver sedans either side, the wheel stops and the paint stay.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { REMOVED_CARS, removeParkedCars } from '../scripts/parked-cars.js';

// Stall boxes do not overlap and keep clear of the sedans at z -7.6 and 8.0.
for (let i = 0; i < REMOVED_CARS.length; i++) {
  const a = REMOVED_CARS[i].box;
  for (const z of [-7.6, 8.0]) assert.ok(z < a[2] - 2 || z > a[5] + 2, `${REMOVED_CARS[i].id} clear of the sedans`);
  for (let j = i + 1; j < REMOVED_CARS.length; j++) { const b = REMOVED_CARS[j].box; assert.ok(a[5] <= b[2] || b[5] <= a[2], 'stall boxes do not overlap'); }
}
// A model in the storefront frame (identity frame): one instanced BMW part with the
// sedans and the convertible, a Cybertruck part, wheel stops, and a named PT Cruiser mesh.
const root = new THREE.Group(), geo = new THREE.BoxGeometry(0.4, 0.4, 0.4), mat = new THREE.MeshStandardMaterial();
const inst = (name, at) => { const m = new THREE.InstancedMesh(geo, mat, at.length); m.name = name; at.forEach((p, i) => m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...p))); root.add(m); return m; };
const bmwHood = inst('hood_car_0', [[13.4, 0.9, -7.6], [13.4, 0.7, 8.0], [13.4, 0.8, 2.8]]);
const cyber = inst('Body_Steel_0', [[14.9, 1.2, -2.4]]);
const stops = inst('Wheel_stop_2003', [[12.7, 0.2, -2.4], [12.7, 0.2, 0.2], [12.7, 0.2, 2.8]]);
const pt = new THREE.Mesh(new THREE.BoxGeometry(4, 1.5, 1.8), mat); pt.name = 'PT_Cruiser_body'; pt.position.set(14.5, 0.9, 0.2); root.add(pt);
// A merged model mesh holding a fender flare that dips to the ground in the Cybertruck's stall,
// a flat piece of lot under it, and a flare in a sedan's stall.
const merged = new THREE.Mesh(new THREE.BufferGeometry(), mat); merged.name = 'ADA_aisle_hatch_0';
merged.geometry.setAttribute('position', new THREE.Float32BufferAttribute([
  13.2, 0.05, -2.6, 13.2, 0.7, -2.6, 13.2, 0.7, -2.2,     // flare, Cybertruck stall: goes
  12.5, 0.12, -3.0, 13.5, 0.12, -2.0, 12.5, 0.12, -2.0,  // lot surface (flat, low): stays
  13.2, 0.05, -7.8, 13.2, 0.7, -7.8, 13.2, 0.7, -7.4,     // flare, sedan stall: stays
  13.0, 0.3, -3.0, 14.0, 0.3, -2.0, 13.0, 0.3, -2.0        // a floor pan (flat, 0.3 m up), Cybertruck stall: goes
], 3)); root.add(merged);
// A merged mesh with a misleading name holding the PT Cruiser's seats.
const seats = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat); seats.name = 'Amazon_Hub_locker_graphic_a'; seats.position.set(14.5, 0.9, 0.2); root.add(seats);
const r = removeParkedCars(root, { frame: new THREE.Matrix4(), THREE });
const scaleOf = (m, i) => { const q = new THREE.Matrix4(); m.getMatrixAt(i, q); return new THREE.Vector3().setFromMatrixScale(q).x; };
assert.equal(scaleOf(bmwHood, 0), 1, 'sedan at z -7.6 stays'); assert.equal(scaleOf(bmwHood, 1), 1, 'sedan at z 8.0 stays');
assert.equal(scaleOf(bmwHood, 2), 0, 'convertible part removed'); assert.equal(scaleOf(cyber, 0), 0, 'Cybertruck removed');
for (let i = 0; i < 3; i++) assert.equal(scaleOf(stops, i), 1, 'wheel stops stay');
assert.equal(pt.geometry.index.count, 0, 'a car-named mesh goes entirely');
assert.deepEqual(Array.from(merged.geometry.index.array), [3, 4, 5, 6, 7, 8], 'shared mesh: the flare in the cleared stall goes, the lot and the sedan stay');
assert.equal(seats.geometry.index.count, 0, 'a merged mesh is cut whatever it is called');
assert.equal(r.instances, 2); assert.equal(r.triangles, 12 + 2 + 12);
// The page clears the stalls after the model loads, inside its own try/catch.
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.match(html, /import \{ removeParkedCars \} from '\.\/scripts\/parked-cars\.js';/);
assert.match(html, /const r = removeParkedCars\(root, \{ frame: storefrontFrame\(\)\.multiply\(root\.matrixWorld\.clone\(\)\.invert\(\)\), THREE \}\);/);
console.log('PASS: Cybertruck, PT Cruiser and blue convertible removed from the front stalls; sedans, wheel stops and paint kept');
