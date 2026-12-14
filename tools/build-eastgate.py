"""Build data/eastgate.json: the surroundings of East Gate Living for the 3D presentation.

Input (© OpenStreetMap contributors, ODbL), downloaded once with:
  curl -o tools/raw-eastgate/osm-area.json \
    "https://api.openstreetmap.org/api/0.6/map.json?bbox=21.4465,41.9925,21.4645,42.0040"

Output: buildings in metres from the middle of the four residential blocks, x to the east and
z to the south (the blocks stand square to the compass within one degree).

Run:  python tools/build-eastgate.py
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "tools", "raw-eastgate", "osm-area.json")
OUT = os.path.join(ROOT, "data", "eastgate.json")

LAT0, LON0 = 41.998186, 21.455098  # the courtyard between blocks A1, A2, B1 and B2
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110574
MALL_WAY = 28221187
BLOCKS = {1465497388: "A1", 1465497389: "A2", 1465497390: "B1", 1465497391: "B2"}
CROSS = (41.96506, 21.39444)  # Millennium Cross on Vodno


def local(lon, lat):
    return [round((lon - LON0) * KX, 2), round(-(lat - LAT0) * KY, 2)]


def area(pts):
    return abs(sum(pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1] for i in range(len(pts) - 1))) / 2


def levels_for(way_id, kind, size):
    base = {"house": 2, "detached": 2, "garage": 1, "garages": 1, "shed": 1, "roof": 1, "outbuilding": 1,
            "retail": 2, "commercial": 3, "industrial": 2, "warehouse": 2, "apartments": 6,
            "residential": 6, "university": 4, "school": 3, "office": 5, "hotel": 6}.get(kind)
    if base is None:
        # Untagged outlines: the big ones here are halls and depots, the small ones houses.
        base = 2 if size > 1500 else 1 + (way_id * 2654435761 % 3)
    return base


def main():
    with open(RAW, encoding="utf-8") as f:
        doc = json.load(f)
    nodes = {e["id"]: e for e in doc["elements"] if e["type"] == "node"}
    buildings = []
    for w in (e for e in doc["elements"] if e["type"] == "way"):
        t = w.get("tags", {})
        if "building" not in t:
            continue
        pts = [local(nodes[n]["lon"], nodes[n]["lat"]) for n in w["nodes"] if n in nodes]
        if len(pts) < 4:
            continue
        kind = t["building"]
        name = t.get("name:en") or t.get("int_name") or t.get("name") or ""
        size = area(pts)
        try:
            levels = float(t.get("building:levels", ""))
        except ValueError:
            levels = levels_for(w["id"], kind, size)
        role = "city"
        if w["id"] in BLOCKS:
            role, name = "subject", BLOCKS[w["id"]]
        elif w["id"] == MALL_WAY:
            role, name, levels = "mall", "East Gate Mall", 3
        elif name == "Hotel Continental":
            levels = 7
        height = round(levels * 3.2 + 1.0, 1)
        if role == "mall":
            height = 21.0
        if kind in ("roof", "outbuilding"):
            height = 3.2
        buildings.append({"id": w["id"], "role": role, "name": name, "kind": kind,
                          "levels": levels, "h": height, "pts": pts})

    # The ground of the complex and the streets round it: lawns, paths, parking, play areas.
    def near(pts, reach=300):
        return any(abs(x) < reach and abs(z) < reach for x, z in pts)

    lawns, parking, play, paths, plot = [], [], [], [], None
    for w in (e for e in doc["elements"] if e["type"] == "way"):
        t = w.get("tags", {})
        if "building" in t:
            continue
        pts = [local(nodes[n]["lon"], nodes[n]["lat"]) for n in w["nodes"] if n in nodes]
        closed = len(pts) > 3 and w["nodes"][0] == w["nodes"][-1]
        if len(pts) < 2 or not near(pts):
            continue
        if closed and t.get("landuse") == "grass" and area(pts) < 30000:
            lawns.append(pts)
        elif closed and t.get("amenity") == "parking":
            parking.append({"pts": pts, "surface": t.get("surface", "asphalt")})
        elif closed and t.get("leisure") in ("playground", "fitness_station"):
            play.append({"pts": pts, "kind": t["leisure"]})
        elif closed and t.get("landuse") == "residential" and "name" in t and near(pts, 120):
            plot = pts
        elif t.get("highway") in ("footway", "steps", "path", "pedestrian"):
            paths.append({"pts": pts, "kind": "foot", "w": 2.6})
        elif t.get("highway") == "service":
            paths.append({"pts": pts, "kind": "dirt" if t.get("surface") == "dirt" else "drive", "w": 4.6})
        elif t.get("highway") in ("residential", "tertiary", "secondary", "primary", "unclassified", "living_street"):
            lanes = 2 if t["highway"] in ("residential", "unclassified", "living_street") else 4
            paths.append({"pts": pts, "kind": "road", "w": 3.3 * lanes + 0.8})

    # Trees are not mapped here: they are set on the lawns of the complex, a few metres apart.
    def inside(x, z, poly):
        hit = False
        for i in range(len(poly) - 1):
            (x0, z0), (x1, z1) = poly[i], poly[i + 1]
            if (z0 > z) != (z1 > z) and x < x0 + (z - z0) * (x1 - x0) / (z1 - z0):
                hit = not hit
        return hit

    def edge_distance(x, z, poly):
        best = 1e9
        for i in range(len(poly) - 1):
            (x0, z0), (x1, z1) = poly[i], poly[i + 1]
            dx, dz = x1 - x0, z1 - z0
            k = max(0, min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz or 1)))
            best = min(best, math.hypot(x - x0 - k * dx, z - z0 - k * dz))
        return best

    trees = []
    for lawn in lawns:
        if not near(lawn, 130) or area(lawn) > 4000:
            continue
        xs = [p[0] for p in lawn]
        zs = [p[1] for p in lawn]
        step = 6.5
        for i in range(int((max(xs) - min(xs)) / step) + 2):
            for j in range(int((max(zs) - min(zs)) / step) + 2):
                seed = (i * 7349 + j * 9151 + int(xs[0] * 13)) & 0xffff
                x = min(xs) + i * step + (seed % 37) / 37 * 3.2
                z = min(zs) + j * step + (seed % 53) / 53 * 3.2
                if inside(x, z, lawn) and edge_distance(x, z, lawn) > 1.6:
                    trees.append([round(x, 1), round(z, 1)])

    cross = local(CROSS[1], CROSS[0])
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({
            "origin": {"lat": LAT0, "lon": LON0},
            "axis": {"x": [1, 0], "z": [0, -1]},
            "attribution": "Map data © OpenStreetMap contributors (ODbL)",
            "vodno": cross,
            "trees": [],
            "grounds": {"plot": plot, "lawns": lawns, "parking": parking, "play": play, "paths": paths, "trees": trees},
            "buildings": buildings,
        }, f, ensure_ascii=False, separators=(",", ":"))

    print("buildings", len(buildings), "trees", len(trees), "lawns", len(lawns), "parking", len(parking), "play", len(play), "paths", len(paths), "plot", bool(plot), "vodno", cross)
    for b in buildings:
        if b["role"] != "city":
            xs = [p[0] for p in b["pts"]]
            zs = [p[1] for p in b["pts"]]
            print(b["role"], b["name"].encode("ascii", "replace").decode(), "x %.1f..%.1f z %.1f..%.1f h %.1f" % (min(xs), max(xs), min(zs), max(zs), b["h"]))


if __name__ == "__main__":
    main()
