"""Download the CC0 textures used by the 3D scenes into assets/textures/.

Sources (both CC0 1.0, no attribution required, credited anyway in the site footer):
  Poly Haven  https://polyhaven.com   (API: https://api.polyhaven.com/files/<id>)
  ambientCG   https://ambientcg.com   (https://ambientcg.com/get?file=<Id>_2K-JPG.zip)

Everything is fetched at 2048 px and written twice:
  assets/textures/<name>_{color,normal,rough}.jpg       1024 px, every device
  assets/textures/2k/<name>_{color,normal}.jpg          2048 px, desktop only (js/textures.js)
Building facades also get <name>_emit.jpg (lit windows) and only their colour at 2048 px.

Needs Pillow.  Run:  python tools/fetch-textures.py [--lights] [name ...]
(--lights fetches only the lit-window maps; names limit the run to those materials.)
"""
import io, json, os, site, sys, urllib.request, zipfile

sys.path.append(site.getusersitepackages())
from PIL import Image  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'textures')
UA = {'User-Agent': 'texture-fetch/1.0'}

POLYHAVEN = {
    'floor': 'laminate_floor_02',
    'walnut': 'walnut_veneer',
    'stone': 'sandstone_blocks_08',
    'plinth': 'granite_tile',
    'roof': 'gravel_concrete_02',
    'oak': 'oak_veneer_01',
    'asphalt': 'asphalt_02',
    'planks': 'raw_plank_wall',
    'plankfloor': 'plank_flooring_02',
    'shiplap': 'white_planks_clean',
    'deck': 'wood_floor_deck',
    'parquet': 'herringbone_parquet',
}
AMBIENTCG = {
    'marble': 'Marble012',
    'bathfloor': 'Tiles138',
    'plaster': 'Plaster001',
    'weave': 'Fabric062',
    'boucle': 'Fabric086',
    'carpet': 'Carpet016',
    'paving': 'PavingStones128',
    'grass': 'Grass001',
    'linen': 'Fabric030',
    'greytile': 'Tiles101',
}
# Whole building fronts, for the neighbours of the hotel: the daytime variant of each, and
# the variant of the same front whose lit windows make its night map.
FACADES = {
    'facade_a': ('Facade018A', 'Facade018B'),
    'facade_b': ('Facade019A', 'Facade019B'),
    'facade_c': ('Facade020A', 'Facade020B'),
    'facade_d': ('Facade022A', 'Facade022C'),
    'facade_e': ('Facade024A', 'Facade024C'),
    'facade_f': ('Facade025A', 'Facade025C'),
}
QUALITY = {'color': 88, 'normal': 90, 'rough': 84, 'emit': 84}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300).read()


def save(name, kind, data, hi):
    """Write the 1024 px copy and, when `hi`, the 2048 px one."""
    img = Image.open(io.BytesIO(data))
    img = img.convert('L' if kind == 'rough' else 'RGB')
    out = []
    if hi:
        out.append((os.path.join(ROOT, '2k'), img if img.width <= 2048 else img.resize((2048, 2048), Image.LANCZOS)))
    out.append((ROOT, img.resize((1024, 1024), Image.LANCZOS)))
    for folder, im in out:
        path = os.path.join(folder, f'{name}_{kind}.jpg')
        im.save(path, 'JPEG', quality=QUALITY[kind], optimize=True)
        print(f'  {os.path.relpath(path, ROOT)}  {im.width}px  {os.path.getsize(path) // 1024} kB')


def polyhaven(name, asset):
    files = json.loads(get(f'https://api.polyhaven.com/files/{asset}'))
    for kind, key in (('color', 'Diffuse'), ('normal', 'nor_gl'), ('rough', 'Rough')):
        save(name, kind, get(files[key]['2k']['jpg']['url']), kind != 'rough')


def ambientcg(name, asset, facade=False):
    z = zipfile.ZipFile(io.BytesIO(get(f'https://ambientcg.com/get?file={asset}_2K-JPG.zip')))
    kinds = [('color', '_Color.jpg'), ('normal', '_NormalGL.jpg'), ('rough', '_Roughness.jpg')]
    for kind, suffix in kinds:
        member = next((n for n in z.namelist() if n.endswith(suffix)), None)
        if member is None:
            print(f'  {asset}: no {suffix}')
            continue
        hi = kind == 'color' or (kind == 'normal' and not facade)
        save(name, kind, z.read(member), hi)


def lights(name, asset):
    z = zipfile.ZipFile(io.BytesIO(get(f'https://ambientcg.com/get?file={asset}_1K-JPG.zip')))
    member = next(n for n in z.namelist() if n.endswith('_Emission.jpg'))
    save(name, 'emit', z.read(member), False)


def main():
    args = sys.argv[1:]
    lights_only = '--lights' in args
    only = {a for a in args if not a.startswith('--')}
    wanted = lambda name: not only or name in only
    os.makedirs(os.path.join(ROOT, '2k'), exist_ok=True)
    credits = []
    for name, asset in POLYHAVEN.items():
        credits.append(f'{name}: "{asset}", Poly Haven, CC0, https://polyhaven.com/a/{asset}')
        if wanted(name) and not lights_only:
            print(name, '<- Poly Haven', asset)
            polyhaven(name, asset)
    for name, asset in AMBIENTCG.items():
        credits.append(f'{name}: "{asset}", ambientCG, CC0, https://ambientcg.com/view?id={asset}')
        if wanted(name) and not lights_only:
            print(name, '<- ambientCG', asset)
            ambientcg(name, asset)
    for name, (asset, lit) in FACADES.items():
        credits.append(f'{name}: "{asset}" with the lit windows of "{lit}", ambientCG, CC0, https://ambientcg.com/view?id={asset}')
        if not wanted(name):
            continue
        if not lights_only:
            print(name, '<- ambientCG', asset)
            ambientcg(name, asset, True)
        print(name, 'lights <- ambientCG', lit)
        lights(name, lit)
    with open(os.path.join(ROOT, 'CREDITS.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('Surface and facade textures, all CC0 1.0 (public domain dedication).\n\n' + '\n'.join(credits) + '\n')


if __name__ == '__main__':
    sys.exit(main())
