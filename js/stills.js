// Cevahir Sky City as rendered pictures (stills.html).
//
// The pictures are made ahead of time (tools/render-skycity.py, in Blender) from a ring of
// places round the four towers, close enough together that dragging turns them like a model. This page knows where each was taken from, so it can lay the
// apartments over the picture: the same sample apartments as the 3D finder, worked out from
// the same outlines, each drawn where its stretch of facade falls in the picture and only
// where no tower stands in front of it.
import { PROJECT, TYPES, STATUS, STOREY, loadSite, ringOf, unitsOf } from './skycity.js';
import { drawDock } from './dock.js';
import { planButton, openPlan } from './flatplan.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}

const site = await loadSite('skycity');
const shots = await (await fetch('data/stills-skycity.json')).json();
const [W, H] = shots.size;
const TAN = Math.tan((shots.fov * Math.PI) / 360);
const ROOF = PROJECT.floors * STOREY + 1.2;

// Every tower has the same sample floors; its letter leads the numbers of its apartments.
const home = PROJECT.tower;
const towers = site.buildings.filter((b) => b.role === 'subject').sort((a, b) => a.name.localeCompare(b.name)).map((b) => {
  const ring = ringOf(b);
  PROJECT.tower = b.name;
  const units = unitsOf(ring).map((u) => ({ ...u, tower: b.name, pieces: piecesOf(u.slot.line) }));
  return { name: b.name, ring, units };
});
PROJECT.tower = home;
const units = towers.flatMap((t) => t.units);
const byId = new Map(units.map((u) => [u.id, u]));
const walls = towers.flatMap((t) => t.ring.edges.map((e) => [e.p.x, e.p.z, e.q.x - e.p.x, e.q.z - e.p.z]));

/** An apartment's stretch of facade in short pieces, so part of it can be hidden. */
function piecesOf(line) {
  const out = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.01) continue;
    const n = Math.ceil(len / 2.5);
    for (let k = 0; k < n; k++) {
      out.push({
        ax: a.x + ((b.x - a.x) * k) / n, az: a.z + ((b.z - a.z) * k) / n,
        bx: a.x + ((b.x - a.x) * (k + 1)) / n, bz: a.z + ((b.z - a.z) * (k + 1)) / n,
        nx: b.nx, nz: b.nz,
      });
    }
  }
  return out;
}

// ---- Where things fall in a picture -------------------------------------------------------
function camera(view) {
  const [ex, ey, ez] = view.eye;
  let f = [view.aim[0] - ex, view.aim[1] - ey, view.aim[2] - ez];
  const fl = Math.hypot(...f);
  f = f.map((v) => v / fl);
  let r = [-f[2], 0, f[0]]; // forward × up
  const rl = Math.hypot(...r);
  r = r.map((v) => v / rl);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { ex, ey, ez, f, r, u };
}

function project(cam, x, y, z) {
  const dx = x - cam.ex, dy = y - cam.ey, dz = z - cam.ez;
  const depth = dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2];
  const sx = (dx * cam.r[0] + dy * cam.r[1] + dz * cam.r[2]) / (depth * TAN * (W / H));
  const sy = (dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2]) / (depth * TAN);
  return `${((sx * 0.5 + 0.5) * W).toFixed(1)} ${((0.5 - sy * 0.5) * H).toFixed(1)}`;
}

/** Whether a tower stands between a point and the camera. */
function hidden(cam, x, y, z) {
  const dx = cam.ex - x, dy = cam.ey - y, dz = cam.ez - z;
  for (const [px, pz, wx, wz] of walls) {
    const det = wx * dz - wz * dx;
    if (Math.abs(det) < 1e-9) continue;
    const t = (wx * (pz - z) - wz * (px - x)) / det;
    if (t <= 0.002 || t >= 1) continue;
    const s = (dx * (pz - z) - dz * (px - x)) / det;
    if (s >= 0 && s <= 1 && y + dy * t < ROOF) return true;
  }
  return false;
}

/** The outline of an apartment in the picture: the parts of its facade that can be seen. */
function outline(cam, u) {
  const y0 = u.y0 + 0.1, y1 = u.y1 - 0.5, mid = (y0 + y1) / 2;
  let d = '';
  let run = [];
  const close = () => {
    if (run.length) {
      const low = [`${project(cam, run[0].ax, y0, run[0].az)}`, ...run.map((p) => project(cam, p.bx, y0, p.bz))];
      const high = [...run.map((p) => project(cam, p.bx, y1, p.bz)).reverse(), project(cam, run[0].ax, y1, run[0].az)];
      d += `M${[...low, ...high].join('L')}Z`;
    }
    run = [];
  };
  for (const p of u.pieces) {
    const mx = (p.ax + p.bx) / 2 + p.nx * 0.4, mz = (p.az + p.bz) / 2 + p.nz * 0.4;
    const seen = p.nx * (cam.ex - mx) + p.nz * (cam.ez - mz) > 0 && !hidden(cam, mx, mid, mz);
    if (seen && run.length && (run[run.length - 1].nx !== p.nx || run[run.length - 1].nz !== p.nz)) close();
    if (seen) run.push(p);
    else close();
  }
  close();
  return d;
}

// ---- What is asked for --------------------------------------------------------------------
const FLOORS = [['all', 'Any floor'], ['3-12', 'Floors 3 to 12'], ['13-22', 'Floors 13 to 22'], ['23-32', 'Floors 23 to 32'], ['33-42', 'Floors 33 to 42']];
const COMPASS = ['north', 'north-north-east', 'north-east', 'east-north-east', 'east', 'east-south-east', 'south-east', 'south-south-east',
  'south', 'south-south-west', 'south-west', 'west-south-west', 'west', 'west-north-west', 'north-west', 'north-north-west'];
const N = shots.views.length;
const pointOf = (view) => Math.round(view.bearing / 22.5) % 16; // the nearest of the sixteen compass points
const sideOf = (view) => COMPASS[pointOf(view)];
// It opens from the south-west, where the afternoon sun is behind the camera.
const state = { view: Math.round((225 / 360) * N) % N, tower: 'all', beds: 'any', floors: 'all', status: 'any', unit: null };
const asked = () => state.tower !== 'all' || state.beds !== 'any' || state.floors !== 'all' || state.status !== 'any';

function matches(u) {
  if (state.tower !== 'all' && u.tower !== state.tower) return false;
  if (state.beds !== 'any' && u.beds !== Number(state.beds)) return false;
  if (state.status !== 'any' && u.status !== state.status) return false;
  if (state.floors !== 'all') {
    const [lo, hi] = state.floors.split('-').map(Number);
    if (u.floor < lo || u.floor > hi) return false;
  }
  return true;
}

// ---- The picture --------------------------------------------------------------------------
// Each picture comes in two sizes. While the towers are being turned the half-size ones are
// shown, all of them fetched ahead in the background; the full one follows where it comes to rest.
const modest = Math.max(innerWidth, (innerHeight * W) / H) * devicePixelRatio <= 1300;
const fileOf = (view, light) => `assets/stills/skycity/${view.file}${light || modest ? '-s' : ''}.webp`;
const frames = [$('shot-a'), $('shot-b')];
let front = 0;
let wanted = 0;
let warmed = false;

function turnTo(index, light = false) {
  state.view = ((index % N) + N) % N;
  const view = shots.views[state.view];
  const file = fileOf(view, light);
  const ticket = ++wanted;
  draw();
  if (frames[front].dataset.file === file) return drawFlats();
  const next = frames[1 - front];
  next.src = file;
  next.decode().catch(() => {}).then(() => {
    if (ticket !== wanted) return; // a later turn has overtaken this one
    next.dataset.file = file;
    next.alt = `The towers seen from the ${sideOf(view)}`;
    next.classList.add('is-on');
    frames[front].classList.remove('is-on');
    front = 1 - front;
    $('loading').hidden = true;
    drawFlats();
    if (!warmed) warm();
  });
}

/** Fetches every half-size picture, the nearest sides first, one at a time. */
function warm() {
  warmed = true;
  const away = (i) => Math.min((i - state.view + N) % N, (state.view - i + N) % N);
  const order = shots.views.map((_, i) => i).sort((a, b) => away(a) - away(b));
  const next = () => {
    if (!order.length) return;
    const image = new Image();
    image.onload = image.onerror = next;
    image.src = fileOf(shots.views[order.shift()], true);
  };
  next();
}

function drawFlats() {
  const cam = camera(shots.views[state.view]);
  const paths = [];
  let shown = 0;
  for (const u of units) {
    if (!matches(u)) continue;
    const d = outline(cam, u);
    if (!d) continue;
    shown++;
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    path.dataset.id = u.id;
    path.style.setProperty('--c', u.status === 'sold' ? '#8e9197' : u.type.color);
    path.setAttribute('class', `is-${u.status}${state.unit === u ? ' is-on' : ''}`);
    paths.push(path);
  }
  $('flats').setAttribute('viewBox', `0 0 ${W} ${H}`);
  $('flats').setAttribute('preserveAspectRatio', 'xMidYMid slice');
  $('flats').replaceChildren(...paths);
  const all = units.filter(matches).length;
  $('hint').textContent = !all ? 'No apartment matches. Change one of the choices below.'
    : asked() ? `${all.toLocaleString('en')} ${all === 1 ? 'apartment matches' : 'apartments match'}, ${shown.toLocaleString('en')} on this side. Drag the picture to go round.`
      : `${all.toLocaleString('en')} sample apartments. Point at one, click it for its details, drag the picture to go round.`;
}

// ---- The bar, the legend, one apartment ---------------------------------------------------
function draw() {
  $('st').toggleAttribute('data-asked', asked());
  const choose = (key) => (value) => {
    state[key] = value;
    draw();
    drawFlats();
  };
  drawDock($('dock'), [
    { pick: 'Seen from the', key: 'view', step: true, value: String(pointOf(shots.views[state.view])), options: COMPASS.map((name, i) => [String(i), name.replace(/^./, (c) => c.toUpperCase())]), onPick: (v) => turnTo(Math.round((Number(v) * N) / 16)) },
    { pick: 'Tower', key: 'tower', value: state.tower, options: [['all', 'All four'], ...towers.map((t) => [t.name, `Tower ${t.name}`])], onPick: choose('tower') },
    { pick: 'Bedrooms', key: 'beds', value: state.beds, options: [['any', 'Any'], ...TYPES.map((t) => [String(t.beds), t.label])], onPick: choose('beds') },
    { pick: 'Floor', key: 'floors', value: state.floors, options: FLOORS, onPick: choose('floors') },
    { pick: 'Availability', key: 'status', value: state.status, options: [['any', 'All'], ...Object.entries(STATUS)], onPick: choose('status') },
    asked() && { button: 'Show all', key: 'clear', onClick: () => { Object.assign(state, { tower: 'all', beds: 'any', floors: 'all', status: 'any' }); draw(); drawFlats(); } },
  ]);
}

$('legend').replaceChildren(
  ...TYPES.map((t) => h('li', {}, h('span', { style: `background:${t.color}` }), t.label)),
  h('li', {}, h('span', { style: 'background:#8e9197' }), 'Sold'),
);

function select(u) {
  state.unit = u;
  history.replaceState(null, '', u ? `#${u.id}` : location.pathname + location.search);
  for (const path of $('flats').children) path.classList.toggle('is-on', !!u && path.dataset.id === u.id);
  const sheet = $('unit');
  sheet.hidden = !u;
  if (!u) return;
  const fact = (k, v) => h('div', {}, h('dt', { text: k }), h('dd', { text: v }));
  const note = h('p', { class: 'sr-note', hidden: true, text: 'In a real presentation this opens the enquiry form of the sales office. Nothing is sent from this demonstration.' });
  const where = `Tower ${u.tower}, floor ${u.floor}, facing ${u.faces}`;
  const tower = towers.find((t) => t.name === u.tower);
  const walk = `property.html?p=skycity&u=${u.id}`;
  const enlarge = () => openPlan(u, { where, ring: tower.ring, onFloor: tower.units.filter((o) => o.floor === u.floor), walk });
  sheet.replaceChildren(
    h('button', { type: 'button', class: 'fd-close', text: 'Close', onclick: () => select(null) }),
    h('p', { class: 'sr-kicker', text: where }),
    h('h2', { id: 'unit-title' }, h('span', { class: 'fd-chip', style: `background:${u.type.color}` }), u.id),
    h('p', { class: 'fd-price', text: u.status === 'free' ? 'Price on request' : STATUS[u.status] }),
    h('dl', { class: 'sr-facts' },
      fact('Bedrooms', String(u.beds)), fact('Bathrooms', String(u.baths)),
      fact('Living area', `${u.area} m²`), fact('Terrace', `${u.terrace} m²`),
      fact('Total', `${u.total} m²`), fact('Height', `${Math.round(u.y0 + 1.6)} m above the street`),
    ),
    h('div', { class: 'sr-actions' },
      h('a', { class: 'button button-accent', href: walk, text: 'Walk inside' }),
      u.tower === home ? h('a', { class: 'button button-quiet', href: `finder.html#${u.id}`, text: 'See it on the 3D model' }) : null,
      u.status === 'free' ? h('button', { type: 'button', class: 'button button-quiet', text: 'Register interest', onclick: () => { note.hidden = false; } }) : null,
    ),
    note,
    planButton(u, enlarge),
    h('p', { class: 'sr-note', text: 'A sample apartment: its size, layout and availability are invented for this demonstration.' }),
  );
}

// ---- Pointing, clicking, turning ----------------------------------------------------------
const stage = $('stage');
const tip = $('tip');
let drag = null;

function point(ev) {
  const u = !drag?.moved && ev.target instanceof SVGPathElement ? byId.get(ev.target.dataset.id) : null;
  tip.hidden = !u || ev.pointerType === 'touch';
  if (tip.hidden) return;
  tip.replaceChildren(h('strong', { text: u.id }), h('span', { text: `${u.type.label}, ${u.total} m², floor ${u.floor}` }), h('span', { text: STATUS[u.status] }));
  const box = stage.getBoundingClientRect();
  tip.style.left = `${Math.min(ev.clientX - box.left + 14, box.width - tip.offsetWidth - 8)}px`;
  tip.style.top = `${Math.max(8, ev.clientY - box.top - tip.offsetHeight - 12)}px`;
}

stage.addEventListener('pointerdown', (ev) => {
  if (ev.button) return;
  drag = { x: ev.clientX, from: state.view, moved: false, target: ev.target };
  stage.setPointerCapture(ev.pointerId);
});
stage.addEventListener('pointermove', (ev) => {
  if (!drag) return point(ev);
  const dx = ev.clientX - drag.x;
  if (Math.abs(dx) > 8) drag.moved = true;
  if (!drag.moved) return;
  tip.hidden = true;
  stage.classList.add('is-turning');
  const to = drag.from + Math.round(dx / Math.max(10, innerWidth / (N * 0.7))); // the towers follow the hand
  if ((((to - state.view) % N) + N) % N) turnTo(to, true);
});
const drop = (ev) => {
  if (!drag) return;
  const { moved, target } = drag;
  drag = null;
  stage.classList.remove('is-turning');
  if (moved) turnTo(state.view); // at rest: the full-size picture
  if (moved || ev.type === 'pointercancel') return;
  select(target instanceof SVGPathElement ? byId.get(target.dataset.id) : null);
};
stage.addEventListener('pointerup', drop);
stage.addEventListener('pointercancel', drop);
stage.addEventListener('pointerleave', () => { tip.hidden = true; });

document.addEventListener('keydown', (ev) => {
  if (ev.target instanceof HTMLSelectElement || ev.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
  if (ev.key === 'ArrowLeft') turnTo(state.view - 1);
  else if (ev.key === 'ArrowRight') turnTo(state.view + 1);
  else if (ev.key === 'Escape' && state.unit) select(null);
});

turnTo(state.view);
if (byId.has(location.hash.slice(1))) select(byId.get(location.hash.slice(1)));
