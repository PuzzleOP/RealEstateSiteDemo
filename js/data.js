// Facts about the hotel, with the page each one comes from, and the model's floor layout.
//
// Published facts (limakhotels.com, limak.com.tr) are kept apart from the two things the
// hotel does not publish and this concept therefore has to lay out itself: which rooms sit
// on which level, and the room numbers. Those are marked "illustrative" in the interface.

export const HOTEL = {
  name: 'Limak Skopje Luxury Hotel',
  slogan: 'The Crown of Skopje',
  address: 'Jordan Mijalkov 31, 1000 Skopje, North Macedonia',
  phone: '+389 2 551 8100',
  phoneHref: 'tel:+38925518100',
  email: 'skopje@limakhotels.com',
  officialSite: 'https://limakhotels.com/skopje',
  rooms: { total: 146, standard: 129, suites: 16, presidential: 1 },
  lat: 41.9908333,
  lon: 21.427016,
};

export const ROOM_TYPES = {
  deluxe: {
    name: 'Deluxe Room',
    size: '31 m²',
    beds: 'One queen bed or twin beds',
    guests: '2 guests',
    view: 'Mountain or city view',
    layout: 'Bedroom and bathroom',
    bath: 'Shower or bathtub',
    tour: true,
  },
  junior: {
    name: 'Junior Deluxe Suite',
    size: '50 m²',
    beds: 'One queen bed and a sofa bed',
    guests: '2 guests, plus 1',
    view: 'Mountain view',
    layout: 'Bedroom, living room and bathroom',
    bath: 'Shower and jacuzzi',
    tour: false,
  },
  senior: {
    name: 'Senior Deluxe Suite',
    size: '55–62 m²',
    beds: 'One queen bed and a sofa bed',
    guests: '2 guests, plus 1',
    view: 'Mountain view',
    layout: 'Bedroom with a connecting living room, two bathrooms',
    bath: 'Shower',
    tour: false,
  },
  family: {
    name: 'Family Deluxe Suite',
    size: '66 m²',
    beds: 'Queen bed, single bed and a sofa bed',
    guests: '3 guests, plus 2',
    view: 'Mountain view',
    layout: 'Bedroom, living room, separate single room and bathroom',
    bath: 'Shower and jacuzzi',
    tour: false,
  },
  presidential: {
    name: 'Presidential Suite',
    size: '163 m²',
    beds: 'One queen bed and two large twin beds',
    guests: '4 guests',
    view: 'City view',
    layout: 'Two bedrooms, living room with dining and sitting area, two bathrooms',
    bath: 'Shower and jacuzzi',
    tour: false,
  },
};

export const DELUXE_AMENITIES = [
  'Pillow menu', 'Free spa and fitness access', 'Flat-screen TV', 'Soundproof windows and doors',
  'Minibar', '24-hour room service', 'Tea and coffee maker', 'Safe', 'Free Wi-Fi',
  'Air conditioning', 'Working desk',
];

// ---- Building model -------------------------------------------------------------------
// Metres, in the hotel's own frame: x runs along the building from the entrance (west end,
// x = -53) to the east end, z points from the city side (-z) to the Vodno side (+z).
export const DIM = {
  halfLength: 53,
  halfDepth: 14.9,
  bayWidth: 4,
  bays: 26,
  bayX0: -52,
  groundHeight: 5.5,
  floorHeight: 3.4,
};

export const LEVELS = [
  { id: 0, label: 'G', title: 'Lobby level', summary: 'Reception and Crocus Bar', guest: false,
    box: { x0: -53, x1: 53, hd: 14.9, y0: 0, y1: 5.5 } },
  { id: 1, label: '1', title: 'Level 1', guest: true, box: { x0: -53, x1: 53, hd: 14.9, y0: 5.5, y1: 8.9 } },
  { id: 2, label: '2', title: 'Level 2', guest: true, box: { x0: -53, x1: 53, hd: 14.9, y0: 8.9, y1: 12.3 } },
  { id: 3, label: '3', title: 'Level 3', guest: true, box: { x0: -53, x1: 53, hd: 14.9, y0: 12.3, y1: 15.7 } },
  { id: 4, label: '4', title: 'Level 4', guest: true, box: { x0: -53, x1: 53, hd: 14.9, y0: 15.7, y1: 19.1 } },
  { id: 5, label: '5', title: 'Level 5', guest: true, box: { x0: -54.5, x1: -16, hd: 12.5, y0: 19.1, y1: 22.9 } },
  { id: 6, label: '6', title: 'Rooftop', summary: 'Sky Lounge Bar', guest: false,
    box: { x0: -54.5, x1: -28, hd: 10, y0: 22.9, y1: 27.4 } },
];

const span = (type, bay0, bays = 1) => ({ type, bay0, bays });

function sideLayout(level, side) {
  const out = [];
  const used = new Set();
  const put = (type, bay0, bays = 1) => {
    out.push(span(type, bay0, bays));
    for (let b = bay0; b < bay0 + bays; b++) used.add(b);
  };

  if (level === 5) {
    if (side === 'N') put('presidential', 1, 5);
    for (let b = 0; b < 9; b++) if (!used.has(b)) put('service', b);
    return out;
  }

  const south = side === 'S';
  if (level === 4) {
    put('clover', 0, south ? 5 : 4);
    if (south) {
      put('junior', 5, 2); put('senior', 9, 2); put('junior', 21, 2); put('family', 23, 2);
      [8, 17, 25].forEach((b) => put('service', b));
    } else {
      [8, 9, 17, 18, 25].forEach((b) => put('service', b));
    }
  } else if (south) {
    put('junior', 1, 2); put('senior', 3, 2); put('junior', 21, 2); put('family', 23, 2);
    [0, 8, 17, 25].forEach((b) => put('service', b));
  } else {
    [0, 8, 9, 17, 18, 25].forEach((b) => put('service', b));
  }
  for (let b = 0; b < DIM.bays; b++) if (!used.has(b)) put('deluxe', b);
  return out;
}

const cache = new Map();

/** Every unit on a level: rooms, suites and the non-bookable bays between them. */
export function unitsForLevel(level) {
  if (cache.has(level)) return cache.get(level);
  const info = LEVELS[level];
  const units = [];
  if (info && info.guest) {
    let n = 0;
    for (const side of ['S', 'N']) {
      const spans = sideLayout(level, side).sort((a, b) => a.bay0 - b.bay0);
      for (const s of spans) {
        const isRoom = s.type in ROOM_TYPES;
        if (isRoom) n += 1;
        units.push({
          id: `${level}-${side}-${s.bay0}`,
          level,
          side,
          bay0: s.bay0,
          bays: s.bays,
          type: s.type,
          isRoom,
          number: isRoom ? String(level * 100 + n) : null,
          view: side === 'S' ? 'Vodno mountain view' : 'City view',
        });
      }
    }
  }
  cache.set(level, units);
  return units;
}

export function levelSummary(level) {
  const info = LEVELS[level];
  if (!info.guest) return info.summary;
  const rooms = unitsForLevel(level).filter((u) => u.isRoom);
  const deluxe = rooms.filter((u) => u.type === 'deluxe').length;
  const suites = rooms.filter((u) => ['junior', 'senior', 'family'].includes(u.type)).length;
  const parts = [];
  if (deluxe) parts.push(`${deluxe} Deluxe Rooms`);
  if (suites) parts.push(`${suites} suites`);
  if (rooms.some((u) => u.type === 'presidential')) parts.push('Presidential Suite');
  if (level === 4) parts.push('Restaurant Clover');
  return parts.join(', ');
}

/** Totals across the model, so the layout can be checked against the published figures. */
export function modelTotals() {
  const all = LEVELS.flatMap((l) => unitsForLevel(l.id)).filter((u) => u.isRoom);
  return {
    total: all.length,
    standard: all.filter((u) => u.type === 'deluxe').length,
    suites: all.filter((u) => ['junior', 'senior', 'family'].includes(u.type)).length,
    presidential: all.filter((u) => u.type === 'presidential').length,
  };
}

export const VENUES = [
  { name: 'Restaurant Clover', where: 'Level 4',
    text: 'The main restaurant, serving breakfast and a selection of specialities, with Vodno mountain outside the windows.',
    hours: ['Sunday to Thursday, 06:30–00:00', 'Friday and Saturday, 06:30–01:00'] },
  { name: 'Sky Lounge Bar', where: 'Rooftop',
    text: 'The bar on the roof of the hotel. Every guest staying at the hotel has access.',
    hours: ['Sunday to Thursday, 16:00–00:00', 'Friday and Saturday, 16:00–01:00'] },
  { name: 'Crocus Bar', where: 'Lobby level',
    text: 'The lobby bar, a few steps from reception.',
    hours: ['Every day, 08:00–24:00'] },
  { name: 'Chiva Spa & Fitness', where: 'In the hotel',
    text: 'Turkish baths, sauna and energising showers, plus a gym that is open to all hotel guests.',
    hours: ['Every day, 09:00–22:00'] },
];

// Coordinates from OpenStreetMap (Nominatim lookups).
export const LANDMARKS = [
  { name: 'Diamond Mall', lat: 41.9904258, lon: 21.4290134, note: 'Next door, 150 stores on three floors' },
  { name: 'Museum of the City of Skopje', lat: 41.9909131, lon: 21.4290087 },
  { name: 'Macedonia Square', lat: 41.9956947, lon: 21.4312483 },
  { name: 'Stone Bridge', lat: 41.9971154, lon: 21.4332499 },
];

/** Straight-line distances from the hotel, for the list beside the map. */
export function landmarkDistances() {
  const rad = Math.PI / 180;
  return LANDMARKS.map((lm) => {
    const dLat = (lm.lat - HOTEL.lat) * rad;
    const dLon = (lm.lon - HOTEL.lon) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(HOTEL.lat * rad) * Math.cos(lm.lat * rad) * Math.sin(dLon / 2) ** 2;
    const m = 2 * 6371000 * Math.asin(Math.sqrt(a));
    const text = lm.name === 'Diamond Mall' ? 'Next door' : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
    return { name: lm.name, text };
  });
}
