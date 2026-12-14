"""Build data/skycity.json: Cevahir Sky City (Aerodrom, Skopje) and what stands round it.

Input (© OpenStreetMap contributors, ODbL), downloaded once with:
  curl -o tools/raw-skycity/osm-area.json \
    "https://api.openstreetmap.org/api/0.6/map.json?bbox=21.4572,41.9743,21.4752,41.9858"

The work is done by build-eastgate.py with this site's own numbers; afterwards the mall
under the towers gets its name and the places nearby (schools, shops, parks) are added.

Run:  python tools/build-skycity.py
"""
import importlib.util
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
spec = importlib.util.spec_from_file_location("site_builder", os.path.join(HERE, "build-eastgate.py"))
site = importlib.util.module_from_spec(spec)
spec.loader.exec_module(site)

site.RAW = os.path.join(HERE, "raw-skycity", "osm-area.json")
site.OUT = os.path.join(ROOT, "data", "skycity.json")
site.LAT0, site.LON0 = 41.9801076, 21.4662097  # the middle of the plot
site.KX = 111320 * math.cos(math.radians(site.LAT0))
site.BLOCKS = {604418672: "A", 604418675: "B", 604418673: "C", 604418674: "D"}
site.MALL_WAY = 1289766262

PLACES = {
    "school": "School", "kindergarten": "Kindergarten", "hospital": "Hospital", "clinic": "Clinic",
    "mall": "Shopping", "supermarket": "Supermarket", "park": "Park", "stadium": "Sport",
    "sports_centre": "Sport", "university": "University", "theatre": "Culture", "cinema": "Culture",
    "marketplace": "Market", "bus_station": "Bus station",
}


ROADS = {"primary": "main", "primary_link": "main", "secondary": "main", "secondary_link": "main", "tertiary": "street", "unclassified": "street", "residential": "lane", "living_street": "lane"}
REACH = 820  # metres from the towers


def main():
    site.main()
    with open(site.OUT, encoding="utf-8") as f:
        doc = json.load(f)
    for b in doc["buildings"]:
        if b["role"] == "mall":
            b["name"], b["h"] = "Cevahir Mall", 13.0

    with open(site.RAW, encoding="utf-8") as f:
        raw = json.load(f)
    nodes = {e["id"]: e for e in raw["elements"] if e["type"] == "node"}
    found = {}
    for e in raw["elements"]:
        t = e.get("tags", {})
        kind = t.get("amenity") or t.get("shop") or t.get("leisure")
        name = t.get("name:en") or t.get("int_name") or t.get("name")
        if kind not in PLACES or not name:
            continue
        if e["type"] == "node":
            at = site.local(e["lon"], e["lat"])
        elif e["type"] == "way":
            pts = [site.local(nodes[n]["lon"], nodes[n]["lat"]) for n in e["nodes"] if n in nodes]
            if not pts:
                continue
            at = [round(sum(p[0] for p in pts) / len(pts), 1), round(sum(p[1] for p in pts) / len(pts), 1)]
        else:
            continue
        reach = math.hypot(*at)
        if 25 < reach < 900 and (name not in found or reach < found[name]["m"]):
            found[name] = {"name": name, "kind": PLACES[kind], "at": at, "m": round(reach)}
    doc["places"] = sorted(found.values(), key=lambda p: p["m"])[:14]

    # The streets, for the traffic, the lamps and the trees along them: each a line of
    # points with its class. Cut where it leaves the neighbourhood.
    roads = []
    for e in raw["elements"]:
        t = e.get("tags", {})
        kind = t.get("highway")
        if e["type"] != "way" or kind not in ROADS:
            continue
        run = []
        for n in e["nodes"] + [None]:
            at = site.local(nodes[n]["lon"], nodes[n]["lat"]) if n in nodes else None
            if at and math.hypot(*at) < REACH:
                run.append([round(at[0], 1), round(at[1], 1)])
                continue
            if len(run) > 1:
                roads.append({"kind": ROADS[kind], "oneway": t.get("oneway") == "yes", "lanes": int(t["lanes"]) if t.get("lanes", "").isdigit() else None, "pts": run})
            run = []
    doc["roads"] = roads

    # Parks and grass, where trees stand apart from the streets.
    greens = []
    for e in raw["elements"]:
        t = e.get("tags", {})
        if e["type"] != "way" or not (t.get("leisure") in ("park", "garden", "dog_park") or t.get("landuse") in ("grass", "village_green", "recreation_ground") or t.get("natural") == "grassland"):
            continue
        pts = [site.local(nodes[n]["lon"], nodes[n]["lat"]) for n in e["nodes"] if n in nodes]
        if len(pts) > 3 and pts[0] == pts[-1] and all(math.hypot(*p) < REACH for p in pts):
            greens.append([[round(p[0], 1), round(p[1], 1)] for p in pts])
    doc["greens"] = greens
    print("greens", len(greens), round(sum(site.area(g) for g in greens)), "m2")

    with open(site.OUT, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    print("places", len(doc["places"]), [(p["kind"], p["m"]) for p in doc["places"]])
    for kind in ("main", "street", "lane"):
        some = [r for r in roads if r["kind"] == kind]
        print(kind, len(some), "ways", round(sum(math.dist(a, b) for r in some for a, b in zip(r["pts"], r["pts"][1:]))), "m", "one-way", sum(r["oneway"] for r in some))


if __name__ == "__main__":
    main()
