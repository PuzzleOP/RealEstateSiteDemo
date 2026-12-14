// The time-of-day bar: four moments to jump to, a slider across the whole day, the day of
// the year, and a button that plays the day through. It only reports the chosen hour and
// season; whoever owns a scene moves the sun.
import { SEASONS, sunTimes, sunPosition, clockText, compassName } from './daylight.js';

const ICONS = {
  sunrise: [['path', 'M3 17h18M6.5 17a5.5 5.5 0 0 1 11 0M12 4v3.5M12 4l-2 2M12 4l2 2M4.6 10.6l1.5 1.5M19.4 10.6l-1.5 1.5']],
  midday: [['circle', null], ['path', 'M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1']],
  sunset: [['path', 'M3 17h18M6.5 17a5.5 5.5 0 0 1 11 0M12 7.5V4M12 7.5l-2-2M12 7.5l2-2M4.6 10.6l1.5 1.5M19.4 10.6l-1.5 1.5']],
  night: [['path', 'M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z']],
  play: [['path', 'M8 5.5v13l11-6.5z']],
  pause: [['path', 'M8 5.5v13M16 5.5v13']],
};
const SVG = 'http://www.w3.org/2000/svg';

function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  const attrs = { viewBox: '0 0 24 24', width: '20', height: '20', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const [tag, d] of ICONS[name]) {
    const shape = document.createElementNS(SVG, tag);
    if (tag === 'circle') { shape.setAttribute('cx', '12'); shape.setAttribute('cy', '12'); shape.setAttribute('r', '4'); }
    else shape.setAttribute('d', d);
    svg.append(shape);
  }
  return svg;
}

function el(tag, props = {}, children = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v);
  }
  for (const c of [].concat(children)) if (c) n.append(c);
  return n;
}

/**
 * @param root     element to fill
 * @param onChange called with (hour, season) whenever either changes
 */
export function createDayBar(root, { hour = 19.5, season = SEASONS[0], onChange } = {}) {
  let times = sunTimes(season);
  let playing = 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const moments = () => [
    { id: 'sunrise', label: 'Sunrise', hour: times.sunrise + 0.3 },
    { id: 'midday', label: 'Midday', hour: times.noon },
    { id: 'sunset', label: 'Sunset', hour: times.sunset - 0.35 },
    { id: 'night', label: 'Night', hour: 22.5 },
  ];

  const presets = el('div', { class: 'daybar-presets', role: 'group', 'aria-label': 'Jump to a time of day' });
  const buttons = moments().map((m) => {
    const b = el('button', { type: 'button', class: 'daybar-preset', 'data-id': m.id, 'aria-pressed': 'false', title: m.label }, [
      icon(m.id),
      el('span', { text: m.label }),
    ]);
    b.addEventListener('click', () => {
      stop();
      set(moments().find((x) => x.id === m.id).hour);
    });
    presets.append(b);
    return b;
  });

  const range = el('input', { type: 'range', min: '0', max: '24', step: '0.05', 'aria-label': 'Time of day in Skopje' });
  const clock = el('output', { class: 'daybar-clock' });
  const sunText = el('p', { class: 'daybar-sun', 'aria-live': 'off' });
  const track = el('div', { class: 'daybar-track' }, [range]);

  const select = el('select', { class: 'daybar-season', 'aria-label': 'Day of the year' });
  for (const s of SEASONS) select.append(el('option', { value: s.id, text: s.long }));
  select.value = season.id;

  const play = el('button', { type: 'button', class: 'daybar-play', 'aria-pressed': 'false' }, [icon('play'), el('span', { text: 'Play the day' })]);

  root.classList.add('daybar');
  root.replaceChildren(presets, track, el('div', { class: 'daybar-read' }, [clock, sunText]), select, play);

  function paintTrack() {
    // The day as a strip: night, the two twilights, and daylight between sunrise and sunset.
    const pct = (h) => `${((h / 24) * 100).toFixed(2)}%`;
    const { sunrise, sunset } = times;
    range.style.setProperty('--day', `linear-gradient(90deg, #141a33 0, #141a33 ${pct(sunrise - 1.2)}, #c8794f ${pct(sunrise)}, #e9d9b6 ${pct(sunrise + 1.3)}, #cfe2f2 ${pct((sunrise + sunset) / 2)}, #e9d9b6 ${pct(sunset - 1.3)}, #c8794f ${pct(sunset)}, #141a33 ${pct(sunset + 1.2)}, #141a33 100%)`);
  }

  function describe() {
    const { azimuth, elevation } = sunPosition(hour, season);
    if (elevation < -6) return 'Night';
    if (elevation < -0.8) return hour < 12 ? 'First light' : 'Dusk';
    const height = elevation < 12 ? 'low in the' : elevation > 55 ? 'high in the' : 'in the';
    return `Sun ${height} ${compassName(azimuth)}, ${Math.round(elevation)}° up`;
  }

  function render(extra) {
    range.value = String(hour);
    range.setAttribute('aria-valuetext', `${clockText(hour)}, ${describe()}`);
    clock.textContent = clockText(hour);
    sunText.textContent = extra ? `${describe()}. ${extra}` : describe();
    const list = moments();
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(Math.abs(list[i].hour - hour) < 0.34)));
  }

  function set(next, silent = false) {
    hour = Math.min(24, Math.max(0, next));
    render();
    if (!silent) onChange?.(hour, season);
  }

  function stop() {
    if (!playing) return;
    cancelAnimationFrame(playing);
    playing = 0;
    play.setAttribute('aria-pressed', 'false');
    play.firstElementChild.replaceWith(icon('play'));
    play.lastElementChild.textContent = 'Play the day';
  }

  function start() {
    play.setAttribute('aria-pressed', 'true');
    play.firstElementChild.replaceWith(icon('pause'));
    play.lastElementChild.textContent = 'Pause';
    // From just before sunrise to an hour after dark, in about twenty seconds.
    const from = times.sunrise - 1;
    const to = times.sunset + 1.6;
    if (hour < from || hour >= to - 0.05) set(from);
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const next = hour + dt * ((to - from) / (reducedMotion ? 6 : 22));
      if (next >= to) {
        set(to);
        stop();
        return;
      }
      set(next);
      playing = requestAnimationFrame(step);
    };
    playing = requestAnimationFrame(step);
  }

  range.addEventListener('input', () => {
    stop();
    set(Number(range.value));
  });
  select.addEventListener('change', () => {
    season = SEASONS.find((s) => s.id === select.value) || SEASONS[0];
    times = sunTimes(season);
    paintTrack();
    set(hour);
  });
  play.addEventListener('click', () => (playing ? stop() : start()));

  paintTrack();
  render();

  return {
    get hour() { return hour; },
    get season() { return season; },
    /** Adds a sentence after the sun's position, such as whether it reaches the window. */
    note(text) { render(text); },
    set(next) { stop(); set(next); },
    stop,
  };
}
