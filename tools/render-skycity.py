"""Renders the pictures of Cevahir Sky City for stills.html and packs them for the page.

  python tools/render-skycity.py [--blender PATH] [--frames DIR] [--pack-only]
                                 [--times day,sunset,night] [--views 96] [--full 2]
                                 [--samples 128] [--width 2400] [--height 1500]

Blender (4.2 or later; made with 5.3) builds the scene from data/skycity.json and renders a
ring of pictures round the towers, once for each time of day: that part is
tools/skycity-scene.py, which says what in the pictures is real and what is drawn. Every
--full'th picture is rendered at full size, for where the towers come to rest; the ones between
are half that, for while they turn. This script starts Blender, then turns each picture into a
WebP (Pillow) and writes where each was taken from:

  assets/stills/skycity/day/00.webp       full size, where the towers can rest
  assets/stills/skycity/day/00-s.webp     half size, every place on the ring
  data/stills-skycity.json                size, lens, the times of day, the camera of each

Three times of day take about an hour on one recent graphics card. --frames keeps the
untouched PNGs in a folder of your choosing (one folder inside it for each time of day);
--pack-only packs what is already there.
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
    ap.add_argument('--times', default='day,sunset,night')
    ap.add_argument('--views', type=int, default=96)
    ap.add_argument('--full', type=int, default=2)
    ap.add_argument('--samples', type=int, default=128)
    ap.add_argument('--width', type=int, default=2400)
    ap.add_argument('--height', type=int, default=1500)
    args = ap.parse_args()
    times = [t for t in args.times.split(',') if t]

    frames = args.frames or tempfile.mkdtemp(prefix='skycity-frames-')
    if not args.pack_only:
        blender = args.blender or find_blender()
        if not blender:
            sys.exit('Blender was not found. Install it, or pass --blender with the path to its program.')
        for time in times:
            subprocess.run([blender, '-b', '--factory-startup', '--python', os.path.join(ROOT, 'tools', 'skycity-scene.py'), '--',
                            '--time', time, '--out', os.path.join(frames, time), '--views', str(args.views), '--full', str(args.full),
                            '--samples', str(args.samples), '--width', str(args.width), '--height', str(args.height)], check=True)

    try:
        from PIL import Image
    except ImportError:
        sys.exit('Pillow is needed to pack the pictures: pip install pillow')
    shots = json.load(open(os.path.join(frames, times[0], 'views.json'), encoding='utf-8'))
    small = tuple(shots['small'])
    total = count = 0
    for time in times:
        out = os.path.join(ROOT, 'assets', 'stills', 'skycity', time)
        os.makedirs(out, exist_ok=True)

        def save(image, name):
            nonlocal total, count
            path = os.path.join(out, name + '.webp')
            image.save(path, 'WEBP', quality=78 if name.endswith('-s') else 82, method=6)
            total += os.path.getsize(path)
            count += 1

        for view in shots['views']:
            png = os.path.join(frames, time, view['file'] + ('.png' if view['full'] else '-s.png'))
            if not os.path.exists(png):
                sys.exit(f'{png} is missing: render it first (this script without --pack-only).')
            image = Image.open(png).convert('RGB')
            if view['full']:
                save(image, view['file'])
            save(image if image.size == small else image.resize(small, Image.LANCZOS), view['file'] + '-s')
    shots['times'] = times
    shots['credit'] = 'Rendered for this demonstration. Outlines, heights and streets: OpenStreetMap contributors (ODbL). Facades, trees, cars, lights and the land beyond the map are drawn.'
    json.dump(shots, open(os.path.join(ROOT, 'data', 'stills-skycity.json'), 'w', encoding='utf-8'), indent=1)
    print(f"{count} pictures of {len(times)} times of day, {total / 1e6:.1f} MB in assets/stills/skycity")


if __name__ == '__main__':
    main()
