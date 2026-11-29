import * as THREE from '../vendor/three.module.js';

// Lawn finish for the detailed model's grass. The Blender model paints every
// lawn, island and verge with one flat palette cell of PaletteMaterial001
// (the merged ground material), so from any distance the grass reads as a
// flat green sheet. This pass keeps the model's own grass colour as the
// average and adds, in world metres:
//
//   * broad patches (4-12 m): drier, straw-tinted areas and lusher, darker
//     ones, as on a Texas roadside lawn in late autumn;
//   * clumps (0.5-1.5 m) and tufts (15-30 cm) of lighter and darker turf;
//   * fine blade grain that fades out, rather than shimmering, once it is
//     smaller than a pixel.
//
// Only fragments whose palette cell is a grass cell change; the ground's
// other colours (and the lot concrete that scripts/pavement.js splits out of
// the same mesh) are untouched. Nothing is sampled from a texture, so
// nothing repeats, and the cost is a few value-noise lookups on grass pixels.
//
// The same material draws the trees' foliage (the darker cell next to the
// lawn: smooth instanced blobs). Those get leaf clumps instead: a bumped
// normal and light/dark clumps from 3D noise in world metres, a matt finish
// (the palette gives them a satin sheen), sunlit yellow-green tips and darker
// undersides, so the canopies read as foliage rather than soap.
export const LAWN = Object.freeze({
  material: 'PaletteMaterial001',
  // Palette u range of the lawn cell (u = 0.707: ~97,600 m2 of the model's
  // ground, and scripts/north-yard.js's lawns). The darker cell next to it
  // (0.715) is shrub foliage and keeps its flat colour.
  cellMin: 0.703, cellMax: 0.711,
  // Straw tint of the dry patches (linear RGB) and how far they go toward it.
  dry: Object.freeze([0.34, 0.29, 0.12]), dryAmount: 0.5,
  // Brightness swings of patches, clumps, tufts and blades (fractions).
  patch: 0.22, clump: 0.16, tuft: 0.1, blade: 0.16,
  // The model lays some grass exactly on other ground (same mesh, same
  // material, 0 cm apart), which flickers as the camera moves. Grass is drawn
  // this far nearer in clip-space depth (about 20 steps of a 24-bit depth
  // buffer), so it always wins over a surface lying on it, like a polygon
  // offset that only applies to the grass cell.
  depthBias: 2.4e-6
});

export const FOLIAGE = Object.freeze({
  // Palette u range of the tree-foliage cell (u = 0.715).
  cellMin: 0.711, cellMax: 0.7195,
  scale: 1.8,      // leaf clumps per metre (~0.55 m)
  bump: 1.2,       // strength of the clump relief on the normal
  roughness: 0.92, // matt leaves
  underside: 0.4   // how much darker the undersides and interior are
});

export const LAWN_GLSL = /* glsl */`
uniform vec3 lnDry;
uniform float lnDryAmt, lnPatch, lnClump, lnTuft, lnBlade, lnCellMin, lnCellMax;
uniform float fgCellMin, fgCellMax, fgScale, fgBump, fgRough, fgUnder;
varying vec3 vLawnW;
float lnHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float lnNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lnHash(i), lnHash(i + vec2(1.0, 0.0)), f.x), mix(lnHash(i + vec2(0.0, 1.0)), lnHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float lnHash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float lnNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(lnHash3(i), lnHash3(i + vec3(1, 0, 0)), f.x), mix(lnHash3(i + vec3(0, 1, 0)), lnHash3(i + vec3(1, 1, 0)), f.x), f.y);
  float b = mix(mix(lnHash3(i + vec3(0, 0, 1)), lnHash3(i + vec3(1, 0, 1)), f.x), mix(lnHash3(i + vec3(0, 1, 1)), lnHash3(i + vec3(1, 1, 1)), f.x), f.y);
  return mix(a, b, f.z);
}
// Bumped normal from a height's screen derivatives (as three.js's bump map).
vec3 lnPerturb(vec3 surfPos, vec3 n, vec2 dH, float face) {
  vec3 sx = normalize(dFdx(surfPos)), sy = normalize(dFdy(surfPos));
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * face;
  return normalize(abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2));
}
// Value noise that fades to its mean (0.5) once a cell is smaller than ~2 px
// (px: metres per pixel, measured outside any branch).
float lnDetail(vec2 p, float scale, float px) {
  return mix(lnNoise(p * scale), 0.5, smoothstep(0.35, 0.8, px * scale));
}
`;

export const LAWN_FRAGMENT = /* glsl */`
#ifdef USE_MAP
float lnPx = max(length(fwidth(vLawnW.xz)), 1e-4);
if (vMapUv.x > lnCellMin && vMapUv.x < lnCellMax) {
  vec2 lp = vLawnW.xz;
  // broad dry and lush patches, slightly elongated along the wind / mower
  float broad = lnNoise(lp * vec2(0.085, 0.11) + 3.7) * 0.62 + lnNoise(lp * 0.23 + 11.3) * 0.38;
  float dryness = smoothstep(0.52, 0.86, broad + (lnNoise(lp * 0.6 + 5.1) - 0.5) * 0.18);
  diffuseColor.rgb = mix(diffuseColor.rgb, lnDry * (0.8 + 0.4 * lnNoise(lp * 1.7)), dryness * lnDryAmt);
  float lush = smoothstep(0.42, 0.12, broad);
  diffuseColor.rgb *= 1.0 + (broad - 0.5) * lnPatch - lush * 0.08;
  diffuseColor.rgb *= vec3(1.0 - lush * 0.04, 1.0, 1.0 - lush * 0.1);
  // clumps, tufts and blades
  diffuseColor.rgb *= 1.0 + (lnDetail(lp, 1.1, lnPx) - 0.5) * lnClump * 2.0;
  diffuseColor.rgb *= 1.0 + (lnDetail(lp + 17.0, 4.6, lnPx) - 0.5) * lnTuft * 2.0;
  float blade = lnDetail(lp * vec2(1.0, 0.55) + 29.0, 38.0, lnPx);
  diffuseColor.rgb *= 1.0 + (blade - 0.5) * lnBlade * 2.0;
  diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.0));
}
#endif
// Tree foliage: light and dark leaf clumps, yellow-green where they bulge out.
float fgOn = 0.0, fgH = 0.0;
#ifdef USE_MAP
if (vMapUv.x > fgCellMin && vMapUv.x < fgCellMax) {
  fgOn = 1.0;
  vec3 fq = vLawnW * fgScale;
  fgH = lnNoise3(fq) * 0.65 + lnNoise3(fq * 2.6 + 5.0) * 0.35;
  diffuseColor.rgb *= 0.7 + 0.6 * fgH;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.14, 0.78), smoothstep(0.6, 0.85, fgH) * 0.6);
}
#endif
`;

// Foliage: matt finish, bumped clumps and darker undersides (after the
// roughness and normal chunks; fgOn/fgH come from the colour step above).
export const FOLIAGE_ROUGHNESS = /* glsl */`
if (fgOn > 0.5) roughnessFactor = fgRough;
`;
export const FOLIAGE_NORMAL = /* glsl */`
if (fgOn > 0.5) {
  normal = lnPerturb(-vViewPosition, normal, vec2(dFdx(fgH), dFdy(fgH)) * fgBump, faceDirection);
  vec3 fgN = inverseTransformDirection(normal, viewMatrix);
  diffuseColor.rgb *= 1.0 - fgUnder * smoothstep(0.55, -0.7, fgN.y);
}
`;

// Patch a material in place. Returns false when it has no colour map (the
// palette cells are needed to tell grass from the rest).
export function patchLawnMaterial(material, L = LAWN, F = FOLIAGE) {
  if (!material || material.userData.lawn) return false;
  material.userData.lawn = true;
  material.userData.lawnBias = { value: L.depthBias };
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (sh, renderer) => {
    if (previous) previous(sh, renderer);
    Object.assign(sh.uniforms, {
      lnDry: { value: new THREE.Color(...L.dry) }, lnDryAmt: { value: L.dryAmount },
      lnPatch: { value: L.patch }, lnClump: { value: L.clump }, lnTuft: { value: L.tuft }, lnBlade: { value: L.blade },
      lnCellMin: { value: L.cellMin }, lnCellMax: { value: L.cellMax }, lnDepthBias: material.userData.lawnBias,
      fgCellMin: { value: F.cellMin }, fgCellMax: { value: F.cellMax }, fgScale: { value: F.scale }, fgBump: { value: F.bump },
      fgRough: { value: F.roughness }, fgUnder: { value: F.underside }
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLawnW;\nuniform float lnCellMin, lnCellMax, lnDepthBias;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  #ifdef USE_MAP
  if (vMapUv.x > lnCellMin && vMapUv.x < lnCellMax) gl_Position.z -= lnDepthBias * gl_Position.w;
  #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec4 lw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    lw = instanceMatrix * lw;
  #endif
    vLawnW = (modelMatrix * lw).xyz;
  }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + LAWN_GLSL)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + LAWN_FRAGMENT)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FOLIAGE_ROUGHNESS)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FOLIAGE_NORMAL);
  };
  const key = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => (key ? key() : '') + '|lawn';
  material.extensions = { ...(material.extensions || {}), derivatives: true };
  material.needsUpdate = true;
  return true;
}

// Find the model's ground material(s) and give their grass cells the finish.
export function applyLawn(root, L = LAWN) {
  const done = new Set();
  root.traverse(o => {
    if (!o.isMesh || !o.material || done.has(o.material)) return;
    if (o.material.name === L.material && o.material.map) { patchLawnMaterial(o.material, L); done.add(o.material); }
  });
  return done.size;
}
