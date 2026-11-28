// Store interior layout: plain data, no three.js, so the tests and the
// photo-alignment tools can read it directly.
//
// Frame: the store frame of scripts/storefront.js. +X points out through the
// storefront (east, toward the pumps), +Z runs south along it, metres. Heights
// (h, y0) are above the store floor, which sits at FLOOR_Y in the glTF frame.
//
// Sources (see README "Store interior"):
//   photo: measured from the owner's photos P5-P9 by fitting the 8 in floor
//          tile grid in each photo (lens, camera position) and counting tiles;
//   count: placed by counting window bays or doors in the photos;
//   est:   estimated from the photos; to be confirmed by the owner;
//   repo:  measured data already in the repo (model, lidar).
// The owner has not confirmed this plan yet: positions marked est may move.

export const TILE = 0.2032;          // 8 in floor tiles (photo scale; owner to confirm)
export const FLOOR_Y = 0.5;          // STOREFRONT.floorY
export const BUILDING = Object.freeze({ x: [-6.15, 9.82], z: [-9.72, 9.96] }); // inside faces (repo)
// Sales floor: back cooler doors (P6: 52 +/- 1 tiles from the camera), the
// south wall where the Twisted Tea and 3-door runs meet (P6 bearings), the
// north wall behind the coffee counter (P5, P7; +/- 0.8 m).
export const SALES = Object.freeze({ x: [-1.5, 9.82], z: [-5.6, 7.4] });
export const CEILING = Object.freeze({
  tile: 2.74,                        // 2x4 lay-in grid; the window head is 2.72 m (storefront.js) (est)
  coffer: 3.05,                      // raised centre ceiling with the LED panels (est)
  // Outline of the raised centre ceiling, chamfered corners. The east edge
  // (x 5.3-6.8 from P5, P6, P7) is the best measured; the rest is estimated.
  cofferOutline: Object.freeze([[-0.6, -2.8], [0.2, -3.6], [5.5, -3.6], [6.3, -2.8], [6.3, 2.2], [5.5, 3.0], [0.2, 3.0], [-0.6, 2.2]]),
  bulkhead: 0.3                      // the soffit drops this far below the tile ceiling around it (est)
});

const F = (id, kind, box, h, extra = {}) => Object.freeze({ id, kind, box: Object.freeze(box), h, ...extra });

// box: [x0, x1, z0, z1]; rot: turn about the box centre (radians, +Y);
// face: the side customers see ('+x', '-x', '+z', '-z').
export const FIXTURES = Object.freeze([
  // ---- back wall (x = -1.5): glass-door coolers, red wall
  F('cooler-3door', 'cooler', [-1.62, -1.5, 5.3, 7.4], 2.1, { face: '+x', doors: 3, src: 'P6, P8', conf: 'photo', note: 'HYDRAT+ and RYSE posters above' }),
  F('cooler-modelo', 'cooler', [-1.62, -1.5, -0.15, 5.2], 2.1, { face: '+x', doors: 9, src: 'P6 (8 doors in 4.7 m) + est', conf: 'photo', note: 'Modelo banner above; STIIIZY sign at the north end; door count to confirm' }),
  F('red-wall', 'wall-finish', [-1.56, -1.5, -5.6, -0.15], 2.74, { face: '+x', src: 'P5, P6, P7 bearings', conf: 'est' }),
  F('freezer-bait', 'freezer', [-1.45, -0.75, -3.6, -2.6], 0.9, { face: '+x', src: 'P5, P6', conf: 'est', note: 'FROZEN BAIT sign above' }),
  F('cooler-red', 'cooler', [-1.45, -0.85, -2.4, -1.75], 1.0, { face: '+x', src: 'P5, P7', conf: 'est' }),
  // ---- south wall (z = 7.0)
  F('cooler-twisted-tea', 'cooler', [-1.0, 4.77, 7.4, 7.52], 2.1, { face: '-z', doors: 8, src: 'P6 count and bearings, P8', conf: 'photo', note: 'Twisted Tea mural above' }),
  F('cooler-beatbox', 'cooler', [4.85, 5.55, 6.75, 7.4], 2.0, { face: '-z', doors: 1, src: 'P8', conf: 'est' }),
  F('ice-merchandiser', 'cooler', [7.95, 9.45, 7.4, 8.15], 2.0, { face: '-z', doors: 2, src: 'P4', conf: 'est', note: 'in an alcove; BIG SIPZ banner above' }),
  F('stand-hats', 'stand', [8.4, 8.9, 6.65, 7.15], 1.8, { round: true, src: 'P4, P8', conf: 'est' }),
  F('stand-tubs', 'stand', [9.25, 9.69, 6.75, 7.19], 1.6, { round: true, src: 'P3, P4', conf: 'est' }),
  // ---- north wall (z = -5.6): coffee
  F('coffee-counter', 'counter', [2.6, 4.6, -5.6, -4.9], 0.92, { face: '+z', src: 'P5, P7', conf: 'est', note: 'Community Coffee sign and TV on the brick wall above' }),
  F('tower-led', 'case', [3.4, 4.0, -3.3, -2.7], 1.9, { src: 'P5, P7', conf: 'est' }),
  F('tower-disposable', 'case', [2.5, 3.3, -2.35, -1.55], 2.0, { src: 'P7', conf: 'est', note: 'DISPOSABLE sign hangs above' }),
  // ---- checkout (staff between the cases and the front glass)
  F('checkout-front', 'counter', [7.45, 9.8, -1.5, -0.9], 0.95, { face: '+z', src: 'P9', conf: 'photo', note: 'slatwall front' }),
  F('checkout-cases', 'case', [5.83, 6.43, -5.3, -1.5], 1.0, { face: '-x', src: 'P5, P7', conf: 'est', note: 'glass vape cases; direction to confirm' }),
  F('backbar-north', 'shelf', [6.5, 9.8, -5.6, -5.15], 2.1, { face: '+z', src: 'P5, P7', conf: 'est' }),
  // ---- centre
  F('table-beatbox', 'table', [4.77, 6.94, 0.34, 1.44], 0.78, { src: 'P5, P9 (south face, length, 0.78 m top)', conf: 'photo', note: 'width estimated' }),
  F('freezer-hd', 'freezer', [7.0, 7.55, 0.67, 1.47], 0.95, { src: 'P5, P9', conf: 'photo' }),
  F('case-plush', 'case', [4.35, 4.75, 0.9, 1.44], 1.7, { src: 'P6', conf: 'est' }),
  F('spinner-sunglasses-1', 'stand', [4.3, 4.7, -0.15, 0.25], 1.9, { round: true, src: 'P6, P7', conf: 'est' }),
  F('spinner-sunglasses-2', 'stand', [4.3, 4.7, 0.35, 0.75], 1.9, { round: true, src: 'P6, P7', conf: 'est' }),
  F('gondola-2', 'gondola', [-0.76, 4.25, 0.34, 1.44], 1.45, { src: 'P6 (aisle face)', conf: 'photo', note: 'candy and grocery; depth estimated' }),
  F('gondola-chips', 'gondola', [-0.52, 6.05, 2.64, 3.7], 1.45, { src: 'P6, P9 (aisle face)', conf: 'photo', note: 'depth estimated' }),
  F('rack-chips', 'rack', [6.05, 6.6, 2.64, 3.7], 1.5, { src: 'P9', conf: 'photo' }),
  F('rack-jerky', 'rack', [5.2, 5.9, 3.95, 4.8], 1.5, { src: 'P8', conf: 'est' }),
  F('rack-wine', 'rack', [1.6, 3.9, 6.4, 6.9], 1.1, { src: 'P6 bearings, P8', conf: 'est' }),
  F('rack-orange', 'rack', [4.0, 4.75, 6.3, 6.9], 1.5, { src: 'P6 bearings, P8', conf: 'est' }),
  F('lottery-checker', 'machine', [-1.3, -0.9, 4.6, 5.2], 1.5, { face: '+x', src: 'P6, P8', conf: 'est' }),
  // ---- front glass, south of the doors: skill machines, ATMs
  F('skill-1', 'machine', [9.15, 9.8, 2.25, 3.0], 2.05, { face: '-x', src: 'P2, P3 (bays); P9 chair', conf: 'count', note: 'Superior Skill Lightning Edition LEX' }),
  F('skill-2', 'machine', [9.15, 9.8, 3.05, 3.8], 2.05, { face: '-x', src: 'P1, P2, P3', conf: 'count', note: 'Superior Skill Deluxe Lightning Edition 4' }),
  F('skill-3', 'machine', [9.15, 9.8, 3.9, 4.65], 2.05, { face: '-x', src: 'P2, P3', conf: 'count', note: 'Superior Skill Lightning Edition LEX 2' }),
  F('atm-bitcoin', 'machine', [9.3, 9.8, 4.7, 5.2], 1.75, { face: '-x', src: 'P3, P4', conf: 'count', note: 'CryptoBase' }),
  F('skill-4', 'machine', [9.15, 9.8, 5.3, 6.05], 2.05, { face: '-x', src: 'P3, P4', conf: 'count', note: 'Superior Skill Deluxe Lightning Edition 3' }),
  F('atm-cash', 'machine', [9.25, 9.75, 6.12, 6.58], 1.5, { face: '-x', src: 'P3, P4', conf: 'count' }),
  F('chair-1', 'chair', [8.22, 8.78, 2.35, 2.91], 1.0, { round: true, src: 'P2, P9', conf: 'photo' }),
  F('chair-2', 'chair', [8.22, 8.78, 3.15, 3.71], 1.0, { round: true, src: 'P2, P3', conf: 'count' }),
  F('chair-3', 'chair', [8.22, 8.78, 4.0, 4.56], 1.0, { round: true, src: 'P2, P3', conf: 'count' }),
  F('chair-4', 'chair', [8.22, 8.78, 5.4, 5.96], 1.0, { round: true, src: 'P3, P4', conf: 'count' }),
  F('rack-door', 'rack', [9.35, 9.8, 1.85, 2.25], 1.6, { src: 'P2', conf: 'est', note: 'black vape floor rack' }),
  F('box-plates', 'box', [8.95, 9.35, 1.85, 2.25], 0.95, { src: 'P2', conf: 'est' }),
  // ---- front glass, north of the doors
  F('water-stack', 'box', [9.2, 9.8, -0.62, -0.15], 1.1, { src: 'P2, P9', conf: 'photo' }),
  F('mat-entry', 'mat', [8.1, 9.7, -0.17, 0.88], 0.012, { src: 'P5, P9', conf: 'photo', note: '3 x 5 ft' })
]);

// Walls of the sales floor (thin boxes) and the openings in them.
export const WALLS = Object.freeze([
  F('wall-back', 'wall', [-1.62, -1.5, -5.6, 7.4], 2.74, { src: 'P6', conf: 'photo' }),
  F('wall-north', 'wall', [-1.62, 9.82, -5.72, -5.6], 2.74, { src: 'P5, P7', conf: 'est' }),
  F('wall-south-a', 'wall', [-1.62, -1.0, 7.4, 7.52], 2.74, { src: 'P6', conf: 'est' }),
  F('wall-south-b', 'wall', [4.77, 5.65, 7.4, 7.52], 2.74, { src: 'P8', conf: 'est' }),
  F('wall-south-c', 'wall', [6.45, 6.55, 7.4, 7.52], 2.74, { src: 'P8', conf: 'est' }),
  F('wall-south-d', 'wall', [7.85, 7.95, 7.4, 7.52], 2.74, { src: 'P4', conf: 'est', note: 'fire extinguisher' }),
  F('wall-south-e', 'wall', [9.45, 9.82, 7.4, 7.52], 2.74, { src: 'P3, P4', conf: 'est' })
]);
export const OPENINGS = Object.freeze([
  F('door-front', 'door', [9.7, 9.82, -0.13, 1.79], 2.13, { src: 'repo (storefront.js)', conf: 'repo' }),
  F('hallway', 'opening', [6.55, 7.85, 7.4, 7.52], 2.13, { src: 'P4, P8', conf: 'est', note: 'to restrooms / back room (ask)' }),
  F('door-dark', 'door', [5.65, 6.45, 7.4, 7.52], 2.13, { src: 'P8', conf: 'est', note: 'office or back room? (ask)' })
]);
