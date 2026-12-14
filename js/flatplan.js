// The drawn plan of a sample apartment in the towers: small on the card of an apartment, and
// large in a pop-up where it can be studied, with the size of every room and its place on the
// floor. The arithmetic here is also what the walk-through builds the apartment from
// (js/skyflat.js), so the drawing and the model agree.
import { coreOf } from './skycity.js';

const SVG = 'http://www.w3.org/2000/svg';
const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function h(tag, props = {}, ...children) {
  const node = props.svg ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false || k === 'svg') continue;
    if (k === 'class') node.setAttribute('class', v);
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}
const s = (tag, props, ...children) => h(tag, { ...props, svg: true }, ...children);

/**
 * The rooms of a unit: metres, x along the facade, z from the corridor (0) to the windows.
 * Living room and bedrooms take the window side; bathroom, hall and a second shower room
 * the corridor side; the terrace runs along the whole facade.
 */
export function layoutOf(u) {
  const W = Math.sqrt(u.area * (1.1 + 0.35 * u.beds));
  const depth = u.area / W;
  const back = Math.max(2.2, depth * 0.36); // depth of the corridor side
  const ensuite = u.baths > 1;
  const widths = u.beds - 1 + (ensuite ? 1.25 : 1);
  const bedW = Math.min(3.6, (W * (u.beds >= 3 ? 0.56 : 0.52)) / widths);
  const mainW = ensuite ? bedW * 1.25 : bedW;
  const liveW = W - bedW * (u.beds - 1) - mainW;
  const bathW = clamp(liveW - 2.5, 1.9, 2.6);
  const showerW = ensuite ? mainW - 1.25 : 0;
  const deck = Math.max(1.25, u.terrace / W);

  const bedrooms = [];
  for (let i = 0; i < u.beds; i++) {
    const main = i === u.beds - 1;
    const x0 = liveW + i * bedW;
    bedrooms.push({ name: u.beds === 1 ? 'Bedroom' : main ? 'Main bedroom' : `Bedroom ${u.beds - i}`, x0, x1: main ? W : x0 + bedW, main });
  }
  const rooms = [
    { name: 'Living room and kitchen', rect: [0, liveW, back, depth] },
    ...bedrooms.map((b) => ({ name: b.name, rect: [b.x0, b.x1, back, depth] })),
    { name: 'Bathroom', rect: [0, bathW, 0, back], wet: true },
    { name: 'Hall', rect: [bathW, W - showerW, 0, back] },
    ...(ensuite ? [{ name: 'Shower room', rect: [W - showerW, W, 0, back], wet: true }] : []),
    { name: 'Terrace', rect: [0, W, depth, depth + deck], open: true },
  ].map((room) => ({ ...room, rect: room.rect.map(r2) }));
  const openX = r2(bathW + 0.3); // the way in from the hall to the living room
  const openW = r2(Math.min(1.3, liveW - bathW - 1.5));
  return { W: r2(W), depth: r2(depth), back: r2(back), deck: r2(deck), liveW: r2(liveW), bathW: r2(bathW), showerW: r2(showerW), openX, openW, ensuite, bedrooms, rooms };
}

/** The walls of that layout, with their doors, openings and glass. */
export function wallsOf(L) {
  const { W, depth: D, back: B, liveW, bathW, showerW, openX, openW, ensuite, bedrooms } = L;
  const glass = (at, w) => ({ at: r2(at), w: r2(w), kind: 'glass', head: 2.45 });
  const facade = [glass(0.3, 0.9), { at: 1.2, w: 1.0, kind: 'open', head: 2.45 }, glass(2.2, liveW - 2.2 - 0.35)];
  for (const b of bedrooms) facade.push(glass(b.x0 + 0.45, b.x1 - b.x0 - 0.9));
  const divide = [{ at: openX, w: openW, kind: 'open', head: 2.3 }];
  for (const b of bedrooms) divide.push({ at: r2(b.x0 + (b.main && ensuite ? 0.22 : 0.15)), w: 0.85, kind: 'door' });
  if (ensuite) divide.push({ at: r2(W - showerW + 0.25), w: 0.8, kind: 'door' });
  return [
    { a: [0, 0], b: [W, 0], side: 'north', gaps: [{ at: r2(bathW + 0.45), w: 0.95, kind: 'entry' }] },
    { a: [0, 0], b: [0, D], side: 'west' },
    { a: [W, 0], b: [W, D], side: 'east' },
    { a: [0, D], b: [W, D], side: 'south', gaps: facade },
    { a: [0, B], b: [W, B], gaps: divide },
    { a: [bathW, 0], b: [bathW, B], gaps: [{ at: r2(B - 1.0), w: 0.8, kind: 'door' }] },
    ...bedrooms.map((b) => ({ a: [r2(b.x0), B], b: [r2(b.x0), D] })),
    ...(ensuite ? [{ a: [r2(W - showerW), 0], b: [r2(W - showerW), B] }] : []),
  ];
}

const sizeOf = (room) => [room.rect[1] - room.rect[0], room.rect[3] - room.rect[2]];
const areaOf = (room) => sizeOf(room)[0] * sizeOf(room)[1];
const sqm = (n) => `${n.toFixed(n < 10 ? 1 : 0)} m²`;

/** The plan as a drawing. `big` adds the size of each room and of the whole apartment. */
export function drawPlan(u, { big = false } = {}) {
  const L = layoutOf(u);
  const { W, depth, deck, rooms } = L;
  const fs = big ? Math.max(W, depth + deck) / 50 : W / 30; // letters the same size on screen, however wide the apartment
  const pad = big ? { l: 0.6, t: 1.5, r: 1.9, b: 1.7 } : { l: 0.5, t: 0.5, r: 0.5, b: 0.5 };
  const svg = s('svg', {
    class: big ? 'fd-layout fd-layout-big' : 'fd-layout', 'font-size': fs.toFixed(3), role: 'img',
    viewBox: `${-pad.l} ${-pad.t} ${W + pad.l + pad.r} ${depth + deck + pad.t + pad.b}`,
    'aria-label': `Sample layout: ${rooms.map((r) => `${r.name.toLowerCase()} ${Math.round(r.open ? u.terrace : areaOf(r))} square metres`).join(', ')}.`,
  });

  rooms.forEach((r, i) => {
    const [x0, x1, z0, z1] = r.rect;
    svg.append(s('rect', { class: r.open ? 'fd-layout-deck' : r.wet ? 'fd-layout-room fd-layout-wet' : 'fd-layout-room', 'data-room': i, x: x0, y: z0, width: x1 - x0, height: z1 - z0 }));
  });

  // Walls, broken where there is a door, an opening or glass.
  for (const wall of wallsOf(L)) {
    const alongX = wall.a[1] === wall.b[1];
    const length = Math.abs(alongX ? wall.b[0] - wall.a[0] : wall.b[1] - wall.a[1]);
    const from = alongX ? wall.a[0] : wall.a[1];
    const line = alongX ? wall.a[1] : wall.a[0];
    const t = wall.side ? 0.24 : 0.12;
    const bar = (u0, u1, cls, thick = t) => {
      if (u1 - u0 < 0.001) return;
      svg.append(s('rect', alongX ? { class: cls, x: from + u0, y: line - thick / 2, width: u1 - u0, height: thick } : { class: cls, x: line - thick / 2, y: from + u0, width: thick, height: u1 - u0 }));
    };
    let at = 0;
    for (const gap of [...(wall.gaps || [])].sort((p, q) => p.at - q.at)) {
      bar(at, gap.at, 'fd-layout-wall');
      if (gap.kind === 'glass') bar(gap.at, gap.at + gap.w, 'fd-layout-glass', t * 0.5);
      if (gap.kind === 'door' || gap.kind === 'entry') {
        // The leaf standing open and the quarter circle it sweeps: into the room on a wall
        // along the facade, into the bathroom on the one wall that runs the other way.
        const hinge = alongX ? [from + gap.at, line] : [line, from + gap.at + gap.w];
        const arc = Array.from({ length: 9 }, (_, k) => {
          const a = (k / 8) * (Math.PI / 2);
          return alongX ? [hinge[0] + Math.sin(a) * gap.w, hinge[1] + Math.cos(a) * gap.w] : [hinge[0] - Math.cos(a) * gap.w, hinge[1] - Math.sin(a) * gap.w];
        });
        svg.append(s('path', { class: 'fd-layout-door', d: `M${hinge.join(' ')} L${arc.map((p) => p.map((n) => n.toFixed(3)).join(' ')).join(' L')}` }));
      }
      at = gap.at + gap.w;
    }
    bar(at, length, 'fd-layout-wall');
  }

  rooms.forEach((r) => {
    const [x0, x1, z0, z1] = r.rect;
    const [w, d] = sizeOf(r);
    if (!big && r.name === 'Hall' && w < fs * 4) return;
    const words = r.open ? [`${r.name} ${u.terrace} m²`] : r.name === 'Living room and kitchen' ? ['Living room', 'and kitchen'] : w < fs * r.name.length * 0.62 && r.name.includes(' ') ? r.name.split(' ') : [r.name];
    const lines = [...words.map((text) => ({ text })), ...(r.open ? [] : [{ text: sqm(areaOf(r)), cls: 'fd-layout-area' }]), ...(big && !r.open ? [{ text: `${w.toFixed(2)} × ${d.toFixed(2)} m`, cls: 'fd-layout-area' }] : [])];
    const top = (z0 + z1) / 2 - ((lines.length - 1) * fs * 1.25) / 2 + fs * 0.35;
    lines.forEach((line, i) => svg.append(s('text', { class: line.cls, x: (x0 + x1) / 2, y: top + i * fs * 1.25, text: line.text })));
  });

  if (big) {
    const entry = L.bathW + 0.45 + 0.95 / 2;
    const below = depth + deck + 0.75;
    const beside = W + 0.75;
    svg.append(
      s('text', { class: 'fd-layout-area', x: entry, y: -0.75, text: 'Way in, from the corridor' }),
      s('path', { class: 'fd-layout-mark', d: `M${entry - 0.16} -0.55 L${entry + 0.16} -0.55 L${entry} -0.25 Z` }),
      s('path', { class: 'fd-layout-dim', d: `M0 ${below} H${W} M0 ${below - 0.18} V${below + 0.18} M${W} ${below - 0.18} V${below + 0.18}` }),
      s('text', { class: 'fd-layout-area', x: W / 2, y: below + fs * 1.3, text: `${W.toFixed(2)} m along the windows` }),
      s('path', { class: 'fd-layout-dim', d: `M${beside} 0 V${depth} M${beside - 0.18} 0 H${beside + 0.18} M${beside - 0.18} ${depth} H${beside + 0.18}` }),
      s('text', { class: 'fd-layout-area', x: beside + fs * 1.3, y: depth / 2, transform: `rotate(90 ${beside + fs * 1.3} ${depth / 2})`, text: `${depth.toFixed(2)} m deep` }),
    );
  }
  return svg;
}

/** A floor of a tower with one apartment marked on it. North is up. */
export function drawPlate(ring, onFloor, only) {
  const xs = ring.pts.map((p) => p.x);
  const zs = ring.pts.map((p) => p.z);
  const pad = 2.5;
  const box = [Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) - Math.min(...xs) + pad * 2, Math.max(...zs) - Math.min(...zs) + pad * 2];
  const points = (shape) => shape.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`).join(' ');
  const svg = s('svg', { class: 'fd-plate', viewBox: box.join(' '), role: 'img', 'aria-label': `Where the apartment is among the ${onFloor.length} on its floor. North is up.` });
  svg.append(s('polygon', { class: 'fd-plate-core', points: points(coreOf(ring)) }));
  for (const u of onFloor) svg.append(s('polygon', { class: 'fd-plate-unit', points: points(u.slot.shape), fill: u === only ? u.type.color : '#cdd0d5' }));
  svg.append(s('text', { class: 'fd-plate-north', x: box[0] + box[2] - 2, y: box[1] + 2.6, text: 'N ↑' }));
  return svg;
}

/** The plan as it sits on the card: the whole drawing is the button that enlarges it. */
export function planButton(u, open) {
  return h('figure', { class: 'fd-where' },
    h('button', { type: 'button', class: 'fd-plan-open', onclick: open }, drawPlan(u), h('span', { text: 'Enlarge the plan' })),
    h('figcaption', { text: 'A sample layout for this size. Windows and terrace at the bottom.' }),
  );
}

/**
 * Opens the plan large, over the page, beside a list of its rooms.
 * `where` is the line above the name; `ring` and `onFloor` place it on its floor; `walk` is
 * the address of its walk-through.
 */
export function openPlan(u, { where, ring, onFloor, walk } = {}) {
  const L = layoutOf(u);
  const plan = drawPlan(u, { big: true });
  const light = (i, on) => {
    for (const node of dialog.querySelectorAll(`[data-room="${i}"]`)) node.classList.toggle('is-lit', on);
  };
  const rows = L.rooms.map((r, i) => {
    const [w, d] = sizeOf(r);
    return h('tr', { 'data-room': i, onpointerenter: () => light(i, true), onpointerleave: () => light(i, false) },
      h('th', { scope: 'row', text: r.name }),
      h('td', { text: `${w.toFixed(2)} × ${d.toFixed(2)} m` }),
      h('td', { text: r.open ? `${u.terrace} m²` : sqm(areaOf(r)) }),
    );
  });
  for (const rect of plan.querySelectorAll('rect[data-room]')) {
    rect.addEventListener('pointerenter', () => light(rect.dataset.room, true));
    rect.addEventListener('pointerleave', () => light(rect.dataset.room, false));
  }

  const zoom = { at: 1 };
  const setZoom = (to) => {
    zoom.at = clamp(to, 1, 3);
    plan.style.width = `${zoom.at * 100}%`;
    out.disabled = zoom.at <= 1;
    more.disabled = zoom.at >= 3;
  };
  const out = h('button', { type: 'button', class: 'fp-zoom', 'aria-label': 'Make the plan smaller', text: '−', onclick: () => setZoom(zoom.at - 0.5) });
  const more = h('button', { type: 'button', class: 'fp-zoom', 'aria-label': 'Make the plan larger', text: '+', onclick: () => setZoom(zoom.at + 0.5) });

  const dialog = h('dialog', { class: 'fp', 'aria-labelledby': 'fp-title' },
    h('header', { class: 'fp-head' },
      h('div', {},
        where ? h('p', { class: 'fp-where', text: where }) : null,
        h('h2', { id: 'fp-title', text: `Apartment ${u.id}` }),
        h('p', { class: 'fp-sum', text: `${u.type.label}, ${u.baths} ${u.baths === 1 ? 'bathroom' : 'bathrooms'}, ${u.area} m² inside and a ${u.terrace} m² terrace.` }),
      ),
      h('div', { class: 'fp-tools' }, out, more, h('button', { type: 'button', class: 'button button-accent', text: 'Close', onclick: () => dialog.close() })),
    ),
    h('div', { class: 'fp-body' },
      h('figure', { class: 'fp-plan' },
        h('div', { class: 'fp-scroll', tabindex: '0', role: 'group', 'aria-label': 'The plan. Scroll to move across it when it is enlarged.' }, plan),
        h('figcaption', { text: `The corridor is at the top; the windows and the terrace at the bottom look ${u.faces}. Sizes are between the walls.` }),
      ),
      h('div', { class: 'fp-side' },
        h('table', { class: 'fp-rooms' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Room' }), h('th', { scope: 'col', text: 'Size' }), h('th', { scope: 'col', text: 'Area' }))),
          h('tbody', {}, rows),
          h('tfoot', {},
            h('tr', {}, h('th', { scope: 'row', colspan: '2', text: 'Inside' }), h('td', { text: `${u.area} m²` })),
            h('tr', {}, h('th', { scope: 'row', colspan: '2', text: 'With the terrace' }), h('td', { text: `${u.total} m²` })),
          ),
        ),
        ring && onFloor ? h('figure', { class: 'fp-place' }, drawPlate(ring, onFloor, u), h('figcaption', { text: `Its place on floor ${u.floor}. North is up.` })) : null,
        walk ? h('a', { class: 'button button-quiet', href: walk, text: 'Walk inside' }) : null,
        h('p', { class: 'fp-note', text: 'A sample layout for a demonstration: the rooms, their sizes and the furniture in the walk-through are invented, not the developer’s.' }),
      ),
    ),
  );
  dialog.addEventListener('click', (ev) => { if (ev.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  setZoom(1);
  dialog.showModal();
}
