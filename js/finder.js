// The apartment finder: a tower with every apartment drawn on its facade. Filter by bedrooms,
// size, floor and availability; turn the tower a step at a time; open a floor or the whole
// list; and stand at the window of any apartment to see what it looks out on.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { useSite, satelliteGround } from './geo.js';
import { buildCity, buildVodno } from './exterior.js';
import { daylight, createSky } from './daylight.js';
import { createDayBar } from './daybar.js';
import { loadProbe } from './viewer.js';
import { buildGrounds } from './grounds.js';
import { buildStreets } from './streets.js';
import { planButton, openPlan } from './flatplan.js';
import { smooth } from './kit.js';
import { PROJECT, TYPES, STATUS, STOREY, loadSite, ringOf, unitsOf, coreOf, bandGeometry, buildTower } from './skycity.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
function h(tag, props = {}, ...children) {
  const node = props.svg ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false || k === 'svg') continue;
    if (k === 'class') node.setAttribute('class', v);
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c) node.append(c);
  return node;
}
const s = (tag, props, ...children) => h(tag, { ...props, svg: true }, ...children);
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

// finder.html is Sky City, raised from the map; finder.html?site=tokyo is a tower in Tokyo,
// standing in the surveyed 3D model of the city (js/survey.js).
const site = await loadSite(new URLSearchParams(location.search).get('site'));
useSite(site);
const surveyed = !!site.tiles;
const many = !PROJECT.single;
document.title = `${PROJECT.name}, ${PROJECT.place.split(', ').pop()}: apartment finder (concept)`;
$('name').textContent = PROJECT.name;
$('place').textContent = `${many ? `Tower ${PROJECT.tower}, ` : ''}${PROJECT.place}. Sample apartments`;
$('loading').textContent = surveyed ? 'Fetching the city' : 'Building the towers';
const disclaimer = surveyed
  ? `Independent concept, not made by or for the building's owners. ${site.survey}. Streets: ${site.attribution}. Apartments, sizes and availability are samples.`
  : `Independent concept, not made by or for the developer. Tower outlines: ${site.attribution}. Apartments, sizes and availability are samples.`;
$('credit').textContent = disclaimer;
const towers = site.buildings.filter((b) => b.role === 'subject').map((b) => ({ name: b.name, ring: ringOf(b) }));
const ring = towers.find((t) => t.name === PROJECT.tower).ring;
const units = unitsOf(ring);
const AREA = [Math.min(...units.map((u) => u.area)), Math.max(...units.map((u) => u.area))];
const FLOORS = [PROJECT.firstHome, PROJECT.floors];

const state = {
  tab: 'building',
  types: new Set(TYPES.map((t) => t.beds)),
  area: [...AREA],
  floors: [...FLOORS],
  status: new Set(['free']),
  unit: null,
  floor: 24,
  sort: 'floor-up',
  shown: 60, // cards in the list so far
  nearby: false,
  window: null, // the apartment whose window we are standing at
};
const matches = (u) => state.types.has(u.beds) && state.status.has(u.status)
  && u.area >= state.area[0] && u.area <= state.area[1] && u.floor >= state.floors[0] && u.floor <= state.floors[1];

// ---- The towers and the city round them ---------------------------------------------------
const canvas = $('aerial');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcbd9e8, 900, 16000);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();
let skyLit = false;
let dayBar = null;
loadProbe(renderer, 'assets/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr', (map) => {
  scene.environment = map;
  skyLit = true;
  if (dayBar) light(dayBar.hour, dayBar.season);
});
const camera = new THREE.PerspectiveCamera(38, 1, 2, 24000);
const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x8a8478, 1.9);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 50, far: 1500 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.4;
scene.add(hemi, sun, sun.target);
const sky = createSky(20000);
scene.add(sky.mesh);

const base = new THREE.Mesh(new THREE.CircleGeometry(19000, 48), new THREE.MeshStandardMaterial({ color: 0x77806c, roughness: 1 }));
base.rotation.x = -Math.PI / 2;
base.position.y = -0.5;
scene.add(base);
const ground = satelliteGround({
  material: (map) => new THREE.MeshStandardMaterial({ map, roughness: 1, color: new THREE.Color().setScalar(site.gain?.ground ?? 1.25) }),
  onAttribution: (text) => {
    $('credit').textContent = `${disclaimer} ${text}.`;
  },
});
scene.add(ground);
const city = buildCity(scene, site, ground.userData.rings);
const vodno = surveyed ? null : buildVodno(scene, site.vodno);
// The pavement of the nearest boulevard (or, failing that, street): a place to stand among
// the traffic and look up at the towers.
const kerb = (() => {
  let best = null;
  for (const road of site.roads || []) {
    for (let i = 0; i + 1 < road.pts.length; i++) {
      const [ax, az] = road.pts[i];
      const [bx, bz] = road.pts[i + 1];
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      const far = Math.hypot(mx - ring.centre.x, mz - ring.centre.z);
      const score = far + (road.kind === 'lane' ? 220 : 0);
      if (far < 110 || (best && score >= best.score)) continue;
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      const side = (ring.centre.x - mx) * nx + (ring.centre.z - mz) * nz > 0 ? 1 : -1;
      const off = (road.kind === 'lane' ? 2.8 : 3.7) + 1.9;
      best = { score, x: mx + nx * side * off, z: mz + nz * side * off };
    }
  }
  return best;
})();
// A surveyed city brings its own towers, trees and lamps: only the traffic is added to it.
const grounds = surveyed ? null : buildGrounds(scene, site);
const streets = buildStreets(scene, site, surveyed ? { only: 'traffic', left: site.drive === 'left' } : { clearings: kerb ? [[kerb.x, kerb.z, 11]] : [] });
const survey = surveyed ? (await import('./survey.js')).buildSurvey(scene, site.tiles, { camera, renderer, height: site.origin.h, gain: site.gain?.tiles }) : null;
const built = surveyed ? [] : towers.map((t) => {
  const tower = buildTower(t.ring);
  scene.add(tower.group);
  return tower;
});

// Until the surveyed tower has arrived, a plain block stands in its place, so the coloured
// floors are not left hanging in the air on a slow connection.
let standIn = null;
if (survey) {
  const subject = site.buildings.find((b) => b.role === 'subject');
  const outline = new THREE.Shape(subject.pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const block = new THREE.ExtrudeGeometry(outline, { depth: PROJECT.height || PROJECT.floors * STOREY, bevelEnabled: false });
  block.rotateX(-Math.PI / 2);
  standIn = new THREE.Mesh(block, new THREE.MeshStandardMaterial({ color: 0xaab3bd, roughness: 0.55, metalness: 0.1 }));
  scene.add(standIn);
}
const plumb = new THREE.Raycaster();
function arrived() {
  const { x, z } = towers[0].ring.centre;
  plumb.set(new THREE.Vector3(x, 600, z), new THREE.Vector3(0, -1, 0));
  const hit = plumb.intersectObject(survey.group, true)[0];
  return !!hit && hit.point.y > PROJECT.floors * STOREY * 0.6;
}
const solid = survey ? [survey.group] : built.map((t) => t.group); // what hides an apartment on the far side

// Every apartment as a band on the facade, in the colour of its size.
const cells = new THREE.Group();
scene.add(cells);
const paint = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
const typePaint = TYPES.map((t) => paint(t.color, 0.66));
const takenPaint = paint('#d5d7db', 0.4);
const bands = new Map();
for (const u of units) {
  if (!bands.has(u.slot)) bands.set(u.slot, bandGeometry(u.slot.line, STOREY - 0.55, PROJECT.proud ?? 0.5));
  u.mesh = new THREE.Mesh(bands.get(u.slot), u.status === 'free' ? typePaint[u.beds - 1] : takenPaint);
  u.mesh.position.y = u.y0 + 0.5;
  u.mesh.renderOrder = 5;
  u.mesh.userData.unit = u;
  cells.add(u.mesh);
}
const hoverBand = new THREE.Mesh(bands.values().next().value, paint('#ffffff', 0.4));
const pickBand = new THREE.Mesh(bands.values().next().value, paint('#ffffff', 0.85));
for (const band of [hoverBand, pickBand]) {
  band.renderOrder = 6;
  band.visible = false;
  scene.add(band);
}
const putBand = (band, u) => {
  band.visible = !!u;
  if (!u) return;
  band.geometry = bands.get(u.slot);
  band.position.y = u.y0 + 0.5;
};

// Names in the scene: the towers, and the places nearby when asked for.
const labels = [];
function addLabel(text, sub, pos, cls, when) {
  const node = h('div', { class: `sr-label ${cls}` }, h('span', { text }), sub ? h('small', { text: sub }) : null);
  $('labels').append(node);
  labels.push({ node, pos, when });
}
for (const t of towers) addLabel(many ? `Tower ${t.name}` : PROJECT.name, '', new THREE.Vector3(t.ring.centre.x, (PROJECT.height || PROJECT.floors * STOREY) + 9, t.ring.centre.z), `sr-label-block${t.name === PROJECT.tower ? ' fd-here' : ''}`, () => !state.window);
for (const p of site.places || []) addLabel(p.name, `${p.kind}, ${p.m} m`, new THREE.Vector3(p.at[0], 16, p.at[1]), 'fd-place', () => state.nearby && !state.window);

// ---- Camera: round the tower in steps, or by hand -----------------------------------------
const HOME = new THREE.Vector3(ring.centre.x, PROJECT.floors * STOREY * 0.47, ring.centre.z);
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.copy(HOME);
// Start on the tower's open side (north of it, at Sky City), far enough back to see every floor.
const reach = new THREE.Spherical(...(PROJECT.view || [430, 1.2, Math.PI * 0.94]));
if (innerWidth < innerHeight) reach.radius *= 1.35; // an upright phone needs to stand further back to see the whole tower
const offset = new THREE.Vector3();
const place = () => camera.position.copy(HOME).add(offset.setFromSpherical(reach));
function free() {
  Object.assign(controls, { minDistance: 110, maxDistance: 900, maxPolarAngle: 1.5, minPolarAngle: 0.15, rotateSpeed: 1, enableZoom: true });
}
free();
place();

let turn = null; // { from, to, t }: the camera on its way round
let fly = null; // { p0, p1, t0, t1, f0, f1, t, then }: the camera on its way to or from a window
const heading = () => ((-THREE.MathUtils.radToDeg(reach.setFromVector3(offset.copy(camera.position).sub(controls.target)).theta) % 360) + 360) % 360;
function turnTo(degrees) {
  const from = heading();
  const delta = ((degrees - from + 540) % 360) - 180;
  turn = { from, to: from + delta, t: 0 };
}
function zoom(factor) {
  reach.setFromVector3(offset.copy(camera.position).sub(controls.target));
  reach.radius = THREE.MathUtils.clamp(reach.radius * factor, controls.minDistance, controls.maxDistance);
  camera.position.copy(controls.target).add(offset.setFromSpherical(reach));
}

const DAY_GROUND = new THREE.Color(0x8a8478);
const NIGHT_GROUND = new THREE.Color(0x1a1e2c);
const tint = new THREE.Color();
function light(hour, season) {
  const look = daylight(hour, season);
  const day = 1 - look.night;
  sky.set(look);
  scene.fog.color.copy(look.fog);
  scene.fog.near = 500 + 400 * day;
  scene.fog.far = 9000 + 7000 * day;
  hemi.color.copy(look.skyLight);
  hemi.groundColor.copy(NIGHT_GROUND).lerp(DAY_GROUND, day);
  hemi.intensity = look.skyLightIntensity * (skyLit ? 0.7 : 1);
  sun.color.copy(look.lightColor);
  sun.intensity = look.lightIntensity;
  sun.position.copy(look.lightDir).multiplyScalar(700);
  sun.castShadow = look.lightIntensity > 0.05;
  for (const wall of city.walls) wall.emissiveIntensity = 1.3 * look.night;
  vodno?.material.color.copy(tint.copy(look.fog).lerp(look.zenith, 0.35).multiplyScalar(1.05));
  for (const tower of built) tower.setNight(look.night);
  grounds?.setNight(look.night);
  streets.setNight(look.night);
  survey?.setNight(look.night);
  scene.environmentIntensity = 0.25 + 0.3 * day;
  renderer.toneMappingExposure = 0.95 + 0.03 * look.night;
}
dayBar = createDayBar($('daybar'), { hour: PROJECT.hour ?? 10, onChange: light });
new ResizeObserver(([entry]) => $('sr').style.setProperty('--top', `${entry.target.offsetHeight}px`)).observe(document.querySelector('.sr-top'));

// ---- Choosing an apartment -----------------------------------------------------------------
function select(u, { face = true } = {}) {
  state.unit = u;
  putBand(pickBand, u);
  if (u) {
    state.floor = u.floor;
    if (face && state.tab === 'building') turnTo(THREE.MathUtils.radToDeg(Math.atan2(-u.slot.mid.nx, u.slot.mid.nz)));
    history.replaceState(null, '', `#${u.id}`);
  } else history.replaceState(null, '', location.pathname + location.search);
  drawUnit();
  draw();
  if (state.tab === 'floor') drawFloor();
}

// A floor as a drawing: each apartment's share of it. `only` marks one and greys the rest.
function plate(floor, { big = false, only = null } = {}) {
  const here = units.filter((u) => u.floor === floor);
  const xs = ring.pts.map((p) => p.x);
  const zs = ring.pts.map((p) => p.z);
  const pad = 2.5;
  const box = [Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) - Math.min(...xs) + pad * 2, Math.max(...zs) - Math.min(...zs) + pad * 2];
  const svg = s('svg', { class: big ? 'fd-plate fd-plate-big' : 'fd-plate', viewBox: box.join(' '), role: 'img', 'aria-label': `Floor ${floor}: where its ${here.length} apartments are. North is up.` });
  const core = coreOf(ring);
  svg.append(s('polygon', { class: 'fd-plate-core', points: core.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`).join(' ') }));
  if (big) svg.append(s('text', { class: 'fd-plate-area', x: ring.centre.x, y: ring.centre.z + 0.4, text: 'Lifts and stairs' }));
  for (const u of here) {
    const shape = u.slot.shape;
    const on = only ? u === only : matches(u);
    const poly = s('polygon', {
      points: shape.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`).join(' '),
      fill: only ? (u === only ? u.type.color : '#cdd0d5') : u.status === 'free' ? u.type.color : '#aeb1b8',
      class: `fd-plate-unit${on ? '' : ' is-off'}${u === state.unit && !only ? ' is-picked' : ''}`,
    });
    svg.append(poly);
    if (!big) continue;
    poly.setAttribute('tabindex', '0');
    poly.setAttribute('role', 'button');
    poly.setAttribute('aria-label', `${u.id}, ${u.type.label}, ${u.area} square metres, ${STATUS[u.status].toLowerCase()}`);
    poly.addEventListener('click', () => select(u));
    poly.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(u); } });
    const cx = shape.reduce((sum, p) => sum + p.x, 0) / shape.length;
    const cz = shape.reduce((sum, p) => sum + p.z, 0) / shape.length;
    svg.append(s('text', { class: 'fd-plate-id', x: cx, y: cz - 0.2, text: u.id }), s('text', { class: 'fd-plate-area', x: cx, y: cz + 1.6, text: `${u.area} m²` }));
  }
  svg.append(s('text', { class: 'fd-plate-north', x: box[0] + box[2] - 2, y: box[1] + 2.6, text: 'N ↑' }));
  return svg;
}

function drawUnit() {
  const u = state.unit;
  const sheet = $('unit');
  sheet.hidden = !u || !!state.window;
  if (!u) return;
  const fact = (k, v) => h('div', {}, h('dt', { text: k }), h('dd', { text: v }));
  const note = h('p', { class: 'sr-note', hidden: true, text: 'In a real presentation this opens the enquiry form of the sales office. Nothing is sent from this demonstration.' });
  const where = `${many ? `Tower ${PROJECT.tower}, floor` : 'Floor'} ${u.floor}, facing ${u.faces}`;
  sheet.replaceChildren(
    h('button', { type: 'button', class: 'fd-close', text: 'Close', onclick: () => select(null) }),
    h('p', { class: 'sr-kicker', text: where }),
    h('h2', { id: 'unit-title' }, h('span', { class: 'fd-chip', style: `background:${u.type.color}` }), u.id),
    h('p', { class: 'fd-price', text: u.status === 'free' ? 'Price on request' : STATUS[u.status] }),
    planButton(u, () => openPlan(u, { where, ring, onFloor: units.filter((o) => o.floor === u.floor), walk: `property.html?p=${site.key}&u=${u.id}` })),
    h('figure', { class: 'fd-where' }, plate(u.floor, { only: u }), h('figcaption', { text: `Its place on floor ${u.floor}. North is up.` })),
    h('dl', { class: 'sr-facts' },
      fact('Bedrooms', String(u.beds)), fact('Bathrooms', String(u.baths)),
      fact('Living area', `${u.area} m²`), fact('Terrace', `${u.terrace} m²`),
      fact('Total', `${u.total} m²`), fact('Height', `${Math.round(u.y0 + 1.6)} m above the street`),
    ),
    h('div', { class: 'sr-actions' },
      h('a', { class: 'button button-accent', href: `property.html?p=${site.key}&u=${u.id}`, text: 'Walk inside' }),
      h('button', { type: 'button', class: 'button button-quiet', text: 'Stand at its window', onclick: () => openWindow(u) }),
      u.status === 'free' ? h('button', { type: 'button', class: 'button button-quiet', text: 'Register interest', onclick: () => { note.hidden = false; } }) : null,
      state.tab !== 'building' ? h('button', { type: 'button', class: 'button button-quiet', text: 'Show on the tower', onclick: () => { setTab('building'); select(u); } }) : null,
    ),
    note,
    h('p', { class: 'sr-note', text: 'A sample apartment: its size, layout and availability are invented for this demonstration.' }),
  );
}

// ---- Standing at a window -----------------------------------------------------------------
const eye = new THREE.Vector3();
const ahead = new THREE.Vector3();
function openWindow(u) {
  const { x, z, nx, nz } = u.slot.mid;
  eye.set(x + nx * 2.2, u.y0 + 1.7, z + nz * 2.2);
  ahead.set(x + nx * 2.7, u.y0 + 1.65, z + nz * 2.7);
  standAt(u, `${u.id}: floor ${u.floor}, ${Math.round(u.y0 + 1.6)} m up, looking ${u.faces}. Drag to look around, and move the time above.`);
}

function openStreet() {
  eye.set(kerb.x, 1.7, kerb.z);
  ahead.set(ring.centre.x, 48, ring.centre.z).sub(eye).setLength(0.5).add(eye);
  standAt(null, `On the pavement, looking up at the tower${many ? 's' : ''}. Drag to look around, and move the time above: the lamps and headlights come on after dark.`);
}

/** Flies to `eye`, looking at `ahead`, and lets the visitor look around from there. */
function standAt(u, text) {
  state.window = { unit: u, back: { p: camera.position.clone(), t: controls.target.clone() } };
  turn = null;
  controls.enabled = false;
  fly = { p0: camera.position.clone(), p1: eye.clone(), t0: controls.target.clone(), t1: ahead.clone(), f0: camera.fov, f1: 64, t: 0, then: () => {
    Object.assign(controls, { minDistance: 0.5, maxDistance: 0.5, minPolarAngle: 0.5, maxPolarAngle: 2.4, rotateSpeed: -0.4, enableZoom: false, enabled: true });
  } };
  cells.visible = false;
  putBand(pickBand, null);
  putBand(hoverBand, null);
  $('window-text').textContent = text;
  draw();
}
function closeWindow() {
  const { back } = state.window;
  state.window = null;
  controls.enabled = false;
  Object.assign(controls, { minDistance: 0, maxDistance: 9000 });
  fly = { p0: camera.position.clone(), p1: back.p, t0: controls.target.clone(), t1: back.t, f0: camera.fov, f1: 38, t: 0, then: () => {
    free();
    controls.enabled = true;
  } };
  cells.visible = true;
  putBand(pickBand, state.unit);
  draw();
}

// ---- Filters ------------------------------------------------------------------------------
function dual(root, label, [min, max], unit, key) {
  const out = h('output');
  const lo = h('input', { type: 'range', min, max, value: min, 'aria-label': `${label}, from` });
  const hi = h('input', { type: 'range', min, max, value: max, 'aria-label': `${label}, to` });
  const track = h('div', { class: 'fd-dual' }, lo, hi);
  const sync = (moved) => {
    let a = Number(lo.value);
    let b = Number(hi.value);
    if (a > b) {
      if (moved === lo) hi.value = b = a;
      else lo.value = a = b;
    }
    state[key] = [a, b];
    out.textContent = `${a} to ${b}${unit}`;
    track.style.setProperty('--lo', `${((a - min) / (max - min)) * 100}%`);
    track.style.setProperty('--hi', `${((b - min) / (max - min)) * 100}%`);
  };
  lo.addEventListener('input', () => { sync(lo); refresh(); });
  hi.addEventListener('input', () => { sync(hi); refresh(); });
  root.replaceChildren(h('div', { class: 'fd-range-head' }, h('span', { text: label }), out), track);
  sync();
  return () => { lo.value = min; hi.value = max; sync(); };
}
const resetArea = dual($('range-area'), 'Living area', AREA, ' m²', 'area');
const resetFloors = dual($('range-floor'), 'Floor', FLOORS, '', 'floors');

function drawChips() {
  $('types').replaceChildren(...TYPES.map((t) => h('button', {
    type: 'button', class: 'fd-type', 'aria-pressed': String(state.types.has(t.beds)), style: `--c:${t.color}`, text: t.label,
    onclick: () => { state.types.has(t.beds) ? state.types.delete(t.beds) : state.types.add(t.beds); refresh(); },
  })));
  $('status').replaceChildren(...Object.entries(STATUS).map(([id, label]) => h('button', {
    type: 'button', class: 'viewpoint', 'aria-pressed': String(state.status.has(id)), text: label,
    onclick: () => { state.status.has(id) ? state.status.delete(id) : state.status.add(id); refresh(); },
  })));
}
$('reset').addEventListener('click', () => {
  state.types = new Set(TYPES.map((t) => t.beds));
  state.status = new Set(['free']);
  resetArea();
  resetFloors();
  refresh();
});
$('fold').addEventListener('click', () => {
  const open = $('filters').hidden;
  $('filters').hidden = !open;
  $('fold').setAttribute('aria-expanded', String(open));
  $('fold').textContent = open ? 'Hide filters' : 'Show filters';
});

/** After any filter changes: the bands on the tower, the count, the open sheet. */
function refresh() {
  let n = 0;
  for (const u of units) {
    u.mesh.visible = matches(u);
    if (u.mesh.visible) n++;
  }
  $('count').textContent = n === 1 ? '1 apartment matches' : `${n} apartments match`;
  drawChips();
  state.shown = 60;
  if (state.tab === 'floor') drawFloor();
  if (state.tab === 'list') drawList();
}

// ---- By floor, and the whole list ---------------------------------------------------------
function drawFloor() {
  const here = units.filter((u) => u.floor === state.floor);
  const step = (by) => () => { state.floor = THREE.MathUtils.clamp(state.floor + by, FLOORS[0], FLOORS[1]); drawFloor(); };
  const slider = h('input', { type: 'range', min: FLOORS[0], max: FLOORS[1], value: state.floor, 'aria-label': 'Floor' });
  const body = h('div', { class: 'fd-floor-body' });
  const title = h('h2');
  const sub = h('p', { class: 'sr-kicker' });
  const fill = () => {
    const now = units.filter((u) => u.floor === state.floor);
    title.textContent = `Floor ${state.floor}`;
    sub.textContent = `${now.filter((u) => u.status === 'free').length} of ${now.length} apartments available, ${Math.round(now[0].y0)} m above the street. Choose one on the drawing.`;
    body.replaceChildren(plate(state.floor, { big: true }));
  };
  slider.addEventListener('input', () => { state.floor = Number(slider.value); fill(); });
  $('floor-sheet').replaceChildren(
    h('div', { class: 'fd-sheet-head' }, h('div', {}, title, sub),
      h('div', { class: 'fd-step' },
        h('button', { type: 'button', class: 'button button-quiet', 'aria-label': 'One floor down', text: '−', onclick: step(-1), disabled: here[0].floor <= FLOORS[0] }),
        slider,
        h('button', { type: 'button', class: 'button button-quiet', 'aria-label': 'One floor up', text: '+', onclick: step(1), disabled: here[0].floor >= FLOORS[1] }),
      )),
    body,
    h('ul', { class: 'fd-legend' }, TYPES.map((t) => h('li', {}, h('span', { class: 'fd-chip', style: `background:${t.color}` }), t.label)), h('li', {}, h('span', { class: 'fd-chip', style: 'background:#aeb1b8' }), 'Reserved or sold')),
  );
  fill();
}

const SORTS = {
  'floor-up': ['Floor, lowest first', (a, b) => a.floor - b.floor || a.slot.index - b.slot.index],
  'floor-down': ['Floor, highest first', (a, b) => b.floor - a.floor || a.slot.index - b.slot.index],
  'area-up': ['Size, smallest first', (a, b) => a.area - b.area || a.floor - b.floor],
  'area-down': ['Size, largest first', (a, b) => b.area - a.area || a.floor - b.floor],
};
function drawList() {
  const found = units.filter(matches).sort(SORTS[state.sort][1]);
  const sort = h('select', { 'aria-label': 'Order of the list' }, Object.entries(SORTS).map(([id, [label]]) => h('option', { value: id, text: label, selected: id === state.sort })));
  sort.addEventListener('change', () => { state.sort = sort.value; drawList(); });
  $('list-sheet').replaceChildren(
    h('div', { class: 'fd-sheet-head' }, h('div', {}, h('h2', { text: 'All apartments' }), h('p', { class: 'sr-kicker', text: found.length ? `${found.length} match the filters on the left.` : 'Nothing matches the filters on the left. Widen a range, or reset them.' })), sort),
    h('div', { class: 'fd-cards' }, found.slice(0, state.shown).map((u) => h('button', { type: 'button', class: 'fd-card', onclick: () => select(u) },
      plate(u.floor, { only: u }),
      h('strong', {}, h('span', { class: 'fd-chip', style: `background:${u.type.color}` }), u.id),
      h('span', { text: `${u.type.label}, floor ${u.floor}` }),
      h('span', { text: `${u.area} m² and a ${u.terrace} m² terrace` }),
      h('em', { text: u.status === 'free' ? 'Price on request' : STATUS[u.status] }),
    ))),
    found.length > state.shown ? h('button', { type: 'button', class: 'button button-quiet fd-more', text: `Show ${Math.min(60, found.length - state.shown)} more`, onclick: () => { state.shown += 60; drawList(); } }) : null,
  );
}

function setTab(tab) {
  state.tab = tab;
  draw();
  if (tab === 'floor') drawFloor();
  if (tab === 'list') drawList();
  drawUnit();
}
/** What is on screen besides the 3D: which sheet, which bar. */
function draw() {
  $('sr').dataset.tab = state.tab;
  for (const b of document.querySelectorAll('.fd-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.tab === state.tab));
  $('floor-sheet').hidden = state.tab !== 'floor' || !!state.window;
  $('list-sheet').hidden = state.tab !== 'list' || !!state.window;
  $('dock').hidden = state.tab !== 'building' || !!state.window;
  $('panel').hidden = !!state.window;
  $('window').hidden = !state.window;
  $('unit').hidden = !state.unit || !!state.window;
  $('sr').toggleAttribute('data-unit', !!state.unit);
  $('nearby').setAttribute('aria-pressed', String(state.nearby));
}
for (const b of document.querySelectorAll('.fd-tabs button')) b.addEventListener('click', () => setTab(b.dataset.tab));
$('turn-left').addEventListener('click', () => turnTo(Math.round(heading() / 45) * 45 - 45));
$('turn-right').addEventListener('click', () => turnTo(Math.round(heading() / 45) * 45 + 45));
$('zoom-in').addEventListener('click', () => zoom(0.8));
$('zoom-out').addEventListener('click', () => zoom(1.25));
$('nearby').addEventListener('click', () => { state.nearby = !state.nearby; draw(); });
$('window-back').addEventListener('click', closeWindow);
$('street').hidden = !kerb;
$('street').addEventListener('click', openStreet);
window.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if (state.window) closeWindow();
  else if (state.unit) select(null);
});

// ---- Pointing at the tower ----------------------------------------------------------------
const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
function unitAt(ev) {
  if (state.tab !== 'building' || state.window) return null;
  const r = canvas.getBoundingClientRect();
  pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(pointer, camera);
  const hit = ray.intersectObjects([...solid, ...cells.children.filter((m) => m.visible)], true)[0];
  return hit?.object.userData.unit || null;
}
let pressed = null;
canvas.addEventListener('pointerdown', (ev) => { pressed = [ev.clientX, ev.clientY]; turn = null; });
canvas.addEventListener('pointermove', (ev) => {
  if (ev.pointerType !== 'mouse' || ev.buttons) return;
  const u = unitAt(ev);
  putBand(hoverBand, u);
  canvas.style.cursor = u ? 'pointer' : '';
  canvas.title = u ? `${u.id}: ${u.type.label}, ${u.area} m², floor ${u.floor}` : '';
});
canvas.addEventListener('pointerup', (ev) => {
  if (!pressed || Math.hypot(ev.clientX - pressed[0], ev.clientY - pressed[1]) > 6) return;
  const u = unitAt(ev);
  if (u) select(u, { face: false });
});

// ---- Frame --------------------------------------------------------------------------------
function resize() {
  const w = canvas.clientWidth;
  const hgt = canvas.clientHeight;
  if (!w || !hgt) return;
  renderer.setSize(w, hgt, false);
  camera.aspect = w / hgt;
  // The tower stands in what the panel on the left and the bar on top leave free.
  const side = w > 900 ? $('panel').offsetWidth / 2 : 0;
  const top = document.querySelector('.sr-top').offsetHeight / 2;
  camera.setViewOffset(w, hgt, -side, -top, w, hgt);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);

const clock = new THREE.Clock();
const projected = new THREE.Vector3();
let frames = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.1);
  if (++frames === 3) $('loading').hidden = true;
  grounds?.tick(clock.elapsedTime);
  streets.tick(clock.elapsedTime);
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / 1.6);
    const k = smooth(fly.t);
    camera.position.lerpVectors(fly.p0, fly.p1, k);
    controls.target.lerpVectors(fly.t0, fly.t1, k);
    camera.lookAt(controls.target);
    camera.fov = fly.f0 + (fly.f1 - fly.f0) * k;
    camera.updateProjectionMatrix();
    if (fly.t >= 1) {
      fly.then();
      fly = null;
    }
  } else {
    if (turn) {
      turn.t = Math.min(1, turn.t + dt / 0.9);
      reach.setFromVector3(offset.copy(camera.position).sub(controls.target));
      reach.theta = -THREE.MathUtils.degToRad(turn.from + (turn.to - turn.from) * smooth(turn.t));
      camera.position.copy(controls.target).add(offset.setFromSpherical(reach));
      if (turn.t >= 1) turn = null;
    }
    controls.update();
  }
  camera.updateMatrixWorld();
  survey?.update();
  renderer.render(scene, camera);

  if (survey && frames % 20 === 0) {
    $('fetching').hidden = !survey.pending;
    survey.setNear(!state.window);
  }
  if (standIn && frames % 20 === 0 && arrived()) {
    scene.remove(standIn);
    standIn.geometry.dispose();
    standIn.material.dispose();
    standIn = null;
  }
  if (!state.window && state.tab === 'building') $('heading').textContent = COMPASS[Math.round(heading() / 45) % 8];
  const w = canvas.clientWidth;
  const hgt = canvas.clientHeight;
  for (const label of labels) {
    projected.copy(label.pos).project(camera);
    const show = label.when() && state.tab === 'building' && projected.z < 1 && Math.abs(projected.x) < 0.96 && Math.abs(projected.y) < 0.92;
    label.node.hidden = !show;
    if (show) label.node.style.transform = `translate(-50%, -50%) translate(${((projected.x + 1) / 2) * w}px, ${((1 - projected.y) / 2) * hgt}px)`;
  }
}

// On a phone the tower comes first: the filters start folded away.
if (matchMedia('(max-width: 900px)').matches) $('fold').click();
resize();
light(dayBar.hour, dayBar.season);
refresh();
draw();
{
  const asked = units.find((u) => u.id === location.hash.slice(1));
  if (asked) select(asked);
}
frame();
