// The bar at the foot of a walk-through: a few choices, each folded into one field, and a few
// buttons. It stands in place of the rows of buttons (one per room, one per design, one per
// view outside) that used to pile up over the picture.
//
//   drawDock(root, [
//     { pick: 'Room', key: 'room', options: [[id, label], …], value, step: true, onPick(id) },
//     { button: 'Guided tour', key: 'guide', pressed, accent, onClick() },
//   ]);
//
// `step` adds an arrow either side that goes to the option before or after. Anything falsy in
// the list is left out. Drawing again keeps the keyboard where it was, by `key`.

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c) node.append(c);
  return node;
}

function picker(part) {
  const at = Math.max(0, part.options.findIndex(([id]) => id === part.value));
  const select = el('select', { 'data-key': part.key, onchange: (e) => part.onPick(e.target.value) },
    part.options.map(([id, label], i) => el('option', { value: id, text: label, selected: i === at })));
  const field = el('label', { class: 'dk-pick' }, el('span', { class: 'dk-label', text: part.pick }), select);
  if (!part.step || part.options.length < 2) return el('div', { class: 'dk-part' }, field);
  const to = (by) => () => part.onPick(part.options[(at + by + part.options.length) % part.options.length][0]);
  return el('div', { class: 'dk-part dk-stepped' },
    el('button', { type: 'button', class: 'dk-step', 'data-key': `${part.key}-back`, 'aria-label': `${part.pick}: the one before`, text: '‹', onclick: to(-1) }),
    field,
    el('button', { type: 'button', class: 'dk-step', 'data-key': `${part.key}-on`, 'aria-label': `${part.pick}: the next one`, text: '›', onclick: to(1) }));
}

export function drawDock(root, parts) {
  const held = root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  root.replaceChildren(...parts.filter(Boolean).map((part) => (part.pick
    ? picker(part)
    : el('button', {
      type: 'button', class: `dk-part dk-button${part.accent ? ' dk-accent' : ''}`, 'data-key': part.key,
      'aria-pressed': part.pressed == null ? null : String(!!part.pressed), text: part.button, onclick: part.onClick,
    }))));
  if (held) root.querySelector(`[data-key="${held}"]`)?.focus();
}
