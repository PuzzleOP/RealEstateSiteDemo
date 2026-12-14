"""Build data/tokyo.json: a riverside tower in Kachidoki, Tokyo, for the apartment finder.

Here the city itself is not built from the map. It is streamed as it was surveyed: Project
PLATEAU, the open 3D city model of Japan's Ministry of Land, Infrastructure, Transport and
Tourism (CC BY 4.0), with photo-textured buildings, bridges, trees and street furniture.
The map supplies only what the finder draws itself: the tower's outline, the streets the
traffic follows, and the names of places nearby.

Input (© OpenStreetMap contributors, ODbL). The two downloads are 9 MB together, so the tool
keeps just the ways it needs in tools/raw-tokyo/osm-extract.json and works from that:
  curl -o east.json "https://api.openstreetmap.org/api/0.6/map.json?bbox=139.7705,35.6545,139.7905,35.6705"
  curl -o west.json "https://api.openstreetmap.org/api/0.6/map.json?bbox=139.7665,35.6545,139.7705,35.6670"
  python tools/build-tokyo.py east.json west.json     (first time: makes the extract)
  python tools/build-tokyo.py                         (afterwards)

To refresh the baked copy of the tiles round the tower: run this, then tools/bake-tokyo.py,
then this again (it points the page at whatever is in assets/tokyo/).
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
EXTRACT = os.path.join(HERE, "raw-tokyo", "osm-extract.json")
OUT = os.path.join(ROOT, "data", "tokyo.json")

TOWER_WAY = 685396628  # a 43-storey slab of apartments on the Sumida, beside Kachidoki Bridge
GROUND = 39.6  # metres above the ellipsoid at the foot of the tower (the survey's heights)
REACH = 700  # metres of streets round the tower
KY = 110574

ROADS = {
    "trunk": "main", "trunk_link": "main", "primary": "main", "primary_link": "main",
    "secondary": "main", "secondary_link": "main", "tertiary": "street", "tertiary_link": "street",
    "unclassified": "street", "residential": "lane", "living_street": "lane",
}
PLACES = {
    "school": "School", "kindergarten": "Kindergarten", "hospital": "Hospital", "clinic": "Clinic",
    "mall": "Shopping", "supermarket": "Supermarket", "department_store": "Shopping", "park": "Park",
    "garden": "Garden", "sports_centre": "Sport", "university": "University", "theatre": "Culture",
    "marketplace": "Market", "station": "Station", "museum": "Museum", "library": "Library",
}

# Project PLATEAU, Chuo, Minato and Koto wards, 2025 release. `error` is how coarse a tile may
# look on screen, in pixels, before a finer one is fetched. Sets marked `bake` have the tiles
# round the tower copied into assets/tokyo/ by tools/bake-tokyo.py, made lighter; the rest of
# each set, and the other sets, are streamed from PLATEAU's servers.
ASSETS = "https://assets.cms.plateau.reearth.io/assets/"
TILES = [
    {"key": "chuo", "name": "Buildings, Chuo", "source": ASSETS + "09/83a3f6-6605-477c-84dc-a973008b5a27/13102_chuo-ku_pref_2025_citygml_1_op_bldg_3dtiles_13102_chuo-ku_lod2/tileset.json", "error": 12, "night": True, "bake": True},
    {"key": "minato", "name": "Buildings, Minato", "source": ASSETS + "b5/b5f79e-0c6c-4fc7-adde-6522014243a2/13103_minato-ku_pref_2025_citygml_1_op_bldg_3dtiles_13103_minato-ku_lod2/tileset.json", "error": 22, "night": True},
    {"key": "koto", "name": "Buildings, Koto", "source": ASSETS + "80/e01efb-831d-4752-a10e-63b407ee2201/13108_koto-ku_pref_2025_citygml_1_op_bldg_3dtiles_13108_koto-ku_lod2/tileset.json", "error": 22, "night": True, "bake": True},
    {"key": "bridges", "name": "Bridges", "source": ASSETS + "2f/77dc90-7824-4349-924a-f5f862c430d4/13102_chuo-ku_pref_2025_citygml_1_op_brid_3dtiles_lod2/tileset.json", "error": 10, "bake": True},
    {"key": "trees", "name": "Trees", "source": ASSETS + "4d/c1608e-c715-4418-a8e7-7f41259fa94b/13102_chuo-ku_pref_2025_citygml_1_op_veg_SolitaryVegetationObject_3dtiles_lod3/tileset.json", "error": 16, "late": True},
    {"key": "furniture", "name": "Street furniture", "source": ASSETS + "ec/f1c5d7-6508-4809-8c6a-fb953933766d/13102_chuo-ku_pref_2025_citygml_1_op_frn_3dtiles_lod3/tileset.json", "error": 14, "late": True},
]


def tile_sets():
    """Each set with the address the page loads it from: the baked copy when there is one."""
    out = []
    for t in TILES:
        local = "assets/tokyo/%s/tileset.json" % t["key"]
        baked = t.get("bake") and os.path.exists(os.path.join(ROOT, *local.split("/")))
        out.append({**t, "url": local if baked else t["source"]})
    return out


def extract(paths):
    """Keep the tower, the streets and the named places of the full downloads."""
    nodes, ways, keep = {}, {}, {}
    for path in paths:
        with open(path, encoding="utf-8") as f:
            for e in json.load(f)["elements"]:
                (nodes if e["type"] == "node" else ways if e["type"] == "way" else keep)[e["id"]] = e
    out = {}
    for w in ways.values():
        t = w.get("tags", {})
        named = (t.get("amenity") or t.get("shop") or t.get("leisure") or t.get("railway") or t.get("tourism")) in PLACES and t.get("name:en")
        if w["id"] == TOWER_WAY or t.get("highway") in ROADS or named:
            out[("way", w["id"])] = w
            for n in w["nodes"]:
                if n in nodes:
                    out[("node", n)] = {k: nodes[n][k] for k in ("type", "id", "lat", "lon")}
    for n in nodes.values():
        t = n.get("tags", {})
        if (t.get("amenity") or t.get("shop") or t.get("leisure") or t.get("railway") or t.get("tourism")) in PLACES and t.get("name:en"):
            out[("node", n["id"])] = {k: n[k] for k in ("type", "id", "lat", "lon", "tags")}
    os.makedirs(os.path.dirname(EXTRACT), exist_ok=True)
    with open(EXTRACT, "w", encoding="utf-8") as f:
        json.dump({"attribution": "© OpenStreetMap contributors, ODbL", "elements": list(out.values())}, f, ensure_ascii=False, separators=(",", ":"))
    print("extract:", len(out), "elements,", os.path.getsize(EXTRACT) // 1024, "KB")


def main():
    if len(sys.argv) > 1:
        extract(sys.argv[1:])
    with open(EXTRACT, encoding="utf-8") as f:
        raw = json.load(f)
    nodes = {e["id"]: e for e in raw["elements"] if e["type"] == "node"}
    ways = [e for e in raw["elements"] if e["type"] == "way"]
    tower = next(w for w in ways if w["id"] == TOWER_WAY)
    corners = [nodes[n] for n in tower["nodes"][:-1]]
    lat0 = sum(p["lat"] for p in corners) / len(corners)
    lon0 = sum(p["lon"] for p in corners) / len(corners)
    kx = 111320 * math.cos(math.radians(lat0))
    local = lambda p: [round((p["lon"] - lon0) * kx, 2), round(-(p["lat"] - lat0) * KY, 2)]  # x east, z south
    r1 = lambda p: [round(p[0], 1), round(p[1], 1)]

    # ---- the tower, and how its floors are divided -------------------------------------------
    outline = [local(nodes[n]) for n in tower["nodes"]]
    pts = outline[:-1]
    twice = sum(p[0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * p[1] for i, p in enumerate(pts))
    if twice < 0:
        pts = pts[::-1]  # the same way round as ringOf() in js/skycity.js walks it
    sides = [math.dist(p, pts[(i + 1) % len(pts)]) for i, p in enumerate(pts)]
    total = sum(sides)
    longest = max(sides)

    def cuts(shares):
        """One apartment across each short end, and `shares` of each long side."""
        out, at = [], 0.0
        for k, side in enumerate(sides):
            if side > longest * 0.6:
                part = shares if k % 4 < 2 else shares[::-1]
                run = 0.0
                for share in part:
                    out.append(round((at + run * side) / total, 4))
                    run += share
            else:
                out.append(round(at / total, 4))
            at += side
        return out

    levels = int(tower["tags"]["building:levels"])
    height = float(tower["tags"]["height"])
    project = {
        "name": "Kachidoki Riverside",
        "tower": "K",
        "place": "Kachidoki, Chuo, Tokyo",
        "floors": levels,
        "firstHome": 3,
        "storey": round(height * 0.955 / levels, 2),
        "cuts": cuts([0.2, 0.19, 0.24, 0.18, 0.19]),
        "cutsTop": cuts([0.5, 0.5]),
        "height": height,
        "single": True,
        "proud": 1.1,
        "view": [470, 1.22, 0.0],
        "hour": 15,
    }

    # ---- the streets the traffic follows -------------------------------------------------------
    roads = []
    for w in ways:
        t = w.get("tags", {})
        kind = ROADS.get(t.get("highway"))
        # Bridges and flyovers stand above the ground the cars are drawn on, so traffic ends there.
        if not kind or t.get("bridge") or t.get("tunnel") or t.get("layer", "0") not in ("0", ""):
            continue
        line = [local(nodes[n]) for n in w["nodes"] if n in nodes]
        run = []
        for p in line + [None]:
            if p is not None and math.hypot(*p) <= REACH:
                run.append(r1(p))
                continue
            if len(run) > 1:
                lanes = t.get("lanes", "")
                roads.append({"kind": kind, "oneway": t.get("oneway") == "yes", "lanes": int(lanes) if lanes.isdigit() else 0, "pts": run})
            run = []

    # ---- places nearby ---------------------------------------------------------------------------
    found = {}
    for e in raw["elements"]:
        t = e.get("tags", {})
        kind = PLACES.get(t.get("amenity") or t.get("shop") or t.get("leisure") or t.get("railway") or t.get("tourism"))
        name = t.get("name:en")
        if not kind or not name:
            continue
        if e["type"] == "node":
            at = local(e)
        else:
            ring = [local(nodes[n]) for n in e["nodes"] if n in nodes]
            at = [sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)]
        m = math.hypot(*at)
        if 60 < m < 900 and (name not in found or m < found[name]["m"]):
            found[name] = {"name": name, "kind": kind, "at": r1(at), "m": int(round(m / 10) * 10)}
    places = sorted(found.values(), key=lambda p: p["m"])[:14]

    doc = {
        "origin": {"lat": round(lat0, 7), "lon": round(lon0, 7), "h": GROUND, "tz": 9},
        "axis": {"x": [1, 0], "z": [0, -1]},
        "attribution": "Map data © OpenStreetMap contributors (ODbL)",
        "survey": "3D city model: Project PLATEAU, MLIT Japan (CC BY 4.0)",
        "drive": "left",
        "gain": {"ground": 2.0, "tiles": 1.7},  # the survey's photographs are dark beside this site's daylight
        "project": project,
        "tiles": tile_sets(),
        "buildings": [{"id": TOWER_WAY, "role": "subject", "name": project["tower"], "kind": "apartments", "levels": levels, "h": height, "pts": outline}],
        "places": places,
        "roads": roads,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    by = {}
    for road in roads:
        length = sum(math.dist(road["pts"][i], road["pts"][i + 1]) for i in range(len(road["pts"]) - 1))
        by[road["kind"]] = (by.get(road["kind"], (0, 0))[0] + 1, by.get(road["kind"], (0, 0))[1] + length)
    print("tower sides:", [round(s, 1) for s in sides], "cuts:", project["cuts"], "top:", project["cutsTop"], "storey:", project["storey"])
    print("roads:", {k: (n, round(m)) for k, (n, m) in by.items()}, "places:", len(places), [p["name"].encode("ascii", "replace").decode() for p in places])
    print("wrote", OUT, os.path.getsize(OUT) // 1024, "KB")


if __name__ == "__main__":
    main()
