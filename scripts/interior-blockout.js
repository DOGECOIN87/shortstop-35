import * as THREE from '../vendor/three.module.js';
import { STOREFRONT as S } from './storefront.js';
import { TILE, SALES, CEILING, FIXTURES, WALLS, OPENINGS } from './interior-layout.js';

// Plain-box block-out of the store interior (scripts/interior-layout.js), for
// checking the layout against the owner's photos before anything is detailed.
// Shown only with ?interior=blockout; visitors still get scripts/interior.js.
//
// Colours say where each box comes from: green measured from the photos, blue
// placed by counting window bays, orange estimated. The floor carries the 8 in
// tile grid at the phase measured in P9, so grout lines can be compared too.

const KIND = {
  cooler: 0x3b6fb6, freezer: 0x9fc6e8, counter: 0xd8cfb8, case: 0xbfe6ef, shelf: 0x7b6a55,
  gondola: 0xc94a3a, rack: 0x5a4636, table: 0xb88a4a, machine: 0x222428, chair: 0x333333,
  stand: 0x444444, box: 0x6fb7e0, mat: 0x1a1a1a, wall: 0xe8e4da, 'wall-finish': 0xc22a35
};
const CONF = { photo: 0x2fbf4f, count: 0x2a7de1, est: 0xff9a1f, repo: 0xbbbbbb };

// Grout phase measured in P9: grout lines at X = 9.744 - k*TILE and
// Z = 0.037 + k*TILE (checked by drawing them back onto the photo).
export const GROUT = Object.freeze({ x: 9.744, z: 0.037 });

function floorTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#eceeee'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#3a3d40'; g.fillRect(0, 0, 128, 6); g.fillRect(0, 0, 6, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

export function buildInteriorBlockout() {
  const g = new THREE.Group();
  g.name = 'Store-interior';
  g.rotation.y = S.heading;
  const F = S.floorY;
  const lit = (color, k = 0.35) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: k });
  const edgeMats = {};
  const edgeMat = conf => edgeMats[conf] || (edgeMats[conf] = new THREE.LineBasicMaterial({ color: CONF[conf] || 0xffffff }));
  const addBox = (f, color, edges = true) => {
    const [x0, x1, z0, z1] = f.box, y0 = f.y0 || 0, h = Math.max(0.01, f.h);
    const geo = f.round ? new THREE.CylinderGeometry((x1 - x0) / 2, (x1 - x0) / 2, h, 20) : new THREE.BoxGeometry(x1 - x0, h, z1 - z0);
    const m = new THREE.Mesh(geo, lit(color));
    m.position.set((x0 + x1) / 2, F + y0 + h / 2, (z0 + z1) / 2);
    if (f.rot) m.rotation.y = f.rot;
    m.name = 'Blockout-' + f.id;
    g.add(m);
    if (edges) {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat(f.conf));
      e.position.copy(m.position); e.rotation.copy(m.rotation); e.name = m.name + '-edges';
      g.add(e);
    }
    return m;
  };
  for (const f of WALLS) addBox(f, KIND.wall, false);
  for (const f of FIXTURES) addBox(f, KIND[f.kind] ?? 0x888888);
  for (const f of OPENINGS) {
    if (f.kind !== 'opening' && f.id !== 'door-dark') continue;
    addBox({ ...f, box: [f.box[0], f.box[1], f.box[2] - 0.01, f.box[3] + 0.01] }, f.kind === 'opening' ? 0x101010 : 0x2a2a2a);
  }

  // Floor with the measured tile grid.
  const [x0, x1] = SALES.x, [z0, z1] = SALES.z, W = x1 - x0, D = z1 - z0;
  const tex = floorTexture();
  tex.repeat.set(W / TILE, D / TILE);
  tex.offset.set(((x0 - GROUT.x) / TILE) % 1, ((GROUT.z - z1) / TILE) % 1);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.3 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set((x0 + x1) / 2, F + 0.004, (z0 + z1) / 2); floor.name = 'Blockout-floor';
  g.add(floor);

  // Tile ceiling with the raised centre cut out, the bulkhead around it and
  // the raised ceiling itself.
  const outer = new THREE.Shape([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => new THREE.Vector2(x, -z)));
  const co = CEILING.cofferOutline.map(([x, z]) => new THREE.Vector2(x, -z));
  outer.holes.push(new THREE.Path(co));
  const ceilMat = lit(0xf1f1ee, 0.45); ceilMat.side = THREE.DoubleSide;
  const ceil = new THREE.Mesh(new THREE.ShapeGeometry(outer), ceilMat);
  ceil.rotation.x = -Math.PI / 2; ceil.position.y = F + CEILING.tile; ceil.name = 'Blockout-ceiling';
  g.add(ceil);
  const coffer = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(co)), ceilMat);
  coffer.rotation.x = -Math.PI / 2; coffer.position.y = F + CEILING.coffer; coffer.name = 'Blockout-coffer';
  g.add(coffer);
  const ring = CEILING.cofferOutline, bot = CEILING.tile - CEILING.bulkhead, top = CEILING.coffer;
  const pos = [];
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    pos.push(ax, bot, az, bx, bot, bz, bx, top, bz, ax, bot, az, bx, top, bz, ax, top, az);
  }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.computeVertexNormals();
  const bulk = new THREE.Mesh(bg, ceilMat); bulk.position.y = F; bulk.name = 'Blockout-bulkhead';
  g.add(bulk);
  return g;
}
