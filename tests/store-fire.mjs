// node --experimental-default-type=module tests/store-fire.mjs
// The store-fire simulation (?fire=1 / spread / ruins / <seconds>): the
// timeline runs in order, flames sit in and on the store and start where the
// fire has reached, the glass, ceiling, roof and sign fail as planned, the
// power fails at flashover, and the page loads it only when asked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { fireSources, buildStoreFire, fireLife, fireLevels, IGNITION, START, TIMELINE, SPREAD } from '../scripts/store-fire.js';
import { OPENINGS, ROOF, glassTime, fall, holeDist, openingAt } from '../scripts/fire-damage.js';
import { BUILDING, CEILING } from '../scripts/interior-layout.js';
import { STOREFRONT as S } from '../scripts/storefront.js';

// --- the timeline runs in order, and the start points sit where they should
const T = TIMELINE;
assert.ok(T.flashover < T.glass[0] && T.glass[0] < T.glass[1] && T.ceiling[0] < T.roof && T.roof < T.fascia && T.fascia < T.sign && T.sign < T.decay[0] && T.decay[0] < T.decay[1]);
assert.ok(START.spread === 0 && START.full > T.glass[1] && START.full < T.roof, '?fire=1 joins fully involved, before the roof goes');
assert.ok(START.ruins > T.decay[1], '?fire=ruins is the smouldering end');
assert.equal(fireLife(T.sign), 1); assert.ok(fireLife(START.ruins) < 0.25 && fireLife(START.ruins) > 0.1, 'it smoulders, not out');
assert.deepEqual(fireLevels(START.full), { inside: 1, outside: 1 });

// --- flame sources
const full = fireSources(), mobile = fireSources({ mobile: true });
assert.ok(full.length > 300 && full.length < 1200, `desktop flame count ${full.length}`);
assert.ok(mobile.length < full.length / 2, 'phones get far fewer flames');
for (const s of full) {
  assert.ok(s.base.every(Number.isFinite) && s.w > 0 && s.h > 0 && Number.isFinite(s.start), 'finite flame');
  if (s.outside) assert.ok(s.base[0] >= -6.5 && s.base[0] <= S.glassX + 0.3 && s.base[2] >= -10 && s.base[2] <= 10.2, 'outside flames are on the roof or at the storefront');
  else {
    assert.ok(s.base[0] > BUILDING.x[0] && s.base[0] < BUILDING.x[1] && s.base[2] > BUILDING.z[0] && s.base[2] < BUILDING.z[1], 'inside flames are in the building');
    assert.ok(s.base[1] >= S.floorY && s.base[1] < S.floorY + CEILING.tile, 'inside flames stand on the floor or a fixture');
  }
}
const inside = full.filter(s => !s.outside).map(s => [Math.hypot(s.base[0] - IGNITION[0], s.base[2] - IGNITION[1]), s.start]);
const nearSt = inside.filter(([d]) => d < 2).map(x => x[1]), farSt = inside.filter(([d]) => d > 9).map(x => x[1]);
assert.ok(Math.max(...nearSt) < Math.min(...farSt), 'the fire spreads outward from the ignition point');
assert.ok(inside.every(([, st]) => st + SPREAD.grow <= START.full), '?fire=1: everything inside is burning');
// a bay vents only once its own glass has failed
for (const s of full.filter(s => s.outside && s.base[0] > S.glassX)) assert.ok(s.start >= glassTime(openingAt(s.base[2])), 'venting follows the glass');
// roof flames over the hole are the ones that drop in and surge
assert.ok(full.filter(s => s.zone).every(s => holeDist(s.base[0], s.base[2]) < 1.05) && full.some(s => s.zone), 'hole flames flagged');

// --- the damage
// bays fail in order of distance from the fire, all inside the glass window
const times = OPENINGS.map((o, i) => [Math.abs(o.zc - IGNITION[1]), glassTime(i)]);
assert.ok(times.every(([, t]) => t >= T.glass[0] && t <= T.glass[1]), 'glass fails inside its window');
const byDist = [...times].sort((a, b) => a[0] - b[0]);
assert.ok(byDist[0][1] < byDist.at(-1)[1], 'nearest bay before the farthest');
assert.equal(OPENINGS.length, S.bays.length + 1); assert.equal(OPENINGS.filter(o => o.door).length, 1);
// a falling piece lands at its rest height and stays there
const [x, y, z, landed, tl] = fall([10, 2.5, 0], [2, 1, 0], 0.47, 5);
assert.ok(landed === 1 && Math.abs(y - 0.47) < 1e-9 && tl > 0.5 && tl < 1.2 && Math.abs(x - (10 + 2 * tl)) < 1e-9 && z === 0);
assert.ok(fall([10, 2.5, 0], [2, 1, 0], 0.47, 0.1)[1] > 2.5, 'rising at first');
// the roof hole is over the sales floor's front half and misses the rooftop units and the dome vent (probed)
for (const [ux, uz] of [[1.7, -0.7], [0.8, 4.1], [-1.7, 4.0], [5.4, 5.3], [-4.4, 6.9], [-0.5, -7.5], [-4.0, -5.0]]) assert.ok(holeDist(ux, uz) > 1.1, `hole clear of the unit at ${ux}, ${uz}`);
assert.ok(holeDist(ROOF.hole.cx, ROOF.hole.cz) === 0 && ROOF.hole.cx + ROOF.hole.rx < ROOF.x[1], 'hole inside the deck');
assert.ok(ROOF.cut[1] < ROOF.deckY && ROOF.cut[4] > ROOF.deckY && ROOF.cut[4] < 4.7, 'the cut box takes the deck sheet only, not the parapet or units');

// --- the whole thing: power cut at flashover, charring, the sign, lights
const interior = new THREE.Group(), lit = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6 });
interior.add(new THREE.Mesh(new THREE.BoxGeometry(), lit));
const front = new THREE.Group(), led = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), flood = new THREE.SpotLight(0xffffff, 3);
const signMesh = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.79, 2.88), new THREE.MeshStandardMaterial()); signMesh.name = 'Sign-panel'; signMesh.position.set(10.5, 3.7, 0.96);
const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial()); glass.name = 'Upper-glass'; glass.position.set(S.glassX, 2.4, 2.4);
front.add(new THREE.Mesh(new THREE.PlaneGeometry(), led), flood, signMesh, glass);
const fire = buildStoreFire({ start: START.spread });
fire.attach({ interior, storefrontGroup: front });
const wind = new THREE.Vector3(3, 0, 0);
fire.update(1, { wind, day: 0, px: 900 });
assert.ok(lit.emissiveIntensity > 0.5 && glass.visible, 'lights on and glass whole before flashover');
fire.setTime(T.glass[1] + 1);
assert.ok(lit.emissiveIntensity < 0.01 && lit.color.r < 0.6, 'after flashover the shelves go dark and char');
assert.ok(led.color.r < 0.05 && flood.intensity === 0, 'the LED signs and floods lose power');
assert.equal(glass.visible, false, 'the bay has lost its glass');
assert.ok(fire.lights.every(l => Number.isFinite(l.intensity) && l.intensity > 0), 'firelight is on');
const sign = fire.damage.sign, hinge = sign.hinge.clone();
fire.setTime(T.sign - 1); assert.ok(sign.pivot.rotation.z === 0, 'sign up before it fails');
fire.setTime(T.sign + 2); assert.ok(sign.pivot.rotation.z < -0.3 && sign.pivot.position.y === hinge.y, 'sign tips out and hangs');
fire.setTime(T.sign + 9); assert.ok(sign.pivot.position.y < hinge.y - 1 && sign.pivot.position.x > hinge.x, 'then falls onto the walk');
fire.setTime(START.ruins);
assert.ok(lit.color.r < 0.12, 'a blackened shell by the end');
assert.ok(fire.group.children.filter(o => o.isMesh || o.isPoints).length <= 12, 'a handful of draw calls for the fire itself');
// jumping around the timeline is repeatable
fire.setTime(60); const a = fire.lights.map(l => l.intensity); fire.setTime(200); fire.setTime(60);
assert.deepEqual(fire.lights.map(l => l.intensity), a, 'setTime is a pure function of time');

// --- the page builds it only with ?fire, after the interior and the front stalls
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.match(html, /if \(params\.has\('fire'\)\) try \{\n\s+const \{ buildStoreFire, START \} = await import\('\.\/scripts\/store-fire\.js'\)/);
assert.ok(html.indexOf("import('./scripts/store-fire.js')") > html.indexOf('Store interior built'), 'fire is added after the interior');
assert.ok(html.indexOf("import('./scripts/store-fire.js')") > html.indexOf('removeParkedCars(root'), 'after the front stalls are cleared');
assert.match(html, /f === 'spread' \? START\.spread : f === 'ruins' \? START\.ruins/);
assert.match(html, /if \(storeFire\) storeFire\.update\(dt,/);
console.log(`PASS: store fire: ${full.length} flames (phones ${mobile.length}); timeline in order; glass, ceiling, roof, sign and power fail as planned; only with ?fire`);
