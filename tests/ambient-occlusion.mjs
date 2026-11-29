// node --experimental-default-type=module tests/ambient-occlusion.mjs
// Ambient occlusion in the post pipeline: desktop only (never on phones or
// WebGL1; ?ao=0 turns it off), ground and tops only, half resolution, a bounded sample count,
// skips the sky, fades out with distance and inside the blurred surroundings,
// and a depth-aware blur so it does not bleed across silhouettes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AO } from '../scripts/post-blur.js';

const src = fs.readFileSync(new URL('../scripts/post-blur.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

assert.ok(AO.radius >= 0.25 && AO.radius <= 2, 'contact-scale radius in metres');
assert.ok(AO.samples >= 8 && AO.samples <= 16, 'bounded cost per pixel');
assert.ok(AO.bias > 0, 'flat ground is not occluded by depth noise');
assert.ok(AO.fade[0] < AO.fade[1] && AO.fade[1] <= 150, 'fades out in the distance');

// Off unless asked for; strength is clamped and forced to 0 when not created with ao.
assert.match(src, /createPostPipeline\(renderer, \{ samples = 4, bloom = true, ao = false \} = \{\}\)/);
assert.match(src, /setAO\(strength\) \{ aoStrength = ao \? Math\.max\(0, strength\) : 0; \}/);
// Half resolution targets, sky skipped, distance fade, SAO falloff and the blur.
assert.match(src, /Math\.round\(size\.x \/ 2\)[\s\S]*for \(const t of \[aoA, aoB\]\) t\.setSize\(hw, hh\)/);
assert.match(src, /if \(z >= 0\.99999\) \{ gl_FragColor = vec4\(1\.0\); return; \}/);
assert.match(src, /keep = smoothstep\(fade\.y, fade\.x, dist\)/);
assert.match(src, /keep \*= smoothstep\(upRange\.x, upRange\.y, \(camWorld \* vec4\(n, 0\.0\)\)\.y\)/, 'ground and tops only: no smudges on walls and fascias');
assert.ok(AO.up[0] < AO.up[1] && AO.up[0] > 0.2, 'walls (normal y ~ 0) excluded');
assert.match(src, /float vv = dot\(v, v\), f = max\(r2 - vv, 0\.0\);/);
assert.match(src, /max\(0\.0, 1\.0 - abs\(aoView\(uv\)\.z - zc\) \/ tol\)/, 'depth-aware blur');
// Applied to the sharp image only (not where the surroundings are blurred),
// and only computed when switched on.
assert.match(src, /sharp \*= mix\(1\.0, texture2D\(tAO, vUv\)\.r, aoStrength \* \(1\.0 - m\)\)/);
assert.match(src, /if \(aoStrength > 0\) \{[\s\S]*run\(aoPass, aoA\)/);

// The page: desktop only (?ao=0 off), a little lighter at night.
assert.match(html, /ao: !mobileRendering && aoParam !== '0'/);
assert.match(html, /post\.setAO\(1 - 0\.35 \* w\.night\)/);
assert.match(html, /renderer\.capabilities\.isWebGL2 && new URLSearchParams\(location\.search\)\.get\('post'\) !== '0'/, 'WebGL1 never runs the pipeline');
console.log(`PASS: ambient occlusion on desktop only, ${AO.samples} samples at half resolution within ${AO.radius} m, sky skipped, faded by ${AO.fade[1]} m and outside the property`);
