// node --experimental-default-type=module tests/store-fire.mjs
// The store-fire simulation (?fire=1 / ?fire=spread): sources sit in and on the
// store, the spread starts at its ignition point, the power fails at flashover,
// and the page loads it only when asked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { fireSources, buildStoreFire, IGNITION, SPREAD } from '../scripts/store-fire.js';
import { BUILDING, CEILING } from '../scripts/interior-layout.js';
import { STOREFRONT as S } from '../scripts/storefront.js';

const full = fireSources(), mobile = fireSources({ mobile: true }), spread = fireSources({ spread: true });
assert.ok(full.length > 300 && full.length < 1200, `desktop flame count ${full.length}`);
assert.ok(mobile.length < full.length / 2, 'phones get far fewer flames');
for (const s of full) {
  assert.ok(s.base.every(Number.isFinite) && s.w > 0 && s.h > 0, 'finite flame');
  if (s.outside) {
    assert.ok(s.base[0] >= -6.5 && s.base[0] <= S.glassX + 0.3 && s.base[2] >= -10 && s.base[2] <= 10.2, 'outside flames are on the roof or at the storefront');
  } else {
    assert.ok(s.base[0] > BUILDING.x[0] && s.base[0] < BUILDING.x[1] && s.base[2] > BUILDING.z[0] && s.base[2] < BUILDING.z[1], 'inside flames are in the building');
    assert.ok(s.base[1] >= S.floorY && s.base[1] < S.floorY + CEILING.tile, 'inside flames stand on the floor or a fixture');
  }
}
assert.ok(full.every(s => s.delay < 0), '?fire=1: everything is already burning');
// ?fire=spread: inside flames light later the further they are from the ignition point.
const inside = spread.filter(s => !s.outside).map(s => [Math.hypot(s.base[0] - IGNITION[0], s.base[2] - IGNITION[1]), s.delay]);
const near = inside.filter(([d]) => d < 2), far = inside.filter(([d]) => d > 9);
assert.ok(near.length && far.length && Math.max(...near.map(x => x[1])) < Math.min(...far.map(x => x[1])), 'fire spreads outward from the ignition point');
assert.ok(spread.filter(s => s.outside).every(s => s.delay >= SPREAD.venting), 'it vents outside only after flashover');

// Power cut: the interior's self-lit materials go dark and char.
const interior = new THREE.Group(), lit = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6 });
interior.add(new THREE.Mesh(new THREE.BoxGeometry(), lit));
const front = new THREE.Group(), led = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), flood = new THREE.SpotLight(0xffffff, 3);
front.add(new THREE.Mesh(new THREE.PlaneGeometry(), led), flood);
const fire = buildStoreFire({ spread: true });
fire.cutPower([interior], [front]);
const wind = new THREE.Vector3(3, 0, 0);
fire.update(1, { wind, day: 0, px: 900 });
assert.ok(lit.emissiveIntensity > 0.5, 'lights stay on before flashover');
for (let i = 0; i < 40; i++) fire.update(0.5, { wind, day: 0, px: 900 });
assert.ok(lit.emissiveIntensity < 0.01 && lit.color.r < 0.5, 'after flashover the shelves go dark and char');
assert.ok(led.color.r < 0.05 && flood.intensity === 0, 'the LED signs and floods lose power');
assert.ok(fire.lights.every(l => Number.isFinite(l.intensity) && l.intensity > 0), 'firelight is on');
const lv = fire.levels(fire.time);
assert.ok(lv.inside === 1 && lv.outside > 0, 'fully involved inside and venting outside after 21 s');
assert.ok(fire.group.children.filter(o => o.isMesh || o.isPoints).length <= 10, 'a handful of draw calls');

// The page builds it only with ?fire, after the interior.
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.match(html, /if \(params\.has\('fire'\)\) try \{\n\s+const \{ buildStoreFire \} = await import\('\.\/scripts\/store-fire\.js'\)/);
assert.ok(html.indexOf("import('./scripts/store-fire.js')") > html.indexOf('Store interior built'), 'fire is added after the interior');
assert.match(html, /if \(storeFire\) storeFire\.update\(dt,/);
console.log(`PASS: store fire: ${full.length} flames (phones ${mobile.length}); spread from the centre aisle; power cut at flashover; only with ?fire`);
