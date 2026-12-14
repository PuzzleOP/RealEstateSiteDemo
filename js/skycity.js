// Cevahir Sky City, Aerodrom, Skopje: the four towers as the map gives them, and a set of
// sample apartments for one of them.
//
// Real: where the towers stand, their outlines, 42 storeys and 136 m (OpenStreetMap).
// Sample: how each floor is divided, the apartments' sizes and which are still free. The
// developer's own plans are not used; a real unit list would replace unitsOf() below.
import * as THREE from 'three';

export const PROJECT = { key: 'skycity', name: 'Cevahir Sky City', tower: 'D', place: 'Aerodrom, Skopje', floors: 42, firstHome: 3 };
export let STOREY = 3.2;

// The finder's sites. Sky City is described in this file; another site brings its own
// numbers in the `project` block of its data file (see tools/build-tokyo.py).
export const SITES = { skycity: 'data/skycity.json', tokyo: 'data/tokyo.json' };

/** Loads a site's data and makes its project the one every function below works on. */
export async function loadSite(key) {
  const id = key in SITES ? key : 'skycity';
  const site = await (await fetch(SITES[id])).json();
  site.key = id;
  if (site.project) {
    Object.assign(PROJECT, site.project, { key: id });
    STOREY = site.project.storey ?? STOREY;
    CUTS = site.project.cuts ?? CUTS;
    CUTS_TOP = site.project.cutsTop ?? CUTS_TOP;
  }
  return site;
}

export const TYPES = [
  { beds: 1, label: '1 bedroom', color: '#2fb8a6', baths: 1 },
  { beds: 2, label: '2 bedrooms', color: '#4c8fe6', baths: 1 },
  { beds: 3, label: '3 bedrooms', color: '#8a68d8', baths: 2 },
  { beds: 4, label: '4 bedrooms', color: '#e58a2b', baths: 2 },
];
export const STATUS = { free: 'Available', held: 'Reserved', sold: 'Sold' };

// A floor is cut into apartments at these points round the outline (fractions of its length):
// nine on a usual floor, four large ones on each of the top two.
let CUTS = [0.02, 0.15, 0.265, 0.325, 0.455, 0.6, 0.68, 0.8, 0.87];
let CUTS_TOP = [0.02, 0.237, 0.455, 0.735];

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** A tower's outline as a ring to walk along: corners, lengths, and which way is out. */
export function ringOf(building) {
  let pts = building.pts.slice(0, -1).map(([x, z]) => ({ x, z }));
  const twice = pts.reduce((sum, p, i) => sum + p.x * pts[(i + 1) % pts.length].z - pts[(i + 1) % pts.length].x * p.z, 0);
  if (twice < 0) pts = pts.reverse();
  const edges = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    return { p, q, len, nx: (q.z - p.z) / len, nz: -(q.x - p.x) / len };
  });
  let at = 0;
  for (const e of edges) {
    e.s = at;
    at += e.len;
  }
  // The spine: a line down the middle of the tower's long side, where lifts and stairs are.
  const long = edges.reduce((a, b) => (b.len > a.len ? b : a));
  const ax = (long.q.x - long.p.x) / long.len;
  const az = (long.q.z - long.p.z) / long.len;
  const along = pts.map((p) => p.x * ax + p.z * az);
  const across = pts.map((p) => -p.x * az + p.z * ax);
  const u = (Math.min(...along) + Math.max(...along)) / 2;
  const v = (Math.min(...across) + Math.max(...across)) / 2;
  const half = Math.max(0, (Math.max(...along) - Math.min(...along) - (Math.max(...across) - Math.min(...across))) / 2);
  const on = (d) => ({ x: (u + d) * ax - v * az, z: (u + d) * az + v * ax });
  return { pts, edges, total: at, centre: on(0), spine: [on(-half), on(half)] };
}

/** The points of the outline from s0 to s1 (metres along it; s1 may pass the start). */
export function stretch(ring, s0, s1) {
  const out = [];
  const point = (s) => {
    const t = ((s % ring.total) + ring.total) % ring.total;
    const e = ring.edges.findLast((edge) => edge.s <= t) || ring.edges[0];
    const k = (t - e.s) / e.len;
    return { x: e.p.x + (e.q.x - e.p.x) * k, z: e.p.z + (e.q.z - e.p.z) * k, nx: e.nx, nz: e.nz };
  };
  out.push(point(s0));
  for (let lap = 0; lap < 2; lap++) {
    for (const e of ring.edges) {
      const s = e.s + lap * ring.total;
      if (s > s0 + 0.05 && s < s1 - 0.05) {
        // A corner: leave the edge before it and start the next, so the face stays flat.
        const before = ring.edges[(ring.edges.indexOf(e) + ring.edges.length - 1) % ring.edges.length];
        out.push({ x: e.p.x, z: e.p.z, nx: before.nx, nz: before.nz }, { x: e.p.x, z: e.p.z, nx: e.nx, nz: e.nz });
      }
    }
  }
  out.push(point(s1));
  return out;
}

/** The apartments of one floor: each a stretch of the outline, and the floor behind it. */
export function slotsOf(ring, cuts) {
  return cuts.map((cut, i) => {
    const s0 = cut * ring.total;
    const s1 = (i + 1 < cuts.length ? cuts[i + 1] : cuts[0] + 1) * ring.total;
    const line = stretch(ring, s0, s1);
    const mid = stretch(ring, (s0 + s1) / 2, (s0 + s1) / 2 + 0.01)[0];
    const azimuth = (Math.atan2(mid.nx, -mid.nz) * 180) / Math.PI;
    const slot = { index: i, span: s1 - s0, line, mid, faces: COMPASS[Math.round((((azimuth % 360) + 360) % 360) / 45) % 8] };
    slot.shape = footprint(ring, slot);
    // Sizes follow the drawing: most of the floor behind the facade is rooms, the edge is terrace.
    const gross = Math.abs(slot.shape.reduce((sum, p, k) => {
      const q = slot.shape[(k + 1) % slot.shape.length];
      return sum + p.x * q.z - q.x * p.z;
    }, 0)) / 2;
    slot.area = Math.round(gross * 0.78);
    slot.terrace = Math.round(gross * 0.14);
    slot.beds = slot.area < 62 ? 1 : slot.area < 92 ? 2 : slot.area < 125 ? 3 : 4;
    return slot;
  });
}

/** Every apartment in the tower, floor by floor. */
export function unitsOf(ring) {
  const usual = slotsOf(ring, CUTS);
  const top = slotsOf(ring, CUTS_TOP);
  const units = [];
  for (let floor = PROJECT.firstHome; floor <= PROJECT.floors; floor++) {
    const row = floor > PROJECT.floors - 2 ? top : usual;
    for (const slot of row) {
      const type = TYPES[slot.beds - 1];
      const seed = (floor * 31 + slot.index * 17 + 7) % 10;
      units.push({
        id: `${PROJECT.tower}${floor * 100 + slot.index + 1}`,
        floor, slot, type, beds: slot.beds, baths: type.baths, area: slot.area, terrace: slot.terrace, total: slot.area + slot.terrace,
        faces: slot.faces, top: row === top,
        status: seed < 6 ? 'free' : seed < 8 ? 'held' : 'sold',
        y0: (floor - 1) * STOREY, y1: floor * STOREY,
      });
    }
  }
  return units;
}

/** The middle of a floor, between the apartments: lifts, stairs and the corridor. */
export function coreOf(ring) {
  return footprint(ring, { line: stretch(ring, 0, ring.total) }).slice(-stretch(ring, 0, ring.total).length);
}

/** The area an apartment takes on its floor, for the drawn floor plan: from the facade in towards the spine. */
export function footprint(ring, slot, depth = ring.depth ?? 0.8) {
  const [a, b] = ring.spine;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const inner = slot.line.map((p) => {
    const k = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return { x: p.x + (a.x + dx * k - p.x) * depth, z: p.z + (a.z + dz * k - p.z) * depth };
  });
  return [...slot.line, ...inner.reverse()];
}

/** A band of the facade between two heights, a little proud of the wall: one apartment. */
export function bandGeometry(line, height, out = 0.5) {
  const pos = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    if (Math.hypot(a.x - b.x, a.z - b.z) < 0.01) {
      // Round a corner with one more face.
      pos.push(a.x + a.nx * out, 0, a.z + a.nz * out, b.x + b.nx * out, 0, b.z + b.nz * out, b.x + b.nx * out, height, b.z + b.nz * out);
      pos.push(a.x + a.nx * out, 0, a.z + a.nz * out, b.x + b.nx * out, height, b.z + b.nz * out, a.x + a.nx * out, height, a.z + a.nz * out);
      continue;
    }
    const ax = a.x + a.nx * out, az = a.z + a.nz * out, bx = b.x + b.nx * out, bz = b.z + b.nz * out;
    pos.push(ax, 0, az, bx, 0, bz, bx, height, bz, ax, 0, az, bx, height, bz, ax, height, az);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

// The facade, eight bays by eight floors: a pier, a tall window, the balcony's glass below
// it. After dark some of the windows are lit, and not all the same.
const BAYS = 8;
function bayTexture(lit) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const k = c.width / BAYS;
  g.fillStyle = lit ? '#000' : '#e6e3dc';
  g.fillRect(0, 0, c.width, c.height);
  let seed = 20261;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < BAYS; i++) {
    for (let j = 0; j < BAYS; j++) {
      const x = i * k;
      const y = j * k;
      if (lit) {
        const on = random();
        if (on > 0.46) continue;
        g.fillStyle = on < 0.1 ? '#cfe0ff' : on < 0.3 ? '#ffd9a0' : '#ffbf73';
        g.globalAlpha = 0.55 + random() * 0.45;
        g.fillRect(x + k * 0.11, y + k * 0.125, k * 0.78, k * 0.66);
        g.globalAlpha = 1;
        continue;
      }
      g.fillStyle = '#5f7d94';
      g.fillRect(x + k * 0.11, y + k * 0.125, k * 0.78, k * 0.66);
      g.fillStyle = '#7f9db3';
      g.fillRect(x + k * 0.11, y + k * 0.125, k * 0.78, k * 0.2);
      g.fillStyle = '#bfc6c9';
      g.fillRect(x + k * 0.485, y + k * 0.125, k * 0.03, k * 0.66);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * A tower: its walls and windows, a white balcony slab at every floor, the roof.
 * With fewer `floors` and `roof: false` it stops flat under the floor above.
 */
export function buildTower(ring, { floors = PROJECT.floors, roof = true } = {}) {
  const group = new THREE.Group();
  const height = floors * STOREY;

  // Walls, a metre inside the slabs' edge.
  const wall = stretch(ring, 0, ring.total);
  const pos = [];
  const uv = [];
  let run = 0;
  for (let i = 0; i + 1 < wall.length; i++) {
    const a = wall[i];
    const b = wall[i + 1];
    const len = Math.hypot(a.x - b.x, a.z - b.z);
    if (len < 0.01) continue;
    const ax = a.x - a.nx, az = a.z - a.nz, bx = b.x - b.nx, bz = b.z - b.nz;
    const u0 = run / 3.4 / BAYS, u1 = (run + len) / 3.4 / BAYS;
    pos.push(ax, 0, az, bx, 0, bz, bx, height, bz, ax, 0, az, bx, height, bz, ax, height, az);
    const v1 = floors / BAYS;
    uv.push(u0, 0, u1, 0, u1, v1, u0, 0, u1, v1, u0, v1);
    run += len;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const walls = new THREE.MeshStandardMaterial({ map: bayTexture(false), emissiveMap: bayTexture(true), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.42, metalness: 0.15, side: THREE.DoubleSide });
  const body = new THREE.Mesh(geo, walls);
  body.castShadow = body.receiveShadow = true;
  group.add(body);

  // Balcony slabs: the outline itself, one at each floor and one for the roof.
  const shape = new THREE.Shape(ring.pts.map((p) => new THREE.Vector2(p.x, p.z)));
  const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: false });
  slabGeo.rotateX(Math.PI / 2);
  const slabs = new THREE.InstancedMesh(slabGeo, new THREE.MeshStandardMaterial({ color: 0xf1efea, roughness: 0.7 }), floors + 1);
  const m = new THREE.Matrix4();
  for (let i = 0; i <= floors; i++) slabs.setMatrixAt(i, m.makeTranslation(0, i * STOREY + (i < floors ? 0.2 : roof ? 0.9 : -0.25), 0));
  slabs.castShadow = slabs.receiveShadow = true;
  group.add(slabs);

  return { group, setNight: (night) => { walls.emissiveIntensity = 0.9 * night; } };
}
