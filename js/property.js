// The page for one demonstration listing (property.html?p=<id>): a house, a beach house or
// a cabin built from its plan in js/properties.js, to walk through at any time of day.
import { createViewer } from './viewer.js';
import { createDayBar } from './daybar.js';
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
const plan = PROPERTIES.find((p) => p.id === wanted) || PROPERTIES[0];
const interior = buildFromPlan(plan);
const floors = plan.floors || [];

const state = {
  standing: 'whole', // a viewpoint id, or 'whole' for the cutaway
  outside: plan.outside[0], // a key of OUTSIDE, or 'none'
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
$('credit').textContent = 'Demonstration listing: an invented property, not for sale. Furniture, materials and 360° photographs: Poly Haven (CC0). Sofa model © Wayfair, CC BY 4.0.';

const tour = createViewer($('tour'), interior, {
  siteUrl: null,
  ground: plan.ground,
  light: { room: 'assets/hdri/lebombo_1k.hdr', turn: 0, shade: 1 },
  hooks: {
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
new ResizeObserver(([entry]) => $('sr').style.setProperty('--top', `${Math.round(entry.contentRect.height)}px`)).observe(document.querySelector('.sr-top'));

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
const pill = (label, pressed, onclick, extra = '') => h('button', { type: 'button', class: `viewpoint ${extra}`, 'aria-pressed': String(!!pressed), text: label, onclick });

function drawHint() {
  const walking = state.standing !== 'whole';
  let text = walking ? 'Drag to look around. Click the floor, or use the arrow keys, to walk.' : 'Drag to turn the house. Choose a room below to step inside.';
  if (walking && plan.links?.length) text += ' Walk onto the stairs to change floor.';
  if (state.guide >= 0) text = `Guided tour, stop ${state.guide + 1} of ${plan.viewpoints.length}: ${plan.viewpoints[state.guide].label}. Touch the view to take over.`;
  else if (walking && state.shot) text += ` Outside is a 360° photograph of ${state.shot.name}, taken ${state.shot.when}: a sample view, not a real address.`;
  $('hint').textContent = text;
}

function draw() {
  const walking = state.standing !== 'whole';
  drawHint();

  const designs = $('designs');
  designs.replaceChildren(h('span', { class: 'sr-outside-label', text: 'Design' }));
  for (const d of interior.designs) designs.append(h('button', { type: 'button', class: 'viewpoint', 'aria-pressed': String(interior.design === d.id), title: d.about, text: d.label, onclick: () => setDesign(d.id) }));
  designs.hidden = interior.designs.length < 2 || state.sheet;

  const outside = $('outside');
  outside.replaceChildren(h('span', { class: 'sr-outside-label', text: 'Outside the windows' }));
  for (const id of plan.outside) outside.append(pill(OUTSIDE[id].label, state.outside === id, () => setOutside(id)));
  outside.append(pill('Open sky', state.outside === 'none', () => setOutside('none')));
  // With the details sheet open, only the row that closes it stays.
  outside.hidden = !walking || state.sheet;
  $('hint').hidden = state.sheet;

  const views = $('views');
  views.replaceChildren();
  views.hidden = state.sheet;
  if (walking) {
    views.append(pill('Whole house', false, () => { stopGuideQuietly(); stand('whole'); }, 'viewpoint-back'));
    for (const vp of plan.viewpoints) views.append(pill(vp.label, state.standing === vp.id, () => { stopGuideQuietly(); stand(vp.id); }));
  } else {
    views.append(pill('Step inside', false, () => stand(plan.viewpoints[0].id), 'pp-go'));
    if (floors.length > 1) {
      views.append(pill('All floors', state.cut === null, () => setCut(null)));
      floors.slice(0, -1).forEach((name, i) => views.append(pill(`${name} only`, state.cut === i, () => setCut(i))));
    }
  }

  $('tools').replaceChildren(
    state.guide >= 0 ? pill('Stop the tour', true, stopGuide) : pill('Guided tour', false, startGuide),
    pill('Details and plan', state.sheet, () => (state.sheet ? closeSheet() : openSheet())),
  );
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
      h('p', { class: 'sr-note', text: 'This is a demonstration listing. The property, its price and its address are invented to show how a presentation works; the views outside its windows are sample photographs of other places.' }),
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
tour.open({ yaw: 0 });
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
