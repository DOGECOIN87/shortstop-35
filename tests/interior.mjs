// node --experimental-default-type=module tests/interior.mjs
// Store interior layout (scripts/interior-layout.js): fixtures stay inside the
// building and the sales floor, do not overlap, leave the doors and aisles
// clear, and the block-out mode is wired into the page.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TILE, BUILDING, SALES, CEILING, FIXTURES, WALLS, OPENINGS } from '../scripts/interior-layout.js';

const EPS = 0.005;
const inside = ([x0, x1, z0, z1], [bx0, bx1], [bz0, bz1]) => x0 >= bx0 - EPS && x1 <= bx1 + EPS && z0 >= bz0 - EPS && z1 <= bz1 + EPS;
const overlap = (a, b) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > EPS && Math.min(a[3], b[3]) - Math.max(a[2], b[2]) > EPS;

assert.ok(Math.abs(TILE - 8 * 0.0254) < 1e-9, 'floor tiles are 8 in');
assert.ok(CEILING.coffer > CEILING.tile && CEILING.tile > 2.4 && CEILING.tile < 3.2, 'ceiling heights are plausible');
const ids = new Set();
for (const f of [...FIXTURES, ...WALLS, ...OPENINGS]) {
  assert.ok(!ids.has(f.id), `unique id ${f.id}`); ids.add(f.id);
  const [x0, x1, z0, z1] = f.box;
  assert.ok(x1 > x0 && z1 > z0 && f.h > 0, `${f.id} has a positive size`);
  assert.ok(['photo', 'count', 'est', 'repo'].includes(f.conf), `${f.id} says where it comes from`);
  assert.ok(typeof f.src === 'string' && f.src.length, `${f.id} names its source`);
  assert.ok(inside(f.box, BUILDING.x, BUILDING.z), `${f.id} is inside the building`);
  assert.ok(f.h <= CEILING.tile + 0.01, `${f.id} fits under the ceiling`);
}
// Fixtures stand on the sales floor; the ICE merchandiser sits in an alcove in the south wall.
const ALCOVE = new Set(['ice-merchandiser', 'cooler-twisted-tea']);
for (const f of FIXTURES) {
  if (ALCOVE.has(f.id)) continue;
  assert.ok(inside(f.box, [SALES.x[0] - 0.13, SALES.x[1]], SALES.z), `${f.id} is on the sales floor`);
}
// No two fixtures overlap in plan (the entry mat lies under nothing).
const solid = FIXTURES.filter(f => f.kind !== 'mat');
for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
  assert.ok(!overlap(solid[i].box, solid[j].box), `${solid[i].id} and ${solid[j].id} overlap`);
}
// Nothing but the mat inside the doorway's swing zone (1 m in from the front doors).
const door = OPENINGS.find(o => o.id === 'door-front');
const swing = [door.box[0] - 1.0, door.box[1], door.box[2], door.box[3]];
for (const f of solid) assert.ok(!overlap(f.box, swing), `${f.id} blocks the front doors`);
// The centre aisle (between the table/gondola 2 and the chip gondola) is at least 36 in wide.
const g2 = FIXTURES.find(f => f.id === 'gondola-2'), chips = FIXTURES.find(f => f.id === 'gondola-chips');
assert.ok(chips.box[2] - g2.box[3] >= 0.914, 'centre aisle is at least 36 in');
// Every cooler run has a door count and a face.
for (const f of FIXTURES.filter(f => f.kind === 'cooler' && f.h > 1.5)) assert.ok(f.doors > 0 && /^[+-][xz]$/.test(f.face), `${f.id} has doors and a face`);

// The page builds the block-out only on request; visitors keep the current interior.
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.match(html, /params\.get\('interior'\) === 'blockout'/);
assert.match(html, /import\('\.\/scripts\/interior-blockout\.js'\)/);
const blk = fs.readFileSync(new URL('../scripts/interior-blockout.js', import.meta.url), 'utf8');
assert.match(blk, /from '\.\/interior-layout\.js'/);
console.log(`PASS: ${FIXTURES.length} fixtures, ${WALLS.length} walls, ${OPENINGS.length} openings: in bounds, no overlaps, doors and centre aisle clear, block-out wired`);
