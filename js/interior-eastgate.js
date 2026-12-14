// Apartment type 2T1 at East Gate Living (51.59 m²), as built in A1-2/26: walls from the
// developer's floor plan, furniture and finishes from the photographs of the furnished flat.
//
// The plan states areas, not lengths. The lengths here were measured off the drawing and
// scaled so that every room comes out at its stated area (bedroom 12.09 m², kitchen 7.70 m²
// and so on, each within a few per cent). The brochure draws the type one way round; this
// apartment is its mirror image, which is how the floor plan of level 4 and the photographs
// show it.
//
// Frame: metres, x along the facade (towards the north), z from the back of the flat to the
// window wall and on to the balcony. Looking out of the window, +x is on your left.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tex, make, slab, rod, pleated, clamp, smooth, standard as M, photo as P } from './kit.js';
import { surface } from './textures.js';
import { place } from './models.js';

export const W = 6.49; // party wall to party wall
export const FACADE = 8.27; // inside face of the window wall
export const DEPTH = 10.0; // to the balcony's edge
const H = 2.65;
const OUT = 8.61; // outside face of the window wall
const RAIL = 9.95;
const EYE = 1.6;

// Full-height walls as [x0, x1, z0, z1], grouped by which side they are hidden from.
const SOLID = {
  south: [[-0.25, 0, 0.57, OUT], [0, 0.24, 7.62, FACADE]],
  north: [[W, 6.92, -0.15, OUT], [6.1, W, 7.67, FACADE], [6.1, W, 2.63, 3.47]],
  back: [[3.43, 6.92, -0.15, 0], [3.43, 3.55, 0, 2.1], [1.97, 2.23, 0.8, 1.0], [3.17, 3.43, 0.8, 1.0], [-0.25, 1.97, 0.57, 0.93]],
  facade: [[-0.25, 0.88, FACADE, OUT], [2.27, 3.08, FACADE, OUT], [3.9, 4.27, FACADE, OUT], [5.37, 6.92, FACADE, OUT]],
  inner: [[2.61, 2.72, 5.13, FACADE], [2.61, 2.72, 3.57, 4.27], [0, 2.72, 3.43, 3.57], [1.85, 1.97, 0.93, 1.73], [1.85, 1.97, 2.5, 3.43], [0, 0.3, 2.53, 3.43]],
};
// Wall above doors and above and below windows: group, rectangle, from, to.
const PARTIAL = [
  ['back', [2.23, 3.17, 0.8, 1.0], 2.1, H],
  ['facade', [0.88, 2.27, FACADE, OUT], 0, 0.45], ['facade', [0.88, 2.27, FACADE, OUT], 2.35, H],
  ['facade', [3.08, 3.9, FACADE, OUT], 2.35, H],
  ['facade', [4.27, 5.37, FACADE, OUT], 0, 0.12], ['facade', [4.27, 5.37, FACADE, OUT], 2.35, H],
  ['inner', [2.61, 2.72, 4.27, 5.13], 2.05, H], ['inner', [1.85, 1.97, 1.73, 2.5], 2.05, H],
];
// Furniture and fittings you cannot walk through, with the name the plan drawing gives them.
const FITTINGS = [
  ['Fridge and sink run', 3.55, W, 0, 0.62], ['Hob and oven', 5.89, W, 0.6, 2.62], ['Breakfast bar', 4.6, 5.89, 2.05, 2.62],
  ['Dining table', 4.45, 6.05, 2.95, 4.75], ['Sofa', 5.42, W, 5.0, 7.3], ['Armchair', 4.33, 5.17, 7.2, 7.8],
  ['Coffee table', 4.3, 4.9, 5.55, 6.75], ['TV unit', 2.72, 3.14, 5.3, 7.1], ['Cabinet', 2.72, 3.07, 7.2, 7.75],
  ['Bed', 0, 2.1, 5.4, 7.2], ['Bedside', 0, 0.5, 4.9, 5.4], ['Bedside', 0, 0.5, 7.2, 7.62], ['Wardrobe', 0, 2.61, 3.57, 4.17],
  ['Closet', 1.97, 2.72, 3.03, 3.43], ['Vanity', 0, 0.46, 1.75, 2.4], ['Washing machine', 0, 0.62, 0.93, 1.55], ['WC', 1.05, 1.45, 0.93, 1.5],
  ['Shower', 0.3, 1.2, 2.53, 3.43], ['Balcony table and chairs', 3.85, 5.55, 8.85, 9.75],
];
// Door leaves standing open, the low sills, and everything that is not this flat.
const OTHER_BLOCKS = [
  [3.0, 3.15, 7.45, FACADE], [1.77, 2.61, 4.25, 4.33], [1.1, 1.85, 2.44, 2.52], [1.17, 1.23, 2.53, 3.43],
  [0.88, 2.27, FACADE, OUT], [4.27, 5.37, FACADE, OUT],
  [-0.25, 3.43, -0.15, 0.8], [0, 2.81, OUT, DEPTH], [5.61, W, OUT, DEPTH], [2.81, 5.61, RAIL - 0.08, DEPTH],
];

export const VIEWPOINTS = [
  { id: 'entrance', label: 'Entrance', pos: [2.7, 1.45], look: [4.2, 1.2, 7.5] },
  { id: 'kitchen', label: 'Kitchen', pos: [4.3, 1.45], look: [6.2, 1.0, 0.5] },
  { id: 'dining', label: 'Dining', pos: [3.5, 2.75], look: [5.6, 0.9, 5.2] },
  { id: 'living', label: 'Living room', pos: [5.0, 5.05], look: [2.72, 1.0, 6.5] },
  { id: 'window', label: 'Window view', pos: [3.56, 5.75], look: [4.25, 1.25, 30], fov: 66 },
  { id: 'balcony', label: 'Balcony', pos: [3.3, 9.3], look: [2.0, 0.6, 40], fov: 74 },
  { id: 'bedroom', label: 'Bedroom', pos: [2.3, 4.75], look: [0.4, 0.8, 6.9] },
  { id: 'bathroom', label: 'Bathroom', pos: [1.45, 2.05], look: [0.1, 1.15, 2.1] },
];

/** The plan as plain shapes, for drawing it flat: walls, fittings, room labels, openings. */
export function planShapes() {
  return {
    width: W,
    depth: DEPTH,
    walls: Object.values(SOLID).flat(),
    sills: [[0.88, 2.27, FACADE, OUT], [3.08, 3.9, FACADE, OUT], [4.27, 5.37, FACADE, OUT]],
    fittings: FITTINGS.map(([name, x0, x1, z0, z1]) => ({ name, x0, x1, z0, z1 })),
    balcony: [2.81, 5.61, OUT, RAIL],
    outline: [[0, 0.93], [1.97, 0.93], [1.97, 1.0], [3.55, 1.0], [3.55, 0], [W, 0], [W, FACADE], [0, FACADE]],
    labels: [
      { id: 'living', x: 4.4, z: 4.95 }, { id: 'bedroom', x: 1.3, z: 4.6 }, { id: 'kitchen', x: 4.75, z: 1.3 },
      { id: 'bath', x: 1.22, z: 2.2 }, { id: 'hall', x: 2.7, z: 2.2 }, { id: 'balcony', x: 3.75, z: 9.3 },
    ],
    entrance: [2.7, 0.9],
  };
}

// The blue and grey rug of triangles under the coffee table.
function rugTexture() {
  const shades = ['#2f4a6d', '#5b7896', '#aebccb', '#e6e3dc', '#7c8794', '#1f3350'];
  return tex(512, 512, (g, w) => {
    g.fillStyle = '#d9d6cf';
    g.fillRect(0, 0, w, w);
    const n = 8;
    const s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = (i * 7 + j * 13 + ((i * j) % 5)) % shades.length;
      g.fillStyle = shades[k];
      g.beginPath();
      g.moveTo(i * s, j * s);
      g.lineTo((i + 1) * s, j * s);
      g.lineTo((i + ((i + j) % 2)) * s, (j + 1) * s);
      g.closePath();
      g.fill();
      g.fillStyle = shades[(k + 3) % shades.length];
      g.beginPath();
      g.moveTo((i + 1) * s, (j + 1) * s);
      g.lineTo(i * s, (j + 1) * s);
      g.lineTo((i + 1 - ((i + j) % 2)) * s, j * s);
      g.closePath();
      g.fill();
    }
  });
}

function stripes(base, line, count) {
  return tex(256, 256, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.fillStyle = line;
    for (let i = 0; i < count; i++) g.fillRect((i + 0.3) * (w / count), 0, (w / count) * 0.24, h);
  });
}

// A sheet lying on a mattress: flat on top with soft creases, falling over the sides and foot.
function duvetGeometry(x0, x1, z0, z1, top, drop, edge) {
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 56, 56);
  geo.rotateX(-Math.PI / 2);
  geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const fall = smooth(clamp(Math.max(x - (x1 - edge), z0 + edge - z, z - (z1 - edge)) / edge, 0, 1));
    const crease = Math.sin(x * 7 + z * 3.1) * 0.5 + Math.sin(z * 11 - x * 4.3) * 0.32 + Math.sin(x * 19 + z * 15) * 0.18;
    p.setY(i, top + 0.03 * (1 - fall) - drop * fall + crease * 0.014 * (1 + 1.6 * fall));
  }
  geo.computeVertexNormals();
  return geo;
}

// A filled pillow: two bulging faces that meet in a seam.
function pillowGeometry(w, d, h) {
  const face = (sign) => {
    const geo = new THREE.PlaneGeometry(w, d, 18, 18);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) / w) * 2;
      const v = (p.getZ(i) / d) * 2;
      p.setY(i, sign * (h / 2) * Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), 0.32));
    }
    geo.computeVertexNormals();
    return geo;
  };
  return [face(1), face(-1)];
}

/** Builds the apartment. The viewer walks it, lights it and puts the city outside it. */
export function buildEastGateFlat() {
  const soft = new THREE.Vector2(0.16, 0.16);
  const mat = {
    oakFloor: P('floor', 1.6, { color: new THREE.Color(1.18, 1.0, 0.78) }),
    tile: P('greytile', 1.2, { color: 0xc9c9c6 }),
    wall: P('plaster', 2.4, { color: 0xf1efea, normalScale: soft }),
    ceiling: P('plaster', 2.4, { color: 0xfafaf7, normalScale: soft }),
    cut: M(0x23242a, { roughness: 1 }),
    oak: P('oak', 0.75, { color: 0xf1e9dc, roughness: 0.62 }),
    oakWide: P('oak', 0.75, { color: 0xf1e9dc, roughness: 0.62 }, true),
    door: P('walnut', 0.9, { color: new THREE.Color(1.15, 0.98, 0.8), roughness: 0.6 }),
    black: M(0x1b1c1f, { roughness: 0.72 }),
    blackMetal: M(0x16161a, { roughness: 0.45, metalness: 0.5 }),
    smoked: M(0x15171a, { roughness: 0.08, metalness: 0.7, envMapIntensity: 1.5 }),
    white: M(0xf5f4f1, { roughness: 0.4 }),
    ceramic: M(0xfbfbf9, { roughness: 0.12 }),
    chrome: M(0xdfe3e6, { roughness: 0.12, metalness: 1 }),
    marble: P('marble', 1.4, { roughness: 0.5 }),
    linen: P('linen', 0.5, { map: null, color: 0xf2efe9, side: THREE.DoubleSide }),
    bedframe: P('weave', 0.5, { color: 0x2c3038 }),
    mustard: P('weave', 0.4, { color: 0xd9a21a, side: THREE.DoubleSide }),
    slate: P('weave', 0.4, { color: 0x3d4653, side: THREE.DoubleSide }),
    sheer: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }),
    glass: new THREE.MeshStandardMaterial({ color: 0xe8f4f6, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    pane: new THREE.MeshStandardMaterial({ color: 0xcfe2ee, roughness: 0.02, metalness: 0.2, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide }),
    frame: M(0x34363b, { roughness: 0.55, metalness: 0.4 }),
    mirror: M(0xdfe6ea, { roughness: 0.03, metalness: 1, envMapIntensity: 1.3 }),
    boxWhite: M(0xe4e4e0, { roughness: 0.8 }),
    glowWarm: new THREE.MeshBasicMaterial({ color: 0xffe3b8 }),
    glowWhite: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  };

  const room = new THREE.Group();
  const groups = { south: new THREE.Group(), north: new THREE.Group(), back: new THREE.Group(), facade: new THREE.Group(), inner: new THREE.Group() };
  Object.values(groups).forEach((g) => room.add(g));
  const ceiling = new THREE.Group();
  room.add(ceiling);
  const box = (parent, [x0, x1, z0, z1], y0, y1, material, opts) => slab(parent, x0, x1, y0, y1, z0, z1, material, opts);
  // A box with eased edges, for upholstery and anything a hand would touch.
  const rbox = (parent, x0, x1, y0, y1, z0, z1, material, radius = 0.02) => {
    const size = [x1 - x0, y1 - y0, z1 - z0];
    const geo = new RoundedBoxGeometry(...size, 4, Math.min(radius, Math.min(...size) / 2 - 0.001));
    const tile = material.userData?.tile;
    if (tile) {
      // Lay the photograph on by position, so it keeps its real size on every face.
      const { position: p, normal: n, uv } = geo.attributes;
      const turn = !!material.userData.turn;
      for (let i = 0; i < uv.count; i++) {
        const ax = Math.abs(n.getX(i));
        const ay = Math.abs(n.getY(i));
        const az = Math.abs(n.getZ(i));
        let u = p.getX(i);
        let v = p.getY(i);
        if (ay >= ax && ay >= az) v = p.getZ(i);
        else if (ax >= az) u = p.getZ(i);
        if (turn) uv.setXY(i, v / tile, u / tile);
        else uv.setXY(i, u / tile, v / tile);
      }
      geo.userData.fitted = true;
    }
    return make(parent, geo, material, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  };
  const flat = (x0, x1, z0, z1, material, y) => {
    const m = make(room, new THREE.PlaneGeometry(x1 - x0, z1 - z0), material, (x0 + x1) / 2, y, (z0 + z1) / 2, { cast: false });
    m.rotation.x = -Math.PI / 2;
    return m;
  };

  // ---- Shell --------------------------------------------------------------------------
  slab(room, -0.25, 6.92, -0.2, 0, -0.15, OUT, mat.cut, { cast: false });
  flat(0, W, 3.57, FACADE, mat.oakFloor, 0.002); // bedroom and living room
  flat(3.49, W, 2.63, 3.57, mat.oakFloor, 0.002); // dining end
  flat(1.97, 3.49, 1.0, 3.57, mat.tile, 0.002); // hall
  flat(3.49, W, 0, 2.63, mat.tile, 0.002); // kitchen
  flat(0, 1.85, 0.93, 3.43, mat.tile, 0.002); // bathroom
  for (const [name, list] of Object.entries(SOLID)) for (const r of list) box(groups[name], r, 0, H, mat.wall);
  for (const [name, r, y0, y1] of PARTIAL) box(groups[name], r, y0, y1, mat.wall);
  slab(ceiling, -0.25, 6.92, H, H + 0.15, -0.15, OUT, mat.ceiling, { cast: false });
  slab(ceiling, 3.55, 6.1, 2.38, H, 2.63, 2.88, mat.ceiling, { cast: false }); // beam over the breakfast bar
  slab(ceiling, 0, 1.85, 2.4, H, 0.93, 3.43, mat.ceiling, { cast: false }); // lowered ceiling in the bathroom
  // Skirting along the living room's party wall.
  slab(groups.north, W - 0.012, W, 0, 0.07, 3.47, 7.67, mat.white, { cast: false });

  // Windows and the balcony door: anthracite frames, two-pane bedroom window, glazed door.
  const glaze = (x0, x1, y0, y1, mullions = []) => {
    const z = FACADE + 0.2;
    slab(groups.facade, x0, x1, y0, y0 + 0.06, z - 0.04, z + 0.04, mat.frame);
    slab(groups.facade, x0, x1, y1 - 0.06, y1, z - 0.04, z + 0.04, mat.frame);
    for (const x of [x0, x1 - 0.06, ...mullions]) slab(groups.facade, x, x + 0.06, y0, y1, z - 0.04, z + 0.04, mat.frame);
    make(groups.facade, new THREE.PlaneGeometry(x1 - x0, y1 - y0), mat.pane, (x0 + x1) / 2, (y0 + y1) / 2, z, { cast: false, receive: false });
  };
  glaze(0.88, 2.27, 0.45, 2.35, [1.545]);
  glaze(4.27, 5.37, 0.12, 2.35, [4.79]);
  slab(groups.facade, 0.88, 2.27, 0.45, 0.48, FACADE - 0.05, FACADE + 0.16, mat.white);
  // The balcony door stands open, folded back into the room.
  slab(groups.facade, 3.08, 3.9, 2.29, 2.35, FACADE + 0.16, FACADE + 0.24, mat.frame);
  for (const [a, b] of [[7.47, 7.53], [8.2, 8.26]]) slab(room, 3.085, 3.135, 0.02, 2.28, a, b, mat.frame);
  slab(room, 3.085, 3.135, 0.02, 0.09, 7.47, 8.26, mat.frame);
  slab(room, 3.085, 3.135, 2.21, 2.28, 7.47, 8.26, mat.frame);
  make(room, new THREE.PlaneGeometry(0.7, 2.14), mat.pane, 3.11, 1.15, 7.865, { cast: false, receive: false }).rotation.y = Math.PI / 2;
  // Curtains: sheers over the windows, mustard at the ends of the living room glazing,
  // slate blue in the bedroom.
  slab(groups.facade, 2.74, 6.1, H - 0.07, H, FACADE - 0.16, FACADE - 0.04, mat.ceiling, { cast: false });
  make(groups.facade, pleated(1.3, 2.5, 13, 0.016), mat.sheer, 4.82, 1.3, FACADE - 0.09, { cast: false });
  for (const x of [2.88, 5.72]) make(groups.facade, pleated(0.44, 2.52, 4, 0.03), mat.mustard, x, 1.3, FACADE - 0.1);
  make(groups.facade, pleated(1.2, 2.5, 12, 0.016), mat.sheer, 1.58, 1.3, FACADE - 0.09, { cast: false });
  for (const x of [0.52, 2.38]) make(groups.facade, pleated(0.4, 2.52, 4, 0.03), mat.slate, x, 1.3, FACADE - 0.1);

  // Doors: the walnut entrance door (shut), white room doors standing open as on the plan.
  slab(groups.back, 2.23, 3.17, 0, 2.1, 0.86, 0.91, mat.door);
  for (const x of [2.2, 3.14]) slab(groups.back, x, x + 0.06, 0, 2.13, 0.84, 1.01, mat.frame);
  slab(groups.back, 2.2, 3.2, 2.1, 2.14, 0.84, 1.01, mat.frame);
  rod(groups.back, [3.05, 1.02, 0.91], [3.05, 1.02, 0.97], 0.011, mat.blackMetal);
  rod(groups.back, [3.05, 1.02, 0.97], [2.93, 1.02, 0.97], 0.011, mat.blackMetal);
  slab(groups.back, 3.0, 3.08, 1.1, 1.24, 0.91, 0.95, mat.blackMetal);
  slab(room, 1.77, 2.61, 0.01, 2.04, 4.27, 4.31, mat.white); // bedroom door
  slab(room, 1.1, 1.85, 0.01, 2.04, 2.46, 2.5, mat.white); // bathroom door
  slab(room, 1.97, 2.72, 0, 2.4, 3.03, 3.43, mat.white); // hall closet
  slab(room, 2.34, 2.35, 0.05, 2.35, 3.025, 3.03, mat.frame, { cast: false });

  // ---- Kitchen: matt black units, oak fronts and worktop, breakfast bar ------------------
  slab(room, 3.55, 4.15, 0, 2.3, 0, 0.6, mat.black); // fridge column
  slab(room, 4.15, 4.155, 0.05, 2.25, 0.6, 0.605, mat.frame, { cast: false });
  slab(room, 4.15, W, 0.1, 0.86, 0, 0.58, mat.black);
  slab(room, 4.15, W, 0, 0.1, 0.04, 0.52, mat.blackMetal);
  slab(room, 4.15, W, 0.86, 0.9, 0, 0.62, mat.oakWide);
  slab(room, 4.15, W, 0.9, 1.45, 0, 0.018, mat.oakWide, { cast: false });
  slab(room, 4.15, 5.89, 1.45, 2.12, 0, 0.35, mat.oak);
  slab(room, 3.55, W, 2.12, 2.3, 0, 0.36, mat.black);
  slab(room, 5.89, W, 0.1, 0.86, 0.58, 1.45, mat.black);
  slab(room, 5.87, W, 0.86, 0.9, 0.62, 1.45, mat.oak);
  slab(room, W - 0.018, W, 0.9, 1.45, 0.02, 1.45, mat.oak, { cast: false });
  slab(room, 6.14, W, 1.45, 2.12, 0.35, 1.45, mat.oak);
  slab(room, 5.89, W, 0, 2.3, 1.45, 2.05, mat.black); // oven column
  slab(room, 5.884, 5.89, 0.72, 1.3, 1.49, 2.01, mat.smoked, { cast: false });
  slab(room, 5.884, 5.89, 1.42, 1.78, 1.49, 2.01, mat.smoked, { cast: false });
  rod(room, [5.875, 1.25, 1.53], [5.875, 1.25, 1.97], 0.008, mat.blackMetal);
  slab(room, 5.89, W, 0, 2.3, 2.05, 2.62, mat.black); // glass-fronted cabinet
  slab(room, 5.884, 5.89, 0.95, 2.2, 2.1, 2.57, mat.smoked, { cast: false });
  slab(room, 6.0, 6.42, 0.902, 0.908, 0.72, 1.3, mat.smoked, { cast: false }); // hob
  slab(room, 4.5, 5.08, 0.895, 0.905, 0.1, 0.5, mat.blackMetal, { cast: false }); // sink
  rod(room, [4.79, 0.9, 0.07], [4.79, 1.22, 0.07], 0.012, mat.blackMetal);
  rod(room, [4.79, 1.22, 0.07], [4.79, 1.18, 0.24], 0.011, mat.blackMetal);
  // Breakfast bar in oak, with its open shelf towards the dining table.
  slab(room, 4.6, 5.89, 0, 0.95, 2.07, 2.22, mat.oak);
  slab(room, 4.6, 4.66, 0, 0.95, 2.22, 2.6, mat.oak);
  slab(room, 4.58, 5.9, 0.95, 0.99, 2.05, 2.62, mat.oakWide);
  slab(room, 4.66, 5.89, 0.46, 0.49, 2.22, 2.6, mat.oakWide);
  place(room, 'potted_plant_04', { at: [5.5, 0.99, 2.35], height: 0.3 });
  place(room, 'wooden_bowl_02', { at: [4.95, 0.99, 2.34], width: 0.3 });
  // Door joints of the base units, the rings of the hob.
  for (const x of [4.75, 5.35]) slab(room, x, x + 0.004, 0.12, 0.84, 0.58, 0.583, mat.blackMetal, { cast: false });
  for (const x of [4.72, 5.3]) slab(room, x, x + 0.004, 1.47, 2.1, 0.35, 0.353, mat.frame, { cast: false });
  for (const z of [0.86, 1.16]) for (const x of [6.11, 6.31]) {
    const ring = make(room, new THREE.RingGeometry(0.055, 0.075, 28), mat.frame, x, 0.9095, z, { cast: false });
    ring.rotation.x = -Math.PI / 2;
  }
  // Track spots over the worktop and a cluster of small pendants over the bar.
  rod(ceiling, [4.3, H - 0.03, 1.15], [5.75, H - 0.03, 1.15], 0.012, mat.blackMetal);
  for (const x of [4.5, 4.95, 5.4]) make(ceiling, new THREE.CylinderGeometry(0.035, 0.035, 0.11, 12), mat.blackMetal, x, H - 0.1, 1.15, { cast: false });
  [4.85, 5.05, 5.25, 5.45, 5.65].forEach((x, i) => {
    const drop = 0.22 + (i % 2) * 0.1;
    rod(ceiling, [x, 2.38, 2.34], [x, 2.38 - drop, 2.34], 0.004, mat.blackMetal);
    make(ceiling, new THREE.CylinderGeometry(0.03, 0.03, 0.16, 12), mat.blackMetal, x, 2.3 - drop, 2.34, { cast: false });
    make(ceiling, new THREE.CircleGeometry(0.026, 12), mat.glowWarm, x, 2.218 - drop, 2.34, { cast: false, receive: false }).rotation.x = Math.PI / 2;
  });

  // ---- Dining: oak table on black legs, four upholstered chairs, a pendant, flowers ------------
  rbox(room, 4.55, 5.95, 0.72, 0.76, 3.45, 4.25, mat.oakWide, 0.012);
  for (const [x, z] of [[4.6, 3.5], [5.9, 3.5], [4.6, 4.2], [5.9, 4.2]]) slab(room, x - 0.025, x + 0.025, 0, 0.72, z - 0.025, z + 0.025, mat.blackMetal);
  for (const [x, z, turn] of [[4.9, 3.2, 0], [5.6, 3.2, 0], [4.9, 4.5, Math.PI], [5.6, 4.5, Math.PI]]) {
    place(room, 'dining_chair_02', { at: [x, 0, z], turn, height: 0.96, grey: true, greyLevel: 1.9 });
  }
  place(room, 'GlassVaseFlowers', { at: [5.25, 0.76, 3.85], only: ['Flowers1', 'GlassAlpha'], height: 0.34 });
  place(ceiling, 'modern_ceiling_lamp_01', { at: [5.25, H, 3.85], hang: true, height: 1.0, shadow: false });

  // ---- Living room -------------------------------------------------------------------
  place(room, 'GlamVelvetSofa', { at: [5.95, 0, 6.15], turn: -Math.PI / 2, width: 2.2, variant: 'Gray' });
  place(room, 'throw_pillows_01', { at: [6.02, 0.43, 5.5], turn: -Math.PI / 2, width: 0.8 });
  place(room, 'SheenChair', { at: [4.75, 0, 7.5], turn: Math.PI, width: 0.8, variant: 'Peacock Velvet' });
  place(room, 'modern_coffee_table_01', { at: [4.6, 0, 6.15], depth: 1.15 });
  const rug = flat(3.5, 5.42, 5.15, 7.1, new THREE.MeshStandardMaterial({ map: rugTexture(), normalMap: surface('carpet').normalMap, roughness: 1 }), 0.008);
  rug.receiveShadow = true;
  // TV wall: a slatted cabinet, the television above it, books and a vase, the tall oak
  // cabinet by the window, a clock and the air conditioner.
  place(room, 'modern_wooden_cabinet', { at: [2.92, 0, 6.2], turn: Math.PI / 2, width: 1.8 });
  place(room, 'book_encyclopedia_set_01', { at: [2.9, 0.5, 5.65], turn: Math.PI / 2, width: 0.42 });
  place(room, 'ceramic_vase_03', { at: [2.9, 0.5, 6.92], height: 0.34 });
  rbox(room, 2.722, 2.765, 1.02, 1.64, 5.7, 6.74, mat.blackMetal, 0.008);
  slab(room, 2.765, 2.767, 1.035, 1.625, 5.715, 6.725, mat.smoked, { cast: false });
  rbox(room, 2.72, 3.07, 0, 1.9, 7.2, 7.75, mat.oak, 0.006);
  slab(room, 3.07, 3.076, 0.06, 1.84, 7.48, 7.72, mat.glass, { cast: false });
  slab(room, 3.07, 3.073, 0.06, 1.84, 7.225, 7.47, mat.oakWide, { cast: false });
  place(groups.inner, 'wall_clock', { at: [2.75, 1.78, 5.2], turn: Math.PI / 2, width: 0.46, shadow: false });
  rbox(groups.inner, 2.72, 2.93, 2.22, 2.5, 6.45, 7.3, mat.white, 0.03);
  slab(groups.inner, 2.93, 2.932, 2.25, 2.3, 6.5, 7.25, mat.frame, { cast: false });
  place(room, 'potted_plant_02', { at: [5.85, 0, 7.78], height: 1.05 });
  for (const z of [5.7, 6.55]) place(groups.north, 'hanging_picture_frame_01', { at: [W - 0.02, 1.02, z], turn: -Math.PI / 2, width: 0.52, hide: 'glass', shadow: false });

  // ---- Bedroom: upholstered bed against a slatted panel, bedside tables, wardrobe --------------
  const slats = stripes('#2b2d31', '#17181b', 26);
  slab(groups.south, 0, 0.035, 0, H, 5.15, 7.45, new THREE.MeshStandardMaterial({ map: slats, roughness: 0.9 }), { cast: false });
  rbox(room, 0.035, 0.17, 0.1, 1.12, 5.36, 7.24, mat.bedframe, 0.05);
  rbox(room, 0.12, 2.12, 0.07, 0.34, 5.38, 7.22, mat.bedframe, 0.03);
  for (const [x, z] of [[0.2, 5.46], [2.04, 5.46], [0.2, 7.14], [2.04, 7.14]]) slab(room, x - 0.03, x + 0.03, 0, 0.07, z - 0.03, z + 0.03, mat.blackMetal);
  rbox(room, 0.17, 2.08, 0.34, 0.56, 5.43, 7.17, mat.linen, 0.08);
  const spread = stripes('#6f9a88', '#eef2ec', 11);
  const weave = new THREE.TextureLoader().load('assets/textures/linen_normal.jpg');
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(5, 5);
  const duvet = make(room, duvetGeometry(0.72, 2.16, 5.37, 7.23, 0.575, 0.3, 0.11), new THREE.MeshStandardMaterial({ map: spread, normalMap: weave, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 1, side: THREE.DoubleSide }), 0, 0, 0);
  duvet.castShadow = true;
  for (const z of [5.86, 6.74]) {
    for (const geo of pillowGeometry(0.72, 0.46, 0.2)) {
      const pillow = make(room, geo, mat.linen, 0.47, 0.72, z);
      pillow.rotation.set(0, Math.PI / 2, 0);
      pillow.rotation.z = 0;
      pillow.rotateX(-0.5);
    }
  }
  place(room, 'side_table_01', { at: [0.27, 0, 5.1], width: 0.42 });
  place(room, 'side_table_01', { at: [0.26, 0, 7.43], width: 0.4 });
  place(room, 'ceramic_vase_03', { at: [0.25, 0.36, 5.1], height: 0.26 });
  rbox(room, 0, 2.6, 0, 2.45, 3.57, 4.17, mat.white, 0.004);
  for (const x of [0.87, 1.74]) slab(room, x, x + 0.006, 0.04, 2.41, 4.17, 4.175, mat.frame, { cast: false });
  for (const x of [0.8, 0.94, 1.67, 1.81]) rod(room, [x, 0.95, 4.185], [x, 1.25, 4.185], 0.006, mat.blackMetal);
  // Door casings.
  for (const [x0, x1, z0, z1] of [[2.595, 2.735, 4.25, 4.27], [2.595, 2.735, 5.13, 5.15], [1.835, 1.985, 1.71, 1.73], [1.835, 1.985, 2.5, 2.52]]) slab(room, x0, x1, 0, 2.07, z0, z1, mat.white, { cast: false });
  slab(room, 2.595, 2.735, 2.05, 2.09, 4.25, 5.15, mat.white, { cast: false });
  slab(room, 1.835, 1.985, 2.05, 2.09, 1.71, 2.52, mat.white, { cast: false });

  // ---- Bathroom: marble-look tiles, walk-in shower, wall-hung vanity, washing machine ---------
  const clad = (x0, x1, z0, z1) => slab(groups.inner, x0, x1, 0, 2.4, z0, z1, mat.marble, { cast: false });
  clad(0, 0.012, 0.93, 2.53);
  clad(0, 1.85, 0.93, 0.942);
  clad(1.838, 1.85, 0.93, 1.73);
  clad(1.838, 1.85, 2.5, 3.43);
  clad(0.3, 1.85, 3.418, 3.43);
  clad(0.3, 0.312, 2.53, 3.43);
  clad(0, 0.3, 2.518, 2.53);
  slab(room, 0.31, 1.2, 0.004, 0.05, 2.54, 3.42, mat.ceramic);
  make(room, new THREE.PlaneGeometry(0.88, 2.05), mat.glass, 1.2, 1.05, 2.98, { cast: false, receive: false }).rotation.y = Math.PI / 2;
  rod(room, [0.75, 2.4, 3.0], [0.75, 2.2, 3.0], 0.01, mat.chrome);
  make(room, new THREE.CylinderGeometry(0.12, 0.12, 0.012, 24), mat.chrome, 0.75, 2.19, 3.0);
  slab(room, 0.012, 0.46, 0.5, 0.85, 1.76, 2.4, mat.white); // vanity
  slab(room, 0.012, 0.47, 0.85, 0.9, 1.75, 2.41, mat.ceramic);
  rod(room, [0.1, 0.9, 2.08], [0.1, 1.06, 2.08], 0.011, mat.chrome);
  rod(room, [0.1, 1.06, 2.08], [0.22, 1.04, 2.08], 0.009, mat.chrome);
  slab(room, 0.012, 0.15, 1.25, 1.9, 1.8, 2.36, mat.white); // mirror cabinet
  slab(room, 0.15, 0.156, 1.27, 1.88, 1.82, 2.34, mat.mirror, { cast: false });
  slab(room, 0.02, 0.62, 0, 0.85, 0.95, 1.55, mat.white); // washing machine
  const drum = make(room, new THREE.CylinderGeometry(0.19, 0.19, 0.02, 32), mat.smoked, 0.63, 0.45, 1.25, { cast: false });
  drum.rotation.z = Math.PI / 2;
  const bowl = make(room, new THREE.CylinderGeometry(0.18, 0.14, 0.3, 28), mat.ceramic, 1.25, 0.32, 1.22);
  bowl.scale.set(1, 1, 1.35);
  slab(room, 1.08, 1.42, 0.24, 0.5, 0.942, 1.04, mat.ceramic);
  const lid = make(room, new THREE.CylinderGeometry(0.18, 0.18, 0.03, 28), mat.ceramic, 1.25, 0.485, 1.22);
  lid.scale.set(1, 1, 1.35);

  // ---- Balcony: tiled, inside a white box frame with a glass balustrade --------------------
  slab(room, 2.81, 5.61, -0.12, 0.0, OUT, RAIL, mat.boxWhite);
  flat(2.9, 5.52, OUT, RAIL - 0.06, mat.tile, 0.003);
  for (const x of [2.81, 5.47]) slab(groups.facade, x, x + 0.14, 0, H + 0.2, OUT, RAIL, mat.boxWhite);
  slab(ceiling, 2.81, 5.61, H + 0.06, H + 0.22, OUT, RAIL, mat.boxWhite);
  make(groups.facade, new THREE.PlaneGeometry(2.52, 1.05), mat.glass, 4.21, 0.56, RAIL - 0.03, { cast: false, receive: false });
  slab(groups.facade, 2.95, 5.47, 1.08, 1.11, RAIL - 0.05, RAIL - 0.01, mat.chrome);
  place(room, 'outdoor_table_chair_set_01', { at: [4.7, 0.004, 9.3], turn: Math.PI / 2, depth: 1.7 });

  // ---- Lamps ---------------------------------------------------------------------------
  const ceilingSpot = new THREE.SpotLight(0xffe6c6, 17, 8, 1.05, 0.85, 1.6);
  ceilingSpot.position.set(4.4, H - 0.04, 6.1);
  ceilingSpot.target.position.set(4.5, 0, 6.1);
  ceilingSpot.shadow.mapSize.set(1024, 1024);
  ceilingSpot.shadow.bias = -0.0006;
  ceilingSpot.shadow.normalBias = 0.03;
  room.add(ceilingSpot, ceilingSpot.target);
  make(ceiling, new THREE.CylinderGeometry(0.2, 0.2, 0.05, 32), mat.blackMetal, 4.4, H - 0.03, 6.1, { cast: false });
  make(ceiling, new THREE.CircleGeometry(0.17, 32), mat.glowWarm, 4.4, H - 0.058, 6.1, { cast: false, receive: false }).rotation.x = Math.PI / 2;
  const lamps = [
    [0xffdcae, 2.6, 5, 5.25, 1.6, 3.85], // dining pendant
    [0xfff0dc, 2.2, 4.5, 4.9, 2.3, 1.2], // kitchen track
    [0xffd9a8, 1.2, 3, 5.25, 1.85, 2.34], // bar pendants
    [0xfff0dc, 1.8, 4, 2.7, 2.3, 2.1], // hall
    [0xffe6c6, 2.4, 5, 1.3, 2.35, 5.6], // bedroom
    [0xfff6ea, 1.8, 4, 0.95, 2.2, 1.9], // bathroom
  ].map(([color, intensity, dist, x, y, z]) => {
    const l = new THREE.PointLight(color, intensity, dist, 1.7);
    l.position.set(x, y, z);
    room.add(l);
    return { light: l, base: intensity };
  });
  for (const [x, z] of [[2.7, 2.1], [1.3, 5.6], [0.95, 1.9]]) {
    make(ceiling, new THREE.CylinderGeometry(0.06, 0.06, 0.012, 16), mat.glowWhite, x, (z < 3.4 && x < 1.9 ? 2.4 : H) - 0.007, z, { cast: false, receive: false });
  }

  const blocks = [
    ...Object.values(SOLID).flat(),
    ...FITTINGS.map(([, x0, x1, z0, z1]) => [x0, x1, z0, z1]),
    ...OTHER_BLOCKS,
  ];

  return {
    size: { w: W, d: DEPTH, h: H },
    eye: EYE,
    group: room,
    ceiling,
    // The outer walls are taken away when they stand between the camera and the flat.
    cutaway: [
      { group: groups.south, show: (c) => c.x > 0 },
      { group: groups.north, show: (c) => c.x < W },
      { group: groups.back, show: (c, inside) => inside || c.z > 1.0 },
      { group: groups.facade, show: (c) => c.z < DEPTH },
      { group: groups.inner, show: () => true },
    ],
    blocks,
    viewpoints: VIEWPOINTS,
    orbit: { home: [W / 2 + 6.5, 12.5, DEPTH + 7.5], target: [W / 2, 0.6, 4.7], min: 8, max: 26 },
    window: { x: 4.2, z: OUT, nx: 0, nz: 1 },
    lamps,
    spot: ceilingSpot,
    setLook(look) {
      mat.pane.opacity = 0.035 + 0.035 * look.night;
      mat.sheer.opacity = 0.5 - 0.1 * look.night;
    },
  };
}
