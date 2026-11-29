import * as THREE from '../vendor/three.module.js';

// Night light from the model's tall street lights. The detailed model has
// three ~12 m LED street lights along the frontage road and SH 46, drawn with
// one merged, always-glowing lens mesh (PaletteMaterial029) and no light: at
// night they glowed but lit nothing, and by day the lenses shone at full
// strength. This module:
//
//   * finds each lamp by clustering the lens mesh's vertices;
//   * hangs a downward spot light under each (no shadows), so the road, kerb,
//     grass and passing cars get a pool of light at dusk and at night;
//   * lets the page dim the lenses by day.
//
// Desktop only for the lights (each light costs every pixel a little); the
// lens dimming runs everywhere.
export const STREET_LIGHTS = Object.freeze({
  lensMaterial: 'PaletteMaterial029',
  cluster: 3,          // metres: vertices closer than this belong to one lamp
  minHeight: 6,        // only lamps on tall poles
  color: 0xfff0d8,     // warm-white LED
  angle: 1.05,         // cone half-angle (rad): a wide pool
  penumbra: 0.75,
  distance: 34,
  decay: 1.5,
  // intensity = golden * w.golden + night * w.night
  golden: 12, night: 70,
  // lens glow (fraction of the model's emissive strength): day .. night
  lensDay: 0.06
});

// Group points (flat [x, y, z, ...] array) into clusters closer than `r`
// metres; returns their centres as [x, y, z].
export function lensClusters(positions, r = STREET_LIGHTS.cluster) {
  const out = [];
  for (let k = 0; k < positions.length; k += 3) {
    const x = positions[k], y = positions[k + 1], z = positions[k + 2];
    const c = out.find(c => Math.hypot(c.sx / c.n - x, c.sz / c.n - z) < r && Math.abs(c.sy / c.n - y) < r);
    if (c) { c.n++; c.sx += x; c.sy += y; c.sz += z; } else out.push({ n: 1, sx: x, sy: y, sz: z });
  }
  return out.map(c => [c.sx / c.n, c.sy / c.n, c.sz / c.n]);
}

// Find the lens mesh(es) under `root`, return the lamp centres in root space
// and the lens materials (for day/night dimming).
export function findStreetLamps(root, S = STREET_LIGHTS) {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  const pts = [], materials = new Set();
  root.traverse(o => {
    if (!o.isMesh || o.material?.name !== S.lensMaterial) return;
    materials.add(o.material);
    const p = o.geometry?.attributes?.position; if (!p) return;
    m.multiplyMatrices(toRoot, o.matrixWorld);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); pts.push(v.x, v.y, v.z); }
  });
  const lamps = lensClusters(pts, S.cluster).filter(([, y]) => y > S.minHeight);
  return { lamps, materials: [...materials] };
}

// Add the spot lights (as children of root) and return them with the lens
// materials and their full emissive strength.
export function addStreetLightPools(root, { lights = true } = {}, S = STREET_LIGHTS) {
  const { lamps, materials } = findStreetLamps(root, S);
  const group = new THREE.Group(); group.name = 'Street-light-pools';
  const out = [];
  if (lights) for (const [x, y, z] of lamps) {
    const light = new THREE.SpotLight(S.color, 0, S.distance, S.angle, S.penumbra, S.decay);
    light.name = 'Street-light-source'; light.castShadow = false;
    light.position.set(x, y - 0.25, z); light.target.position.set(x, y - 12, z);
    group.add(light, light.target); out.push(light);
  }
  root.add(group);
  return { group, lights: out, lamps, lenses: materials.map(material => ({ material, full: material.emissiveIntensity })) };
}

// Lighting weights (day/golden/night) -> light intensity and lens glow.
export function streetLightLevels(w, S = STREET_LIGHTS) {
  const light = S.golden * (w.golden || 0) + S.night * (w.night || 0);
  const lens = S.lensDay + (1 - S.lensDay) * Math.min(1, (w.night || 0) + 0.6 * (w.golden || 0));
  return { light, lens };
}
