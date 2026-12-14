# QWERTY: property presentations you can walk through (demonstration)

A demonstration site by QWERTY (qwerty.com.mk), in the company's colours and typefaces: navy
and mint, Montserrat and Open Sans. Every page carries the QWERTY mark and the word
“Demonstration”; nothing on it is for sale.

A static site that presents property the way a sales kiosk does: a furnished 3D model you walk
through in the browser, with the time of day and the view outside the windows.
`index.html` lists seven:

| Listing | Page | What it is |
| --- | --- | --- |
| Casa Marea, beach house | `property.html?p=beach-house` | Invented. One floor, a deck on the sand |
| Garden House, two floors | `property.html?p=family-house` | Invented. Stairs you walk up and down |
| Pine Lake Cabin | `property.html?p=cabin` | Invented. Timber, open roof, a stove and a porch |
| Deluxe Room 309 | `hotel.html` | Concept site for the Limak Skopje Luxury Hotel, Centar, Skopje |
| One-bedroom 2T1 | `showroom.html` | Concept presentation of a real flat, East Gate Living, Skopje |
| A tower of 42 floors | `finder.html` | Concept apartment finder on Cevahir Sky City, Aerodrom, Skopje. Sample apartments |
| A tower in the real Tokyo | `finder.html?site=tokyo` | The same finder inside Japan's open 3D survey of Tokyo. Sample apartments |

An eighth entry, `stills.html`, shows Cevahir Sky City again as rendered pictures you can
click; see "Rendered pictures" below.

The three invented listings are demonstrations: the property, its price and its address do not
exist, and the pages say so. The hotel and apartment pages are independent concept studies of
real buildings. They are not the official sites, are not made by or for the owners and take no
bookings, and they say so on screen. The two apartment finders are independent concepts as
well; see "The apartment finders" below.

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
the species in use. The source files still work with `npm start`. The 3D models, textures,
360° photographs and rendered pictures come to about 420 MB. For the Tokyo example the host
must serve two kinds of file that some hosts do not know: `.wasm`
(`vendor/three/addons/libs/draco/gltf/draco_decoder.wasm`, as `application/wasm`) and `.b3dm`
(the city tiles in `assets/tokyo/`, as `application/octet-stream`).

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

## Rendered pictures

`stills.html` shows the four towers of Cevahir Sky City as pictures rendered ahead of time in
Blender (Cycles): sun, sky, reflections in the glass and shadows that a browser cannot work out
while you watch. There are 96 places on a ring round the towers, one every 3.75 degrees, and
each is rendered three times: by day, at sunset, and at night with the windows and street
lamps lit. Drag the picture and the towers turn like a model, all the way round, and run on a
little when you let go; the dropdown and the arrow keys go side by side. "Time of day" fades
the same view into another hour. The page lays the apartments over each picture: point at one
for its size, click it for its sheet, and "Walk inside" opens the same flat as a walk-through.
The dropdowns mark the apartments that match (tower, bedrooms, floor, availability).

While the towers turn, half-size pictures are drawn on a canvas, every one of the 96; the
apartments' outlines are put away until they stop. They come to rest on every second place,
where a full-size picture (2400 by 1500) fades in.

The pictures hold no information about the apartments. `data/stills-skycity.json` records
where each was taken from and with what lens, and `js/stills.js` works out from the same
tower outlines the finder uses where each apartment's stretch of facade falls in the picture,
leaving out what another tower hides. So the apartments in the pictures, in the finder and in
the walk-throughs are the same ones, and a real unit list would change all three at once.

To make the pictures again: `python tools/render-skycity.py` (needs Blender 4.2 or later and
Pillow; about an hour for the three times of day on one recent graphics card, longer if
something else is using it; `--times day` makes one of them). It runs
`tools/skycity-scene.py` inside Blender, which builds everything from `data/skycity.json`.
Real in the pictures, as in that file: where each building stands, its outline and height,
the streets and parks (OpenStreetMap). Drawn for the picture: facades (photographs of
building fronts from `assets/textures`, fitted bay by bay and tinted), balconies, roofs and
what stands on them, the surfaces of streets, pavements and lawns, crossings, trees, cars,
vans and buses, street lamps, lit windows, drives, and all the land beyond the mapped area, the mountains included. The pictures are not
photographs and not the developer's own renders, and the page says so.

## The apartment finders

`finder.html` is a sales tool for a whole tower: the building from the air with every apartment
as a coloured band on the facade (one colour per number of bedrooms), filters for bedrooms,
living area, floor and availability, a drawing of each floor, a list of all apartments, a sheet
for one apartment with its plan, the view from its window at the right height and side, a view
from the street, places nearby and the time-of-day bar. "Walk inside" opens the apartment as a
furnished walk-through (`property.html?p=skycity&u=D2404`) with the surroundings outside its
windows. `finder.html#D2404` opens one apartment's sheet directly.

The page was written for this site. It does the same job as the developers' own "3D map" tools
and copies nothing from them.

Two sites use it, chosen by `?site=`:

- **Cevahir Sky City, Skopje** (`finder.html`). The four towers and the buildings around them
  are OpenStreetMap footprints raised to their height, on satellite ground. Road surfaces,
  moving traffic, parked cars, lamp posts and trees are placed by rule along the real mapped
  streets (`js/streets.js`): the streets are where they really are, the things on them are
  illustrative.
- **Kachidoki, Tokyo** (`finder.html?site=tokyo`). Here the city is real: the surveyed,
  photo-textured 3D model of Chuo, Minato and Koto wards from Project PLATEAU (Japan's Ministry
  of Land, Infrastructure, Transport and Tourism), with its bridges, trees and street furniture.
  The tiles within 800 m of the tower are kept in `assets/tokyo/` (66 MB), made lighter by
  `tools/bake-tokyo.py`: smaller photographs, no attribute tables. So the neighbourhood comes
  from this site within seconds; the far city is streamed from PLATEAU's servers behind it
  (3D Tiles), which needs an internet connection and can take a minute on a first visit. The
  tower is a real residential tower shown under an
  invented name, "Kachidoki Riverside". Traffic drives on the left along the real mapped
  streets. This example shows what a property looks like once its surroundings have been
  captured for real; for a city without an open survey (Skopje has none) the same result needs
  a drone survey of the plot, or Google's Photorealistic 3D Tiles with your own key.

Sample only, in both: the apartments, how each floor is divided, sizes, layouts, furniture and
availability. The pages say so on screen, and that they are not made by or for the buildings'
owners.

How it is put together: `js/skycity.js` holds the sites, divides a tower's outline into
apartments and draws the bands; `js/skyflat.js` turns one apartment into a plan for
`js/plan.js` and sets the real surroundings outside it; `js/survey.js` streams the 3D Tiles
(with 3DTilesRendererJS), shrinks their photographs by distance so they fit in memory, and
leaves the listing's own tower out of the view from inside it. A site is one file in `data/`
made by `tools/build-skycity.py` or `tools/build-tokyo.py` from OpenStreetMap. To add a tower
in another PLATEAU city, copy `tools/build-tokyo.py`, point it at the tower's OpenStreetMap way
and at the city's tile sets from the PLATEAU data catalogue, add the site to `SITES` in
`js/skycity.js`, and bake the tiles round it as `tools/bake-tokyo.py` does (it needs Pillow).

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
| `index.html`, `css/home.css` | The home page: QWERTY's bar, the eight examples as picture tiles, what a presentation does |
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
| `js/daylight.js`, `js/daybar.js` | Sun position and sky at the site; the time-of-day bar |
| `showroom.html`, `css/showroom.css`, `js/showroom.js` | The apartment presentation |
| `js/eastgate.js` | East Gate Living: blocks, apartments, sun-hours on a window |
| `data/eastgate.json` | Surroundings of East Gate Living (built by `tools/build-eastgate.py`) |
| `finder.html`, `css/finder.css`, `js/finder.js` | The apartment finder |
| `js/skycity.js`, `js/skyflat.js` | Its sites, towers and apartments; one apartment as a walk-through |
| `js/streets.js` | Road surfaces, traffic, parked cars, lamp posts and trees along mapped streets |
| `stills.html`, `css/stills.css`, `js/stills.js` | The towers as rendered pictures with the apartments marked on them |
| `assets/stills/skycity/`, `data/stills-skycity.json` | The pictures, a folder for each time of day (WebP: 48 full size, 96 half size), and where each was taken from |
| `js/dock.js` | The bar of dropdowns and buttons at the foot of every walk-through and of the pictures |
| `assets/brand/` | The QWERTY logo, from qwerty.com.mk: white letters for dark headers, ink letters for light ones |
| `js/flatplan.js` | The plan of a sample apartment in the towers: on its card, and large in a pop-up with the size of every room |
| `js/survey.js` | Streams a surveyed 3D city (3D Tiles) into the scene |
| `data/skycity.json`, `data/tokyo.json` | The two finder sites (built by `tools/build-skycity.py` and `tools/build-tokyo.py`; their OpenStreetMap extracts are in `tools/raw-skycity/` and `tools/raw-tokyo/`) |
| `js/geo.js` | Local coordinate frame and satellite imagery tiles |
| `js/textures.js` | Texture loading (1024 px by default, 2048 px for high detail on desktop) |
| `js/streetview.js`, `js/config.js` | Google Street View and the key setting |
| `js/data.js`, `js/map.js` | Hotel facts, room layout, the Leaflet map |
| `data/site.json` | Building footprints in metres from the hotel (built by `tools/build-data.py`) |
| `assets/textures/` | Surface and facade textures, see `CREDITS.txt` there |
| `assets/models/`, `assets/hdri/` | Furniture models and light probes, see `assets/models/CREDITS.txt` |
| `assets/panoramas/` | 360° photographs for the windows (built by `tools/fetch-panoramas.py`), see `CREDITS.txt` there |
| `assets/tokyo/` | The surveyed city within 800 m of the Tokyo tower (built by `tools/bake-tokyo.py`), see `CREDITS.txt` there |
| `tools/` | `build-data.py`, `build-eastgate.py`, `build-skycity.py` and `build-tokyo.py` (OpenStreetMap to site files), `bake-tokyo.py` (PLATEAU tiles to `assets/tokyo/`, needs Pillow), `render-skycity.py` with `skycity-scene.py` (the rendered pictures, needs Blender and Pillow), `fetch-textures.py` (needs Pillow), `fetch-models.py` (models, light probes, three.js add-ons, ez-tree), `fetch-panoramas.py` (360° photographs, needs Pillow) |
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
- 3D city model of Tokyo: Project PLATEAU, Ministry of Land, Infrastructure, Transport and
  Tourism of Japan, open data under terms compatible with CC BY 4.0. The tiles near the tower
  are in `assets/tokyo/` with smaller photographs and without attribute tables (see
  `CREDITS.txt` there); the rest is streamed from PLATEAU's servers. Shown brightened
- Textures: Poly Haven and ambientCG, CC0
- 3D models and light probes: Poly Haven (CC0) and the Khronos glTF Sample Assets. The sofa
  ("GlamVelvetSofa") is © 2021 Wayfair, LLC, CC BY 4.0, shown unchanged in its grey and
  champagne variants;
  the full list is in `assets/models/CREDITS.txt`
- 360° photographs: Poly Haven (CC0), by Greg Zaal, Jarod Guest, Rico Cilliers, Andreas Mischok
  and Dimitrios Savva; list in
  `assets/panoramas/CREDITS.txt`
- three.js (MIT, with its Reflector add-on for the mirrors and the Draco mesh decoder, Apache-2.0), 3DTilesRendererJS by NASA-AMMOS (Apache-2.0), ez-tree by Daniel Greenheck (MIT) and Leaflet (BSD 2-Clause), licence files
  in `vendor/`
- Fonts: Montserrat, Open Sans and Marcellus, SIL Open Font License, licence files in `vendor/fonts/`
