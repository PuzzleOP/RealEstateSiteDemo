// A walkable apartment for any unit of the apartment finder. The rooms are laid out from the
// unit's own numbers (living area, bedrooms, bathrooms, terrace), furnished, and handed to
// the plan builder (js/plan.js); the viewer then sets it at its floor of the tower, facing
// the way the unit faces, with the city as it is outside the windows.
//
// The layout is a sample for an apartment of that size, not the developer's plan.
import { PROJECT, STATUS, SITES, loadSite, ringOf, unitsOf, buildTower } from './skycity.js';
import { useSite } from './geo.js';
import { buildGrounds } from './grounds.js';
import { buildStreets } from './streets.js';
import { layoutOf, wallsOf } from './flatplan.js';

export { layoutOf };

const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const lamp = (kind, at, more = {}) => ({ fit: 'lamp', kind, at, y: kind === 'floor' ? 0 : 2.8, high: kind !== 'floor', block: false, ...more });
const chair = (at, turn) => ({ model: 'painted_wooden_chair_01', at, turn, height: 0.9 });

const BED_COVERS = [['#e9e4d8', '#8fb0c0'], ['#f1ede2', '#d6a25c'], ['#ece7dc', '#a9b8a4'], ['#f1ede2', '#9bb7c4']];

/** The plan of a unit, as js/plan.js reads it. */
export function planOf(u) {
  const L = layoutOf(u);
  const { W, depth: D, back: B, deck, liveW, bathW, showerW, openX, openW, ensuite, bedrooms } = L;
  const F = D - B; // depth of the rooms on the window side
  const things = [];
  const views = [];

  // ---- living room and kitchen ---------------------------------------------------------
  const kitchenLen = r2(Math.min(3.6, F - 1.0));
  things.push({ key: 'kitchen', fit: 'kitchen', at: [0.43, r2(B + 0.15 + kitchenLen / 2)], turn: 90, len: kitchenLen, fronts: 'white' });
  const sofaW = r2(Math.min(2.3, F - 1.6));
  const sofaZ = r2(B + 0.7 + sofaW / 2);
  const dining = liveW >= 5.4;
  const lounge = liveW >= 6.6 || !dining; // room for a rug and a table in front of the sofa
  if (dining) {
    const tz = r2(B + F / 2 + 0.2);
    things.push({ key: 'dining', fit: 'table', at: [2.5, tz], turn: 90, w: 1.4, d: 0.8 }, { model: 'wooden_bowl_02', at: [2.5, tz], y: 0.75, width: 0.3 });
    things.push(chair([1.86, tz - 0.32], 90), chair([3.14, tz + 0.32], -90));
    if (liveW >= 6.6) things.push(chair([1.86, tz + 0.32], 90), chair([3.14, tz - 0.32], -90));
    things.push(lamp('pendant', [2.5, tz], { drop: 1.0 }));
  }
  things.push({ key: 'sofa', model: 'GlamVelvetSofa', at: [r2(liveW - 0.62), sofaZ], turn: -90, width: sofaW, variant: 'Champagne', block: [1.0, sofaW] });
  if (lounge) {
    things.push({ key: 'rug', fit: 'rug', at: [r2(liveW - 2.0), sofaZ], w: 1.7, d: r2(Math.min(2.6, sofaW + 0.3)), style: 'bands', colours: ['#efe9dc', '#d9cdb4', '#efe9dc', '#9fb4bf', '#efe9dc', '#c9b999'] });
    things.push({ model: 'coffee_table_round_01', at: [r2(liveW - 1.95), sofaZ], width: 0.8, block: [0.7, 0.7] }, { model: 'ceramic_vase_03', at: [r2(liveW - 1.95), sofaZ], y: 0.36, height: 0.26 });
  }
  things.push(
    { model: 'fancy_picture_frame_01', at: [r2(liveW - 0.07), sofaZ], y: 1.5, turn: -90, width: 0.9, shadow: false },
    { model: 'pachira_aquatica_01', at: [0.42, r2(D - 0.42)], only: ['_bark_d', '_leaves_d'], height: 1.5 },
    lamp('floor', [r2(liveW - 0.4), r2(sofaZ + sofaW / 2 + 0.32)]),
    lamp('ceiling', [r2(liveW / 2 + 0.6), r2(B + F / 2)]),
  );
  views.push(
    { id: 'living', label: 'Living room', pos: [r2(openX + openW / 2), r2(B + 0.55)], look: [r2(liveW / 2 - 0.3), 1.2, D + 6], fov: 74 },
    { id: 'kitchen', label: 'Kitchen', pos: [r2(Math.min(liveW - 1.6, 3.9)), r2(D - 0.9)], look: [0.3, 1.0, r2(B + 1.2)], fov: 74 },
    { id: 'view', label: 'At the window', pos: [1.7, r2(D - 0.7)], look: [r2(W / 2), 0.9, D + 40], fov: 70 },
    { id: 'terrace', label: 'Terrace', pos: [1.7, r2(D + deck * 0.5)], look: [r2(W * 0.7), 0.2, D + 30], fov: 76 },
  );

  // ---- bedrooms -------------------------------------------------------------------------
  bedrooms.forEach((b, i) => {
    const key = `bed${i + 1}`;
    const cover = BED_COVERS[i % BED_COVERS.length];
    const wide = b.x1 - b.x0;
    if (b.main && ensuite) {
      // Its back wall is two doors, so the bed stands with its head on the side wall.
      const bw = r2(Math.min(1.8, F - 2.6));
      const bz = r2(D - 0.55 - bw / 2);
      things.push({ key, fit: 'bed', at: [r2(W - 1.14), bz], turn: -90, w: bw, cover, bands: 7, head: 'linen' });
      things.push({ model: 'painted_wooden_nightstand', at: [r2(W - 0.3), r2(bz - bw / 2 - 0.32)], turn: -90, height: 0.55 });
      const ww = r2(Math.min(1.4, F - 1.1 - bw - 0.6));
      if (ww >= 0.8) things.push({ key: `wardrobe${i + 1}`, fit: 'wardrobe', at: [r2(W - 0.38), r2(B + 0.3 + ww / 2)], turn: -90, w: ww });
    } else {
      const free = wide - 1.15; // what the door leaves of the back wall
      const bw = r2(clamp(free - 0.1, 1.2, 1.8));
      const bx = r2(b.x0 + 1.1 + free / 2);
      things.push({ key, fit: 'bed', at: [bx, r2(B + 1.14)], w: bw, cover, bands: 7, head: 'linen' });
      if (b.x1 - (bx + bw / 2) >= 0.55) things.push({ model: 'painted_wooden_nightstand', at: [r2(bx + bw / 2 + 0.3), r2(B + 0.3)], height: 0.55 });
      const ww = r2(Math.min(1.4, F - 2.9));
      if (ww >= 0.7) things.push({ key: `wardrobe${i + 1}`, fit: 'wardrobe', at: [r2(b.x1 - 0.38), r2(D - 0.25 - ww / 2)], turn: -90, w: ww });
    }
    things.push(lamp('ceiling', [r2((b.x0 + b.x1) / 2), r2(B + F / 2)], { power: 1.9 }));
    views.push({ id: `bedroom${i + 1}`, label: b.name, pos: [r2(b.x0 + 0.58), r2(B + 0.6)], look: [r2(b.x1 - 0.6), 0.8, r2(D - 0.4)], fov: 76 });
  });

  // ---- corridor side: bathroom, hall, shower room ------------------------------------------
  things.push(
    { fit: 'shower', at: [0.5, 0.6], corner: 'left' },
    { key: 'vanity1', fit: 'vanity', at: [0.3, r2(B - 0.7)], turn: 90, fronts: 'oak' },
    { fit: 'wc', at: [r2(bathW - 0.5), 0.38] },
    lamp('ceiling', [r2(bathW / 2), r2(B / 2)], { power: 1.6, reach: 4 }),
  );
  views.push({ id: 'bathroom', label: 'Bathroom', pos: [r2(bathW - 0.42), r2(B - 0.6)], look: [0.4, 1.0, 0.5], fov: 80 });
  const hallEnd = W - showerW;
  const consoleX = r2(Math.min(bathW + 2.6, hallEnd - 0.8));
  things.push(
    { model: 'vintage_wooden_drawer_01', at: [consoleX, 0.34], width: 0.95, block: [0.95, 0.56] },
    { model: 'standing_picture_frame_01', at: [consoleX, 0.34], y: 0.6, height: 0.3 },
    { model: 'wicker_basket_01', at: [r2(Math.min(consoleX + 1.1, hallEnd - 0.4)), 0.4], width: 0.45 },
  );
  for (let x = bathW + 1.6; x < hallEnd - 0.6; x += 3.4) things.push(lamp('ceiling', [r2(x), r2(B / 2)], { power: 1.3, reach: 4 }));
  if (ensuite) {
    things.push(
      { fit: 'shower', at: [r2(W - 0.5), 0.6], corner: 'right' },
      { key: 'vanity2', fit: 'vanity', at: [r2(W - 0.3), r2(B - 0.75)], turn: -90, fronts: 'oak' },
      { fit: 'wc', at: [r2(W - showerW + 0.5), 0.38] },
      lamp('ceiling', [r2(W - showerW / 2), r2(B / 2)], { power: 1.5, reach: 4 }),
    );
  }

  // ---- terrace ------------------------------------------------------------------------------
  things.push(
    { fit: 'railing', at: [r2(W / 2), r2(D + deck - 0.06)], len: r2(W - 0.1) },
    { fit: 'railing', at: [0.06, r2(D + deck / 2)], len: r2(deck - 0.1), turn: 90 },
    { fit: 'railing', at: [r2(W - 0.06), r2(D + deck / 2)], len: r2(deck - 0.1), turn: 90 },
    { model: 'mid_century_lounge_chair', at: [r2(liveW - 1.3), r2(D + deck / 2 - 0.05)], turn: 15, width: 0.74, block: [0.7, 0.7] },
    { model: 'potted_plant_02', at: [r2(liveW - 0.4), r2(D + deck - 0.42)], height: 0.95 },
    { model: 'Lantern_01', at: [0.4, r2(D + deck - 0.36)], height: 0.42 },
    { model: 'potted_plant_01', at: [r2(W - 0.45), r2(D + deck - 0.45)], height: 1.05 },
  );

  const walls = wallsOf(L);

  const beds = Object.fromEntries(bedrooms.map((_, i) => [`bed${i + 1}`, i]));
  const each = (prefix, n, value) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${i + 1}`, value]));
  const height = Math.round(u.y0 + 1.6);
  return {
    id: 'skycity',
    name: `Apartment ${u.id}`,
    kind: `${u.beds}-bedroom apartment`,
    place: `${PROJECT.single ? '' : `Tower ${PROJECT.tower}, `}floor ${u.floor}, ${PROJECT.name}`.replace(/^f/, 'F'),
    price: u.status === 'free' ? 'Price on request' : STATUS[u.status],
    whole: 'Whole apartment',
    about: `${u.area} m² on floor ${u.floor}, ${height} m above the street, with its living room and ${u.beds === 1 ? 'bedroom' : 'bedrooms'} along a ${u.terrace} m² terrace that looks ${u.faces}. The view outside is the city as it stands, seen from this floor.`,
    facts: [['Living area', `${u.area} m²`], ['Terrace', `${u.terrace} m²`], ['Bedrooms', String(u.beds)], ['Bathrooms', String(u.baths)], ['Floor', `${u.floor} of ${PROJECT.floors}`], ['Faces', u.faces]],
    note: 'A sample apartment for a concept presentation. Its layout, size, furniture and availability are invented and are not the developer’s; the tower outlines and the streets outside come from OpenStreetMap.',
    outside: [],
    start: { hour: 17.5 },
    size: { w: W, d: r2(D + deck) },
    trim: 'frame',
    wall: 'plaster',
    outer: 'plaster',
    designs: [
      { id: 'city', label: 'City light', about: 'White cabinets, pale oak underfoot, linen and soft blues.' },
      {
        id: 'walnut', label: 'Walnut and navy', about: 'Navy cabinets under walnut, a warmer oak floor and deep blue velvet.',
        finishes: { paleOak: { like: 'oakFloor' } },
        things: {
          kitchen: { fronts: 'navy', top: 'walnut' }, dining: { top: 'walnut', legs: 'black' }, sofa: { variant: 'Navy' },
          rug: { colours: ['#f1efe8', '#2e3d52', '#f1efe8', '#b9a47c', '#f1efe8', '#2e3d52'] },
          ...Object.fromEntries(Object.entries(beds).map(([k, i]) => [k, { cover: i % 2 ? ['#2e3d52', '#f1efe8'] : ['#f1efe8', '#2e3d52'], head: 'cloth' }])),
          ...each('wardrobe', u.beds, { fronts: 'oak' }), ...each('vanity', u.baths, { fronts: 'navy' }),
        },
      },
      {
        id: 'graphite', label: 'Graphite', about: 'Smoked oak floors, black cabinets under a stone top, charcoal and ochre.',
        finishes: { paleOak: { color: [0.5, 0.45, 0.4] }, plaster: { color: 0xe7e5e0 } },
        things: {
          kitchen: { fronts: 'black', top: 'stone' }, dining: { top: 'walnut', legs: 'black' }, sofa: { variant: 'Black' },
          rug: { colours: ['#3a3d42', '#17181b', '#3a3d42', '#8b8f96', '#3a3d42', '#d8b25a'] },
          ...Object.fromEntries(Object.entries(beds).map(([k, i]) => [k, { cover: i % 2 ? ['#d8b25a', '#2c3038'] : ['#2c3038', '#d9d6cf'], head: 'cloth' }])),
          ...each('wardrobe', u.beds, { fronts: 'black' }), ...each('vanity', u.baths, { fronts: 'black' }),
        },
      },
    ],
    window: { x: r2(liveW / 2), z: D, nx: 0, nz: 1 },
    levels: [{
      y: 0,
      h: 2.8,
      rooms: L.rooms.map((room) => ({ name: room.name === 'Living room and kitchen' ? 'Living room' : room.name, rect: room.rect, floor: room.open ? 'paving' : room.wet ? 'tile' : 'paleOak', open: room.open, plan: room.name !== 'Hall' })),
      walls,
      things,
    }],
    viewpoints: views,
  };
}

/** Everything the listing page needs to show unit `id` in its place in the tower. */
export async function openFlat(id, key = 'skycity') {
  const site = await loadSite(key);
  useSite(site);
  const towers = site.buildings.filter((b) => b.role === 'subject').map((b) => ({ name: b.name, ring: ringOf(b) }));
  // Where there are several towers, the unit's number says which: A2404 is in tower A.
  if (id && towers.length > 1 && towers.some((t) => t.name === id[0])) PROJECT.tower = id[0];
  const ring = towers.find((t) => t.name === PROJECT.tower).ring;
  const units = unitsOf(ring);
  const u = units.find((unit) => unit.id === id) || units.find((unit) => unit.floor === 24 && unit.status === 'free');
  const plan = planOf(u);
  const L = layoutOf(u);

  // The middle of the window wall stands a balcony's depth inside the middle of the unit's
  // stretch of facade, and the windows look the way the facade does.
  const { x, z, nx, nz } = u.slot.mid;
  const yaw = Math.atan2(nx, nz);
  const fx = x - nx * 1.0;
  const fz = z - nz * 1.0;
  const placement = {
    x: fx - (L.W / 2) * Math.cos(yaw) - L.depth * Math.sin(yaw),
    z: fz + (L.W / 2) * Math.sin(yaw) - L.depth * Math.cos(yaw),
    y: u.y0,
    yaw,
  };

  let grounds = null;
  let streets = null;
  let survey = null;
  const built = [];
  // In a surveyed city the tower is there already; its own model is left out of the view
  // from inside, so the apartment is not walled in by it.
  const own = site.buildings.find((b) => b.role === 'subject' && b.name === PROJECT.tower).pts;
  const within = (x, z) => {
    let hit = false;
    for (let i = 0, j = own.length - 1; i < own.length; j = i++) {
      if (own[i][1] > z !== own[j][1] > z && x < ((own[j][0] - own[i][0]) * (z - own[i][1])) / (own[j][1] - own[i][1]) + own[i][0]) hit = !hit;
    }
    return hit;
  };
  return {
    unit: u,
    plan,
    placement,
    siteUrl: SITES[site.key],
    sky: 'assets/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr',
    back: { href: `finder.html${site.key === 'skycity' ? '' : `?site=${site.key}`}#${u.id}`, text: 'Back to the tower' },
    credit: site.tiles
      ? `Independent concept, not made by or for the building's owners. ${u.id} is a sample apartment. Furniture and materials: Poly Haven (CC0). Sofa model © Wayfair, CC BY 4.0. ${site.survey}. Streets: ${site.attribution}.`
      : `Independent concept, not made by or for the developer. ${u.id} is a sample apartment. Furniture and materials: Poly Haven (CC0). Sofa model © Wayfair, CC BY 4.0. Tower outlines and streets: ${site.attribution}.`,
    async subject(world, data, view) {
      if (data.tiles) {
        const { buildSurvey } = await import('./survey.js');
        streets = buildStreets(world, data, { only: 'traffic', left: data.drive === 'left' });
        survey = buildSurvey(world, data.tiles, { ...view, height: data.origin.h, hide: within, gain: data.gain?.tiles });
        return;
      }
      grounds = buildGrounds(world, data);
      streets = buildStreets(world, data);
      for (const t of towers) {
        // The unit's own tower stops under its floor, so the apartment is not walled in.
        const tower = buildTower(t.ring, t.name === PROJECT.tower ? { floors: u.floor - 1, roof: false } : {});
        world.add(tower.group);
        built.push(tower);
      }
    },
    onFrame(seconds) {
      grounds?.tick(seconds);
      streets?.tick(seconds);
      survey?.update();
    },
    onLook(look) {
      grounds?.setNight(look.night);
      streets?.setNight(look.night);
      survey?.setNight(look.night);
      for (const tower of built) tower.setNight(look.night);
    },
  };
}
