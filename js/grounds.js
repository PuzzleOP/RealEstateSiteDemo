// The ground of the complex as it is mapped (© OpenStreetMap contributors): paving between
// the blocks, lawns, footpaths, parking, play areas and the streets around, laid over the
// satellite picture so that what is close stays sharp. On it: trees that are grown rather
// than drawn (ez-tree), parked cars and lamp posts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { photo, standard, rng, tex } from './kit.js';

const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

// A flat surface from an outline of [x, z] points, with its photograph `tile` metres wide.
function patch(pts, y, tile) {
  const geo = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))));
  geo.rotateX(-Math.PI / 2);
  const { position: p, uv } = geo.attributes;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
  geo.translate(0, y, 0);
  return geo;
}

// A strip of the given width along a line of [x, z] points.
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
    pos.push(pts[i][0] + (nx * width) / 2, y, pts[i][1] + (nz * width) / 2, pts[i][0] - (nx * width) / 2, y, pts[i][1] - (nz * width) / 2);
    uv.push(0, run / tile, width / tile, run / tile);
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

// The part of an outline west of the line x = limit.
function westOf(pts, limit) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (a[0] <= limit) out.push(a);
    if ((a[0] <= limit) !== (b[0] <= limit)) {
      const k = (limit - a[0]) / (b[0] - a[0]);
      out.push([limit, a[1] + (b[1] - a[1]) * k]);
    }
  }
  if (out.length) out.push(out[0]);
  return out;
}

function inside(x, z, poly) {
  let hit = false;
  for (let i = 0; i < poly.length - 1; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[i + 1];
    if ((z0 > z) !== (z1 > z) && x < x0 + ((z - z0) * (x1 - x0)) / (z1 - z0)) hit = !hit;
  }
  return hit;
}

function distanceToLine(x, z, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i];
    const dx = pts[i + 1][0] - x0;
    const dz = pts[i + 1][1] - z0;
    const k = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - x0 - k * dx, z - z0 - k * dz));
  }
  return best;
}

// A car: a bevelled body from its side outline, dark glass set into it, four wheels.
export function carParts() {
  const outline = (pts) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const body = new THREE.ExtrudeGeometry(outline([[-2.05, 0.24], [2.05, 0.24], [2.16, 0.46], [2.1, 0.7], [1.15, 0.88], [0.45, 1.38], [-0.95, 1.42], [-1.65, 1.02], [-2.08, 0.94], [-2.16, 0.6]]),
    { depth: 1.58, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3, curveSegments: 4 });
  body.translate(0, 0, -0.79);
  const side = new THREE.ExtrudeGeometry(outline([[1.0, 0.92], [0.42, 1.31], [-0.92, 1.35], [-1.5, 0.99], [-1.48, 0.92]]), { depth: 1.76, bevelEnabled: false });
  side.translate(0, 0, -0.88);
  const pane = (x0, y0, x1, y1) => {
    const g = new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) - 0.08, 0.03, 1.4);
    g.rotateZ(Math.atan2(y1 - y0, x1 - x0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2 + 0.012, 0);
    return g;
  };
  const wheels = [];
  for (const x of [-1.32, 1.3]) for (const z of [-0.8, 0.8]) {
    const w = new THREE.CylinderGeometry(0.32, 0.32, 0.2, 18);
    w.rotateX(Math.PI / 2);
    w.translate(x, 0.32, z);
    wheels.push(w);
  }
  const flat = (g) => (g.index ? g.toNonIndexed() : g);
  const dark = mergeGeometries([side, pane(1.15, 0.88, 0.45, 1.38), pane(-0.95, 1.42, -1.65, 1.02), ...wheels].map(flat));
  return { body, dark };
}

function lightPool() {
  return tex(128, 128, (g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(255,214,160,0.9)');
    grad.addColorStop(0.35, 'rgba(255,205,150,0.38)');
    grad.addColorStop(1, 'rgba(255,200,140,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
}

/**
 * Draws the ground and what stands on it. Returns `setNight(0..1)` for the lamps and
 * `tick(seconds)` for the wind in the leaves.
 */
export function buildGrounds(scene, site, onTreesReady) {
  const group = new THREE.Group();
  scene.add(group);
  const data = site.grounds;
  if (!data) return { group, setNight() {}, tick() {} };
  const random = rng(4173);

  const layer = (geos, material, order) => {
    if (!geos.length) return null;
    material.polygonOffset = true;
    // Above the satellite picture (which uses offsets of its own), each layer above the last.
    material.polygonOffsetFactor = -8 - order;
    material.polygonOffsetUnits = -40 - order * 6;
    const mesh = new THREE.Mesh(mergeGeometries(geos), material);
    mesh.receiveShadow = true;
    mesh.renderOrder = order - 20;
    group.add(mesh);
    return mesh;
  };

  const PAVING = 3.6;
  const paths = (kind) => data.paths.filter((p) => p.kind === kind);
  // The plot is mapped out to land east of the blocks that is not built on: pave what is.
  if (data.plot) layer([patch(westOf(data.plot, 58), 0.03, PAVING)], photo('paving', PAVING, { color: 0xdedcd6 }), 1);
  layer(paths('road').map((p) => ribbon(p.pts, p.w, 0.05, 5)), photo('asphalt', 5, { color: 0x8d8f93 }), 2);
  layer([...paths('drive').map((p) => ribbon(p.pts, p.w, 0.06, 5)), ...data.parking.filter((p) => p.surface !== 'dirt').map((p) => patch(p.pts, 0.06, 5))],
    photo('asphalt', 5, { color: 0x9a9b9e }), 3);
  layer([...paths('dirt').map((p) => ribbon(p.pts, p.w, 0.06, 5)), ...data.parking.filter((p) => p.surface === 'dirt').map((p) => patch(p.pts, 0.055, 5))],
    photo('asphalt', 5, { color: 0xc9b89c }), 3);
  layer(data.lawns.map((l) => patch(l, 0.1, 4.5)), photo('grass', 4.5, { color: 0xcfe0a8 }), 4);
  layer(paths('foot').map((p) => ribbon(p.pts, p.w, 0.12, 1.8)), photo('paving', 1.8, { color: 0xf1eee6 }), 5);
  layer(data.play.filter((p) => p.kind === 'playground').map((p) => patch(p.pts, 0.13, 3)), standard(0x9c7868, { roughness: 0.95 }), 6);
  layer(data.play.filter((p) => p.kind !== 'playground').map((p) => patch(p.pts, 0.13, 3)), standard(0x76898b, { roughness: 0.95 }), 6);
  // Centre lines of the streets.
  const dashes = tex(8, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#f2f2ee';
    g.fillRect(0, 0, w, h / 2);
  }, { repeat: [1, 1] });
  layer(paths('road').map((p) => ribbon(p.pts, 0.14, 0.07, 6)), new THREE.MeshStandardMaterial({ map: dashes, transparent: true, alphaTest: 0.5, roughness: 0.9 }), 7);

  // ---- Parked cars: rows across each car park, clear of its driving lanes ------------------
  const lanes = [...paths('drive'), ...paths('dirt')];
  const slots = [];
  for (const park of data.parking) {
    const xs = park.pts.map((p) => p[0]);
    const zs = park.pts.map((p) => p[1]);
    for (let x = Math.min(...xs) + 2.7; x < Math.max(...xs) - 2.4; x += 5.6) {
      for (let z = Math.min(...zs) + 1.5; z < Math.max(...zs) - 1.2; z += 2.6) {
        const fits = [[-2.3, -1], [2.3, -1], [-2.3, 1], [2.3, 1]].every(([dx, dz]) => inside(x + dx, z + dz, park.pts));
        if (!fits || lanes.some((lane) => distanceToLine(x, z, lane.pts) < 4.9) || random() > 0.72) continue;
        slots.push([x, z, random() > 0.5 ? 0 : Math.PI]);
      }
    }
  }
  if (slots.length) {
    const parts = carParts();
    const paint = new THREE.InstancedMesh(parts.body, standard(0xffffff, { roughness: 0.32, metalness: 0.55 }), slots.length);
    const trim = new THREE.InstancedMesh(parts.dark, standard(0x14171b, { roughness: 0.28, metalness: 0.5 }), slots.length);
    const PAINTS = [0xf2f2f0, 0xf2f2f0, 0xc9ccd0, 0xc9ccd0, 0x8a8d92, 0x2a2c30, 0x1b1c1f, 0x1f3352, 0x7d1f22, 0x3c4a3f];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    slots.forEach(([x, z, turn], i) => {
      const s = 0.94 + random() * 0.12;
      m.compose(new THREE.Vector3(x, 0.06, z), q.setFromAxisAngle(up, turn), new THREE.Vector3(s, s, s));
      paint.setMatrixAt(i, m);
      trim.setMatrixAt(i, m);
      paint.setColorAt(i, new THREE.Color(PAINTS[Math.floor(random() * PAINTS.length)]));
    });
    paint.castShadow = trim.castShadow = true;
    paint.receiveShadow = true;
    group.add(paint, trim);
  }

  // ---- Trees: three grown once, then stood on the lawns at their own size and turn -----------
  const wind = { value: 0 };
  const spots = data.trees || [];
  // The tree library is large: fetch it on the side and plant when it is there.
  if (spots.length) import('../vendor/ez-tree/ez-tree.es.js').then(({ Tree, TreePreset }) => {
    const kinds = (COARSE ? ['Ash Small', 'Oak Small', 'Aspen Small'] : ['Ash Medium', 'Oak Medium', 'Ash Small']).map((preset, k) => {
      const tree = new Tree();
      // loadPreset generates immediately. Supply the final seed up front.
      tree.loadFromJson({ ...structuredClone(TreePreset[preset]), seed: 1200 + k * 733 });
      const box = new THREE.Box3().setFromObject(tree);
      const bark = tree.branchesMesh.material;
      const leaf = tree.leavesMesh.material;
      const leaves = tree.leavesMesh.geometry;
      // Shade the crown as one rounded mass rather than card by card.
      const centre = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y * 0.62, (box.min.z + box.max.z) / 2);
      const { position: p, normal: n } = leaves.attributes;
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).sub(centre).normalize();
        n.setXYZ(i, v.x, v.y * 0.8 + 0.35, v.z);
      }
      leaves.normalizeNormals();
      const leafMat = new THREE.MeshStandardMaterial({ map: leaf.map, color: new THREE.Color(leaf.color).multiplyScalar(0.92), alphaTest: 0.2, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.85 });
      leafMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = wind;
        shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
          float phase = 0.0;
          #ifdef USE_INSTANCING
            phase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
          #endif
          float sway = sin(uTime * 1.3 + phase + position.y * 0.11) * 0.6 + sin(uTime * 3.1 + phase + position.x * 0.4) * 0.25;
          transformed.xz += uv.y * sway * 0.45 + sway * position.y * 0.0018;`);
      };
      // Seen from far off, a leaf card averages out to mostly clear: keep the crowns full.
      if (leaf.map) leaf.map.anisotropy = 8;
      const barkMat = new THREE.MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, roughnessMap: bark.roughnessMap, color: bark.color, roughness: 1 });
      return { height: box.max.y, branches: tree.branchesMesh.geometry, leaves, barkMat, leafMat, spots: [] };
    });
    spots.forEach((spot, i) => kinds[i % kinds.length].spots.push(spot));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const kind of kinds) {
      if (!kind.spots.length) continue;
      const trunks = new THREE.InstancedMesh(kind.branches, kind.barkMat, kind.spots.length);
      const crowns = new THREE.InstancedMesh(kind.leaves, kind.leafMat, kind.spots.length);
      kind.spots.forEach(([x, z], i) => {
        const s = (6.5 + random() * 4.5) / kind.height;
        m.compose(new THREE.Vector3(x, 0.08, z), q.setFromAxisAngle(up, random() * Math.PI * 2), new THREE.Vector3(s, s * (0.92 + random() * 0.16), s));
        trunks.setMatrixAt(i, m);
        crowns.setMatrixAt(i, m);
      });
      trunks.castShadow = crowns.castShadow = true;
      crowns.receiveShadow = true;
      trunks.frustumCulled = crowns.frustumCulled = false;
      group.add(trunks, crowns);
    }
    onTreesReady?.();
  }).catch((err) => console.error('Could not grow the trees', err));

  // ---- Lamp posts along the footpaths --------------------------------------------------------
  const posts = [];
  for (const path of paths('foot')) {
    let run = 9;
    for (let i = 0; i < path.pts.length - 1; i++) {
      const [x0, z0] = path.pts[i];
      const [x1, z1] = path.pts[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      for (; run < len; run += 21) {
        const k = run / len;
        const nx = -(z1 - z0) / len;
        const nz = (x1 - x0) / len;
        const x = x0 + (x1 - x0) * k + nx * 1.6;
        const z = z0 + (z1 - z0) * k + nz * 1.6;
        if (Math.abs(x) < 130 && Math.abs(z) < 130) posts.push([x, z]);
      }
      run -= len;
    }
  }
  const lens = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.4, emissive: 0xffd9a0, emissiveIntensity: 0 });
  const pools = new THREE.MeshBasicMaterial({ map: lightPool(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  let poolMesh = null;
  if (posts.length) {
    const metal = standard(0x2e3136, { roughness: 0.5, metalness: 0.6 });
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.06, 4.2, 10), metal, posts.length);
    const head = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.26, 0.2, 0.1, 18), metal, posts.length);
    const glow = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 18), lens, posts.length);
    const pool = new THREE.PlaneGeometry(13, 13);
    pool.rotateX(-Math.PI / 2);
    poolMesh = new THREE.InstancedMesh(pool, pools, posts.length);
    const m = new THREE.Matrix4();
    posts.forEach(([x, z], i) => {
      pole.setMatrixAt(i, m.makeTranslation(x, 2.1, z));
      head.setMatrixAt(i, m.makeTranslation(x, 4.25, z));
      glow.setMatrixAt(i, m.makeTranslation(x, 4.19, z));
      poolMesh.setMatrixAt(i, m.makeTranslation(x, 0.2, z));
    });
    pole.castShadow = true;
    poolMesh.visible = false;
    poolMesh.renderOrder = 4;
    group.add(pole, head, glow, poolMesh);
  }

  return {
    group,
    setNight(night) {
      lens.emissiveIntensity = night * 7;
      pools.opacity = night * 0.55;
      if (poolMesh) poolMesh.visible = night > 0.03;
    },
    tick(seconds) {
      wind.value = seconds;
    },
  };
}
