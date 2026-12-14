"""Convert the raw OpenStreetMap extracts in tools/raw/ into the files the site loads.

Inputs  (© OpenStreetMap contributors, ODbL):
  tools/raw/osm-area.json            /api/0.6/map.json for the blocks around the hotel
  tools/raw/osm-centar-relation.json /api/0.6/relation/2439777/full.json (Municipality of Centar)

Outputs:
  data/site.json              buildings / roads / green areas in metres, in a frame aligned
                              with the hotel (x = along the hotel towards ESE, z = towards SSW)
  data/centar-boundary.geojson
  data/site-buildings.geojson footprints in lon/lat for the 2D map

Run:  python tools/build-data.py
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "tools", "raw")
OUT = os.path.join(ROOT, "data")

HOTEL_WAY = 1224736222
MALL_WAY = 1231158369
# Unlevelled "building=yes" outlines that trace the decked-over boulevard beside the hotel.
DECK_WAYS = {1584891258, 1584891259, 1584891260}

LAT0, LON0 = 41.9908333, 21.4270160  # hotel centroid
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110574
# Hotel long axis (east, north) measured from its footprint, and the SSW-facing normal.
UX, UY = 0.8519, -0.5236
VX, VY = -0.5236, -0.8519


def load(name):
    with open(os.path.join(RAW, name), encoding="utf-8") as f:
        return json.load(f)


def local(lon, lat):
    e = (lon - LON0) * KX
    n = (lat - LAT0) * KY
    return [round(e * UX + n * UY, 2), round(e * VX + n * VY, 2)]


def default_levels(way_id, kind):
    base = {"house": 2, "detached": 2, "garage": 1, "garages": 1, "shed": 1, "roof": 1,
            "retail": 2, "commercial": 3, "apartments": 5, "residential": 5,
            "government": 5, "school": 3, "hospital": 4, "office": 6}.get(kind)
    if base is None:
        base = 2 + (way_id * 2654435761 % 4)  # 2..5, stable per building
    return base


def main():
    area = load("osm-area.json")
    nodes = {e["id"]: e for e in area["elements"] if e["type"] == "node"}
    ways = [e for e in area["elements"] if e["type"] == "way"]

    def ring_ll(way):
        return [[nodes[n]["lon"], nodes[n]["lat"]] for n in way["nodes"] if n in nodes]

    buildings, roads, greens, features = [], [], [], []
    hotel_ll = mall_ll = None

    for w in ways:
        t = w.get("tags", {})
        ll = ring_ll(w)
        if len(ll) < 2:
            continue
        pts = [local(lon, lat) for lon, lat in ll]

        if "building" in t and len(ll) >= 4:
            kind = t["building"]
            name = t.get("name:en") or t.get("int_name") or t.get("name") or ""
            levels = None
            try:
                levels = float(t.get("building:levels", ""))
            except ValueError:
                pass
            height = None
            try:
                height = float(str(t.get("height", "")).replace("m", "").strip())
            except ValueError:
                pass
            role = "city"
            if w["id"] == HOTEL_WAY:
                role, hotel_ll = "hotel", ll
            elif w["id"] == MALL_WAY:
                role, mall_ll = "mall", ll
            elif w["id"] in DECK_WAYS:
                role = "deck"
            if levels is None:
                levels = default_levels(w["id"], kind)
            if height is None:
                height = round(levels * 3.2 + 1.0, 1)
            if role == "mall":
                levels, height = 3, 18.0   # three retail floors (limak.com.tr)
            if role == "deck":
                levels, height = 0, 1.2
            buildings.append({"id": w["id"], "role": role, "name": name, "kind": kind,
                              "levels": levels, "h": height, "pts": pts})
            if role != "deck":
                features.append({
                    "type": "Feature",
                    "properties": {"id": w["id"], "role": role, "name": name,
                                   "name_mk": t.get("name", ""), "levels": levels,
                                   "levels_tagged": "building:levels" in t},
                    "geometry": {"type": "Polygon", "coordinates": [ll]},
                })
        elif "highway" in t:
            hw = t["highway"]
            if hw in ("steps", "corridor", "cycleway", "footway"):
                continue
            width = {"tertiary": 10, "tertiary_link": 6, "residential": 6.5,
                     "living_street": 6, "service": 3.6, "pedestrian": 5}.get(hw, 4)
            roads.append({"kind": hw, "w": width, "tunnel": t.get("tunnel") == "yes",
                          "name": t.get("name:en") or t.get("int_name") or t.get("name") or "",
                          "pts": pts})
        elif (t.get("leisure") in ("park", "garden", "playground", "common", "dog_park")
              or t.get("landuse") in ("grass", "forest")) and len(ll) >= 4:
            greens.append({"pts": pts})

    with open(os.path.join(OUT, "site.json"), "w", encoding="utf-8") as f:
        json.dump({
            "origin": {"lat": LAT0, "lon": LON0},
            "axis": {"x": [UX, UY], "z": [VX, VY]},
            "attribution": "Map data © OpenStreetMap contributors (ODbL)",
            "buildings": buildings, "roads": roads, "greens": greens,
        }, f, ensure_ascii=False, separators=(",", ":"))

    with open(os.path.join(OUT, "site-buildings.geojson"), "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": features}, f,
                  ensure_ascii=False, separators=(",", ":"))

    # --- Centar municipality boundary: stitch the relation's outer ways into one ring
    rel_doc = load("osm-centar-relation.json")
    rnodes = {e["id"]: e for e in rel_doc["elements"] if e["type"] == "node"}
    rways = {e["id"]: e for e in rel_doc["elements"] if e["type"] == "way"}
    rel = next(e for e in rel_doc["elements"] if e["type"] == "relation")
    segs = [list(rways[m["ref"]]["nodes"]) for m in rel["members"]
            if m["type"] == "way" and m.get("role", "outer") in ("outer", "")]
    ring = segs.pop(0)
    while segs:
        for i, s in enumerate(segs):
            if s[0] == ring[-1]:
                ring += s[1:]
            elif s[-1] == ring[-1]:
                ring += s[-2::-1]
            elif s[-1] == ring[0]:
                ring = s[:-1] + ring
            elif s[0] == ring[0]:
                ring = s[:0:-1] + ring
            else:
                continue
            segs.pop(i)
            break
        else:
            raise SystemExit("Centar boundary ways do not form a single ring")
    assert ring[0] == ring[-1], "Centar boundary ring is not closed"
    coords = [[rnodes[n]["lon"], rnodes[n]["lat"]] for n in ring]
    with open(os.path.join(OUT, "centar-boundary.geojson"), "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": [{
            "type": "Feature",
            "properties": {"name": rel["tags"].get("name:en", "Municipality of Centar"),
                           "name_mk": rel["tags"].get("name", ""),
                           "source": "OpenStreetMap relation 2439777"},
            "geometry": {"type": "Polygon", "coordinates": [coords]},
        }]}, f, ensure_ascii=False, separators=(",", ":"))

    hotel = next(b for b in buildings if b["role"] == "hotel")
    xs = [p[0] for p in hotel["pts"]]
    zs = [p[1] for p in hotel["pts"]]
    print("buildings", len(buildings), "roads", len(roads), "greens", len(greens))
    print("hotel local bbox x %.1f..%.1f  z %.1f..%.1f" % (min(xs), max(xs), min(zs), max(zs)))
    print("centar ring points", len(coords))
    print("hotel/mall found:", hotel_ll is not None, mall_ll is not None)


if __name__ == "__main__":
    main()
