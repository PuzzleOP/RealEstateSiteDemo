// Life on the streets of a mapped neighbourhood (site.roads and site.greens, from
// OpenStreetMap): the carriageways themselves, cars driving along them and parked beside
// them, lamp posts on the boulevards, and trees along the streets and in the parks.
//
// Where the streets run is real. The cars, the lamps and each single tree are set out by
// rule along them, not surveyed.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, tex } from './kit.js';
import { carParts } from './grounds.js';

const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
// Boulevard carriageways are mapped one each way ('street'); the rest are 'lane'.
const WIDTH = { main: 10.5, street: 7.4, lane: 5.6 };
const PAINT = [0xf4f4f1, 0xf4f4f1, 0xd9dbde, 0xb9bdc2, 0x8d9299, 0x3b3f46, 0x1e2024, 0x1e2024, 0xa3221f, 0x2f4f7a, 0x6d7f5a, 0xc9a13a];

function ribbon(pts, width, y, tile) {
  const pos = [];
  const uv = [];
  const idx = [];
  let run = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len;
    const nz = (b[0] - a[0]) / len;
    if (i) run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    pos.push(pts[i][0] - (nx * width) / 2, y, pts[i][1] - (nz * width) / 2, pts[i][0] + (nx * width) / 2, y, pts[i][1] + (nz * width) / 2);
    uv.push(0, run / tile, 1, run / tile);
    if (i) {
      const k = (i - 1) * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
  geo.setIndex(idx);
  return geo;
}

// Asphalt 12 m long: kerb lines at the edges and, with `dashes`, a broken line down the middle.
function asphalt(dashes) {
  const map = tex(128, 256, (g, w, h) => {
    g.fillStyle = '#3d3f43';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},0.035)`;
      g.fillRect((i * 37) % w, (i * 91) % h, 2, 2);
    }
    g.fillStyle = '#c9cac6';
    g.fillRect(3, 0, 2, h);
    g.fillRect(w - 5, 0, 2, h);
    if (dashes) g.fillRect(w / 2 - 1, 0, 2, h * 0.45);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

function inside(x, z, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** A line of [x, z] points as something to travel along: lengths, directions, a point at s. */
function pathOf(pts) {
  const segs = [];
  let at = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    if (len < 0.05) continue;
    segs.push({ x: pts[i][0], z: pts[i][1], dx: (pts[i + 1][0] - pts[i][0]) / len, dz: (pts[i + 1][1] - pts[i][1]) / len, len, s: at });
    at += len;
  }
  return { segs, length: at, from: pts[0].join(), to: pts[pts.length - 1].join(), next: [] };
}

/**
 * Builds the streets into `scene`. Returns `tick(seconds)` to move the traffic and
 * `setNight(0..1)` for the lamps and headlights. `clearings` are [x, z, radius] circles to
 * leave free of trees, where someone will stand. Where the city itself is a survey, with its
 * own road surfaces, lamps and trees, `only: 'traffic'` draws the moving cars and no more.
 * `left` is for countries that drive on the left.
 */
export function buildStreets(scene, site, { clearings = [], only = null, left = false } = {}) {
  const extras = only !== 'traffic';
  const group = new THREE.Group();
  scene.add(group);
  const roads = site.roads || [];
  if (!roads.length) return { group, tick() {}, setNight() {} };
  const random = rng(8086);
  const widthOf = (road) => (road.lanes ? Math.max(road.lanes * 3.5, 5.6) : WIDTH[road.kind]);

  // ---- the carriageways --------------------------------------------------------------------
  for (const dashes of [true, false]) {
    const some = extras ? roads.filter((road) => (road.kind !== 'lane') === dashes) : [];
    if (!some.length) continue;
    const material = new THREE.MeshStandardMaterial({ map: asphalt(dashes), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30 });
    const mesh = new THREE.Mesh(mergeGeometries(some.map((road) => ribbon(road.pts, widthOf(road), 0.04, 12))), material);
    mesh.receiveShadow = true;
    mesh.renderOrder = -22;
    group.add(mesh);
  }

  // Where nothing may be planted or parked: inside a building, or on a carriageway.
  const footprints = site.buildings.map((b) => {
    const xs = b.pts.map((p) => p[0]);
    const zs = b.pts.map((p) => p[1]);
    return { pts: b.pts, x0: Math.min(...xs) - 2, x1: Math.max(...xs) + 2, z0: Math.min(...zs) - 2, z1: Math.max(...zs) + 2 };
  });
  const CELL = 60;
  const grid = new Map();
  const cellsOf = (x0, x1, z0, z1) => {
    const keys = [];
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) keys.push(`${i}/${j}`);
    return keys;
  };
  const put = (key) => (grid.get(key) || grid.set(key, { houses: [], lines: [] }).get(key));
  for (const f of footprints) for (const key of cellsOf(f.x0, f.x1, f.z0, f.z1)) put(key).houses.push(f);
  const paths = roads.map((road) => ({ ...pathOf(road.pts), road, half: widthOf(road) / 2 }));
  for (const path of paths) {
    for (const seg of path.segs) {
      const x1 = seg.x + seg.dx * seg.len;
      const z1 = seg.z + seg.dz * seg.len;
      for (const key of cellsOf(Math.min(seg.x, x1) - 8, Math.max(seg.x, x1) + 8, Math.min(seg.z, z1) - 8, Math.max(seg.z, z1) + 8)) put(key).lines.push({ seg, half: path.half });
    }
  }
  const plot = site.grounds?.plot;
  /** Is (x, z) clear of buildings by `room` metres and of every carriageway? */
  const clear = (x, z, room = 1.5) => {
    if (plot && inside(x, z, plot)) return false;
    const cell = grid.get(`${Math.floor(x / CELL)}/${Math.floor(z / CELL)}`);
    if (!cell) return true;
    for (const f of cell.houses) {
      if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) continue;
      if (inside(x, z, f.pts)) return false;
      for (const [px, pz] of f.pts) if (Math.hypot(px - x, pz - z) < room) return false;
    }
    for (const { seg, half } of cell.lines) {
      const t = Math.min(seg.len, Math.max(0, (x - seg.x) * seg.dx + (z - seg.z) * seg.dz));
      if (Math.hypot(seg.x + seg.dx * t - x, seg.z + seg.dz * t - z) < half + 0.6) return false;
    }
    return true;
  };

  // ---- cars: driving and parked -------------------------------------------------------------
  // A driving lane is a path with a sideways offset; a two-way street gives one each way.
  const lanes = [];
  for (const path of paths) {
    const { road } = path;
    if (road.oneway) {
      const n = road.kind === 'lane' ? 1 : road.lanes || 2;
      for (let i = 0; i < n; i++) lanes.push({ ...path, next: [], side: (i - (n - 1) / 2) * 3.3, speed: road.kind === 'lane' ? 7 : 12.5 });
    } else {
      const back = pathOf([...road.pts].reverse());
      const side = Math.min(1.7, path.half / 2) * (left ? -1 : 1);
      const speed = road.kind === 'lane' ? 7 : 11;
      lanes.push({ ...path, next: [], side, speed }, { ...back, road, half: path.half, side, speed });
    }
  }
  // Where a lane ends, the lanes that start there carry on (not straight back the way it came).
  const starts = new Map();
  for (const lane of lanes) (starts.get(lane.from) || starts.set(lane.from, []).get(lane.from)).push(lane);
  for (const lane of lanes) lane.next = (starts.get(lane.to) || []).filter((other) => other.to !== lane.from);
  const entries = lanes.filter((lane) => lane.length > 25);

  const cars = [];
  const share = COARSE ? 0.45 : 1;
  for (const lane of lanes) {
    const gap = lane.road.kind === 'lane' ? 190 : 62;
    for (let s = random() * gap; s < lane.length; s += gap * (0.5 + random())) {
      if (random() < share) cars.push({ lane, s, i: 0, pace: 0.82 + random() * 0.36, paint: PAINT[Math.floor(random() * PAINT.length)] });
    }
  }
  const parked = [];
  for (const path of paths) {
    if (path.road.kind !== 'lane' || !extras) continue;
    for (const seg of path.segs) {
      for (let t = 9; t < seg.len - 9; t += 5.4) {
        if (random() > 0.3 * share) continue;
        const flip = random() < 0.5 ? 1 : -1;
        const off = (path.half + 1.15) * flip;
        const x = seg.x + seg.dx * t - seg.dz * off;
        const z = seg.z + seg.dz * t + seg.dx * off;
        if (clear(x, z, 2.4)) parked.push({ x, z, yaw: Math.atan2(-seg.dz, seg.dx) + (flip < 0 ? Math.PI : 0), paint: PAINT[Math.floor(random() * PAINT.length)] });
      }
    }
  }

  const parts = carParts();
  const total = cars.length + parked.length;
  const paintwork = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.45 });
  const bodies = new THREE.InstancedMesh(parts.body, paintwork, total);
  const darks = new THREE.InstancedMesh(parts.dark, new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.3, metalness: 0.4 }), total);
  // Headlamps and tail lamps, which only show after dark.
  const lampBox = (x, z, w) => new THREE.BoxGeometry(0.06, 0.14, w).translate(x, 0.66, z);
  const beams = new THREE.MeshBasicMaterial({ color: 0xfff2cf, transparent: true, opacity: 0, depthWrite: false });
  const tails = new THREE.MeshBasicMaterial({ color: 0xff2a1c, transparent: true, opacity: 0, depthWrite: false });
  const heads = new THREE.InstancedMesh(mergeGeometries([lampBox(2.2, -0.55, 0.34), lampBox(2.2, 0.55, 0.34)]), beams, cars.length);
  const rears = new THREE.InstancedMesh(mergeGeometries([lampBox(-2.2, -0.55, 0.3), lampBox(-2.2, 0.55, 0.3)]), tails, cars.length);
  // A pool of light on the road ahead of each moving car.
  const glow = tex(64, 64, (g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(255,240,205,0.85)');
    grad.addColorStop(1, 'rgba(255,240,205,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
  // Light lying on the road has to win over the road's own pull towards the camera.
  const onRoad = { polygonOffset: true, polygonOffsetFactor: -16, polygonOffsetUnits: -140 };
  const poolMat = new THREE.MeshBasicMaterial({ map: glow, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, ...onRoad });
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 5).rotateX(-Math.PI / 2).translate(6.5, 0.1, 0), poolMat, cars.length);
  for (const mesh of [bodies, darks, heads, rears, pools]) {
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  bodies.castShadow = true;
  heads.renderOrder = rears.renderOrder = pools.renderOrder = 4;

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const color = new THREE.Color();
  const setCar = (index, x, z, yaw, moving) => {
    m.compose(pos.set(x, 0.05, z), q.setFromAxisAngle(up, yaw), one);
    bodies.setMatrixAt(index, m);
    darks.setMatrixAt(index, m);
    if (moving) {
      heads.setMatrixAt(index, m);
      rears.setMatrixAt(index, m);
      pools.setMatrixAt(index, m);
    }
  };
  cars.forEach((car, i) => bodies.setColorAt(i, color.setHex(car.paint)));
  parked.forEach((car, i) => {
    bodies.setColorAt(cars.length + i, color.setHex(car.paint));
    setCar(cars.length + i, car.x, car.z, car.yaw, false);
  });
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;

  function drive(dt) {
    for (let k = 0; k < cars.length; k++) {
      const car = cars[k];
      car.s += car.lane.speed * car.pace * dt;
      while (car.s >= car.lane.length) {
        // On to a street that starts here, or back in at the edge of the neighbourhood.
        const over = car.s - car.lane.length;
        const on = car.lane.next;
        car.lane = on.length ? on[Math.floor(random() * on.length)] : entries[Math.floor(random() * entries.length)];
        car.s = on.length ? over : 0;
        car.i = 0;
      }
      const { segs } = car.lane;
      while (car.i + 1 < segs.length && segs[car.i + 1].s <= car.s) car.i++;
      const seg = segs[car.i];
      const t = car.s - seg.s;
      setCar(k, seg.x + seg.dx * t - seg.dz * car.lane.side, seg.z + seg.dz * t + seg.dx * car.lane.side, Math.atan2(-seg.dz, seg.dx), true);
    }
    for (const mesh of [bodies, darks, heads, rears, pools]) mesh.instanceMatrix.needsUpdate = true;
  }
  drive(0);

  // ---- lamp posts along the boulevards -------------------------------------------------------
  const posts = [];
  for (const path of paths) {
    if (path.road.kind === 'lane' || !extras) continue;
    for (const seg of path.segs) {
      for (let t = (38 - (seg.s % 38)) % 38; t < seg.len; t += 38) {
        const off = path.half + 1.3;
        const x = seg.x + seg.dx * t - seg.dz * off;
        const z = seg.z + seg.dz * t + seg.dx * off;
        if (clear(x, z, 1) && !clearings.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 6)) posts.push({ x, z, yaw: Math.atan2(-seg.dz, seg.dx) + Math.PI / 2 });
      }
    }
  }
  const lampHead = new THREE.MeshStandardMaterial({ color: 0xf3f0e6, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 });
  const lampPool = new THREE.MeshBasicMaterial({ map: glow, color: 0xffcf96, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, ...onRoad });
  if (posts.length) {
    const pole = mergeGeometries([
      new THREE.CylinderGeometry(0.07, 0.11, 8.6, 6).translate(0, 4.3, 0),
      new THREE.BoxGeometry(2.3, 0.09, 0.09).translate(1.1, 8.55, 0),
    ]);
    const poles = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: 0x5b6066, roughness: 0.6, metalness: 0.5 }), posts.length);
    const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.1, 0.28).translate(2.0, 8.47, 0), lampHead, posts.length);
    const spills = new THREE.InstancedMesh(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2).translate(2.0, 0.12, 0), lampPool, posts.length);
    posts.forEach((post, i) => {
      m.compose(pos.set(post.x, 0, post.z), q.setFromAxisAngle(up, post.yaw), one);
      poles.setMatrixAt(i, m);
      lights.setMatrixAt(i, m);
      spills.setMatrixAt(i, m);
    });
    spills.renderOrder = 3;
    for (const mesh of [poles, lights, spills]) {
      mesh.frustumCulled = false;
      group.add(mesh);
    }
  }

  // ---- trees: along the streets and in the parks --------------------------------------------
  const spots = [];
  const plant = (x, z) => {
    if (clearings.some(([cx, cz, r]) => Math.hypot(cx - x, cz - z) < r)) return;
    if (clear(x, z, 2.2)) spots.push({ x, z, size: 0.75 + random() * 0.7, turn: random() * 6.28, shade: random() });
  };
  for (const path of extras ? paths : []) {
    const lane = path.road.kind === 'lane';
    for (const seg of path.segs) {
      for (let t = random() * 9; t < seg.len; t += lane ? 15 + random() * 9 : 13 + random() * 4) {
        for (const flip of lane ? [1, -1] : [1]) {
          if (lane && random() < 0.35) continue;
          const off = (path.half + (lane ? 4.2 : 3.4) + random() * 1.5) * flip;
          plant(seg.x + seg.dx * t - seg.dz * off, seg.z + seg.dz * t + seg.dx * off);
        }
      }
    }
  }
  for (const green of (extras && site.greens) || []) {
    const xs = green.map((p) => p[0]);
    const zs = green.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const z0 = Math.min(...zs);
    const w = Math.max(...xs) - x0;
    const d = Math.max(...zs) - z0;
    const tries = Math.min(220, Math.round((w * d) / 150));
    for (let i = 0; i < tries; i++) {
      const x = x0 + random() * w;
      const z = z0 + random() * d;
      if (inside(x, z, green)) plant(x, z);
    }
  }
  const keep = COARSE ? spots.filter((_, i) => i % 2 === 0) : spots;
  if (keep.length) {
    // A crown of three lumps, each a little off round, on a short trunk.
    const lump = (r, x, y, z) => {
      const geo = new THREE.IcosahedronGeometry(r, 1);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = 0.86 + 0.28 * Math.abs(Math.sin(p.getX(i) * 12.9 + p.getY(i) * 78.2 + p.getZ(i) * 37.7));
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.9, p.getZ(i) * k);
      }
      geo.translate(x, y, z);
      return geo;
    };
    const crown = mergeGeometries([lump(2.5, 0, 5.4, 0), lump(1.9, 1.3, 4.5, 0.6), lump(1.8, -1.1, 4.7, -0.9), lump(1.5, 0.2, 7.0, 0.3)]);
    crown.computeVertexNormals();
    const crowns = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), keep.length);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.26, 3.6, 6).translate(0, 1.8, 0), new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 1 }), keep.length);
    const size = new THREE.Vector3();
    keep.forEach((tree, i) => {
      m.compose(pos.set(tree.x, 0, tree.z), q.setFromAxisAngle(up, tree.turn), size.set(tree.size, tree.size * (0.9 + tree.shade * 0.3), tree.size));
      crowns.setMatrixAt(i, m);
      trunks.setMatrixAt(i, m);
      crowns.setColorAt(i, color.setRGB(0.2 + tree.shade * 0.1, 0.36 + tree.shade * 0.16, 0.16 + tree.shade * 0.06));
    });
    crowns.castShadow = true;
    crowns.receiveShadow = true;
    for (const mesh of [crowns, trunks]) {
      mesh.frustumCulled = false;
      group.add(mesh);
    }
  }

  let last = null;
  return {
    group,
    counts: { driving: cars.length, parked: parked.length, lamps: posts.length, trees: keep.length },
    tick(seconds) {
      const dt = last == null ? 0 : Math.min(0.1, Math.max(0, seconds - last));
      last = seconds;
      if (dt) drive(dt);
    },
    setNight(night) {
      beams.opacity = Math.min(1, night * 1.6);
      tails.opacity = Math.min(1, night * 1.6);
      poolMat.opacity = night * 0.55;
      lampHead.emissiveIntensity = night * 3;
      lampPool.opacity = night * 0.6;
    },
  };
}
