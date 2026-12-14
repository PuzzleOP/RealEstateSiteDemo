// East Gate Living, Skopje: what the developer publishes, and the model built from it.
//
// Published (eastgateliving.mk brochure and apartment pages): the four blocks A1, A2, B1, B2
// and their stepped heights, the floor plan of type 2T1 with its room areas, where that type
// sits in block A1, and apartment A1-2/26 on floor 4 facing east. Measured from those
// drawings for this model: wall positions (the plan gives areas, not lengths) and storey
// heights. Sample data, marked as such in the interface: availability, and the numbers of
// the 2T1 apartments on floors other than 4.
import * as THREE from 'three';
import { photo, standard } from './kit.js';
import { sunPosition, directionVector } from './daylight.js';

export const PROJECT = {
  name: 'East Gate Living',
  place: 'Belasica 2, Gazi Baba, Skopje',
  source: 'https://eastgateliving.mk/',
  planSource: 'https://eastgateliving.mk/en/apartments/a1-2-26/',
  lat: 41.998186,
  lon: 21.455098,
};

/** Type 2T1 as the brochure gives it. */
export const TYPE_2T1 = {
  code: '2T1',
  name: 'One-bedroom apartment',
  total: 51.59,
  living: 47.76,
  rooms: [
    { id: 'living', name: 'Living room', area: 20.24 },
    { id: 'bedroom', name: 'Bedroom', area: 12.09 },
    { id: 'kitchen', name: 'Kitchen', area: 7.7 },
    { id: 'bath', name: 'Bathroom', area: 4.49 },
    { id: 'hall', name: 'Hall', area: 3.24 },
    { id: 'balcony', name: 'Balcony', area: 3.83 },
  ],
};

export const GROUND = 3.6; // height of the ground floor
export const STOREY = 3.05;
/** Height of a floor's slab above the courtyard. */
export const floorY = (floor) => (floor <= 0 ? 0 : GROUND + (floor - 1) * STOREY);

// Storeys along each block, as shares of its length counted from the end that faces the
// middle of the complex (brochure sections). The A blocks rise 6, 9, 12, 15; the B blocks
// 7, 10, 13.
const STEPS = {
  A: [[0.144, 6], [0.434, 9], [0.608, 12], [1, 15]],
  B: [[0.13, 7], [0.434, 10], [1, 13]],
};
// Balconies along a long side, as shares of the length (floor plan of block A1, floor 4);
// `small` ones are the shallow ones in front of single rooms.
const BALCONIES = [[0.031], [0.149], [0.23, true], [0.313], [0.398], [0.466], [0.583, true], [0.666], [0.752], [0.839], [0.968]];
// Apartment boundaries along the east side of A1 on a typical floor, same measure.
const EAST_UNITS = [0, 0.126, 0.254, 0.34, 0.432, 0.606, 0.691, 0.779, 0.865, 1];
const HALF_BODY = 8.9; // half the depth of a block without its balconies
const BALCONY_OUT = 1.35;

/** The four blocks as boxes in the site frame (x east, z south), read from the site data. */
export function blocksOf(site) {
  return site.buildings.filter((b) => b.role === 'subject').map((b) => {
    const xs = b.pts.map((p) => p[0]);
    const zs = b.pts.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const z0 = Math.min(...zs);
    const z1 = Math.max(...zs);
    const north = (z0 + z1) / 2 < 0; // A1 and B2 stand north of the middle
    // `along(t)` turns a share of the length, counted from the middle end, into a z.
    const along = (t) => (north ? z1 - t * (z1 - z0) : z0 + t * (z1 - z0));
    return { name: b.name, cx, z0, z1, north, along, steps: STEPS[b.name[0]], x0: cx - HALF_BODY, x1: cx + HALF_BODY };
  });
}

const storeysAt = (block, t) => block.steps.find(([end]) => t <= end + 1e-6)[1];

/** Every block as the plain boxes of its steps: { block, x0, x1, y1, z0, z1, storeys }. */
export function blockBoxes(site) {
  const boxes = [];
  for (const block of blocksOf(site)) {
    let from = 0;
    for (const [end, storeys] of block.steps) {
      const za = block.along(from);
      const zb = block.along(end);
      boxes.push({ block: block.name, x0: block.x0, x1: block.x1, y1: floorY(storeys), z0: Math.min(za, zb), z1: Math.max(za, zb), storeys });
      from = end;
    }
  }
  return boxes;
}

/**
 * Tells whether the sun itself reaches an apartment's window at a clock hour of a season
 * day: it has to be up, on the east side, and clear of the blocks across the courtyard.
 */
export function sunTester(site, apartment, season) {
  const boxes = blockBoxes(site).filter((b) => b.block !== apartment.block);
  const { cell } = apartment;
  const from = [cell.x + 1.5, cell.y0 + 1.5, (cell.z0 + cell.z1) / 2];
  const dir = new THREE.Vector3();
  const shaded = (b) => {
    // Does the ray from the window towards the sun pass through this box?
    let near = 0;
    let far = Infinity;
    const axes = [[from[0], dir.x, b.x0, b.x1], [from[1], dir.y, 0, b.y1], [from[2], dir.z, b.z0, b.z1]];
    for (const [o, d, lo, hi] of axes) {
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) return false;
        continue;
      }
      const a = (lo - o) / d;
      const c = (hi - o) / d;
      near = Math.max(near, Math.min(a, c));
      far = Math.min(far, Math.max(a, c));
      if (near > far) return false;
    }
    return true;
  };
  return (hour) => {
    const { azimuth, elevation } = sunPosition(hour, season);
    if (elevation < 1) return false;
    directionVector(azimuth, elevation, dir);
    return dir.x >= 0.12 && !boxes.some(shaded); // the windows look east
  };
}

/** The first and last clock time of direct sun on an apartment's window, and the hours of it. */
export function sunOnWindow(site, apartment, season) {
  const reaches = sunTester(site, apartment, season);
  let first = null;
  let last = null;
  let minutes = 0;
  for (let minute = 0; minute < 1440; minute += 5) {
    if (!reaches(minute / 60)) continue;
    first ??= minute / 60;
    last = minute / 60;
    minutes += 5;
  }
  return { first, last, hours: minutes / 60 };
}

/** The 2T1 apartments in block A1: one above the other on the east side, floors 1 to 8. */
export function apartments(site) {
  const a1 = blocksOf(site).find((b) => b.name === 'A1');
  const [t0, t1] = [EAST_UNITS[3], EAST_UNITS[4]];
  // Availability here is sample data for the presentation.
  const sample = { 1: 'sold', 2: 'available', 3: 'reserved', 4: 'available', 5: 'sold', 6: 'available', 7: 'available', 8: 'reserved' };
  return Array.from({ length: 8 }, (_, i) => {
    const floor = i + 1;
    return {
      id: `A1-2-${floor}`,
      number: floor === 4 ? 'A1-2/26' : `A1-2, floor ${floor}`,
      block: 'A1',
      floor,
      type: TYPE_2T1,
      faces: 'East',
      status: sample[floor],
      real: floor === 4,
      // The cell on the facade, in the site frame.
      cell: { x: a1.x1, z0: a1.along(t1), z1: a1.along(t0), y0: floorY(floor), y1: floorY(floor) + STOREY },
    };
  });
}

/**
 * Where an apartment's interior stands: its plan origin (inner south-west corner) is 8.27 m
 * behind the inside of the east facade, and the interior is turned a quarter circle so that
 * its window wall looks east.
 */
export function placement(site, apartment) {
  const a1 = blocksOf(site).find((b) => b.name === 'A1');
  return { x: a1.x1 - 0.35 - 8.27, z: a1.along(EAST_UNITS[3]) - 0.22, y: floorY(apartment.floor), yaw: Math.PI / 2 };
}

/** Other apartments of A1's east side on the same floors, drawn but not open in this demo. */
export function otherCells(site) {
  const a1 = blocksOf(site).find((b) => b.name === 'A1');
  const cells = [];
  for (let i = 0; i < EAST_UNITS.length - 1; i++) {
    if (i === 3) continue;
    const mid = (EAST_UNITS[i] + EAST_UNITS[i + 1]) / 2;
    const storeys = storeysAt(a1, mid);
    for (let floor = 1; floor < storeys; floor++) {
      cells.push({ x: a1.x1, z0: a1.along(EAST_UNITS[i + 1]), z1: a1.along(EAST_UNITS[i]), y0: floorY(floor), y1: floorY(floor) + STOREY });
    }
  }
  return cells;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

function hash(n) {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Draws the four blocks. The walls are clad in panels that stand off them, so the windows
 * sit back in real reveals; behind each pane there is a dark room, sometimes a curtain or a
 * blind, and the glass over it mirrors the sky. Balconies are the white and yellow boxes of
 * the real facades, with glass balustrades and handrails.
 *
 * Returns `setNight(0..1)` for the lit windows and `openAt(floor)`, which takes away the
 * drawn facade of the 2T1 apartment on that floor (the open interior brings its own).
 */
export function buildBlocks(scene, site) {
  const group = new THREE.Group();
  scene.add(group);
  const PROUD = 0.22; // how far the cladding stands off the wall: the depth of a window reveal
  // The walls glow a little by day, standing in for the light that the ground throws onto a
  // wall in shade; `setNight` turns it down.
  const wallMat = photo('plaster', 3, { color: 0x9b9da1, roughness: 0.95, emissive: 0x9b9da1, emissiveIntensity: 0.06 });
  const base = photo('plinth', 2.4, { color: 0x8d8f93, roughness: 1, emissive: 0x8d8f93, emissiveIntensity: 0.06 });
  const roofMat = photo('roof', 3, { color: 0xa9adb3, roughness: 1 });
  const capMat = standard(0xc9cac7, { roughness: 0.9 });
  const plantMat = standard(0x8e9297, { roughness: 0.6, metalness: 0.3 });
  const panelMat = standard(0xffffff, { roughness: 0.86, emissive: 0xffffff, emissiveIntensity: 0.03 });
  const backMat = standard(0x14171c, { roughness: 0.95 });
  const drapeMat = standard(0xffffff, { roughness: 1 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x8799a8, roughness: 0.05, metalness: 1, envMapIntensity: 1.5, transparent: true, opacity: 0.58, depthWrite: false });
  const trimMat = standard(0xffffff, { roughness: 0.45, metalness: 0.55 });
  const litMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
  const frameMat = standard(0xffffff, { roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0.04 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xbfd6de, roughness: 0.06, metalness: 0.6, envMapIntensity: 1.2, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });

  const WHITE = new THREE.Color(0xf4f4f1);
  const YELLOW = new THREE.Color(0xf2c230);
  const LIGHT = new THREE.Color(0xdcdcd8);
  const DARK = new THREE.Color(0x5d6066);
  const STONE = new THREE.Color(0x70737a);
  const ANTHRACITE = new THREE.Color(0x2a2d32);
  const ALUMINIUM = new THREE.Color(0xc9ccd0);
  const DRAPES = [0xf3f0ea, 0xe6dfd2, 0xd3d6d8, 0xbdb6aa, 0x93a0aa, 0xf3f0ea].map((c) => new THREE.Color(c));
  const LIT = [0xf2c88e, 0xeab676, 0xf6dcb4, 0xd9e2f0].map((c) => new THREE.Color(c));

  const boxes = []; // the solid steps, roofs and what stands on them: [x0, x1, y0, y1, z0, z1, material]
  const lists = { panel: [], trim: [], frame: [], back: [], lit: [], drape: [], glass: [], rail: [] };
  const still = new THREE.Quaternion();
  const about = (angle) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
  const EAST = about(Math.PI / 2);
  const WEST = about(-Math.PI / 2);
  const SOUTH = about(0);
  const NORTH = about(Math.PI);
  // `stack` is the floor of the open 2T1 apartment that a part belongs to, if it does.
  const box = (list, xa, xb, y0, y1, z0, z1, c, stack = null) => {
    const x0 = Math.min(xa, xb);
    const x1 = Math.max(xa, xb);
    lists[list].push({ m: new THREE.Matrix4().compose(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), still, new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0)), c, stack });
  };
  const pane = (list, x, y, z, w, h, facing, c, stack = null) => {
    lists[list].push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), facing, new THREE.Vector3(w, h, 1)), c, stack });
  };
  const tint = (colour, n) => colour.clone().multiplyScalar(0.95 + hash(n) * 0.1);

  blocksOf(site).forEach((block, bi) => {
    const len = block.z1 - block.z0;
    const tOf = (z) => (block.north ? (block.z1 - z) / len : (z - block.z0) / len);
    const storeysOver = (z) => storeysAt(block, clamp01(tOf(z)));
    let from = 0;
    block.steps.forEach(([end, storeys], si) => {
      const z0 = Math.min(block.along(from), block.along(end));
      const z1 = Math.max(block.along(from), block.along(end));
      const top = floorY(storeys);
      boxes.push([block.x0, block.x1, 0, GROUND, z0, z1, base]);
      boxes.push([block.x0, block.x1, GROUND, top, z0, z1, wallMat]);
      // Roof: gravel inside a parapet, a stair head and a few machines.
      boxes.push([block.x0 + 0.3, block.x1 - 0.3, top, top + 0.12, z0 + 0.3, z1 - 0.3, roofMat]);
      const xa = block.x0 - PROUD;
      const xb = block.x1 + PROUD;
      boxes.push([xa, xa + 0.3, top, top + 0.95, z0, z1, capMat], [xb - 0.3, xb, top, top + 0.95, z0, z1, capMat]);
      boxes.push([xa, xb, top, top + 0.95, z0, z0 + 0.3, capMat], [xa, xb, top, top + 0.95, z1 - 0.3, z1, capMat]);
      const zm = (z0 + z1) / 2;
      if (z1 - z0 > 9) {
        boxes.push([block.cx - 2.2, block.cx + 2.2, top, top + 2.7, zm - 2.6, zm + 2.6, capMat]);
        for (let k = 0; k < 3; k++) {
          const x = block.cx + (hash(bi * 53 + si * 7 + k) - 0.5) * 9;
          const z = zm + (k % 2 ? 1 : -1) * (4.4 + hash(bi * 17 + si * 3 + k) * 1.5);
          if (z > z0 + 1.5 && z < z1 - 1.5) boxes.push([x - 0.7, x + 0.7, top + 0.12, top + 1.2, z - 0.5, z + 0.5, plantMat]);
        }
      }
      from = end;
    });

    // The open apartment's share of the east side of A1.
    const cellZ = block.name === 'A1' ? [block.along(EAST_UNITS[3]), block.along(EAST_UNITS[4])].sort((a, b) => a - b) : null;
    const cuts = block.steps.slice(0, -1).map(([end]) => block.along(end));

    // The two long sides, with their balconies.
    for (const face of [1, -1]) {
      const fx = face > 0 ? block.x1 : block.x0;
      const columns = [];
      const count = Math.floor(len / 3.4);
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        if (BALCONIES.some(([c, small]) => Math.abs(c - t) * len < (small ? 1.5 : 2.2))) continue;
        columns.push({ u: block.along(t), w: 1.7, n: i });
      }
      BALCONIES.forEach(([c, small], k) => columns.push({ u: block.along(c), w: (small ? 2.0 : 2.9) - 0.5, balcony: true, small, k, n: 100 + k, top: storeysAt(block, c) }));
      dress({
        from: block.z0,
        to: block.z1,
        columns,
        seed: bi * 977 + (face > 0 ? 0 : 499),
        storeysOver,
        cuts: [...cuts, ...(cellZ && face > 0 ? cellZ : [])],
        inCell: (u0, u1) => !!cellZ && face > 0 && u0 >= cellZ[0] - 0.02 && u1 <= cellZ[1] + 0.02,
        stackOf: (col, floor) => (block.name === 'A1' && face > 0 && col.k === 4 ? floor : null),
        box: (list, d0, d1, y0, y1, u0, u1, c, stack) => box(list, fx + face * d0, fx + face * d1, y0, y1, u0, u1, c, stack),
        pane: (list, d, y, u, w, h, c, stack) => pane(list, fx + face * d, y, u, w, h, face > 0 ? EAST : WEST, c, stack),
      });
    }
    // The two ends: three rows of windows each.
    for (const face of [1, -1]) {
      const fz = face > 0 ? block.z1 : block.z0;
      const storeys = storeysOver(fz - face * 0.5);
      dress({
        from: block.x0 - PROUD,
        to: block.x1 + PROUD,
        columns: [-5.4, 0, 5.4].map((dx, i) => ({ u: block.cx + dx, w: 1.7, n: 200 + i })),
        seed: bi * 613 + (face > 0 ? 71 : 233),
        storeysOver: () => storeys,
        cuts: [],
        inCell: () => false,
        stackOf: () => null,
        box: (list, d0, d1, y0, y1, u0, u1, c) => box(list, u0, u1, y0, y1, Math.min(fz + face * d0, fz + face * d1), Math.max(fz + face * d0, fz + face * d1), c, null),
        pane: (list, d, y, u, w, h, c) => pane(list, u, y, fz + face * d, w, h, face > 0 ? SOUTH : NORTH, c, null),
      });
    }
  });

  // Dresses one wall: cladding panels storey by storey, and in each column of openings the
  // room behind, its curtains, the glass and the frame. `u` runs along the wall, `d` out of it.
  function dress(side) {
    const { seed, storeysOver } = side;
    const clad = (ua, ub, colour, n) => {
      const edges = [ua, ...side.cuts.filter((c) => c > ua + 0.05 && c < ub - 0.05).sort((a, b) => a - b), ub];
      for (let e = 0; e < edges.length - 1; e++) {
        const pieces = Math.max(1, Math.ceil((edges[e + 1] - edges[e]) / 2.3));
        for (let k = 0; k < pieces; k++) {
          const u0 = edges[e] + ((edges[e + 1] - edges[e]) * k) / pieces;
          const u1 = edges[e] + ((edges[e + 1] - edges[e]) * (k + 1)) / pieces;
          const storeys = storeysOver((u0 + u1) / 2);
          for (let floor = 0; floor < storeys; floor++) {
            const c = tint(floor ? colour : STONE, seed + n * 31 + floor * 7 + e * 3 + k);
            side.box('panel', 0, PROUD, floorY(floor), floorY(floor + 1) - 0.02, u0 + 0.01, u1 - 0.01, c, side.inCell(u0, u1) ? floor : null);
          }
        }
      }
    };

    let edge = side.from;
    for (const col of [...side.columns].sort((a, b) => a.u - b.u)) {
      const u0 = col.u - col.w / 2;
      const u1 = col.u + col.w / 2;
      clad(edge, u0, LIGHT, col.n);
      edge = u1;
      const storeys = Math.min(storeysOver(u0), storeysOver(u1));
      for (let floor = 0; floor < storeys; floor++) {
        const y0 = floorY(floor);
        const y1 = floorY(floor + 1) - 0.02;
        const n = seed + col.n * 131 + floor * 17;
        if (col.balcony && floor === 0) {
          side.box('panel', 0, PROUD, y0, y1, u0, u1, tint(STONE, n), null);
          continue;
        }
        const h = col.balcony ? 2.3 : floor ? 1.7 : 2.5;
        const y = col.balcony ? y0 + 0.05 + h / 2 : y0 + (floor ? 1.55 : 1.75);
        const stack = side.inCell(u0, u1) ? floor : null;
        // Cladding under and over the opening: darker bands that tie the windows into strips.
        const band = floor ? (col.balcony ? LIGHT : DARK) : STONE;
        if (y - h / 2 - y0 > 0.03) side.box('panel', 0, PROUD, y0, y - h / 2, u0, u1, tint(band, n + 1), stack);
        side.box('panel', 0, PROUD, y + h / 2, y1, u0, u1, tint(band, n + 2), stack);
        // The opening itself, from the room outwards.
        side.pane('back', 0.03, y, col.u, col.w, h, null, stack);
        const lit = hash(n + 3);
        if (lit < 0.5) side.pane('lit', 0.05, y, col.u, col.w, h, LIT[Math.floor(lit * 8) % 4], stack);
        const drape = hash(n + 5);
        const cloth = DRAPES[Math.floor(hash(n + 6) * DRAPES.length)];
        if (floor && drape > 0.28) {
          const share = 0.26 + hash(n + 7) * 0.2;
          if (drape > 0.88) {
            const drop = h * (0.3 + hash(n + 8) * 0.7);
            side.pane('drape', 0.07, y + h / 2 - drop / 2, col.u, col.w, drop, cloth, stack);
          } else {
            if (drape < 0.7 || drape > 0.8) side.pane('drape', 0.07, y, u0 + (col.w * share) / 2, col.w * share, h, cloth, stack);
            if (drape > 0.5) side.pane('drape', 0.07, y, u1 - (col.w * share) / 2, col.w * share, h, cloth, stack);
          }
        }
        side.pane('glass', 0.11, y, col.u, col.w, h, null, stack);
        // Frame: a mullion, a head and a foot, and under plain windows a sill that stands out.
        side.box('trim', 0.09, 0.15, y - h / 2, y + h / 2, col.u - 0.03, col.u + 0.03, ANTHRACITE, stack);
        side.box('trim', 0.09, 0.15, y + h / 2 - 0.06, y + h / 2, u0, u1, ANTHRACITE, stack);
        side.box('trim', 0.09, 0.15, y - h / 2, y - h / 2 + 0.06, u0, u1, ANTHRACITE, stack);
        if (!col.balcony) side.box('trim', 0, PROUD + 0.06, y - h / 2 - 0.045, y - h / 2, u0 - 0.04, u1 + 0.04, ALUMINIUM, stack);
        if (!col.balcony && floor && hash(n + 9) > 0.86) {
          // Now and then an air conditioner under the window.
          side.box('trim', PROUD, PROUD + 0.32, y - h / 2 - 0.75, y - h / 2 - 0.2, col.u - 0.42, col.u + 0.42, ALUMINIUM, stack);
        }
      }
      if (col.balcony) {
        const half = col.small ? 1.0 : 1.45;
        const reach = col.small ? 0.9 : BALCONY_OUT;
        for (let floor = 1; floor < col.top; floor++) {
          const y = floorY(floor);
          const stack = side.stackOf(col, floor);
          const colour = hash(seed + col.k * 17 + floor * 29) > 0.8 ? YELLOW : WHITE;
          side.box('frame', 0, reach, y - 0.12, y + 0.06, col.u - half, col.u + half, colour, stack);
          side.box('frame', 0, reach, y + STOREY - 0.3, y + STOREY - 0.14, col.u - half, col.u + half, colour, stack);
          side.box('frame', 0, reach, y, y + STOREY - 0.14, col.u - half, col.u - half + 0.14, colour, stack);
          side.box('frame', 0, reach, y, y + STOREY - 0.14, col.u + half - 0.14, col.u + half, colour, stack);
          side.pane('rail', reach - 0.03, y + 0.6, col.u, half * 2 - 0.28, 1.05, null, stack);
          side.box('trim', reach - 0.06, reach, y + 1.12, y + 1.16, col.u - half + 0.14, col.u + half - 0.14, ALUMINIUM, stack);
        }
      }
    }
    clad(edge, side.to, LIGHT, 999);
  }

  const blockers = [];
  for (const [x0, x1, y0, y1, z0, z1, mat] of boxes) {
    const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    const tile = mat.userData.tile;
    if (tile) {
      // Fit the photograph to real metres on every face.
      const uv = geo.attributes.uv;
      const sizes = [[z1 - z0, y1 - y0], [z1 - z0, y1 - y0], [x1 - x0, z1 - z0], [x1 - x0, z1 - z0], [x1 - x0, y1 - y0], [x1 - x0, y1 - y0]];
      for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) uv.setXY(f * 4 + v, (uv.getX(f * 4 + v) * sizes[f][0]) / tile, (uv.getY(f * 4 + v) * sizes[f][1]) / tile);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (mat === wallMat || mat === base) blockers.push(mesh);
  }

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const plane = new THREE.PlaneGeometry(1, 1);
  const sets = [];
  const batch = (list, geo, material, { cast = false, receive = true, order = 0 } = {}) => {
    const items = lists[list];
    const mesh = new THREE.InstancedMesh(geo, material, items.length);
    items.forEach((item, i) => {
      mesh.setMatrixAt(i, item.m);
      if (item.c) mesh.setColorAt(i, item.c);
    });
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.renderOrder = order;
    group.add(mesh);
    sets.push({ mesh, items });
    return mesh;
  };
  batch('panel', cube, panelMat);
  batch('trim', cube, trimMat);
  batch('frame', cube, frameMat, { cast: true });
  batch('back', plane, backMat, { receive: false });
  const lit = batch('lit', plane, litMat, { receive: false, order: 1 });
  lit.visible = false;
  batch('drape', plane, drapeMat);
  batch('glass', plane, glassMat, { receive: false, order: 2 });
  batch('rail', plane, railMat, { receive: false, order: 3 });

  const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0);

  return {
    group,
    blockers,
    setNight(night) {
      litMat.opacity = night;
      lit.visible = night > 0.02;
      const day = 1 - night;
      wallMat.emissiveIntensity = base.emissiveIntensity = 0.01 + 0.05 * day;
      panelMat.emissiveIntensity = 0.004 + 0.026 * day;
      frameMat.emissiveIntensity = 0.004 + 0.036 * day;
      // Curtains in a lit room show the lamp behind them.
      drapeMat.emissive.setHex(0xffd9a8);
      drapeMat.emissiveIntensity = 0.22 * night;
    },
    openAt(openFloor) {
      for (const { mesh, items } of sets) {
        let changed = false;
        items.forEach((item, i) => {
          if (item.stack === null) return;
          mesh.setMatrixAt(i, item.stack === openFloor ? NOTHING : item.m);
          changed = true;
        });
        if (changed) mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
