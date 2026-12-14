"""Renders the pictures of Cevahir Sky City for stills.html and packs them for the page.

  python tools/render-skycity.py [--blender PATH] [--frames DIR] [--pack-only]
                                 [--views 48] [--samples 128] [--width 2400] [--height 1500]

Blender (4.2 or later; made with 5.3) builds the scene from data/skycity.json and renders
one picture from each side: that part is tools/skycity-scene.py, which says what in the
pictures is real and what is drawn. This script starts it, then turns each picture into a
WebP at full and at half size (Pillow) and writes where each was taken from:

  assets/stills/skycity/00.webp, 00-s.webp, ...    the pictures
  data/stills-skycity.json                         size, lens and camera of each

The 48 pictures take about half an hour on one recent graphics card. --frames keeps the
untouched PNGs in a folder of your choosing; --pack-only packs what is already there.
"""
import argparse
import glob
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def find_blender():
    found = os.environ.get('BLENDER') or shutil.which('blender')
    places = sorted(glob.glob('C:/Program Files/Blender Foundation/Blender */blender.exe'), reverse=True)
    places += ['/Applications/Blender.app/Contents/MacOS/Blender']
    return found or next((p for p in places if os.path.exists(p)), None)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--blender')
    ap.add_argument('--frames')
    ap.add_argument('--pack-only', action='store_true')
    ap.add_argument('--views', type=int, default=48)
    ap.add_argument('--samples', type=int, default=128)
    ap.add_argument('--width', type=int, default=2400)
    ap.add_argument('--height', type=int, default=1500)
    args = ap.parse_args()

    frames = args.frames or tempfile.mkdtemp(prefix='skycity-frames-')
    if not args.pack_only:
        blender = args.blender or find_blender()
        if not blender:
            sys.exit('Blender was not found. Install it, or pass --blender with the path to its program.')
        subprocess.run([blender, '-b', '--factory-startup', '--python', os.path.join(ROOT, 'tools', 'skycity-scene.py'), '--',
                        '--out', frames, '--views', str(args.views), '--samples', str(args.samples),
                        '--width', str(args.width), '--height', str(args.height)], check=True)

    try:
        from PIL import Image
    except ImportError:
        sys.exit('Pillow is needed to pack the pictures: pip install pillow')
    shots = json.load(open(os.path.join(frames, 'views.json'), encoding='utf-8'))
    out = os.path.join(ROOT, 'assets', 'stills', 'skycity')
    os.makedirs(out, exist_ok=True)
    total = 0
    for view in shots['views']:
        png = os.path.join(frames, view['file'] + '.png')
        if not os.path.exists(png):
            sys.exit(f'{png} is missing: render it first (this script without --pack-only).')
        image = Image.open(png).convert('RGB')
        for suffix, size in (('', image.size), ('-s', (image.width // 2, image.height // 2))):
            path = os.path.join(out, f"{view['file']}{suffix}.webp")
            (image if size == image.size else image.resize(size, Image.LANCZOS)).save(path, 'WEBP', quality=84, method=6)
            total += os.path.getsize(path)
    shots['credit'] = 'Rendered for this demonstration. Outlines, heights and streets: OpenStreetMap contributors (ODbL). Facades, trees, cars and the land beyond the map are drawn.'
    json.dump(shots, open(os.path.join(ROOT, 'data', 'stills-skycity.json'), 'w', encoding='utf-8'), indent=1)
    print(f"{len(shots['views'])} pictures, {total / 1e6:.1f} MB in {out}")


if __name__ == '__main__':
    main()
