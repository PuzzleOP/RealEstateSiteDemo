"""Bake a lighter copy of the surveyed city round the Tokyo tower into assets/tokyo/.

The page can stream the whole city from Project PLATEAU's servers, but every tile there is
about 2 MB: a photograph of its facades up to 4096 pixels wide, a table of every building's
registry attributes, and the mesh. A first visit then waits on a few hundred megabytes. This
tool takes the tiles within RADIUS metres of the tower and writes each one again with

  - the photograph made as small as its distance from the tower can show, and
  - the attribute table left out (the page does not read it),

which leaves a third or less of the bytes. The mesh is not touched. The index it writes
(tileset.json) is PLATEAU's own with the near tiles pointing at the copies and every other
tile still pointing at PLATEAU, so the neighbourhood arrives from this site at once and the
far city streams in behind it as before.

  python tools/build-tokyo.py
  python tools/bake-tokyo.py [--radius 800] [--cache DIR]
  python tools/build-tokyo.py

Needs Pillow with WebP. Downloads are kept in --cache (the system's temporary folder unless
given) so a second run does not fetch them again.

Source: 3D city model of Chuo and Koto wards, Project PLATEAU, Ministry of Land,
Infrastructure, Transport and Tourism of Japan, 2025 release, terms compatible with CC BY 4.0.
"""
import argparse
import concurrent.futures
import io
import json
import math
import os
import shutil
import struct
import sys
import tempfile
import urllib.request

try:
    from PIL import Image
except ImportError:  # run with `python -I`: Pillow lives in the user's own packages
    import site
    site.addsitedir(site.getusersitepackages())
    from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SITE = os.path.join(ROOT, "data", "tokyo.json")
OUT = os.path.join(ROOT, "assets", "tokyo")
AGENT = "asset-fetch/1.0"
EARTH = 6371000


def fetch(url, path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        req = urllib.request.Request(url, headers={"User-Agent": AGENT})
        with urllib.request.urlopen(req, timeout=180) as r:
            data = r.read()
        with open(path + ".part", "wb") as f:
            f.write(data)
        os.replace(path + ".part", path)
    return path


def away(region, lat, lon):
    """Metres from the tower to the nearest point of a tile's region (radians, as 3D Tiles has it)."""
    west, south, east, north = region[:4]
    x = min(max(lon, west), east)
    y = min(max(lat, south), north)
    return EARTH * math.hypot((x - lon) * math.cos(lat), y - lat)


def photo_size(metres, leaf):
    """The longest side a tile's photograph needs. A tile with finer ones below it is only seen
    from far off or while those are on their way."""
    size = 2048 if metres < 150 else 1024 if metres < 450 else 512
    return size if leaf else min(size, 1024)


def pad(data, to, fill):
    return data + fill * (-len(data) % to)


def lighter_glb(glb, size):
    """The same glTF with its photographs no longer than `size` pixels on the longest side."""
    magic, version, length = struct.unpack_from("<4sII", glb, 0)
    if magic != b"glTF" or version != 2:
        raise ValueError("not a binary glTF 2")
    chunks, at = [], 12
    while at < length:
        size_, kind = struct.unpack_from("<II", glb, at)
        chunks.append((kind, glb[at + 8: at + 8 + size_]))
        at += 8 + size_
    if len(chunks) != 2 or chunks[0][0] != 0x4E4F534A or chunks[1][0] != 0x004E4942:
        raise ValueError("expected one JSON and one binary chunk")
    doc, blob = json.loads(chunks[0][1]), chunks[1][1]
    views = doc["bufferViews"]

    smaller = {}
    for image in doc.get("images", []):
        index = image.get("bufferView")
        if index is None:
            continue
        view = views[index]
        start = view.get("byteOffset", 0)
        picture = Image.open(io.BytesIO(blob[start: start + view["byteLength"]]))
        if max(picture.size) <= size:
            continue
        k = size / max(picture.size)
        picture = picture.convert("RGBA" if "A" in picture.getbands() else "RGB")
        picture = picture.resize((max(1, round(picture.width * k)), max(1, round(picture.height * k))), Image.LANCZOS)
        out = io.BytesIO()
        kind = image.get("mimeType", "image/webp")
        if kind == "image/webp":
            picture.save(out, "WEBP", quality=80, method=4)
        elif kind == "image/jpeg":
            picture.convert("RGB").save(out, "JPEG", quality=84)
        else:
            picture.save(out, "PNG")
        smaller[index] = out.getvalue()

    # Lay the binary chunk out again, each piece on a 4-byte boundary, and say where it went.
    packed = bytearray()
    for index in sorted(range(len(views)), key=lambda i: views[i].get("byteOffset", 0)):
        view = views[index]
        if view.get("buffer", 0) != 0:
            raise ValueError("more than one buffer")
        start = view.get("byteOffset", 0)
        piece = smaller.get(index) or blob[start: start + view["byteLength"]]
        packed += b"\0" * (-len(packed) % 4)
        view["byteOffset"] = len(packed)
        view["byteLength"] = len(piece)
        packed += piece
    doc["buffers"][0]["byteLength"] = len(packed)

    text = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    text += b" " * ((4 - len(text)) % 8)  # so the binary chunk, and the end of the file, fall on 8 bytes
    binary = pad(bytes(packed), 8, b"\0")
    total = 12 + 8 + len(text) + 8 + len(binary)
    return b"".join([
        struct.pack("<4sII", b"glTF", 2, total),
        struct.pack("<II", len(text), 0x4E4F534A), text,
        struct.pack("<II", len(binary), 0x004E4942), binary,
    ])


def lighter_b3dm(data, size):
    """A batched 3D model tile without its attribute table and with smaller photographs."""
    magic, version, total, ftj, ftb, btj, btb = struct.unpack_from("<4sIIIIII", data, 0)
    if magic != b"b3dm" or version != 1:
        raise ValueError("not a b3dm tile")
    features = data[28: 28 + ftj]
    feature_bin = data[28 + ftj: 28 + ftj + ftb]
    glb = lighter_glb(data[28 + ftj + ftb + btj + btb: total], size)
    features += b" " * (-(28 + len(features) + len(feature_bin)) % 8)
    total = 28 + len(features) + len(feature_bin) + len(glb)
    return struct.pack("<4sIIIIII", b"b3dm", 1, total, len(features), len(feature_bin), 0, 0) + features + feature_bin + glb


def bake(entry, lat, lon, radius, cache):
    key, source = entry["key"], entry["source"]
    base = source.rsplit("/", 1)[0] + "/"
    raw = os.path.join(cache, key)
    with open(fetch(source, os.path.join(raw, "tileset.json")), encoding="utf-8") as f:
        index = json.load(f)

    near, far = [], 0

    def walk(node):
        nonlocal far
        content = node.get("content")
        metres = away(node["boundingVolume"]["region"], lat, lon)
        if content:
            uri = content.get("uri") or content.get("url")
            if metres < radius and uri.endswith(".b3dm"):
                near.append((uri, photo_size(metres, not node.get("children"))))
            else:
                content["uri"] = base + uri
                far += 1
        for child in node.get("children", []):
            walk(child)

    walk(index["root"])

    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda job: fetch(base + job[0], os.path.join(raw, *job[0].split("/"))), near))

    out = os.path.join(OUT, key)
    shutil.rmtree(out, ignore_errors=True)
    before = after = 0
    for uri, size in near:
        with open(os.path.join(raw, *uri.split("/")), "rb") as f:
            data = f.read()
        light = lighter_b3dm(data, size)
        path = os.path.join(out, *uri.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(light)
        before += len(data)
        after += len(light)
    with open(os.path.join(out, "tileset.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(index, f, separators=(",", ":"))
    print("%-10s %3d tiles baked, %.1f MB down to %.1f MB; %d tiles still streamed" % (key, len(near), before / 1e6, after / 1e6, far))
    return after


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--radius", type=float, default=800, help="metres round the tower to bake (default 800)")
    parser.add_argument("--cache", default=os.path.join(tempfile.gettempdir(), "plateau-tiles"), help="where downloads are kept")
    args = parser.parse_args()

    with open(SITE, encoding="utf-8") as f:
        site = json.load(f)
    lat, lon = math.radians(site["origin"]["lat"]), math.radians(site["origin"]["lon"])
    total = sum(bake(entry, lat, lon, args.radius, args.cache) for entry in site["tiles"] if entry.get("bake"))
    print("assets/tokyo: %.1f MB. Now run tools/build-tokyo.py again." % (total / 1e6))


if __name__ == "__main__":
    sys.exit(main())
