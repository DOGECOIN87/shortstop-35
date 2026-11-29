import * as THREE from '../vendor/three.module.js';
import { STOREFRONT as S } from './storefront.js';
import { BUILDING, CEILING, FIXTURES } from './interior-layout.js';
import { NOISE, OUTPUT } from './fire-glsl.js';
import { TIMELINE, START, IGNITION, ROOF, OPENINGS, glassTime, holeDist, buildFireDamage, rng } from './fire-damage.js';

// The whole store on fire: a visual-effects simulation, loaded only with
// ?fire=1 (joins fully involved), ?fire=spread (from ignition), ?fire=ruins
// (the smouldering shell) or ?fire=<seconds since ignition>. It is not a
// fire-behaviour or structural model; spread, heights and timings are chosen
// to look right. The timeline and the damage to the building (glass bursting,
// the ceiling, roof and sign coming down, soot, debris) are in
// scripts/fire-damage.js; this file draws the fire itself:
//
//   * flames across the floor and on every fixture, licking along the
//     ceiling inside a dark hot-smoke layer with flames rolling through it;
//   * flames venting from each bay as its glass fails, over the fascia, and
//     across the roof; once the roof falls in, a column of flame through the
//     hole;
//   * smoke pouring from the openings and the hole, a plume and embers
//     drifting with the live wind; it pales as the fire burns down;
//   * flickering firelight (and, on desktop, a light inside the storefront
//     that throws the mullions' and posts' shadows across the lot), flaring
//     whenever something fails; the power cut at flashover and the charring.
//
// Built in the store frame of scripts/storefront.js (+X out through the
// storefront, +Z south, Y up, floor at STOREFRONT.floorY).
export { TIMELINE, START, IGNITION };
const F = S.floorY;
const CEIL_Y = F + CEILING.tile;
const ROOF_Y = ROOF.deckY + 0.05;
const SHELL = Object.freeze({ x: [-6.39, 10.03], z: [-9.9, 10.15] }); // outside faces (storefront.js band)
export const SPREAD = Object.freeze({ speed: 0.5, grow: 6 });
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
// How much of the fire is left: 1 until it starts to burn down, then a smoulder.
export const fireLife = t => 1 - 0.82 * smooth(TIMELINE.decay[0], TIMELINE.decay[1], t);
// Overall level of the fire inside and outside (0..1) at time t since ignition.
export const fireLevels = t => ({
  inside: THREE.MathUtils.clamp(t / (TIMELINE.flashover + SPREAD.grow), 0, 1),
  outside: THREE.MathUtils.clamp((t - TIMELINE.glass[0]) / (TIMELINE.glass[1] + 8 - TIMELINE.glass[0]), 0, 1)
});

const FLAME_VERT = /* glsl */`
attribute vec3 aBase;
attribute vec4 aShape;   // width, height, seed, ignition time (s)
attribute vec4 aLean;    // tip offset (store frame) and how much the wind bends it
attribute float aZone;   // 1: on the part of the roof that falls in
uniform float uTime, uGrow, uLife, uDrop;
uniform vec3 uWind;      // store frame, m/s
varying vec2 vUv;
varying float vSeed, vLevel, vCamDist, vDim;
void main() {
  float s = aShape.z;
  float lvl = clamp((uTime - aShape.w) / uGrow, 0.0, 1.0);
  float breathe = 0.82 + 0.1 * sin(uTime * (3.1 + s * 2.3) + s * 40.0) + 0.08 * sin(uTime * (7.3 + s * 3.1) + s * 13.0);
  float drop = aZone * uDrop;
  float h = aShape.y * lvl * breathe * uLife * (1.0 + drop * 1.5);
  vec3 base = aBase; base.y = mix(base.y, ${(F + 0.6).toFixed(2)}, drop);
  vec3 lean = aLean.xyz + uWind * aLean.w * 0.35;
  vec3 local = base + vec3(0.0, uv.y * h, 0.0) + lean * uv.y * uv.y * lvl;
  vec4 wp = modelMatrix * vec4(local, 1.0);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  right = normalize(vec3(right.x, 0.0, right.z) + vec3(1e-4, 0.0, 0.0));
  wp.xyz += right * (uv.x - 0.5) * aShape.x * (0.55 + 0.45 * lvl) * (0.6 + 0.4 * uLife) * (1.0 + drop * 0.3);
  vUv = uv; vSeed = s; vLevel = lvl * uLife; vCamDist = distance(cameraPosition, wp.xyz); vDim = 1.0 - 0.45 * drop;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FLAME_FRAG = /* glsl */`
uniform float uTime, uGain, uDepthCut;
uniform vec2 uNear;      // fade flames this close to the camera (m), so a view from inside is not a wall of white
varying vec2 vUv;
varying float vSeed, vLevel, vCamDist, vDim;
${NOISE}
void main() {
  if (vLevel < 0.01) discard;
  float t = uTime * 1.9;
  vec2 uv = vUv;
  uv.x += (fbm(vec2(uv.y * 2.0 - t * 0.7, vSeed * 3.0)) - 0.5) * 0.35 * uv.y;   // the whole tongue sways
  float n1 = fbm(vec2(uv.x * 2.2 + vSeed * 7.0, uv.y * 1.8 - t * 0.9));
  float n2 = fbm(vec2(uv.x * 5.0 - vSeed * 3.0, uv.y * 4.2 - t * 1.6));
  float x = (uv.x - 0.5) * 2.0 + (n1 - 0.5) * 0.9 * uv.y;
  float width = mix(0.75, 0.08, pow(uv.y, 0.75));
  float body = 1.0 - smoothstep(width * 0.35, width, abs(x));
  float hgt = uv.y + (n2 - 0.5) * 0.45;
  float tip = 1.0 - smoothstep(0.45, 0.95, hgt);
  // near the top, tongues break off into separate flamelets
  float lets = smoothstep(0.45, 0.62, fn(vec2(uv.x * 3.0 + vSeed * 11.0, uv.y * 2.6 - t * 2.4)));
  tip = max(tip, lets * smoothstep(0.5, 0.72, hgt) * (1.0 - smoothstep(0.78, 1.02, hgt)) * 0.85);
  float f = body * tip * smoothstep(0.0, 0.2, uv.y + (n1 - 0.5) * 0.12) * smoothstep(uNear.x, uNear.y, vCamDist);
  float temp = f * (1.3 - uv.y * 0.9) * (0.7 + 0.6 * n2) * (0.55 + 0.45 * vLevel);
#ifdef DEPTH_ONLY
  if (f < uDepthCut) discard;
  gl_FragColor = vec4(0.0);
#else
  gl_FragColor = vec4(fireRamp(temp) * f * uGain * vDim, 1.0);
  ${OUTPUT}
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
  ${OUTPUT}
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
  ${OUTPUT}
}`;

const SMOKE_VERT = /* glsl */`
attribute vec4 aOrigin;  // store frame, seed
attribute vec4 aLife;    // lifetime (s), start time (s), start size, end size (m)
attribute vec3 aPush;    // initial push (m/s): out of an opening, up out of the hole
uniform float uTime, uGrow;
uniform vec3 uWind;
varying vec2 vUv;
varying float vAge, vSeed, vLevel, vHeat;
void main() {
  float s = aOrigin.w, life = aLife.x;
  float age = fract((uTime + s * life * 7.13) / life), tt = age * life;
  vec3 p = aOrigin.xyz + aPush * (1.0 - exp(-1.2 * tt)) / 1.2;
  p.y += 2.4 * tt + 0.035 * tt * tt;
  p += uWind * tt * (0.35 + 0.65 * age);
  p.x += sin(s * 31.0 + tt * 0.7) * 0.25 * tt; p.z += cos(s * 17.0 + tt * 0.55) * 0.25 * tt;
  float size = mix(aLife.z, aLife.w, pow(age, 0.6));
  vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
  float r = s * 6.2831 + tt * 0.15; mat2 rot = mat2(cos(r), -sin(r), sin(r), cos(r));
  mv.xy += rot * (uv - 0.5) * size;
  vUv = uv; vAge = age; vSeed = s; vLevel = clamp((uTime - aLife.y) / uGrow, 0.0, 1.0);
  vHeat = clamp(1.0 - (p.y - aOrigin.y) / 9.0, 0.0, 1.0);   // lit from below by the fire
  gl_Position = projectionMatrix * mv;
}`;
const SMOKE_FRAG = /* glsl */`
uniform float uTime, uDay, uGray, uLife;
varying vec2 vUv;
varying float vAge, vSeed, vLevel, vHeat;
${NOISE}
void main() {
  vec2 q = vUv - 0.5;
  float n = fbm(vUv * 2.5 + vSeed * 13.0 + vec2(0.0, uTime * 0.05));
  float billow = fbm(vUv * 5.0 - vSeed * 7.0 + vec2(uTime * 0.03, 0.0));
  float r = length(q) * 2.0;
  float shape = 1.0 - smoothstep(0.25, 1.0, r + (n - 0.5) * 0.7);
  float fade = smoothstep(0.0, 0.06, vAge) * (1.0 - smoothstep(0.55, 1.0, vAge));
  float a = shape * fade * vLevel * mix(0.82, 0.5, uGray);
  if (a < 0.004) discard;
  // self-shadowed billows: lighter on top, darker underneath, by the sky
  float lit = 0.62 + 0.55 * (billow - 0.5) + 0.35 * clamp(-q.y * 2.0, -0.5, 0.5);
  vec3 dark = mix(vec3(0.04, 0.036, 0.034), vec3(0.24, 0.23, 0.22), uDay);
  vec3 grey = mix(vec3(0.12, 0.12, 0.12), vec3(0.55, 0.55, 0.54), uDay);
  vec3 col = mix(dark, grey, uGray) * lit;
  col += vec3(1.0, 0.36, 0.07) * vHeat * vHeat * (1.0 - smoothstep(0.0, 0.45, vAge)) * (1.0 - uDay * 0.55) * 0.75 * uLife;
  gl_FragColor = vec4(col, a);
  ${OUTPUT}
}`;

const EMBER_VERT = /* glsl */`
attribute vec4 aEmber;   // store frame origin, seed
attribute float aStart;  // time it starts (s)
uniform float uTime, uGrow, uPx, uLife;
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
  float lvl = clamp((uTime - aStart) / uGrow, 0.0, 1.0) * uLife;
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
  ${OUTPUT}
}`;

// Flame sources, as plain data: { base: [x, y, z], w, h, lean: [x, y, z], wind,
// start (s since ignition), outside, zone }. The fire starts in the centre
// aisle (IGNITION) and spreads; each bay vents once its glass fails; the roof
// burns from the front back.
export function fireSources({ mobile = false, seed = 35 } = {}) {
  const r = rng(seed), out = [];
  const dist = (x, z) => Math.hypot(x - IGNITION[0], z - IGNITION[1]);
  const indoor = (x, z) => dist(x, z) / SPREAD.speed + r() * 2;
  const angle = () => r() * Math.PI * 2;
  const tops = FIXTURES.filter(f => f.kind !== 'mat' && f.h < 2.3);
  const fixtureAt = (x, z) => tops.find(f => x > f.box[0] && x < f.box[1] && z > f.box[2] && z < f.box[3]);
  const push = (base, w, h, lean, wind, start, outside, zone = 0) => out.push({ base, w, h, lean, wind, start, outside, zone });
  const cx = v => THREE.MathUtils.clamp(v, BUILDING.x[0] + 0.25, BUILDING.x[1] - 0.25), cz = v => THREE.MathUtils.clamp(v, BUILDING.z[0] + 0.25, BUILDING.z[1] - 0.25);

  // Floor grid across the whole building (sales floor and back of house).
  const sp = mobile ? 2.0 : 1.3;
  for (let x = BUILDING.x[0] + 0.5; x < BUILDING.x[1] - 0.3; x += sp) for (let z = BUILDING.z[0] + 0.5; z < BUILDING.z[1] - 0.3; z += sp) {
    const jx = cx(x + (r() - 0.5) * sp * 0.7), jz = cz(z + (r() - 0.5) * sp * 0.7);
    const fix = fixtureAt(jx, jz), by = F + (fix ? fix.h : 0), room = CEIL_Y - by;
    for (let k = 0; k < (mobile ? 1 : 2); k++) {
      const h = room * (k ? 0.55 + 0.35 * r() : 0.8 + 0.45 * r()), a = angle(), lean = 0.25 + Math.max(0, h - room) * 1.4;
      push([cx(jx + (r() - 0.5) * 0.3), by, cz(jz + (r() - 0.5) * 0.3)], sp * (0.6 + 0.35 * r()) * (k ? 0.7 : 1), h, [Math.cos(a) * lean, 0, Math.sin(a) * lean], 0, indoor(jx, jz), false);
    }
  }
  // Along the top of each fixture.
  for (const f of tops) {
    const [x0, x1, z0, z1] = f.box, along = x1 - x0 >= z1 - z0, L = along ? x1 - x0 : z1 - z0;
    const n = Math.max(1, Math.round(L / (mobile ? 1.6 : 0.9)));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = along ? x0 + t * (x1 - x0) : (x0 + x1) / 2, z = along ? (z0 + z1) / 2 : z0 + t * (z1 - z0);
      const room = CEIL_Y - (F + f.h), h = room * (0.85 + 0.4 * r()), a = angle(), lean = 0.3 + Math.max(0, h - room) * 1.4;
      push([x, F + f.h, z], 0.8 + 0.4 * r(), h, [Math.cos(a) * lean, 0, Math.sin(a) * lean], 0, indoor(x, z), false);
    }
  }
  // Venting from each opening once its glass fails: out of the head of the opening, over the fascia.
  OPENINGS.forEach((o, oi) => {
    const n = Math.max(2, Math.round(o.w / (mobile ? 0.8 : 0.45))), gt = glassTime(oi);
    for (let i = 0; i < n; i++) {
      const z = o.z0 + (i + 0.5 + (r() - 0.5) * 0.6) * o.w / n;
      push([S.glassX + 0.22, S.headY - 0.3 - r() * 0.2, z], 1.2 + 0.7 * r(), 1.4 + 1.4 * r(), [0.25 + 0.3 * r(), 0, (r() - 0.5) * 0.5], 1, gt + 0.2 + r() * 1.5, true);
    }
  });
  // Across the roof: a dense layer of low flames with taller ones scattered through.
  const rs = mobile ? 3.0 : 2.0;
  for (let x = SHELL.x[0] + 0.6; x < SHELL.x[1] - 0.4; x += rs) for (let z = SHELL.z[0] + 0.6; z < SHELL.z[1] - 0.4; z += rs) {
    const jx = THREE.MathUtils.clamp(x + (r() - 0.5) * rs * 0.9, SHELL.x[0] + 0.3, SHELL.x[1] - 0.3), jz = THREE.MathUtils.clamp(z + (r() - 0.5) * rs * 0.9, SHELL.z[0] + 0.3, SHELL.z[1] - 0.3);
    const a = angle(), lean = 0.3 + r() * 0.6;
    const hd = holeDist(jx, jz), skip = r() < (hd > 1.6 ? 0.45 : 0), tall = r() < (hd < 1.6 ? 0.55 : 0.2);
    if (skip) continue;   // the intact back of the roof smokes more than it burns
    const h = (tall ? 3.5 + 3.5 * r() * r() : 1.0 + 1.6 * r()) * (hd < 1.6 ? 1.15 : 0.6);
    push([jx, ROOF_Y, jz], (tall ? 1.8 + r() : 1.2 + r()) * (0.7 + 0.5 * r()), h, [Math.cos(a) * lean, 0, Math.sin(a) * lean], 1,
      TIMELINE.glass[1] + 4 + Math.max(0, 9.8 - jx) * 0.9 + r() * 3, true, hd < 1.05 ? 1 : 0);
  }
  return out;
}

function flameGeometry(list) {
  const base = new THREE.PlaneGeometry(1, 1, 1, 6), g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.getAttribute('position')); g.setAttribute('uv', base.getAttribute('uv'));
  const B = new Float32Array(list.length * 3), Sh = new Float32Array(list.length * 4), L = new Float32Array(list.length * 4), Z = new Float32Array(list.length), r = rng(list.length * 7 + 1);
  list.forEach((s, i) => { B.set(s.base, i * 3); Sh.set([s.w, s.h, r(), s.start], i * 4); L.set([...s.lean, s.wind], i * 4); Z[i] = s.zone; });
  g.setAttribute('aBase', new THREE.InstancedBufferAttribute(B, 3));
  g.setAttribute('aShape', new THREE.InstancedBufferAttribute(Sh, 4));
  g.setAttribute('aLean', new THREE.InstancedBufferAttribute(L, 4));
  g.setAttribute('aZone', new THREE.InstancedBufferAttribute(Z, 1));
  g.instanceCount = list.length;
  return g;
}

export function buildStoreFire({ mobile = false, start = START.full, reducedMotion = false } = {}) {
  const g = new THREE.Group();
  g.name = 'Store-fire';
  g.rotation.y = S.heading;
  const U = { uTime: { value: start }, uGrow: { value: SPREAD.grow }, uWind: { value: new THREE.Vector3() }, uDay: { value: 0 }, uPx: { value: 800 },
    uLife: { value: 1 }, uDrop: { value: 0 }, uGray: { value: 0 } };
  const shader = (vert, frag, extra = {}, opts = {}) => new THREE.ShaderMaterial({
    uniforms: { ...U, ...extra }, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...opts
  });
  const add = (o, name, order) => { o.name = name; o.renderOrder = order; o.frustumCulled = false; o.castShadow = o.receiveShadow = false; g.add(o); return o; };

  const sources = fireSources({ mobile });
  const inside = sources.filter(s => !s.outside), outside = sources.filter(s => s.outside);
  const near = { value: new THREE.Vector2(0.7, 3.2) };
  // Outside, the flames die out as the fire burns down; inside, it smoulders.
  const outLife = { value: 1 };
  const flameMat = (gain, life = U.uLife) => shader(FLAME_VERT, FLAME_FRAG, { uGain: { value: gain }, uDepthCut: { value: 0.3 }, uNear: near, uLife: life }, { blending: THREE.AdditiveBlending });
  const inGeo = flameGeometry(inside);
  add(new THREE.Mesh(inGeo, flameMat(0.45)), 'Fire-flames-inside', 10);
  const outGeo = flameGeometry(outside);
  const outMat = flameMat(0.85, outLife);
  add(new THREE.Mesh(outGeo, outMat), 'Fire-flames-outside', 10);
  // Depth for the flames' cores outdoors, so the property blur keeps them sharp against the sky.
  add(new THREE.Mesh(outGeo, shader(FLAME_VERT, FLAME_FRAG, { uGain: { value: 1 }, uDepthCut: { value: 0.3 }, uNear: near, uLife: outLife },
    { defines: { DEPTH_ONLY: '' }, colorWrite: false, depthWrite: true })), 'Fire-flames-outside-depth', 11);

  // Ceiling: a dark hot-smoke layer with flames rolling through it, and a thinner layer below.
  const [x0, x1] = BUILDING.x, [z0, z1] = BUILDING.z;
  const sheets = [];
  const sheet = (dy, mat, name, order) => {
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, 1); geo.rotateX(Math.PI / 2); geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const m = add(new THREE.Mesh(geo, mat), name, order); m.position.y = CEIL_Y + dy; sheets.push([m, dy]); return m;
  };
  const ceilLevel = { value: 0 };
  sheet(-0.04, shader(SHEET_VERT, SMOKE_LAYER_FRAG, { uLevel: ceilLevel, uOpacity: { value: 0.82 }, uGlow: { value: 1 } }), 'Fire-smoke-ceiling', 8);
  sheet(-0.38, shader(SHEET_VERT, SMOKE_LAYER_FRAG, { uLevel: ceilLevel, uOpacity: { value: 0.32 }, uGlow: { value: 0.6 } }), 'Fire-smoke-layer', 8);
  const rollover = sheet(-0.2, shader(SHEET_VERT, ROLLOVER_FRAG, { uLevel: ceilLevel, uGain: { value: 0.55 } }, { blending: THREE.AdditiveBlending }), 'Fire-rollover', 9);

  // Smoke: pouring from each opening once its glass fails, through the roof, and out of the hole.
  const r = rng(91), nSmoke = mobile ? 90 : 240;
  const base = new THREE.PlaneGeometry(1, 1), sg = new THREE.InstancedBufferGeometry();
  sg.index = base.index; sg.setAttribute('position', base.getAttribute('position')); sg.setAttribute('uv', base.getAttribute('uv'));
  const O = new Float32Array(nSmoke * 4), Lf = new Float32Array(nSmoke * 4), Pu = new Float32Array(nSmoke * 3);
  const H = ROOF.hole;
  for (let i = 0; i < nSmoke; i++) {
    const k = r();
    if (k < 0.32) {          // out of an opening, rolling up the facade
      const oi = (r() * OPENINGS.length) | 0, o = OPENINGS[oi];
      O.set([S.glassX + 0.4, S.headY - 0.1, o.z0 + r() * o.w, r()], i * 4); Pu.set([1.6 + r(), 0.3, 0], i * 3);
      Lf.set([12 + 6 * r(), glassTime(oi) + 0.4 + r() * 2, 1.4 + r(), 9 + 6 * r()], i * 4);
    } else if (k < 0.72) {   // through the roof
      O.set([SHELL.x[0] + r() * (SHELL.x[1] - SHELL.x[0]), ROOF_Y + 0.4, SHELL.z[0] + r() * (SHELL.z[1] - SHELL.z[0]), r()], i * 4); Pu.set([0, 0.5, 0], i * 3);
      Lf.set([14 + 8 * r(), TIMELINE.glass[1] + 6 + r() * 8, 2 + 1.5 * r(), 10 + 8 * r()], i * 4);
    } else {                 // the hole: a thick column once the roof is in
      const a = r() * 6.283, d = Math.sqrt(r()) * 0.8;
      O.set([H.cx + Math.cos(a) * H.rx * d, ROOF_Y, H.cz + Math.sin(a) * H.rz * d, r()], i * 4); Pu.set([0, 2.5, 0], i * 3);
      Lf.set([13 + 7 * r(), TIMELINE.roof + 0.6 + r() * 3, 3 + 2 * r(), 12 + 9 * r()], i * 4);
    }
  }
  sg.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(O, 4));
  sg.setAttribute('aLife', new THREE.InstancedBufferAttribute(Lf, 4));
  sg.setAttribute('aPush', new THREE.InstancedBufferAttribute(Pu, 3));
  sg.instanceCount = nSmoke;
  add(new THREE.Mesh(sg, shader(SMOKE_VERT, SMOKE_FRAG)), 'Fire-smoke-plume', 9);

  // Embers from the openings, the roof and the hole.
  const nEmber = mobile ? 220 : 700, E = new Float32Array(nEmber * 4), ES = new Float32Array(nEmber);
  for (let i = 0; i < nEmber; i++) {
    const k = r();
    if (k < 0.3) { const oi = (r() * OPENINGS.length) | 0, o = OPENINGS[oi]; E.set([S.glassX + 0.5, S.headY + 0.2, o.z0 + r() * o.w, r()], i * 4); ES[i] = glassTime(oi) + 1; }
    else if (k < 0.7) { E.set([SHELL.x[0] + r() * (SHELL.x[1] - SHELL.x[0]), ROOF_Y + 0.5, SHELL.z[0] + r() * (SHELL.z[1] - SHELL.z[0]), r()], i * 4); ES[i] = TIMELINE.glass[1] + 8; }
    else { E.set([H.cx + (r() - 0.5) * H.rx * 1.4, ROOF_Y, H.cz + (r() - 0.5) * H.rz * 1.4, r()], i * 4); ES[i] = TIMELINE.roof + 1; }
  }
  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nEmber * 3), 3));
  eg.setAttribute('aEmber', new THREE.BufferAttribute(E, 4));
  eg.setAttribute('aStart', new THREE.BufferAttribute(ES, 1));
  add(new THREE.Points(eg, shader(EMBER_VERT, EMBER_FRAG, {}, { blending: THREE.AdditiveBlending })), 'Fire-embers', 12);

  // Firelight: flickering point lights (no shadows); phones get two. On desktop
  // a light inside the storefront throws the mullions' and posts' shadows out
  // across the walk and the lot.
  const LIGHTS = mobile
    ? [{ p: [4, 2.6, 0], i: 70, where: 'in' }, { p: [12.5, 4.5, 0.8], i: 260, where: 'out' }]
    : [{ p: [1.0, 2.6, -2.0], i: 32, where: 'in' }, { p: [5.0, 2.6, 3.5], i: 32, where: 'in' }, { p: [7.8, 2.4, -3.0], i: 32, where: 'in' },
      { p: [12.0, 3.8, 0.8], i: 120, where: 'out' }, { p: [ROOF.hole.cx, 8.0, ROOF.hole.cz], i: 200, where: 'roof' }];
  const lights = LIGHTS.map((L, k) => {
    const l = new THREE.PointLight(0xff7b2e, 0, 40, 2);
    l.position.set(...L.p); l.name = 'Fire-light'; l.castShadow = false; l.userData = { base: L.i, where: L.where, phase: k * 1.7 };
    g.add(l); return l;
  });
  if (!mobile) {
    const spot = new THREE.SpotLight(0xff7a2a, 0, 45, 1.25, 0.85, 2);
    spot.name = 'Fire-light'; spot.position.set(S.glassX - 1.6, 2.7, 0.8); spot.target.position.set(S.glassX + 12, 0.2, 0.8);
    spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.camera.near = 0.5; spot.shadow.camera.far = 45; spot.shadow.bias = -0.0006; spot.shadow.normalBias = 0.03;
    spot.userData = { base: 420, where: 'in', phase: 4.4 };
    g.add(spot, spot.target); lights.push(spot);
  }

  // The building's damage.
  const damage = buildFireDamage({ mobile });
  g.add(damage.group);

  // Power cut and charring: materials of the interior and the storefront.
  const interiorMats = new Map(), storefront = [];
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
  function cutPower(interiorGroups = [], storefrontGroups = []) {
    for (const grp of interiorGroups) grp?.traverse(o => {
      if (!o.isMesh || /^Fire-/.test(o.name)) return;
      for (const m of [].concat(o.material)) if (m && !interiorMats.has(m)) interiorMats.set(m, { color: m.color ? m.color.clone() : null, emissive: m.emissiveIntensity ?? 0 });
    });
    for (const grp of storefrontGroups) if (grp) storefront.push(grp);
  }

  // Into the page: interior flames stand on what is really there, the roof deck
  // is replaced by panels that can fall in, the damage hooks onto the storefront.
  function attach({ root = null, interior = null, storefrontGroup = null, cut = null, frame = null } = {}) {
    cutPower([interior], [storefrontGroup]);
    g.updateMatrixWorld(true);
    let ceilY = CEIL_Y;
    const ic = interior?.getObjectByName('Interior-ceiling');
    if (ic) { ic.updateMatrixWorld(true); ceilY = g.worldToLocal(ic.getWorldPosition(new THREE.Vector3())).y; }
    sheets.forEach(([m, dy]) => { m.position.y = ceilY + dy; });
    if (interior) {
      // Each inside flame starts on the floor or the fixture really below it.
      const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), hits = [];
      interior.updateMatrixWorld(true);
      interior.traverse(o => { if (o.isMesh && o.visible && !/ceiling|LED-panel|Blockout-coffer|Blockout-bulkhead/i.test(o.name)) hits.push(o); });
      const B = inGeo.getAttribute('aBase'), Sh = inGeo.getAttribute('aShape');
      for (let i = 0; i < B.count; i++) {
        ray.set(g.localToWorld(new THREE.Vector3(B.getX(i), ceilY - 0.05, B.getZ(i))), down); ray.far = ceilY;
        const h = ray.intersectObjects(hits, false)[0], y = h ? g.worldToLocal(h.point.clone()).y : F, room = Math.max(0.3, ceilY - y);
        B.setY(i, y); Sh.setY(i, THREE.MathUtils.clamp(Sh.getY(i), room * 0.7, room * 1.3));
      }
      B.needsUpdate = Sh.needsUpdate = true;
    }
    // Replace the model's roof deck: sample its colour, then cut its triangles out.
    let roofDeck = null;
    if (root && cut && frame) {
      const [bx0, by0, bz0, bx1, by1, bz1] = ROOF.cut, v = new THREE.Vector3(), M = new THREE.Matrix4(), meshes = [];
      root.traverse(o => { if (o.isMesh && !o.isInstancedMesh) { for (let a = o; a; a = a.parent) if (a === g || a === interior || a === storefrontGroup) return; meshes.push(o); } });
      for (const o of meshes) {
        const pos = o.geometry?.attributes?.position, uv = o.geometry?.attributes?.uv, map = o.material?.map;
        if (roofDeck || !pos || !uv || !map?.image) continue;
        M.multiplyMatrices(frame, o.matrixWorld);
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(M);
          if (v.x < bx0 || v.x > bx1 || v.y < by0 || v.y > by1 || v.z < bz0 || v.z > bz1) continue;
          try {
            const c = document.createElement('canvas'); c.width = c.height = 1; const cx = c.getContext('2d');
            const img = map.image, u = uv.getX(i), w = uv.getY(i), sx = Math.floor(THREE.MathUtils.clamp(u, 0, 0.999) * img.width), sy = Math.floor(THREE.MathUtils.clamp(map.flipY ? 1 - w : w, 0, 0.999) * img.height);
            cx.drawImage(img, sx, sy, 1, 1, 0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data;
            roofDeck = { color: new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace).multiply(o.material.color), roughness: o.material.roughness ?? 0.9 };
          } catch { roofDeck = { color: new THREE.Color(0xd5d8dd), roughness: 0.9 }; }
          break;
        }
      }
      if (roofDeck) { let n = 0; for (const o of meshes) n += cut(o, frame, [ROOF.cut]); roofDeck.cut = n; }
    }
    damage.attach({ storefront: storefrontGroup, interior, interiorCeilingY: ceilY, roofDeck });
    return { roofTriangles: roofDeck?.cut || 0 };
  }

  let time = start;
  const windLocal = new THREE.Vector3(), inv = new THREE.Quaternion();
  let env = { wind: null, day: 0, px: 800, camera: null };
  const camLocal = new THREE.Vector3();
  function apply() {
    // From inside the building the room's own fire is what you see: the roof
    // and hole flames and the ceiling fire count for less, so it is not a wall of white.
    let indoors = 0;
    if (env.camera) {
      g.updateMatrixWorld(); camLocal.copy(env.camera.position); g.worldToLocal(camLocal);
      indoors = camLocal.x > BUILDING.x[0] && camLocal.x < BUILDING.x[1] && camLocal.z > BUILDING.z[0] && camLocal.z < BUILDING.z[1] && camLocal.y < ROOF.deckY ? 1 : 0;
    }
    outMat.uniforms.uGain.value = 0.85 * (1 - 0.65 * indoors);
    rollover.material.uniforms.uGain.value = 0.55 * (1 - 0.35 * indoors);
    const t = time, life = fireLife(t), lv = fireLevels(t), drop = smooth(TIMELINE.roof, TIMELINE.roof + 2.5, t);
    U.uTime.value = t; U.uLife.value = life; U.uDrop.value = drop; U.uDay.value = env.day; U.uPx.value = env.px;
    outLife.value = 1 - smooth(TIMELINE.decay[0] - 10, TIMELINE.decay[0] + 50, t);
    U.uGray.value = smooth(TIMELINE.decay[0] - 20, TIMELINE.decay[1], t);
    if (env.wind) { g.updateMatrixWorld(); g.getWorldQuaternion(inv).invert(); windLocal.copy(env.wind).applyQuaternion(inv); windLocal.y = 0; U.uWind.value.copy(windLocal); }
    ceilLevel.value = smooth(TIMELINE.flashover * 0.4, TIMELINE.flashover, t) * (1 - smooth(TIMELINE.roof, TIMELINE.roof + 30, t) * 0.6) * life;
    const flash = 1 + damage.flash(t);
    for (const l of lights) {
      const ph = l.userData.phase, f = 0.72 + 0.14 * Math.sin(t * 11.3 + ph) + 0.08 * Math.sin(t * 23.7 + 2 * ph) + 0.06 * Math.sin(t * 4.1 + 3 * ph);
      const lev = l.userData.where === 'in' ? lv.inside * life : (l.userData.where === 'roof' ? lv.outside * (0.55 + 0.9 * drop) : lv.outside) * Math.max(outLife.value, 0.05);
      // firelight counts for less in full daylight
      l.intensity = l.userData.base * f * lev * flash * (1 - 0.6 * env.day);
      l.color.setHex(life < 0.6 ? 0xff4a18 : 0xff7b2e);
    }
    const power = smooth(TIMELINE.flashover - 2, TIMELINE.flashover + 1, t);
    const char = Math.min(0.96, lv.inside * 0.55 + 0.41 * smooth(TIMELINE.flashover, TIMELINE.decay[1], t));
    applyPower(power, char);
    damage.update(t, { wind: windLocal, day: env.day, px: env.px, level: lv.inside * life, power, char });
    return lv;
  }
  function update(dt, e = {}) {
    env = { ...env, ...e };
    time += dt * (reducedMotion ? 0.4 : 1);
    return apply();
  }
  function setTime(t) { time = t; return apply(); }

  return {
    group: g, lights, damage, update, setTime, attach, cutPower, levels: fireLevels,
    get time() { return time; },
    stats: () => `${inside.length} flames inside, ${outside.length} outside, ${nSmoke} smoke puffs, ${nEmber} embers, ${lights.length} lights; ${damage.stats()}; starts at ${start} s`
  };
}
