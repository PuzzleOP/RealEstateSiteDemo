// Page logic: the scroll-driven approach to the hotel, the floor and room picker,
// the room tour overlay and the lazy-loaded map.
import { createExterior, CLIMB } from './exterior.js';
import { LEVELS, ROOM_TYPES, VENUES, unitsForLevel, levelSummary, landmarkDistances } from './data.js';
import { saveGoogleKey } from './config.js';
import { createStreetView, mapsUrl, satelliteUrl } from './streetview.js';
import { createDayBar } from './daybar.js';
import { drawDock } from './dock.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const el = {
  masthead: $('masthead'),
  track: $('top'),
  stage: $('stage'),
  canvas: $('exterior'),
  labels: $('map-labels'),
  hero: $('hero-copy'),
  counter: $('counter'),
  counterNumber: $('counter-number'),
  counterTitle: $('counter-title'),
  counterWhat: $('counter-what'),
  prompt: $('picker-prompt'),
  lift: $('lift'),
  liftButtons: $('lift-buttons'),
  panel: $('floor-panel'),
  tooltip: $('tooltip'),
  skipIntro: $('skip-intro'),
  fallback: $('stage-fallback'),
  tour: $('tour'),
  tourCanvas: $('tour-canvas'),
  tourTitle: $('tour-title'),
  tourSub: $('tour-sub'),
  tourHint: $('tour-hint'),
  tourLoading: $('tour-loading'),
  tourStreet: $('tour-street'),
  tourNote: $('tour-note'),
  tourCredit: $('tour-credit'),
  stageCredit: $('stage-credit'),
};

const state = {
  phase: 'intro', // intro | floors | rooms
  level: null,
  side: 'S',
  unit: null,
  climbLevel: null,
};

let exterior = null;
let tour = null;
let tourReturnFocus = null;
let placeUnit = null;

const PICK_ON = 0.97;
const PICK_OFF = 0.94;

function node(tag, props = {}, children = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const c of [].concat(children)) if (c) n.append(c);
  return n;
}

// ---- Scroll position -------------------------------------------------------------------

function pickerTop() {
  return el.track.offsetTop + el.track.offsetHeight - window.innerHeight;
}

function progress() {
  const total = el.track.offsetHeight - window.innerHeight;
  return total > 0 ? clamp(-el.track.getBoundingClientRect().top / total, 0, 1) : 1;
}

function jumpToPicker(instant = false) {
  window.scrollTo({ top: pickerTop() + 2, behavior: instant || reducedMotion ? 'instant' : 'smooth' });
}

function onScroll() {
  const p = progress();
  exterior?.setProgress(p);

  el.hero.style.opacity = String(1 - clamp((p - 0.03) / 0.1, 0, 1));
  const climbing = p > CLIMB.from - 0.05 && p < CLIMB.to + 0.07;
  const level = Math.round(clamp((p - CLIMB.from) / (CLIMB.to - CLIMB.from), 0, 1) * 6);
  el.counter.style.opacity = climbing ? '1' : '0';
  const climbLevel = climbing ? level : null;
  if (climbLevel !== state.climbLevel) {
    state.climbLevel = climbLevel;
    exterior?.setIntroLevel(climbLevel);
    if (climbLevel != null) {
      el.counterNumber.textContent = LEVELS[level].label;
      el.counterTitle.textContent = LEVELS[level].title;
      el.counterWhat.textContent = levelSummary(level);
    }
    syncLift();
  }
  el.skipIntro.hidden = p > 0.9;

  if (p >= PICK_ON && state.phase === 'intro') enterFloors();
  else if (p < PICK_OFF && state.phase !== 'intro') leavePicker();

  el.masthead.classList.toggle('is-solid', el.track.getBoundingClientRect().bottom <= el.masthead.offsetHeight + 1);
}

// ---- Picker ----------------------------------------------------------------------------

function enterFloors() {
  state.phase = 'floors';
  state.level = null;
  state.unit = null;
  exterior?.setMode('floors');
  exterior?.setPinnedLevel(null);
  el.panel.hidden = true;
  el.lift.classList.remove('is-raised');
  el.prompt.style.opacity = '1';
  syncLift();
}

function leavePicker() {
  state.phase = 'intro';
  state.level = null;
  state.unit = null;
  exterior?.setMode('intro');
  el.panel.hidden = true;
  el.lift.classList.remove('is-raised');
  el.prompt.style.opacity = '0';
  hideTooltip();
  syncLift();
}

function syncLift() {
  for (const b of el.liftButtons.children) {
    const lvl = Number(b.dataset.level);
    b.classList.toggle('is-current', state.phase === 'intro' && lvl === state.climbLevel);
    const selected = state.phase !== 'intro' && lvl === state.level;
    b.classList.toggle('is-selected', selected);
    b.setAttribute('aria-pressed', String(selected));
  }
}

function selectLevel(level) {
  if (state.phase === 'intro') {
    jumpToPicker(true);
    onScroll();
    if (state.phase === 'intro') enterFloors();
  }
  state.level = level;
  state.unit = null;
  el.prompt.style.opacity = '0';
  hideTooltip();
  if (LEVELS[level].guest) {
    state.phase = 'rooms';
    const hasSide = unitsForLevel(level).some((u) => u.isRoom && u.side === state.side);
    if (!hasSide) state.side = state.side === 'S' ? 'N' : 'S';
    exterior?.selectLevel(level, state.side);
  } else {
    state.phase = 'floors';
    exterior?.setMode('floors');
    exterior?.setPinnedLevel(level);
  }
  renderPanel();
  syncLift();
}

function selectUnit(unit) {
  if (!unit || !unit.isRoom) return;
  state.unit = unit;
  if (unit.side !== state.side) state.side = unit.side;
  exterior?.selectUnit(unit);
  history.replaceState(null, '', `#room-${unit.number}`);
  renderPanel();
  el.panel.querySelector('.room-card')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'instant' : 'smooth' });
}

function setSide(side) {
  if (state.side === side) return;
  state.side = side;
  state.unit = null;
  exterior?.setSide(side);
  exterior?.selectUnit(null);
  renderPanel();
}

function roomCard(unit) {
  const type = ROOM_TYPES[unit.type];
  const facts = [
    ['Size', type.size], ['Beds', type.beds], ['Sleeps', type.guests],
    ['View', unit.view], ['Layout', type.layout], ['Bathroom', type.bath],
  ];
  const dl = node('dl', { class: 'room-facts' });
  for (const [k, v] of facts) dl.append(node('dt', { text: k }), node('dd', { text: v }));
  const card = node('div', { class: 'room-card' }, [
    node('p', { class: 'room-card-number', text: `Room ${unit.number}, level ${unit.level}` }),
    node('h3', { text: type.name }),
    dl,
  ]);
  if (type.tour) {
    card.append(node('button', {
      class: 'button button-ink', type: 'button', id: 'step-inside', text: 'Step inside in 3D',
      onclick: (ev) => openTour(unit, ev.currentTarget),
    }));
  } else {
    card.append(node('p', {
      class: 'room-card-note',
      text: unit.level === 5
        ? 'The 3D walk-through covers the Deluxe Room. Choose a Deluxe Room on levels 1 to 4 to step inside.'
        : 'The 3D walk-through covers the Deluxe Room. Choose any Deluxe Room on this floor to step inside.',
    }));
  }
  return card;
}

function renderPanel() {
  const level = state.level;
  if (level == null) {
    el.panel.hidden = true;
    return;
  }
  const info = LEVELS[level];
  const kids = [
    node('div', { class: 'panel-top' }, [
      node('p', { class: 'label', text: info.guest ? '02 / Room' : '01 / Floor' }),
      node('button', { class: 'panel-back', type: 'button', text: 'All floors', onclick: enterFloors }),
    ]),
    node('h2', { text: info.title }),
    node('p', { class: 'panel-summary', text: levelSummary(level) }),
  ];

  if (info.guest) {
    const rooms = unitsForLevel(level).filter((u) => u.isRoom);
    const sides = [['S', 'Vodno side'], ['N', 'City side']].filter(([s]) => rooms.some((u) => u.side === s));
    if (sides.length > 1) {
      kids.push(node('div', { class: 'segmented panel-side', role: 'group', 'aria-label': 'Side of the building' },
        sides.map(([s, label]) => node('button', {
          type: 'button', text: label, 'aria-pressed': String(state.side === s), onclick: () => setSide(s),
        }))));
    }
    const grid = node('div', { class: 'room-grid', role: 'group', 'aria-label': `Rooms on ${info.title.toLowerCase()}` });
    for (const u of rooms.filter((r) => r.side === state.side)) {
      const type = ROOM_TYPES[u.type];
      grid.append(node('button', {
        class: `room-chip${u.type === 'deluxe' ? '' : ' is-suite'}`,
        type: 'button',
        text: u.number,
        'data-unit': u.id,
        'aria-pressed': String(state.unit?.id === u.id),
        'aria-label': `Room ${u.number}, ${type.name}, ${type.size}`,
        onclick: () => selectUnit(u),
        onpointerenter: () => exterior?.setHoverUnit(u),
        onpointerleave: () => exterior?.setHoverUnit(null),
        onfocus: () => exterior?.setHoverUnit(u),
        onblur: () => exterior?.setHoverUnit(null),
      }));
    }
    kids.push(grid);
    if (rooms.some((u) => u.type !== 'deluxe' && u.side === state.side)) {
      kids.push(node('div', { class: 'panel-legend' }, [
        node('span', { text: 'Deluxe Room' }),
        node('span', { class: 'legend-suite', text: 'Suite' }),
      ]));
    }
    kids.push(state.unit
      ? roomCard(state.unit)
      : node('p', { class: 'panel-summary', text: 'Choose a room here or click one on the facade. Drag the building sideways to move along it.' }));
    kids.push(node('p', { class: 'panel-note', text: 'The hotel does not publish its floor plans. Room positions and numbers are illustrative.' }));
  } else {
    const venue = VENUES.find((v) => v.name === info.summary) || VENUES.find((v) => v.where === info.title);
    const venues = level === 0 ? VENUES.filter((v) => v.where === 'Lobby level') : venue ? [venue] : [];
    for (const v of venues) {
      kids.push(node('div', { class: 'venue-card' }, [
        node('p', { text: v.text }),
        node('p', { class: 'hours', text: v.hours.join('. ') }),
      ]));
    }
    kids.push(node('p', { class: 'panel-summary', text: 'Guest rooms are on levels 1 to 5.' }));
  }

  el.panel.replaceChildren(...kids);
  el.panel.hidden = false;
  el.lift.classList.add('is-raised');
}

// ---- Tooltip ---------------------------------------------------------------------------

function showTooltip(title, text, ev) {
  if (!ev) return hideTooltip();
  el.tooltip.replaceChildren(node('strong', { text: title }), document.createTextNode(text));
  el.tooltip.hidden = false;
  const r = el.stage.getBoundingClientRect();
  const w = el.tooltip.offsetWidth;
  const h = el.tooltip.offsetHeight;
  const x = clamp(ev.clientX - r.left + 16, 8, r.width - w - 8);
  const y = clamp(ev.clientY - r.top - h - 14, 8, r.height - h - 8);
  el.tooltip.style.transform = `translate(${x}px, ${y}px)`;
}

function hideTooltip() {
  el.tooltip.hidden = true;
}

function describeUnit(u) {
  if (u.isRoom) {
    const t = ROOM_TYPES[u.type];
    return [`Room ${u.number}`, `${t.name}, ${t.size}`];
  }
  if (u.type === 'clover') return ['Restaurant Clover', 'Open 06:30 to midnight'];
  return ['Not a guest room', 'Lifts, stairs and service rooms'];
}

// ---- Stage -----------------------------------------------------------------------------

async function initStage() {
  for (const lvl of [...LEVELS].reverse()) {
    el.liftButtons.append(node('button', {
      class: 'lift-button',
      type: 'button',
      text: lvl.label,
      'data-level': lvl.id,
      'aria-pressed': 'false',
      'aria-label': `${lvl.title}: ${levelSummary(lvl.id)}`,
      title: `${lvl.title}: ${levelSummary(lvl.id)}`,
      onclick: () => selectLevel(lvl.id),
    }));
  }

  try {
    await Promise.race([
      document.fonts.load('104px Marcellus'),
      document.fonts.load('400 64px "Instrument Serif"'),
      new Promise((res) => setTimeout(res, 1500)),
    ]).catch(() => {});
    const res = await fetch('data/site.json');
    if (!res.ok) throw new Error(`site.json: ${res.status}`);
    const site = await res.json();
    exterior = createExterior(el.canvas, site, {
      onHoverLevel(level, ev) {
        if (level == null) return hideTooltip();
        showTooltip(LEVELS[level].title, levelSummary(level), ev);
      },
      onSelectLevel: selectLevel,
      onHoverUnit(unit, ev) {
        for (const chip of el.panel.querySelectorAll('.room-chip')) {
          chip.classList.toggle('is-hover', !!unit && chip.dataset.unit === unit.id);
        }
        if (!unit) return hideTooltip();
        const [title, text] = describeUnit(unit);
        showTooltip(title, text, ev);
      },
      onSelectUnit: selectUnit,
      onAttribution: (text) => { el.stageCredit.textContent = `${text}. Buildings © OpenStreetMap contributors.`; },
    });

    const centroid = (b) => {
      const pts = b.pts.slice(0, -1);
      return [pts.reduce((a, p) => a + p[0], 0) / pts.length, b.h + 8, pts.reduce((a, p) => a + p[1], 0) / pts.length];
    };
    const wide = (s) => s.mode === 'floors' || (s.mode === 'intro' && s.progress < 0.27);
    const named = { mall: 'Diamond Mall', 'Ramstore Mall': 'Ramstore Mall', 'Museum of the City of Skopje': 'Museum of the City of Skopje' };
    for (const b of site.buildings) {
      const text = b.role === 'mall' ? named.mall : named[b.name];
      if (!text || b.role === 'deck') continue;
      const label = node('span', { class: 'map-label', text });
      el.labels.append(label);
      exterior.addLabel(label, centroid(b), wide);
    }
    const hotelLabel = node('span', { class: 'map-label', text: 'Limak Skopje Luxury Hotel' });
    el.labels.append(hotelLabel);
    exterior.addLabel(hotelLabel, [-20, 34, 0], (s) => s.mode === 'intro' && s.progress < 0.2);
    const vodno = node('span', { class: 'map-label', text: 'Vodno and the Millennium Cross' });
    el.labels.append(vodno);
    exterior.addLabel(vodno, [-650, 905, 3900], (s) => s.mode !== 'intro');
  } catch (err) {
    console.error('3D stage failed to start', err);
    el.fallback.hidden = false;
    el.canvas.hidden = true;
  }
  onScroll();
  openLinkedRoom();
}

// A link such as #room-310 opens the picker on that room; #room-310-inside also opens the tour.
function openLinkedRoom() {
  const m = /^#room-(\d{3})(-inside)?$/.exec(location.hash);
  if (!m) return;
  const unit = LEVELS.flatMap((l) => unitsForLevel(l.id)).find((u) => u.number === m[1]);
  if (!unit) return;
  state.side = unit.side;
  selectLevel(unit.level);
  selectUnit(unit);
  if (m[2] && ROOM_TYPES[unit.type].tour) openTour(unit, null);
}

// ---- Room tour -------------------------------------------------------------------------

const HINTS = {
  dollhouse: 'Drag to turn the model, scroll or pinch to zoom. Choose a place below to stand in the room.',
  walk: 'Drag to look around. Click the floor to walk there, or use W A S D and the arrow keys.',
};

function syncTourMode(mode) {
  $('tour-cutaway').setAttribute('aria-pressed', String(mode === 'dollhouse'));
  $('tour-walk').setAttribute('aria-pressed', String(mode === 'walk'));
  el.tourHint.textContent = HINTS[mode];
  markViewpoint(mode === 'dollhouse' ? null : tourAt);
}

// The bar under the room: where you stand (or the cutaway model) and the design, one field each.
let tourRoom = null;
let tourAt = null; // a viewpoint id, or null for the cutaway model and for walking freely
function markViewpoint(id) {
  tourAt = id;
  if (!tour || !tourRoom) return;
  const walking = tour.mode === 'walk';
  drawDock($('tour-dock'), [
    {
      pick: walking ? 'Standing at' : 'Showing', key: 'place', step: true, value: tourAt ?? (walking ? 'free' : 'model'),
      options: [['model', 'Cutaway model'], ...tour.viewpoints.map((vp) => [vp.id, vp.label]), ...(walking && !tourAt ? [['free', 'Where you walked to']] : [])],
      onPick: (place) => {
        if (place === 'model') tour.setMode('dollhouse');
        else if (place !== 'free') { tour.goTo(place); markViewpoint(place); }
      },
    },
    tourRoom.designs.length > 1 && {
      pick: 'Design', key: 'design', value: tourRoom.design,
      options: tourRoom.designs.map((d) => [d.id, d.label]),
      onPick: (design) => { tourRoom.setDesign(design); markViewpoint(tourAt); },
    },
  ]);
}

async function openTour(unit, returnFocus) {
  const type = ROOM_TYPES[unit.type];
  tourReturnFocus = returnFocus || null;
  el.tourTitle.textContent = `${type.name} ${unit.number}`;
  el.tourSub.textContent = `${type.size}, level ${unit.level}, ${unit.view.toLowerCase()}`;
  el.tour.hidden = false;
  document.documentElement.style.overflow = 'hidden';
  exterior?.setPaused(true);
  $('tour-close').focus();

  try {
    if (!tour) {
      el.tourLoading.hidden = false;
      el.tourLoading.textContent = 'Preparing the room';
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const [{ createViewer }, deluxe] = await Promise.all([import('./viewer.js'), import('./interior-deluxe.js')]);
      placeUnit = deluxe.deluxePlacement;
      const room = deluxe.buildDeluxe();
      tour = createViewer(el.tourCanvas, room, {
        hooks: {
          onMode: syncTourMode,
          onPov: (heading, pitch, hfov) => street.setPov(heading, pitch, hfov),
          onAttribution: (text) => {
            imageryCredit = `${text}. Buildings © OpenStreetMap contributors.`;
            if (windowView === 'model') el.tourCredit.textContent = imageryCredit;
          },
          onLook: (look, sun) => dayBar.note(sun.onWindow ? 'Direct sun on this window' : look.up > 0.5 ? 'This window is in shade' : ''),
        },
      });
      tour.setTime(dayBar.hour, dayBar.season);
      tourRoom = room;
      markViewpoint(null);
    }
    tour.open(placeUnit(unit));
    showWindowModel();
    el.tourLoading.hidden = true;
  } catch (err) {
    console.error('Room tour failed to start', err);
    el.tourLoading.hidden = false;
    el.tourLoading.textContent = 'The 3D room could not start in this browser. Go back to the building to keep exploring.';
  }
}

// ---- What is outside the window: the 3D surroundings, or Google Street View ---------------

const street = createStreetView(el.tourStreet, {
  onAuthFailure: () => {
    showWindowModel();
    showStreetNote('auth');
  },
});
let windowView = 'model';
let imageryCredit = '';

function pressWindowView() {
  $('tour-view-model').setAttribute('aria-pressed', String(windowView === 'model'));
  $('tour-view-street').setAttribute('aria-pressed', String(windowView === 'street'));
}

function showWindowModel() {
  windowView = 'model';
  street.hide();
  tour?.setWindowView('model');
  el.tourNote.hidden = true;
  el.tourCredit.textContent = imageryCredit;
  pressWindowView();
}

const STREET_NOTES = {
  'no-key': ['Street View needs a Google Maps key',
    'Google only serves Street View and its satellite imagery to a Google Maps Platform key. Paste a browser key with the Maps JavaScript API enabled (add the Map Tiles API for Google satellite on the ground). It is kept in this browser only. You can also put it in js/config.js.'],
  auth: ['Google did not accept that key',
    'Check that the key is correct, that the Maps JavaScript API is enabled for it, and that this address is allowed in its website restrictions.'],
  load: ['Google Maps did not load', 'Check the connection and try again.'],
  'no-pano': ['No Street View here', 'Google has no outdoor Street View imagery within 150 m of this window.'],
};

function showStreetNote(code) {
  const geo = tour?.windowGeo();
  const [title, text] = STREET_NOTES[code] || STREET_NOTES.load;
  const parts = [node('h3', { text: title }), node('p', { text })];
  if (code === 'no-key' || code === 'auth') {
    const input = node('input', { type: 'text', id: 'street-key', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Google Maps key', placeholder: 'Google Maps key' });
    parts.push(node('form', {
      class: 'key-form',
      onsubmit: (ev) => {
        ev.preventDefault();
        const key = input.value.trim();
        if (!key) return;
        saveGoogleKey(key);
        // The Maps script reads its key once per page, so start again on this room.
        location.reload();
      },
    }, [input, node('button', { class: 'button button-paper', type: 'submit', text: 'Use this key' })]));
  }
  const links = node('p', { class: 'note-links' });
  if (geo) {
    links.append(
      node('a', { href: mapsUrl(geo), target: '_blank', rel: 'noopener', text: 'Open this window\u2019s Street View in Google Maps' }),
      node('a', { href: satelliteUrl(geo), target: '_blank', rel: 'noopener', text: 'Open the satellite view' }),
    );
  }
  parts.push(links, node('button', { class: 'button button-line', type: 'button', text: 'Close', onclick: () => { el.tourNote.hidden = true; $('tour-view-street').focus(); } }));
  el.tourNote.replaceChildren(...parts);
  el.tourNote.hidden = false;
  el.tourNote.querySelector('input, a, button')?.focus();
}

async function showWindowStreet() {
  if (!tour) return;
  const geo = tour.windowGeo();
  if (!street.hasKey()) {
    showStreetNote('no-key');
    return;
  }
  el.tourNote.hidden = true;
  el.tourCredit.textContent = 'Finding Street View';
  try {
    const found = await street.show(geo);
    windowView = 'street';
    tour.setWindowView('street');
    el.tourCredit.textContent = `Google Street View from the street below this window${found.date ? `, ${found.date}` : ''}. ${found.copyright}`;
    pressWindowView();
    // Street View only shows through the glass, so stand at the window.
    tour.goTo('window');
    markViewpoint('window');
  } catch (err) {
    showWindowModel();
    showStreetNote(err.code || 'load');
  }
}

$('tour-view-model').addEventListener('click', showWindowModel);
$('tour-view-street').addEventListener('click', showWindowStreet);

function closeTour() {
  if (el.tour.hidden) return;
  tour?.close();
  dayBar.stop();
  street.hide();
  el.tour.hidden = true;
  document.documentElement.style.overflow = '';
  exterior?.setPaused(false);
  (tourReturnFocus && document.contains(tourReturnFocus) ? tourReturnFocus : $('step-inside'))?.focus();
}

$('tour-close').addEventListener('click', closeTour);
$('tour-cutaway').addEventListener('click', () => tour?.setMode('dollhouse'));
$('tour-walk').addEventListener('click', () => {
  tour?.setMode('walk');
  markViewpoint('entrance');
});
const dayBar = createDayBar($('tour-daybar'), {
  hour: 19.5,
  onChange: (hour, season) => tour?.setTime(hour, season),
});
el.tourCanvas.addEventListener('pointerdown', () => {
  if (tour?.mode === 'walk') markViewpoint(null);
});

document.addEventListener('keydown', (ev) => {
  if (el.tour.hidden) {
    if (ev.key === 'Escape' && state.phase === 'rooms') enterFloors();
    return;
  }
  if (ev.key === 'Escape') {
    closeTour();
  } else if (ev.key === 'Tab') {
    // Keep keyboard focus inside the open tour.
    const items = [...el.tour.querySelectorAll('button, input, a[href]')].filter((b) => b.offsetParent !== null);
    const first = items[0];
    const last = items[items.length - 1];
    if (ev.shiftKey && document.activeElement === first) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && document.activeElement === last) {
      ev.preventDefault();
      first.focus();
    }
  }
});

// ---- Everything else on the page -----------------------------------------------------------

for (const a of document.querySelectorAll('[data-jump="picker"]')) {
  a.addEventListener('click', (ev) => {
    ev.preventDefault();
    jumpToPicker();
  });
}
el.skipIntro.addEventListener('click', () => jumpToPicker());

const list = $('distance-list');
for (const d of landmarkDistances()) {
  list.append(node('li', {}, [node('span', { text: d.name }), node('span', { text: d.text })]));
}

function initMapWhenNear() {
  const mapEl = $('map');
  const io = new IntersectionObserver(async (entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    try {
      const { createMap } = await import('./map.js');
      const map = await createMap(mapEl);
      const hotelBtn = $('map-hotel');
      const centarBtn = $('map-centar');
      const press = (which) => {
        hotelBtn.setAttribute('aria-pressed', String(which === 'hotel'));
        centarBtn.setAttribute('aria-pressed', String(which === 'centar'));
      };
      hotelBtn.addEventListener('click', () => { map.showHotel(); press('hotel'); });
      centarBtn.addEventListener('click', () => { map.showCentar(); press('centar'); });
      $('layer-boundary').addEventListener('change', (ev) => map.toggleBoundary(ev.target.checked));
      $('layer-buildings').addEventListener('change', (ev) => map.toggleBuildings(ev.target.checked));
    } catch (err) {
      console.error('Map failed to load', err);
      mapEl.textContent = 'The map could not load. Check the connection and reload the page.';
      mapEl.style.cssText += 'display:grid;place-items:center;padding:2rem;text-align:center;';
    }
  }, { rootMargin: '700px 0px' });
  io.observe(mapEl);
}

window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);
initMapWhenNear();
initStage();
