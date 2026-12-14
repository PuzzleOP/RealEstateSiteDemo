// The Deluxe Room, 31 m², as a cutaway model you can orbit and a space you can walk through.
// Modelled on the hotel's own photographs of the room: walnut TV wall with a white desk,
// watercolour panels over a walnut headboard, mustard armchair, tripod lamp, and a
// marble bathroom behind a glass wall with blinds.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DIM, LEVELS } from './data.js';
import { satelliteGround, bearing, toLatLon } from './geo.js';
import { surface, boxUV, scaleUV } from './textures.js';
import { buildCity, buildVodno } from './exterior.js';

const W = 4.0; // room width (one facade bay)
const D = 7.75; // depth, door wall (z = 0) to window wall
const H = 2.8;
const BATH_X = 1.75; // partition between entry corridor and bathroom
const BATH_Z = 2.6; // partition between bathroom and bedroom
const EYE = 1.6;
const RADIUS = 0.22;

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

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tex(w, h, draw, { repeat, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = 8;
  return t;
}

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

// ---- Geometry helpers ------------------------------------------------------------------

function make(parent, geo, mat, x, y, z, { cast = true, receive = true } = {}) {
  // Photographic materials say how many metres one repeat covers; fit the UVs once.
  const tile = mat.userData?.tile;
  if (tile && !geo.userData.fitted) {
    const p = geo.parameters || {};
    const turn = !!mat.userData.turn;
    if (geo.type === 'BoxGeometry') boxUV(geo, p.width, p.height, p.depth, tile, turn);
    else if (geo.type === 'PlaneGeometry') scaleUV(geo, p.width, p.height, tile, turn);
    else if (geo.type === 'SphereGeometry') scaleUV(geo, 1.8, 0.9, tile);
    geo.userData.fitted = true;
  }
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

/** Box given by its min/max corners. */
function slab(parent, x0, x1, y0, y1, z0, z1, mat, opts) {
  return make(parent, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, opts);
}

function rod(parent, a, b, radius, mat) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const len = va.distanceTo(vb);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 10), mat);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
  m.castShadow = true;
  parent.add(m);
  return m;
}

function pleated(width, height, folds, depth) {
  const geo = new THREE.PlaneGeometry(width, height, folds * 6, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getX(i) / width + 0.5) * folds * Math.PI * 2;
    p.setZ(i, Math.sin(t) * depth);
  }
  geo.computeVertexNormals();
  return geo;
}

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.02 + 7.3; a *= 0.5; }
    return v;
  }`;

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

// The sky over the real city outside the window; uNight fades it from day to dusk.
function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uNight: { value: 1 } },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uNight;
      varying vec3 vDir;
      ${NOISE}
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 sunDir = normalize(vec3(-0.80, 0.30, 0.46));
        float west = max(dot(normalize(d.xz + vec2(1e-5)), normalize(sunDir.xz)), 0.0);
        vec3 day = mix(vec3(0.80, 0.88, 0.95), vec3(0.24, 0.50, 0.86), smoothstep(0.0, 0.55, h));
        vec3 dusk = mix(vec3(0.33, 0.33, 0.50), vec3(0.03, 0.06, 0.17), smoothstep(0.0, 0.5, h));
        dusk = mix(dusk, vec3(0.98, 0.56, 0.30), smoothstep(0.28, -0.02, h) * pow(west, 2.0) * 0.85);
        vec3 col = mix(day, dusk, uNight);
        if (h > 0.02) {
          vec2 p = d.xz / (h + 0.12);
          float c = smoothstep(0.5, 0.86, fbm(p * vec2(0.9, 2.1) + 3.1)) * smoothstep(0.02, 0.2, h);
          col = mix(col, mix(vec3(1.0), vec3(0.42, 0.36, 0.48) + vec3(0.5, 0.22, 0.05) * west, uNight), c * 0.7);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// ---------------------------------------------------------------------------------------

export function createRoomViewer(canvas, hooks = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);

  // ---- Materials -------------------------------------------------------------------
  const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  // P: a photographed surface, `tile` metres to one repeat; `turn` lays the grain sideways.
  const P = (name, tile, o = {}, turn = false) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, ...surface(name), ...o });
    m.userData.tile = tile;
    m.userData.turn = turn;
    return m;
  };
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
    glowWarm: new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
    glowWhite: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    glowShade: new THREE.MeshBasicMaterial({ color: 0xffe2b5 }),
  };
  const painting = paintingTexture();

  // ---- Shell: floor, walls (grouped so the near ones can be hidden), ceiling -----------
  const room = new THREE.Group();
  scene.add(room);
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

  // Bed.
  slab(room, 1.92, W - 0.06, 0.12, 0.4, BZ - 0.83, BZ + 0.83, mat.taupe);
  for (const [x, z] of [[2.0, BZ - 0.75], [2.0, BZ + 0.75], [W - 0.15, BZ - 0.75], [W - 0.15, BZ + 0.75]]) slab(room, x - 0.03, x + 0.03, 0, 0.12, z - 0.03, z + 0.03, mat.black);
  slab(room, 1.95, W - 0.08, 0.4, 0.64, BZ - 0.8, BZ + 0.8, mat.linen);
  slab(room, 1.93, 3.42, 0.56, 0.69, BZ - 0.84, BZ + 0.84, mat.linen);
  slab(room, 3.3, 3.46, 0.6, 0.71, BZ - 0.84, BZ + 0.84, mat.linen);
  const pillowGeo = new THREE.SphereGeometry(1, 20, 14);
  for (const [x, z, s, tilt] of [[3.74, BZ - 0.4, 1, 0.55], [3.74, BZ + 0.4, 1, 0.55], [3.56, BZ - 0.4, 0.92, 0.3], [3.56, BZ + 0.4, 0.92, 0.3]]) {
    const p = make(room, pillowGeo, mat.linen, x, 0.8 + (tilt > 0.5 ? 0.06 : 0), z);
    p.scale.set(0.2 * s, 0.1 * s, 0.36 * s);
    p.rotation.z = tilt;
  }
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
  const arm = new THREE.Group();
  arm.position.set(0.86, 0, 6.74);
  arm.rotation.y = 0.62;
  room.add(arm);
  slab(arm, -0.36, 0.36, 0.2, 0.42, -0.34, 0.34, mat.mustard);
  const armBack = slab(arm, -0.36, 0.36, 0.38, 0.86, -0.44, -0.28, mat.mustard);
  armBack.rotation.x = -0.16;
  for (const x of [-0.36, 0.36]) slab(arm, x - 0.06, x + 0.06, 0.3, 0.58, -0.36, 0.3, mat.mustard);
  for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.28], [0.3, 0.28]]) rod(arm, [x, 0.2, z], [x * 1.1, 0, z * 1.1], 0.014, mat.black);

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
  const mirror = make(walls.E, new THREE.CircleGeometry(0.36, 48), mat.mirror, W - 0.022, 1.62, VZ, { cast: false });
  mirror.rotation.y = -Math.PI / 2;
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

  // ---- Outside the window: the real surroundings --------------------------------------
  // A second scene holds Centar as it is: satellite imagery on the ground, the OpenStreetMap
  // buildings standing on it, Vodno on the horizon. It is moved so that the room sits exactly
  // where the chosen unit is in the hotel, at its real height and facing the way it faces.
  const worldScene = new THREE.Scene();
  const world = new THREE.Group();
  worldScene.add(world);
  const worldCam = new THREE.PerspectiveCamera(40, 1, 1.5, 24000);
  const worldHemi = new THREE.HemisphereLight(0xcfe0ff, 0x8a8478, 1.9);
  const worldSun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  world.add(worldHemi, worldSun, worldSun.target);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(20000, 32, 16), skyMaterial());
  sky.renderOrder = -10;
  world.add(sky);
  const worldParts = { city: null, vodno: null, ready: false };

  async function buildWorld() {
    if (worldParts.ready || worldParts.loading) return;
    worldParts.loading = true;
    try {
      const site = await (await fetch('data/site.json')).json();
      const base = new THREE.Mesh(
        new THREE.CircleGeometry(19000, 48),
        new THREE.MeshStandardMaterial({ color: 0x77806c, roughness: 1 }),
      );
      base.rotation.x = -Math.PI / 2;
      base.position.y = -0.5;
      world.add(base);
      const ground = satelliteGround({
        material: (map) => new THREE.MeshStandardMaterial({ map, roughness: 1, color: new THREE.Color(1.25, 1.25, 1.25) }),
        onAttribution: (text) => hooks.onAttribution?.(text),
      });
      world.add(ground);
      worldParts.city = buildCity(world, site, ground.userData.rings);
      worldParts.vodno = buildVodno(world);
      worldParts.ready = true;
      applyLook();
    } catch (err) {
      console.error('Could not build the view outside the window', err);
    }
  }

  // Unit placement: hotel-local coordinates of the room's origin and which way it faces.
  const place = { x: 0, y: 0, sign: 1 };
  function placeRoom(unit) {
    const sign = unit?.side === 'N' ? -1 : 1;
    const bay = unit?.bay0 ?? 12;
    const box = LEVELS[unit?.level ?? 3].box;
    place.sign = sign;
    place.y = box.y0;
    if (sign > 0) {
      // South side: room x runs with the hotel's x, the window looks along +z.
      place.x = DIM.bayX0 + bay * DIM.bayWidth;
      world.rotation.y = 0;
      world.position.set(-place.x, -place.y, D - box.hd);
    } else {
      // North side: the room is turned half a circle.
      place.x = DIM.bayX0 + (bay + 1) * DIM.bayWidth;
      world.rotation.y = Math.PI;
      world.position.set(place.x, -place.y, D - box.hd);
    }
    world.updateMatrixWorld(true);
  }

  /** Where this room's window is on the map, and the compass bearing it looks along. */
  function windowGeo() {
    const box = LEVELS[level].box;
    const x = place.x + place.sign * (W / 2);
    const out = place.sign * (box.hd + 24);
    return { ...toLatLon(x, out), heading: (bearing(0, place.sign) + 360) % 360, height: place.y + EYE };
  }

  // ---- Lights ----------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(0xfff2e0, 0x4a3c30, 0.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
  sun.position.set(W / 2 + 4.5, 6.5, D + 7);
  sun.target.position.set(W / 2 - 0.4, 0, D - 3.2);
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 26 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const dusk = new THREE.DirectionalLight(0x7f95d8, 0.7);
  dusk.position.set(W / 2, 3, D + 6);
  dusk.target.position.set(W / 2, 0.5, D - 3);
  scene.add(dusk, dusk.target);

  const ceilingSpot = new THREE.SpotLight(0xffe2bd, 17, 7, 1.05, 0.85, 1.6);
  ceilingSpot.position.set(1.55, H - 0.04, 5.0);
  ceilingSpot.target.position.set(2.2, 0, 4.9);
  ceilingSpot.shadow.mapSize.set(1024, 1024);
  ceilingSpot.shadow.bias = -0.0006;
  ceilingSpot.shadow.normalBias = 0.03;
  scene.add(ceilingSpot, ceilingSpot.target);
  const point = (color, intensity, dist, x, y, z) => {
    const l = new THREE.PointLight(color, intensity, dist, 1.7);
    l.position.set(x, y, z);
    scene.add(l);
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
  const lampBase = lamps.map((l) => l.intensity);
  const STUDIO = new THREE.Color(0x10141f);
  const skyColor = new THREE.Color(0x0a1330);
  // The fire's own light on the room: warm, low, never quite still.
  const fireLight = new THREE.PointLight(0xff8a3c, 1.1, 4.2, 1.6);
  fireLight.position.set(0.55, 1.45, 4.6);
  scene.add(fireLight);
  let time = 'evening';
  let level = 3;
  let windowView = 'model'; // model | street
  let streetReady = false;
  const pov = { heading: null, pitch: null, fov: null };
  const fwd = new THREE.Vector3();

  function applyLook() {
    const night = time === 'evening';
    skyColor.set(night ? 0x0a1330 : 0x8fb8e6);
    sky.material.uniforms.uNight.value = night ? 1 : 0;
    worldScene.fog = night ? new THREE.Fog(0x39405f, 500, 9000) : new THREE.Fog(0xcbd9e8, 900, 16000);
    worldHemi.color.set(night ? 0x7f95d8 : 0xcfe0ff);
    worldHemi.groundColor.set(night ? 0x1a1e2c : 0x8a8478);
    worldHemi.intensity = night ? 0.5 : 1.9;
    worldSun.color.set(night ? 0xffb98c : 0xfff1dc);
    worldSun.intensity = night ? 0.3 : 2.4;
    // Low in the west at dusk, high in the south during the day (hotel-local directions).
    worldSun.position.set(...(night ? [-800, 300, 460] : [100, 800, 600]));
    if (worldParts.city) for (const w of worldParts.city.walls) w.emissiveIntensity = night ? 1.3 : 0.0;
    if (worldParts.vodno) worldParts.vodno.material.color.setRGB(...(night ? [0.2, 0.24, 0.4] : [0.72, 0.84, 0.92]));
    renderer.toneMappingExposure = night ? 0.98 : 0.95;
    sun.visible = !night;
    sun.castShadow = !night;
    dusk.visible = night;
    ceilingSpot.intensity = night ? 17 : 4;
    ceilingSpot.castShadow = night;
    hemi.intensity = night ? 0.42 : 1.05;
    hemi.color.set(night ? 0xfff0dc : 0xf4f7ff);
    scene.environmentIntensity = night ? 0.28 : 0.6;
    lamps.forEach((l, i) => { l.intensity = lampBase[i] * (night ? 1 : 0.35); });
    mat.pane.opacity = night ? 0.07 : 0.04;
    mat.sheer.opacity = night ? 0.5 : 0.62;
  }

  // ---- Camera rigs -----------------------------------------------------------------
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 5.5;
  controls.maxDistance = 17;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = 1.28;
  controls.target.set(W / 2, 0.9, D / 2);
  const ORBIT_HOME = new THREE.Vector3(-5.6, 8.6, 10.4);

  const walk = { x: 0.95, z: 0.55, yaw: 0, pitch: -0.06, target: null, stuck: 0 };
  const keys = new Set();
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.13, 0.17, 40),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.02;
  marker.renderOrder = 3;
  scene.add(marker);

  let mode = 'dollhouse';
  let tween = null;
  let running = false;
  let raf = 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lookTmp = new THREE.Vector3();

  function yawPitchTo(from, to) {
    const d = new THREE.Vector3().subVectors(to, from);
    return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
  }

  function free(x, z) {
    if (x < RADIUS || x > W - RADIUS || z < RADIUS || z > D - 0.3) return false;
    for (const [x0, x1, z0, z1] of BLOCKS) {
      if (x > x0 - RADIUS && x < x1 + RADIUS && z > z0 - RADIUS && z < z1 + RADIUS) return false;
    }
    return true;
  }

  function moveBy(dx, dz) {
    let moved = false;
    if (free(walk.x + dx, walk.z)) { walk.x += dx; moved = moved || Math.abs(dx) > 1e-5; }
    if (free(walk.x, walk.z + dz)) { walk.z += dz; moved = moved || Math.abs(dz) > 1e-5; }
    return moved;
  }

  function startTween(toPos, toLook, toFov, seconds, done) {
    const fromPos = camera.position.clone();
    const fromLook = camera.position.clone().add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(4));
    if (mode === 'dollhouse') fromLook.copy(controls.target);
    tween = { fromPos, toPos, fromLook, toLook, fromFov: camera.fov, toFov, t: 0, seconds: reducedMotion ? 0.001 : seconds, done };
  }

  function setMode(next, viewpointId = 'entrance') {
    if (next === mode && !tween) return;
    if (next === 'walk') {
      const vp = VIEWPOINTS.find((v) => v.id === viewpointId) || VIEWPOINTS[0];
      controls.enabled = false;
      const toPos = new THREE.Vector3(vp.pos[0], EYE, vp.pos[1]);
      const toLook = new THREE.Vector3(...vp.look);
      mode = 'transition';
      startTween(toPos, toLook, 68, 1.5, () => {
        walk.x = vp.pos[0];
        walk.z = vp.pos[1];
        Object.assign(walk, yawPitchTo(toPos, toLook));
        walk.target = null;
        mode = 'walk';
        hooks.onMode?.('walk');
      });
      hooks.onMode?.('walk');
    } else {
      controls.enabled = false;
      const toLook = new THREE.Vector3(W / 2, 0.9, D / 2);
      mode = 'transition';
      startTween(ORBIT_HOME.clone(), toLook, 40, 1.4, () => {
        controls.target.copy(toLook);
        controls.enabled = true;
        controls.update();
        mode = 'dollhouse';
      });
      hooks.onMode?.('dollhouse');
    }
  }

  function goTo(viewpointId) {
    const vp = VIEWPOINTS.find((v) => v.id === viewpointId);
    if (!vp) return;
    if (mode !== 'walk') {
      setMode('walk', viewpointId);
      return;
    }
    const toPos = new THREE.Vector3(vp.pos[0], EYE, vp.pos[1]);
    const toLook = new THREE.Vector3(...vp.look);
    mode = 'transition';
    startTween(toPos, toLook, 68, 1.1, () => {
      walk.x = vp.pos[0];
      walk.z = vp.pos[1];
      Object.assign(walk, yawPitchTo(toPos, toLook));
      walk.target = null;
      mode = 'walk';
    });
  }

  // ---- Walking input ---------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let drag = null;

  function floorPoint(ev) {
    const r = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const p = raycaster.ray.intersectPlane(floorPlane, new THREE.Vector3());
    if (!p || p.distanceTo(camera.position) > 12) return null;
    p.x = clamp(p.x, RADIUS + 0.02, W - RADIUS - 0.02);
    p.z = clamp(p.z, RADIUS + 0.02, D - 0.34);
    return p;
  }

  canvas.addEventListener('pointerdown', (ev) => {
    if (mode !== 'walk') return;
    canvas.setPointerCapture(ev.pointerId);
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, yaw: walk.yaw, pitch: walk.pitch, moved: false };
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (mode !== 'walk') return;
    if (drag && drag.id === ev.pointerId) {
      const dx = ev.clientX - drag.x;
      const dy = ev.clientY - drag.y;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) drag.moved = true;
      if (drag.moved) {
        walk.yaw = drag.yaw + dx * 0.0046;
        walk.pitch = clamp(drag.pitch + dy * 0.0046, -1.15, 1.15);
        walk.target = null;
      }
      return;
    }
    if (ev.pointerType === 'mouse') {
      const p = floorPoint(ev);
      if (p && free(p.x, p.z)) {
        marker.position.set(p.x, 0.02, p.z);
        marker.material.opacity = 0.55;
      } else marker.material.opacity = 0;
    }
  });
  const endDrag = (ev) => {
    if (!drag || drag.id !== ev.pointerId) return;
    const wasDrag = drag.moved;
    drag = null;
    if (mode !== 'walk' || wasDrag) return;
    const p = floorPoint(ev);
    if (p) {
      walk.target = p;
      walk.stuck = 0;
      marker.position.set(p.x, 0.02, p.z);
      marker.material.opacity = 0.9;
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { if (!walk.target) marker.material.opacity = 0; });

  const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  const onKey = (ev) => {
    if (!running || !MOVE_KEYS.includes(ev.code) || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.target instanceof HTMLElement && ev.target.closest('input, textarea, select')) return;
    if (ev.type === 'keydown') {
      if (mode === 'walk') {
        keys.add(ev.code);
        ev.preventDefault();
      }
    } else keys.delete(ev.code);
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', () => keys.clear());

  // ---- Frame -----------------------------------------------------------------------
  const clock = new THREE.Clock();

  function updateWalk(dt) {
    const turn = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
    if (turn) walk.yaw += turn * 1.9 * dt;
    const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const speed = 1.7 * dt;
    if (fwd || strafe) {
      walk.target = null;
      marker.material.opacity = 0;
      const sin = Math.sin(walk.yaw);
      const cos = Math.cos(walk.yaw);
      const len = Math.hypot(fwd, strafe);
      moveBy(((-sin * fwd + cos * strafe) / len) * speed, ((-cos * fwd - sin * strafe) / len) * speed);
    } else if (walk.target) {
      const dx = walk.target.x - walk.x;
      const dz = walk.target.z - walk.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.05) walk.target = null;
      else {
        const step = Math.min(dist, speed * 1.15);
        const moved = moveBy((dx / dist) * step, (dz / dist) * step);
        walk.stuck = moved ? 0 : walk.stuck + dt;
        if (walk.stuck > 0.25) walk.target = null;
      }
      if (!walk.target) marker.material.opacity = 0;
    } else if (marker.material.opacity > 0.56) marker.material.opacity -= dt;
    camera.position.set(walk.x, EYE, walk.z);
    camera.rotation.set(walk.pitch, walk.yaw, 0, 'YXZ');
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / tween.seconds);
      const k = smooth(tween.t);
      camera.position.lerpVectors(tween.fromPos, tween.toPos, k);
      lookTmp.lerpVectors(tween.fromLook, tween.toLook, k);
      camera.lookAt(lookTmp);
      camera.fov = tween.fromFov + (tween.toFov - tween.fromFov) * k;
      camera.updateProjectionMatrix();
      if (tween.t >= 1) {
        const done = tween.done;
        tween = null;
        done?.();
      }
    } else if (mode === 'walk') updateWalk(dt);
    else controls.update();

    // Hide whatever stands between the camera and the room.
    const c = camera.position;
    const inside = c.x > 0 && c.x < W && c.z > 0 && c.z < D && c.y < H;
    ceiling.visible = inside;
    walls.W.visible = c.x > 0;
    walls.E.visible = c.x < W;
    walls.N.visible = c.z > 0;
    walls.S.visible = c.z < D;
    walls.P1.visible = inside || c.x > BATH_X;
    walls.P2.visible = inside || c.z < BATH_Z;
    fire.uniforms.uTime.value = clock.elapsedTime;
    const tf = clock.elapsedTime;
    fireLight.intensity = (time === 'evening' ? 1.15 : 0.45) * (0.78 + 0.16 * Math.sin(tf * 9.1) + 0.1 * Math.sin(tf * 23.7 + 1.3));

    // Behind the glass: Google Street View (the page shows it through a transparent
    // canvas), the real surroundings in 3D, or the studio backdrop of the cutaway.
    const street = inside && windowView === 'street' && streetReady;
    if (street) {
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      camera.getWorldDirection(fwd);
      const heading = (bearing(fwd.x * place.sign, fwd.z * place.sign) + 360) % 360;
      const pitch = THREE.MathUtils.radToDeg(Math.asin(clamp(fwd.y, -1, 1)));
      const hfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect));
      if (heading !== pov.heading || pitch !== pov.pitch || hfov !== pov.fov) {
        Object.assign(pov, { heading, pitch, fov: hfov });
        hooks.onPov?.(heading, pitch, hfov);
      }
    } else if (inside && worldParts.ready) {
      renderer.setClearColor(skyColor, 1);
      renderer.clear();
      worldCam.position.copy(camera.position);
      worldCam.quaternion.copy(camera.quaternion);
      if (worldCam.fov !== camera.fov || worldCam.aspect !== camera.aspect) {
        worldCam.fov = camera.fov;
        worldCam.aspect = camera.aspect;
        worldCam.updateProjectionMatrix();
      }
      renderer.render(worldScene, worldCam);
      renderer.clearDepth();
    } else {
      renderer.setClearColor(inside ? skyColor : STUDIO, 1);
      renderer.clear();
    }
    renderer.render(scene, camera);
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);

  return {
    viewpoints: VIEWPOINTS,
    open(unit) {
      level = unit?.level ?? 3;
      placeRoom(unit);
      buildWorld();
      applyLook();
      resize();
      tween = null;
      mode = 'dollhouse';
      camera.fov = 40;
      camera.updateProjectionMatrix();
      camera.position.copy(ORBIT_HOME);
      controls.target.set(W / 2, 0.9, D / 2);
      controls.enabled = true;
      controls.update();
      keys.clear();
      marker.material.opacity = 0;
      if (!running) {
        running = true;
        clock.getDelta();
        raf = requestAnimationFrame(frame);
      }
      hooks.onMode?.('dollhouse');
    },
    close() {
      running = false;
      cancelAnimationFrame(raf);
      keys.clear();
    },
    setMode,
    goTo,
    setTime(next) {
      time = next === 'day' ? 'day' : 'evening';
      applyLook();
    },
    get time() {
      return time;
    },
    /** 'model' shows the 3D surroundings; 'street' leaves the glass clear for Street View. */
    setWindowView(next, ready = true) {
      windowView = next === 'street' ? 'street' : 'model';
      streetReady = ready;
      pov.heading = null;
    },
    windowGeo,
    get mode() {
      return mode;
    },
  };
}
