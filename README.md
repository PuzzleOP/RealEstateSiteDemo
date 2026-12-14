# Limak Skopje Luxury Hotel, concept site

An independent concept website for the Limak Skopje Luxury Hotel beside Diamond Mall in
Centar, Skopje. It is not the hotel's official site and takes no bookings.

- A 3D model of the hotel among the real building footprints of Centar is the page's hero.
  Pick a floor on the building, pick a room, then walk through a Deluxe Room in 3D.
- The view out of each room's window is a 3D model of the real surroundings for that room's
  floor, position and side of the building.
- Below it: rooms, dining and spa, meeting halls, and a map of the Municipality of Centar.

## Run it

You need [Node.js](https://nodejs.org). No `npm install` is required: three.js, Leaflet and
the fonts are already in `vendor/`.

```
npm start
```

Then open http://localhost:4173. A link such as `#room-310-inside` opens that room directly.

## Google Maps key (optional)

Street View through the room's window and Google satellite imagery on the ground need your own
Google Maps Platform browser key. Put it in `js/config.js`, or paste it into the panel that
opens when you press "Street View" in a room (it is then kept in that browser only).

- Maps JavaScript API: Street View
- Map Tiles API: Google satellite imagery

Without a key the ground uses Esri World Imagery and the Street View button offers links that
open the same view in Google Maps. The Google code paths were written from Google's
documentation and have not been run with a key yet. Never commit a key to this repository.

## Layout

| Path | What it is |
| --- | --- |
| `index.html`, `css/styles.css` | The page and its styles |
| `js/main.js` | Scroll-driven intro, floor and room picker, room tour overlay |
| `js/exterior.js` | The hotel, the city around it, sky and ground |
| `js/room.js` | The walkable room and the view from its window |
| `js/geo.js` | Local coordinate frame and satellite imagery tiles |
| `js/textures.js` | Texture loading (2048 px on desktop, 1024 px on phones) |
| `js/streetview.js`, `js/config.js` | Google Street View and the key setting |
| `js/data.js`, `js/map.js` | Hotel facts, room layout, the Leaflet map |
| `data/site.json` | Building footprints in metres from the hotel (built by `tools/build-data.py`) |
| `assets/textures/` | Surface and facade textures, see `CREDITS.txt` there |
| `tools/` | `build-data.py` (OpenStreetMap to `site.json`), `fetch-textures.py` (needs Pillow) |
| `server.mjs` | The small static server behind `npm start` |

## What is real and what is illustrative

Hotel facts (room types, sizes, venues, opening hours, meeting halls) come from
limakhotels.com and limak.com.tr. The hotel does not publish its floor plans, so room
positions, room numbers and the room's layout are an illustration built from its published
room counts and photographs. The facades of the neighbouring buildings are generic
photographs, not pictures of the real buildings.

## Credits

- Map data and building footprints © OpenStreetMap contributors (ODbL)
- Satellite imagery: Esri World Imagery (Esri, Maxar, Earthstar Geographics and the GIS user
  community), or Google when a key is set
- Textures: Poly Haven and ambientCG, CC0
- three.js (MIT) and Leaflet (BSD 2-Clause), licence files in `vendor/`
- Fonts: Instrument Serif, DM Sans and Marcellus, SIL Open Font License, licence files in `vendor/fonts/`
