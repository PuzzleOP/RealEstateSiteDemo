// The outside view: the hotel at dusk among the real building footprints of Centar,
// with floors and rooms that can be picked directly on the facade.
import * as THREE from 'three';
import { SHADOW_SIZE, sizeRenderer } from './quality.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DIM, LEVELS, unitsForLevel } from './data.js';
import { satelliteGround } from './geo.js';
import { surface, boxUV, scaleUV } from './textures.js';

const VIOLET = 0xffe6bd; // warm light for the floor and room being pointed at
const BRASS = 0xd9b26a;
const FOV = 35;

const smooth = (t) => t * t * (3 - 2 * t);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Scroll keyframes: p, camera position, look-at target.
const KEYS = [
  { p: 0.0, pos: [-205, 58, 185], tgt: [-34, 30, -56] },
  { p: 0.3, pos: [-150, 34, 78], tgt: [-30, 13, 0] },
  { p: 0.42, pos: [-114, 5, 46], tgt: [-50, 4.5, 0] },
  { p: 0.8, pos: [-114, 27, 46], tgt: [-50, 25, 0] },
  { p: 1.0, pos: [-102, 46, 118], tgt: [-12, 19, -6] },
];
export const CLIMB = { from: 0.42, to: 0.8 };

function canvasTexture(w, h, draw, { srgb = true, repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// Small deterministic random so the city looks the same on every visit.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createExterior(canvas, site, callbacks = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcbb3a6, 420, 3400);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 9000);

  // Golden hour: the sun is low in the west-south-west, on the entrance front and the
  // long south facade, with the first room lights already on.
  scene.add(new THREE.HemisphereLight(0xb9cdf2, 0x80766c, 1.7));
  const sun = new THREE.DirectionalLight(0xffdcb8, 2.3);
  sun.position.set(-330, 150, 190);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 200, bottom: -200, near: 50, far: 900 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);
  const entranceGlow = new THREE.PointLight(0xffc98a, 90, 60, 1.6);
  entranceGlow.position.set(-64, 4, 0);
  scene.add(entranceGlow);

  buildSky(scene);
  const ground = buildGround(scene, callbacks.onAttribution);
  const city = buildCity(scene, site, ground.userData.rings);
  buildVodno(scene);
  const hotel = buildHotel(scene);

  // ---- Pickable floor bands --------------------------------------------------------
  const bands = LEVELS.map((lvl) => {
    const b = lvl.box;
    const pad = 0.25;
    const geo = new THREE.BoxGeometry(b.x1 - b.x0 + pad * 2, b.y1 - b.y0 - 0.06, b.hd * 2 + pad * 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: VIOLET, transparent: true, opacity: 0, depthWrite: false,
    }));
    mesh.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0);
    mesh.userData.level = lvl.id;
    mesh.renderOrder = 5;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0xfff7ec, transparent: true, opacity: 0 }),
    );
    mesh.add(edges);
    scene.add(mesh);
    return { mesh, edges, level: lvl.id, opacity: 0 };
  });

  // ---- Pickable rooms of the chosen level ------------------------------------------
  const unitGroup = new THREE.Group();
  scene.add(unitGroup);
  let unitMeshes = [];

  function buildUnits(level) {
    for (const m of unitMeshes) {
      m.geometry.dispose();
      m.material.dispose();
      m.children.forEach((c) => { c.geometry.dispose(); c.material.dispose(); });
    }
    unitGroup.clear();
    unitMeshes = [];
    if (level == null) return;
    const box = LEVELS[level].box;
    const h = box.y1 - box.y0;
    for (const u of unitsForLevel(level)) {
      const w = u.bays * DIM.bayWidth - 0.36;
      const geo = new THREE.PlaneGeometry(w, h - 0.36);
      const mat = new THREE.MeshBasicMaterial({
        color: u.isRoom ? VIOLET : 0x202725,
        transparent: true,
        opacity: u.isRoom ? 0.0 : 0.5,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      const sign = u.side === 'S' ? 1 : -1;
      mesh.position.set(
        DIM.bayX0 + (u.bay0 + u.bays / 2) * DIM.bayWidth,
        (box.y0 + box.y1) / 2,
        sign * (box.hd + 0.34),
      );
      if (sign < 0) mesh.rotation.y = Math.PI;
      mesh.renderOrder = 6;
      mesh.userData.unit = u;
      if (u.isRoom) {
        const line = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo),
          new THREE.LineBasicMaterial({ color: 0xfff7ec, transparent: true, opacity: 0.9 }),
        );
        mesh.add(line);
      }
      unitGroup.add(mesh);
      unitMeshes.push(mesh);
    }
  }

  // ---- State -----------------------------------------------------------------------
  const state = {
    mode: 'intro', // intro | floors | rooms
    progress: 0,
    level: null,
    side: 'S',
    hoverLevel: null,
    pinLevel: null, // a non-guest level whose details are open
    hoverUnit: null,
    selectedUnit: null,
    orbit: 0, // radians, drag offset in floors mode
    pan: 0, // metres, drag offset in rooms mode
    paused: false,
    visible: true,
  };

  const cam = {
    pos: new THREE.Vector3(...KEYS[0].pos),
    tgt: new THREE.Vector3(...KEYS[0].tgt),
    goalPos: new THREE.Vector3(...KEYS[0].pos),
    goalTgt: new THREE.Vector3(...KEYS[0].tgt),
  };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function introPose(p, outPos, outTgt) {
    let i = 0;
    while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++;
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const t = smooth(clamp((p - a.p) / (b.p - a.p), 0, 1));
    outPos.set(...a.pos).lerp(new THREE.Vector3(...b.pos), t);
    outTgt.set(...a.tgt).lerp(new THREE.Vector3(...b.tgt), t);
  }

  function horizontalFov() {
    return 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(FOV) / 2) * camera.aspect);
  }

  function roomsDistance() {
    return clamp(116 / (2 * Math.tan(horizontalFov() / 2)), 62, 150);
  }

  function panLimit() {
    const visible = 2 * roomsDistance() * Math.tan(horizontalFov() / 2);
    return Math.max(0, (112 - visible) / 2);
  }

  function updateGoal() {
    if (state.mode === 'rooms' && state.level != null) {
      const box = LEVELS[state.level].box;
      const sign = state.side === 'S' ? 1 : -1;
      const y = (box.y0 + box.y1) / 2;
      const wide = canvas.clientWidth > 900;
      const d = (box.x1 - box.x0 < 60 ? roomsDistance() * 0.55 : roomsDistance()) * (wide ? 1.3 : 1);
      // On wide screens the panel covers the left third, so slide the building to the right.
      const shift = wide ? 2 * d * Math.tan(horizontalFov() / 2) * 0.15 * sign : 0;
      const cx = clamp((box.x0 + box.x1) / 2 + state.pan, -52, 52) - shift;
      cam.goalPos.set(cx, y + d * 0.2, sign * (box.hd + d));
      cam.goalTgt.set(cx, y, sign * box.hd);
      return;
    }
    introPose(state.mode === 'intro' ? state.progress : 1, cam.goalPos, cam.goalTgt);
    if (state.mode !== 'intro' || state.progress > 0.9) {
      // Pull back on narrow screens so the whole building stays in frame.
      const pull = clamp(1.55 / camera.aspect, 1, 2.7);
      const k = state.mode === 'intro' ? smooth(clamp((state.progress - 0.9) / 0.1, 0, 1)) : 1;
      const off = cam.goalPos.clone().sub(cam.goalTgt).multiplyScalar(1 + (pull - 1) * k);
      if (state.mode === 'floors') off.applyAxisAngle(new THREE.Vector3(0, 1, 0), state.orbit);
      cam.goalPos.copy(cam.goalTgt).add(off);
    }
  }

  // ---- Pointer picking -------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down = null;

  function pick(ev) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (state.mode === 'floors' || state.mode === 'intro') {
      const hit = raycaster.intersectObjects(bands.map((b) => b.mesh), false)[0];
      return hit ? { level: hit.object.userData.level } : null;
    }
    if (state.mode === 'rooms') {
      const hit = raycaster.intersectObjects(unitMeshes, false)[0];
      if (hit) {
        const u = hit.object.userData.unit;
        const sign = u.side === 'S' ? 1 : -1;
        // Ignore the far facade seen through the scene.
        if ((camera.position.z - sign * DIM.halfDepth) * sign > 0) return { unit: u };
      }
    }
    return null;
  }

  function setHover(hit, ev) {
    const lvl = hit && hit.level != null ? hit.level : null;
    const unit = hit && hit.unit ? hit.unit : null;
    if (lvl !== state.hoverLevel) {
      state.hoverLevel = lvl;
      callbacks.onHoverLevel?.(lvl, ev);
    } else if (lvl != null) callbacks.onHoverLevel?.(lvl, ev);
    if (unit !== state.hoverUnit) {
      state.hoverUnit = unit;
      callbacks.onHoverUnit?.(unit, ev);
    } else if (unit) callbacks.onHoverUnit?.(unit, ev);
    canvas.style.cursor = lvl != null || (unit && unit.isRoom) ? 'pointer' : state.mode === 'intro' ? '' : 'grab';
  }

  canvas.addEventListener('pointermove', (ev) => {
    // During the scroll-driven approach a floor can be pointed at and clicked, not dragged.
    if (state.mode !== 'intro' && down && down.id === ev.pointerId) {
      const dx = ev.clientX - down.x;
      if (Math.abs(dx) > 6 || Math.abs(ev.clientY - down.y) > 6) down.dragged = true;
      if (down.dragged) {
        if (state.mode === 'floors') state.orbit = clamp(down.orbit - dx * 0.006, -1.9, 1.15);
        else state.pan = clamp(down.pan - dx * 0.16, -panLimit(), panLimit());
        setHover(null, ev);
        return;
      }
    }
    if (ev.pointerType !== 'touch') setHover(pick(ev), ev);
  });
  canvas.addEventListener('pointerdown', (ev) => {
    down = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, orbit: state.orbit, pan: state.pan, dragged: false };
  });
  window.addEventListener('pointerup', (ev) => {
    if (!down || down.id !== ev.pointerId) return;
    const wasDrag = down.dragged;
    down = null;
    if (wasDrag || ev.target !== canvas) return;
    const hit = pick(ev);
    if (hit && hit.level != null) callbacks.onSelectLevel?.(hit.level);
    else if (hit && hit.unit && hit.unit.isRoom) callbacks.onSelectUnit?.(hit.unit);
  });
  window.addEventListener('pointercancel', (ev) => {
    if (down && down.id === ev.pointerId) down = null;
  });
  canvas.addEventListener('pointerleave', () => setHover(null, null));

  // ---- Labels projected onto the page ------------------------------------------------
  const labels = [];
  const tmp = new THREE.Vector3();

  function updateLabels() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    for (const l of labels) {
      tmp.copy(l.pos).project(camera);
      const show = l.when(state) && tmp.z < 1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05;
      l.el.style.opacity = show ? 1 : 0;
      if (show) l.el.style.transform = `translate(-50%, -100%) translate(${((tmp.x + 1) / 2) * w}px, ${((1 - tmp.y) / 2) * h}px)`;
    }
  }

  // ---- Frame loop --------------------------------------------------------------------
  const clock = new THREE.Clock();
  let raf = 0;

  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    updateGoal();
    const ease = reducedMotion ? 1 : 1 - Math.exp(-dt * (state.mode === 'intro' ? 9 : 4.2));
    cam.pos.lerp(cam.goalPos, ease);
    cam.tgt.lerp(cam.goalTgt, ease);
    camera.position.copy(cam.pos);
    camera.lookAt(cam.tgt);

    for (const b of bands) {
      let want = 0;
      if (state.mode === 'floors') want = b.level === state.hoverLevel ? 0.34 : b.level === state.pinLevel ? 0.24 : 0;
      else if (state.mode === 'rooms') want = b.level === state.level ? 0.1 : 0;
      else if (state.mode === 'intro') want = b.level === state.hoverLevel ? 0.34 : state.introLevel === b.level ? 0.2 : 0;
      b.opacity += (want - b.opacity) * Math.min(1, dt * 10);
      b.mesh.material.opacity = b.opacity;
      b.edges.material.opacity = Math.min(1, b.opacity * 3.2);
      b.mesh.visible = b.opacity > 0.004 || state.mode !== 'rooms';
    }
    for (const m of unitMeshes) {
      const u = m.userData.unit;
      if (!u.isRoom) continue;
      const selected = state.selectedUnit && state.selectedUnit.id === u.id;
      const hovered = state.hoverUnit && state.hoverUnit.id === u.id;
      const want = selected ? 0.62 : hovered ? 0.42 : 0.06;
      m.material.color.setHex(selected ? BRASS : VIOLET);
      m.material.opacity += (want - m.material.opacity) * Math.min(1, dt * 12);
    }
    // While rooms are being picked the neighbours fade back so nothing hides the facade.
    const cityWant = state.mode === 'rooms' ? 0.14 : 1;
    const cm = city.walls[0];
    if (Math.abs(cm.opacity - cityWant) > 0.002) {
      let opacity = cm.opacity + (cityWant - cm.opacity) * Math.min(1, dt * 5);
      if (Math.abs(opacity - cityWant) <= 0.002) opacity = cityWant;
      const faded = opacity < 0.999;
      for (const w of city.walls) {
        w.opacity = opacity;
        if (w.transparent !== faded) {
          w.transparent = faded;
          w.depthWrite = !faded;
          w.needsUpdate = true;
        }
      }
      for (const t of city.trees) {
        if (t.transparent !== faded) {
          t.transparent = faded;
          t.needsUpdate = true;
        }
        t.opacity = opacity;
      }
    }
    hotel.update(dt, state);
    renderer.render(scene, camera);
    updateLabels();
  }

  function run() {
    const should = state.visible && !state.paused;
    if (should && !raf) {
      clock.getDelta();
      raf = requestAnimationFrame(frame);
    } else if (!should && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    sizeRenderer(renderer, w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    state.pan = clamp(state.pan, -panLimit(), panLimit());
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  new IntersectionObserver(([e]) => {
    state.visible = e.isIntersecting;
    run();
  }).observe(canvas);
  run();

  return {
    setProgress(p) {
      state.progress = clamp(p, 0, 1);
    },
    setIntroLevel(level) {
      state.introLevel = level;
    },
    setMode(mode) {
      if (state.mode === mode) return;
      state.mode = mode;
      state.hoverLevel = null;
      state.hoverUnit = null;
      if (mode !== 'floors') state.pinLevel = null;
      if (mode !== 'rooms') {
        state.level = null;
        state.selectedUnit = null;
        buildUnits(null);
      }
      canvas.style.cursor = mode === 'intro' ? '' : 'grab';
    },
    selectLevel(level, side = 'S') {
      state.mode = 'rooms';
      state.level = level;
      state.side = side;
      state.pan = 0;
      state.selectedUnit = null;
      state.hoverUnit = null;
      buildUnits(level);
    },
    setSide(side) {
      state.side = side;
      state.pan = 0;
    },
    setHoverUnit(unit) {
      state.hoverUnit = unit;
    },
    setHoverLevel(level) {
      state.hoverLevel = level;
    },
    setPinnedLevel(level) {
      state.pinLevel = level;
    },
    selectUnit(unit) {
      state.selectedUnit = unit;
      if (unit) {
        if (unit.side !== state.side) state.side = unit.side;
        const x = DIM.bayX0 + (unit.bay0 + unit.bays / 2) * DIM.bayWidth;
        const box = LEVELS[unit.level].box;
        state.pan = clamp(x - (box.x0 + box.x1) / 2, -panLimit(), panLimit());
      }
    },
    addLabel(el, position, when) {
      labels.push({ el, pos: new THREE.Vector3(...position), when });
    },
    setPaused(paused) {
      state.paused = paused;
      run();
    },
    get mode() {
      return state.mode;
    },
  };
}

// ---------------------------------------------------------------------------------------

function buildSky(scene) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
        return v;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 top = vec3(0.115, 0.235, 0.520);
        vec3 mid = vec3(0.330, 0.500, 0.760);
        vec3 low = vec3(0.905, 0.730, 0.620);
        vec3 ember = vec3(1.000, 0.640, 0.330);
        vec3 col = mix(low, mid, smoothstep(0.0, 0.2, h));
        col = mix(col, top, smoothstep(0.16, 0.8, h));
        vec3 sunDir = normalize(vec3(-0.80, 0.30, 0.46));
        float s = max(dot(d, sunDir), 0.0);
        float west = max(dot(normalize(d.xz + vec2(1e-5)), normalize(sunDir.xz)), 0.0);
        col = mix(col, ember, smoothstep(0.34, -0.02, h) * pow(west, 2.0) * 0.8);
        col += vec3(1.0, 0.78, 0.5) * (pow(s, 28.0) * 0.5 + pow(s, 600.0) * 2.5);
        // High streaks of cloud, lit from underneath by the low sun.
        if (h > 0.02) {
          vec2 p = d.xz / (h + 0.12);
          float c = smoothstep(0.52, 0.86, fbm(p * vec2(0.9, 2.3) + 3.1));
          vec3 lit = mix(vec3(0.96, 0.82, 0.76), vec3(1.0, 0.66, 0.42), pow(west, 1.5));
          col = mix(col, lit, c * smoothstep(0.02, 0.2, h) * 0.75);
        }
        col = mix(col, low, smoothstep(0.0, -0.08, h));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 16), mat);
  sky.renderOrder = -10;
  scene.add(sky);
}

function buildGround(scene, onAttribution) {
  // A plain base far out, then satellite imagery in three rings of rising detail.
  const base = new THREE.Mesh(
    new THREE.CircleGeometry(7000, 64),
    new THREE.MeshStandardMaterial({ color: 0x6f7568, roughness: 1 }),
  );
  base.rotation.x = -Math.PI / 2;
  base.position.y = -0.4;
  scene.add(base);
  const ground = satelliteGround({
    material: (map) => new THREE.MeshStandardMaterial({ map, roughness: 1, color: new THREE.Color(1.5, 1.5, 1.5) }),
    onAttribution,
  });
  scene.add(ground);
  return ground;
}

// Photographs of whole building fronts for the neighbours (ambientCG, CC0). Each repeat of a
// photograph holds `cols` window bays and `rows` storeys; (u0, v0) is a point on a pier and a
// floor line, so walls begin and end between windows. `bay` and `floor` are the real sizes in
// metres one bay and one storey are fitted to. The photographs are of dark brick and
// concrete; `sat` (how much of their own colour is kept) and `gain` turn them into the pale
// render of Skopje's blocks, which each building then tints.
const FACADES = [
  { name: 'facade_a', cols: 6, rows: 6, u0: 0.078, v0: 0.099, bay: 3.1, floor: 3.0, sat: 0.3, gain: 2.3, tall: false },
  { name: 'facade_b', cols: 6, rows: 6, u0: 0.078, v0: 0.105, bay: 3.3, floor: 3.0, sat: 0.6, gain: 2.3, tall: false },
  { name: 'facade_c', cols: 6, rows: 6, u0: 0.078, v0: 0.099, bay: 3.1, floor: 3.0, sat: 0.3, gain: 2.2, tall: false },
  { name: 'facade_d', cols: 12, rows: 12, u0: 0, v0: 0.02, bay: 2.9, floor: 3.0, sat: 0.35, gain: 3.6, tall: true },
  { name: 'facade_e', cols: 8, rows: 12, u0: 0, v0: 0.03, bay: 4.2, floor: 3.0, sat: 0.6, gain: 3.8, tall: true },
  { name: 'facade_f', cols: 12, rows: 12, u0: 0, v0: 0.026, bay: 2.9, floor: 3.0, sat: 0.5, gain: 3.4, tall: true },
];

/** Keeps only part of a photograph's own colour, so the building's tint decides the rest. */
function soften(material, sat) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, ${sat.toFixed(2)});`,
    );
  };
  material.customProgramCacheKey = () => `soften-${sat}`;
  return material;
}

function sliceGeometry(geo, start, count) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = geo.attributes[name];
    out.setAttribute(name, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize));
  }
  return out;
}

/**
 * Walls of one footprint, fitted with a facade photograph: every straight stretch of wall
 * gets a whole number of bays and the height a whole number of storeys, so no window is cut
 * at a corner or at the roof. Appends to `out` = { position, normal, uv, color }.
 */
function addWalls(out, ring, h, facade, tint, rand) {
  const n = ring.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % n];
    area += x0 * z1 - x1 * z0;
  }
  const out0 = area > 0 ? 1 : -1; // which side of an edge is outdoors
  const dir = (i) => {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % n];
    const l = Math.hypot(x1 - x0, z1 - z0) || 1;
    return [(x1 - x0) / l, (z1 - z0) / l, l];
  };
  const dirs = ring.map((_, i) => dir(i));
  // A corner is where the wall turns by more than about 25 degrees.
  const corner = (i) => {
    const a = dirs[(i + n - 1) % n];
    const b = dirs[i];
    return a[0] * b[0] + a[1] * b[1] < 0.9;
  };
  let start = 0;
  while (start < n && !corner(start)) start++;
  start %= n;

  const storeys = Math.max(1, Math.round(h / facade.floor));
  const vTop = facade.v0 + storeys / facade.rows;
  const vLift = Math.floor(rand() * facade.rows) / facade.rows;

  let i = 0;
  while (i < n) {
    // One stretch of wall: edges from this corner to the next.
    let j = i;
    let length = 0;
    do {
      length += dirs[(start + j) % n][2];
      j++;
    } while (j < n && !corner((start + j) % n));
    let bays = Math.round(length / facade.bay);
    // A sliver narrower than half a bay shows a piece of pier and wall, not a squeezed window.
    const sliver = length < facade.bay * 0.5;
    if (sliver) bays = length / facade.bay;
    else bays = Math.max(1, bays);
    const uStart = facade.u0 + (sliver ? -bays / 2 : Math.floor(rand() * facade.cols)) / facade.cols;
    let run = 0;
    for (let k = i; k < j; k++) {
      const e = (start + k) % n;
      const [ax, az] = ring[e];
      const [bx, bz] = ring[(e + 1) % n];
      const [dx, dz, l] = dirs[e];
      const nx = dz * out0;
      const nz = -dx * out0;
      const ua = uStart + ((run / length) * bays) / facade.cols;
      run += l;
      const ub = uStart + ((run / length) * bays) / facade.cols;
      // Two triangles, wound so the front faces outdoors.
      const quad = out0 > 0
        ? [[ax, 0, az, ua, 0], [bx, h, bz, ub, 1], [bx, 0, bz, ub, 0], [ax, 0, az, ua, 0], [ax, h, az, ua, 1], [bx, h, bz, ub, 1]]
        : [[ax, 0, az, ua, 0], [bx, 0, bz, ub, 0], [bx, h, bz, ub, 1], [ax, 0, az, ua, 0], [bx, h, bz, ub, 1], [ax, h, az, ua, 1]];
      for (const [x, y, z, u, t] of quad) {
        out.position.push(x, y, z);
        out.normal.push(nx, 0, nz);
        out.uv.push(u, vLift + (t ? vTop : facade.v0));
        out.color.push(tint.r, tint.g, tint.b);
      }
    }
    i = j;
  }
}

export function buildCity(scene, site, rings) {
  const rand = rng(21);
  const walls = FACADES.map(() => ({ position: [], normal: [], uv: [], color: [] }));
  const roofGeos = rings.map(() => []);
  const deckGeos = [];
  const tint = new THREE.Color();
  // Warm and cool plaster tones; the photograph supplies the detail.
  const RENDER = [0xf2eadb, 0xe6dfd3, 0xf4ecdc, 0xe2d4c0, 0xecdfc8, 0xe0d6cc, 0xd8c9b6, 0xeee6de, 0xe9d3ba, 0xdfe3e6];
  const low = FACADES.map((f, i) => i).filter((i) => !FACADES[i].tall);
  const tall = FACADES.map((f, i) => i).filter((i) => FACADES[i].tall);
  const inside = (u, v) => u > 0.01 && u < 0.99 && v > 0.01 && v < 0.99;
  const FINE = rings.length - 1;

  for (const b of site.buildings) {
    if (b.role === 'hotel' || b.role === 'subject') continue;
    const ring = b.pts.slice(0, -1);
    if (ring.length < 3) continue;
    const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    const full = new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false });
    full.rotateX(-Math.PI / 2);
    const geo = full.index ? full.toNonIndexed() : full;
    const caps = full.groups[0];
    const sides = full.groups[1];

    // Roofs wear the satellite photograph of themselves, from the finest ring that reaches them.
    const roof = sliceGeometry(geo, caps.start, caps.count);
    const rp = roof.attributes.position;
    let src = 1;
    for (let r = FINE; r > 1; r--) {
      if (inside(...rings[r].uvAt(rp.getX(0), rp.getZ(0)))) {
        src = r;
        break;
      }
    }
    for (let i = 0; i < rp.count; i++) {
      const [u, v] = rings[src].uvAt(rp.getX(i), rp.getZ(i));
      roof.attributes.uv.setXY(i, u, v);
    }
    if (b.role === 'deck') {
      deckGeos.push({ src, geos: [roof, sliceGeometry(geo, sides.start, sides.count)] });
      full.dispose();
      continue;
    }
    roofGeos[src].push(roof);

    const pool = b.h >= 22 ? tall : low;
    const which = b.role === 'mall' ? 1 : pool[Math.floor(rand() * pool.length)];
    const facade = FACADES[which];
    if (b.role === 'mall') tint.setHex(0xe4e6ea);
    else tint.setHex(RENDER[Math.floor(rand() * RENDER.length)]);
    tint.multiplyScalar(facade.gain * (0.86 + rand() * 0.14));
    addWalls(walls[which], ring, b.h, facade, tint, rand);
    full.dispose();
  }

  const wallMaterials = [];
  walls.forEach((w, i) => {
    if (!w.position.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(w.position, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(w.normal, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(w.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(w.color, 3));
    const material = soften(new THREE.MeshStandardMaterial({
      vertexColors: true,
      ...surface(FACADES[i].name, { emit: true }),
      roughness: 1,
      emissive: 0xffffff,
      emissiveIntensity: 0.55,
    }), FACADES[i].sat);
    wallMaterials.push(material);
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  });

  const roofMaterials = [];
  roofGeos.forEach((geos, i) => {
    if (!geos.length) return;
    const m = new THREE.MeshStandardMaterial({ map: rings[i].map, roughness: 1, color: new THREE.Color(1.35, 1.35, 1.35) });
    roofMaterials.push(m);
    const mesh = new THREE.Mesh(mergeGeometries(geos), m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  });

  for (const d of deckGeos) {
    const deck = new THREE.Mesh(
      mergeGeometries(d.geos),
      new THREE.MeshStandardMaterial({ map: rings[d.src].map, roughness: 1, color: new THREE.Color(1.4, 1.4, 1.4) }),
    );
    deck.receiveShadow = true;
    scene.add(deck);
  }

  // Street trees: the site's own list, or those along Zeleznicka and around the hotel forecourt.
  const treeRand = rng(5);
  const spots = [];
  if (site.trees) spots.push(...site.trees);
  else {
    for (let x = -40; x <= 110; x += 13) spots.push([x + treeRand() * 3, 22 + treeRand() * 2]);
    for (let a = 1.95; a < 2.95; a += 0.3) spots.push([-76 - Math.sin(a) * 22, Math.cos(a) * 25]);
  }
  const crown = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: 0x4f7a3c, roughness: 1, flatShading: true }),
    spots.length,
  );
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.16, 0.22, 1, 6),
    new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 1 }),
    spots.length,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  spots.forEach(([x, z], i) => {
    const s = 1.5 + treeRand() * 0.8;
    m.compose(new THREE.Vector3(x, 2.6 + s, z), q, new THREE.Vector3(s, s * 1.15, s));
    crown.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(x, 1.5, z), q, new THREE.Vector3(1, 3.0, 1));
    trunk.setMatrixAt(i, m);
  });
  crown.castShadow = true;
  scene.add(crown, trunk);
  return { walls: wallMaterials, trees: [crown.material, trunk.material, ...roofMaterials] };
}

// Vodno, drawn where it really stands: the Millennium Cross is about 3.9 km from the hotel,
// almost straight out from the long south facade, some 820 m above the city.
export function buildVodno(scene, at = [-650, 3900]) {
  const tex = canvasTexture(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const ridge = (t) => {
      const main = Math.exp(-Math.pow((t - 0.52) / 0.3, 2)) * 0.8;
      const shoulder = Math.exp(-Math.pow((t - 0.2) / 0.16, 2)) * 0.34;
      const east = Math.exp(-Math.pow((t - 0.86) / 0.14, 2)) * 0.3;
      return main + shoulder + east + Math.sin(t * 37) * 0.012 + Math.sin(t * 91) * 0.006;
    };
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x++) g.lineTo(x, h - ridge(x / w) * h * 0.92 - 4);
    g.lineTo(w, h);
    g.closePath();
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#5d6f7c');
    grad.addColorStop(0.55, '#7f8d93');
    grad.addColorStop(1, '#b3a79f');
    g.fillStyle = grad;
    g.fill();
    // The cross on the summit, lit at night.
    const cx = w * 0.52;
    const cy = h - ridge(0.52) * h * 0.92 - 4;
    g.fillStyle = '#fff6e6';
    g.fillRect(cx - 1, cy - 15, 2.4, 15);
    g.fillRect(cx - 5, cy - 11, 10.4, 2.2);
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(8600, 900),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }),
  );
  mesh.position.set(at[0], 448, at[1]);
  mesh.rotation.y = Math.atan2(-at[0], -at[1]); // face the middle of the model
  mesh.renderOrder = -5;
  scene.add(mesh);
  return mesh;
}

function buildHotel(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // Limestone cladding in courses, a darker cut of the same stone for the base and
  // cornices, granite for the plinth, gravel for the flat roofs.
  const textured = (name, tile, props) => {
    const m = new THREE.MeshStandardMaterial({ ...surface(name), ...props });
    m.userData.tile = tile;
    return m;
  };
  const stone = textured('stone', 5.6, { color: new THREE.Color(1.1, 1.16, 1.3), roughness: 1, normalScale: new THREE.Vector2(1.6, 1.6) });
  const stoneDark = textured('stone', 5.6, { color: new THREE.Color(0.9, 0.95, 1.07), roughness: 1, normalScale: new THREE.Vector2(1.6, 1.6) });
  const plinth = textured('plinth', 2.4, { color: 0xb8b2aa, roughness: 1 });
  const bronze = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 0.5, metalness: 0.4 });
  const ledge = new THREE.MeshBasicMaterial({ color: 0xffdfae });
  const roofMat = textured('roof', 3, { color: 0xb4bcc8, roughness: 1 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe9e6de, roughness: 0.9 });

  const box = (x0, x1, y0, y1, z0, z1, mat) => {
    const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    if (mat.userData.tile) boxUV(geo, x1 - x0, y1 - y0, z1 - z0, mat.userData.tile);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  const L = DIM.halfLength;
  const D = DIM.halfDepth;
  const G = DIM.groundHeight;
  const top4 = LEVELS[4].box.y1; // 19.1
  const top5 = LEVELS[5].box.y1; // 22.9
  const top6 = LEVELS[6].box.y1; // 27.4

  // Main bar: lobby level and four guest floors.
  box(-L, L, 0, G, -D, D, stoneDark);
  box(-L - 0.12, L + 0.12, 0, 0.7, -D - 0.12, D + 0.12, plinth);
  box(-L, L, G, top4, -D, D, stone);
  box(-L - 0.2, L + 0.2, top4, top4 + 0.5, -D - 0.2, D + 0.2, stoneDark);
  box(-L + 1, L - 1, top4 + 0.5, top4 + 0.7, -D + 1, D - 1, roofMat);
  box(-L - 0.3, L + 0.3, G - 0.18, G + 0.18, -D - 0.3, D + 0.3, stoneDark);
  // Light lines along the cornices, as on the real building.
  box(-L - 0.32, L + 0.32, top4 - 0.08, top4 + 0.02, -D - 0.32, D + 0.32, ledge);

  // Entrance front (west): the centre steps forward and carries two taller levels.
  box(-L - 1.5, -L, 0, top4, -9, 9, stone);
  box(LEVELS[5].box.x0, LEVELS[5].box.x1, top4, top5, -12.5, 12.5, stone);
  box(LEVELS[5].box.x0 - 0.3, LEVELS[5].box.x1 + 0.3, top5 - 0.1, top5 + 0.3, -12.8, 12.8, stoneDark);
  box(LEVELS[5].box.x0 - 0.32, LEVELS[5].box.x1 + 0.32, top5 - 0.16, top5 - 0.08, -12.82, 12.82, ledge);
  box(LEVELS[6].box.x0, LEVELS[6].box.x1, top5, top6, -10, 10, stone);
  // The square roof over the Sky Lounge.
  box(LEVELS[6].box.x0 - 1.4, LEVELS[6].box.x1 + 1.4, top6, top6 + 0.55, -11.4, 11.4, stoneDark);
  box(LEVELS[6].box.x0 - 1.42, LEVELS[6].box.x1 + 1.42, top6 - 0.08, top6, -11.42, 11.42, ledge);
  // East end: the white square roof above the conference centre.
  box(L - 27, L - 1, top4 + 0.7, top4 + 1.5, -D + 1.5, D - 1.5, white);
  // Rooftop plant on the middle of the bar.
  box(-8, 20, top4 + 0.7, top4 + 2.6, -6, 6, roofMat);

  // Entrance canopy, lobby glazing and the name above the door.
  box(-L - 9, -L - 1.5, G - 0.75, G - 0.2, -11.5, 11.5, bronze);
  const lobbyGlow = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const lobby = new THREE.Mesh(new THREE.PlaneGeometry(17, G - 1.4), lobbyGlow);
  lobby.position.set(-L - 1.53, (G - 1.0) / 2 + 0.1, 0);
  lobby.rotation.y = -Math.PI / 2;
  group.add(lobby);
  for (let z = -8.5; z <= 8.5; z += 2.125) {
    box(-L - 1.6, -L - 1.5, 0, G - 0.75, z - 0.09, z + 0.09, bronze);
  }
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(21, 1.5),
    new THREE.MeshBasicMaterial({
      transparent: true,
      map: canvasTexture(2048, 146, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = '#fff3da';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '400 104px Marcellus, "Times New Roman", serif';
        const text = 'LIMAK SKOPJE LUXURY HOTEL';
        // Manual letter-spacing for the carved-sign look.
        const gap = 14;
        const widths = [...text].map((ch) => g.measureText(ch).width + gap);
        let x = (w - widths.reduce((a, b) => a + b, 0)) / 2;
        g.textAlign = 'left';
        [...text].forEach((ch, i) => { g.fillText(ch, x, h / 2 + 4); x += widths[i]; });
      }),
    }),
  );
  sign.position.set(-L - 9.05, G + 0.75, 0);
  sign.rotation.y = -Math.PI / 2;
  group.add(sign);

  // Violet light panels on the wings of the entrance front.
  const violet = new THREE.MeshBasicMaterial({ color: 0x9b78ff });
  for (const z of [-12, 12]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(2.6, top4 - G - 2.2), violet);
    p.position.set(-L - 0.03, (G + top4) / 2, z);
    p.rotation.y = -Math.PI / 2;
    group.add(p);
  }

  // Forecourt with the round drive and fountain.
  const paving = new THREE.Mesh(
    scaleUV(new THREE.CircleGeometry(21, 48), 42, 42, 3),
    new THREE.MeshStandardMaterial({ ...surface('paving'), color: 0xc9c4bc, roughness: 1 }),
  );
  paving.rotation.x = -Math.PI / 2;
  paving.position.set(-L - 23, 0.1, 0);
  paving.receiveShadow = true;
  group.add(paving);
  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(6.5, 6.8, 0.5, 40),
    new THREE.MeshStandardMaterial({ color: 0x55803f, roughness: 1 }),
  );
  island.position.set(-L - 23, 0.3, 0);
  group.add(island);
  const fountain = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.3, 32), new THREE.MeshBasicMaterial({ color: 0x6f95c4 }));
  fountain.position.set(-L - 23, 0.7, 0);
  group.add(fountain);

  // ---- Windows (instanced so each can be lit on its own) ---------------------------
  const wins = [];
  const rand = rng(3);
  const addWin = (pos, rotY, w, h, level) => wins.push({ pos, rotY, w, h, level, lit: rand() < 0.56, tone: rand() });
  for (let level = 1; level <= 4; level++) {
    const y = LEVELS[level].box.y0 + 1.75;
    for (let b = 0; b < DIM.bays; b++) {
      const x = DIM.bayX0 + (b + 0.5) * DIM.bayWidth;
      addWin([x, y, D + 0.03], 0, 1.9, 2.15, level);
      addWin([x, y, -D - 0.03], Math.PI, 1.9, 2.15, level);
    }
    for (const z of [-6.75, -2.25, 2.25, 6.75]) addWin([-L - 1.53, y, z], -Math.PI / 2, 1.9, 2.15, level);
    for (const z of [-9, -4.5, 0, 4.5, 9]) addWin([L + 0.03, y, z], Math.PI / 2, 1.9, 2.15, level);
  }
  {
    const b5 = LEVELS[5].box;
    const y = b5.y0 + 1.95;
    for (let b = 0; b < 9; b++) {
      const x = DIM.bayX0 + (b + 0.5) * DIM.bayWidth;
      addWin([x, y, b5.hd + 0.03], 0, 2.0, 2.9, 5);
      addWin([x, y, -b5.hd - 0.03], Math.PI, 2.0, 2.9, 5);
    }
    for (const z of [-6.75, -2.25, 2.25, 6.75]) addWin([b5.x0 - 0.03, y, z], -Math.PI / 2, 2.0, 2.9, 5);
    const b6 = LEVELS[6].box;
    const y6 = b6.y0 + 2.2;
    for (let x = b6.x0 + 2.4; x < b6.x1 - 1; x += 3.6) {
      addWin([x, y6, b6.hd + 0.03], 0, 2.9, 3.5, 6);
      addWin([x, y6, -b6.hd - 0.03], Math.PI, 2.9, 3.5, 6);
    }
    for (const z of [-6.75, -2.25, 2.25, 6.75]) addWin([b6.x0 - 0.03, y6, z], -Math.PI / 2, 2.6, 3.5, 6);
  }
  // Ground-floor glazing along both long sides.
  for (let b = 0; b < DIM.bays; b++) {
    const x = DIM.bayX0 + (b + 0.5) * DIM.bayWidth;
    addWin([x, 2.5, D + 0.03], 0, 3.0, 3.6, 0);
    addWin([x, 2.5, -D - 0.03], Math.PI, 3.0, 3.6, 0);
  }

  const plane = new THREE.PlaneGeometry(1, 1);
  // Each pane carries a mullion and drawn-back curtains; the instance colour lights it.
  const paneTex = canvasTexture(128, 160, (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    const fold = g.createLinearGradient(0, 0, w, 0);
    fold.addColorStop(0, 'rgba(60,44,34,0.78)');
    fold.addColorStop(0.16, 'rgba(60,44,34,0.5)');
    fold.addColorStop(0.24, 'rgba(60,44,34,0)');
    fold.addColorStop(0.76, 'rgba(60,44,34,0)');
    fold.addColorStop(0.84, 'rgba(60,44,34,0.5)');
    fold.addColorStop(1, 'rgba(60,44,34,0.78)');
    g.fillStyle = fold;
    g.fillRect(0, 0, w, h);
    const fall = g.createLinearGradient(0, 0, 0, h);
    fall.addColorStop(0, 'rgba(0,0,0,0.28)');
    fall.addColorStop(0.3, 'rgba(0,0,0,0)');
    fall.addColorStop(1, 'rgba(0,0,0,0.2)');
    g.fillStyle = fall;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(24,20,18,0.9)';
    g.fillRect(w / 2 - 1.5, 0, 3, h);
    g.fillRect(0, h * 0.2 - 1, w, 2.5);
  });
  const glass = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ color: 0xffffff, map: paneTex }), wins.length);
  const frames = new THREE.InstancedMesh(plane, bronze, wins.length);
  const mtx = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const LIT = [0xf2c88e, 0xeab676, 0xf6d8ae];
  const DARK = 0x5d7396; // glass holding the evening sky
  const paint = (i, boost) => {
    const w = wins[i];
    const lit = w.lit || boost;
    col.setHex(lit ? LIT[Math.floor(w.tone * 3)] : DARK);
    if (lit && !boost) col.multiplyScalar(0.72 + w.tone * 0.28);
    if (w.level === 6) col.setHex(0xe9ab62);
    glass.setColorAt(i, col);
  };
  wins.forEach((w, i) => {
    quat.setFromAxisAngle(up, w.rotY);
    const p = new THREE.Vector3(...w.pos);
    mtx.compose(p, quat, new THREE.Vector3(w.w, w.h, 1));
    glass.setMatrixAt(i, mtx);
    const back = new THREE.Vector3(0, 0, -0.015).applyQuaternion(quat);
    mtx.compose(p.clone().add(back), quat, new THREE.Vector3(w.w + 0.22, w.h + 0.22, 1));
    frames.setMatrixAt(i, mtx);
    paint(i, false);
  });
  group.add(frames, glass);

  // Warm wash of the facade uplights between the windows.
  const washTex = canvasTexture(32, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, 'rgba(255,190,120,0.95)');
    grad.addColorStop(0.35, 'rgba(255,180,110,0.4)');
    grad.addColorStop(1, 'rgba(255,170,100,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    const side = g.createLinearGradient(0, 0, w, 0);
    side.addColorStop(0, 'rgba(0,0,0,1)');
    side.addColorStop(0.5, 'rgba(0,0,0,0)');
    side.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = side;
    g.fillRect(0, 0, w, h);
  });
  const washMat = new THREE.MeshBasicMaterial({
    map: washTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.16,
  });
  const washes = [];
  for (let i = 0; i <= DIM.bays; i++) {
    const x = DIM.bayX0 + i * DIM.bayWidth;
    washes.push([[x, (G + top4) / 2, D + 0.05], 0, 1.7, top4 - G]);
    washes.push([[x, (G + top4) / 2, -D - 0.05], Math.PI, 1.7, top4 - G]);
  }
  for (const z of [-9, -4.5, 0, 4.5, 9]) washes.push([[-L - 1.55, (G + top6) / 2, z], -Math.PI / 2, 1.9, top6 - G]);
  const wash = new THREE.InstancedMesh(plane, washMat, washes.length);
  washes.forEach(([p, r, w, h], i) => {
    quat.setFromAxisAngle(up, r);
    mtx.compose(new THREE.Vector3(...p), quat, new THREE.Vector3(w, h, 1));
    wash.setMatrixAt(i, mtx);
  });
  wash.renderOrder = 2;
  group.add(wash);

  let litLevel = null;
  return {
    group,
    update(dt, state) {
      // Light every window of the level that is being explored.
      const want = state.mode === 'rooms' ? state.level : state.mode === 'floors' ? state.hoverLevel ?? state.pinLevel : state.introLevel ?? null;
      if (want === litLevel) return;
      litLevel = want;
      wins.forEach((w, i) => paint(i, w.level === want && want !== 0));
      glass.instanceColor.needsUpdate = true;
    },
  };
}
