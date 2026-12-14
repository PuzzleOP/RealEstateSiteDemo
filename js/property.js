// The page for one demonstration listing (property.html?p=<id>): a house, a beach house or
// a cabin built from its plan in js/properties.js, to walk through at any time of day.
import { createViewer } from './viewer.js';
import { createDayBar } from './daybar.js';
import { drawDock } from './dock.js';
import { modelsLoaded } from './models.js';
import { buildFromPlan } from './plan.js';
import { PROPERTIES, OUTSIDE } from './properties.js';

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

const wanted = new URLSearchParams(location.search).get('p');
// ?p=skycity&u=D2402 (or ?p=tokyo&u=K2405) is an apartment of the finder: laid out from its
// numbers and set at its floor of the tower, with the city outside instead of a photograph.
const sky = wanted === 'skycity' || wanted === 'tokyo' ? await (await import('./skyflat.js')).openFlat(new URLSearchParams(location.search).get('u'), wanted) : null;
const plan = sky?.plan || PROPERTIES.find((p) => p.id === wanted) || PROPERTIES[0];
const interior = buildFromPlan(plan);
const floors = plan.floors || [];

const state = {
  standing: 'whole', // a viewpoint id, or 'whole' for the cutaway
  outside: plan.outside[0] || 'none', // a key of OUTSIDE, or 'none'
  shot: null,
  cut: null, // the storey the cutaway is opened down to
  guide: -1, // the stop of the guided tour, or -1 when it is not running
  sheet: false,
};

// The design asked for in the address (?d=harbour), or the first.
const askedDesign = new URLSearchParams(location.search).get('d');
if (interior.designs.some((d) => d.id === askedDesign)) interior.setDesign(askedDesign);

document.title = `${plan.name}: ${plan.kind.toLowerCase()} walk-through (demonstration)`;
$('title').textContent = plan.name;
$('subtitle').textContent = `${plan.kind}. ${plan.place}`;
$('credit').textContent = sky?.credit || 'Demonstration listing: an invented property, not for sale. Furniture, materials and 360° photographs: Poly Haven (CC0). Sofa model © Wayfair, CC BY 4.0.';
if (sky) {
  const back = document.querySelector('.pp-back');
  back.href = sky.back.href;
  back.textContent = sky.back.text;
}

const tour = createViewer($('tour'), interior, {
  siteUrl: sky?.siteUrl ?? null,
  subject: sky?.subject ?? null,
  ground: plan.ground,
  light: { room: 'assets/hdri/lebombo_1k.hdr', turn: 0, shade: 1, ...(sky ? { sky: sky.sky, shadows: 170 } : {}) },
  hooks: {
    onFrame: (seconds) => sky?.onFrame(seconds),
    onLook: (look) => sky?.onLook(look),
    onAttribution: (text) => {
      if (sky) $('credit').textContent = `${sky.credit} ${text}.`;
    },
    onPhoto: (shot) => {
      state.shot = shot;
      drawHint();
    },
    onMode: (mode) => {
      if (mode === 'dollhouse') state.standing = 'whole';
      draw();
    },
    onGrab: () => {
      if (state.guide >= 0) stopGuide();
    },
  },
});

const dayBar = createDayBar($('daybar'), {
  hour: plan.start?.hour ?? 10,
  onChange: (hour, season) => tour.setTime(hour, season),
});
new ResizeObserver(([entry]) => $('sr').style.setProperty('--top', `${entry.target.offsetHeight}px`)).observe(document.querySelector('.sr-top'));

// ---- Standing somewhere, or looking at the whole house -------------------------------
function stand(id) {
  state.standing = id;
  if (id === 'whole') tour.setMode('dollhouse');
  else tour.goTo(id);
  draw();
}

function setOutside(id) {
  state.outside = id;
  state.shot = null;
  tour.setPhotoView(id === 'none' ? null : OUTSIDE[id]);
  draw();
}

function setDesign(id) {
  interior.setDesign(id);
  const url = new URL(location.href);
  if (id === interior.designs[0].id) url.searchParams.delete('d');
  else url.searchParams.set('d', id);
  history.replaceState(null, '', url);
  // The stills in the details sheet are of the design before; make them again.
  if (state.sheet) openSheet();
  else draw();
}

function setCut(level) {
  state.cut = level;
  interior.showLevel(level);
  draw();
}

// ---- The guided tour: every viewpoint in turn, looking slowly round at each -----------
let guideTimer = 0;
function guideStep() {
  state.guide = (state.guide + 1) % plan.viewpoints.length;
  const vp = plan.viewpoints[state.guide];
  state.standing = vp.id;
  tour.goTo(vp.id);
  tour.setDrift(state.guide % 2 ? -0.085 : 0.085);
  draw();
  guideTimer = setTimeout(guideStep, 8500);
}
function startGuide() {
  closeSheet();
  state.guide = -1;
  guideStep();
}
function stopGuide() {
  clearTimeout(guideTimer);
  state.guide = -1;
  tour.setDrift(0);
  draw();
}

// ---- What is on screen ------------------------------------------------------------------
function drawHint() {
  const walking = state.standing !== 'whole';
  let text = walking ? 'Drag to look around. Click the floor, or use the arrow keys, to walk.' : `Drag to turn the ${sky ? 'apartment' : 'house'}. Choose a room in the bar below to step inside.`;
  if (walking && plan.links?.length) text += ' Walk onto the stairs to change floor.';
  if (state.guide >= 0) text = `Guided tour, stop ${state.guide + 1} of ${plan.viewpoints.length}: ${plan.viewpoints[state.guide].label}. Touch the view to take over.`;
  else if (walking && state.shot) text += ` Outside is a 360° photograph of ${state.shot.name}, taken ${state.shot.when}: a sample view, not a real address.`;
  $('hint').textContent = text;
}

function draw() {
  const walking = state.standing !== 'whole';
  const open = !state.sheet; // with the details sheet up, only the buttons that close it stay
  drawHint();
  $('hint').hidden = state.sheet;
  drawDock($('dock'), [
    open && {
      pick: walking ? 'Standing in' : 'Showing', key: 'room', step: true, value: state.standing,
      options: [['whole', plan.whole || 'Whole house'], ...plan.viewpoints.map((vp) => [vp.id, vp.label])],
      onPick: (id) => { stopGuideQuietly(); stand(id); },
    },
    open && !walking && floors.length > 1 && {
      pick: 'Floors', key: 'cut', value: state.cut === null ? 'all' : String(state.cut),
      options: [['all', 'All floors'], ...floors.slice(0, -1).map((name, i) => [String(i), `${name} only`])],
      onPick: (v) => setCut(v === 'all' ? null : Number(v)),
    },
    open && interior.designs.length > 1 && {
      pick: 'Design', key: 'design', value: interior.design,
      options: interior.designs.map((d) => [d.id, d.label]), onPick: setDesign,
    },
    open && walking && !sky && {
      pick: 'Outside the windows', key: 'outside', value: state.outside,
      options: [...plan.outside.map((id) => [id, OUTSIDE[id].label]), ['none', 'Open sky']], onPick: setOutside,
    },
    open && !walking && { button: 'Step inside', key: 'go', accent: true, onClick: () => stand(plan.viewpoints[0].id) },
    state.guide >= 0 ? { button: 'Stop the tour', key: 'guide', pressed: true, onClick: stopGuide } : { button: 'Guided tour', key: 'guide', onClick: startGuide },
    { button: 'Details and plan', key: 'sheet', pressed: !!state.sheet, onClick: () => (state.sheet ? closeSheet() : openSheet()) },
  ]);
}
function stopGuideQuietly() {
  if (state.guide < 0) return;
  clearTimeout(guideTimer);
  state.guide = -1;
  tour.setDrift(0);
}

// ---- The plan, drawn from the same description the model is built from ----------------------
function planDrawing(index) {
  const level = plan.levels[index];
  const K = 60; // pixels to a metre
  const { w, d } = plan.size;
  const pad = 30;
  const svg = s('svg', { class: 'plan', viewBox: `${-pad} ${-pad} ${w * K + pad * 2} ${d * K + pad * 2}`, role: 'img', 'aria-label': `Plan of ${floors[index] ? floors[index].toLowerCase() : 'the property'}` });
  for (const room of level.rooms) {
    const [x0, x1, z0, z1] = room.rect;
    svg.append(s('rect', { class: room.open ? 'plan-balcony pp-plan-open' : 'plan-floor', x: x0 * K, y: z0 * K, width: (x1 - x0) * K, height: (z1 - z0) * K }));
  }
  for (const [x0, x1, z0, z1] of interior.levels[index].marks) {
    svg.append(s('rect', { class: 'plan-fitting', x: x0 * K, y: z0 * K, width: (x1 - x0) * K, height: (z1 - z0) * K }));
  }
  for (const wall of level.walls) {
    const alongX = wall.a[1] === wall.b[1];
    const length = Math.abs(alongX ? wall.b[0] - wall.a[0] : wall.b[1] - wall.a[1]);
    const from = alongX ? Math.min(wall.a[0], wall.b[0]) : Math.min(wall.a[1], wall.b[1]);
    const flip = alongX ? wall.b[0] < wall.a[0] : wall.b[1] < wall.a[1];
    const line = alongX ? wall.a[1] : wall.a[0];
    const t = (wall.low ? 0.06 : wall.t ?? (wall.side ? 0.24 : 0.12)) * K;
    const bar = (u0, u1, cls, thick = t) => {
      if (u1 - u0 < 0.001) return;
      const a = (from + u0) * K;
      const len = (u1 - u0) * K;
      svg.append(s('rect', alongX ? { class: cls, x: a, y: line * K - thick / 2, width: len, height: thick } : { class: cls, x: line * K - thick / 2, y: a, width: thick, height: len }));
    };
    let u = 0;
    for (const gap of (wall.gaps || []).map((g) => ({ ...g, at: flip ? length - g.at - g.w : g.at })).sort((p, q) => p.at - q.at)) {
      bar(u, gap.at, 'plan-wall');
      if (gap.kind === 'window' || gap.kind === 'glass') bar(gap.at, gap.at + gap.w, 'plan-glass', t * 0.55);
      else if (gap.kind === 'entry') bar(gap.at, gap.at + gap.w, 'plan-fitting', t * 0.4);
      u = gap.at + gap.w;
    }
    bar(u, length, 'plan-wall');
  }
  for (const room of level.rooms) {
    if (!room.name || room.plan === false) continue;
    const [x0, x1, z0, z1] = room.rect;
    const area = (x1 - x0) * (z1 - z0);
    svg.append(
      s('text', { class: 'plan-name', x: ((x0 + x1) / 2) * K, y: ((z0 + z1) / 2) * K - 2, text: room.name }),
      s('text', { class: 'plan-area', x: ((x0 + x1) / 2) * K, y: ((z0 + z1) / 2) * K + 24, text: `${area.toFixed(area < 10 ? 1 : 0)} m²` }),
    );
  }
  return svg;
}

function openSheet() {
  stopGuideQuietly();
  state.sheet = true;
  const sheet = $('sheet');
  const shots = h('div', { class: 'sr-shots' });
  sheet.replaceChildren(
    h('div', { class: 'sr-sheet-text' },
      h('p', { class: 'sr-kicker', text: `${plan.kind}. ${plan.place}` }),
      h('h2', { id: 'sheet-title', text: plan.name }),
      h('p', { class: 'pp-price', text: plan.price }),
      h('p', { text: plan.about }),
      interior.designs.length > 1 ? h('div', { class: 'pp-designs' },
        h('p', { class: 'pp-designs-label', text: 'Shown in' }),
        h('div', { class: 'pp-designs-row' }, interior.designs.map((d) => h('button', { type: 'button', class: 'button button-quiet', 'aria-pressed': String(interior.design === d.id), text: d.label, onclick: () => setDesign(d.id) }))),
        h('p', { class: 'pp-designs-about', text: interior.designs.find((d) => d.id === interior.design).about }),
      ) : null,
      h('dl', { class: 'sr-facts' }, plan.facts.map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', { text: v })))),
      h('div', { class: 'sr-actions' },
        h('button', { type: 'button', class: 'button button-accent', text: 'Walk through it', onclick: () => { closeSheet(); stand(plan.viewpoints[0].id); } }),
        h('button', { type: 'button', class: 'button button-quiet', text: 'Close', onclick: closeSheet }),
      ),
      h('p', { class: 'sr-note', text: plan.note || 'This is a demonstration listing. The property, its price and its address are invented to show how a presentation works; the views outside its windows are sample photographs of other places.' }),
    ),
    h('div', { class: 'pp-plans' },
      plan.levels.map((_, i) => h('figure', { class: 'sr-sheet-plan' }, planDrawing(i), h('figcaption', { text: floors[i] ? `${floors[i]}. The view is at the bottom of the drawing.` : 'The view is at the bottom of the drawing.' }))),
    ),
    h('div', { class: 'pp-stills' }, h('h3', { text: 'Rooms' }), shots),
  );
  sheet.hidden = false;
  sheet.scrollTop = 0;
  draw();
  // Stills of every viewpoint at the hour on the clock, made a few at a time.
  const todo = [...plan.viewpoints];
  const next = () => {
    if (!state.sheet || !todo.length) return;
    const vp = todo.shift();
    const img = h('img', { alt: `${vp.label} of ${plan.name}`, width: 640, height: 400, src: tour.snapshot(vp.id) });
    shots.append(h('button', { type: 'button', class: 'sr-shot', onclick: () => { closeSheet(); stand(vp.id); } }, img, h('span', { text: vp.label })));
    setTimeout(next, 60);
  };
  setTimeout(next, 200);
}

function closeSheet() {
  if (!state.sheet) return;
  state.sheet = false;
  $('sheet').hidden = true;
  draw();
}
window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') closeSheet();
});

// ---- Start ------------------------------------------------------------------------------------
tour.open(sky?.placement ?? { yaw: 0 });
tour.setTime(dayBar.hour, dayBar.season);
setOutside(state.outside);
const start = location.hash.slice(1);
if (plan.viewpoints.some((v) => v.id === start)) stand(start);
// Once the first frame has painted, visitors can move around while furniture streams in.
const loading = $('loading');
requestAnimationFrame(() => requestAnimationFrame(() => {
  if (!loading.hidden) loading.classList.add('is-streaming');
}));
modelsLoaded().then(() => { loading.hidden = true; });
