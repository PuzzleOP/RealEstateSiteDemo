"""Download the 3D models, light probes and libraries the apartment presentation uses.

  three.js add-ons (MIT)            -> vendor/three/addons/     (same release as vendor/three)
  ez-tree, procedural trees (MIT)   -> vendor/ez-tree/
  Poly Haven models, CC0            -> assets/models/<id>/      (glTF with 1k textures)
  Khronos glTF sample models        -> assets/models/<Name>.glb (CC0, and one CC BY 4.0: see CREDITS.txt there)
  Poly Haven HDRIs, CC0             -> assets/hdri/

Run:  python tools/fetch-models.py
"""
import json, os, re, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {'User-Agent': 'asset-fetch/1.0'}
THREE = 'https://cdn.jsdelivr.net/npm/three@0.171.0/examples/jsm/'
ADDONS = ['loaders/GLTFLoader.js', 'loaders/RGBELoader.js', 'geometries/RoundedBoxGeometry.js',
          'postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js', 'postprocessing/GTAOPass.js',
          'postprocessing/OutputPass.js', 'objects/Reflector.js']
POLYHAVEN = ['modern_coffee_table_01', 'modern_wooden_cabinet', 'side_table_01',
             'modern_ceiling_lamp_01', 'potted_plant_02', 'potted_plant_04', 'throw_pillows_01',
             'outdoor_table_chair_set_01', 'hanging_picture_frame_01',
             'book_encyclopedia_set_01', 'wooden_bowl_02', 'ceramic_vase_03', 'wall_clock', 'dining_chair_02',
             # the beach house, the family house and the cabin
             'painted_wooden_chair_01', 'coffee_table_round_01', 'ceiling_fan', 'lambis_shell',
             'potted_plant_01', 'pachira_aquatica_01', 'wicker_basket_01', 'vintage_day_bed', 'Rockingchair_01',
             'sofa_03', 'scandinavian_masonry_heater', 'wooden_stool_01', 'vintage_wooden_drawer_01', 'Lantern_01',
             'wicker_basket_02', 'wooden_bookshelf_worn', 'fancy_picture_frame_01', 'painted_wooden_nightstand',
             'mid_century_lounge_chair', 'modern_coffee_table_02',
             'wooden_display_shelves_01', 'drawer_cabinet', 'standing_picture_frame_01', 'desk_lamp_arm_01',
             'small_wooden_table_01']
KHRONOS = {
    'GlamVelvetSofa': '(c) 2021 Wayfair, LLC, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), model by Eric Chadwick',
    'SheenChair': '(c) 2020 Wayfair, LLC, CC0 1.0, model by Eric Chadwick',
    'GlassVaseFlowers': 'CC0 1.0, vase by Eric Chadwick, flowers by Rico Cilliers',
}
KHRONOS_URL = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/'
HDRIS = ['lebombo', 'kloofendal_48d_partly_cloudy_puresky']


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=600).read()


def put(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(data)


def addon(rel, seen):
    """Fetch one add-on and whatever it imports from the same tree."""
    if rel in seen:
        return
    seen.add(rel)
    path = os.path.join(ROOT, 'vendor', 'three', 'addons', rel)
    if not os.path.exists(path):
        put(path, get(THREE + rel))
    text = open(path, encoding='utf-8').read()
    for imp in re.findall(r"from\s+'(\.[^']+)'", text):
        addon(os.path.normpath(os.path.join(os.path.dirname(rel), imp)).replace('\\', '/'), seen)


def main():
    seen = set()
    for rel in ADDONS:
        addon(rel, seen)
    print('three add-ons:', len(seen))

    tree = os.path.join(ROOT, 'vendor', 'ez-tree', 'ez-tree.es.js')
    if not os.path.exists(tree):
        put(tree, get('https://cdn.jsdelivr.net/npm/@dgreenheck/ez-tree@1.0.0/build/ez-tree.es.js'))
        put(os.path.join(ROOT, 'vendor', 'ez-tree', 'LICENSE'), get('https://cdn.jsdelivr.net/npm/@dgreenheck/ez-tree@1.0.0/LICENSE'))

    credits = ['3D models used by the apartment presentation.', '']
    for asset in POLYHAVEN:
        folder = os.path.join(ROOT, 'assets', 'models', asset)
        gltf = json.loads(get('https://api.polyhaven.com/files/' + asset))['gltf']['1k']['gltf']
        total = 0
        for rel, item in [(asset + '.gltf', gltf)] + list(gltf.get('include', {}).items()):
            path = os.path.join(folder, rel)
            if not os.path.exists(path):
                put(path, get(item['url']))
            total += os.path.getsize(path)
        credits.append(f'{asset}: Poly Haven, CC0, https://polyhaven.com/a/{asset}')
        print(asset, total // 1024, 'kB')
    for name, legal in KHRONOS.items():
        path = os.path.join(ROOT, 'assets', 'models', name + '.glb')
        if not os.path.exists(path):
            put(path, get(f'{KHRONOS_URL}{name}/glTF-Binary/{name}.glb'))
        credits.append(f'{name}: {legal}. From the Khronos glTF Sample Assets, https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/{name}')
        print(name, os.path.getsize(path) // 1024, 'kB')
    for name in HDRIS:
        path = os.path.join(ROOT, 'assets', 'hdri', name + '_1k.hdr')
        if not os.path.exists(path):
            put(path, get(json.loads(get('https://api.polyhaven.com/files/' + name))['hdri']['1k']['hdr']['url']))
        credits.append(f'{name} (light probe): Poly Haven, CC0, https://polyhaven.com/a/{name}')
        print(name, os.path.getsize(path) // 1024, 'kB')
    with open(os.path.join(ROOT, 'assets', 'models', 'CREDITS.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(credits) + '\n')


if __name__ == '__main__':
    main()
