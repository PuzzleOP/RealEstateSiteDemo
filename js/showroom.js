// The apartment presentation: the neighbourhood from the air, the apartments on the building
// coloured by availability, an apartment's page with its plan, and the flat itself to walk
// through and look out of, all under one time-of-day bar.
import * as THREE from 'three';
import { SHADOW_SIZE, sizeRenderer } from './quality.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { useSite, satelliteGround } from './geo.js';
import { buildCity, buildVodno } from './exterior.js';
import { daylight, createSky, SEASONS, clockText, sunTimes } from './daylight.js';
import { createDayBar } from './daybar.js';
import { createViewer, loadProbe } from './viewer.js';
import { buildGrounds } from './grounds.js';
import { modelsLoaded } from './models.js';
import { PROJECT, apartments, otherCells, placement, buildBlocks, blocksOf, sunOnWindow, sunTester, floorY } from './eastgate.js';
import { buildEastGateFlat, planShapes, VIEWPOINTS } from './interior-eastgate.js';
import { smooth } from './kit.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';

function h(tag, props = {}, ...children) {
  const node = tag === 'svg' || props.svg ? document.createElementNS(SVG, tag) : document.createElement(tag);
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

const STATUS = {
  available: { label: 'Available', color: 0x3fae7c },
  reserved: { label: 'Reserved', color: 0xe0a52e },
  sold: { label: 'Sold', color: 0xc2543f },
};
const LISTINGS = [
  ['Photos of the furnished flat on apartmani.mk', 'https://apartmani.mk/en/apartments/aleksandra-apartmant-east-gate-living-142.html'],
  ['The developer’s page for apartment A1-2/26', PROJECT.planSource],
];
const ROOM_VIEW = { living: 'living', bedroom: 'bedroom', kitchen: 'kitchen', bath: 'bathroom', hall: 'entrance', balcony: 'balcony' };
const ROOM_RECT = {
  living: [2.72, 6.49, 2.63, 8.27], bedroom: [0, 2.61, 3.57, 8.27], kitchen: [3.55, 6.49, 0, 2.63],
  bath: [0, 1.85, 0.93, 3.43], hall: [1.97, 3.55, 1.0, 3.43], balcony: [2.81, 5.61, 8.61, 9.95],
};

const site = await (await fetch('data/eastgate.json')).json();
useSite(site);
const flats = apartments(site);
const byId = new Map(flats.map((a) => [a.id, a]));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = { view: 'overview', apt: null, kind: 'window', standing: 'window', compare: [], outside: 'model', photoShot: null };
const root = $('sr');

// ---- The neighbourhood from the air -----------------------------------------------------

const aerial = $('aerial');
const renderer = new THREE.WebGLRenderer({ canvas: aerial, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcbd9e8, 900, 16000);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();
// The sky as a light source: walls in shade are lit by it, glass and car paint reflect it.
const SKY_PROBE = 'assets/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr';
let skyLit = false;
loadProbe(renderer, SKY_PROBE, (map) => {
  scene.environment = map;
  skyLit = true;
  lightAerial(dayBar.hour, dayBar.season);
});
const camera = new THREE.PerspectiveCamera(38, 1, 2, 24000);
const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x8a8478, 1.9);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
sun.shadow.autoUpdate = false;
sun.shadow.needsUpdate = true;
Object.assign(sun.shadow.camera, { left: -190, right: 190, top: 190, bottom: -190, near: 50, far: 1300 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.4;
scene.add(hemi, sun, sun.target);
const sky = createSky(20000);
scene.add(sky.mesh);

const base = new THREE.Mesh(new THREE.CircleGeometry(19000, 48), new THREE.MeshStandardMaterial({ color: 0x77806c, roughness: 1 }));
base.rotation.x = -Math.PI / 2;
base.position.y = -0.5;
scene.add(base);
const credits = { imagery: '' };
const ground = satelliteGround({
  material: (map) => new THREE.MeshStandardMaterial({ map, roughness: 1, color: new THREE.Color(1.25, 1.25, 1.25) }),
  onAttribution: (text) => {
    credits.imagery = text;
    $('credit').textContent = `Independent concept presentation, not made by or for the developer. Plan and building data: eastgateliving.mk. ${site.attribution}. ${text}. Sofa model © Wayfair, CC BY 4.0.`;
  },
});
scene.add(ground);
const city = buildCity(scene, site, ground.userData.rings);
const vodno = buildVodno(scene, site.vodno);
const blocks = buildBlocks(scene, site);
const grounds = buildGrounds(scene, site, () => { sun.shadow.needsUpdate = true; });

// The apartments on the facade: the eight of type 2T1 in colour, their neighbours faintly.
const cellGroup = new THREE.Group();
cellGroup.visible = false;
scene.add(cellGroup);
const cellMeshes = flats.map((apt) => {
  const { x, y0, y1, z0, z1 } = apt.cell;
  const geo = new THREE.BoxGeometry(0.5, y1 - y0 - 0.22, z1 - z0 - 0.22);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: STATUS[apt.status].color, transparent: true, opacity: 0.6, depthWrite: false }));
  mesh.position.set(x + 1.75, (y0 + y1) / 2, (z0 + z1) / 2);
  mesh.renderOrder = 5;
  mesh.userData.apartment = apt;
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0xffffff }));
  edge.visible = false;
  mesh.add(edge);
  cellGroup.add(mesh);
  return mesh;
});
{
  const others = otherCells(site);
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false }), others.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  others.forEach((c, i) => {
    m.compose(new THREE.Vector3(c.x + 1.75, (c.y0 + c.y1) / 2, (c.z0 + c.z1) / 2), q, new THREE.Vector3(0.3, c.y1 - c.y0 - 0.22, c.z1 - c.z0 - 0.22));
    inst.setMatrixAt(i, m);
  });
  inst.renderOrder = 4;
  cellGroup.add(inst);
}

const controls = new OrbitControls(camera, aerial);
controls.enablePan = false;
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.5;
controls.maxDistance = 1500;
controls.autoRotateSpeed = 0.35;
// Where the camera goes for each screen. The apartments shot stands in the courtyard and aims
// past the stack, so that it shows beside the list (or above it, on a phone).
const SHOTS = ['overview', 'apartments', 'location'];
function shot(name) {
  const narrow = aerial.clientWidth / Math.max(1, aerial.clientHeight) < 1.2;
  const phone = aerial.clientWidth < 700;
  if (name === 'apartments') return { pos: [22, 17, -30], target: [-24, phone ? 5 : 15, phone ? -35.5 : -46], fov: narrow ? 58 : 42, min: 18 };
  if (name === 'location') return { pos: [phone ? -240 : -30, 560, phone ? 800 : 640], target: [phone ? -70 : 140, 0, phone ? 160 : -80], fov: 38, min: 60 };
  const k = narrow ? 1.45 : 1;
  return { pos: [150 * k, 95 * k, 170 * k], target: [0, 14, 0], fov: 38, min: 60 };
}
controls.autoRotate = !reducedMotion;
aerial.addEventListener('pointerdown', () => { controls.autoRotate = false; }, { passive: true });

let fly = null;
function flyTo(name) {
  const to = shot(name);
  controls.autoRotate = false;
  controls.enabled = false;
  controls.minDistance = 1;
  fly = { p0: camera.position.clone(), t0: controls.target.clone(), f0: camera.fov, p1: new THREE.Vector3(...to.pos), t1: new THREE.Vector3(...to.target), f1: to.fov, t: 0, seconds: reducedMotion ? 0.001 : 1.7, min: to.min };
}

// Names that float over the model.
const labelLayer = $('labels');
const labels = [];
function addLabel(text, pos, views, cls = '') {
  const node = h('span', { class: `sr-label ${cls}`, text });
  labelLayer.append(node);
  labels.push({ node, pos: new THREE.Vector3(...pos), views });
}
for (const b of blocksOf(site)) {
  const top = floorY(b.steps[b.steps.length - 1][1]);
  addLabel(b.name, [b.cx, top + 5, b.along(0.75)], ['overview', 'apartments', 'location'], 'sr-label-block');
}
addLabel('East Gate Mall', [-227, 30, 59], ['overview', 'location']);
addLabel('Gazi Baba forest park', [-60, 20, -470], ['location']);
addLabel('Bulevar Aleksandar Makedonski', [60, 8, -220], ['location']);
addLabel('To the city centre, 2 km', [-520, 8, 150], ['location']);

const DAY_GROUND = new THREE.Color(0x8a8478);
const NIGHT_GROUND = new THREE.Color(0x1a1e2c);
const tmpColor = new THREE.Color();
function lightAerial(hour, season) {
  const look = daylight(hour, season);
  const day = 1 - look.night;
  sky.set(look);
  scene.fog.color.copy(look.fog);
  scene.fog.near = 500 + 400 * day;
  scene.fog.far = 9000 + 7000 * day;
  hemi.color.copy(look.skyLight);
  hemi.groundColor.copy(NIGHT_GROUND).lerp(DAY_GROUND, day);
  hemi.intensity = look.skyLightIntensity * (skyLit ? 0.7 : 1);
  scene.environmentIntensity = skyLit ? 0.04 + 0.4 * day : 1;
  sun.color.copy(look.lightColor);
  sun.intensity = look.lightIntensity;
  sun.position.copy(look.lightDir).multiplyScalar(600);
  sun.castShadow = look.lightIntensity > 0.05;
  sun.shadow.needsUpdate = true;
  for (const wall of city.walls) wall.emissiveIntensity = 1.3 * look.night;
  vodno.material.color.copy(tmpColor.copy(look.fog).lerp(look.zenith, 0.35).multiplyScalar(1.05));
  blocks.setNight(look.night);
  grounds.setNight(look.night);
  scene.environmentIntensity = 0.25 + 0.3 * day;
  renderer.toneMappingExposure = 0.95 + 0.03 * look.night;
}

// ---- The apartment itself -----------------------------------------------------------------

// What is shown through the glass. The model is the real neighbourhood. The photographs are
// real 360° pictures of other places, each place taken at several times of day and tied to
// the sun (hours after sunrise or sunset, or a part of the day or the night), so the time bar
// fades from one to the next the way a sales kiosk does. A set of the real view, shot from a
// drone at the height of each floor, would go in the same list.
const OUTSIDE = [
  { id: 'model', label: 'Real surroundings' },
  {
    id: 'lake',
    label: 'Photo: lake',
    place: 'Sterkfontein Dam, South Africa',
    set: {
      folder: 'assets/panoramas/lake',
      shots: [
        { file: 'night', name: 'at night', rise: -1.4 },
        { file: 'dawn', name: 'at dawn', rise: -0.5 },
        { file: 'sunrise', name: 'at sunrise', rise: 0.12 },
        { file: 'morning', name: 'in the morning', day: 0.18 },
        { file: 'noon', name: 'at midday', day: 0.5 },
        { file: 'afternoon', name: 'in the afternoon', day: 0.67 },
        { file: 'late-afternoon', name: 'late in the afternoon', day: 0.85 },
        { file: 'sunset', name: 'at sunset', set: -0.12 },
        { file: 'dusk', name: 'at dusk', set: 0.45 },
        { file: 'night', name: 'at night', night: 0.2 },
      ],
    },
  },
  {
    id: 'bay',
    label: 'Photo: city and bay',
    place: 'Signal Hill, Cape Town',
    // Taken at dawn and at sunrise only: the two stand in for the rest of the day.
    startAt: (times) => times.sunrise + 0.15,
    set: {
      folder: 'assets/panoramas/bay',
      shots: [
        { file: 'dawn', name: 'at dawn', rise: -0.5 },
        { file: 'sunrise', name: 'at sunrise', rise: 0.15 },
        { file: 'sunrise', name: 'at sunrise', set: -1 },
        { file: 'dawn', name: 'at dawn', set: 0.5 },
      ],
    },
  },
];

function setOutside(id) {
  const option = OUTSIDE.find((o) => o.id === id) || OUTSIDE[0];
  state.outside = option.id;
  state.photoShot = null;
  tour?.setPhotoView(option.set || null);
  if (option.startAt) dayBar.set(option.startAt(sunTimes(dayBar.season)));
  if (state.view === 'inside') drawInside();
}

let tour = null;
let tourBlocks = null;
let tourGrounds = null;
let tourFloor = null;
let flatModel = null; // the interior itself, for its designs
function ensureTour() {
  if (tour) return tour;
  flatModel = buildEastGateFlat();
  tour = createViewer($('tour'), flatModel, {
    siteUrl: 'data/eastgate.json',
    light: { room: 'assets/hdri/lebombo_1k.hdr', sky: SKY_PROBE, turn: 0, shade: 1, shadows: 150 },
    subject: (world, data) => {
      tourGrounds = buildGrounds(world, data);
      tourBlocks = buildBlocks(world, data);
      tourBlocks.openAt(tourFloor);
    },
    hooks: {
      onFrame: (seconds) => tourGrounds?.tick(seconds),
      onPhoto: (shot) => {
        state.photoShot = shot;
        if (state.view === 'inside') drawInside();
      },
      onMode: (mode) => {
        if (mode === 'dollhouse') state.standing = 'whole';
        if (state.view === 'inside') drawInside();
      },
      onLook: (look) => {
        tourBlocks?.setNight(look.night);
        tourGrounds?.setNight(look.night);
        if (state.view !== 'inside' || !state.apt) return;
        const lit = sunTester(site, state.apt, dayBar.season)(dayBar.hour);
        dayBar.note(lit ? 'Direct sun on these windows' : look.elevation > 1 ? 'These windows are in shade' : '');
      },
    },
  });
  tour.setTime(dayBar.hour, dayBar.season);
  return tour;
}

function openTourAt(apt) {
  ensureTour();
  tourFloor = apt.floor;
  tourBlocks?.openAt(apt.floor);
}

// ---- Facts worked out from the model ------------------------------------------------------

const sunCache = new Map();
function sunFor(apt, season) {
  const key = `${apt.id}/${season.id}`;
  if (!sunCache.has(key)) sunCache.set(key, sunOnWindow(site, apt, season));
  return sunCache.get(key);
}
function sunSentence(apt, season) {
  const r = sunFor(apt, season);
  if (r.first == null) return 'no direct sun';
  return `${clockText(r.first)} to ${clockText(r.last + 1 / 12)}, ${r.hours.toFixed(1)} hours`;
}
const eyeHeight = (apt) => Math.round(floorY(apt.floor) + 1.6);
const aptTitle = (apt) => (apt.real ? `Apartment ${apt.number}` : `Apartment on floor ${apt.floor}`);

// ---- The floor plan, drawn from the same shapes the 3D interior is built from -----------------

function planSvg({ labelled = true, onRoom = null } = {}) {
  const p = planShapes();
  const K = 100; // drawn in centimetres, so that type sizes are ordinary numbers
  const X = (x) => Math.round((p.width - x) * K); // north is on the left, the window wall on top
  const Y = (z) => Math.round((p.depth - z) * K);
  const rect = ([x0, x1, z0, z1], props) => s('rect', { x: X(x1), y: Y(z1), width: Math.round((x1 - x0) * K), height: Math.round((z1 - z0) * K), ...props });
  const type = flats[0].type;
  const svg = h('svg', { viewBox: labelled ? '-110 -75 870 1145' : '-45 -20 740 1040', class: 'plan', role: 'img', 'aria-label': 'Floor plan of apartment type 2T1: living room with kitchen and balcony on one side, bedroom on the other, bathroom and hall at the entrance.' });
  svg.append(s('polygon', { points: p.outline.map(([x, z]) => `${X(x)},${Y(z)}`).join(' '), class: 'plan-floor' }));
  svg.append(rect(p.balcony, { class: 'plan-balcony' }));
  for (const f of p.fittings) svg.append(rect([f.x0, f.x1, f.z0, f.z1], { class: 'plan-fitting' }));
  for (const w of p.walls) svg.append(rect(w, { class: 'plan-wall' }));
  for (const w of p.sills) svg.append(rect(w, { class: 'plan-glass' }));
  if (!labelled) return svg;
  for (const label of p.labels) {
    const room = type.rooms.find((r) => r.id === label.id);
    const pick = (ev) => {
      if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      onRoom(label.id);
    };
    const hit = onRoom ? rect(ROOM_RECT[label.id], { class: 'plan-room', tabindex: 0, role: 'button', 'aria-label': `Stand in the ${room.name.toLowerCase()}`, onclick: pick, onkeydown: pick }) : null;
    svg.append(hit, s('text', { x: X(label.x), y: Y(label.z), class: 'plan-name' }, room.name), s('text', { x: X(label.x), y: Y(label.z) + 30, class: 'plan-area' }, `${room.area.toFixed(2)} m\u00b2`));
  }
  const [ex, ez] = p.entrance;
  svg.append(
    s('path', { d: `M${X(ex) - 16} ${Y(ez) + 50} L${X(ex)} ${Y(ez) + 22} L${X(ex) + 16} ${Y(ez) + 50} Z`, class: 'plan-mark' }),
    s('text', { x: X(ex), y: Y(ez) + 82, class: 'plan-area' }, 'Entrance'),
    s('text', { x: Math.round((p.width * K) / 2), y: -35, class: 'plan-area' }, 'East, across the courtyard'),
    s('path', { d: 'M-25 960 h-55 m0 0 l16 -12 m-16 12 l16 12', class: 'plan-north' }),
    s('text', { x: -52, y: 998, class: 'plan-area' }, 'North'),
  );
  return svg;
}

// ---- Screens ------------------------------------------------------------------------------------

const panel = $('panel');
const sheet = $('sheet');
const statusDot = (status) => h('i', { 'data-status': status });
const fact = (name, value) => h('div', {}, h('dt', { text: name }), h('dd', {}, value));

function compareButton(apt) {
  const on = state.compare.includes(apt.id);
  return h('button', { type: 'button', class: 'button button-quiet', 'aria-pressed': String(on), text: on ? 'In the comparison' : 'Add to compare', onclick: () => {
    state.compare = on ? state.compare.filter((id) => id !== apt.id) : [...state.compare, apt.id].slice(-4);
    render();
  } });
}

function drawApartments() {
  const apt = state.apt;
  const card = apt ? h('article', { class: 'sr-card' },
    h('div', { class: 'sr-card-plan' }, planSvg({ labelled: false })),
    h('div', {},
      h('h3', { text: aptTitle(apt) }),
      h('p', { class: 'sr-status' }, statusDot(apt.status), `${STATUS[apt.status].label}`),
      h('p', { text: `${apt.type.total} m², 1 bedroom, floor ${apt.floor}, faces east` }),
      h('p', { class: 'sr-soft', text: `Morning sun on 21 June: ${sunSentence(apt, SEASONS[0])}` }),
    ),
    h('div', { class: 'sr-actions' },
      h('button', { type: 'button', class: 'button button-accent', text: 'Open apartment', onclick: () => go('apartment') }),
      compareButton(apt),
    ),
  ) : h('p', { class: 'sr-soft', text: 'Tap an apartment on the building, or pick a floor here.' });
  const rows = [...flats].reverse().map((a) => h('li', {}, h('button', { type: 'button', class: 'sr-row', 'aria-pressed': String(a === apt), onclick: () => select(a) },
    statusDot(a.status),
    h('span', { text: `Floor ${a.floor}` }),
    h('span', { class: 'sr-soft', text: a.real ? 'A1-2/26, furnished' : `${a.type.total} m²` }),
    h('span', { text: STATUS[a.status].label }),
  )));
  panel.replaceChildren(
    h('h2', { text: 'Block A1, east side' }),
    h('p', { class: 'sr-soft', text: 'Type 2T1: one bedroom, 51.59 m² with the balcony. The same plan on eight floors, one above the other.' }),
    h('p', { class: 'sr-legend' },
      ...Object.entries(STATUS).map(([id, st]) => h('span', {}, statusDot(id), st.label)),
      h('span', { class: 'sr-soft', text: 'Sample data' }),
    ),
    card,
    h('ul', { class: 'sr-rows' }, rows),
  );
}

function drawApartment() {
  const apt = state.apt;
  const type = apt.type;
  sheet.dataset.kind = 'apartment';
  sheet.replaceChildren(
    h('div', { class: 'sr-sheet-text' },
      h('p', { class: 'sr-kicker', text: `Block A1, entrance 2, floor ${apt.floor}` }),
      h('h2', { text: aptTitle(apt) }),
      h('p', { class: 'sr-status' }, statusDot(apt.status), `${STATUS[apt.status].label} (sample data)`),
      h('dl', { class: 'sr-facts' },
        fact('Total area', `${type.total} m²`),
        fact('Living area', `${type.living} m²`),
        fact('Bedrooms', '1'),
        fact('Bathrooms', '1'),
        fact('Windows face', 'East'),
        fact('View height', `${eyeHeight(apt)} m above the courtyard`),
        fact('Direct sun, 21 June', sunSentence(apt, SEASONS[0])),
        fact('Direct sun, 21 December', sunSentence(apt, SEASONS[2])),
      ),
      h('div', { class: 'sr-actions' },
        h('button', { type: 'button', class: 'button button-accent', text: 'Window view', onclick: () => enterInside('window') }),
        h('button', { type: 'button', class: 'button button-ink', text: 'Walk through', onclick: () => enterInside('walk') }),
        compareButton(apt),
        h('button', { type: 'button', class: 'button button-quiet', text: 'Print floor plan', onclick: () => window.print() }),
        h('button', { type: 'button', class: 'button button-quiet', text: 'Back to the building', onclick: () => go('apartments') }),
      ),
      h('p', { class: 'sr-note' }, 'Redrawn from the developer’s plan of type 2T1, mirrored as this side of the block is built. The plan gives room areas, not wall lengths: those are measured from the drawing, to within about 5%. Furniture follows the photos of the furnished flat on floor 4. ',
        ...LISTINGS.flatMap(([text, href]) => [h('a', { href, target: '_blank', rel: 'noopener', text }), ' ']),
      ),
    ),
    h('figure', { class: 'sr-sheet-plan' },
      planSvg({ onRoom: (room) => enterInside('walk', ROOM_VIEW[room]) }),
      h('figcaption', { text: 'Tap a room to stand in it.' }),
    ),
  );
}

function drawCompare() {
  sheet.dataset.kind = 'compare';
  const list = state.compare.map((id) => byId.get(id));
  if (!list.length) {
    sheet.replaceChildren(h('div', { class: 'sr-sheet-text' },
      h('h2', { text: 'Nothing to compare yet' }),
      h('p', { text: 'Add up to four apartments from the list on the building and they line up here: floor, height of the view, hours of sun.' }),
      h('div', { class: 'sr-actions' }, h('button', { type: 'button', class: 'button button-accent', text: 'Choose apartments', onclick: () => go('apartments') })),
    ));
    return;
  }
  const row = (name, value) => h('tr', {}, h('th', { scope: 'row', text: name }), list.map((a) => h('td', {}, value(a))));
  sheet.replaceChildren(h('div', { class: 'sr-sheet-wide' },
    h('h2', { text: 'Compare apartments' }),
    h('div', { class: 'sr-table' }, h('table', {},
      h('thead', {}, h('tr', {}, h('td', {}), list.map((a) => h('th', { scope: 'col', text: aptTitle(a) })))),
      h('tbody', {},
        row('Status (sample)', (a) => h('span', { class: 'sr-status' }, statusDot(a.status), STATUS[a.status].label)),
        row('Floor', (a) => String(a.floor)),
        row('View height', (a) => `${eyeHeight(a)} m above the courtyard`),
        row('Total area', (a) => `${a.type.total} m²`),
        row('Rooms', () => '1 bedroom, 1 bathroom, balcony'),
        row('Windows face', (a) => a.faces),
        row('Direct sun, 21 June', (a) => sunSentence(a, SEASONS[0])),
        row('Direct sun, 21 December', (a) => sunSentence(a, SEASONS[2])),
        row('', (a) => h('div', { class: 'sr-actions' },
          h('button', { type: 'button', class: 'button button-ink', text: 'Open', onclick: () => go('apartment', a) }),
          h('button', { type: 'button', class: 'button button-quiet', text: 'Remove', onclick: () => { state.compare = state.compare.filter((id) => id !== a.id); render(); } }),
        )),
      ),
    )),
    h('p', { class: 'sr-note', text: 'Sun hours are worked out from the sun’s path over Skopje and the blocks across the courtyard, for the moment the sun reaches the window wall.' }),
  ));
}

function drawLocation() {
  const place = (name, detail) => h('li', {}, h('strong', { text: name }), h('span', { text: detail }));
  panel.replaceChildren(
    h('h2', { text: 'Where it stands' }),
    h('p', { class: 'sr-soft', text: `${PROJECT.place}. Distances measured on the map.` }),
    h('ul', { class: 'sr-places' },
      place('East Gate Mall', 'Next door, about 60 m west of block A1'),
      place('Gazi Baba forest park', 'Its edge is about 250 m north of the blocks'),
      place('Bulevar Aleksandar Makedonski', 'About 200 m north'),
      place('Bus stop Hotel Continental', 'About 220 m north-west'),
      place('Macedonia Square', 'The city centre, about 2 km west'),
      place('Vodno and the Millennium Cross', 'On the skyline, 6.2 km to the south-west'),
    ),
  );
}

function drawHighlights() {
  const firstSun = [1, 4, 8].map((floor) => {
    const r = sunFor(flats[floor - 1], SEASONS[2]);
    return `floor ${floor} at ${r.first == null ? 'no time' : clockText(r.first)}`;
  }).join(', ');
  const item = (title, text) => h('li', {}, h('strong', { text: title }), h('span', { text }));
  panel.replaceChildren(
    h('h2', { text: 'What to know' }),
    h('ul', { class: 'sr-places' },
      item('Four blocks around a courtyard', 'A1 and A2 climb in steps to 15 storeys, B1 and B2 to 13. Dark render, white and yellow balcony frames.'),
      item('One to four bedrooms', 'The developer lists some twenty plan types. This presentation opens one of them, 2T1, in full.'),
      item('Morning sun on the east side', `On the shortest day the sun clears the block opposite for ${firstSun}.`),
      item('The mall next door, the forest up the road', 'East Gate Mall is across the access road; Gazi Baba forest park starts 250 m north.'),
    ),
    h('h3', { text: 'What is real here, and what is not' }),
    h('p', { class: 'sr-soft', text: 'Real: the plan and its room areas, where the apartment sits and which way it faces, the surrounding buildings and satellite ground, the sun’s path. Estimated: wall lengths and storey heights. Sample only: availability, and the apartments on floors other than 4.' }),
    h('p', { class: 'sr-soft' }, h('a', { href: PROJECT.source, target: '_blank', rel: 'noopener', text: 'eastgateliving.mk' })),
  );
}

let galleryRun = 0;
function drawGallery() {
  sheet.dataset.kind = 'gallery';
  const apt = state.apt || byId.get('A1-2-4');
  const figures = VIEWPOINTS.map((vp) => {
    const img = h('img', { alt: `${vp.label}, 3D model`, width: 640, height: 400 });
    return { vp, img, node: h('button', { type: 'button', class: 'sr-shot', onclick: () => { state.apt = apt; enterInside(vp.id === 'window' || vp.id === 'balcony' ? 'window' : 'walk', vp.id); } }, img, h('span', { text: vp.label })) };
  });
  const stamp = h('span', { text: clockText(dayBar.hour) });
  sheet.replaceChildren(h('div', { class: 'sr-sheet-wide' },
    h('h2', { text: 'Gallery' }),
    h('p', {}, `Stills of the 3D flat on floor ${apt.floor} at `, stamp, '. Move the time above and they follow. Tap one to stand there.'),
    h('div', { class: 'sr-shots' }, figures.map((f) => f.node)),
    h('p', { class: 'sr-note' }, 'These are renders of the model, not photographs. The real flat: ', ...LISTINGS.flatMap(([text, href]) => [h('a', { href, target: '_blank', rel: 'noopener', text }), ' '])),
  ));
  const run = ++galleryRun;
  openTourAt(apt);
  tour.setPhotoView(null); // the stills are of the model
  tour.open(placement(site, apt));
  tour.close();
  const shoot = () => {
    if (run !== galleryRun || state.view !== 'gallery') return;
    stamp.textContent = clockText(dayBar.hour);
    for (const f of figures) f.img.src = tour.snapshot(f.vp.id, 640, 400);
  };
  Promise.all([tour.whenReady(), modelsLoaded()]).then(() => {
    shoot();
    setTimeout(shoot, 2600); // again once the photographs of the surfaces and the ground are in
  });
  drawGallery.refresh = shoot;
}

function drawInside() {
  const apt = state.apt;
  const chip = (id, label) => h('button', { type: 'button', class: 'viewpoint', 'aria-pressed': String(state.standing === id), text: label, onclick: () => stand(id) });
  const back = h('button', { type: 'button', class: 'viewpoint viewpoint-back', text: 'Back to apartment', onclick: () => go('apartment') });
  const swap = (kind, label) => h('button', { type: 'button', class: 'viewpoint viewpoint-back', text: label, onclick: () => { state.kind = kind; stand(kind === 'window' ? 'window' : 'entrance'); } });
  const option = OUTSIDE.find((o) => o.id === state.outside) || OUTSIDE[0];
  const sample = option.set
    ? `A 360° photograph of ${option.place}${state.photoShot ? `, taken ${state.photoShot.name}` : ''}: a sample, not the view from this apartment. `
    : '';
  $('designs').replaceChildren(
    h('span', { class: 'sr-outside-label', text: 'Design' }),
    ...(flatModel?.designs || []).map((d) => h('button', { type: 'button', class: 'viewpoint', 'aria-pressed': String(d.id === flatModel.design), title: d.about, text: d.label, onclick: () => { flatModel.setDesign(d.id); drawInside(); } })),
  );
  $('outside').hidden = state.standing === 'whole';
  $('outside').replaceChildren(
    h('span', { class: 'sr-outside-label', text: 'Outside the windows' }),
    ...OUTSIDE.map((o) => h('button', { type: 'button', class: 'viewpoint', 'aria-pressed': String(o.id === option.id), text: o.label, onclick: () => setOutside(o.id) })),
  );
  if (state.kind === 'window') {
    $('views').replaceChildren(chip('window', 'View 1: living room'), chip('balcony', 'View 2: balcony'), swap('walk', 'Walk the flat'), back);
    $('hint').textContent = option.set
      ? `${sample}Drag to look around, and move the time above.`
      : `From floor ${apt.floor}, ${eyeHeight(apt)} m up, looking east. Drag to look around, and move the time above.`;
  } else {
    $('views').replaceChildren(
      chip('whole', 'Whole flat'),
      ...VIEWPOINTS.filter((v) => v.id !== 'window' && v.id !== 'balcony').map((v) => chip(v.id, v.label)),
      swap('window', 'Window views'),
      back,
    );
    $('hint').textContent = state.standing === 'whole' ? 'Drag to turn the flat. Pick a place to stand inside.' : `${sample}Drag to look around. Click the floor to walk, or use the arrow keys.`;
  }
}

function stand(id) {
  state.standing = id;
  if (id === 'whole') tour.setMode('dollhouse');
  else tour.goTo(id);
  drawInside();
  writeHash();
}

function enterInside(kind, start = kind === 'window' ? 'window' : 'entrance') {
  const apt = state.apt || byId.get('A1-2-4');
  state.apt = apt;
  state.kind = kind;
  state.standing = start;
  state.view = 'inside';
  render();
  openTourAt(apt);
  tour.setTime(dayBar.hour, dayBar.season);
  tour.setPhotoView(OUTSIDE.find((o) => o.id === state.outside)?.set || null);
  tour.open(placement(site, apt), start);
}

function select(apt) {
  state.apt = apt;
  render();
}

function go(view, apt = state.apt) {
  if (state.view === 'inside' && view !== 'inside') {
    tour?.close();
    dayBar.note('');
  }
  if ((view === 'apartment') && !apt) view = 'apartments';
  const moved = view !== state.view;
  state.view = view;
  state.apt = apt;
  if (moved && SHOTS.includes(view)) flyTo(view);
  if (moved && view === 'apartment' && !fly) flyTo('apartments');
  render();
}

const MENU_OF = { apartment: 'apartments', inside: 'apartments' };
function render() {
  const { view, apt } = state;
  root.dataset.view = view;
  for (const b of $('menu').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.go === (MENU_OF[view] || view)));
  $('compare-count').textContent = `(${state.compare.length})`;
  $('intro').hidden = view !== 'overview';
  $('menu').hidden = view === 'inside';
  $('inside').hidden = view !== 'inside';
  aerial.hidden = view === 'inside';
  $('tour').hidden = view !== 'inside';
  labelLayer.hidden = view === 'inside';
  cellGroup.visible = view === 'apartments' || view === 'apartment';
  for (const mesh of cellMeshes) {
    const on = mesh.userData.apartment === apt;
    mesh.material.opacity = on ? 0.9 : 0.6;
    mesh.children[0].visible = on;
  }

  const inPanel = view === 'apartments' || view === 'location' || view === 'highlights';
  const inSheet = view === 'apartment' || view === 'compare' || view === 'gallery';
  panel.hidden = !inPanel;
  sheet.hidden = !inSheet;
  if (view !== 'gallery') galleryRun += 1;
  if (view === 'apartments') drawApartments();
  else if (view === 'location') drawLocation();
  else if (view === 'highlights') drawHighlights();
  else if (view === 'apartment') drawApartment();
  else if (view === 'compare') drawCompare();
  else if (view === 'gallery') drawGallery();
  else if (view === 'inside') drawInside();

  if (view === 'inside') {
    $('title').textContent = aptTitle(apt);
    $('subtitle').textContent = `East Gate Living, block A1, floor ${apt.floor}`;
  } else {
    $('title').textContent = PROJECT.name;
    $('subtitle').textContent = PROJECT.place;
  }
  writeHash();
}

function writeHash() {
  const { view, apt } = state;
  let hash = view;
  if (view === 'apartment' || (view === 'apartments' && apt)) hash += `/${apt.id}`;
  if (view === 'inside') hash += `/${apt.id}/${state.standing}`;
  history.replaceState(null, '', `#${hash}`);
}

function readHash() {
  const [view, id, standing] = location.hash.slice(1).split('/');
  const apt = byId.get(id) || null;
  if (view === 'inside' && apt) {
    state.apt = apt;
    const start = VIEWPOINTS.some((v) => v.id === standing) ? standing : 'window';
    enterInside(start === 'window' || start === 'balcony' ? 'window' : 'walk', start);
  } else if (['apartments', 'apartment', 'compare', 'location', 'gallery', 'highlights'].includes(view)) go(view, apt);
  else render();
}

// ---- Input ----------------------------------------------------------------------------------------

for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => go(b.dataset.go));
window.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (state.view === 'inside') go('apartment');
  else if (state.view === 'apartment') go('apartments');
  else if (state.view !== 'overview') go('overview');
});

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let press = null;
function cellAt(ev) {
  if (state.view !== 'apartments') return null;
  const r = aerial.getBoundingClientRect();
  pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObjects(cellMeshes, false)[0]?.object.userData.apartment || null;
}
aerial.addEventListener('pointerdown', (ev) => { press = { x: ev.clientX, y: ev.clientY }; });
aerial.addEventListener('pointermove', (ev) => { aerial.style.cursor = cellAt(ev) ? 'pointer' : ''; });
aerial.addEventListener('pointerup', (ev) => {
  if (!press || Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 6) return;
  const apt = cellAt(ev);
  if (apt) select(apt);
});

const dayBar = createDayBar($('daybar'), {
  hour: 9.5,
  onChange: (hour, season) => {
    lightAerial(hour, season);
    tour?.setTime(hour, season);
    if (state.view === 'gallery') {
      clearTimeout(drawGallery.timer);
      drawGallery.timer = setTimeout(() => drawGallery.refresh?.(), 350);
    }
  },
});
lightAerial(dayBar.hour, dayBar.season);

// The panels start below the top bar, however many lines it takes.
new ResizeObserver(([entry]) => root.style.setProperty('--top', `${Math.round(entry.contentRect.height)}px`)).observe(document.querySelector('.sr-top'));

function resize() {
  const w = aerial.clientWidth;
  const hgt = aerial.clientHeight;
  if (!w || !hgt) return;
  sizeRenderer(renderer, w, hgt);
  camera.aspect = w / hgt;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(aerial);

const clock = new THREE.Clock();
const projected = new THREE.Vector3();
let frames = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.1);
  if (++frames === 3) $('loading').hidden = true;
  if (state.view === 'inside') return;
  grounds.tick(clock.elapsedTime);
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / fly.seconds);
    const k = smooth(fly.t);
    camera.position.lerpVectors(fly.p0, fly.p1, k);
    controls.target.lerpVectors(fly.t0, fly.t1, k);
    camera.lookAt(controls.target);
    camera.fov = fly.f0 + (fly.f1 - fly.f0) * k;
    camera.updateProjectionMatrix();
    if (fly.t >= 1) {
      controls.minDistance = fly.min;
      controls.enabled = true;
      fly = null;
    }
  } else controls.update();
  renderer.render(scene, camera);

  const w = aerial.clientWidth;
  const hgt = aerial.clientHeight;
  for (const label of labels) {
    projected.copy(label.pos).project(camera);
    const show = label.views.includes(state.view) && projected.z < 1 && Math.abs(projected.x) < 0.96 && Math.abs(projected.y) < 0.9;
    label.node.hidden = !show;
    if (show) label.node.style.transform = `translate(-50%, -50%) translate(${((projected.x + 1) / 2) * w}px, ${((1 - projected.y) / 2) * hgt}px)`;
  }
}

resize();
{
  const home = shot('overview');
  camera.position.set(...home.pos);
  controls.target.set(...home.target);
  controls.minDistance = home.min;
}
readHash();
requestAnimationFrame(frame);
