import * as THREE from '../vendor/three.module.js';
import { STOREFRONT as S } from './storefront.js';
import { NOISE, OUTPUT } from './fire-glsl.js';

// What the fire does to the building, as a timeline in seconds since
// ignition (?fire=spread starts at 0; ?fire=1 joins at START.full; ?fire=ruins
// at the smouldering end; ?fire=<seconds> anywhere). Every effect is a pure
// function of that time, so any moment can be shown directly:
//
//   flashover  the room ignites, the power fails (scripts/store-fire.js)
//   glass      the storefront bays burst one after another: glass falls out
//              and in, a fireball rolls out of each opening, sparks
//   ceiling    the 2 x 4 lay-in grid drops tile by tile onto the floor and the
//              fixtures, exposing the steel bar joists and the roof deck
//   roof       the roof over the sales floor collapses into the building
//   fascia     burning pieces of the fascia drop onto the walk
//   sign       the FoodMart sign tips out, hangs, and falls onto the walk
//   decay      the fire burns down to a smouldering, blackened shell
//
// It is a visual effect, not a structural or fire-behaviour model; timings
// and amounts are chosen to look right.
export const TIMELINE = Object.freeze({
  flashover: 14,
  glass: Object.freeze([16, 22]),
  ceiling: Object.freeze([19, 50]),
  roof: 54,
  fascia: 60,
  sign: 66,
  decay: Object.freeze([190, 280])
});
export const START = Object.freeze({ spread: 0, full: 40, ruins: 300 });
export const IGNITION = Object.freeze([3.0, 2.0]); // centre aisle, middle of the sales floor (store frame x, z)

const G = 9.81;
const F = S.floorY;
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// The storefront's openings (eight bays and the door pair), north to south, and
// when each one's glass fails: first the bays nearest the fire.
export const OPENINGS = Object.freeze([...S.bays.map(b => b.z), S.doorZ].sort((a, b) => a[0] - b[0])
  .map(([z0, z1], i) => Object.freeze({ z0, z1, zc: (z0 + z1) / 2, w: z1 - z0, door: z0 === S.doorZ[0] })));
export function glassTime(i, seed = 7) {
  const o = OPENINGS[i], r = rng(seed + i * 31)();
  return TIMELINE.glass[0] + Math.min(1, Math.abs(o.zc - IGNITION[1]) / 6) * (TIMELINE.glass[1] - TIMELINE.glass[0] - 1) + r;
}
export const openingAt = z => OPENINGS.findIndex(o => z >= o.z0 - 0.02 && z <= o.z1 + 0.02);

// The model's roof deck (probed from shortstop_detailed.glb: one flat sheet at
// y 4.48 inside a parapet at ~4.95, rooftop units over the back half) is cut
// out and rebuilt as panels, so part of it can fall in. The hole is over the
// front of the sales floor, clear of the rooftop units and the dome vent.
export const ROOF = Object.freeze({
  deckY: 4.48, thick: 0.12, panel: 1.6,
  x: Object.freeze([-6.01, 9.7]), z: Object.freeze([-9.53, 9.78]),
  cut: Object.freeze([-6.2, 4.40, -9.7, 9.9, 4.56, 9.95]),   // [x0, y0, z0, x1, y1, z1]: the deck's triangles only
  hole: Object.freeze({ cx: 5.9, cz: -0.2, rx: 3.4, rz: 4.6 })
});
export const holeDist = (x, z, H = ROOF.hole) => Math.hypot((x - H.cx) / H.rx, (z - H.cz) / H.rz); // < 1 inside the hole

// Ballistic flight that lands and stays: position and how far through the fall.
// p0, v: start and velocity; rest: height it lands at; returns [x, y, z, landed 0/1, tLand].
export function fall(p0, v, rest, dt) {
  const tl = (v[1] + Math.sqrt(v[1] * v[1] + 2 * G * Math.max(0, p0[1] - rest))) / G, t = Math.min(dt, tl);
  return [p0[0] + v[0] * t, Math.max(rest, p0[1] + v[1] * t - 0.5 * G * t * t), p0[2] + v[2] * t, dt >= tl ? 1 : 0, tl];
}

// ---------------------------------------------------------------- shaders
const BURST_VERT = /* glsl */`
attribute vec3 aOrigin, aVel;
attribute vec2 aTime;     // birth (s since ignition), life (s)
uniform float uTime, uPx;
uniform vec3 uWind;
varying float vFade;
void main() {
  float age = uTime - aTime.x;
  if (age < 0.0 || age > aTime.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vFade = 0.0; return; }
  float k = 1.0 - exp(-2.2 * age);
  vec3 p = aOrigin + aVel * k / 2.2 + vec3(0.0, 1.6 * age - 2.2 * k * k, 0.0) + uWind * age * 0.7;
  vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
  vFade = (1.0 - age / aTime.y) * (0.65 + 0.35 * sin(uTime * 31.0 + aOrigin.x * 17.0 + aOrigin.z * 9.0));
  gl_PointSize = clamp(uPx * 0.05 / -mv.z, 1.0, 7.0);
  gl_Position = projectionMatrix * mv;
}`;
const BURST_FRAG = /* glsl */`
varying float vFade;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0 || vFade < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(1.0, 0.32, 0.04), vec3(1.0, 0.9, 0.6), 1.0 - d) * vFade * 2.2, 1.0);
  ${OUTPUT}
}`;
// A rolling fireball (rollout) from an opening as its glass gives way, or a
// cloud of dust and smoke: camera-facing puffs that grow, rise and fade.
const PUFF_VERT = /* glsl */`
attribute vec3 aOrigin, aDir;
attribute vec4 aPuff;     // birth, life, start size, end size
uniform float uTime;
varying vec2 vUv;
varying float vAge, vSeed;
void main() {
  float age = (uTime - aPuff.x) / aPuff.y;
  if (age < 0.0 || age > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vAge = -1.0; return; }
  float k = 1.0 - exp(-2.6 * age * aPuff.y);
  vec3 p = aOrigin + aDir * k + vec3(0.0, 1.2 * age * aPuff.y + 0.4 * age * age * aPuff.y * aPuff.y, 0.0);
  float size = mix(aPuff.z, aPuff.w, 1.0 - exp(-3.0 * age));
  vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
  float r = aOrigin.x * 3.1 + aOrigin.z * 1.7; mat2 rot = mat2(cos(r), -sin(r), sin(r), cos(r));
  mv.xy += rot * (uv - 0.5) * size;
  vUv = uv; vAge = age; vSeed = fract(aOrigin.x * 7.31 + aOrigin.z * 3.17);
  gl_Position = projectionMatrix * mv;
}`;
const FIREBALL_FRAG = /* glsl */`
uniform float uTime;
varying vec2 vUv;
varying float vAge, vSeed;
${NOISE}
void main() {
  if (vAge < 0.0) discard;
  float n = fbm(vUv * 3.0 + vSeed * 9.0 + vec2(0.0, -uTime * 1.5));
  float r = length(vUv - 0.5) * 2.0 + (n - 0.5) * 0.8;
  float shape = 1.0 - smoothstep(0.35, 1.0, r);
  float heat = shape * (1.25 - vAge * 1.1) * (0.7 + 0.6 * n);
  gl_FragColor = vec4(fireRamp(heat) * shape * (1.0 - smoothstep(0.55, 1.0, vAge)) * 1.3, 1.0);
  ${OUTPUT}
}`;
const DUST_FRAG = /* glsl */`
uniform float uTime, uDay;
varying vec2 vUv;
varying float vAge, vSeed;
${NOISE}
void main() {
  if (vAge < 0.0) discard;
  float n = fbm(vUv * 2.4 + vSeed * 11.0 + vec2(0.0, -uTime * 0.2));
  float a = (1.0 - smoothstep(0.3, 1.0, length(vUv - 0.5) * 2.0 + (n - 0.5) * 0.7)) * (1.0 - smoothstep(0.35, 1.0, vAge)) * smoothstep(0.0, 0.05, vAge) * 0.85;
  if (a < 0.004) discard;
  vec3 col = mix(vec3(0.05, 0.045, 0.04), vec3(0.32, 0.3, 0.28), uDay) * (0.7 + 0.6 * n) + vec3(1.0, 0.4, 0.1) * (1.0 - smoothstep(0.0, 0.25, vAge)) * 0.6 * (1.0 - uDay * 0.7);
  gl_FragColor = vec4(col, a);
  ${OUTPUT}
}`;

// Soot plume above an opening: black at the head of the opening, rising in
// tongues and fading up the fascia.
function sootTexture(seed) {
  const data = new Uint8Array(128 * 128 * 4), r = rng(seed);
  const ph = [r() * 6, r() * 6, r() * 6];
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const u = x / 127, v = y / 127;      // DataTexture rows run bottom (v = 0) to top
    const edge = Math.sin(u * Math.PI);
    const tongues = 0.55 + 0.25 * Math.sin(u * 9 + ph[0]) + 0.15 * Math.sin(u * 23 + ph[1]) + 0.08 * Math.sin(u * 51 + ph[2]);
    const reach = Math.max(0, tongues * (0.35 + 0.65 * edge));
    const a = Math.max(0, Math.min(1, (reach - v) / Math.max(0.05, reach))) ** 0.7 * (0.55 + 0.45 * edge);
    const i = (y * 128 + x) * 4; data[i] = 14; data[i + 1] = 11; data[i + 2] = 9; data[i + 3] = Math.round(a * 255);
  }
  const t = new THREE.DataTexture(data, 128, 128, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- the build
export function buildFireDamage({ mobile = false, seed = 66 } = {}) {
  const group = new THREE.Group(); group.name = 'Fire-damage';
  const r = rng(seed);
  const U = { uTime: { value: 0 }, uPx: { value: 800 }, uWind: { value: new THREE.Vector3() }, uDay: { value: 0 } };
  const glassT = OPENINGS.map((o, i) => glassTime(i));
  const events = [];   // { t, kind, at: [x, y, z], strength } for flashes and sparks
  const add = (o, name, order = 0) => { o.name = name; o.renderOrder = order; o.frustumCulled = false; group.add(o); return o; };
  const v3 = () => new THREE.Vector3();

  // ---- glass shards (outward onto the walk, some inward onto the floor)
  const perOpening = mobile ? 16 : 55, shards = [];
  OPENINGS.forEach((o, i) => {
    for (let k = 0; k < perOpening; k++) {
      const out = r() < 0.72, kick = r() < 0.25;
      const y0 = kick ? F + 0.1 + r() * (S.railY - F - 0.15) : S.railY + r() * (S.headY - S.railY - 0.05);
      shards.push({
        t0: glassT[i] + r() * 0.25, p0: [S.glassX + (out ? 0.02 : -0.05), y0, o.z0 + 0.05 + r() * (o.w - 0.1)],
        v: out ? [0.6 + r() * 2.4, r() * 1.6 - 0.2, (r() - 0.5) * 1.6] : [-(0.3 + r() * 1.2), r() * 0.8, (r() - 0.5) * 1.0],
        rest: out ? S.walkY + 0.004 : F + 0.004, spin: [r() * 14 - 7, r() * 14 - 7, r() * 14 - 7], yaw: r() * 6.28, s: 0.6 + r() * 1.3
      });
    }
    events.push({ t: glassT[i], kind: 'glass', at: [S.glassX + 0.3, S.headY - 0.5, o.zc], strength: 0.6 });
  });
  const shardGeo = new THREE.BufferGeometry();
  shardGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.05, -0.035, 0, 0.065, -0.02, 0, -0.01, 0.075, 0, 0.03, 0.04, 0], 3));
  shardGeo.setIndex([0, 1, 2, 1, 3, 2]); shardGeo.computeVertexNormals();
  const shardMat = new THREE.MeshStandardMaterial({ color: 0xd2e6e2, metalness: 0.6, roughness: 0.06, transparent: true, opacity: 0.78, side: THREE.DoubleSide, envMapIntensity: 1.6 });
  const shardMesh = add(new THREE.InstancedMesh(shardGeo, shardMat, shards.length), 'Fire-glass-shards');

  // ---- fireballs rolling out of each opening, and dust when the roof falls
  const puffs = (list, frag, blending, name, order) => {
    const base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
    g.index = base.index; g.setAttribute('position', base.getAttribute('position')); g.setAttribute('uv', base.getAttribute('uv'));
    const O = new Float32Array(list.length * 3), D = new Float32Array(list.length * 3), P = new Float32Array(list.length * 4);
    list.forEach((q, i) => { O.set(q.o, i * 3); D.set(q.d, i * 3); P.set(q.p, i * 4); });
    g.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(O, 3)); g.setAttribute('aDir', new THREE.InstancedBufferAttribute(D, 3)); g.setAttribute('aPuff', new THREE.InstancedBufferAttribute(P, 4));
    g.instanceCount = list.length;
    return add(new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uDay: U.uDay }, vertexShader: PUFF_VERT, fragmentShader: frag, transparent: true, depthWrite: false, blending, side: THREE.DoubleSide })), name, order);
  };
  const balls = [];
  OPENINGS.forEach((o, i) => { for (let k = 0; k < (mobile ? 2 : 4); k++) balls.push({ o: [S.glassX + 0.25, S.headY - 0.55 - r() * 0.5, o.zc + (r() - 0.5) * o.w * 0.6], d: [2.6 + r() * 1.4, 0.3, (r() - 0.5) * 0.8], p: [glassT[i] + 0.04 + k * 0.16, 1.4 + r() * 0.6, 0.8 + r() * 0.4, 3.2 + r() * 1.6] }); });
  puffs(balls, FIREBALL_FRAG, THREE.AdditiveBlending, 'Fire-rollout', 11);

  // ---- sparks: a burst at every failure
  const sparks = [];
  const burst = (t, at, n, speed, spread = 1) => { for (let k = 0; k < n; k++) { const a = r() * 6.283, e = r() * 1.2 - 0.2; sparks.push({ o: at.map((c, j) => c + (r() - 0.5) * (j === 1 ? 0.3 : spread)), v: [Math.cos(a) * Math.cos(e) * speed * (0.4 + r()), Math.sin(e) * speed * (0.5 + r()) + 1, Math.sin(a) * Math.cos(e) * speed * (0.4 + r())], t: [t + r() * 0.4, 1.5 + r() * 3] }); } };

  // ---- soot plumes on the fascia above each opening
  const fasciaX = S.wallX + S.fasciaDepth + 0.006, fy0 = S.fasciaY[0], fh = S.fasciaY[1] - S.fasciaY[0];
  const soot = OPENINGS.map((o, i) => {
    const mat = new THREE.MeshBasicMaterial({ map: sootTexture(seed + i), transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false });
    const m = add(new THREE.Mesh(new THREE.PlaneGeometry(o.w + 0.9, fh + 0.02), mat), 'Fire-soot-fascia');
    m.rotation.y = Math.PI / 2; m.position.set(fasciaX, fy0 + fh / 2, o.zc);
    return { mat, t: glassT[i] };
  });

  // ---- burning pieces of the fascia dropping onto the walk
  const chunks = [];
  for (let k = 0; k < (mobile ? 24 : 70); k++) {
    const o = OPENINGS[(r() * OPENINGS.length) | 0], t0 = TIMELINE.fascia + r() * 40;
    chunks.push({ t0, p0: [S.wallX + 0.1 + r() * S.fasciaDepth, S.fasciaY[0] + r() * 0.3, o.z0 + r() * o.w], v: [0.4 + r() * 1.4, r() * 0.6, (r() - 0.5) * 0.8],
      rest: S.walkY + 0.015, spin: [r() * 8 - 4, r() * 8 - 4, r() * 8 - 4], yaw: r() * 6.28, glow: r() < 0.25,
      plank: r() < 0.4, s: [0.1 + r() * 0.28, 0.03 + r() * 0.05, 0.06 + r() * 0.2] });
    if (k % 6 === 0) events.push({ t: t0 + 0.7, kind: 'chunk', at: [S.wallX + 0.9, S.walkY + 0.1, o.zc], strength: 0.15 });
  }
  // Charred lumps (squashed, irregular) and pieces of panel; a quarter still glowing.
  const lumpGeo = new THREE.DodecahedronGeometry(0.6, 0), chunkGeo = new THREE.BoxGeometry(1, 1, 1);
  { const pos = lumpGeo.attributes.position; for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * (0.8 + r() * 0.5), pos.getY(i) * (0.7 + r() * 0.5), pos.getZ(i) * (0.8 + r() * 0.5)); lumpGeo.computeVertexNormals(); }
  const charMat = new THREE.MeshStandardMaterial({ color: 0x12100e, roughness: 0.97 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x100806, roughness: 0.95, emissive: 0xff3c0c, emissiveIntensity: 1.2 });
  const chunkDark = add(new THREE.InstancedMesh(lumpGeo, charMat, chunks.filter(c => !c.glow && !c.plank).length), 'Fire-debris');
  const plankDark = add(new THREE.InstancedMesh(chunkGeo, charMat, chunks.filter(c => !c.glow && c.plank).length), 'Fire-debris-panels');
  const chunkHot = add(new THREE.InstancedMesh(lumpGeo, glowMat, chunks.filter(c => c.glow).length), 'Fire-debris-glowing');
  chunks.forEach(c => { if (c.glow) burst(c.t0 + 0.75, [c.p0[0] + 0.8, S.walkY + 0.05, c.p0[2]], 6, 2.5, 0.2); });

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = v3(), sc = v3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  // Pose of a falling piece at time t: hidden before it falls, tumbling in the
  // air, lying (nearly) flat once landed.
  function pose(c, t, size) {
    const dt = t - c.t0;
    if (dt < 0) return zero;
    const [x, y, z, landed, tl] = fall(c.p0, c.v, c.rest, dt), ta = Math.min(dt, tl);
    if (landed) e.set(-Math.PI / 2 + Math.sin(c.yaw * 3) * 0.12, c.yaw, Math.sin(c.yaw * 5) * 0.12, 'YXZ');
    else e.set(c.spin[0] * ta, c.spin[1] * ta, c.spin[2] * ta);
    q.setFromEuler(e); p.set(x, y, z);
    if (Array.isArray(size)) sc.set(...size); else sc.setScalar(size);
    return m4.compose(p, q, sc);
  }

  // ---- the ceiling grid, joists and deck (built when the interior is known)
  let ceiling = null;
  function buildCeiling({ x, z, y, deckY, restAt, ledEvery = 7, underside = true }) {
    const tw = 0.61, td = 1.22, tiles = [];
    for (let tx = x[0]; tx < x[1] - 0.05; tx += tw) for (let tz = z[0]; tz < z[1] - 0.05; tz += td) {
      const cx = tx + tw / 2, cz = tz + td / 2, d = Math.hypot(cx - IGNITION[0], cz - IGNITION[1]);
      const stays = r() < 0.16, tf = TIMELINE.ceiling[0] + Math.min(1, d / 15) * (TIMELINE.ceiling[1] - TIMELINE.ceiling[0] - 8) + r() * 8;
      tiles.push({ cx, cz, w: Math.min(tw, x[1] - tx) - 0.012, d: Math.min(td, z[1] - tz) - 0.012, tf: stays ? Infinity : tf, hinge: (r() * 4) | 0,
        rest: restAt(cx, cz), tilt: [(r() - 0.5) * 0.7, r() * 6.28, (r() - 0.5) * 0.7], led: ((tiles.length * 5 + 3) % ledEvery) === 0, swing: 0.6 + r() * 0.8 });
    }
    const tileGeo = new THREE.BoxGeometry(1, 0.016, 1);
    const tileMat = new THREE.MeshStandardMaterial({ color: 0xeceae3, roughness: 0.95 });
    const ledMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 1.2 });
    const plain = tiles.filter(t => !t.led), leds = tiles.filter(t => t.led);
    const plainMesh = add(new THREE.InstancedMesh(tileGeo, tileMat, plain.length), 'Fire-ceiling-tiles');
    const ledMesh = add(new THREE.InstancedMesh(tileGeo, ledMat, leds.length), 'Fire-ceiling-led-panels');
    plainMesh.receiveShadow = ledMesh.receiveShadow = true;
    // Steel bar joists every 1.52 m (est), spanning front to back, under a dark metal deck.
    const steel = new THREE.MeshStandardMaterial({ color: 0x2c2a28, metalness: 0.7, roughness: 0.55, emissive: 0xff4a10, emissiveIntensity: 0 });
    const parts = [], depth = Math.min(0.55, (deckY - y) - 0.08);
    for (let jz = z[0] + 0.76; jz < z[1]; jz += 1.52) {
      parts.push([[(x[0] + x[1]) / 2, deckY - 0.04, jz], [x[1] - x[0], 0.05, 0.08], 0]);
      parts.push([[(x[0] + x[1]) / 2, deckY - depth, jz], [x[1] - x[0], 0.05, 0.06], 0]);
      for (let jx = x[0]; jx < x[1] - 0.6; jx += 0.6) {
        const len = Math.hypot(0.6, depth), ang = Math.atan2(depth, 0.6) * (((jx - x[0]) / 0.6) % 2 < 1 ? 1 : -1);
        parts.push([[jx + 0.3, deckY - depth / 2, jz], [len, 0.025, 0.025], ang]);
      }
    }
    const joists = add(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), steel, parts.length), 'Fire-bar-joists');
    parts.forEach(([pp, s, a], i) => { e.set(0, 0, a); q.setFromEuler(e); joists.setMatrixAt(i, m4.compose(p.set(...pp), q, sc.set(...s))); });
    let deck = null;
    if (underside) {
      deck = add(new THREE.Mesh(new THREE.PlaneGeometry(x[1] - x[0], z[1] - z[0]), new THREE.MeshStandardMaterial({ color: 0x24221f, metalness: 0.5, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xff3a08, emissiveIntensity: 0 })), 'Fire-roof-deck-underside');
      deck.rotation.x = Math.PI / 2; deck.position.set((x[0] + x[1]) / 2, deckY - 0.01, (z[0] + z[1]) / 2);
    }
    ceiling = { tiles: [plain, leds], meshes: [plainMesh, ledMesh], tileMat, ledMat, steel, deck, y };
  }
  function poseTile(t, c) {
    const dt = t - c.tf, y0 = ceiling.y - 0.008;
    if (!(dt > 0)) { e.set(0, 0, 0); q.setFromEuler(e); return m4.compose(p.set(c.cx, y0, c.cz), q, sc.set(c.w, 1, c.d)); }
    // hinge on one edge for a moment, then drop and tumble onto whatever is below
    const sw = Math.min(1, dt / c.swing), ang = sw * sw * 0.9, free = Math.max(0, dt - c.swing);
    const [hx, hz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][c.hinge];
    const fallY = y0 - 0.5 * G * free * free, landed = fallY <= c.rest;
    if (landed) { e.set(c.tilt[0], c.tilt[1] * 0.15, c.tilt[2]); q.setFromEuler(e); return m4.compose(p.set(c.cx + hx * 0.25, c.rest, c.cz + hz * 0.5), q, sc.set(c.w, 1, c.d)); }
    e.set(hz * ang + free * c.tilt[0] * 3, 0, -hx * ang + free * c.tilt[2] * 3); q.setFromEuler(e);
    return m4.compose(p.set(c.cx + hx * (0.25 * sw), fallY - 0.25 * sw, c.cz + hz * (0.5 * sw)), q, sc.set(c.w, 1, c.d));
  }

  // ---- the sign (re-parented to a hinge on its bottom front edge when attached)
  let sign = null;
  function poseSign(t) {
    if (!sign) return;
    const ds = t - TIMELINE.sign, { pivot, hinge, drop } = sign;
    pivot.position.copy(hinge); pivot.rotation.set(0, 0, 0);
    if (ds <= 0) return;
    const tip = Math.min(1, ds / 0.6), hang = ds < 4.5;
    if (hang) {
      pivot.rotation.z = -0.38 * tip * tip - 0.05 * Math.sin(ds * 5) * Math.exp(-ds * 0.8) * tip;
      pivot.rotation.x = 0.14 * tip;
      return;
    }
    const f = Math.min(1, (ds - 4.5) / 0.75);
    pivot.position.y = hinge.y - drop * f * f;
    pivot.position.x = hinge.x + 0.7 * f;
    pivot.rotation.z = -0.38 - 0.95 * f * f;
    pivot.rotation.x = 0.14 + 0.18 * f;
  }

  // ---- the glowing bed of burning debris on the floor once the roof is in
  const bed = [];
  for (let k = 0; k < (mobile ? 50 : 150); k++) bed.push([-5.6 + r() * 15, IGNITION[1] - 9 + r() * 18, r() * 6.28, 0.2 + r() * 0.6, r()]);
  const bedMesh = add(new THREE.InstancedMesh(lumpGeo, glowMat, bed.length), 'Fire-ember-bed');

  // ---- sparks for the events so far, plus the sign's impact
  burst(TIMELINE.sign + 5.25, [S.wallX + 1.0, S.walkY + 0.1, (S.signZ[0] + S.signZ[1]) / 2], mobile ? 40 : 140, 4.5, 1.6);
  events.push({ t: TIMELINE.sign + 5.25, kind: 'sign', at: [S.wallX + 1, S.walkY + 0.2, (S.signZ[0] + S.signZ[1]) / 2], strength: 0.5 });
  for (const ev of events) if (ev.kind === 'glass') burst(ev.t, ev.at, mobile ? 8 : 24, 3.5, 0.8);
  function sparkPoints() {
    const n = sparks.length, Og = new Float32Array(n * 3), Vg = new Float32Array(n * 3), Tg = new Float32Array(n * 2);
    sparks.forEach((s, i) => { Og.set(s.o, i * 3); Vg.set(s.v, i * 3); Tg.set(s.t, i * 2); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aOrigin', new THREE.BufferAttribute(Og, 3)); g.setAttribute('aVel', new THREE.BufferAttribute(Vg, 3)); g.setAttribute('aTime', new THREE.BufferAttribute(Tg, 2));
    return add(new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uPx: U.uPx, uWind: U.uWind }, vertexShader: BURST_VERT, fragmentShader: BURST_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), 'Fire-sparks', 13);
  }
  let sparkMesh = null;

  // ---- the roof: the model's deck replaced by panels; those over the hole fall in
  let roof = null;
  function buildRoof({ color, roughness = 0.9 }) {
    const P = ROOF.panel, panels = [];
    for (let px = ROOF.x[0]; px < ROOF.x[1] - 0.01; px += P) for (let pz = ROOF.z[0]; pz < ROOF.z[1] - 0.01; pz += P) {
      const w = Math.min(P, ROOF.x[1] - px), d = Math.min(P, ROOF.z[1] - pz), cx = px + w / 2, cz = pz + d / 2, hd = holeDist(cx, cz);
      panels.push({ cx, cz, w, d, hd, tf: hd < 1 ? TIMELINE.roof + hd * 2.2 + r() * 0.5 : Infinity,
        rest: F + 0.2 + r() * 0.5, tilt: [(r() - 0.5) * 1.3, (r() - 0.5) * 0.8, (r() - 0.5) * 1.3], slide: [(ROOF.hole.cx - cx) * 0.15, (ROOF.hole.cz - cz) * 0.15],
        sag: hd >= 1 && hd < 1.45 ? (1.45 - hd) / 0.45 : 0, sagDir: [Math.sign(cx - ROOF.hole.cx), Math.sign(cz - ROOF.hole.cz)] });
    }
    const top = new THREE.MeshStandardMaterial({ color, roughness }), edge = top; // seamless membrane, like the model's deck
    const under = new THREE.MeshStandardMaterial({ color: 0x2a2724, metalness: 0.5, roughness: 0.7, emissive: 0xff3a08, emissiveIntensity: 0 });
    const mesh = add(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), [edge, edge, top, under, edge, edge], panels.length), 'Fire-roof-deck');
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(panels.length * 3).fill(1), 3);
    const dust = [];
    panels.filter(pn => pn.tf < Infinity).forEach(pn => { for (let k = 0; k < (mobile ? 1 : 3); k++) dust.push({ o: [pn.cx + (r() - 0.5) * 1.2, ROOF.deckY + 0.3, pn.cz + (r() - 0.5) * 1.2], d: [(r() - 0.5) * 2, 1.5, (r() - 0.5) * 2], p: [pn.tf + 0.3 + r() * 0.6, 4 + r() * 3, 2 + r() * 2, 9 + r() * 6] }); });
    puffs(dust, DUST_FRAG, THREE.NormalBlending, 'Fire-roof-collapse-dust', 9);
    burst(TIMELINE.roof + 0.8, [ROOF.hole.cx, ROOF.deckY + 0.5, ROOF.hole.cz], mobile ? 150 : 450, 7, 3.5);
    events.push({ t: TIMELINE.roof + 0.8, kind: 'roof', at: [ROOF.hole.cx, ROOF.deckY, ROOF.hole.cz], strength: 1.4 });
    roof = { panels, mesh, top, under, color: new THREE.Color() };
  }
  function poseRoof(t, pn) {
    const y0 = ROOF.deckY - ROOF.thick / 2, dt = t - pn.tf;
    if (!(dt > 0)) {
      // panels around the hole sag towards it once the roof goes
      const s = pn.sag * smooth(TIMELINE.roof, TIMELINE.roof + 3, t);
      e.set(-pn.sagDir[1] * 0.22 * s, 0, pn.sagDir[0] * 0.22 * s); q.setFromEuler(e);
      return m4.compose(p.set(pn.cx, y0 - 0.45 * s, pn.cz), q, sc.set(pn.w, ROOF.thick, pn.d));
    }
    const sw = Math.min(1, dt / 0.5), free = Math.max(0, dt - 0.5), y = y0 - 0.3 * sw - 0.5 * G * free * free, landed = y <= pn.rest;
    const k = landed ? 1 : sw * 0.4 + Math.min(1, free / 0.9) * 0.6;
    e.set(pn.tilt[0] * k, pn.tilt[1] * k * 0.3, pn.tilt[2] * k); q.setFromEuler(e);
    return m4.compose(p.set(pn.cx + pn.slide[0] * k, Math.max(y, pn.rest), pn.cz + pn.slide[1] * k), q, sc.set(pn.w, ROOF.thick, pn.d));
  }

  // ---- hooking into the page's storefront and interior
  const panes = [];          // [mesh, opening index]
  const fasciaMats = new Map();
  function attach({ storefront = null, interior = null, interiorCeilingY = F + 2.74, roofDeck = null } = {}) {
    if (roofDeck) buildRoof(roofDeck);
    const deckY = roof ? ROOF.deckY - ROOF.thick : 4.42;
    const frame = new THREE.Matrix4(), w = v3();
    if (storefront) {
      storefront.updateMatrixWorld(true);
      frame.copy(storefront.matrixWorld).invert();
      storefront.traverse(o => {
        if (!o.isMesh) return;
        if (/^(Upper-glass|Kick-glass|Door-glass|Door-decal|Transom-glass|Kick-panel-|Window-blinds|LED-sign|Open-sign)/.test(o.name)) {
          o.getWorldPosition(w).applyMatrix4(frame); const i = openingAt(w.z); if (i >= 0) panes.push([o, i, /^(LED-sign|Open-sign)/.test(o.name) ? 2.5 : 0]);
        }
        if (/Fascia|Soffit|Parapet|Coping/i.test(o.name) && o.material?.color && !fasciaMats.has(o.material)) fasciaMats.set(o.material, o.material.color.clone());
      });
      // The sign: everything named Sign-* plus the lettering, hinged on its bottom front edge.
      const parts = []; storefront.traverse(o => { if (o.isMesh && /^(Sign-|FoodMart-lettering)/.test(o.name)) parts.push(o); });
      if (parts.length) {
        const bb = new THREE.Box3(); parts.forEach(o => bb.expandByObject(o));
        const pivot = new THREE.Group(); pivot.name = 'Fire-sign-hinge';
        const hingeWorld = new THREE.Vector3(bb.max.x, bb.min.y, (bb.min.z + bb.max.z) / 2);
        storefront.add(pivot); pivot.position.copy(storefront.worldToLocal(hingeWorld.clone())); pivot.updateMatrixWorld(true);
        parts.forEach(o => pivot.attach(o));
        sign = { pivot, hinge: pivot.position.clone(), drop: Math.max(0.5, pivot.position.y - S.walkY - 0.15) };
      }
    }
    if (interior) {
      // hide the interior's own ceiling and light panels: the fire's tiles replace them
      interior.traverse(o => { if (o.isMesh && /^(Interior-ceiling|Ceiling-LED-panel|Blockout-ceiling|Blockout-coffer|Blockout-bulkhead)$/.test(o.name)) o.visible = false; });
      const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), hits = [];
      interior.traverse(o => { if (o.isMesh && o.visible && !/floor|mat/i.test(o.name)) hits.push(o); });
      interior.updateMatrixWorld(true); group.updateMatrixWorld(true);
      const restAt = (x, z) => {
        const from = group.localToWorld(new THREE.Vector3(x, interiorCeilingY - 0.05, z));
        ray.set(from, down); ray.far = interiorCeilingY; const h = ray.intersectObjects(hits, false)[0];
        return h ? group.worldToLocal(h.point.clone()).y + 0.01 : F + 0.01;
      };
      buildCeiling({ x: [-6.15, 9.82], z: [-9.72, 9.96], y: interiorCeilingY, deckY, restAt, underside: !roof });
    }
    sparkMesh = sparkPoints();
  }

  let last = -1;
  function update(t, { wind = null, day = 0, px = 800, level = 1, power = 1, char = 0 } = {}) {
    U.uTime.value = t; U.uDay.value = day; U.uPx.value = px; if (wind) U.uWind.value.copy(wind);
    for (const [m, i, lag] of panes) m.visible = t < glassT[i] + lag;
    soot.forEach(s => { s.mat.opacity = 0.92 * smooth(s.t + 1, s.t + 45, t); });
    for (const [mat, c] of fasciaMats) mat.color.copy(c).multiplyScalar(1 - 0.55 * smooth(TIMELINE.glass[0], TIMELINE.sign + 30, t));
    if (Math.abs(t - last) > 1e-4) {
      shards.forEach((c, i) => shardMesh.setMatrixAt(i, pose(c, t, c.s)));
      shardMesh.instanceMatrix.needsUpdate = true;
      let a = 0, b = 0, d = 0;
      chunks.forEach(c => { const M = pose(c, t, c.s); if (c.glow) chunkHot.setMatrixAt(b++, M); else if (c.plank) plankDark.setMatrixAt(d++, M); else chunkDark.setMatrixAt(a++, M); });
      chunkDark.instanceMatrix.needsUpdate = chunkHot.instanceMatrix.needsUpdate = plankDark.instanceMatrix.needsUpdate = true;
      const bedOn = smooth(TIMELINE.roof - 2, TIMELINE.roof + 20, t);
      bed.forEach(([x, z, yaw, s, k], i) => { e.set(0, yaw, 0); q.setFromEuler(e); bedMesh.setMatrixAt(i, bedOn * (0.3 + 0.7 * k) > 0.05 ? m4.compose(p.set(x, F + 0.03, z), q, sc.set(s, 0.06 + 0.05 * k, s * 0.7).multiplyScalar(bedOn)) : zero); });
      bedMesh.instanceMatrix.needsUpdate = true;
      if (ceiling) {
        ceiling.tiles.forEach((list, j) => { list.forEach((c, i) => ceiling.meshes[j].setMatrixAt(i, poseTile(t, c))); ceiling.meshes[j].instanceMatrix.needsUpdate = true; });
      }
      poseSign(t);
      if (roof) {
        const burnt = smooth(TIMELINE.roof - 25, TIMELINE.roof + 40, t);
        roof.panels.forEach((pn, i) => {
          roof.mesh.setMatrixAt(i, poseRoof(t, pn));
          const b = Math.min(0.92, burnt * Math.max(0, 1.6 - pn.hd * 0.45) + char * 0.25);
          roof.mesh.instanceColor.setXYZ(i, 1 - b, 1 - b * 1.02, 1 - b * 1.05);
        });
        roof.mesh.instanceMatrix.needsUpdate = true; roof.mesh.instanceColor.needsUpdate = true;
      }
      last = t;
    }
    if (roof) roof.under.emissiveIntensity = 0.4 * level * smooth(TIMELINE.flashover, TIMELINE.flashover + 25, t) * (0.85 + 0.15 * Math.sin(t * 4.3));
    // embers glow less against daylight, and dim as the fire burns down
    glowMat.emissiveIntensity = (1.0 + 0.4 * Math.sin(t * 7.3) * Math.sin(t * 2.9)) * Math.max(0.3, level) * (1 - 0.75 * day);
    if (ceiling) {
      ceiling.tileMat.color.setRGB(1, 1, 1).lerp(new THREE.Color(0.06, 0.05, 0.045), Math.min(1, char * 1.6));
      ceiling.ledMat.emissiveIntensity = 1.2 * (1 - power);
      ceiling.ledMat.color.setRGB(0.95, 0.96, 0.97).lerp(new THREE.Color(0.06, 0.05, 0.05), Math.min(1, char * 1.6));
      const hot = level * smooth(TIMELINE.ceiling[0], TIMELINE.ceiling[0] + 20, t);
      ceiling.steel.emissiveIntensity = 0.25 * hot * (0.85 + 0.15 * Math.sin(t * 5.1));
      if (ceiling.deck) ceiling.deck.material.emissiveIntensity = 0.35 * hot * (0.85 + 0.15 * Math.sin(t * 3.7 + 1));
    }
  }
  // Brief extra firelight when something fails (glass, debris, the sign).
  const flash = t => events.reduce((s, ev) => s + (t > ev.t ? ev.strength * Math.exp(-(t - ev.t) * 2.5) : 0), 0);

  return { group, attach, update, flash, events, glassTimes: glassT, get sign() { return sign; }, get ceiling() { return ceiling; }, get roof() { return roof; },
    stats: () => `${shards.length} shards, ${balls.length} fireballs, ${sparks.length} sparks, ${chunks.length} debris, ${ceiling ? ceiling.tiles[0].length + ceiling.tiles[1].length : 0} ceiling tiles` };
}
