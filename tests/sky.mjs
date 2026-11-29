// node --experimental-default-type=module tests/sky.mjs
// Sky and reflections: the sky dome glows around the sun (with a small disc)
// in the time-of-day colour, none at night; the reflection probe sees ground
// below the horizon instead of a second sky; and the probe is re-filtered
// when the sun moves, not every frame.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { blendPresets } from '../scripts/live-conditions.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const block = html.match(/const TIMES = \{([\s\S]*?)\n\};/)[0];
const TIMES = Function(`${block}; return TIMES;`)();
for (const [name, T] of Object.entries(TIMES)) {
  assert.equal(T.halo.length, 3, `${name}: halo colour`); assert.equal(T.ground.length, 3, `${name}: probe ground colour`);
  assert.ok(T.ground.every(v => v >= 0 && v < 0.6), `${name}: ground darker than the sky's horizon`);
}
assert.deepEqual(TIMES.night.halo, [0, 0, 0], 'no sun glow at night (the moon is a sprite)');
assert.ok(TIMES.golden.halo[0] > TIMES.golden.halo[2] * 3, 'golden-hour glow is orange');
assert.ok(TIMES.day.halo[0] > 0.5, 'a visible glow by day');
assert.ok(Math.max(...TIMES.night.ground) < 0.05, 'dark ground in night reflections');
// Arrays blend between presets in Live mode (dusk is half golden, half night).
const dusk = blendPresets(TIMES, { day: 0, golden: 0.5, night: 0.5 });
assert.ok(Math.abs(dusk.halo[0] - TIMES.golden.halo[0] / 2) < 1e-9 && dusk.ground.length === 3);

// Sky shader: glow + disc around sunDir, ground only in the probe.
assert.match(html, /sunDir:\{ value:new THREE\.Vector3/); assert.match(html, /halo:\{ value:new THREE\.Color/);
assert.match(html, /c \+= halo \* \(/, 'glow and disc in the sky shader');
assert.match(html, /c = mix\(c, ground, groundMix \* smoothstep\(0\.0, -0\.06, h\)\)/);
const env = html.match(/function updateEnvironment\(\) \{([\s\S]*?)\n\}/)[1];
assert.ok(env.indexOf('groundMix.value = 1') < env.indexOf('pmrem.fromScene') && env.indexOf('pmrem.fromScene') < env.indexOf('groundMix.value = 0'),
  'the visible sky never shows the probe ground');
// renderLighting: sun direction, halo (dimmed by weather) and a key that
// re-filters the probe only when the sky or the sun direction changes.
const lit = html.match(/function renderLighting\(\) \{([\s\S]*?)\n\}/)[1];
assert.match(lit, /skyMat\.uniforms\.sunDir\.value\.set\(\.\.\.sunVec\)\.normalize\(\)/);
assert.match(lit, /T\.halo\.map\(v => v \* \(1 - haze\)\)/);
assert.ok(lit.indexOf('sun.position.set(...sunVec)') < lit.indexOf('updateEnvironment()'), 'probe filtered after the sun moves');
assert.match(lit, /sunDir\.value\.toArray\(\)\.map\(v => v\.toFixed\(2\)\)/, 'sun direction rounded in the probe key');
// Clouds: a drifting layer in the sky shader (the low sphere clusters are gone),
// lit on the sun's side, cover from the weather, dark at night.
assert.match(html, /float n = skF\(cp\), thr = 0\.72 - 0\.42 \* cloudCover;/);
assert.match(html, /const clouds = \[\];\n/); assert.ok(!/SphereGeometry\(2\.4 \+ Math\.random\(\)/.test(html), 'no sphere-cluster clouds');
assert.match(lit, /cloudCover\.value = wx \? Math\.min\(1, 0\.12 \+ 0\.88 \* Math\.max\(wx\.cloud, wx\.rain\)\) : 0\.28/);
assert.ok(lit.indexOf('cloudCover.value') < lit.indexOf('updateEnvironment()'), 'reflections see the current clouds');
assert.match(html, /skyMat\.uniforms\.cloudTime\.value \+= dt \* windFactor\(\)/);
for (const [name, T] of Object.entries(TIMES)) assert.ok(T.cloudLit.every((v, i) => v >= T.cloudShade[i]), `${name}: clouds lit on the sun side`);
assert.ok(Math.max(...TIMES.night.cloudLit) < 0.1, 'night clouds stay dark');
// Rain (Live weather) wets the paving: darker and glossier, dry values kept.
assert.match(lit, /const wet = wx \? Math\.min\(1, \(wx\.rain \|\| 0\) \* 1\.25\) : 0;/);
assert.match(lit, /e\.material\.roughness = e\.roughness \* \(1 - 0\.6 \* wet\)/);
assert.match(html, /m\?\.userData\?\.pavement && !seen\.has\(m\)\) \{ seen\.add\(m\); wetPaving\.push\(\{ material: m, roughness: m\.roughness, color: m\.color\.clone\(\) \}\)/);
console.log('PASS: sun glow and disc by time of day, none at night; reflections see ground; probe re-filtered only on change; weather-driven cloud layer; wet paving in the rain');
