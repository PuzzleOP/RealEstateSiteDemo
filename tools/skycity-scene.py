"""Runs inside Blender (5.x), started by tools/render-skycity.py. Not for plain Python.

Builds Cevahir Sky City and the neighbourhood round it from data/skycity.json, then renders a
ring of stills round the four towers with Cycles and writes where each picture was taken from, so
the page can lay the apartments over it.

Real (OpenStreetMap, as in the data file): where every building stands, its outline and
height, the streets, the parks. Drawn for the picture: facades, roofs, trees, cars, and all
the land beyond the mapped area, mountains included. The blocks wear photographs of building
fronts, and the streets, pavements, lawns and roofs photographs of those surfaces, from
assets/textures (all CC0; see CREDITS.txt there).

  blender -b --factory-startup --python tools/skycity-scene.py -- --out DIR [--time day]
      [--views 96] [--full 2] [--only 0,4] [--width 2400] [--height 1500] [--samples 128]
      [--save scene.blend]

--time is day, sunset or night: the same town each time, with the sun moved, the windows and
street lamps lit. Every --full'th picture is rendered at full size, for where the towers come
to rest; the ones between are small, for while they turn.
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default, kind=str):
    return kind(ARGV[ARGV.index(name) + 1]) if name in ARGV else default


ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = arg('--out', os.path.join(ROOT, 'assets', 'stills', 'skycity'))
VIEWS = arg('--views', 96, int)
FULL = arg('--full', 2, int)
ONLY = [int(v) for v in arg('--only', '').split(',') if v]
WIDTH, HEIGHT = arg('--width', 2400, int), arg('--height', 1500, int)
SMALL = arg('--small', 0.5, float)  # the size of the pictures between, as a share of the full ones
SAMPLES = arg('--samples', 128, int)
SAVE = arg('--save', '')

# The hour. sun: height and bearing, or None once it has set. haze: the colour the distance
# fades to and how bright. lit: the share of windows with a light on. glow (a window), lamps (a
# street lamp, in watts) and moon are given as they should look in the picture, whatever the
# exposure. samples: the share of --samples to spend; after dark more would only be spent on
# telling one lamp's light from the next.
TIMES = {
    'day': dict(sun=(40.0, 238.0), sky=0.06, exposure=0.55, haze=((0.5, 0.66, 0.9, 1.0), 1.4), lit=0.0, glow=0.0, lamps=0.0, samples=1.0),
    'sunset': dict(sun=(3.2, 296.0), sky=0.06, exposure=3.1, haze=((0.86, 0.6, 0.5, 1.0), 0.2), lit=0.2, glow=1.5, lamps=2000.0, samples=0.4),
    'night': dict(sun=None, sky=1.0, exposure=3.5, haze=((0.35, 0.5, 1.0, 1.0), 0.011), lit=0.3, glow=1.5, lamps=2200.0, moon=0.55, samples=0.4),
}
TIME = arg('--time', 'day')
T = TIMES[TIME]
SHOW = 2.0 ** -arg('--exposure', T['exposure'], float)  # what a light must give to look as bright as 1

SITE = json.load(open(os.path.join(ROOT, 'data', 'skycity.json'), encoding='utf-8'))
STOREY, FLOORS = 3.2, 42
CUTS = [0.02, 0.15, 0.265, 0.325, 0.455, 0.6, 0.68, 0.8, 0.87]  # as js/skycity.js
CUTS_TOP = [0.02, 0.237, 0.455, 0.735]

# The camera: on a circle round the four towers, a little above their roofs.
RADIUS, EYE, AIM, LENS = 430.0, 185.0, 64.0, 30.0
HAZE, HAZE_COLOR, HAZE_LIGHT = 19000.0, T['haze'][0], arg('--haze', T['haze'][1], float)
LIT, GLOW = T['lit'], arg('--glow', T['glow'], float) * SHOW

TEXTURES = os.path.join(ROOT, 'assets', 'textures')

# Photographs of whole building fronts (as js/exterior.js uses them). One repeat holds `cols`
# window bays and `rows` storeys; (u0, v0) is a point on a pier and a floor line, so a wall
# begins and ends between windows. `bay` and `floor` are the sizes in metres they are fitted
# to. The photographs are of dark brick and concrete: `sat` is how much of their own colour is
# kept and `gain` lifts them to the pale render of Skopje's blocks, which each building tints.
FACADES = [
    dict(name='facade_a', cols=6, rows=6, u0=0.078, v0=0.099, bay=3.1, floor=3.0, sat=0.3, gain=2.3, tall=False),
    dict(name='facade_b', cols=6, rows=6, u0=0.078, v0=0.105, bay=3.3, floor=3.0, sat=0.6, gain=2.3, tall=False),
    dict(name='facade_c', cols=6, rows=6, u0=0.078, v0=0.099, bay=3.1, floor=3.0, sat=0.3, gain=2.2, tall=False),
    dict(name='facade_d', cols=12, rows=12, u0=0.0, v0=0.02, bay=2.9, floor=3.0, sat=0.35, gain=3.6, tall=True),
    dict(name='facade_e', cols=8, rows=12, u0=0.0, v0=0.03, bay=4.2, floor=3.0, sat=0.6, gain=3.8, tall=True),
    dict(name='facade_f', cols=12, rows=12, u0=0.0, v0=0.026, bay=2.9, floor=3.0, sat=0.5, gain=3.4, tall=True),
]

rng = random.Random(7)
night_rng = random.Random(11)  # for what only shows after dark, so the town itself is the same at every hour


def P(p):
    """A point of the site (x east, z south) as Blender's ground plane (x east, y north)."""
    return (p[0], -p[1])


def area2(pts):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))


def inside(p, poly):
    x, y = p
    hit = False
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
            hit = not hit
    return hit


def unit(dx, dy):
    d = math.hypot(dx, dy) or 1.0
    return dx / d, dy / d


# ---- Meshes -------------------------------------------------------------------------------

class Build:
    """Faces gathered into one mesh: each with a material, its own UVs and a 'tint' colour."""

    def __init__(self):
        self.v, self.f, self.uv, self.mat, self.tint = [], [], [], [], []

    def face(self, pts, mat=0, uv=None, tint=(1, 1, 1, 1)):
        i = len(self.v)
        self.v.extend(pts)
        self.f.append(tuple(range(i, i + len(pts))))
        self.uv.extend(uv or [(0.0, 0.0)] * len(pts))
        self.mat.append(mat)
        self.tint.append(tuple(tint) if len(tint) == 4 else (*tint, 1.0))

    def wall(self, a, b, z0, z1, mat=0, u=(0.0, 1.0), v=None, tint=(1, 1, 1, 1)):
        v = v or (z0, z1)
        self.face([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], mat,
                  [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])], tint)

    def flat(self, pts, z, mat=0, tint=(1, 1, 1, 1), scale=1.0):
        self.face([(p[0], p[1], z) for p in pts], mat, [(p[0] * scale, p[1] * scale) for p in pts], tint)

    def box(self, c, size, z0, z1, angle=0.0, mat=0, top=None, tint=(1, 1, 1, 1), top_tint=None):
        ca, sa = math.cos(angle), math.sin(angle)
        hx, hy = size[0] / 2, size[1] / 2
        ring = [(c[0] + x * ca - y * sa, c[1] + x * sa + y * ca) for x, y in ((-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy))]
        for a, b in zip(ring, ring[1:] + ring[:1]):
            self.wall(a, b, z0, z1, mat, (0, math.dist(a, b)), tint=tint)
        self.flat(ring, z1, mat if top is None else top, top_tint or tint)
        return ring

    def ribbon(self, pts, width, z, mat=0, tint=(1, 1, 1, 1)):
        """A strip along a line: u runs along it in metres, v across from 0 to 1."""
        if len(pts) < 2:
            return
        sides, run = [], 0.0
        for i, p in enumerate(pts):
            a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
            dx, dy = unit(b[0] - a[0], b[1] - a[1])
            sides.append(((p[0] - dy * width / 2, p[1] + dx * width / 2), (p[0] + dy * width / 2, p[1] - dx * width / 2)))
        for i in range(len(pts) - 1):
            step = math.dist(pts[i], pts[i + 1])
            (l0, r0), (l1, r1) = sides[i], sides[i + 1]
            self.face([(*r0, z), (*r1, z), (*l1, z), (*l0, z)], mat, [(run, 0), (run + step, 0), (run + step, 1), (run, 1)], tint)
            run += step

    def make(self, name, mats, smooth=False):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', [c for p in self.uv for c in p])
        me.polygons.foreach_set('material_index', self.mat)
        me.attributes.new('tint', 'FLOAT_COLOR', 'FACE').data.foreach_set('color', [c for t in self.tint for c in t])
        for m in mats:
            me.materials.append(m)
        if smooth:
            me.shade_smooth()
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def place(mesh, at, angle=0.0, scale=1.0, name='i'):
    ob = bpy.data.objects.new(name, mesh)
    ob.location = at
    ob.rotation_euler = (0, 0, angle)
    ob.scale = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ---- Materials ----------------------------------------------------------------------------

class Nodes:
    """A material's nodes, written as arithmetic."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.t = self.mat.node_tree
        self.out = next(n for n in self.t.nodes if n.type == 'OUTPUT_MATERIAL')
        self.bsdf = next(n for n in self.t.nodes if n.type == 'BSDF_PRINCIPLED')
        self._co = None

    def new(self, kind, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def put(self, sock, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.t.links.new(value, sock)
        elif isinstance(value, (tuple, list)) and len(value) == 3 and sock.type == 'RGBA':
            sock.default_value = (*value, 1.0)
        else:
            sock.default_value = value

    def math(self, op, a, b=None, clamp=False):
        n = self.new('ShaderNodeMath', operation=op, use_clamp=clamp)
        self.put(n.inputs[0], a)
        if b is not None:
            self.put(n.inputs[1], b)
        return n.outputs[0]

    def mul(self, a, b):
        return self.math('MULTIPLY', a, b)

    def between(self, x, lo, hi):
        return self.mul(self.math('GREATER_THAN', x, lo), self.math('LESS_THAN', x, hi))

    def mix(self, fac, a, b):
        n = self.new('ShaderNodeMix', data_type='RGBA')
        self.put(n.inputs[0], fac)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def scale(self, color, k):
        n = self.new('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
        n.inputs[0].default_value = 1.0
        self.put(n.inputs[6], color)
        g = self.new('ShaderNodeCombineColor')
        for i in range(3):
            self.put(g.inputs[i], k)
        self.t.links.new(g.outputs[0], n.inputs[7])
        return n.outputs[2]

    def uv(self):
        s = self.new('ShaderNodeSeparateXYZ')
        self.t.links.new(self.new('ShaderNodeTexCoord').outputs['UV'], s.inputs[0])
        return s.outputs[0], s.outputs[1]

    def co(self):
        if self._co is None:
            self._co = self.new('ShaderNodeTexCoord').outputs['Object']
        return self._co

    def tint(self):
        a = self.new('ShaderNodeAttribute', attribute_name='tint')
        s = self.new('ShaderNodeSeparateColor')
        self.t.links.new(a.outputs['Color'], s.inputs[0])
        return a.outputs['Color'], s.outputs[0], s.outputs[1], s.outputs[2], a.outputs['Alpha']

    def noise(self, scale, detail=3.0, vector=None, color=False):
        n = self.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        self.t.links.new(vector or self.co(), n.inputs['Vector'])
        return n.outputs[1 if color else 0]

    def white(self, a, b, c=0.0):
        v = self.new('ShaderNodeCombineXYZ')
        for i, s in enumerate((a, b, c)):
            self.put(v.inputs[i], s)
        n = self.new('ShaderNodeTexWhiteNoise', noise_dimensions='3D')
        self.t.links.new(v.outputs[0], n.inputs['Vector'])
        return n.outputs[0]

    def tex(self, name, vector=None, data=False):
        """A photograph from assets/textures, laid by the mesh's UVs unless told where."""
        n = self.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(os.path.join(TEXTURES, name + '.jpg'), check_existing=True)
        if data:
            n.image.colorspace_settings.name = 'Non-Color'
        if vector is not None:
            self.t.links.new(vector, n.inputs['Vector'])
        return n.outputs['Color']

    def relief(self, name, strength=1.0):
        n = self.new('ShaderNodeNormalMap')
        n.inputs['Strength'].default_value = strength
        self.t.links.new(self.tex(name, data=True), n.inputs['Color'])
        return n.outputs[0]

    def plan(self, metres):
        """Where a point is on the ground, counted in repeats of a photograph `metres` across."""
        n = self.new('ShaderNodeVectorMath', operation='SCALE')
        self.t.links.new(self.co(), n.inputs[0])
        n.inputs['Scale'].default_value = 1.0 / metres
        return n.outputs[0]

    def times(self, a, b):
        n = self.new('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
        n.inputs[0].default_value = 1.0
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def ramp(self, fac, stops, hard=False):
        n = self.new('ShaderNodeValToRGB')
        r = n.color_ramp
        r.interpolation = 'CONSTANT' if hard else 'LINEAR'
        while len(r.elements) < len(stops):
            r.elements.new(1.0)
        for e, (at, color) in zip(r.elements, stops):
            e.position = at
            e.color = (*color, 1.0)
        self.put(n.inputs[0], fac)
        return n.outputs[0]

    def set(self, **inputs):
        for k, v in inputs.items():
            self.put(self.bsdf.inputs[k.replace('_', ' ')], v)
        return self

    def done(self, shader=None):
        """Sends the surface out through the air: the further away, the more of the sky's blue."""
        cam = self.new('ShaderNodeCameraData')
        gone = self.math('SUBTRACT', 1.0, self.math('EXPONENT', self.mul(cam.outputs['View Distance'], -1.0 / HAZE)))
        air = self.new('ShaderNodeEmission')
        air.inputs['Color'].default_value = HAZE_COLOR
        air.inputs['Strength'].default_value = HAZE_LIGHT
        m = self.new('ShaderNodeMixShader')
        self.t.links.new(gone, m.inputs[0])
        self.t.links.new(shader or self.bsdf.outputs[0], m.inputs[1])
        self.t.links.new(air.outputs[0], m.inputs[2])
        self.t.links.new(m.outputs[0], self.out.inputs['Surface'])
        return self.mat


def materials():
    M = {}

    # A neighbour's wall: windows in bays with a frame round each, shop fronts at street level
    # on about half of them, its colour from the building. After dark some windows are lit.
    n = Nodes('city wall')
    u, v = n.uv()
    color, _, _, _, seed = n.tint()
    bu, bv = n.math('DIVIDE', u, 3.1), n.math('DIVIDE', v, 2.95)
    fu, fv = n.math('FRACT', bu), n.math('FRACT', bv)
    r = n.white(n.math('FLOOR', bu), n.math('FLOOR', bv), n.mul(seed, 91.0))
    street = n.mul(n.math('LESS_THAN', bv, 1.0), n.math('GREATER_THAN', n.math('FRACT', n.mul(seed, 7.3)), 0.5))
    wide = n.mul(n.math('GREATER_THAN', seed, 0.55), 0.17)
    lo, hi = n.math('SUBTRACT', 0.2, wide), n.math('ADD', 0.8, wide)
    home = n.mul(n.mul(n.math('GREATER_THAN', fu, lo), n.math('LESS_THAN', fu, hi)), n.between(fv, 0.3, 0.84))
    shop = n.mul(n.between(fu, 0.05, 0.95), n.between(fv, 0.08, 0.8))
    window = n.math('ADD', n.mul(home, n.math('SUBTRACT', 1.0, street)), n.mul(shop, street))
    around = n.mul(n.mul(n.math('GREATER_THAN', fu, n.math('SUBTRACT', lo, 0.035)), n.math('LESS_THAN', fu, n.math('ADD', hi, 0.035))), n.between(fv, 0.265, 0.875))
    frame = n.mul(n.mul(around, n.math('SUBTRACT', 1.0, window)), n.math('SUBTRACT', 1.0, street))
    bar = n.mul(window, n.math('LESS_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', fu, 0.5)), 0.012))
    glass = n.mix(n.math('GREATER_THAN', r, 0.72), n.mix(r, (0.015, 0.02, 0.028), (0.06, 0.075, 0.09)), (0.5, 0.48, 0.44))
    glass = n.mix(bar, glass, (0.3, 0.3, 0.29))
    slab = n.math('SUBTRACT', 1.0, n.mul(n.math('LESS_THAN', fv, 0.07), 0.16))
    wall = n.scale(color, n.mul(slab, n.math('ADD', 0.86, n.mul(n.noise(0.35), 0.26))))
    wall = n.mix(n.mul(street, 0.45), wall, (0.16, 0.16, 0.165))
    wall = n.mix(n.mul(frame, 0.7), wall, (0.62, 0.61, 0.58))
    reveal = n.new('ShaderNodeBump')
    reveal.inputs['Strength'].default_value, reveal.inputs['Distance'].default_value = 0.7, 0.2
    n.put(reveal.inputs['Height'], n.math('SUBTRACT', 1.0, window))
    on = n.math('MAXIMUM', n.math('GREATER_THAN', n.white(n.math('FLOOR', bu), n.math('FLOOR', bv), n.math('ADD', n.mul(seed, 37.0), 5.0)), 1.0 - LIT),
                n.mul(street, n.math('GREATER_THAN', r, 0.3)))
    lamp = n.mix(r, (1.0, 0.56, 0.24), (1.0, 0.82, 0.58))
    M['wall'] = n.set(Base_Color=n.mix(window, wall, glass), Roughness=n.math('SUBTRACT', 0.85, n.mul(window, 0.78)), Normal=reveal.outputs[0],
                      Emission_Color=lamp, Emission_Strength=n.mul(n.mul(n.mul(window, on), n.math('ADD', 0.35, r)), GLOW if LIT else 0.0)).done()

    # A block of flats, an office, a school: a photograph of a building front, fitted bay by bay
    # and storey by storey, turned pale and tinted. After dark some of its windows are lit.
    for f in FACADES:
        n = Nodes(f['name'])
        u, v = n.uv()
        color, _, _, _, seed = n.tint()
        photo = n.tex(f['name'] + '_color')
        grey = n.new('ShaderNodeRGBToBW')
        n.t.links.new(photo, grey.inputs[0])
        pale = n.scale(n.times(n.mix(f['sat'], grey.outputs[0], photo), color), f['gain'] * 0.82)
        bay = n.math('FLOOR', n.mul(n.math('SUBTRACT', u, f['u0']), f['cols']))
        row = n.math('FLOOR', n.mul(n.math('SUBTRACT', v, f['v0']), f['rows']))
        on = n.math('GREATER_THAN', n.white(bay, row, n.mul(seed, 37.0)), 1.0 - min(1.0, LIT / 0.7))
        M[f['name']] = n.set(Base_Color=pale, Roughness=n.tex(f['name'] + '_rough', data=True), Normal=n.relief(f['name'] + '_normal', 1.5),
                             Emission_Color=n.times(n.tex(f['name'] + '_emit'), (1.0, 0.8, 0.55)), Emission_Strength=n.mul(on, GLOW * 1.6 if LIT else 0.0)).done()

    # A wall with nothing on it: a shed, a garage, a parapet, the head of a stair.
    n = Nodes('plain wall')
    color = n.tint()[0]
    M['plain'] = n.set(Base_Color=n.scale(n.times(n.tex('plaster_color'), color), 1.25), Roughness=0.9, Normal=n.relief('plaster_normal', 0.6)).done()

    n = Nodes('flat roof')
    color = n.tint()[0]
    grain = n.new('ShaderNodeRGBToBW')
    n.t.links.new(n.tex('roof_color'), grain.inputs[0])
    M['roof'] = n.set(Base_Color=n.scale(n.times(color, grain.outputs[0]), n.math('ADD', 1.9, n.mul(n.noise(0.08, 4.0), 1.1))), Roughness=0.92, Normal=n.relief('roof_normal', 0.8)).done()

    n = Nodes('tile roof')
    color = n.tint()[0]
    M['tile'] = n.set(Base_Color=n.scale(n.times(n.tex('rooftile_color'), color), n.math('ADD', 0.85, n.mul(n.noise(0.4, 2.0), 0.5))),
                      Roughness=n.tex('rooftile_rough', data=True), Normal=n.relief('rooftile_normal', 1.5)).done()

    # The town past the map is too far off for photographs: its roofs are a colour and some grain.
    n = Nodes('far roof')
    color = n.tint()[0]
    M['far roof'] = n.set(Base_Color=n.scale(color, n.math('ADD', 0.78, n.mul(n.noise(0.5, 4.0), 0.4))), Roughness=0.92).done()
    n = Nodes('far tile')
    color = n.tint()[0]
    M['far tile'] = n.set(Base_Color=n.scale(color, n.math('ADD', 0.7, n.mul(n.noise(1.6, 2.0), 0.55))), Roughness=0.8).done()

    # Panels on a roof: dark blue glass in a grid.
    n = Nodes('solar')
    u, v = n.uv()
    grid = n.math('MAXIMUM', n.math('LESS_THAN', n.math('FRACT', u), 0.05), n.math('LESS_THAN', n.math('FRACT', v), 0.05))
    M['solar'] = n.set(Base_Color=n.mix(grid, (0.012, 0.02, 0.05), (0.3, 0.3, 0.32)), Roughness=0.12, Metallic=0.3).done()

    # A street lamp's head, and the lights of a car: they only glow once it gets dark.
    for name, colour, power in (('lamp', (1.0, 0.72, 0.4), 12.0), ('head', (1.0, 0.95, 0.85), 220.0), ('tail', (1.0, 0.03, 0.02), 90.0)):
        n = Nodes(name)
        M[name] = n.set(Base_Color=colour if T['lamps'] or name != 'lamp' else (0.3, 0.3, 0.31), Roughness=0.3, Emission_Color=colour, Emission_Strength=power * SHOW if T['lamps'] else 0.0).done()

    # The towers.
    n = Nodes('tower white')
    M['white'] = n.set(Base_Color=n.scale((0.74, 0.73, 0.7), n.math('ADD', 0.93, n.mul(n.noise(0.6), 0.12))), Roughness=0.62).done()

    n = Nodes('tower glass')
    u, v = n.uv()
    _, r, g, b, _ = n.tint()
    frame = n.math('MAXIMUM', n.math('MAXIMUM', n.math('LESS_THAN', u, 0.03), n.math('GREATER_THAN', u, 0.97)),
                   n.math('MAXIMUM', n.math('MAXIMUM', n.math('LESS_THAN', v, 0.035), n.math('GREATER_THAN', v, 0.955)),
                          n.math('LESS_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', u, 0.5)), 0.014)))
    curtain = n.mul(n.math('GREATER_THAN', g, 0.86), n.math('LESS_THAN', u, n.math('ADD', 0.2, n.mul(b, 0.5))))
    room = n.mix(r, (0.02, 0.04, 0.07), (0.05, 0.085, 0.14))
    pane = n.mix(frame, n.mix(curtain, room, (0.24, 0.25, 0.26)), (0.03, 0.03, 0.035))
    on = n.math('GREATER_THAN', n.math('FRACT', n.mul(n.math('ADD', r, g), 5.37)), 1.0 - LIT * 0.9)
    warm = n.mix(b, (1.0, 0.6, 0.28), (1.0, 0.84, 0.62))
    shade = n.math('SUBTRACT', 1.0, n.mul(curtain, 0.45))
    M['glass'] = n.set(Base_Color=pane, Roughness=n.math('ADD', 0.03, n.mul(frame, 0.35)), IOR=2.1, Emission_Color=warm,
                       Emission_Strength=n.mul(n.mul(n.mul(on, n.math('SUBTRACT', 1.0, frame)), shade), n.mul(n.math('ADD', 0.4, r), GLOW if LIT else 0.0))).done()

    # The balconies' glass: mostly seen through, a strip of rail along the top.
    n = Nodes('balcony glass')
    u, v = n.uv()
    clear = n.new('ShaderNodeBsdfTransparent')
    clear.inputs['Color'].default_value = (0.6, 0.8, 0.8, 1.0)
    shine = n.new('ShaderNodeBsdfGlossy')
    shine.inputs['Roughness'].default_value = 0.03
    fresnel = n.new('ShaderNodeFresnel')
    fresnel.inputs['IOR'].default_value = 1.5
    sheet = n.new('ShaderNodeMixShader')
    n.put(sheet.inputs[0], n.math('ADD', n.mul(fresnel.outputs[0], 1.8), 0.12, clamp=True))
    n.t.links.new(clear.outputs[0], sheet.inputs[1])
    n.t.links.new(shine.outputs[0], sheet.inputs[2])
    n.set(Base_Color=(0.55, 0.56, 0.57), Metallic=1.0, Roughness=0.3)
    rail = n.new('ShaderNodeMixShader')
    n.put(rail.inputs[0], n.math('MAXIMUM', n.math('GREATER_THAN', v, 0.93), n.math('LESS_THAN', n.math('FRACT', u), 0.03)))
    n.t.links.new(sheet.outputs[0], rail.inputs[1])
    n.t.links.new(n.bsdf.outputs[0], rail.inputs[2])
    M['rail'] = n.done(rail.outputs[0])

    n = Nodes('roof plant')
    u, v = n.uv()
    louvre = n.math('LESS_THAN', n.math('FRACT', n.mul(v, 5.0)), 0.45)
    M['plant'] = n.set(Base_Color=n.mix(louvre, (0.3, 0.31, 0.32), (0.12, 0.125, 0.13)), Roughness=0.45, Metallic=0.6).done()

    # The ground.
    n = Nodes('asphalt')
    u, v = n.uv()
    _, lined, half, _, _ = n.tint()
    dash = n.mul(n.mul(n.math('LESS_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', v, 0.5)), half), n.math('LESS_THAN', n.math('FRACT', n.math('DIVIDE', u, 9.0)), 0.36)), lined)
    edge = n.mul(n.math('GREATER_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', v, 0.5)), n.math('SUBTRACT', 0.47, half)), lined)
    worn = n.math('ADD', 0.7, n.mul(n.noise(0.05, 5.0), 0.6))  # patches, new tar beside old
    road = n.scale(n.tex('asphalt_color', n.plan(5.0)), n.mul(worn, 0.62))
    M['asphalt'] = n.set(Base_Color=n.mix(n.math('MAXIMUM', dash, n.mul(edge, 0.7)), road, (0.6, 0.6, 0.57)), Roughness=n.tex('asphalt_rough', n.plan(5.0), data=True)).done()

    n = Nodes('paving')
    color = n.tint()[0]
    stones = n.scale(n.times(n.tex('paving_color', n.plan(1.3)), color), n.math('ADD', 2.1, n.mul(n.noise(0.12, 4.0), 0.8)))
    M['paving'] = n.set(Base_Color=stones, Roughness=0.8).done()

    n = Nodes('grass')
    mown = n.mix(n.noise(0.09, 5.0), (0.04, 0.09, 0.016), (0.1, 0.17, 0.035))
    M['grass'] = n.set(Base_Color=n.mix(0.55, mown, n.scale(n.tex('grass_color', n.plan(7.0)), 0.75)), Roughness=0.9).done()

    # Paint on the road and soft ground under a swing.
    n = Nodes('paint')
    M['line'] = n.set(Base_Color=(0.62, 0.62, 0.6), Roughness=0.6).done()
    n = Nodes('play')
    M['play'] = n.set(Base_Color=n.mix(n.math('GREATER_THAN', n.noise(0.12, 1.0), 0.5), (0.32, 0.1, 0.06), (0.06, 0.2, 0.17)), Roughness=0.85).done()
    n = Nodes('post')
    M['post'] = n.set(Base_Color=(0.2, 0.21, 0.22), Roughness=0.5, Metallic=0.7).done()

    # The land: yards and worn ground in the mapped area, fields and woods beyond it.
    n = Nodes('land')
    far = n.new('ShaderNodeVectorMath', operation='LENGTH')
    n.t.links.new(n.co(), far.inputs[0])
    cells = n.new('ShaderNodeTexVoronoi')
    cells.inputs['Scale'].default_value = 0.0042
    n.t.links.new(n.co(), cells.inputs['Vector'])
    patch = n.new('ShaderNodeSeparateColor')
    n.t.links.new(cells.outputs['Color'], patch.inputs[0])
    fields = n.ramp(patch.outputs[0], [(0.0, (0.06, 0.09, 0.025)), (0.3, (0.13, 0.13, 0.05)), (0.55, (0.17, 0.145, 0.08)), (0.78, (0.045, 0.075, 0.02)), (1.0, (0.1, 0.115, 0.045))])
    fields = n.mix(n.math('GREATER_THAN', n.noise(0.0009, 4.0), 0.56), fields, (0.035, 0.065, 0.02))
    lawn = n.mix(n.noise(0.11, 4.0), (0.035, 0.08, 0.015), (0.075, 0.125, 0.028))
    lawn = n.mix(0.5, lawn, n.scale(n.tex('grass_color', n.plan(7.0)), 0.7))
    lawn = n.mix(n.math('SUBTRACT', n.mul(n.noise(0.006, 4.0), 2.6), 1.05, clamp=True), lawn, (0.11, 0.125, 0.05))
    yards = n.mix(n.math('SUBTRACT', n.mul(n.noise(0.028, 5.0), 7.0), 4.3, clamp=True), lawn, (0.15, 0.14, 0.1))
    edge = n.new('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
    n.put(edge.inputs[0], far.outputs['Value'])
    edge.inputs[1].default_value, edge.inputs[2].default_value = 900.0, 1700.0
    up = n.new('ShaderNodeSeparateXYZ')
    n.t.links.new(n.new('ShaderNodeNewGeometry').outputs['Position'], up.inputs[0])
    climb = n.new('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
    n.put(climb.inputs[0], n.math('ADD', up.outputs[2], n.mul(n.noise(0.002, 4.0), 30.0)))
    climb.inputs[1].default_value, climb.inputs[2].default_value = 22.0, 70.0
    fields = n.mix(climb.outputs[0], fields, n.mix(n.noise(0.0012, 6.0), (0.03, 0.055, 0.02), (0.1, 0.11, 0.045)))
    M['land'] = n.set(Base_Color=n.scale(n.mix(edge.outputs[0], yards, fields), n.math('ADD', 0.8, n.mul(n.noise(0.004, 6.0), 0.4))), Roughness=0.95).done()

    n = Nodes('mountain')
    height = n.new('ShaderNodeSeparateXYZ')
    n.t.links.new(n.new('ShaderNodeNewGeometry').outputs['Position'], height.inputs[0])
    wooded = n.mix(n.noise(0.0012, 6.0), (0.03, 0.055, 0.02), (0.1, 0.11, 0.045))
    rocky = n.math('MULTIPLY', n.math('GREATER_THAN', n.math('ADD', height.outputs[2], n.mul(n.noise(0.0008, 5.0), 500.0)), 1150.0), 0.7)
    M['mountain'] = n.set(Base_Color=n.mix(rocky, wooded, (0.26, 0.24, 0.2)), Roughness=0.95).done()

    # Trees and cars: one of each mesh, placed many times; the object's own number picks the colour.
    n = Nodes('leaves')
    which = n.new('ShaderNodeObjectInfo').outputs['Random']
    leaf = n.ramp(which, [(0.0, (0.012, 0.04, 0.008)), (0.35, (0.022, 0.058, 0.011)), (0.7, (0.036, 0.074, 0.015)), (1.0, (0.058, 0.09, 0.02))])
    M['leaves'] = n.set(Base_Color=n.scale(leaf, n.math('ADD', 0.45, n.mul(n.noise(1.7, 5.0), 1.15))), Roughness=0.75, Sheen_Weight=0.35).done()
    n = Nodes('bark')
    M['bark'] = n.set(Base_Color=(0.07, 0.05, 0.035), Roughness=0.9).done()

    n = Nodes('car paint')
    which = n.new('ShaderNodeObjectInfo').outputs['Random']
    paint = n.ramp(which, [(0.0, (0.72, 0.72, 0.7)), (0.28, (0.42, 0.43, 0.44)), (0.46, (0.12, 0.125, 0.13)), (0.6, (0.015, 0.015, 0.017)),
                           (0.74, (0.32, 0.02, 0.02)), (0.82, (0.03, 0.08, 0.25)), (0.9, (0.55, 0.5, 0.4)), (0.96, (0.05, 0.16, 0.1))], hard=True)
    M['paint'] = n.set(Base_Color=paint, Roughness=0.32, Metallic=0.35, Coat_Weight=0.6).done()
    n = Nodes('car dark')
    M['dark'] = n.set(Base_Color=(0.012, 0.014, 0.017), Roughness=0.12).done()
    return M


# ---- The neighbourhood --------------------------------------------------------------------

WALLS = [(0.5, 0.49, 0.46), (0.46, 0.43, 0.36), (0.42, 0.35, 0.26), (0.47, 0.38, 0.33), (0.36, 0.37, 0.38), (0.55, 0.54, 0.52),
         (0.4, 0.28, 0.22), (0.32, 0.35, 0.33), (0.5, 0.46, 0.36), (0.4, 0.4, 0.4), (0.3, 0.31, 0.33)]
TILES = [(0.3, 0.1, 0.06), (0.24, 0.09, 0.06), (0.36, 0.15, 0.09), (0.2, 0.1, 0.08)]


def road_width(road):
    return max(road['lanes'] * 3.5, 5.6) if road.get('lanes') else (7.0 if road['kind'] == 'street' else 4.6)


class Hash:
    """Things on the ground, findable by where they are."""

    def __init__(self, cell):
        self.cell, self.at = cell, {}

    def keys(self, x0, y0, x1, y1):
        c = self.cell
        return ((i, j) for i in range(int(x0 // c), int(x1 // c) + 1) for j in range(int(y0 // c), int(y1 // c) + 1))

    def add(self, item, x0, y0, x1, y1):
        for k in self.keys(x0, y0, x1, y1):
            self.at.setdefault(k, []).append(item)

    def near(self, p, r=0.0):
        seen = []
        for k in self.keys(p[0] - r, p[1] - r, p[0] + r, p[1] + r):
            for item in self.at.get(k, ()):
                if item not in seen:
                    seen.append(item)
        return seen


def seg_dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    k = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy or 1.0)))
    return math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k)


def hip(build, pts, c, h, size, tile, mat=2):
    """A tiled roof rising from the eaves to a small flat at the top. The tiles run up the slope."""
    cx, cy = c
    eave = [(cx + (p[0] - cx) * 1.08, cy + (p[1] - cy) * 1.08) for p in pts]
    ridge = [(cx + (p[0] - cx) * 0.22, cy + (p[1] - cy) * 0.22) for p in pts]
    rise = min(3.4, 1.2 + math.sqrt(size) * 0.13)
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        d = unit(eave[j][0] - eave[i][0], eave[j][1] - eave[i][1])
        along_ = lambda p: ((p[0] - eave[i][0]) * d[0] + (p[1] - eave[i][1]) * d[1]) / 2.2
        up = math.hypot(seg_dist(ridge[i], eave[i], eave[j]), rise + 0.15) / 2.2
        build.face([(*eave[i], h - 0.15), (*eave[j], h - 0.15), (*ridge[j], h + rise), (*ridge[i], h + rise)], mat,
                   [(0.0, 0.0), (along_(eave[j]), 0.0), (along_(ridge[j]), up), (along_(ridge[i]), up)], tile)
    build.flat(ridge, h + rise, mat, tile, 1 / 2.2)
    return rise


def stretches(pts):
    """A footprint's walls as straight stretches between corners: [(length, [(a, b, start), ...]), ...]."""
    n = len(pts)
    dirs = [unit(q[0] - p[0], q[1] - p[1]) for p, q in zip(pts, pts[1:] + pts[:1])]
    corner = [dirs[i - 1][0] * dirs[i][0] + dirs[i - 1][1] * dirs[i][1] < 0.9 for i in range(n)]  # turns by more than about 25 degrees
    first = next((i for i in range(n) if corner[i]), 0)
    out = []
    for k in range(n):
        i = (first + k) % n
        a, b = pts[i], pts[(i + 1) % n]
        if corner[i] or not out:
            out.append([0.0, []])
        out[-1][1].append((a, b, out[-1][0]))
        out[-1][0] += math.dist(a, b)
    return out


def balconies(build, a, c, start, bay, floor, floors, mat, tint, face, every, phase):
    """Stacks of balconies up one wall, in step with the bays its windows are in."""
    step = math.dist(a, c)
    d = unit(c[0] - a[0], c[1] - a[1])
    out = (d[1], -d[0])
    k = math.ceil(start / bay - 1e-6)
    while (k + 1) * bay <= start + step + 1e-6:
        if k % every == phase:
            u0, u1 = k * bay - start + 0.22, (k + 1) * bay - start - 0.22
            p0, p1 = (a[0] + d[0] * u0, a[1] + d[1] * u0), (a[0] + d[0] * u1, a[1] + d[1] * u1)
            q0, q1 = (p0[0] + out[0] * 1.25, p0[1] + out[1] * 1.25), (p1[0] + out[0] * 1.25, p1[1] + out[1] * 1.25)
            for level in range(1, floors):
                z = level * floor
                build.face([(*p0, z + 0.05), (*p1, z + 0.05), (*q1, z + 0.05), (*q0, z + 0.05)], mat, tint=tint)
                build.face([(*p1, z - 0.12), (*p0, z - 0.12), (*q0, z - 0.12), (*q1, z - 0.12)], mat, tint=tint)
                build.wall(q0, q1, z - 0.12, z + 1.08, mat, (0, (u1 - u0) / 3.0), (0, 0.4), face)
                build.wall(p0, q0, z - 0.12, z + 1.08, mat, (0, 0.42), (0, 0.4), face)
                build.wall(q1, p1, z - 0.12, z + 1.08, mat, (0, 0.42), (0, 0.4), face)
        k += 1


# Warm and cool renders, as Skopje's blocks are painted; the photograph supplies the detail.
RENDERS = [(0.89, 0.82, 0.71), (0.79, 0.74, 0.65), (0.91, 0.84, 0.72), (0.76, 0.66, 0.52), (0.84, 0.74, 0.58), (0.74, 0.67, 0.6),
           (0.68, 0.58, 0.47), (0.86, 0.79, 0.73), (0.81, 0.65, 0.49), (0.73, 0.77, 0.79), (0.8, 0.56, 0.4), (0.62, 0.7, 0.62), (0.85, 0.75, 0.45)]
PLAIN = ('warehouse', 'industrial', 'garages', 'parking', 'guardhouse', 'roof', 'construction')
WALL, ROOF, TILE, SOLAR, BARE, PHOTO = 0, 1, 2, 3, 4, 5  # the city's materials, in the order they are given to its mesh


def neighbourhood(M):
    city = Build()
    footprints, roads = Hash(60.0), Hash(40.0)
    aprons = []
    low = [i for i, f in enumerate(FACADES) if not f['tall']]
    tall = [i for i, f in enumerate(FACADES) if f['tall']]
    for b in SITE['buildings']:
        pts = [P(p) for p in b['pts'][:-1]]
        if area2(pts) < 0:
            pts.reverse()
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        footprints.add(pts, min(xs), min(ys), max(xs), max(ys))
        cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
        if b['role'] == 'subject':  # a forecourt of pale stone round each tower, laid over the lawns
            aprons.append(([(p[0] + unit(p[0] - cx, p[1] - cy)[0] * 13.0, p[1] + unit(p[0] - cx, p[1] - cy)[1] * 13.0) for p in pts], (0.4, 0.39, 0.36, 1), 0.066))
            continue
        h, size = b['h'], abs(area2(pts)) / 2
        grow = 1.0 + rng.uniform(4.0, 9.0) / max(6.0, math.sqrt(size))
        g = rng.uniform(0.16, 0.3)
        aprons.append(([(cx + (p[0] - cx) * grow, cy + (p[1] - cy) * grow) for p in pts], (g, g * 0.98, g * 0.93, 1), 0.056))
        seed = rng.random()
        house = h < 9.5 and size < 330 and len(pts) <= 8 and b['kind'] not in PLAIN
        plain = b['kind'] in PLAIN or (not house and h < 5.0)
        k = 0.86 + rng.random() * 0.14
        if house:
            # A house: rendered walls with a few windows, a tiled roof, a chimney.
            wall = rng.choice(WALLS)
            k = 0.62 + rng.random() * 0.28
            tint = (wall[0] * k, wall[1] * k, wall[2] * k, seed)
            run = 0.0
            for a, c in zip(pts, pts[1:] + pts[:1]):
                step = math.dist(a, c)
                city.wall(a, c, 0.0, h, WALL, (run, run + step), tint=tint)
                run += step
            tile = (*rng.choice(((1.0, 1.0, 1.0), (0.85, 0.75, 0.7), (1.0, 0.85, 0.75), (0.7, 0.66, 0.66), (1.1, 0.95, 0.85))), 1.0)
            rise = hip(city, pts, (cx, cy), h, size, tile, TILE)
            city.box((cx + rng.uniform(-1.2, 1.2), cy + rng.uniform(-1.2, 1.2)), (0.6, 0.6), h, h + rise + 0.7, rng.random() * 1.57, BARE, tint=(0.5, 0.36, 0.3, 1))
            continue
        if plain:
            g = rng.uniform(0.45, 0.8)
            tint = (g, g * rng.uniform(0.94, 1.0), g * rng.uniform(0.86, 0.98), seed)
            pale = tint
            for a, c in zip(pts, pts[1:] + pts[:1]):
                city.wall(a, c, 0.0, h + 0.4, BARE, (0, math.dist(a, c) / 3.0), (0, (h + 0.4) / 3.0), tint)
        else:
            # A block: a photograph of a front on every wall, a whole number of bays to each
            # straight stretch and of storeys to the height, so no window is cut at a corner.
            which = 1 if b['role'] == 'mall' else rng.choice(tall if h >= 22 else low)
            f = FACADES[which]
            wall = (0.78, 0.8, 0.83) if b['role'] == 'mall' else rng.choice(RENDERS)
            tint = (wall[0] * wall[0] * k, wall[1] * wall[1] * k, wall[2] * wall[2] * k, seed)  # squared: about what the screen's colour is as light
            pale = (min(1.0, tint[0] * 1.5 + 0.1), min(1.0, tint[1] * 1.5 + 0.1), min(1.0, tint[2] * 1.5 + 0.1), 1.0)
            storeys = max(1, round(h / f['floor']))
            v0 = f['v0'] + rng.randrange(f['rows']) / f['rows']
            # Most blocks of flats carry balconies: the same bays on every floor, their fronts
            # the wall's colour or one of the building's own.
            flats = b['role'] == 'city' and b['kind'] in ('yes', 'apartments', 'residential') and h >= 8.5 and rng.random() < 0.7
            every, phase = rng.choice((2, 2, 3)), rng.randrange(2)
            accent = rng.choice(((0.55, 0.55, 0.53), (0.5, 0.2, 0.12), (0.2, 0.3, 0.38), (0.6, 0.5, 0.3), (0.28, 0.33, 0.25), (0.42, 0.42, 0.44)))
            front = (*accent, 1.0) if rng.random() < 0.4 else pale
            for length, edges in stretches(pts):
                sliver = length < f['bay'] * 0.5  # shows a piece of pier and wall, not a squeezed window
                bays = length / f['bay'] if sliver else max(1, round(length / f['bay']))
                u0 = f['u0'] + (-bays / 2 if sliver else rng.randrange(f['cols'])) / f['cols']
                for a, c, start in edges:
                    step = math.dist(a, c)
                    city.wall(a, c, 0.0, h, PHOTO + which, (u0 + start / length * bays / f['cols'], u0 + (start + step) / length * bays / f['cols']), (v0, v0 + storeys / f['rows']), tint)
                    city.wall(a, c, h, h + 0.7, BARE, (0, step / 3.0), (0, 0.23), pale)  # the parapet
                    if flats and not sliver and step >= 7.0:
                        balconies(city, a, c, start, length / bays, h / storeys, storeys, BARE, pale, front, every, phase)
        g = 0.2 + rng.random() * 0.22
        roof = rng.choice(((g, g, g * 0.97, 1.0),) * 7 + ((0.3, 0.17, 0.13, 1.0), (0.2, 0.25, 0.2, 1.0), (0.42, 0.42, 0.44, 1.0)))
        city.flat(pts, h, ROOF, roof, 0.2)
        spot = lambda k=0.5: (cx + (rng.random() - 0.5) * (max(xs) - min(xs)) * k, cy + (rng.random() - 0.5) * (max(ys) - min(ys)) * k)
        long = max(zip(pts, pts[1:] + pts[:1]), key=lambda e: math.dist(*e))
        lie = math.atan2(long[1][1] - long[0][1], long[1][0] - long[0][0])
        # What stands on a flat roof: the head of the stairs and the lift, boxes of plant,
        # rows of small units, and on some a field of solar panels.
        if size > 260:
            for _ in range(1 + int(size // 700)):
                c = spot()
                if inside(c, pts):
                    city.box(c, (2.5 + rng.random() * 4, 2.5 + rng.random() * 3), h, h + 1.6 + rng.random() * 1.6, lie, BARE, tint=(0.5, 0.5, 0.5, 1))
        if h >= 14 and size > 180:
            c = spot(0.25)
            if inside(c, pts):
                city.box(c, (4.2, 5.4), h, h + 3.0, lie, BARE, tint=pale)
        for _ in range(int(size // 150)):
            c = spot(0.8)
            if inside(c, pts) and all(inside((c[0] + dx, c[1] + dy), pts) for dx in (-1.5, 1.5) for dy in (-1.5, 1.5)):
                city.box(c, (1.3, 0.9), h, h + 0.95, lie, BARE, tint=(0.75, 0.76, 0.76, 1))
        if size > 320 and rng.random() < 0.2:
            d, across = (math.cos(lie), math.sin(lie)), (-math.sin(lie), math.cos(lie))
            for row in range(-4, 5):
                c = (cx + across[0] * row * 3.3, cy + across[1] * row * 3.3)
                half = min(11.0, math.sqrt(size) * 0.3)
                ends = [(c[0] - d[0] * half, c[1] - d[1] * half), (c[0] + d[0] * half, c[1] + d[1] * half)]
                far_side = [(p[0] + across[0] * 1.9, p[1] + across[1] * 1.9) for p in ends]
                if all(inside(p, pts) for p in ends + far_side):
                    city.face([(*ends[0], h + 0.35), (*ends[1], h + 0.35), (*far_side[1], h + 1.1), (*far_side[0], h + 1.1)], SOLAR,
                              [(0, 0), (half * 2 / 1.05, 0), (half * 2 / 1.05, 1), (0, 1)])
    city.make('city', [M['wall'], M['roof'], M['tile'], M['solar'], M['plain']] + [M[f['name']] for f in FACADES])
    yards = Build()
    for pts in aprons:
        yards.flat(pts[0], pts[2], 0, pts[1])
    yards.make('yards', [M['paving']])

    # The ground: streets with their pavements, footpaths, parks, the towers' own plot.
    ground = Build()
    drives = []
    g = SITE['grounds']
    # From the bottom up: parks, the towers' plot, its lawns, the paving round each building,
    # car parks, play areas, pavements, footpaths, drives, and the streets on top.
    for poly in SITE['greens']:
        ground.flat([P(p) for p in poly[:-1]], 0.02, 2)
    ground.flat([P(p) for p in g['plot'][:-1]], 0.035, 1, (0.36, 0.35, 0.32, 1))
    for poly in g['lawns']:
        ground.flat([P(p) for p in poly[:-1]], 0.05, 2)
    for lot in g['parking']:
        ground.flat([P(p) for p in lot['pts'][:-1]], 0.06, 0, (0, 0, 0, 1))
    for patch in g['play']:
        ground.flat([P(p) for p in patch['pts'][:-1]], 0.068, 3)
    streets = [[P(p) for p in road['pts']] for road in SITE['roads'] if road['kind'] == 'street']
    for i, road in enumerate(SITE['roads']):
        pts, w = [P(p) for p in road['pts']], road_width(road)
        for a, b in zip(pts, pts[1:]):
            roads.add((a, b, w / 2), min(a[0], b[0]) - w, min(a[1], b[1]) - w, max(a[0], b[0]) + w, max(a[1], b[1]) + w)
        if road['kind'] == 'street':
            ground.ribbon(pts, w + 5.0, 0.07, 1, (0.3, 0.295, 0.28, 1))
        lined = 1.0 if road['kind'] == 'street' and w > 6.5 else 0.0
        ground.ribbon(pts, w, 0.1 + i * 0.0003, 0, (lined, 0.075 / w, 0, 1))
        if road['kind'] != 'street' or len(pts) < 2:
            continue
        # A crossing where the street meets another: bars of white paint, a little way back.
        for end, nxt in ((pts[0], pts[1]), (pts[-1], pts[-2])):
            if math.dist(end, nxt) < 16 or not any(other is not pts and any(seg_dist(end, a, b) < 1.0 for a, b in zip(other, other[1:])) for other in streets if other != pts):
                continue
            d = unit(nxt[0] - end[0], nxt[1] - end[1])
            for bar in range(int((w - 0.6) // 1.0)):
                off = -w / 2 + 0.55 + bar * 1.0
                c = (end[0] + d[0] * 9.5 - d[1] * off, end[1] + d[1] * 9.5 + d[0] * off)
                ring = [(c[0] + d[0] * x - d[1] * y, c[1] + d[1] * x + d[0] * y) for x, y in ((-1.6, -0.25), (1.6, -0.25), (1.6, 0.25), (-1.6, 0.25))]
                ground.flat(ring, 0.185, 4)
    for b in SITE['buildings']:
        pts = [P(p) for p in b['pts'][:-1]]
        if b['role'] != 'city' or abs(area2(pts)) / 2 < 140:
            continue
        c = (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
        best = None
        for a, e, half in roads.near(c, 130.0):
            dx, dy = e[0] - a[0], e[1] - a[1]
            k = max(0.0, min(1.0, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / (dx * dx + dy * dy or 1.0)))
            q = (a[0] + dx * k, a[1] + dy * k)
            if best is None or math.dist(c, q) < math.dist(c, best):
                best = q
        if best and math.dist(c, best) < 130:
            drives.append((c, best))
            ground.ribbon([c, best], 4.4, 0.09, 0, (0, 0, 0, 1))
    for path in g['paths']:
        pts = [P(p) for p in path['pts']]
        if path['kind'] == 'foot':
            ground.ribbon(pts, path['w'], 0.08, 1, (0.33, 0.32, 0.29, 1))
        elif path['kind'] == 'drive':
            ground.ribbon(pts, path['w'], 0.085, 0, (0, 0, 0, 1))
    ground.make('ground', [M['asphalt'], M['paving'], M['grass'], M['play'], M['line']])
    return footprints, roads, drives


def in_building(p, footprints):
    return any(inside(p, poly) for poly in footprints.near(p))


def on_road(p, roads, margin=0.0):
    return any(seg_dist(p, a, b) < half + margin for a, b, half in roads.near(p, margin + 12))


RIDGES = [  # bearing from north, how far, how high above the town, how wide (degrees), how deep
    (252.0, 6800.0, 830.0, 34.0, 2700.0),   # Vodno
    (352.0, 17500.0, 1300.0, 50.0, 6500.0),  # Skopska Crna Gora
    (300.0, 27000.0, 1500.0, 26.0, 7000.0),
    (100.0, 21000.0, 520.0, 42.0, 6500.0),
    (172.0, 23000.0, 950.0, 40.0, 7500.0),
]


def height(bearing, r):
    """How high the land stands, so many degrees from north and so far out. Flat under the town."""
    h = 0.0
    for b, far_, high, wide, deep in RIDGES:
        turn = (bearing - b + 180.0) % 360.0 - 180.0
        h += high * math.exp(-(turn / wide) ** 2) * math.exp(-((r - far_) / deep) ** 2)
    x, y = r * math.sin(math.radians(bearing)), r * math.cos(math.radians(bearing))
    rough = noise.fractal(Vector((x * 0.00018, y * 0.00018, 1.0)), 1.0, 2.0, 5)
    k = max(0.0, min(1.0, (r - 1250.0) / 1300.0))
    return max(0.0, h * (0.8 + 0.55 * rough) + max(0.0, r - 9000.0) * 0.012 * (1 + rough)) * k * k * (3 - 2 * k)


def land_at(p):
    return height(math.degrees(math.atan2(p[0], p[1])), math.hypot(*p))


# ---- Trees and cars -----------------------------------------------------------------------

def tree_mesh(name, kind, seed, M):
    r = random.Random(seed)
    bm = bmesh.new()
    tall = {'broad': 8.5, 'poplar': 15.0, 'pine': 11.0}[kind]
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.24, radius2=0.13, depth=tall * 0.42, matrix=Matrix.Translation((0, 0, tall * 0.21)))
    trunk = len(bm.faces)
    if kind == 'broad':
        blobs = [((r.uniform(-2.0, 2.0), r.uniform(-2.0, 2.0), r.uniform(3.6, 6.6)), r.uniform(2.1, 3.0), (1, 1, r.uniform(0.75, 1.0))) for _ in range(8)]
        blobs.append(((0, 0, 5.4), 3.3, (1, 1, 0.9)))
    elif kind == 'poplar':
        blobs = [((r.uniform(-0.3, 0.3), r.uniform(-0.3, 0.3), 3.2 + i * 2.1), 1.55 - abs(i - 2) * 0.22, (1, 1, 1.7)) for i in range(6)]
    else:
        blobs = [((0, 0, 3.0 + i * 1.7), 2.6 - i * 0.42, (1, 1, 0.75)) for i in range(5)]
    for c, radius, squash in blobs:
        before = len(bm.verts)
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=radius, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*squash, 1.0)))
        bm.verts.ensure_lookup_table()
        for v in bm.verts[before:]:
            away = (v.co - Vector(c)).normalized()
            v.co += away * noise.noise(v.co * 0.8 + Vector((seed, 0, 0))) * radius * 0.42
    for i, f in enumerate(bm.faces):
        f.material_index = 0 if i < trunk else 1
        f.smooth = i >= trunk
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M['bark'])
    me.materials.append(M['leaves'])
    return me


def car_mesh(M, kind='car'):
    """A car, a van or a bus, pointing along +x: a body, a cabin of dark glass, wheels, lights."""
    long, wide, sill, waist, top, nose, tail = {'car': (4.3, 1.78, 0.28, 0.88, 1.42, 1.15, 0.8), 'van': (5.3, 1.95, 0.3, 1.05, 2.1, 0.75, 0.12),
                                                 'bus': (11.8, 2.5, 0.38, 1.25, 3.05, 0.2, 0.12)}[kind]
    b = Build()
    half = long / 2
    b.box((0, 0), (long, wide), sill, waist, 0.0, 0)
    low = [(-half + tail, -wide / 2 + 0.04), (half - nose, -wide / 2 + 0.04), (half - nose, wide / 2 - 0.04), (-half + tail, wide / 2 - 0.04)]
    lean = 0.4 if kind == 'car' else 0.12
    high = [(low[0][0] + lean, low[0][1] + 0.13), (low[1][0] - lean * 1.4, low[1][1] + 0.13), (low[2][0] - lean * 1.4, low[2][1] - 0.13), (low[3][0] + lean, low[3][1] - 0.13)]
    for i in range(4):
        j = (i + 1) % 4
        b.face([(*low[i], waist), (*low[j], waist), (*high[j], top), (*high[i], top)], 1)
    b.flat(high, top, 0)
    for x in (-half + 0.8, half - 0.8):
        for y in (-wide / 2 + 0.07, wide / 2 - 0.07):
            b.box((x, y), (0.66 if kind != 'bus' else 0.95, 0.24), 0.0, 0.66 if kind != 'bus' else 0.95, 0.0, 1)
    for y in (-wide / 2 + 0.27, wide / 2 - 0.27):  # white in front, red behind
        b.face([(half + 0.01, y - 0.2, sill + 0.28), (half + 0.01, y + 0.2, sill + 0.28), (half + 0.01, y + 0.2, sill + 0.46), (half + 0.01, y - 0.2, sill + 0.46)], 2)
        b.face([(-half - 0.01, y + 0.2, sill + 0.32), (-half - 0.01, y - 0.2, sill + 0.32), (-half - 0.01, y - 0.2, sill + 0.48), (-half - 0.01, y + 0.2, sill + 0.48)], 3)
    return b.make(kind, [M['paint'], M['dark'], M['head'], M['tail']]).data


def along(pts, every, start=0.0):
    """Points along a line, each with the direction of travel there."""
    need = start
    for a, b in zip(pts, pts[1:]):
        step = math.dist(a, b)
        d = unit(b[0] - a[0], b[1] - a[1])
        while need < step:
            yield (a[0] + d[0] * need, a[1] + d[1] * need), d
            need += every() if callable(every) else every
        need -= step


def life(M, footprints, roads, drives):
    kinds = [tree_mesh('broad a', 'broad', 1, M), tree_mesh('broad b', 'broad', 2, M), tree_mesh('broad c', 'broad', 3, M),
             tree_mesh('poplar', 'poplar', 4, M), tree_mesh('pine', 'pine', 5, M)]
    weights = [5, 5, 4, 2, 1]
    planted = Hash(6.0)
    count = 0

    def plant(p, kind=None, gap=4.5, scale=None):
        nonlocal count
        if in_building(p, footprints) or on_road(p, roads, 1.2) or any(math.dist(p, q) < gap for q in planted.near(p, gap)):
            return
        planted.add(p, p[0], p[1], p[0], p[1])
        s = scale or rng.uniform(0.85, 1.5)
        place(kind or rng.choices(kinds, weights)[0], (p[0], p[1], 0.0), rng.random() * 6.28, (s, s, s * rng.uniform(0.9, 1.2)), 'tree')
        count += 1

    for p in SITE['grounds']['trees']:
        plant(P(p))
    # Along the streets, both sides.
    for road in SITE['roads']:
        if road['kind'] != 'street':
            continue
        pts, off = [P(p) for p in road['pts']], road_width(road) / 2 + 3.0
        kind = rng.choices(kinds, weights)[0]
        for p, d in along(pts, lambda: rng.uniform(9.0, 14.0), rng.uniform(2, 8)):
            for side in (-1, 1):
                if rng.random() < 0.8:
                    plant((p[0] - d[1] * off * side, p[1] + d[0] * off * side), kind, 6.0, rng.uniform(0.85, 1.15))
    # In the parks, close together; in the yards between the blocks, in clumps.
    for poly in SITE['greens'] + SITE['grounds']['lawns']:
        pts = [P(p) for p in poly[:-1]]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        for _ in range(int(abs(area2(pts)) / 2 / 75)):
            p = (rng.uniform(min(xs), max(xs)), rng.uniform(min(ys), max(ys)))
            if inside(p, pts):
                plant(p)
    plot = [P(p) for p in SITE['grounds']['plot'][:-1]]
    for _ in range(26000):
        p = (rng.uniform(-1000, 830), rng.uniform(-720, 750))
        if noise.noise(Vector((p[0] * 0.012, p[1] * 0.012, 3.0))) > 0.05 and not (inside(p, plot) and rng.random() < 0.6):
            plant(p, gap=5.5)
    # Past the mapped streets: woods and garden trees, thinning with distance.
    for _ in range(60000):
        p = (rng.uniform(-3200, 3200), rng.uniform(-3200, 3200))
        if (-1000 < p[0] < 830 and -720 < p[1] < 750) or math.hypot(*p) > 3200:
            continue
        if noise.noise(Vector((p[0] * 0.004, p[1] * 0.004, 5.0))) > 0.12 and rng.random() < 1.25 - math.hypot(*p) / 3000:
            place(rng.choices(kinds, weights)[0], (p[0], p[1], land_at(p) - 0.4), rng.random() * 6.28, rng.uniform(1.0, 1.7), 'tree')
            count += 1
    print('trees', count)

    # Cars: on the move along the streets, standing in the car parks and beside the lanes.
    car, van, bus = car_mesh(M), car_mesh(M, 'van'), car_mesh(M, 'bus')
    marks = Build()
    cars = 0
    for road in SITE['roads']:
        pts, w = [P(p) for p in road['pts']], road_width(road)
        if road['kind'] == 'street':
            lanes = max(1, int(round(w / 3.5)))
            for lane in range(lanes):
                side = (lane - (lanes - 1) / 2) * 3.4
                back = (not road['oneway']) and side < 0
                for p, d in along(pts, lambda: rng.uniform(22.0, 80.0), rng.uniform(3, 40)):
                    heading = math.atan2(d[1], d[0]) + (math.pi if back else 0.0)
                    place(rng.choices((car, van, bus), (86, 10, 4 if w > 6.5 else 0))[0], (p[0] + d[1] * side, p[1] - d[0] * side, 0.1), heading, 1.0, 'car')
                    cars += 1
        else:
            side = rng.choice((-1, 1))
            for p, d in along(pts, lambda: rng.choice((5.4, 5.4, 5.4, 10.8, 16.2)), rng.uniform(4, 12)):
                q = (p[0] - d[1] * side * (w / 2 + 1.2), p[1] + d[0] * side * (w / 2 + 1.2))
                if rng.random() < 0.6 and not in_building(q, footprints) and not on_road(q, roads, -0.2):
                    place(rng.choices((car, van), (92, 8))[0], (*q, 0.06), math.atan2(d[1], d[0]) + rng.choice((0, math.pi)), 1.0, 'car')
                    cars += 1
    for a, b in drives:  # and along the drives up to the blocks
        side = rng.choice((-1, 1))
        for p, d in along([a, b], lambda: rng.choice((2.7, 2.7, 2.7, 5.4, 8.1)), 6.0):
            q = (p[0] - d[1] * side * 4.6, p[1] + d[0] * side * 4.6)
            if rng.random() < 0.7 and not in_building(q, footprints) and not on_road(q, roads, 1.0):
                place(car, (*q, 0.06), math.atan2(d[1], d[0]) + math.pi / 2, 1.0, 'car')
                cars += 1
    for lot in SITE['grounds']['parking']:
        pts = [P(p) for p in lot['pts'][:-1]]
        a, b = max(zip(pts, pts[1:] + pts[:1]), key=lambda e: math.dist(*e))
        d = unit(b[0] - a[0], b[1] - a[1])
        along_, across = [p[0] * d[0] + p[1] * d[1] for p in pts], [-p[0] * d[1] + p[1] * d[0] for p in pts]
        v = min(across) + 2.8
        row = 0
        while v < max(across) - 2.0:
            u = min(along_) + 1.6
            while u < max(along_) - 1.2:
                p = (u * d[0] - v * d[1], u * d[1] + v * d[0])
                if inside(p, pts):  # a painted line down one side of the bay
                    l0, l1 = ((u - 1.32) * d[0] - (v - 2.4) * d[1], (u - 1.32) * d[1] + (v - 2.4) * d[0]), ((u - 1.32) * d[0] - (v + 2.4) * d[1], (u - 1.32) * d[1] + (v + 2.4) * d[0])
                    marks.ribbon([l0, l1], 0.14, 0.08, 0)
                if rng.random() < 0.72 and inside(p, pts):
                    place(rng.choices((car, van), (92, 8))[0], (*p, 0.06), math.atan2(d[1], d[0]) + math.pi / 2 + (math.pi if row % 2 else 0), 1.0, 'car')
                    cars += 1
                u += 2.65
            v += 5.2 if row % 2 == 0 else 11.5
            row += 1
    marks.make('marks', [M['line']])
    print('cars', cars)


def lamps(M, footprints):
    """Street lamps: along the streets on alternate sides, and low ones by the towers' paths.
    The posts stand at every hour; they are lit once it gets dark."""
    lit = bool(T['lamps'])
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.34)
    head = bpy.data.meshes.new('lamp head')
    bm.to_mesh(head)
    bm.free()
    head.materials.append(M['lamp'])
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.1, radius2=0.06, depth=1.0, matrix=Matrix.Translation((0, 0, 0.5)))
    post = bpy.data.meshes.new('lamp post')
    bm.to_mesh(post)
    bm.free()
    post.materials.append(M['post'])
    kinds = {}
    for name, power, size in (('street', 1.0, 0.5), ('path', 0.3, 0.3)):
        kinds[name] = bpy.data.lights.new(name + ' lamp', 'POINT')
        kinds[name].energy, kinds[name].color, kinds[name].shadow_soft_size = arg('--lamps', T['lamps'], float) * SHOW * power, (1.0, 0.72, 0.42), size
    count = 0

    def stand(p, kind, high):
        nonlocal count
        if in_building(p, footprints):
            return
        place(post, (p[0], p[1], 0.0), scale=(1.0, 1.0, high + 0.3), name='lamp post')
        place(head, (p[0], p[1], high + 0.45), scale=1.0 if kind == 'street' else 0.6, name='lamp head')
        if lit:
            place(kinds[kind], (p[0], p[1], high), name='lamp')
        count += 1

    for road in SITE['roads']:
        pts, w = [P(p) for p in road['pts']], road_width(road)
        street = road['kind'] == 'street'
        for i, (p, d) in enumerate(along(pts, 36.0 if street else 52.0, night_rng.uniform(4.0, 24.0))):
            side = 1 if i % 2 else -1
            stand((p[0] - d[1] * side * (w / 2 + 1.6), p[1] + d[0] * side * (w / 2 + 1.6)), 'street', 8.5 if street else 6.5)
    for path in SITE['grounds']['paths']:
        for p, d in along([P(p) for p in path['pts']], 24.0, night_rng.uniform(2.0, 9.0)):
            stand((p[0] - d[1] * (path['w'] / 2 + 0.7), p[1] + d[0] * (path['w'] / 2 + 0.7)), 'path', 3.6)
    print('lamps', count)


# ---- The four towers ----------------------------------------------------------------------

def ring_of(building):
    """The outline as js/skycity.js walks it: corners in order, and which way is out."""
    pts = [tuple(p) for p in building['pts'][:-1]]
    if area2(pts) < 0:
        pts.reverse()
    edges, at = [], 0.0
    for p, q in zip(pts, pts[1:] + pts[:1]):
        step = math.dist(p, q)
        edges.append({'p': P(p), 'q': P(q), 'len': step, 'n': ((q[1] - p[1]) / step, (q[0] - p[0]) / step), 's': at})
        at += step
    return [P(p) for p in pts], edges, at


def tower(B, building):
    pts, edges, total = ring_of(building)
    count = len(pts)
    wall = []
    for i in range(count):
        n1, n2 = edges[i - 1]['n'], edges[i]['n']
        k = 1.0 + n1[0] * n2[0] + n1[1] * n2[1]
        off = ((n1[0] + n2[0]) / k, (n1[1] + n2[1]) / k) if k > 0.25 else n2
        wall.append((pts[i][0] - off[0], pts[i][1] - off[1]))
    white = (1, 1, 1, 1)

    def at(s):
        s %= total
        e = [e for e in edges if e['s'] <= s][-1]
        k = (s - e['s']) / e['len']
        return (e['p'][0] + (e['q'][0] - e['p'][0]) * k, e['p'][1] + (e['q'][1] - e['p'][1]) * k), e['n']

    for floor in range(FLOORS + 1):
        z = floor * STOREY
        home = 2 <= floor < FLOORS
        if floor:  # the slab: its edge, the balcony floor on top, the soffit below
            for i in range(count):
                j = (i + 1) % count
                B.wall(pts[j], pts[i], z - 0.48, z + 0.06, 0, tint=white)
                B.face([(*pts[i], z - 0.48), (*pts[j], z - 0.48), (*wall[j], z - 0.48), (*wall[i], z - 0.48)], 0, tint=white)
                if floor < FLOORS:
                    B.face([(*pts[j], z), (*pts[i], z), (*wall[i], z), (*wall[j], z)], 0, tint=(0.8, 0.8, 0.8, 1))
        if floor == FLOORS:
            break
        top = z + STOREY - 0.48
        for i in range(count):
            a, b = wall[i], wall[(i + 1) % count]
            step = math.dist(a, b)
            n = edges[i]['n']
            if step < 1.4:
                B.wall(b, a, z, top, 0, tint=white)
                continue
            bays = max(1, round(step / 3.3))
            for k in range(bays):
                p = (a[0] + (b[0] - a[0]) * k / bays, a[1] + (b[1] - a[1]) * k / bays)
                q = (a[0] + (b[0] - a[0]) * (k + 1) / bays, a[1] + (b[1] - a[1]) * (k + 1) / bays)
                B.wall(q, p, z, top, 1, (0, 1), (0, 1), (rng.random(), rng.random(), rng.random(), 1))
            d = unit(b[0] - a[0], b[1] - a[1])
            for k in range(bays + 1):  # a pier between the windows
                c = (a[0] + (b[0] - a[0]) * k / bays, a[1] + (b[1] - a[1]) * k / bays)
                half = 0.11 if home else 0.3
                l, r = (c[0] - d[0] * half, c[1] - d[1] * half), (c[0] + d[0] * half, c[1] + d[1] * half)
                lo, ro = (l[0] + n[0] * 0.14, l[1] + n[1] * 0.14), (r[0] + n[0] * 0.14, r[1] + n[1] * 0.14)
                B.wall(ro, lo, z, top, 0, tint=white)
                B.wall(lo, l, z, top, 0, tint=white)
                B.wall(r, ro, z, top, 0, tint=white)
        if not home:
            continue
        run = 0.0
        for i in range(count):  # the balcony's glass, along the slab's edge
            j = (i + 1) % count
            step = edges[i]['len']
            B.wall(pts[j], pts[i], z + 0.06, z + 1.16, 2, ((run + step) / 1.5, run / 1.5), (0, 1))
            run += step
        for cut in (CUTS_TOP if floor >= FLOORS - 2 else CUTS):  # a fin between one apartment and the next
            p, n = at(cut * total)
            t = (-n[1] * 0.12, n[0] * 0.12)
            a0, a1 = (p[0] - t[0], p[1] - t[1]), (p[0] + t[0], p[1] + t[1])
            b0, b1 = (a0[0] - n[0] * 1.0, a0[1] - n[1] * 1.0), (a1[0] - n[0] * 1.0, a1[1] - n[1] * 1.0)
            B.wall(a0, a1, z, top, 0, tint=white)
            B.wall(b0, a0, z, top, 0, tint=white)
            B.wall(a1, b1, z, top, 0, tint=white)

    # The roof: a deck inside a parapet, and the plant in a louvred box along the middle.
    z = FLOORS * STOREY
    B.flat(pts, z, 4, (0.3, 0.3, 0.3, 1))
    for i in range(count):
        B.wall(wall[(i + 1) % count], wall[i], z, z + 1.2, 0, tint=white)
    long = max(edges, key=lambda e: e['len'])
    d = unit(long['q'][0] - long['p'][0], long['q'][1] - long['p'][1])
    us, vs = [p[0] * d[0] + p[1] * d[1] for p in pts], [-p[0] * d[1] + p[1] * d[0] for p in pts]
    u, v = (min(us) + max(us)) / 2, (min(vs) + max(vs)) / 2
    c = (u * d[0] - v * d[1], u * d[1] + v * d[0])
    angle = math.atan2(d[1], d[0])
    B.box(c, (max(us) - min(us) - 13.0, max(vs) - min(vs) - 6.5), z, z + 4.4, angle, 3, top=4, top_tint=(0.36, 0.36, 0.36, 1))
    B.box((c[0] + d[0] * 9, c[1] + d[1] * 9), (9.0, 4.2), z + 4.4, z + 6.6, angle, 3, top=4, top_tint=(0.4, 0.4, 0.4, 1))
    B.box((c[0] - d[0] * 12, c[1] - d[1] * 12), (0.35, 0.35), z + 4.4, z + 13.0, angle, 0)
    B.box((c[0] - d[0] * 12, c[1] - d[1] * 12), (0.7, 0.7), z + 13.0, z + 13.7, angle, 5)  # the red light at the top of the mast


def towers(M):
    B = Build()
    for b in SITE['buildings']:
        if b['role'] == 'subject':
            tower(B, b)
    B.make('towers', [M['white'], M['glass'], M['rail'], M['plant'], M['roof'], M['tail']])


# ---- Everything beyond the map ------------------------------------------------------------

def beyond(M):
    # A town carried on past the mapped streets: districts of houses and blocks, thinning out.
    far = Build()
    for i in range(-190, 190):
        for j in range(-190, 190):
            x, y = i * 27.0, j * 27.0
            r = math.hypot(x, y)
            if r > 5000 or (-1010 < x < 840 and -730 < y < 760):
                continue
            district = (math.floor(x / 420), math.floor(y / 420))
            dr = random.Random(hash(district) & 0xffff)
            kind, turn, dense = dr.choice('hhhbbf'), dr.random() * 1.57, dr.uniform(0.25, 0.75)
            if noise.noise(Vector((x * 0.0011, y * 0.0011, 9.0))) < -0.08 or rng.random() > dense * (1.15 - r / 5200):
                continue
            ca, sa = math.cos(turn), math.sin(turn)
            c = (x * ca - y * sa, x * sa + y * ca)
            if -1010 < c[0] < 840 and -730 < c[1] < 760:
                continue
            if kind == 'h':
                size, h, roof = (rng.uniform(8, 13), rng.uniform(8, 12)), rng.uniform(4, 8), rng.choice(TILES)
            elif kind == 'b':
                size, h, roof = (rng.uniform(14, 24), rng.uniform(12, 20)), rng.uniform(12, 34), (0.3, 0.3, 0.3)
            else:
                size, h, roof = (rng.uniform(18, 25), rng.uniform(16, 24)), rng.uniform(6, 10), (0.38, 0.38, 0.4)
            wall = rng.choice(WALLS)
            k = rng.uniform(0.6, 0.85)
            foot = land_at(c)
            if foot > 90.0:  # the town stops where the mountain gets steep
                continue
            ring = far.box(c, size, foot - 3.0, foot + h, turn, 0, top=1, tint=(wall[0] * k, wall[1] * k, wall[2] * k, rng.random()), top_tint=(*roof, 1))
            if kind == 'h':
                hip(far, ring, c, foot + h, size[0] * size[1], (*roof, 1.0))
    far.make('far town', [M['wall'], M['far roof'], M['far tile']])

    # The valley floor and the mountains round it, as one sheet.
    land = Build()
    rings = [0.0] + [220.0 * 1.14 ** k for k in range(40)]
    steps = 240

    grid = [[(r * math.sin(2 * math.pi * s / steps), r * math.cos(2 * math.pi * s / steps), height(360.0 * s / steps, r) - 0.2) for s in range(steps)] for r in rings]
    for a in range(1, len(rings) - 1):
        for s in range(steps):
            t = (s + 1) % steps
            land.face([grid[a][s], grid[a][t], grid[a + 1][t], grid[a + 1][s]], 1 if rings[a] > 3200 else 0)
    land.face([grid[1][s] for s in range(steps)], 0)
    land.make('land', [M['land'], M['mountain']], smooth=True)


# ---- Light, camera, pictures --------------------------------------------------------------

def light():
    world = bpy.data.worlds.new('sky')
    world.use_nodes = True
    t = world.node_tree
    back = next(n for n in t.nodes if n.type == 'BACKGROUND')
    back.inputs['Strength'].default_value = arg('--sky', T['sky'], float)
    bpy.context.scene.world = world
    up = t.nodes.new('ShaderNodeSeparateXYZ')
    t.links.new(t.nodes.new('ShaderNodeTexCoord').outputs['Generated'], up.inputs[0])
    if T['sun']:
        sky = t.nodes.new('ShaderNodeTexSky')
        for kind in ('MULTIPLE_SCATTERING', 'NISHITA'):
            try:
                sky.sky_type = kind
                break
            except TypeError:
                pass
        sky.sun_elevation = math.radians(T['sun'][0])
        sky.sun_rotation = math.radians(T['sun'][1])
        sky.sun_size = math.radians(1.4)
        sky.altitude = 250.0
        sky.air_density, sky.aerosol_density = 1.0, 0.9
        # Thin high cloud, drawn out along the horizon, brighter than the blue behind it.
        stretch = t.nodes.new('ShaderNodeMapping')
        stretch.inputs['Scale'].default_value = (2.4, 2.4, 22.0)
        t.links.new(t.nodes.new('ShaderNodeTexCoord').outputs['Generated'], stretch.inputs['Vector'])
        wisp = t.nodes.new('ShaderNodeTexNoise')
        wisp.inputs['Scale'].default_value, wisp.inputs['Detail'].default_value, wisp.inputs['Roughness'].default_value = 1.6, 7.0, 0.62
        t.links.new(stretch.outputs[0], wisp.inputs['Vector'])
        band = t.nodes.new('ShaderNodeMapRange')
        band.interpolation_type = 'SMOOTHSTEP'
        band.inputs[1].default_value, band.inputs[2].default_value, band.inputs[4].default_value = 0.52, 0.8, arg('--cloud', 0.38, float)
        t.links.new(wisp.outputs[0], band.inputs[0])
        cloud = t.nodes.new('ShaderNodeMix')
        cloud.data_type, cloud.blend_type = 'RGBA', 'ADD'
        t.links.new(band.outputs[0], cloud.inputs[0])
        t.links.new(sky.outputs[0], cloud.inputs[6])
        whiten = t.nodes.new('ShaderNodeMix')
        whiten.data_type, whiten.blend_type = 'RGBA', 'MULTIPLY'
        whiten.inputs[0].default_value = 1.0
        t.links.new(sky.outputs[0], whiten.inputs[6])
        whiten.inputs[7].default_value = (1.6, 1.5, 1.4, 1.0)
        t.links.new(whiten.outputs[2], cloud.inputs[7])
        t.links.new(cloud.outputs[2], back.inputs['Color'])
        return
    # Night: a sky that is nearly black overhead and a little lighter over the town, and the moon.
    dark = t.nodes.new('ShaderNodeValToRGB')
    dark.color_ramp.elements[0].position, dark.color_ramp.elements[0].color = 0.5, (0.0046, 0.0064, 0.014, 1.0)
    dark.color_ramp.elements[1].position, dark.color_ramp.elements[1].color = 0.75, (0.0009, 0.0015, 0.004, 1.0)
    t.links.new(up.outputs[2], dark.inputs[0])
    t.links.new(dark.outputs[0], back.inputs['Color'])
    moon = bpy.data.lights.new('moon', 'SUN')
    moon.energy, moon.color, moon.angle = arg('--moon', T['moon'], float) * SHOW, (0.62, 0.74, 1.0), math.radians(1.0)
    ob = bpy.data.objects.new('moon', moon)
    ob.rotation_euler = (math.radians(52.0), 0.0, math.radians(-40.0))
    bpy.context.scene.collection.objects.link(ob)


def render():
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            for dev in prefs.devices:
                dev.use = dev.type == kind
            if any(dev.use for dev in prefs.devices):
                scene.cycles.device = 'GPU'
                break
        except Exception as err:  # no such device here: the next kind, or the processor
            print('no', kind, err)
    c = scene.cycles
    full = max(32, round(SAMPLES * T['samples']))
    c.samples, c.use_adaptive_sampling, c.adaptive_threshold = full, True, 0.02
    c.use_denoising = True
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 6, 3, 4, 12
    c.caustics_reflective = c.caustics_refractive = False
    scene.render.use_persistent_data = True
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = WIDTH, HEIGHT, 100
    scene.render.image_settings.file_format = 'PNG'
    for name, value in (('view_transform', 'AgX'), ('look', arg('--look', 'AgX - Punchy'))):
        try:
            setattr(scene.view_settings, name, value)
        except TypeError as err:
            print('view setting', name, err)
    scene.view_settings.exposure = arg('--exposure', T['exposure'], float)

    pts = [P(p) for b in SITE['buildings'] if b['role'] == 'subject' for p in b['pts'][:-1]]
    cx, cy = (min(p[0] for p in pts) + max(p[0] for p in pts)) / 2, (min(p[1] for p in pts) + max(p[1] for p in pts)) / 2
    cam = bpy.data.cameras.new('camera')
    cam.lens, cam.sensor_width, cam.clip_start, cam.clip_end = LENS, 36.0, 1.0, 60000.0
    eye = bpy.data.objects.new('camera', cam)
    scene.collection.objects.link(eye)
    scene.camera = eye
    os.makedirs(OUT, exist_ok=True)
    aim = Vector((cx, cy, AIM))
    places = [Vector((cx + RADIUS * math.sin(math.radians(360.0 * k / VIEWS)), cy + RADIUS * math.cos(math.radians(360.0 * k / VIEWS)), EYE)) for k in range(VIEWS)]
    # Where each picture is taken from, in the site's own axes (x east, y up, z south), for the page.
    views = [{'file': f'{k:02d}', 'full': k % FULL == 0, 'bearing': 360.0 * k / VIEWS, 'eye': [round(at.x, 2), round(at.z, 2), round(-at.y, 2)], 'aim': [round(aim.x, 2), round(aim.z, 2), round(-aim.y, 2)]} for k, at in enumerate(places)]
    fov = math.degrees(2 * math.atan(18.0 / LENS * HEIGHT / WIDTH))
    small = [round(WIDTH * SMALL), round(HEIGHT * SMALL)]
    json.dump({'size': [WIDTH, HEIGHT], 'small': small, 'fov': round(fov, 4), 'views': views}, open(os.path.join(OUT, 'views.json'), 'w'), indent=1)
    for k, at in enumerate(places):
        if ONLY and k not in ONLY:
            continue
        eye.location = at
        eye.rotation_euler = (aim - at).to_track_quat('-Z', 'Y').to_euler()
        whole = k % FULL == 0
        scene.render.resolution_x, scene.render.resolution_y = (WIDTH, HEIGHT) if whole else small
        c.samples = full if whole else max(32, full // 2)
        scene.render.filepath = os.path.join(OUT, f'{k:02d}.png' if whole else f'{k:02d}-s.png')
        bpy.ops.render.render(write_still=True)
        print('rendered', k, flush=True)


def main():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    M = materials()
    footprints, roads, drives = neighbourhood(M)
    towers(M)
    life(M, footprints, roads, drives)
    lamps(M, footprints)
    beyond(M)
    light()
    if SAVE:
        bpy.ops.wm.save_as_mainfile(filepath=SAVE)
    render()


main()
