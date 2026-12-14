# Limak Skopje Luxury Hotel, concept site

An independent concept website for the Limak Skopje Luxury Hotel beside Diamond Mall in
Centar, Skopje. It is not the hotel's official site and takes no bookings.

- A 3D model of the hotel among the real building footprints of Centar is the page's hero.
  Pick a floor on the building, pick a room, then walk through a Deluxe Room in 3D.
- The view out of each room's window is a 3D model of the real surroundings for that room's
  floor, position and side of the building.
- Below it: rooms, dining and spa, meeting halls, and a map of the Municipality of Centar.

There is a second page, `showroom.html`: an apartment presentation in the style of a sales
kiosk, built on a real Skopje flat whose developer publishes the floor plan (East Gate Living,
block A1, type 2T1). See "The apartment presentation" below.

## Run it

You need [Node.js](https://nodejs.org). No `npm install` is required: three.js, Leaflet and
the fonts are already in `vendor/`.

```
npm start
```

Then open http://localhost:4173. A link such as `#room-310-inside` opens that room directly.
The apartment presentation is at http://localhost:4173/showroom.html
(`#inside/A1-2-4/window` opens the window view of the flat on floor 4).

## The apartment presentation

- The neighbourhood from the air with the four blocks of East Gate Living, and a time-of-day
  bar across the top: four moments, a slider over the whole day, four days of the year, and
  "Play the day". The sun is where it really is over Skopje at that time, and shadows follow.
- Apartments: the eight 2T1 apartments on the east side of block A1 in colour by
  availability. Pick one on the building or in the list.
- An apartment's page: areas, the floor plan, hours of direct sun in June and December,
  "Window view", "Walk through", "Add to compare", "Print floor plan".
- Window view from the living room and from the balcony, at the right height for the floor;
  the walk-through of the furnished flat; Compare; Location; a gallery of stills of the model.

What is real: the plan and its room areas, where the apartment is in the block and which way
it faces (eastgateliving.mk brochure and the page of apartment A1-2/26), the surrounding
buildings and satellite ground, the sun's path. Estimated: wall lengths (the plan gives areas,
so lengths were measured from the drawing, about 5% either way) and storey heights. Furniture
and finishes follow photographs of the furnished flat on floor 4 in holiday-rental listings;
none of those photographs or the developer's drawings are in this repository. Sample only:
availability, and the apartments on floors other than 4. The page is an independent concept
and says so on screen.

How it is made to look real:

- Furniture, plants, lamps and small objects are scanned or modelled 3D objects (glTF, in
  `assets/models/`), set down by their size in metres. The bed, kitchen, bathroom and the shell
  of the flat are built in code with rounded edges and photographed surfaces.
- Light comes from the real sun for the hour, a photographed interior and a photographed sky
  (`assets/hdri/`), with contact shade where things meet (ambient occlusion).
- The blocks have cladding panels that stand off the wall, so windows sit in real reveals,
  with curtains and blinds behind reflective glass, sills, handrails and roof plant.
- The courtyard is drawn from OpenStreetMap (lawns, paths, parking, play areas, streets) with
  tiled photographs, so it stays sharp where the satellite picture would blur. Trees are grown
  by ez-tree, and move a little in the wind. Parked cars and lamp posts are illustrative.
- The furniture is not the furniture of the real flat: it is the closest free model to each
  piece in the listing photographs.

Photographs outside the windows: inside the flat, "Outside the windows" switches between the
modelled real surroundings and 360° photographs. A photo set is one place photographed at
several times of day; each shot is tied to the sun (so long after sunrise, such a part of the
night) and the time bar fades from one to the next, the way a sales kiosk does. The two sets
that ship are samples of other places (a lake in South Africa over a whole day, Cape Town at
dawn and sunrise), and the page says so while they are on screen. No free 360° photograph
taken from this building exists. To show the real view, shoot a 360° panorama from a drone at
the height of each floor at a few times of day, save the pictures as `<shot>_8k.jpg`
(8192 x 4096) and `<shot>_4k.jpg` in a folder under `assets/panoramas/`, all turned the same
way with the window's direction in the middle, and add the set to `OUTSIDE` in
`js/showroom.js`.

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
| `js/viewer.js` | Interior viewer: cutaway, walking, the real surroundings and sun outside; optional light probes, contact shade and outdoor shadows |
| `js/interior-deluxe.js`, `js/interior-eastgate.js` | The hotel room and the East Gate flat, as builders for the viewer |
| `js/kit.js` | Shared helpers for building interiors |
| `js/models.js` | Loads glTF furniture and sets it down by its size in metres |
| `js/panorama.js` | 360° photographs behind the glass, faded by time of day |
| `js/grounds.js` | The courtyard: paving, lawns, paths, parking, cars, trees, lamp posts |
| `js/daylight.js`, `js/daybar.js` | Sun position and sky for Skopje; the time-of-day bar |
| `showroom.html`, `css/showroom.css`, `js/showroom.js` | The apartment presentation |
| `js/eastgate.js` | East Gate Living: blocks, apartments, sun-hours on a window |
| `data/eastgate.json` | Surroundings of East Gate Living (built by `tools/build-eastgate.py`) |
| `js/geo.js` | Local coordinate frame and satellite imagery tiles |
| `js/textures.js` | Texture loading (2048 px on desktop, 1024 px on phones) |
| `js/streetview.js`, `js/config.js` | Google Street View and the key setting |
| `js/data.js`, `js/map.js` | Hotel facts, room layout, the Leaflet map |
| `data/site.json` | Building footprints in metres from the hotel (built by `tools/build-data.py`) |
| `assets/textures/` | Surface and facade textures, see `CREDITS.txt` there |
| `assets/models/`, `assets/hdri/` | Furniture models and light probes, see `assets/models/CREDITS.txt` |
| `assets/panoramas/` | 360° photographs for the windows (built by `tools/fetch-panoramas.py`), see `CREDITS.txt` there |
| `tools/` | `build-data.py` and `build-eastgate.py` (OpenStreetMap to site files), `fetch-textures.py` (needs Pillow), `fetch-models.py` (models, light probes, three.js add-ons, ez-tree), `fetch-panoramas.py` (360° photographs, needs Pillow) |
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
- 3D models and light probes: Poly Haven (CC0) and the Khronos glTF Sample Assets. The sofa
  ("GlamVelvetSofa") is © 2021 Wayfair, LLC, CC BY 4.0, shown unchanged in its grey variant;
  the full list is in `assets/models/CREDITS.txt`
- 360° photographs: Poly Haven (CC0), by Greg Zaal, Jarod Guest and Rico Cilliers; list in
  `assets/panoramas/CREDITS.txt`
- three.js (MIT), ez-tree by Daniel Greenheck (MIT) and Leaflet (BSD 2-Clause), licence files
  in `vendor/`
- Fonts: Instrument Serif, DM Sans and Marcellus, SIL Open Font License, licence files in `vendor/fonts/`
