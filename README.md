# Five properties you can walk through (demonstration)

A static site that presents property the way a sales kiosk does: a furnished 3D model you walk
through in the browser, with the time of day and the view outside the windows.
`index.html` lists five:

| Listing | Page | What it is |
| --- | --- | --- |
| Casa Marea, beach house | `property.html?p=beach-house` | Invented. One floor, a deck on the sand |
| Garden House, two floors | `property.html?p=family-house` | Invented. Stairs you walk up and down |
| Pine Lake Cabin | `property.html?p=cabin` | Invented. Timber, open roof, a stove and a porch |
| Deluxe Room 309 | `hotel.html` | Concept site for the Limak Skopje Luxury Hotel, Centar, Skopje |
| One-bedroom 2T1 | `showroom.html` | Concept presentation of a real flat, East Gate Living, Skopje |

The three invented listings are demonstrations: the property, its price and its address do not
exist, and the pages say so. The hotel and apartment pages are independent concept studies of
real buildings. They are not the official sites, are not made by or for the owners and take no
bookings, and they say so on screen.

The hotel page: a 3D model of the hotel among the real building footprints of Centar. Pick a
floor on the building, pick a room, then walk through a Deluxe Room; the view out of the window
is a model of the real surroundings for that room's floor and side. Below it: rooms, dining and
spa, meeting halls and a map of the municipality. The apartment page is described under "The
apartment presentation" below.

## Run it

You need [Node.js](https://nodejs.org). No `npm install` is required: three.js, Leaflet and
the fonts are already in `vendor/`.

```
npm start
```

Then open http://localhost:4173. Links can open one place directly:
`hotel.html#room-310-inside` (that hotel room), `showroom.html#inside/A1-2-4/window` (the window
view of the flat on floor 4), `property.html?p=cabin#stove` (a viewpoint of a listing).

For production, run `npm run build` with Node 18 or later in a clean checkout and serve
only `dist/`. The build splits the embedded tree textures so the browser only downloads
the species in use. The source files still work with `npm start`.

The default tour uses 1K surfaces, 4K panoramas and a capped drawing buffer. For
presentations, open `showroom.html?quality=high`, `hotel.html?quality=high` or
`property.html?p=cabin&quality=high`. On supported desktops this restores 2K
surfaces, 8K panoramas, the finest satellite layer and full-resolution shading.

## The demonstration listings

`property.html` shows whichever listing `?p=` names. On the page: the whole house as a cutaway
model (one floor at a time in the two-floor house), a button for every room, walking by clicking
the floor or with the arrow keys, the time-of-day bar, sample 360° photographs outside the
windows, a guided tour that visits every room by itself, and "Details and plan" with the facts,
a floor plan and a still of every room.

Every property comes in three designs, chosen under "Design" while you stand in it: the same
rooms with other floors, walls, cabinets, bed linen and sofa. `property.html?p=cabin&d=whitewash`
opens one directly. `js/designs.js` explains how a design is written: `finishes` changes a
material (another colour, or the look of another material), and `things` changes the options of
a piece that has a `key` in the plan (another model, another colour of the same sofa). The hotel
room and the apartment have the same control; there the first design follows the real
room and the other two are illustrative studies, not offers by the hotel or the developer.

A listing is one plain description in `js/properties.js`: its size, rooms, walls with their
doors and windows, furniture by position in metres, viewpoints and facts. `js/plan.js` builds
the 3D model from it and the drawn floor plan comes from the same data, so the two cannot
disagree. The format is documented at the top of `js/plan.js`. To add a listing, copy one in
`js/properties.js`, change it, and add a row to `index.html` with a cover picture in
`assets/covers/`.

For a real listing, replace the sample 360° photographs as described at the end of the next
section (the sets for these pages are in `OUTSIDE` in `js/properties.js`).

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
| `index.html`, `css/home.css`, `js/home.js` | The home page listing the five properties |
| `assets/covers/` | Its pictures: stills taken from the walk-throughs |
| `property.html`, `css/property.css`, `js/property.js` | The page of a demonstration listing |
| `js/properties.js` | The three demonstration listings and their photo sets, as data |
| `js/plan.js` | Builds a walkable interior and its roof from such a description |
| `js/designs.js` | One interior in several designs: switches finishes and pieces of furniture in place |
| `js/fittings.js` | Shared finishes and built fittings: bed, kitchen, table, wardrobe, vanity with a real mirror, shower, bath, stairs, railing, lamps |
| `hotel.html`, `css/styles.css` | The hotel page and the shared base styles |
| `js/main.js` | Hotel page: scroll-driven intro, floor and room picker, room tour overlay |
| `js/exterior.js` | The hotel, the city around it, sky and ground |
| `js/viewer.js` | Interior viewer: cutaway, walking, several storeys joined by stairs, the real surroundings or open ground and sun outside; optional light probes, contact shade and outdoor shadows |
| `js/interior-deluxe.js`, `js/interior-eastgate.js` | The hotel room and the East Gate flat, as builders for the viewer |
| `js/kit.js` | Shared helpers for building interiors |
| `js/models.js` | Loads glTF furniture and sets it down by its size in metres |
| `js/panorama.js` | 360° photographs behind the glass, faded by time of day; a set with few shots is tinted towards the hour's light |
| `js/grounds.js` | The courtyard: paving, lawns, paths, parking, cars, trees, lamp posts |
| `js/daylight.js`, `js/daybar.js` | Sun position and sky for Skopje; the time-of-day bar |
| `showroom.html`, `css/showroom.css`, `js/showroom.js` | The apartment presentation |
| `js/eastgate.js` | East Gate Living: blocks, apartments, sun-hours on a window |
| `data/eastgate.json` | Surroundings of East Gate Living (built by `tools/build-eastgate.py`) |
| `js/geo.js` | Local coordinate frame and satellite imagery tiles |
| `js/textures.js` | Texture loading (1024 px by default, 2048 px for high detail on desktop) |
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
  ("GlamVelvetSofa") is © 2021 Wayfair, LLC, CC BY 4.0, shown unchanged in its grey and
  champagne variants;
  the full list is in `assets/models/CREDITS.txt`
- 360° photographs: Poly Haven (CC0), by Greg Zaal, Jarod Guest, Rico Cilliers, Andreas Mischok
  and Dimitrios Savva; list in
  `assets/panoramas/CREDITS.txt`
- three.js (MIT, with its Reflector add-on for the mirrors), ez-tree by Daniel Greenheck (MIT) and Leaflet (BSD 2-Clause), licence files
  in `vendor/`
- Fonts: Instrument Serif, DM Sans and Marcellus, SIL Open Font License, licence files in `vendor/fonts/`
