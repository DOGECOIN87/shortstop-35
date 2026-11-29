import * as THREE from '../vendor/three.module.js';
import { STOREFRONT as S } from './storefront.js';
import { BUILDING, CEILING, FIXTURES } from './interior-layout.js';

// The whole store on fire: a visual-effects simulation, loaded only with
// ?fire=1 (fully involved from the start) or ?fire=spread (it starts in the
// middle of the sales floor and spreads). It is not a fire-behaviour model;
// spread speed, flame heights and timings are chosen to look right.
//
// Built in the store frame of scripts/storefront.js (+X out through the
// storefront, +Z south, Y up, floor at STOREFRONT.floorY):
//   * flames across the whole floor and on top of every fixture in
//     scripts/interior-layout.js, licking along the ceiling;
//   * flames rolling across the ceiling inside a dark hot-smoke layer;
//   * flames venting from every window bay and the doors, curling over the
//     fascia, and flames across the roof;
//   * a smoke plume and embers that drift with the live wind;
//   * flickering firelight inside and out;
//   * at flashover the power fails: the interior's self-lit shelves, the
//     LED window signs, the screen and the roof floods go dark, and the
//     fixtures char.
// Flames are camera-facing quads with a procedural flame shader (no textures),
// instanced in a handful of draw calls.

const F = S.floorY;
const CEIL_Y = F + CEILING.tile;
const ROOF_Y = 4.55;                 // roof deck in this frame (est: lidar deck 4.09 m over the slab)
const SHELL = Object.freeze({ x: [-6.39, 10.03], z: [-9.9, 10.15] }); // outside faces (storefront.js band)
export const IGNITION = Object.freeze([3.0, 2.0]); // ?fire=spread: middle of the sales floor (centre aisle)
export const SPREAD = Object.freeze({ speed: 0.5, grow: 6, flashover: 14, venting: 18, roof: 26 });

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const NOISE = /* glsl */`
float fh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float fn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * fn(p); p = p * 2.02 + vec2(3.1, 1.7); a *= 0.5; } return s / 0.9375; }
vec3 fireRamp(float t) {
  vec3 c = mix(vec3(0.0), vec3(0.55, 0.06, 0.0), smoothstep(0.0, 0.25, t));
  c = mix(c, vec3(1.0, 0.36, 0.04), smoothstep(0.2, 0.5, t));
  c = mix(c, vec3(1.0, 0.72, 0.22), smoothstep(0.45, 0.8, t));
  return mix(c, vec3(1.0, 0.95, 0.78), smoothstep(0.8, 1.1, t));
}`;

const FLAME_VERT = /* glsl */`
attribute vec3 aBase;
attribute vec4 aShape;   // width, height, seed, ignition delay (s)
attribute vec4 aLean;    // tip offset (store frame) and how much the wind bends it
uniform float uTime, uGrow;
uniform vec3 uWind;      // store frame, m/s
varying vec2 vUv;
varying float vSeed, vLevel, vCamDist;
void main() {
  float s = aShape.z;
  float lvl = clamp((uTime - aShape.w) / uGrow, 0.0, 1.0);
  float breathe = 0.82 + 0.1 * sin(uTime * (3.1 + s * 2.3) + s * 40.0) + 0.08 * sin(uTime * (7.3 + s * 3.1) + s * 13.0);
  float h = aShape.y * lvl * breathe;
  vec3 lean = aLean.xyz + uWind * aLean.w * 0.35;
  vec3 local = aBase + vec3(0.0, uv.y * h, 0.0) + lean * uv.y * uv.y * lvl;
  vec4 wp = modelMatrix * vec4(local, 1.0);
  // Face the camera but stay upright.
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  right = normalize(vec3(right.x, 0.0, right.z) + vec3(1e-4, 0.0, 0.0));
  wp.xyz += right * (uv.x - 0.5) * aShape.x * (0.55 + 0.45 * lvl);
  vUv = uv; vSeed = s; vLevel = lvl; vCamDist = distance(cameraPosition, wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FLAME_FRAG = /* glsl */`
uniform float uTime, uGain, uDepthCut;
uniform vec2 uNear;      // fade flames this close to the camera (m), so a view from inside is not a wall of white
varying vec2 vUv;
varying float vSeed, vLevel, vCamDist;
${NOISE}
void main() {
  if (vLevel < 0.01) discard;
  float t = uTime * 1.9;
  vec2 uv = vUv;
  float n1 = fbm(vec2(uv.x * 2.2 + vSeed * 7.0, uv.y * 1.8 - t * 0.9));
  float n2 = fbm(vec2(uv.x * 5.0 - vSeed * 3.0, uv.y * 4.2 - t * 1.6));
  float x = (uv.x - 0.5) * 2.0 + (n1 - 0.5) * 0.9 * uv.y;
  float width = mix(0.75, 0.08, pow(uv.y, 0.75));
  float body = 1.0 - smoothstep(width * 0.35, width, abs(x));
  float hgt = uv.y + (n2 - 0.5) * 0.45;
  float f = body * (1.0 - smoothstep(0.45, 0.95, hgt)) * smoothstep(0.0, 0.2, uv.y + (n1 - 0.5) * 0.12) * smoothstep(uNear.x, uNear.y, vCamDist);
  float temp = f * (1.3 - uv.y * 0.9) * (0.7 + 0.6 * n2);
#ifdef DEPTH_ONLY
  if (f < uDepthCut) discard;
  gl_FragColor = vec4(0.0);
#else
  gl_FragColor = vec4(fireRamp(temp) * f * uGain, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#endif
}`;

// A horizontal sheet in the store frame (ceiling rollover and smoke layers).
const SHEET_VERT = /* glsl */`
varying vec3 vPos;
void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const ROLLOVER_FRAG = /* glsl */`
uniform float uTime, uLevel, uGain;
varying vec3 vPos;
${NOISE}
void main() {
  float n = fbm(vPos.xz * 0.35 + vec2(uTime * 0.22, -uTime * 0.15));
  float m = fbm(vPos.xz * 1.1 + vec2(-uTime * 0.5, uTime * 0.35) + n * 2.0);
  float f = smoothstep(0.42, 0.85, n * 0.6 + m * 0.55) * uLevel;
  if (f < 0.003) discard;
  gl_FragColor = vec4(fireRamp(f * 1.1) * f * uGain, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const SMOKE_LAYER_FRAG = /* glsl */`
uniform float uTime, uLevel, uOpacity, uGlow;
varying vec3 vPos;
${NOISE}
void main() {
  float n = fbm(vPos.xz * 0.25 + vec2(uTime * 0.05, uTime * 0.03));
  float a = uLevel * uOpacity * (0.6 + 0.4 * n);
  vec3 col = mix(vec3(0.03, 0.028, 0.026), vec3(0.12, 0.10, 0.09), n) + uGlow * vec3(0.5, 0.18, 0.04) * n;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SMOKE_VERT = /* glsl */`
attribute vec4 aOrigin;  // store frame, seed
attribute vec4 aLife;    // lifetime (s), ignition delay (s), start size, end size (m)
uniform float uTime, uGrow;
uniform vec3 uWind;
varying vec2 vUv;
varying float vAge, vSeed, vLevel;
void main() {
  float s = aOrigin.w, life = aLife.x;
  float age = fract((uTime + s * life * 7.13) / life), tt = age * life;
  vec3 p = aOrigin.xyz;
  p.y += 2.4 * tt + 0.035 * tt * tt;
  p += uWind * tt * (0.35 + 0.65 * age);
  p.x += sin(s * 31.0 + tt * 0.7) * 0.25 * tt; p.z += cos(s * 17.0 + tt * 0.55) * 0.25 * tt;
  float size = mix(aLife.z, aLife.w, pow(age, 0.6));
  vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
  float r = s * 6.2831; mat2 rot = mat2(cos(r), -sin(r), sin(r), cos(r));
  mv.xy += rot * (uv - 0.5) * size;
  vUv = uv; vAge = age; vSeed = s; vLevel = clamp((uTime - aLife.y) / uGrow, 0.0, 1.0);
  gl_Position = projectionMatrix * mv;
}`;
const SMOKE_FRAG = /* glsl */`
uniform float uTime, uDay;
varying vec2 vUv;
varying float vAge, vSeed, vLevel;
${NOISE}
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float n = fbm(vUv * 2.5 + vSeed * 13.0 + vec2(0.0, uTime * 0.05));
  float shape = 1.0 - smoothstep(0.25, 1.0, r + (n - 0.5) * 0.7);
  float fade = smoothstep(0.0, 0.06, vAge) * (1.0 - smoothstep(0.55, 1.0, vAge));
  float a = shape * fade * vLevel * 0.78;
  if (a < 0.004) discard;
  vec3 col = mix(vec3(0.045, 0.04, 0.038), vec3(0.30, 0.29, 0.28), uDay) * (0.75 + 0.5 * n);
  col += vec3(1.0, 0.38, 0.08) * (1.0 - smoothstep(0.0, 0.3, vAge)) * (1.0 - uDay * 0.6) * 0.7;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const EMBER_VERT = /* glsl */`
attribute vec4 aEmber;   // store frame origin, seed
uniform float uTime, uGrow, uPx, uDelay;
uniform vec3 uWind;
varying float vFade;
void main() {
  float s = aEmber.w, life = 3.5 + 3.0 * fract(s * 13.7);
  float age = fract((uTime + s * 41.0) / life), tt = age * life;
  vec3 p = aEmber.xyz;
  p.y += (2.2 + 2.5 * fract(s * 7.1)) * tt - 0.08 * tt * tt;
  p += uWind * tt * 0.8;
  p.x += sin(tt * 2.7 + s * 50.0) * 0.5; p.z += cos(tt * 2.3 + s * 31.0) * 0.5;
  vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
  float lvl = clamp((uTime - uDelay) / uGrow, 0.0, 1.0);
  vFade = (1.0 - age) * smoothstep(0.0, 0.05, age) * lvl * (0.6 + 0.4 * sin(uTime * 20.0 + s * 90.0));
  gl_PointSize = clamp(uPx * 0.045 / -mv.z, 1.0, 6.0);
  gl_Position = projectionMatrix * mv;
}`;
const EMBER_FRAG = /* glsl */`
varying float vFade;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0 || vFade < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.85, 0.5), 1.0 - d) * vFade * 2.0, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const LONG_AGO = -120;               // delay for sources already burning (?fire=1)

// Flame sources, as plain data: { base: [x, y, z], w, h, lean: [x, y, z], wind, delay, outside }.
export function fireSources({ mobile = false, spread = false, seed = 35 } = {}) {
  const r = rng(seed), out = [];
  const dist = (x, z) => Math.hypot(x - IGNITION[0], z - IGNITION[1]);
  const indoorDelay = (x, z) => spread ? dist(x, z) / SPREAD.speed + r() * 2 : LONG_AGO - r() * 6;
  const angle = () => r() * Math.PI * 2;
  const tops = FIXTURES.filter(f => f.kind !== 'mat' && f.h < 2.3);
  const fixtureAt = (x, z) => tops.find(f => x > f.box[0] && x < f.box[1] && z > f.box[2] && z < f.box[3]);
  const push = (base, w, h, lean, wind, delay, outside) => out.push({ base, w, h, lean, wind, delay, outside });

  // Floor grid across the whole building (sales floor and back of house).
  const sp = mobile ? 2.0 : 1.3;
  for (let x = BUILDING.x[0] + 0.5; x < BUILDING.x[1] - 0.3; x += sp) for (let z = BUILDING.z[0] + 0.5; z < BUILDING.z[1] - 0.3; z += sp) {
    const cx = v => THREE.MathUtils.clamp(v, BUILDING.x[0] + 0.25, BUILDING.x[1] - 0.25), cz = v => THREE.MathUtils.clamp(v, BUILDING.z[0] + 0.25, BUILDING.z[1] - 0.25);
    const jx = cx(x + (r() - 0.5) * sp * 0.7), jz = cz(z + (r() - 0.5) * sp * 0.7);
    const fix = fixtureAt(jx, jz), by = F + (fix ? fix.h : 0), room = CEIL_Y - by;
    for (let k = 0; k < (mobile ? 1 : 2); k++) {
      const h = room * (k ? 0.55 + 0.35 * r() : 0.8 + 0.45 * r()), a = angle(), lean = 0.25 + Math.max(0, h - room) * 1.4;
      push([cx(jx + (r() - 0.5) * 0.3), by, cz(jz + (r() - 0.5) * 0.3)], sp * (0.6 + 0.35 * r()) * (k ? 0.7 : 1), h, [Math.cos(a) * lean, 0, Math.sin(a) * lean], 0, indoorDelay(jx, jz), false);
    }
  }
  // Along the top of each fixture.
  for (const f of tops) {
    const [x0, x1, z0, z1] = f.box, along = x1 - x0 >= z1 - z0, L = along ? x1 - x0 : z1 - z0;
    const n = Math.max(1, Math.round(L / (mobile ? 1.6 : 0.9)));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = along ? x0 + t * (x1 - x0) : (x0 + x1) / 2, z = along ? (z0 + z1) / 2 : z0 + t * (z1 - z0);
      const room = CEIL_Y - (F + f.h), h = room * (0.85 + 0.4 * r()), a = angle(), lean = 0.3 + Math.max(0, h - room) * 1.4;
      push([x, F + f.h, z], 0.8 + 0.4 * r(), h, [Math.cos(a) * lean, 0, Math.sin(a) * lean], 0, indoorDelay(x, z), false);
    }
  }
  // Venting from every window bay and the doors: out of the head of the opening, over the fascia.
  const openings = [...S.bays.map(b => b.z), S.doorZ];
  for (const [z0, z1] of openings) {
    const n = Math.max(2, Math.round((z1 - z0) / (mobile ? 0.8 : 0.45)));
    for (let i = 0; i < n; i++) {
      const z = z0 + (i + 0.5 + (r() - 0.5) * 0.6) * (z1 - z0) / n;
      push([S.glassX + 0.22, S.headY - 0.3 - r() * 0.2, z], 1.0 + 0.6 * r(), 1.6 + 1.6 * r(), [0.5 + 0.6 * r(), 0, (r() - 0.5) * 0.6], 1,
        spread ? SPREAD.venting + Math.abs(z - IGNITION[1]) * 0.3 + r() * 2 : LONG_AGO - r() * 6, true);
    }
  }
  // Across the roof.
  const rs = mobile ? 3.0 : 2.0;
  for (let x = SHELL.x[0] + 0.6; x < SHELL.x[1] - 0.4; x += rs) for (let z = SHELL.z[0] + 0.6; z < SHELL.z[1] - 0.4; z += rs) {
    const jx = x + (r() - 0.5) * rs * 0.9, jz = z + (r() - 0.5) * rs * 0.9, a = angle(), lean = 0.3 + r() * 0.6;
    const tall = r() < 0.4, h = tall ? 3.5 + 3.5 * r() * r() : 1.2 + 1.8 * r();
    push([jx, ROOF_Y, jz], tall ? 1.8 + r() : 1.4 + r(), h, [Math.cos(a) * lean, 0, Math.sin(a) * lean], 1,
      spread ? SPREAD.roof + dist(jx, jz) * 0.4 + r() * 3 : LONG_AGO - r() * 6, true);
  }
  return out;
}

function flameGeometry(list) {
  const base = new THREE.PlaneGeometry(1, 1, 1, 6), g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.getAttribute('position')); g.setAttribute('uv', base.getAttribute('uv'));
  const B = new Float32Array(list.length * 3), Sh = new Float32Array(list.length * 4), L = new Float32Array(list.length * 4), r = rng(list.length * 7 + 1);
  list.forEach((s, i) => { B.set(s.base, i * 3); Sh.set([s.w, s.h, r(), s.delay], i * 4); L.set([...s.lean, s.wind], i * 4); });
  g.setAttribute('aBase', new THREE.InstancedBufferAttribute(B, 3));
  g.setAttribute('aShape', new THREE.InstancedBufferAttribute(Sh, 4));
  g.setAttribute('aLean', new THREE.InstancedBufferAttribute(L, 4));
  g.instanceCount = list.length;
  return g;
}

export function buildStoreFire({ mobile = false, spread = false, reducedMotion = false } = {}) {
  const g = new THREE.Group();
  g.name = 'Store-fire';
  g.rotation.y = S.heading;
  const U = { uTime: { value: 0 }, uGrow: { value: SPREAD.grow }, uWind: { value: new THREE.Vector3() }, uDay: { value: 0 }, uPx: { value: 800 } };
  const shader = (vert, frag, extra = {}, opts = {}) => new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uGrow: U.uGrow, uWind: U.uWind, uDay: U.uDay, uPx: U.uPx, ...extra },
    vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...opts
  });
  const add = (o, name, order) => { o.name = name; o.renderOrder = order; o.frustumCulled = false; o.castShadow = o.receiveShadow = false; g.add(o); return o; };

  const sources = fireSources({ mobile, spread });
  const inside = sources.filter(s => !s.outside), outside = sources.filter(s => s.outside);
  const near = { value: new THREE.Vector2(0.7, 3.2) };
  const flameMat = (gain) => shader(FLAME_VERT, FLAME_FRAG, { uGain: { value: gain }, uDepthCut: { value: 0.3 }, uNear: near }, { blending: THREE.AdditiveBlending });
  add(new THREE.Mesh(flameGeometry(inside), flameMat(0.6)), 'Fire-flames-inside', 10);
  const outGeo = flameGeometry(outside);
  add(new THREE.Mesh(outGeo, flameMat(0.95)), 'Fire-flames-outside', 10);
  // Depth for the flames' cores outdoors, so the property blur keeps them sharp against the sky.
  add(new THREE.Mesh(outGeo, shader(FLAME_VERT, FLAME_FRAG, { uGain: { value: 1 }, uDepthCut: { value: 0.3 }, uNear: near },
    { defines: { DEPTH_ONLY: '' }, colorWrite: false, depthWrite: true })), 'Fire-flames-outside-depth', 11);

  // Ceiling: a dark hot-smoke layer with flames rolling through it, and a thinner layer below.
  const [x0, x1] = BUILDING.x, [z0, z1] = BUILDING.z;
  const sheet = (y, mat, name, order) => {
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, 1); geo.rotateX(Math.PI / 2); geo.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    return add(new THREE.Mesh(geo, mat), name, order);
  };
  const ceilLevel = { value: spread ? 0 : 1 };
  sheet(CEIL_Y - 0.04, shader(SHEET_VERT, SMOKE_LAYER_FRAG, { uLevel: ceilLevel, uOpacity: { value: 0.82 }, uGlow: { value: 1 } }), 'Fire-smoke-ceiling', 8);
  sheet(CEIL_Y - 0.38, shader(SHEET_VERT, SMOKE_LAYER_FRAG, { uLevel: ceilLevel, uOpacity: { value: 0.32 }, uGlow: { value: 0.6 } }), 'Fire-smoke-layer', 8);
  sheet(CEIL_Y - 0.2, shader(SHEET_VERT, ROLLOVER_FRAG, { uLevel: ceilLevel, uGain: { value: 0.8 } }, { blending: THREE.AdditiveBlending }), 'Fire-rollover', 9);

  // Smoke plume from the roof and the window heads.
  const r = rng(91), nSmoke = mobile ? 70 : 180;
  const base = new THREE.PlaneGeometry(1, 1), sg = new THREE.InstancedBufferGeometry();
  sg.index = base.index; sg.setAttribute('position', base.getAttribute('position')); sg.setAttribute('uv', base.getAttribute('uv'));
  const O = new Float32Array(nSmoke * 4), Lf = new Float32Array(nSmoke * 4);
  for (let i = 0; i < nSmoke; i++) {
    const front = r() < 0.25;
    const x = front ? S.glassX + 0.6 : SHELL.x[0] + r() * (SHELL.x[1] - SHELL.x[0]);
    const z = front ? S.glazingZ[0] + r() * (S.glazingZ[1] - S.glazingZ[0]) : SHELL.z[0] + r() * (SHELL.z[1] - SHELL.z[0]);
    O.set([x, front ? S.headY + 0.3 : ROOF_Y + 0.4, z, r()], i * 4);
    Lf.set([14 + 8 * r(), spread ? (front ? SPREAD.flashover : SPREAD.roof) + r() * 4 : LONG_AGO, 2 + 1.5 * r(), 10 + 8 * r()], i * 4);
  }
  sg.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(O, 4));
  sg.setAttribute('aLife', new THREE.InstancedBufferAttribute(Lf, 4));
  sg.instanceCount = nSmoke;
  add(new THREE.Mesh(sg, shader(SMOKE_VERT, SMOKE_FRAG)), 'Fire-smoke-plume', 9);

  // Embers.
  const nEmber = mobile ? 200 : 600, E = new Float32Array(nEmber * 4);
  for (let i = 0; i < nEmber; i++) {
    const front = r() < 0.35;
    E.set([front ? S.glassX + 0.5 : SHELL.x[0] + r() * (SHELL.x[1] - SHELL.x[0]), front ? S.headY + 0.2 : ROOF_Y + 0.5,
      front ? S.glazingZ[0] + r() * (S.glazingZ[1] - S.glazingZ[0]) : SHELL.z[0] + r() * (SHELL.z[1] - SHELL.z[0]), r()], i * 4);
  }
  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nEmber * 3), 3));
  eg.setAttribute('aEmber', new THREE.BufferAttribute(E, 4));
  add(new THREE.Points(eg, shader(EMBER_VERT, EMBER_FRAG, { uDelay: { value: spread ? SPREAD.venting : LONG_AGO } }, { blending: THREE.AdditiveBlending })), 'Fire-embers', 12);

  // Firelight: flickering point lights (no shadows). Phones get two.
  const LIGHTS = mobile
    ? [{ p: [4, 2.6, 0], i: 70, inside: true }, { p: [12.5, 4.5, 0.8], i: 260, inside: false }]
    : [{ p: [1.0, 2.6, -2.0], i: 55, inside: true }, { p: [5.0, 2.6, 3.5], i: 55, inside: true }, { p: [7.8, 2.4, -3.0], i: 55, inside: true },
      { p: [12.0, 3.8, 0.8], i: 180, inside: false }, { p: [2.0, 8.0, 0.0], i: 260, inside: false }];
  const lights = LIGHTS.map((L, k) => {
    const l = new THREE.PointLight(0xff7b2e, 0, 40, 2);
    l.position.set(...L.p); l.name = 'Fire-light'; l.castShadow = false; l.userData = { base: L.i, inside: L.inside, phase: k * 1.7 };
    g.add(l); return l;
  });

  // Power cut and charring: materials of the interior and the storefront.
  const interiorMats = new Map(), storefront = [];
  function cutPower(interiorGroups = [], storefrontGroups = []) {
    for (const grp of interiorGroups) grp?.traverse(o => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) if (m && !interiorMats.has(m)) interiorMats.set(m, { color: m.color ? m.color.clone() : null, emissive: m.emissiveIntensity ?? 0 });
    });
    for (const grp of storefrontGroups) if (grp) storefront.push(grp);
  }
  const charred = new THREE.Color(0.06, 0.05, 0.045);
  function applyPower(power, char) {
    for (const [m, o] of interiorMats) {
      if (m.emissiveIntensity !== undefined) m.emissiveIntensity = o.emissive * (1 - power);
      if (o.color) m.color.copy(o.color).lerp(charred, char);
    }
    if (power < 0.5) return;
    for (const grp of storefront) grp.traverse(o => {
      if (o.isLight) o.intensity = 0;
      if (o.isSprite) o.visible = false;
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m) continue;
        if (m.isMeshBasicMaterial && m.blending === THREE.AdditiveBlending) o.visible = false;   // sign halos
        else if (m.isMeshBasicMaterial && m.toneMapped === false) m.color.setRGB(0.02, 0.02, 0.02); // LED signs and screen
        else if (m.emissiveIntensity) m.emissiveIntensity = 0;
      }
    });
  }

  let time = 0;
  const windLocal = new THREE.Vector3(), inv = new THREE.Quaternion();
  // Overall level of the inside and the outside fire (0..1) at time t.
  const levels = t => spread
    ? { inside: THREE.MathUtils.clamp(t / (SPREAD.flashover + SPREAD.grow), 0, 1), outside: THREE.MathUtils.clamp((t - SPREAD.venting) / (SPREAD.roof - SPREAD.venting + SPREAD.grow), 0, 1) }
    : { inside: 1, outside: 1 };
  function update(dt, { wind = null, day = 0, px = 800 } = {}) {
    time += dt * (reducedMotion ? 0.4 : 1);
    U.uTime.value = time; U.uDay.value = day; U.uPx.value = px;
    if (wind) { g.updateMatrixWorld(); g.getWorldQuaternion(inv).invert(); windLocal.copy(wind).applyQuaternion(inv); windLocal.y = 0; U.uWind.value.copy(windLocal); }
    const lv = levels(time);
    ceilLevel.value = spread ? THREE.MathUtils.smoothstep(time, SPREAD.flashover * 0.4, SPREAD.flashover) : 1;
    for (const l of lights) {
      const ph = l.userData.phase, f = 0.72 + 0.14 * Math.sin(time * 11.3 + ph) + 0.08 * Math.sin(time * 23.7 + 2 * ph) + 0.06 * Math.sin(time * 4.1 + 3 * ph);
      l.intensity = l.userData.base * f * (l.userData.inside ? lv.inside : lv.outside);
    }
    const power = spread ? THREE.MathUtils.smoothstep(time, SPREAD.flashover - 2, SPREAD.flashover + 1) : 1;
    const char = lv.inside * 0.62 + Math.min(0.2, Math.max(0, time - (spread ? SPREAD.flashover : 0)) / 300);
    applyPower(power, char);
    return lv;
  }

  return {
    group: g, lights, update, cutPower, levels,
    get time() { return time; },
    stats: `${inside.length} flames inside, ${outside.length} outside, ${nSmoke} smoke puffs, ${nEmber} embers, ${lights.length} lights${spread ? ', spreading from the centre aisle' : ''}`
  };
}
