// Builds a walkable property from a description of it: rooms, walls with their openings,
// and what stands in each room. The viewer (js/viewer.js) gets back the same thing the
// hand-built interiors give it, so a new listing is a page of data, not a new program.
//
// A plan, in metres, x to the right and z towards the front of the plot:
//
//   size      { w, d }
//   trim      'frame' (dark) or 'frameWhite': window and door frames
//   skirting  false to leave the skirting boards out
//   levels    [{ y, h, rooms, walls, things, blocks }]
//     rooms   [{ name, rect: [x0, x1, z0, z1], floor: finish, open: true for a deck or porch
//                (no ceiling), plan: false to leave its name off the drawing }]
//     walls   [{ a: [x, z], b: [x, z], t, finish, side, low, gaps }]: straight, along x or z.
//                side  'north' (z = 0), 'south', 'west' (x = 0) or 'east' for an outer wall,
//                      which is taken away when the camera looks in from that side
//                low   a height, for a parapet instead of a full wall
//                gaps  [{ at, w, kind, sill, head }], `at` measured from `a`:
//                      'door' and 'open' can be walked through; 'window', 'glass' and
//                      'entry' (a shut front door) cannot
//     things  [{ model, at: [x, z], y, turn, width | depth | height, block: [x, z] }] for a
//             downloaded model (`block` is the room it takes up as it stands), or [{ fit, at, y, turn, ...options }] for a fitting from
//             js/fittings.js. `turn` is in degrees; 0 faces the front of the plot (+z).
//             `high: true` hangs the thing from the storey above, so it goes when that does.
//     blocks  more [x0, x1, z0, z1] that cannot be walked on (a stairwell)
//   roof      { rise, z0, z1, finish } for a pitched roof over the top storey, ridge along x
//   links     stairs: [{ level, zone: [x0, x1, z0, z1], to: { level, pos, look } }]
//   viewpoints, window, orbit: as the viewer wants them
import * as THREE from 'three';
import { make, slab, rod } from './kit.js';
import { place } from './models.js';
import { finishes, FITTINGS } from './fittings.js';
import { designer } from './designs.js';

const SIDES = {
  north: (c, inside) => inside || c.z > 0,
  south: (c, inside, { d }) => inside || c.z < d,
  west: (c, inside) => inside || c.x > 0,
  east: (c, inside, { w }) => inside || c.x < w,
};
// Which way is indoors from an outer wall: [axis, sign].
const INWARD = { north: 1, south: -1, west: 1, east: -1 };

export function buildFromPlan(plan) {
  const mat = finishes();
  const designs = designer(mat, plan.designs);
  const { w: W, d: D } = plan.size;
  const trim = mat[plan.trim || 'frame'];
  const top = plan.levels.length - 1;
  const wallTop = plan.levels[top].y + plan.levels[top].h;
  const H = wallTop + (plan.roof?.rise ?? 0);

  const root = new THREE.Group();
  const ceiling = new THREE.Group();
  root.add(ceiling);
  const cutaway = [];
  const lamps = [];
  const levels = [];
  let shown = null; // the storey the cutaway is opened down to, or null for the whole house
  const storeys = plan.levels.map((level, i) => {
    const group = new THREE.Group();
    root.add(group);
    if (i > 0) cutaway.push({ group, show: (c, inside) => inside || shown === null || i <= shown });
    return group;
  });

  slab(root, -0.2, W + 0.2, -0.22, 0, -0.2, D + 0.2, mat.cut, { cast: false });

  plan.levels.forEach((level, i) => {
    const storey = storeys[i];
    const overhead = i === top ? ceiling : storeys[i + 1];
    const y0 = level.y;
    const h = level.h;
    const blocks = [...(level.blocks || [])];
    const marks = []; // what the drawn plan shows standing in the rooms
    const sides = {};
    const sideGroup = (name) => {
      if (!name) return storey;
      if (!sides[name]) {
        sides[name] = new THREE.Group();
        storey.add(sides[name]);
        cutaway.push({ group: sides[name], show: (c, inside) => SIDES[name](c, inside, plan.size) });
      }
      return sides[name];
    };

    // ---- Floors and ceilings ----------------------------------------------------------
    for (const room of level.rooms) {
      const [x0, x1, z0, z1] = room.rect;
      const floor = make(storey, new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat[room.floor] || mat.oakFloor, (x0 + x1) / 2, y0 + 0.003, (z0 + z1) / 2, { cast: false });
      floor.rotation.x = -Math.PI / 2;
      // An upper floor is a slab: its underside is the ceiling of the room below.
      if (i > 0) slab(storey, x0, x1, plan.levels[i - 1].y + plan.levels[i - 1].h, y0, z0, z1, mat.ceiling);
    }
    if (i === top && !plan.roof) {
      // One flat ceiling over everything indoors, the stairwell included.
      const indoors = level.rooms.filter((room) => !room.open).map((room) => room.rect);
      const span = [0, 1, 2, 3].map((k) => (k % 2 ? Math.max : Math.min)(...indoors.map((r) => r[k])));
      slab(ceiling, span[0] - 0.12, span[1] + 0.12, y0 + h, y0 + h + 0.2, span[2] - 0.12, span[3] + 0.12, mat.ceiling);
    }

    // ---- Walls --------------------------------------------------------------------------
    for (const wall of level.walls) {
      const alongX = wall.a[1] === wall.b[1];
      const from = alongX ? Math.min(wall.a[0], wall.b[0]) : Math.min(wall.a[1], wall.b[1]);
      const length = Math.abs(alongX ? wall.b[0] - wall.a[0] : wall.b[1] - wall.a[1]);
      const flip = (alongX ? wall.b[0] < wall.a[0] : wall.b[1] < wall.a[1]);
      const line = alongX ? wall.a[1] : wall.a[0];
      const t = wall.t ?? (wall.side ? 0.24 : 0.12);
      const height = wall.low ?? h;
      const parent = sideGroup(wall.side);
      const finish = mat[wall.finish || (wall.side ? plan.outer : plan.wall) || 'plaster'];
      // A box on the wall: u along it, v up from the floor, across its thickness.
      const piece = (group, u0, u1, v0, v1, material, half = t / 2, shift = 0, opts) => {
        if (u1 - u0 < 0.001 || v1 - v0 < 0.001) return null;
        const a = from + u0;
        const b = from + u1;
        const c0 = line + shift - half;
        const c1 = line + shift + half;
        return alongX ? slab(group, a, b, y0 + v0, y0 + v1, c0, c1, material, opts) : slab(group, c0, c1, y0 + v0, y0 + v1, a, b, material, opts);
      };
      const block = (u0, u1) => blocks.push(alongX ? [from + u0, from + u1, line - t / 2, line + t / 2] : [line - t / 2, line + t / 2, from + u0, from + u1]);
      const skirt = (u0, u1) => {
        if (plan.skirting === false || wall.low || wall.skirting === false) return;
        const sides = wall.side ? [INWARD[wall.side]] : [1, -1];
        for (const s of sides) piece(parent, u0, u1, 0, 0.08, mat.white, 0.007, s * (t / 2 + 0.006), { cast: false });
      };

      const gaps = (wall.gaps || []).map((g) => ({ ...g, at: flip ? length - g.at - g.w : g.at })).sort((p, q) => p.at - q.at);
      let u = 0;
      for (const gap of gaps) {
        piece(parent, u, gap.at, 0, height, finish);
        block(u, gap.at);
        skirt(u, gap.at);
        const g0 = gap.at;
        const g1 = gap.at + gap.w;
        u = g1;
        if (wall.low) continue;
        const glazed = gap.kind === 'window' || gap.kind === 'glass';
        const sill = glazed ? gap.sill ?? (gap.kind === 'glass' ? 0 : 0.9) : 0;
        const head = gap.head === null ? h : gap.head ?? (glazed ? Math.min(h - 0.25, 2.3) : 2.08);
        piece(parent, g0, g1, 0, sill, finish);
        piece(parent, g0, g1, head, h, finish);
        if (glazed) {
          block(g0, g1);
          const bar = 0.05;
          piece(parent, g0, g1, sill, sill + bar, trim, 0.04);
          piece(parent, g0, g1, head - bar, head, trim, 0.04);
          const panes = Math.max(1, Math.round(gap.w / (gap.pane ?? 1.25)));
          for (let k = 0; k <= panes; k++) {
            const at = g0 + (k * (gap.w - bar)) / panes;
            piece(parent, at, at + bar, sill, head, trim, 0.04);
          }
          if (sill > 0.3) piece(parent, g0 - 0.03, g1 + 0.03, sill - 0.03, sill, mat.white, t / 2 + 0.03);
          const pane = make(parent, new THREE.PlaneGeometry(gap.w, head - sill), mat.pane, 0, y0 + (sill + head) / 2, 0, { cast: false, receive: false });
          if (alongX) pane.position.set(from + (g0 + g1) / 2, pane.position.y, line);
          else {
            pane.position.set(line, pane.position.y, from + (g0 + g1) / 2);
            pane.rotation.y = Math.PI / 2;
          }
        } else if (gap.kind === 'entry') {
          block(g0, g1);
          piece(parent, g0, g1, 0, head, mat.walnut, 0.025);
          piece(parent, g0, g0 + 0.04, 0, head, trim, t / 2 + 0.012);
          piece(parent, g1 - 0.04, g1, 0, head, trim, t / 2 + 0.012);
          piece(parent, g0, g1, head - 0.04, head, trim, t / 2 + 0.012);
          const s = INWARD[wall.side] ?? 1;
          const at = [from + g1 - 0.12, line + s * 0.07];
          const tip = [from + g1 - 0.24, line + s * 0.07];
          rod(parent, alongX ? [at[0], y0 + 1.02, at[1]] : [at[1], y0 + 1.02, at[0]], alongX ? [tip[0], y0 + 1.02, tip[1]] : [tip[1], y0 + 1.02, tip[0]], 0.01, mat.chrome);
        } else if (gap.kind === 'door') {
          // The lining of the doorway.
          piece(parent, g0, g0 + 0.035, 0, head, trim, t / 2 + 0.012);
          piece(parent, g1 - 0.035, g1, 0, head, trim, t / 2 + 0.012);
          piece(parent, g0, g1, head - 0.035, head, trim, t / 2 + 0.012);
        }
      }
      piece(parent, u, length, 0, height, finish);
      block(u, length);
      skirt(u, length);
      if (wall.low && wall.cap !== false) piece(parent, 0, length, height, height + 0.04, mat[wall.cap] || mat.oak, t / 2 + 0.03);
    }

    // ---- What stands in the rooms ---------------------------------------------------------
    for (const thing of level.things || []) {
      const [x, z] = thing.at;
      const y = y0 + (thing.y ?? 0);
      const parent = thing.high ? overhead : storey;
      const quarter = Math.round((thing.turn ?? 0) / 90) % 2 !== 0;
      // A thing with a `key` can be built differently in each design; what it stands on
      // (its footprint) is the same in all of them.
      let foot;
      designs.pieces(thing.key, thing, (t) => {
        if (t.model) {
          const { model, at, y: _y, turn, block: _b, high: _h, key: _k, fit: _f, ...rest } = t;
          if (foot === undefined) foot = t.block || null;
          return place(parent, model, { ...rest, at: [x, y, z], turn: THREE.MathUtils.degToRad(turn ?? 0) });
        }
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = THREE.MathUtils.degToRad(t.turn ?? 0);
        parent.add(g);
        const stands = FITTINGS[t.fit](g, t, mat, { lamps });
        if (foot === undefined) foot = t.block === false ? null : t.block || stands;
        return g;
      });
      if (foot) {
        const [fw, fd] = quarter && !thing.model ? [foot[1], foot[0]] : foot;
        const rect = [x - fw / 2, x + fw / 2, z - fd / 2, z + fd / 2];
        blocks.push(rect);
        if (thing.fit !== 'railing') marks.push(rect);
      }
    }
    levels.push({ y: y0, blocks, marks });
  });

  // ---- A pitched roof: two slopes on rafters, open to the rooms below -----------------------
  if (plan.roof) {
    const { rise, z0 = 0, z1 = D } = plan.roof;
    const lining = mat[plan.roof.finish || 'planks'];
    const half = (z1 - z0) / 2;
    const slope = Math.hypot(half, rise);
    const pitch = Math.atan2(rise, half);
    for (const s of [-1, 1]) {
      const side = make(ceiling, new THREE.BoxGeometry(W + 0.7, 0.1, slope + 0.45), lining, W / 2, wallTop + rise / 2 + 0.05, (z0 + z1) / 2 + (s * half) / 2 + s * 0.14, { cast: true });
      side.rotation.x = s * pitch;
      for (let x = 0.75; x < W; x += 1.5) {
        const rafter = make(ceiling, new THREE.BoxGeometry(0.09, 0.16, slope), mat.walnut, x, wallTop + rise / 2 - 0.08, (z0 + z1) / 2 + (s * half) / 2);
        rafter.rotation.x = s * pitch;
      }
    }
    slab(ceiling, 0, W, wallTop + rise - 0.3, wallTop + rise - 0.1, (z0 + z1) / 2 - 0.07, (z0 + z1) / 2 + 0.07, mat.walnut);
    for (let x = 0.75; x < W; x += 1.5) slab(ceiling, x - 0.06, x + 0.06, wallTop - 0.02, wallTop + 0.14, z0, z1, mat.walnut);
    // The gable ends, each in the group of the wall it stands on.
    for (const [name, x] of [['west', 0], ['east', W]]) {
      const shape = new THREE.Shape();
      shape.moveTo(z0, 0);
      shape.lineTo(z1, 0);
      shape.lineTo((z0 + z1) / 2, rise);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
      // Drawn in (z, y); stand it across the house.
      geo.rotateY(-Math.PI / 2);
      geo.translate(x + 0.1, wallTop, 0);
      const uv = geo.attributes.uv;
      const p = geo.attributes.position;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, p.getZ(k) / 2.2, p.getY(k) / 2.2);
      geo.userData.fitted = true;
      const group = new THREE.Group();
      root.add(group);
      cutaway.push({ group, show: (c, inside) => SIDES[name](c, inside, plan.size) });
      make(group, geo, mat[plan.outer || 'planks'], 0, 0, 0);
    }
  }

  const reach = Math.max(W, D);
  return {
    size: { w: W, d: D, h: H },
    eye: 1.6,
    group: root,
    ceiling,
    cutaway,
    levels,
    blocks: levels[0].blocks,
    links: plan.links || [],
    viewpoints: plan.viewpoints,
    orbit: plan.orbit || { home: [W / 2 + reach * 0.8, H + reach * 1.05, D + reach * 0.85], target: [W / 2, 0.8, D / 2], min: reach * 0.8, max: reach * 3.2 },
    window: plan.window,
    lamps,
    /** The designs this property can be shown in, and the one on show. */
    designs: designs.list,
    get design() { return designs.current; },
    setDesign: (id) => designs.apply(id),
    /** Opens the cutaway down to one storey (0 is the ground floor); null shows them all. */
    showLevel(level) {
      shown = level;
    },
    setLook(look) {
      mat.pane.opacity = 0.035 + 0.035 * look.night;
      mat.ceiling.emissiveIntensity = 0.06 + 0.26 * (1 - look.night);
    },
  };
}
