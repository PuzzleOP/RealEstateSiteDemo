// The 2D map: Municipality of Centar boundary and the building footprints around the hotel,
// drawn from OpenStreetMap data over OpenStreetMap tiles.
import * as L from 'leaflet';
import { HOTEL, LANDMARKS } from './data.js';

const HOTEL_LL = [HOTEL.lat, HOTEL.lon];

// Leaflet treats a tooltip string as HTML. Building names come from OpenStreetMap, which
// anyone can edit, so they go in as text.
function label(text) {
  const span = document.createElement('span');
  span.textContent = text;
  return span;
}

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

export async function createMap(el) {
  const map = L.map(el, { scrollWheelZoom: false, zoomSnap: 0.25, attributionControl: true });
  map.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  }).addTo(map);
  map.setView(HOTEL_LL, 16.5);

  // Zoom with the wheel only once the map has been clicked, so the page still scrolls past it.
  map.on('click', () => map.scrollWheelZoom.enable());
  el.addEventListener('mouseleave', () => map.scrollWheelZoom.disable());

  const [boundaryData, buildingData] = await Promise.all([
    getJson('data/centar-boundary.geojson'),
    getJson('data/site-buildings.geojson'),
  ]);

  const boundary = L.geoJSON(boundaryData, {
    style: { color: '#8a6f4d', weight: 2.5, dashArray: '8 6', fillColor: '#b59a78', fillOpacity: 0.08 },
    interactive: false,
  }).addTo(map);

  const styleFor = (role, hover) => {
    if (role === 'hotel') return { color: '#202725', weight: 2, fillColor: '#202725', fillOpacity: hover ? 1 : 0.9 };
    if (role === 'mall') return { color: '#8a6f4d', weight: 1.5, fillColor: '#b59a78', fillOpacity: hover ? 0.9 : 0.7 };
    return { color: '#6f746c', weight: 0.8, fillColor: '#8f958b', fillOpacity: hover ? 0.7 : 0.38 };
  };
  const buildings = L.geoJSON(buildingData, {
    style: (f) => styleFor(f.properties.role, false),
    onEachFeature(f, layer) {
      const p = f.properties;
      if (p.role === 'hotel') {
        layer.bindTooltip(label(HOTEL.name), { permanent: true, direction: 'top', className: 'map-tip map-tip-hotel', offset: [0, -4] });
      } else if (p.role === 'mall') {
        layer.bindTooltip(label('Diamond Mall'), { permanent: true, direction: 'bottom', className: 'map-tip' });
      } else if (p.name) {
        layer.bindTooltip(label(p.name), { sticky: true, className: 'map-tip' });
      }
      layer.on('mouseover', () => layer.setStyle(styleFor(p.role, true)));
      layer.on('mouseout', () => layer.setStyle(styleFor(p.role, false)));
    },
  }).addTo(map);

  for (const lm of LANDMARKS) {
    if (lm.name === 'Diamond Mall') continue; // already labelled on its footprint
    L.circleMarker([lm.lat, lm.lon], { radius: 6, color: '#202725', weight: 2, fillColor: '#f3f0e9', fillOpacity: 1 })
      .bindTooltip(label(lm.name), { className: 'map-tip', direction: 'top', offset: [0, -6] })
      .addTo(map);
  }

  const hotelBlock = L.latLngBounds([41.9893, 21.4242], [41.9922, 21.4312]);
  const api = {
    map,
    showHotel() {
      map.flyToBounds(hotelBlock, { duration: 0.8, padding: [20, 20] });
    },
    showCentar() {
      map.flyToBounds(boundary.getBounds(), { duration: 0.8, padding: [20, 20] });
    },
    toggleBoundary(on) {
      if (on) boundary.addTo(map);
      else boundary.remove();
    },
    toggleBuildings(on) {
      if (on) buildings.addTo(map);
      else buildings.remove();
    },
  };
  map.fitBounds(hotelBlock, { padding: [20, 20] });
  return api;
}
