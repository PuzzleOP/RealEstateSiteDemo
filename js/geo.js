// Where the model sits on the Earth, and satellite imagery for the ground of the 3D scenes.
//
// The local frame is the one tools/build-data.py writes into data/site.json: metres from the
// hotel's centre, x along the hotel towards the east-south-east, z out of the long south
// facade towards Vodno, y up.
import * as THREE from 'three';
import { googleKey } from './config.js';
import { DETAILED, MOBILE } from './quality.js';

// The hotel's frame is the default. Another site calls useSite() with the origin and axes
// from its own data file before anything is built.
export const ORIGIN = { lat: 41.9908333, lon: 21.427016 };
export const AXIS = { x: [0.8519, -0.5236], z: [-0.5236, -0.8519] }; // local x and z as (east, north)
const KY = 110574;
let KX = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);

export function useSite({ origin, axis }) {
  ORIGIN.lat = origin.lat;
  ORIGIN.lon = origin.lon;
  ORIGIN.tz = origin.tz ?? null; // hours ahead of UTC all year, where the clocks are not Skopje's
  AXIS.x = [...axis.x];
  AXIS.z = [...axis.z];
  KX = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
}

export function toLocal(lat, lon) {
  const e = (lon - ORIGIN.lon) * KX;
  const n = (lat - ORIGIN.lat) * KY;
  return [e * AXIS.x[0] + n * AXIS.x[1], e * AXIS.z[0] + n * AXIS.z[1]];
}

export function toLatLon(x, z) {
  // The axes are orthonormal, so the inverse is the transpose.
  const e = x * AXIS.x[0] + z * AXIS.z[0];
  const n = x * AXIS.x[1] + z * AXIS.z[1];
  return { lat: ORIGIN.lat + n / KY, lon: ORIGIN.lon + e / KX };
}

/** Compass bearing, in degrees, of a direction given in the local frame. */
export function bearing(dx, dz) {
  const e = dx * AXIS.x[0] + dz * AXIS.z[0];
  const n = dx * AXIS.x[1] + dz * AXIS.z[1];
  return (Math.atan2(e, n) * 180) / Math.PI;
}

// ---- Web Mercator tiles -----------------------------------------------------------------

const tileX = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const tileY = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
};
const tileLon = (x, z) => (x / 2 ** z) * 360 - 180;
const tileLat = (y, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

const ESRI = {
  name: 'Esri World Imagery',
  attribution: 'Imagery © Esri, Maxar, Earthstar Geographics and the GIS user community',
  url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
};

let imageryPromise = null;

/**
 * The satellite imagery source: Google (Map Tiles API) when a key is set and the API answers,
 * otherwise Esri World Imagery. Resolves to { name, attribution, url(z, x, y) }.
 */
export function imagery() {
  if (!imageryPromise) imageryPromise = pickImagery();
  return imageryPromise;
}

async function pickImagery() {
  const key = googleKey();
  if (!key) return ESRI;
  try {
    const res = await fetch(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapType: 'satellite', language: 'en-US', region: 'MK' }),
    });
    if (!res.ok) throw new Error(`createSession ${res.status}`);
    const { session } = await res.json();
    if (!session) throw new Error('no session token');
    const auth = `session=${encodeURIComponent(session)}&key=${encodeURIComponent(key)}`;
    let attribution = 'Imagery © Google';
    try {
      // Google asks for the data providers of the area on show to be credited.
      const d = 0.02;
      const q = `zoom=16&north=${ORIGIN.lat + d}&south=${ORIGIN.lat - d}&east=${ORIGIN.lon + d}&west=${ORIGIN.lon - d}`;
      const v = await fetch(`https://tile.googleapis.com/tile/v1/viewport?${auth}&${q}`);
      if (v.ok) {
        const { copyright } = await v.json();
        if (copyright) attribution = `Google. ${copyright}`;
      }
    } catch {
      // The plain credit above stands.
    }
    return {
      name: 'Google satellite',
      attribution,
      url: (z, x, y) => `https://tile.googleapis.com/v1/2dtiles/${z}/${x}/${y}?${auth}`,
    };
  } catch (err) {
    console.warn('Google Map Tiles API not available, using Esri World Imagery instead.', err);
    return ESRI;
  }
}

// Both the aerial view and the interior use the same location. Share the
// canvases so entering a room never starts a second queue of identical tiles.
const satelliteMaps = new Map();
const DEFAULT_RINGS = [
  { z: 13, n: 5 }, // about 18 km across: the valley and Vodno
  { z: 16, n: 5 }, // about 2.3 km: Centar
  { z: 18, n: MOBILE ? 7 : 9 }, // about 1 km: the streets around the hotel
  // About 620 m at 22 cm a pixel, the finest imagery there is for Skopje.
  ...(DETAILED ? [{ z: 19, n: 11 }] : []),
];

/**
 * Flat ground made of satellite tiles, laid out in the local frame. Each ring is n x n tiles
 * of one zoom level centred on the hotel; finer rings lie over coarser ones.
 * `material(map, index)` builds the material for a ring. Tiles appear as they arrive.
 */
export function satelliteGround({ material, rings = DEFAULT_RINGS, onAttribution } = {}) {
  const group = new THREE.Group();
  const jobs = [];
  group.userData.rings = [];

  rings.forEach((ring, index) => {
    const { z, n } = ring;
    const half = (n - 1) / 2;
    const x0 = Math.floor(tileX(ORIGIN.lon, z)) - half;
    const y0 = Math.floor(tileY(ORIGIN.lat, z)) - half;

    const key = [z, x0, y0, n].join('/');
    let map = satelliteMaps.get(key);
    if (!map) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = n * 256;
      const g = canvas.getContext('2d');
      g.fillStyle = '#4b5246';
      g.fillRect(0, 0, canvas.width, canvas.height);
      map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 16;
      satelliteMaps.set(key, map);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) jobs.push({ z, x: x0 + i, y: y0 + j, px: i * 256, py: j * 256, g, map });
      }
    }

    // Corners of the ring, north-west first, in local metres.
    const corner = (tx, ty) => toLocal(tileLat(ty, z), tileLon(tx, z));
    const [nw, ne, sw, se] = [corner(x0, y0), corner(x0 + n, y0), corner(x0, y0 + n), corner(x0 + n, y0 + n)];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      nw[0], 0, nw[1], sw[0], 0, sw[1], ne[0], 0, ne[1],
      ne[0], 0, ne[1], sw[0], 0, sw[1], se[0], 0, se[1],
    ], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0], 2));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(6).fill([0, 1, 0]).flat(), 3));

    const mat = material(map, index);
    mat.side = THREE.DoubleSide;
    // Finer rings win over the coarser ones beneath them without any gap in height.
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -index;
    mat.polygonOffsetUnits = -4 * index;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = -4 + index;
    mesh.receiveShadow = true;
    group.add(mesh);
    // Lets other meshes (roofs, for one) wear the same imagery: texture coordinates of a local point.
    group.userData.rings[index] = {
      map,
      uvAt(x, zLocal) {
        const { lat, lon } = toLatLon(x, zLocal);
        return [(tileX(lon, z) - x0) / n, 1 - (tileY(lat, z) - y0) / n];
      },
    };
  });

  imagery().then((src) => {
    onAttribution?.(src.attribution, src.name);
    // The coarse rings first so the whole ground fills in at once, then the fine ones from
    // the hotel outwards.
    const mid = (j) => Math.hypot(j.px - j.g.canvas.width / 2 + 128, j.py - j.g.canvas.height / 2 + 128);
    jobs.sort((a, b) => a.z - b.z || mid(a) - mid(b));
    // Upload the large canvas in batches instead of regenerating mipmaps for every tile.
    const dirty = new Set();
    let pending = 0;
    const next = () => {
      while (pending < 8 && jobs.length) {
        const job = jobs.shift();
        pending += 1;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        img.onload = () => {
          job.g.drawImage(img, job.px, job.py, 256, 256);
          if (!dirty.has(job.map)) {
            dirty.add(job.map);
            setTimeout(() => {
              dirty.delete(job.map);
              job.map.needsUpdate = true;
            }, 120);
          }
          pending -= 1;
          next();
        };
        img.onerror = () => {
          pending -= 1;
          next();
        };
        img.src = src.url(job.z, job.x, job.y);
      }
    };
    next();
  });

  return group;
}
