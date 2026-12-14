// Finishes and fitted furniture shared by the properties built from a plan (js/plan.js):
// beds, kitchens, wardrobes, bathrooms, stairs, rugs, lamps. Every piece is built around
// its own middle, standing on y = 0 with its back towards -z, so the plan can set it down
// anywhere and turn it.
import * as THREE from 'three';
import { tex, make, slab, rod, rounded, mirror, clamp, smooth, standard as M, photo as P } from './kit.js';
import { surface } from './textures.js';

/** The materials a plan can name for floors and walls, and the ones the fittings use. */
export function finishes() {
  const soft = new THREE.Vector2(0.16, 0.16);
  return {
    // walls and ceilings
    plaster: P('plaster', 2.4, { color: 0xf1efea, normalScale: soft }),
    // A ceiling is lit mostly by what the floor throws back up; `emissive` stands in for that.
    ceiling: P('plaster', 2.4, { color: 0xfafaf7, normalScale: soft, emissive: 0xfff4e6, emissiveIntensity: 0.3 }),
    planks: P('planks', 2.2, { color: 0xf3e2c8 }),
    shiplap: P('shiplap', 2.0, { color: 0xffffff }),
    // floors
    oakFloor: P('floor', 1.6, { color: new THREE.Color(1.18, 1.0, 0.78) }),
    parquet: P('parquet', 1.6),
    // The two below are photographs of strongly coloured timber, toned down to sit in a room.
    plankfloor: P('plankfloor', 2.2, { color: new THREE.Color(0.8, 0.95, 2.0) }),
    deck: P('deck', 2.0, { color: new THREE.Color(0.85, 1.3, 1.8) }),
    paleOak: P('floor', 1.6, { color: new THREE.Color(1.3, 1.24, 1.12) }),
    tile: P('greytile', 1.2, { color: 0xc9c9c6 }),
    marble: P('marble', 1.4, { roughness: 0.5 }),
    slate: P('bathfloor', 1.2),
    paving: P('paving', 2.4, { color: 0xdedcd6 }),
    // joinery, metal, cloth
    cut: M(0x23242a, { roughness: 1 }),
    oak: P('oak', 0.75, { color: 0xf1e9dc, roughness: 0.62 }),
    oakWide: P('oak', 0.75, { color: 0xf1e9dc, roughness: 0.62 }, true),
    walnut: P('walnut', 0.9, { color: new THREE.Color(1.15, 0.98, 0.8), roughness: 0.6 }),
    white: M(0xf5f4f1, { roughness: 0.4 }),
    sage: M(0x8fa392, { roughness: 0.55 }),
    navy: M(0x2e3d52, { roughness: 0.55 }),
    black: M(0x1b1c1f, { roughness: 0.72 }),
    blackMetal: M(0x16161a, { roughness: 0.45, metalness: 0.5 }),
    steel: M(0xc9ccd0, { roughness: 0.3, metalness: 0.9 }),
    chrome: M(0xdfe3e6, { roughness: 0.12, metalness: 1 }),
    smoked: M(0x15171a, { roughness: 0.08, metalness: 0.7, envMapIntensity: 1.5 }),
    ceramic: M(0xfbfbf9, { roughness: 0.12 }),
    stone: M(0xd8d5cf, { roughness: 0.35 }),
    linen: P('linen', 0.5, { map: null, color: 0xf2efe9, side: THREE.DoubleSide }),
    cloth: P('weave', 0.5, { color: 0x2c3038 }),
    frame: M(0x34363b, { roughness: 0.55, metalness: 0.4 }),
    frameWhite: M(0xf2f2ee, { roughness: 0.5 }),
    mirror: M(0xdfe6ea, { roughness: 0.03, metalness: 1, envMapIntensity: 1.3 }),
    sheer: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }),
    glass: new THREE.MeshStandardMaterial({ color: 0xe8f4f6, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    pane: new THREE.MeshStandardMaterial({ color: 0xcfe2ee, roughness: 0.02, metalness: 0.2, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide }),
    glowWarm: new THREE.MeshBasicMaterial({ color: 0xffe3b8 }),
  };
}

export function stripes(base, line, count) {
  return tex(256, 256, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.fillStyle = line;
    for (let i = 0; i < count; i++) g.fillRect((i + 0.3) * (w / count), 0, (w / count) * 0.24, h);
  });
}

/** A sheet lying on a mattress: flat on top with soft creases, falling over the sides and foot. */
export function duvetGeometry(x0, x1, z0, z1, top, drop, edge) {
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

/** A filled pillow: two bulging faces that meet in a seam. */
export function pillowGeometry(w, d, h) {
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

let weave = null;
function linenWeave() {
  if (!weave) {
    weave = new THREE.TextureLoader().load('assets/textures/linen_normal.jpg');
    weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
    weave.repeat.set(5, 5);
  }
  return weave;
}

const RUGS = {
  // Blue and grey triangles.
  triangles: (shades = ['#2f4a6d', '#5b7896', '#aebccb', '#e6e3dc', '#7c8794', '#1f3350']) => tex(512, 512, (g, w) => {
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
  }),
  // A plain field inside a border, with a few fine lines.
  bordered: ([field = '#d8cfbf', border = '#8a6f52', line = '#b9a98f'] = []) => tex(512, 512, (g, w) => {
    g.fillStyle = border;
    g.fillRect(0, 0, w, w);
    g.fillStyle = field;
    g.fillRect(28, 28, w - 56, w - 56);
    g.strokeStyle = line;
    g.lineWidth = 3;
    for (const inset of [44, 60]) g.strokeRect(inset, inset, w - inset * 2, w - inset * 2);
  }),
  // Woven bands across the width.
  bands: (shades = ['#e9e2d2', '#c8b79a', '#e9e2d2', '#6f8fa6', '#e9e2d2', '#c8b79a']) => tex(512, 512, (g, w) => {
    const n = 18;
    for (let i = 0; i < n; i++) {
      g.fillStyle = shades[i % shades.length];
      g.fillRect(0, (i * w) / n, w, w / n + 1);
    }
  }),
};

// Each fitting is (group, options, materials, context) -> [width, depth] of what it stands on.
export const FITTINGS = {
  /**
   * A made bed, head against the back. `w` 0.9 single, 1.4, 1.6 or 1.8 double. `head` is the
   * material of the headboard, or false where the wall behind is the headboard.
   */
  bed(g, { w = 1.6, l = 2.05, cover = ['#6f9a88', '#eef2ec'], head = 'cloth', base = head || 'cloth', bands = 11 }, mat) {
    const inner = new THREE.Group();
    inner.rotation.y = -Math.PI / 2; // built head at x = 0, foot towards +x
    inner.position.z = -l / 2;
    g.add(inner);
    const hw = w / 2;
    if (head) rounded(inner, 0, 0.13, 0.1, 1.12, -hw - 0.03, hw + 0.03, mat[head] || mat.cloth, 0.05);
    rounded(inner, 0.09, l, 0.07, 0.34, -hw, hw, mat[base] || mat.cloth, 0.03);
    for (const [x, z] of [[0.17, -hw + 0.08], [l - 0.08, -hw + 0.08], [0.17, hw - 0.08], [l - 0.08, hw - 0.08]]) slab(inner, x - 0.03, x + 0.03, 0, 0.07, z - 0.03, z + 0.03, mat.blackMetal);
    rounded(inner, 0.14, l - 0.04, 0.34, 0.56, -hw + 0.03, hw - 0.03, mat.linen, 0.08);
    const spread = new THREE.MeshStandardMaterial({ map: stripes(cover[0], cover[1], bands), normalMap: linenWeave(), normalScale: new THREE.Vector2(0.7, 0.7), roughness: 1, side: THREE.DoubleSide });
    make(inner, duvetGeometry(0.69, l + 0.04, -hw - 0.03, hw + 0.03, 0.575, 0.3, 0.11), spread, 0, 0, 0);
    const across = w >= 1.3 ? [-w / 4, w / 4] : [0];
    for (const z of across) {
      for (const geo of pillowGeometry(Math.min(0.72, w / across.length - 0.08), 0.46, 0.2)) {
        const pillow = make(inner, geo, mat.linen, 0.44, 0.72, z);
        pillow.rotation.set(0, Math.PI / 2, 0);
        pillow.rotateX(-0.5);
      }
    }
    return [w + 0.06, l + 0.04];
  },

  /**
   * A straight kitchen run against a wall: base units, worktop, wall units, sink and hob.
   * `fronts` is a material name; `fridge` adds a tall column at the left end.
   */
  kitchen(g, { len = 3, fronts = 'white', top = 'oakWide', fridge = true, wall = true, hob = true, sink = true }, mat) {
    const front = mat[fronts] || mat.white;
    const x0 = -len / 2;
    const x1 = len / 2;
    const z0 = -0.31;
    let from = x0;
    if (fridge) {
      slab(g, x0, x0 + 0.62, 0, 2.15, z0, 0.3, front);
      slab(g, x0 + 0.62, x0 + 0.625, 0.05, 2.1, 0.3, 0.304, mat.frame, { cast: false });
      rod(g, [x0 + 0.56, 0.95, 0.32], [x0 + 0.56, 1.45, 0.32], 0.008, mat.blackMetal);
      from = x0 + 0.62;
    }
    slab(g, from, x1, 0.1, 0.86, z0, 0.27, front);
    slab(g, from, x1, 0, 0.1, z0 + 0.04, 0.21, mat.blackMetal);
    slab(g, from, x1 + 0.01, 0.86, 0.9, z0, 0.31, mat[top] || mat.oakWide);
    slab(g, from, x1, 0.9, 1.45, z0, z0 + 0.016, mat.stone, { cast: false }); // splashback
    for (let x = from + 0.6; x < x1 - 0.2; x += 0.6) slab(g, x, x + 0.004, 0.12, 0.84, 0.27, 0.273, mat.frame, { cast: false });
    if (wall) {
      slab(g, from, x1, 1.45, 2.15, z0, 0.04, front);
      for (let x = from + 0.6; x < x1 - 0.2; x += 0.6) slab(g, x, x + 0.004, 1.47, 2.13, 0.04, 0.043, mat.frame, { cast: false });
    }
    const run = x1 - from;
    if (sink) {
      const sx = from + run * 0.3;
      slab(g, sx - 0.28, sx + 0.28, 0.895, 0.905, -0.2, 0.2, mat.steel, { cast: false });
      rod(g, [sx, 0.9, -0.24], [sx, 1.2, -0.24], 0.012, mat.chrome);
      rod(g, [sx, 1.2, -0.24], [sx, 1.16, -0.08], 0.011, mat.chrome);
    }
    if (hob) {
      const hx = from + run * 0.72;
      slab(g, hx - 0.29, hx + 0.29, 0.902, 0.908, -0.22, 0.2, mat.smoked, { cast: false });
      for (const dx of [-0.14, 0.14]) for (const dz of [-0.11, 0.1]) {
        const ring = make(g, new THREE.RingGeometry(0.055, 0.075, 28), mat.frame, hx + dx, 0.9095, dz, { cast: false });
        ring.rotation.x = -Math.PI / 2;
      }
      slab(g, hx - 0.29, hx + 0.29, 0.2, 0.78, 0.27, 0.276, mat.smoked, { cast: false }); // oven door
      rod(g, [hx - 0.24, 0.72, 0.29], [hx + 0.24, 0.72, 0.29], 0.008, mat.blackMetal);
    }
    return [len, 0.62];
  },

  /** A kitchen island with an overhanging top. */
  island(g, { len = 2, d = 0.9, fronts = 'white', top = 'oakWide' }, mat) {
    slab(g, -len / 2 + 0.03, len / 2 - 0.03, 0.08, 0.88, -d / 2 + 0.03, d / 2 - 0.22, mat[fronts] || mat.white);
    slab(g, -len / 2 + 0.08, len / 2 - 0.08, 0, 0.08, -d / 2 + 0.08, d / 2 - 0.27, mat.blackMetal);
    rounded(g, -len / 2, len / 2, 0.88, 0.93, -d / 2, d / 2, mat[top] || mat.oakWide, 0.01);
    return [len, d];
  },

  /** A table on four legs: `w` by `d`, `h` high. `top` and `legs` are material names. */
  table(g, { w = 1.6, d = 0.9, h = 0.75, top = 'oakWide', legs = 'oak' }, mat) {
    rounded(g, -w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, mat[top] || mat.oakWide, 0.012);
    const leg = mat[legs] || mat.oak;
    slab(g, -w / 2 + 0.1, w / 2 - 0.1, h - 0.12, h - 0.04, -d / 2 + 0.09, -d / 2 + 0.115, leg);
    slab(g, -w / 2 + 0.1, w / 2 - 0.1, h - 0.12, h - 0.04, d / 2 - 0.115, d / 2 - 0.09, leg);
    for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) {
      slab(g, x - 0.0125, x + 0.0125, h - 0.12, h - 0.04, -d / 2 + 0.1, d / 2 - 0.1, leg);
      for (const z of [-d / 2 + 0.08, d / 2 - 0.08]) slab(g, x - 0.03, x + 0.03, 0, h - 0.04, z - 0.03, z + 0.03, leg);
    }
    return [w, d];
  },

  /** A fitted wardrobe with flush doors. */
  wardrobe(g, { w = 1.8, h = 2.3, d = 0.6, fronts = 'white' }, mat) {
    rounded(g, -w / 2, w / 2, 0, h, -d / 2, d / 2, mat[fronts] || mat.white, 0.004);
    const doors = Math.max(2, Math.round(w / 0.55));
    for (let i = 1; i < doors; i++) {
      const x = -w / 2 + (i * w) / doors;
      slab(g, x, x + 0.005, 0.04, h - 0.04, d / 2, d / 2 + 0.004, mat.frame, { cast: false });
      rod(g, [x + (i % 2 ? -0.06 : 0.06), 0.95, d / 2 + 0.014], [x + (i % 2 ? -0.06 : 0.06), 1.25, d / 2 + 0.014], 0.006, mat.blackMetal);
    }
    return [w, d];
  },

  /** A wall-hung basin unit with a tap and a mirror above. */
  vanity(g, { w = 0.8, fronts = 'white' }, mat) {
    const d = 0.46;
    slab(g, -w / 2, w / 2, 0.5, 0.84, -d / 2, d / 2 - 0.02, mat[fronts] || mat.white);
    rounded(g, -w / 2 - 0.01, w / 2 + 0.01, 0.84, 0.88, -d / 2, d / 2, mat.ceramic, 0.008);
    const bowl = make(g, new THREE.CylinderGeometry(0.2, 0.14, 0.12, 32), mat.ceramic, 0, 0.94, 0.02);
    bowl.scale.set(1.15, 1, 0.85);
    const water = make(g, new THREE.CircleGeometry(0.185, 32), mat.stone, 0, 0.996, 0.02, { cast: false });
    water.rotation.x = -Math.PI / 2;
    water.scale.set(1.15, 0.85, 1);
    rod(g, [0, 0.88, -0.17], [0, 1.16, -0.17], 0.011, mat.chrome);
    rod(g, [0, 1.16, -0.17], [0, 1.13, -0.03], 0.009, mat.chrome);
    slab(g, -w / 2 + 0.04, w / 2 - 0.04, 1.22, 1.95, -d / 2, -d / 2 + 0.025, mat.frame);
    mirror(g, new THREE.PlaneGeometry(w - 0.12, 0.69), 0, 1.585, -d / 2 + 0.028);
    return [w, d];
  },

  /** A close-coupled toilet. */
  wc(g, _o, mat) {
    const bowl = make(g, new THREE.CylinderGeometry(0.18, 0.13, 0.36, 28), mat.ceramic, 0, 0.22, 0.06);
    bowl.scale.set(1, 1, 1.35);
    const seat = make(g, new THREE.CylinderGeometry(0.185, 0.185, 0.03, 28), mat.ceramic, 0, 0.415, 0.06);
    seat.scale.set(1, 1, 1.35);
    rounded(g, -0.19, 0.19, 0.38, 0.8, -0.33, -0.17, mat.ceramic, 0.03);
    slab(g, -0.03, 0.03, 0.8, 0.81, -0.28, -0.22, mat.chrome, { cast: false });
    return [0.4, 0.66];
  },

  /**
   * A walk-in shower in a corner: tray, glass screens, a rain head. The walls are behind it
   * and on the side named by `corner` ('left' or 'right'); the glass is on the other two.
   */
  shower(g, { w = 0.9, d = 0.9, corner = 'left' }, mat) {
    const s = corner === 'left' ? 1 : -1; // the glass side is at s * w / 2
    slab(g, -w / 2, w / 2, 0.004, 0.05, -d / 2, d / 2, mat.ceramic);
    const side = make(g, new THREE.PlaneGeometry(d, 2.0), mat.glass, (s * w) / 2, 1.05, 0, { cast: false, receive: false });
    side.rotation.y = Math.PI / 2;
    make(g, new THREE.PlaneGeometry(w * 0.45, 2.0), mat.glass, s * (w / 2 - w * 0.225), 1.05, d / 2, { cast: false, receive: false });
    slab(g, (s * w) / 2 - 0.012, (s * w) / 2 + 0.012, 0.05, 2.05, d / 2 - 0.012, d / 2 + 0.012, mat.chrome, { cast: false });
    const x = (-s * w) / 2 + s * 0.04;
    rod(g, [x, 0.9, -d / 2 + 0.04], [x, 2.15, -d / 2 + 0.04], 0.012, mat.chrome);
    rod(g, [x, 2.15, -d / 2 + 0.04], [x + s * 0.26, 2.15, -d / 2 + 0.3], 0.01, mat.chrome);
    make(g, new THREE.CylinderGeometry(0.12, 0.12, 0.012, 24), mat.chrome, x + s * 0.26, 2.14, -d / 2 + 0.3);
    return [w, d];
  },

  /** A freestanding bath with a floor-standing tap. */
  bath(g, { w = 1.7, d = 0.78 }, mat) {
    rounded(g, -w / 2, w / 2, 0.02, 0.58, -d / 2, d / 2, mat.ceramic, 0.16);
    const water = make(g, new THREE.PlaneGeometry(w - 0.2, d - 0.2), mat.stone, 0, 0.585, 0, { cast: false });
    water.rotation.x = -Math.PI / 2;
    rod(g, [w / 2 - 0.1, 0, -d / 2 - 0.08], [w / 2 - 0.1, 0.86, -d / 2 - 0.08], 0.014, mat.chrome);
    rod(g, [w / 2 - 0.1, 0.86, -d / 2 - 0.08], [w / 2 - 0.1, 0.82, -d / 2 + 0.1], 0.011, mat.chrome);
    return [w, d];
  },

  /** A rug. `style` is triangles, bordered or bands; `colours` its palette. */
  rug(g, { w = 2.4, d = 1.7, style = 'bordered', colours }, mat) {
    const material = new THREE.MeshStandardMaterial({ map: (RUGS[style] || RUGS.bordered)(colours), normalMap: surface('carpet').normalMap, roughness: 1 });
    const rug = make(g, new THREE.PlaneGeometry(w, d), material, 0, 0.008, 0, { cast: false });
    rug.rotation.x = -Math.PI / 2;
    return null;
  },

  /** A television on the wall behind it. */
  tv(g, { w = 1.25, y = 1.0 }, mat) {
    const h = w * 0.58;
    rounded(g, -w / 2, w / 2, y, y + h, -0.02, 0.025, mat.blackMetal, 0.008);
    slab(g, -w / 2 + 0.015, w / 2 - 0.015, y + 0.015, y + h - 0.015, 0.025, 0.027, mat.smoked, { cast: false });
    return [w, 0.06];
  },

  /**
   * A straight flight of stairs that climbs towards +z: oak treads on closed risers, with a
   * handrail on the side named by `rail` ('left', 'right' or null).
   */
  stairs(g, { w = 1, run = 2.6, rise = 2.85, rail = 'right' }, mat) {
    const steps = Math.round(rise / 0.19);
    const going = run / (steps - 1);
    const up = rise / steps;
    for (let i = 0; i < steps - 1; i++) {
      const z = -run / 2 + i * going;
      slab(g, -w / 2, w / 2, 0, (i + 1) * up - 0.035, z, z + going, mat.white);
      rounded(g, -w / 2, w / 2, (i + 1) * up - 0.035, (i + 1) * up, z - 0.02, z + going, mat.oakWide, 0.006);
    }
    if (rail) {
      const x = rail === 'left' ? -w / 2 + 0.03 : w / 2 - 0.03;
      const foot = [x, up + 0.95, -run / 2 + going / 2];
      const head = [x, rise + 0.95, run / 2 + going / 2];
      rod(g, foot, head, 0.02, mat.blackMetal);
      for (let i = 0; i < steps; i += 3) {
        const z = -run / 2 + (i + 0.5) * going;
        rod(g, [x, (i + 1) * up, z], [x, (i + 1) * up + 0.95, z], 0.009, mat.blackMetal);
      }
    }
    return [w, run];
  },

  /** A balustrade: glass between posts under a handrail, or timber rails with `wood`. */
  railing(g, { len = 2, h = 1.0, wood = false }, mat) {
    const post = wood ? mat.oak : mat.blackMetal;
    const count = Math.max(2, Math.round(len / 1.3) + 1);
    for (let i = 0; i < count; i++) {
      const x = -len / 2 + (i * len) / (count - 1);
      slab(g, x - 0.025, x + 0.025, 0, h, -0.025, 0.025, post);
    }
    slab(g, -len / 2, len / 2, h, h + 0.04, -0.035, 0.035, post);
    if (wood) for (const y of [0.32, 0.64]) slab(g, -len / 2, len / 2, y, y + 0.05, -0.015, 0.015, post);
    else make(g, new THREE.PlaneGeometry(len - 0.04, h - 0.1), mat.glass, 0, h / 2 + 0.02, 0, { cast: false, receive: false });
    return [len, 0.08];
  },

  /** A sun lounger: slatted timber, a raised back and a cushion. */
  lounger(g, { cushion = 0xf2efe9 }, mat) {
    const pad = M(cushion, { roughness: 0.95 });
    for (const x of [-0.3, 0.3]) slab(g, x - 0.025, x + 0.025, 0.2, 0.26, -0.95, 0.95, mat.oak);
    for (const [x, z] of [[-0.3, -0.85], [0.3, -0.85], [-0.3, 0.85], [0.3, 0.85]]) slab(g, x - 0.025, x + 0.025, 0, 0.2, z - 0.03, z + 0.03, mat.oak);
    for (let z = -0.28; z < 0.95; z += 0.11) slab(g, -0.33, 0.33, 0.26, 0.28, z, z + 0.08, mat.oak);
    rounded(g, -0.31, 0.31, 0.28, 0.35, -0.3, 0.94, pad, 0.03);
    const back = new THREE.Group();
    back.position.set(0, 0.27, -0.3);
    back.rotation.x = 0.72;
    g.add(back);
    for (let z = 0.04; z < 0.68; z += 0.11) slab(back, -0.33, 0.33, 0, 0.02, -z - 0.08, -z, mat.oak);
    rounded(back, -0.31, 0.31, 0.02, 0.09, -0.7, -0.02, pad, 0.03);
    return [0.72, 1.95];
  },

  /**
   * A lamp that lights the room. kind: 'ceiling' (a flush disc), 'pendant' (a shade on a
   * cord, `drop` long) or 'floor' (a standing lamp). Give `y` for where it hangs from.
   */
  lamp(g, { kind = 'ceiling', drop = 0.7, power = 2.2, reach = 5, colour = 0xffe6c6, shade = 'white' }, mat, ctx) {
    let at = -0.25;
    if (kind === 'ceiling') {
      make(g, new THREE.CylinderGeometry(0.16, 0.16, 0.04, 28), mat.frameWhite, 0, -0.02, 0, { cast: false });
      make(g, new THREE.CircleGeometry(0.14, 28), mat.glowWarm, 0, -0.042, 0, { cast: false, receive: false }).rotation.x = Math.PI / 2;
    } else if (kind === 'pendant') {
      rod(g, [0, 0, 0], [0, -drop, 0], 0.004, mat.blackMetal);
      const cone = make(g, new THREE.CylinderGeometry(0.06, 0.2, 0.2, 28, 1, true), mat[shade] || mat.white, 0, -drop - 0.1, 0, { cast: false });
      cone.material.side = THREE.DoubleSide;
      make(g, new THREE.SphereGeometry(0.045, 16, 12), mat.glowWarm, 0, -drop - 0.14, 0, { cast: false, receive: false });
      at = -drop - 0.3;
    } else {
      make(g, new THREE.CylinderGeometry(0.14, 0.16, 0.02, 24), mat.blackMetal, 0, 0.01, 0);
      rod(g, [0, 0.02, 0], [0, 1.45, 0], 0.012, mat.blackMetal);
      const drum = make(g, new THREE.CylinderGeometry(0.17, 0.2, 0.28, 28, 1, true), mat.linen, 0, 1.55, 0, { cast: false });
      drum.material.side = THREE.DoubleSide;
      make(g, new THREE.SphereGeometry(0.05, 16, 12), mat.glowWarm, 0, 1.52, 0, { cast: false, receive: false });
      at = 1.5;
    }
    const light = new THREE.PointLight(colour, power, reach, 1.7);
    light.position.set(0, at, 0);
    g.add(light);
    ctx.lamps.push({ light, base: power });
    return kind === 'floor' ? [0.34, 0.34] : null;
  },
};
