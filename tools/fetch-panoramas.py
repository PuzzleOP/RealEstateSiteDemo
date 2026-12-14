"""Fetches the 360° photographs shown behind the windows in "Photo" mode.

  python tools/fetch-panoramas.py [--cache DIR] [--force]

Source: Poly Haven (CC0), the tone-mapped 8k JPEG of each panorama. Most sets are one place
photographed at several times of day. The photographer turned every shot so that the sun
sits in the same part of the picture, so the shots of one place do not line up as they
come: TURN below is how far each has to be rolled (as a fraction of the full circle) to
match the first one, measured by matching the outlines of the land in pairs of shots.
FACE is the part of the lined-up picture (0 to 1 across) that should look out of the
window; it is rolled to the middle of the saved file.

Writes assets/panoramas/<set>/<shot>_8k.jpg (8192 x 4096), <shot>_4k.jpg (4096 x 2048,
for phones) and assets/panoramas/CREDITS.txt. Needs Pillow. Downloads are kept in the
cache folder (the system's temporary folder by default), not in the repository.
"""
import json
import os
import sys
import tempfile
import urllib.request

from PIL import Image, ImageChops

Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'panoramas')
UA = {'User-Agent': 'asset-fetch/1.0'}

SETS = {
    'lake': {
        'face': 0.74,
        'shots': {
            # shot name: (Poly Haven id, turn)
            'dawn': ('qwantani_dawn', 464 / 2048),
            'sunrise': ('qwantani_sunrise', 450 / 2048),
            'morning': ('qwantani_morning', 384 / 2048),
            'noon': ('qwantani_noon', 0),
            'afternoon': ('qwantani_afternoon', 1848 / 2048),
            'late-afternoon': ('qwantani_late_afternoon', 1713 / 2048),
            'sunset': ('qwantani_sunset', 1663 / 2048),
            'dusk': ('qwantani_dusk_2', 1633 / 2048),
            'night': ('qwantani_night', 1336 / 2048),
        },
    },
    'bay': {
        'face': 0.66,
        'shots': {
            'dawn': ('signal_hill_dawn', 0),
            'sunrise': ('signal_hill_sunrise', 0),
        },
    },
    # Three different beaches, each with sand in front and the sea ahead; a third value is
    # that shot's own FACE.
    'beach': {
        'face': 0.5,
        'shots': {
            'dawn': ('blouberg_sunrise_1', 0, 0.55),
            'sunrise': ('umhlanga_sunrise', 0, 0.62),
            'day': ('spiaggia_di_mondello', 0, 0.07),
        },
    },
    'alps': {'face': 0.74, 'shots': {'day': ('lago_disola', 0)}},
    'garden': {'face': 0.55, 'shots': {'day': ('suburban_garden', 0)}},
}


def get(url, timeout=600):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout)


def original(asset, cache):
    path = os.path.join(cache, asset + '.jpg')
    if not os.path.exists(path):
        files = json.load(get('https://api.polyhaven.com/files/' + asset, 120))
        url = files['tonemapped']['url']
        if not (url.startswith('https://dl.polyhaven.org/') and url.lower().endswith('.jpg')):
            raise SystemExit(f'Unexpected address for {asset}: {url}')
        with get(url) as response, open(path + '.part', 'wb') as out:
            while True:
                block = response.read(1 << 20)
                if not block:
                    break
                out.write(block)
        os.replace(path + '.part', path)
    return path


def main():
    cache = os.path.join(tempfile.gettempdir(), 'panorama-cache')
    if '--cache' in sys.argv:
        cache = sys.argv[sys.argv.index('--cache') + 1]
    os.makedirs(cache, exist_ok=True)
    force = '--force' in sys.argv  # write again the files that are already there
    catalogue = json.load(get('https://api.polyhaven.com/assets?t=hdris', 120))
    credits = ['360° photographs shown behind the windows in "Photo" mode. All from Poly Haven, CC0.',
               'They are sample views of other places, not the view from the apartment.', '']
    total = 0
    for name, spec in SETS.items():
        folder = os.path.join(OUT, name)
        os.makedirs(folder, exist_ok=True)
        for shot, (asset, turn, *own) in spec['shots'].items():
            big = os.path.join(folder, shot + '_8k.jpg')
            small = os.path.join(folder, shot + '_4k.jpg')
            if force or not (os.path.exists(big) and os.path.exists(small)):
                image = Image.open(original(asset, cache)).convert('RGB')
                if image.size != (8192, 4096):
                    image = image.resize((8192, 4096), Image.LANCZOS)
                face = own[0] if own else spec['face']
                roll = round((turn + 0.5 - face) * image.width) % image.width
                image = ImageChops.offset(image, roll, 0)
                image.save(big, quality=80, optimize=True, progressive=True)
                image.resize((4096, 2048), Image.LANCZOS).save(small, quality=80, optimize=True, progressive=True)
            total += os.path.getsize(big) + os.path.getsize(small)
            authors = ', '.join(catalogue.get(asset, {}).get('authors', {}).keys()) or 'Poly Haven'
            credits.append(f'{name}/{shot}: "{asset}" by {authors}, https://polyhaven.com/a/{asset}')
            print(name, shot, os.path.getsize(big) // 1024, 'kB,', os.path.getsize(small) // 1024, 'kB', flush=True)
    with open(os.path.join(OUT, 'CREDITS.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(credits) + '\n')
    print('total', total // (1 << 20), 'MB')


if __name__ == '__main__':
    main()
