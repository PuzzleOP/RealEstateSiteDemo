// The Deluxe Room, 31 m², modelled on the hotel's own photographs of the room: walnut TV wall
// with a white desk, watercolour panels over a walnut headboard, mustard armchair, tripod
// lamp, and a marble bathroom behind a glass wall with blinds.
import * as THREE from 'three';
import { DIM, LEVELS } from './data.js';
import { rng, tex, make, slab, rod, pleated, mirror as looking, NOISE, standard as M, photo as P } from './kit.js';
import { place } from './models.js';
import { finishes, FITTINGS } from './fittings.js';
import { designer } from './designs.js';

const W = 4.0; // room width (one facade bay)
const D = 7.75; // depth, door wall (z = 0) to window wall
const H = 2.8;
const BATH_X = 1.75; // partition between entry corridor and bathroom
const BATH_Z = 2.6; // partition between bathroom and bedroom
const EYE = 1.6;

export const VIEWPOINTS = [
  { id: 'entrance', label: 'Entrance', pos: [0.95, 0.55], look: [1.7, 1.25, 6.5] },
  { id: 'bed', label: 'Bed', pos: [1.3, 3.25], look: [3.6, 0.95, 5.1] },
  { id: 'desk', label: 'Desk and TV', pos: [1.5, 5.95], look: [0, 1.25, 4.6] },
  { id: 'window', label: 'Window', pos: [2.15, 6.85], look: [2.0, 1.45, 14] },
  { id: 'bathroom', label: 'Bathroom', pos: [2.3, 1.3], look: [4, 1.25, 1.0] },
];

// Things you cannot walk through: [minX, maxX, minZ, maxZ].
const BLOCKS = [
  [1.85, 4, 3.85, 5.55], // bed
  [3.45, 4, 3.4, 6.0], // bedside shelves
  [0, 0.68, 3.25, 5.95], // TV wall and desk
  [0.72, 1.2, 4.06, 4.54], // desk chair
  [0.4, 1.32, 6.28, 7.2], // armchair
  [0.2, 0.64, 5.84, 6.28], // floor lamp
  [1.45, 1.87, 6.74, 7.16], // side table
  [0, 0.62, 1.25, 2.6], // wardrobe and minibar
  [1.7, 1.8, 0, 0.9], [1.7, 1.8, 1.7, 2.6], // corridor / bathroom wall
  [1.8, 4, 2.55, 2.65], // bathroom / bedroom wall
  [3.45, 4, 0.35, 1.45], // vanity
  [3.05, 4, 1.43, 1.47], // shower screen
  [2.55, 2.95, 0, 0.6], // toilet
];

// ---- Drawn surfaces (the photographic ones come from textures.js) ---------------------

// Two watercolour panels of autumn trees over water, in the manner of the room's own art.
function paintingTexture() {
  const r = rng(73);
  return tex(1600, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#dfe7e6');
    sky.addColorStop(0.5, '#efe9d8');
    sky.addColorStop(0.52, '#c9d6d2');
    sky.addColorStop(1, '#aebfc0');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    const waterline = h * 0.52;
    const palette = ['#d9822b', '#e0a53a', '#c4532a', '#8f9a45', '#5f7f5a', '#e8c66a', '#a8642c', '#6f8f86'];
    g.filter = 'blur(7px)';
    const blob = (x, y, rad, color, a) => {
      g.globalAlpha = a;
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(x, y, rad * (0.8 + r() * 0.5), rad * (0.7 + r() * 0.6), r() * 3, 0, Math.PI * 2);
      g.fill();
    };
    for (let i = 0; i < 46; i++) {
      const x = r() * w;
      const size = 36 + r() * 78;
      const top = waterline - size * (1.1 + r() * 1.5);
      const color = palette[Math.floor(r() * palette.length)];
      for (let k = 0; k < 7; k++) {
        const bx = x + (r() - 0.5) * size * 1.5;
        const by = top + r() * size * 1.5;
        blob(bx, Math.min(by, waterline - 8), size * (0.35 + r() * 0.4), color, 0.2 + r() * 0.3);
        // reflection
        blob(bx, waterline + (waterline - Math.min(by, waterline - 8)) * 0.72, size * (0.35 + r() * 0.4), color, 0.1 + r() * 0.14);
      }
    }
    g.filter = 'blur(1.2px)';
    g.globalAlpha = 0.5;
    for (let i = 0; i < 34; i++) {
      const x = r() * w;
      const th = 50 + r() * 130;
      g.strokeStyle = '#4a3526';
      g.lineWidth = 1.5 + r() * 3.5;
      g.beginPath();
      g.moveTo(x, waterline);
      g.quadraticCurveTo(x + (r() - 0.5) * 16, waterline - th * 0.5, x + (r() - 0.5) * 24, waterline - th);
      g.stroke();
    }
    g.filter = 'none';
    g.globalAlpha = 0.22;
    g.strokeStyle = '#ffffff';
    for (let i = 0; i < 70; i++) {
      const y = waterline + 6 + r() * (h - waterline - 8);
      const x = r() * w;
      g.lineWidth = 1 + r() * 1.5;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 30 + r() * 150, y);
      g.stroke();
    }
    g.globalAlpha = 1;
  });
}

function blindsTexture() {
  return tex(64, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let y = 0; y < h; y += 12) {
      g.fillStyle = 'rgba(236,232,224,0.92)';
      g.fillRect(0, y, w, 7);
      g.fillStyle = 'rgba(120,112,104,0.35)';
      g.fillRect(0, y + 7, w, 1.5);
    }
  });
}

// What is on the television: a log fire that never stops burning.
function fireMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      ${NOISE}
      float seg(vec2 p, vec2 a, vec2 b) {
        vec2 pa = p - a, ba = b - a;
        return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
      }
      void main() {
        float t = uTime;
        vec2 q = vec2((vUv.x - 0.5) * 1.78, vUv.y - 0.17); // units of screen height, origin on the grate

        // Firebox: sooty brick, lit from the fire.
        vec2 b = vUv * vec2(11.0, 8.0);
        b.x += step(1.0, mod(b.y, 2.0)) * 0.5;
        vec2 fb = fract(b);
        float brick = smoothstep(0.0, 0.07, fb.x) * smoothstep(0.0, 0.12, fb.y);
        float flick = 0.82 + 0.18 * noise(vec2(t * 5.0, 1.7));
        float reach = exp(-length(q * vec2(0.9, 1.25)) * 2.1);
        vec3 col = vec3(0.16, 0.07, 0.035) * (0.35 + 0.65 * brick) * (0.25 + 2.6 * reach * flick);
        col *= 0.75 + 0.5 * noise(b * 3.0);

        // Flames: a rising, flickering body that narrows towards the top.
        float n1 = fbm(vec2(q.x * 3.6 + sin(t * 0.6) * 0.2, q.y * 2.9 - t * 1.7));
        float n2 = fbm(vec2(q.x * 7.5 - 4.0, q.y * 5.5 - t * 2.9));
        float tongues = 0.78 + 0.22 * sin(q.x * 9.0 + t * 1.3 + n2 * 4.0);
        float width = 0.66 - q.y * 0.62;
        float body = smoothstep(width, width - 0.42, abs(q.x) + (n1 - 0.5) * 0.42);
        float top = smoothstep(0.74 * tongues, 0.0, q.y + (n2 - 0.5) * 0.46);
        float f = clamp(body * top * (0.5 + n1) * step(-0.02, q.y), 0.0, 1.0);
        vec3 flame = mix(vec3(0.85, 0.10, 0.0), vec3(1.0, 0.48, 0.03), smoothstep(0.12, 0.5, f));
        flame = mix(flame, vec3(1.0, 0.9, 0.55), smoothstep(0.52, 0.92, f));
        col = mix(col, flame, smoothstep(0.04, 0.3, f));
        col += flame * f * 0.55;

        // Two crossed logs with glowing undersides, and the bed of embers below them.
        float d = min(seg(q, vec2(-0.52, 0.02), vec2(0.46, 0.12)), seg(q, vec2(-0.44, 0.13), vec2(0.54, 0.01)));
        float bark = fbm(q * vec2(60.0, 14.0));
        vec3 wood = vec3(0.10, 0.055, 0.03) * (0.5 + 1.1 * bark);
        wood += vec3(1.0, 0.30, 0.03) * smoothstep(0.52, 0.8, fbm(q * 26.0 + t * 0.25)) * 1.1;
        col = mix(col, wood, (1.0 - smoothstep(0.052, 0.062, d)) * (1.0 - 0.4 * smoothstep(0.3, 0.8, f)));
        float bed = smoothstep(0.03, -0.05, q.y + (fbm(q * 9.0) - 0.5) * 0.05) * smoothstep(0.85, 0.35, abs(q.x));
        float glow = fbm(q * 42.0 + vec2(0.0, t * 0.3));
        col = mix(col, mix(vec3(0.25, 0.03, 0.0), vec3(1.0, 0.55, 0.12), smoothstep(0.3, 0.75, glow)), bed * 0.92);

        // Sparks carried up by the draught.
        vec2 sp = vec2(q.x * 14.0, q.y * 7.0 - t * 1.4);
        float sid = hash(floor(sp));
        float spark = step(0.965, sid) * smoothstep(0.22, 0.0, length(fract(sp) - 0.5 - 0.25 * sin(t * 3.0 + sid * 40.0)));
        col += vec3(1.0, 0.7, 0.3) * spark * smoothstep(0.75, 0.15, q.y) * step(0.05, q.y);

        col *= smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x) * (0.8 + 0.2 * smoothstep(1.0, 0.7, vUv.y));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

/** Builds the room. The viewer walks it, lights it and puts the city outside its window. */
// The room in three designs (js/designs.js). The first is the room as the hotel shows it.
const DESIGNS = [
  { id: 'walnut', label: 'Walnut and mustard', about: 'The room as the hotel shows it: walnut panelling, warm plaster and a mustard armchair.' },
  {
    id: 'oak', label: 'Pale oak', about: 'Pale oak panelling, lighter walls, sage curtains and a teal armchair.',
    finishes: {
      walnut: { like: 'paleOak' }, walnutWide: { like: 'paleOakWide' }, wall: { color: 0xe9e5dc }, floor: { color: 0xe6e0d6 },
      drape: { color: 0x8c9a8e }, taupe: { color: 0x7f8f88 }, rug: { color: 0xeef0ea }, panel: { color: 0xc9cfc6 },
    },
    things: { armchair: { variant: 'Peacock Velvet' }, bed: { cover: ['#f4f1ea', '#b9c7bb'] } },
  },
  {
    id: 'graphite', label: 'Graphite', about: 'Dark-stained panelling, grey walls, charcoal curtains and crisp white linen.',
    finishes: {
      walnut: { color: [0.2, 0.185, 0.18] }, walnutWide: { color: [0.2, 0.185, 0.18] }, wall: { color: 0xcfccc6 }, floor: { color: 0x9a948c },
      drape: { color: 0x2f3237 }, taupe: { color: 0x4a4d52 }, rug: { color: 0xbdb9b2 }, panel: { color: 0x6d6a66 },
    },
    things: { bed: { cover: ['#f1efea', '#3a3d42'] } },
  },
];

export function buildDeluxe() {
  const soft = new THREE.Vector2(0.6, 0.6);
  const mat = {
    floor: P('floor', 1.5, { color: 0xd9d2cb }),
    wall: P('plaster', 2.2, { color: 0xd8cfc1, normalScale: soft }),
    ceiling: P('plaster', 2.2, { color: 0xf6f3ee, normalScale: soft }),
    cut: M(0x23242a, { roughness: 1 }),
    walnut: P('walnut', 1.1, { roughness: 0.8 }),
    walnutWide: P('walnut', 1.1, { roughness: 0.8 }, true),
    marble: P('marble', 1.5, { roughness: 0.55 }),
    bathFloor: P('bathfloor', 1.3, { color: 0xc9c2ba }),
    linen: P('weave', 0.45, { color: 0xf6f4ef }),
    taupe: P('weave', 0.45, { color: 0x9b8a7c }),
    mustard: P('boucle', 0.5, { color: 0xd9a81e }),
    rug: P('carpet', 0.9, { color: 0xf1ebe0 }),
    drape: P('weave', 0.4, { color: 0x6b4a36, side: THREE.DoubleSide }),
    sheer: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    black: M(0x17171a, { roughness: 0.45, metalness: 0.5 }),
    chrome: M(0xdfe3e6, { roughness: 0.12, metalness: 1 }),
    white: M(0xf4f3f0, { roughness: 0.35 }),
    ceramic: M(0xfbfbf9, { roughness: 0.12 }),
    screen: M(0x08090c, { roughness: 0.08, metalness: 0.6 }),
    smoked: M(0x2c2a2a, { roughness: 0.1, metalness: 0.85, envMapIntensity: 1.6 }),
    panel: P('weave', 0.5, { color: 0xb4aa9c }),
    mirror: M(0xdfe6ea, { roughness: 0.03, metalness: 1, envMapIntensity: 4.5 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xe8f4f6, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    pane: new THREE.MeshStandardMaterial({ color: 0xcfe2ee, roughness: 0.02, metalness: 0.2, transparent: true, opacity: 0.07, depthWrite: false }),
    frame: M(0x2b2c30, { roughness: 0.5, metalness: 0.6 }),
    wood: P('walnut', 0.5, { color: 0xe6c9a8, roughness: 0.7 }),
    // Not on anything as built: the look the panelling takes in the pale oak design.
    paleOak: P('oak', 1.1, { color: 0xf1e9dc, roughness: 0.7 }),
    paleOakWide: P('oak', 1.1, { color: 0xf1e9dc, roughness: 0.7 }, true),
    glowWarm: new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
    glowWhite: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    glowShade: new THREE.MeshBasicMaterial({ color: 0xffe2b5 }),
  };
  const designs = designer(mat, DESIGNS);
  const painting = paintingTexture();

  // ---- Shell: floor, walls (grouped so the near ones can be hidden), ceiling -----------
  const room = new THREE.Group();
  const walls = { W: new THREE.Group(), E: new THREE.Group(), N: new THREE.Group(), S: new THREE.Group(), P1: new THREE.Group(), P2: new THREE.Group() };
  Object.values(walls).forEach((g) => room.add(g));
  const ceiling = new THREE.Group();
  room.add(ceiling);
  const T = 0.14; // outer wall thickness

  slab(room, -T, W + T, -0.2, 0, -T, D + T, mat.cut, { cast: false });
  const floor = make(room, new THREE.PlaneGeometry(W, D), mat.floor, W / 2, 0.001, D / 2, { cast: false });
  floor.rotation.x = -Math.PI / 2;

  slab(walls.W, -T, 0, 0, H, -T, D + T, mat.wall);
  slab(walls.E, W, W + T, 0, H, -T, D + T, mat.wall);
  // Door wall, with the entrance door.
  slab(walls.N, 0, 0.5, 0, H, -T, 0, mat.wall);
  slab(walls.N, 1.4, W, 0, H, -T, 0, mat.wall);
  slab(walls.N, 0.5, 1.4, 2.1, H, -T, 0, mat.wall);
  slab(walls.N, 0.5, 1.4, 0, 2.1, -0.09, -0.045, mat.walnut);
  slab(walls.N, 0.46, 0.5, 0, 2.14, -T, 0.01, mat.frame);
  slab(walls.N, 1.4, 1.44, 0, 2.14, -T, 0.01, mat.frame);
  slab(walls.N, 0.46, 1.44, 2.1, 2.14, -T, 0.01, mat.frame);
  rod(walls.N, [1.28, 1.02, -0.04], [1.28, 1.02, 0.03], 0.012, mat.chrome);
  rod(walls.N, [1.28, 1.02, 0.03], [1.16, 1.02, 0.03], 0.012, mat.chrome);
  // Window wall.
  const WX0 = 0.45, WX1 = 3.55, WY0 = 0.3, WY1 = 2.5;
  slab(walls.S, 0, WX0, 0, H, D, D + T, mat.wall);
  slab(walls.S, WX1, W, 0, H, D, D + T, mat.wall);
  slab(walls.S, WX0, WX1, 0, WY0, D, D + T, mat.wall);
  slab(walls.S, WX0, WX1, WY1, H, D, D + T, mat.wall);
  slab(walls.S, WX0, WX1, WY0 - 0.03, WY0, D - 0.06, D + T, mat.white);
  for (const x of [WX0, 1.46, 2.52, WX1 - 0.05]) slab(walls.S, x, x + 0.05, WY0, WY1, D + 0.03, D + 0.09, mat.frame);
  slab(walls.S, WX0, WX1, WY0, WY0 + 0.05, D + 0.03, D + 0.09, mat.frame);
  slab(walls.S, WX0, WX1, WY1 - 0.05, WY1, D + 0.03, D + 0.09, mat.frame);
  make(walls.S, new THREE.PlaneGeometry(WX1 - WX0, WY1 - WY0), mat.pane, (WX0 + WX1) / 2, (WY0 + WY1) / 2, D + 0.06, { cast: false, receive: false }).rotation.y = Math.PI;
  // Curtains: brown drapes at the sides, sheers drawn back from the middle.
  slab(walls.S, 0.02, W - 0.02, H - 0.1, H, D - 0.2, D - 0.02, mat.ceiling, { cast: false });
  for (const x of [0.4, 3.6]) make(walls.S, pleated(0.72, 2.66, 5, 0.035), mat.drape, x, 1.36, D - 0.1);
  for (const x of [1.14, 2.86]) make(walls.S, pleated(0.86, 2.66, 9, 0.018), mat.sheer, x, 1.36, D - 0.07, { cast: false });

  // Corridor / bathroom partition with its sliding door parked open.
  slab(walls.P1, BATH_X - 0.05, BATH_X + 0.05, 0, H, 0, 0.9, mat.wall);
  slab(walls.P1, BATH_X - 0.05, BATH_X + 0.05, 0, H, 1.7, BATH_Z + 0.05, mat.wall);
  slab(walls.P1, BATH_X - 0.05, BATH_X + 0.05, 2.1, H, 0.9, 1.7, mat.wall);
  slab(walls.P1, BATH_X - 0.1, BATH_X - 0.06, 0.02, 2.1, 0.06, 0.88, mat.walnut);
  slab(walls.P1, BATH_X - 0.11, BATH_X - 0.05, 2.1, 2.14, 0.04, 1.72, mat.frame);
  slab(walls.P1, BATH_X + 0.05, BATH_X + 0.06, 0, 2.4, 0, 0.9, mat.marble, { cast: false });
  slab(walls.P1, BATH_X + 0.05, BATH_X + 0.06, 0, 2.4, 1.7, BATH_Z - 0.05, mat.marble, { cast: false });
  // Bathroom / bedroom partition: a glass wall with blinds in a black frame.
  const GX0 = 2.25, GX1 = 3.6, GY1 = 2.3;
  slab(walls.P2, BATH_X + 0.05, GX0, 0, H, BATH_Z - 0.05, BATH_Z + 0.05, mat.wall);
  slab(walls.P2, GX1, W, 0, H, BATH_Z - 0.05, BATH_Z + 0.05, mat.wall);
  slab(walls.P2, GX0, GX1, GY1, H, BATH_Z - 0.05, BATH_Z + 0.05, mat.wall);
  slab(walls.P2, GX0, GX1, 0, 0.1, BATH_Z - 0.05, BATH_Z + 0.05, mat.wall);
  for (const x of [GX0, GX1 - 0.04]) slab(walls.P2, x, x + 0.04, 0.1, GY1, BATH_Z - 0.04, BATH_Z + 0.04, mat.frame);
  slab(walls.P2, GX0, GX1, 0.1, 0.14, BATH_Z - 0.04, BATH_Z + 0.04, mat.frame);
  slab(walls.P2, GX0, GX1, GY1 - 0.04, GY1, BATH_Z - 0.04, BATH_Z + 0.04, mat.frame);
  make(walls.P2, new THREE.PlaneGeometry(GX1 - GX0 - 0.08, GY1 - 0.18), mat.glass, (GX0 + GX1) / 2, (GY1 + 0.1) / 2 + 0.02, BATH_Z, { cast: false, receive: false });
  const blindsMap = blindsTexture();
  blindsMap.wrapT = THREE.RepeatWrapping;
  blindsMap.repeat.set(1, 4);
  make(walls.P2, new THREE.PlaneGeometry(GX1 - GX0 - 0.1, GY1 - 0.2), new THREE.MeshStandardMaterial({ map: blindsMap, transparent: true, side: THREE.DoubleSide, roughness: 0.8, alphaTest: 0.2 }), (GX0 + GX1) / 2, (GY1 + 0.1) / 2 + 0.02, BATH_Z - 0.02, { cast: false });
  slab(walls.P2, BATH_X + 0.06, GX0, 0, 2.4, BATH_Z - 0.06, BATH_Z - 0.05, mat.marble, { cast: false });
  slab(walls.P2, GX1, W, 0, 2.4, BATH_Z - 0.06, BATH_Z - 0.05, mat.marble, { cast: false });

  // Ceiling, the lowered soffit over the entry and bathroom, and downlights.
  slab(ceiling, -T, W + T, H, H + 0.12, -T, D + T, mat.ceiling, { cast: false });
  slab(ceiling, 0, W, 2.4, H, 0, BATH_Z + 0.05, mat.ceiling, { cast: false });
  slab(ceiling, 0.5, 1.3, 2.5, 2.68, BATH_Z + 0.05, BATH_Z + 0.06, mat.frame, { cast: false }); // air grille
  const spotGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.012, 16);
  for (const [x, z, y] of [[1.2, 3.6, H], [1.2, 5.2, H], [1.2, 6.8, H], [2.9, 6.9, H], [0.9, 0.7, 2.4], [0.9, 1.9, 2.4], [2.9, 0.8, 2.4], [2.9, 1.9, 2.4]]) {
    make(ceiling, spotGeo, mat.glowWhite, x, y - 0.007, z, { cast: false, receive: false });
  }
  // Warm cove above the headboard wall.
  slab(ceiling, W - 0.3, W - 0.02, H - 0.1, H - 0.085, BATH_Z + 0.2, D - 0.3, mat.glowWarm, { cast: false, receive: false });
  slab(ceiling, W - 0.36, W - 0.3, H - 0.16, H, BATH_Z + 0.1, D - 0.22, mat.ceiling, { cast: false });

  // ---- Bedroom ---------------------------------------------------------------------
  const BZ = 4.7; // bed centre
  // Headboard wall: walnut panel, bedside shelves, watercolour panels, reading lights.
  slab(walls.E, W - 0.05, W, 0, 1.22, 2.95, 6.95, mat.walnutWide);
  slab(walls.E, W - 0.07, W, 1.22, 1.25, 2.95, 6.95, mat.walnutWide);
  const art = (z0, z1, u0, u1) => {
    const t = painting.clone();
    t.needsUpdate = true;
    t.offset.x = u0;
    t.repeat.x = u1 - u0;
    const m = make(walls.E, new THREE.PlaneGeometry(z1 - z0, 1.02), M(0xffffff, { map: t, roughness: 0.9 }), W - 0.028, 1.86, (z0 + z1) / 2, { cast: false });
    m.rotation.y = -Math.PI / 2;
    slab(walls.E, W - 0.026, W, 1.33, 2.39, z0 - 0.012, z1 + 0.012, mat.frame, { cast: false });
  };
  art(3.3, 4.42, 0.62, 1.0);
  slab(walls.E, W - 0.03, W, 1.33, 2.39, 4.46, 4.9, mat.smoked, { cast: false });
  art(4.94, 6.62, 0.0, 0.58);
  for (const z of [3.1, 6.78]) {
    slab(walls.E, W - 0.11, W - 0.02, 1.5, 1.74, z - 0.045, z + 0.045, mat.black);
    slab(walls.E, W - 0.1, W - 0.03, 1.745, 1.75, z - 0.035, z + 0.035, mat.glowWarm, { cast: false });
    slab(walls.E, W - 0.1, W - 0.03, 1.49, 1.495, z - 0.035, z + 0.035, mat.glowWarm, { cast: false });
  }
  for (const z of [3.62, 5.78]) slab(room, W - 0.5, W - 0.05, 0.46, 0.52, z - 0.2, z + 0.2, mat.walnut);

  // Bed: the made bed the other interiors use, its head against the walnut wall.
  const fitted = finishes();
  designs.pieces('bed', { cover: ['#f4f1ea', '#e6dfd0'] }, (o) => {
    const bed = new THREE.Group();
    bed.position.set(W - 0.07 - 1.0, 0.06, BZ);
    bed.rotation.y = -Math.PI / 2;
    room.add(bed);
    FITTINGS.bed(bed, { w: 1.68, l: 2.0, head: false, base: 'linen', cover: o.cover, bands: 5 }, fitted);
    return bed;
  });
  // Rug under the foot of the bed.
  const rug = make(room, new THREE.PlaneGeometry(2.5, 2.9), mat.rug, 2.5, 0.006, BZ, { cast: false });
  rug.rotation.x = -Math.PI / 2;

  // TV wall: walnut portal lit from inside, TV on smoked glass, white desk on a black frame.
  const TZ0 = 3.25, TZ1 = 5.95, TY = 2.3;
  slab(room, 0, 0.16, 0, TY, TZ0, TZ0 + 0.16, mat.walnut);
  slab(room, 0, 0.16, 0, TY, TZ1 - 0.16, TZ1, mat.walnut);
  slab(room, 0, 0.16, TY - 0.16, TY, TZ0, TZ1, mat.walnutWide);
  slab(room, -0.006, 0.025, 0, 1.02, TZ0 + 0.16, TZ1 - 0.16, mat.walnutWide);
  slab(room, -0.006, 0, 1.02, TY - 0.16, TZ0 + 0.16, TZ1 - 0.16, mat.walnutWide, { cast: false });
  slab(room, 0, 0.02, 1.02, TY - 0.16, TZ0 + 0.16, TZ1 - 0.16, mat.panel, { cast: false });
  slab(room, 0.03, 0.1, TY - 0.185, TY - 0.165, TZ0 + 0.2, TZ1 - 0.2, mat.glowWarm, { cast: false, receive: false });
  slab(room, 0.03, 0.075, 1.16, 1.9, 4.6 - 0.64, 4.6 + 0.64, mat.black);
  slab(room, 0.075, 0.08, 1.185, 1.875, 4.6 - 0.615, 4.6 + 0.615, mat.screen, { cast: false });
  const fire = fireMaterial();
  make(room, new THREE.PlaneGeometry(1.2, 0.675), fire, 0.0812, 1.53, 4.6, { cast: false, receive: false }).rotation.y = Math.PI / 2;
  // Desk.
  const DZ0 = 3.55, DZ1 = 5.1;
  slab(room, 0.03, 0.62, 0.74, 0.78, DZ0, DZ1, mat.white);
  slab(room, 0.05, 0.58, 0.64, 0.74, DZ0 + 0.06, DZ1 - 0.06, mat.white);
  for (const z of [DZ0 + 0.03, DZ1 - 0.03]) {
    rod(room, [0.08, 0, z], [0.2, 0.74, z], 0.014, mat.black);
    rod(room, [0.62, 0, z], [0.5, 0.74, z], 0.014, mat.black);
    rod(room, [0.11, 0.2, z], [0.59, 0.2, z], 0.012, mat.black);
  }
  rod(room, [0.35, 0.2, DZ0 + 0.03], [0.35, 0.2, DZ1 - 0.03], 0.012, mat.black);
  // Desk chair, upholstered, on splayed wooden legs.
  const chair = new THREE.Group();
  chair.position.set(0.96, 0, 4.3);
  room.add(chair);
  slab(chair, -0.23, 0.23, 0.42, 0.5, -0.23, 0.23, mat.taupe);
  const back = slab(chair, 0.19, 0.26, 0.48, 0.92, -0.22, 0.22, mat.taupe);
  back.rotation.z = -0.12;
  for (const [x, z] of [[-0.19, -0.19], [-0.19, 0.19], [0.19, -0.19], [0.19, 0.19]]) rod(chair, [x, 0.42, z], [x * 1.25, 0, z * 1.25], 0.016, mat.wood);

  // By the window: mustard armchair, side table, tripod lamp.
  designs.pieces('armchair', { variant: 'Mango Velvet' }, (o) => place(room, 'SheenChair', { at: [0.86, 0, 6.74], turn: 0.62 + Math.PI, width: 0.78, variant: o.variant }));

  const table = new THREE.Group();
  table.position.set(1.66, 0, 6.95);
  room.add(table);
  make(table, new THREE.CylinderGeometry(0.21, 0.21, 0.025, 32), mat.white, 0, 0.5, 0);
  make(table, new THREE.TorusGeometry(0.17, 0.008, 8, 32), mat.black, 0, 0.012, 0).rotation.x = Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    rod(table, [Math.cos(a) * 0.17, 0.012, Math.sin(a) * 0.17], [Math.cos(a) * 0.17, 0.49, Math.sin(a) * 0.17], 0.008, mat.black);
  }

  const lamp = new THREE.Group();
  lamp.position.set(0.42, 0, 6.06);
  room.add(lamp);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    rod(lamp, [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], [Math.cos(a) * 0.02, 1.36, Math.sin(a) * 0.02], 0.011, mat.black);
  }
  make(lamp, new THREE.CylinderGeometry(0.2, 0.2, 0.3, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.4, side: THREE.DoubleSide }), 0, 1.55, 0);
  make(lamp, new THREE.CircleGeometry(0.195, 32), mat.glowShade, 0, 1.41, 0, { cast: false, receive: false }).rotation.x = Math.PI / 2;
  make(lamp, new THREE.CircleGeometry(0.195, 32), mat.glowShade, 0, 1.69, 0, { cast: false, receive: false }).rotation.x = -Math.PI / 2;

  // ---- Entry corridor: wardrobe, minibar and coffee station ---------------------------
  slab(room, 0, 0.6, 0, 2.3, 1.25, 1.9, mat.walnut);
  slab(room, 0.6, 0.605, 0.05, 2.25, 1.57, 1.575, mat.black, { cast: false });
  rod(room, [0.62, 0.95, 1.5], [0.62, 1.25, 1.5], 0.008, mat.chrome);
  rod(room, [0.62, 0.95, 1.65], [0.62, 1.25, 1.65], 0.008, mat.chrome);
  slab(room, 0, 0.58, 0, 0.84, 1.9, BATH_Z, mat.walnut);
  slab(room, 0, 0.6, 0.84, 0.87, 1.9, BATH_Z, mat.white);
  slab(room, 0, 0.58, 2.0, 2.3, 1.9, BATH_Z, mat.walnut);
  slab(room, 0, 0.02, 0.87, 2.0, 1.9, BATH_Z, mat.smoked, { cast: false });
  slab(room, 0.05, 0.5, 1.975, 1.985, 1.95, BATH_Z - 0.05, mat.glowWarm, { cast: false, receive: false });
  make(room, new THREE.CylinderGeometry(0.06, 0.07, 0.17, 20), mat.chrome, 0.24, 0.955, 2.08);
  for (const z of [2.28, 2.4]) make(room, new THREE.CylinderGeometry(0.036, 0.028, 0.07, 16), mat.ceramic, 0.3, 0.905, z);
  for (const z of [2.3, 2.38, 2.46]) make(room, new THREE.CylinderGeometry(0.028, 0.028, 0.2, 12), new THREE.MeshStandardMaterial({ color: 0x9fd0e6, transparent: true, opacity: 0.55, roughness: 0.1 }), 0.13, 0.97, z, { cast: false });

  // ---- Bathroom ----------------------------------------------------------------------
  const bathFloor = make(room, new THREE.PlaneGeometry(W - BATH_X - 0.05, BATH_Z - 0.05), mat.bathFloor, (W + BATH_X + 0.05) / 2, 0.012, (BATH_Z - 0.05) / 2, { cast: false });
  bathFloor.rotation.x = -Math.PI / 2;
  slab(walls.N, BATH_X + 0.05, W, 0, 2.4, 0, 0.01, mat.marble, { cast: false });
  slab(walls.E, W - 0.01, W, 0, 2.4, 0, BATH_Z - 0.05, mat.marble, { cast: false });
  // Vanity on the far wall: walnut drawer on a black frame, vessel basin, round lit mirror.
  const VZ = 0.9;
  slab(room, W - 0.5, W - 0.01, 0.66, 0.82, VZ - 0.5, VZ + 0.5, mat.walnutWide);
  slab(room, W - 0.52, W - 0.01, 0.82, 0.85, VZ - 0.52, VZ + 0.52, mat.white);
  for (const z of [VZ - 0.47, VZ + 0.47]) {
    rod(room, [W - 0.47, 0, z], [W - 0.47, 0.66, z], 0.012, mat.black);
    rod(room, [W - 0.05, 0, z], [W - 0.05, 0.66, z], 0.012, mat.black);
  }
  slab(room, W - 0.48, W - 0.04, 0.24, 0.26, VZ - 0.47, VZ + 0.47, mat.black);
  rod(room, [W - 0.5, 0.6, VZ - 0.4], [W - 0.5, 0.6, VZ + 0.4], 0.008, mat.black);
  for (const z of [VZ - 0.2, VZ + 0.2]) slab(room, W - 0.53, W - 0.49, 0.3, 0.61, z - 0.14, z + 0.14, mat.linen);
  const basin = make(room, new THREE.CylinderGeometry(0.21, 0.16, 0.13, 32), mat.ceramic, W - 0.27, 0.915, VZ);
  basin.scale.set(0.85, 1, 1.25);
  const basinIn = make(room, new THREE.CylinderGeometry(0.185, 0.185, 0.004, 32), M(0xd9dedf, { roughness: 0.1 }), W - 0.27, 0.979, VZ, { cast: false });
  basinIn.scale.set(0.85, 1, 1.25);
  rod(room, [W - 0.07, 0.85, VZ], [W - 0.07, 1.12, VZ], 0.012, mat.chrome);
  rod(room, [W - 0.07, 1.12, VZ], [W - 0.22, 1.1, VZ], 0.01, mat.chrome);
  looking(walls.E, new THREE.CircleGeometry(0.36, 48), W - 0.022, 1.62, VZ, -Math.PI / 2);
  const ring = make(walls.E, new THREE.RingGeometry(0.36, 0.4, 64), mat.glowWhite, W - 0.02, 1.62, VZ, { cast: false, receive: false });
  ring.rotation.y = -Math.PI / 2;
  // Walk-in shower: white tray, glass screen, rain head.
  slab(room, 2.98, W - 0.01, 0.01, 0.07, 1.47, BATH_Z - 0.06, mat.ceramic);
  make(room, new THREE.PlaneGeometry(0.93, 2.05), mat.glass, 3.52, 1.06, 1.45, { cast: false, receive: false });
  slab(room, 3.05, W - 0.01, 2.08, 2.1, 1.44, 1.46, mat.chrome, { cast: false });
  rod(room, [W - 0.01, 2.18, 2.02], [3.5, 2.18, 2.02], 0.012, mat.chrome);
  make(room, new THREE.CylinderGeometry(0.13, 0.13, 0.015, 32), mat.chrome, 3.5, 2.165, 2.02);
  rod(room, [W - 0.04, 1.0, 2.3], [W - 0.04, 2.0, 2.3], 0.01, mat.chrome);
  // Wall-hung toilet with its flush plate.
  const bowl = make(room, new THREE.CylinderGeometry(0.19, 0.15, 0.3, 32), mat.ceramic, 2.75, 0.33, 0.3);
  bowl.scale.set(1, 1, 1.4);
  slab(room, 2.57, 2.93, 0.24, 0.5, 0.01, 0.12, mat.ceramic);
  const lid = make(room, new THREE.CylinderGeometry(0.19, 0.19, 0.03, 32), mat.ceramic, 2.75, 0.495, 0.3);
  lid.scale.set(1, 1, 1.4);
  slab(walls.N, 2.65, 2.85, 1.0, 1.14, 0.01, 0.022, mat.chrome, { cast: false });

  // Dark caps for the wall tops, seen only from above in the cutaway.
  // (The floor slab's rim already reads as the cut line around the room.)


  // ---- Lamps --------------------------------------------------------------------------
  const ceilingSpot = new THREE.SpotLight(0xffe2bd, 17, 7, 1.05, 0.85, 1.6);
  ceilingSpot.position.set(1.55, H - 0.04, 5.0);
  ceilingSpot.target.position.set(2.2, 0, 4.9);
  ceilingSpot.shadow.mapSize.set(1024, 1024);
  ceilingSpot.shadow.bias = -0.0006;
  ceilingSpot.shadow.normalBias = 0.03;
  room.add(ceilingSpot, ceilingSpot.target);
  const point = (color, intensity, dist, x, y, z) => {
    const l = new THREE.PointLight(color, intensity, dist, 1.7);
    l.position.set(x, y, z);
    room.add(l);
    return l;
  };
  const lamps = [
    point(0xffc98c, 2.6, 5, W - 0.35, 2.45, 4.9), // cove
    point(0xffc27d, 1.3, 3.2, 0.4, 1.95, 4.6), // TV portal
    point(0xffcf96, 2.4, 4.2, 0.46, 1.5, 6.06), // floor lamp
    point(0xfff0dc, 2.2, 4, 0.95, 2.15, 1.3), // corridor
    point(0xfff6ea, 1.9, 4.2, 2.85, 2.1, 1.25), // bathroom
    point(0xffffff, 0.9, 2.2, W - 0.45, 1.62, VZ), // mirror ring
  ];
  // The fire's own light on the room: warm, low, never quite still.
  const fireLight = new THREE.PointLight(0xff8a3c, 1.1, 4.2, 1.6);
  fireLight.position.set(0.55, 1.45, 4.6);
  room.add(fireLight);
  let night = 1;

  return {
    size: { w: W, d: D, h: H },
    eye: EYE,
    group: room,
    ceiling,
    // Parts that are taken away when they stand between the camera and the room.
    cutaway: [
      { group: walls.W, show: (c) => c.x > 0 },
      { group: walls.E, show: (c) => c.x < W },
      { group: walls.N, show: (c) => c.z > 0 },
      { group: walls.S, show: (c) => c.z < D },
      { group: walls.P1, show: (c, inside) => inside || c.x > BATH_X },
      { group: walls.P2, show: (c, inside) => inside || c.z < BATH_Z },
    ],
    blocks: BLOCKS,
    viewpoints: VIEWPOINTS,
    orbit: { home: [-5.6, 8.6, 10.4], target: [W / 2, 0.9, D / 2], min: 5.5, max: 17 },
    // The window: its centre, and the way it faces, in the room's own frame.
    window: { x: W / 2, z: D, nx: 0, nz: 1 },
    lamps: lamps.map((light) => ({ light, base: light.intensity })),
    spot: ceilingSpot,
    designs: designs.list,
    get design() { return designs.current; },
    setDesign: (id) => designs.apply(id),
    setLook(look) {
      night = look.night;
      mat.pane.opacity = 0.04 + 0.03 * night;
      mat.sheer.opacity = 0.62 - 0.12 * night;
    },
    tick(t) {
      fire.uniforms.uTime.value = t;
      fireLight.intensity = (0.45 + 0.7 * night) * (0.78 + 0.16 * Math.sin(t * 9.1) + 0.1 * Math.sin(t * 23.7 + 1.3));
    },
  };
}

/** Where a hotel unit's room stands in the model: its origin, floor height and turn. */
export function deluxePlacement(unit) {
  const north = unit?.side === 'N';
  const bay = unit?.bay0 ?? 12;
  const box = LEVELS[unit?.level ?? 3].box;
  // South side: room x runs with the hotel's x and the window looks along +z.
  // North side: the room is turned half a circle.
  return north
    ? { x: DIM.bayX0 + (bay + 1) * DIM.bayWidth, z: -(box.hd - D), y: box.y0, yaw: Math.PI }
    : { x: DIM.bayX0 + bay * DIM.bayWidth, z: box.hd - D, y: box.y0, yaw: 0 };
}
