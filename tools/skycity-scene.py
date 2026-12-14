"""Runs inside Blender (5.x), started by tools/render-skycity.py. Not for plain Python.

Builds Cevahir Sky City and the neighbourhood round it from data/skycity.json, then renders a
ring of stills round the four towers with Cycles and writes where each picture was taken from, so
the page can lay the apartments over it.

Real (OpenStreetMap, as in the data file): where every building stands, its outline and
height, the streets, the parks. Drawn for the picture: facades, roofs, trees, cars, and all
the land beyond the mapped area, mountains included.

  blender -b --factory-startup --python tools/skycity-scene.py -- --out DIR [--views 48]
      [--only 0,4] [--width 2400] [--height 1500] [--samples 160] [--save scene.blend]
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
VIEWS = arg('--views', 48, int)
ONLY = [int(v) for v in arg('--only', '').split(',') if v]
WIDTH, HEIGHT = arg('--width', 2400, int), arg('--height', 1500, int)
SAMPLES = arg('--samples', 160, int)
SAVE = arg('--save', '')

SITE = json.load(open(os.path.join(ROOT, 'data', 'skycity.json'), encoding='utf-8'))
STOREY, FLOORS = 3.2, 42
CUTS = [0.02, 0.15, 0.265, 0.325, 0.455, 0.6, 0.68, 0.8, 0.87]  # as js/skycity.js
CUTS_TOP = [0.02, 0.237, 0.455, 0.735]

# The camera: on a circle round the four towers, a little above their roofs.
RADIUS, EYE, AIM, LENS = 430.0, 185.0, 64.0, 30.0
SUN_BEARING, SUN_HEIGHT = 238.0, 40.0  # an afternoon in early summer, sun in the south-west
HAZE, HAZE_COLOR, HAZE_LIGHT = 19000.0, (0.5, 0.66, 0.9, 1.0), arg('--haze', 1.4, float)

rng = random.Random(7)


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

    # A neighbour's wall: windows in bays, its colour from the building.
    n = Nodes('city wall')
    u, v = n.uv()
    color, _, _, _, seed = n.tint()
    bu, bv = n.math('DIVIDE', u, 3.1), n.math('DIVIDE', v, 2.95)
    fu, fv = n.math('FRACT', bu), n.math('FRACT', bv)
    r = n.white(n.math('FLOOR', bu), n.math('FLOOR', bv), n.mul(seed, 91.0))
    wide = n.mul(n.math('GREATER_THAN', seed, 0.55), 0.17)
    window = n.mul(n.mul(n.math('GREATER_THAN', fu, n.math('SUBTRACT', 0.2, wide)), n.math('LESS_THAN', fu, n.math('ADD', 0.8, wide))), n.between(fv, 0.3, 0.84))
    glass = n.mix(n.math('GREATER_THAN', r, 0.72), n.mix(r, (0.015, 0.02, 0.028), (0.06, 0.075, 0.09)), (0.5, 0.48, 0.44))
    slab = n.math('SUBTRACT', 1.0, n.mul(n.math('LESS_THAN', fv, 0.07), 0.16))
    wall = n.scale(color, n.mul(slab, n.math('ADD', 0.86, n.mul(n.noise(0.35), 0.26))))
    M['wall'] = n.set(Base_Color=n.mix(window, wall, glass), Roughness=n.math('SUBTRACT', 0.85, n.mul(window, 0.78))).done()

    n = Nodes('flat roof')
    color = n.tint()[0]
    M['roof'] = n.set(Base_Color=n.scale(color, n.math('ADD', 0.78, n.mul(n.noise(0.5, 4.0), 0.4))), Roughness=0.92).done()

    n = Nodes('tile roof')
    color = n.tint()[0]
    M['tile'] = n.set(Base_Color=n.scale(color, n.math('ADD', 0.7, n.mul(n.noise(1.6, 2.0), 0.55))), Roughness=0.8).done()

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
    M['glass'] = n.set(Base_Color=pane, Roughness=n.math('ADD', 0.03, n.mul(frame, 0.35)), IOR=2.1).done()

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
    road = n.scale((0.055, 0.056, 0.06), n.math('ADD', 0.75, n.mul(n.noise(0.25, 5.0), 0.5)))
    M['asphalt'] = n.set(Base_Color=n.mix(n.math('MAXIMUM', dash, n.mul(edge, 0.7)), road, (0.6, 0.6, 0.57)), Roughness=0.82).done()

    n = Nodes('paving')
    color = n.tint()[0]
    brick = n.new('ShaderNodeTexBrick')
    brick.inputs['Scale'].default_value = 0.6
    brick.inputs['Color1'].default_value = (0.86, 0.86, 0.86, 1)
    brick.inputs['Color2'].default_value = (1.0, 1.0, 1.0, 1)
    brick.inputs['Mortar'].default_value = (0.6, 0.6, 0.6, 1)
    brick.inputs['Mortar Size'].default_value = 0.012
    n.t.links.new(n.co(), brick.inputs['Vector'])
    paved = n.new('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
    paved.inputs[0].default_value = 1.0
    n.put(paved.inputs[6], n.scale(color, n.math('ADD', 0.85, n.mul(n.noise(0.12, 4.0), 0.3))))
    n.put(paved.inputs[7], brick.outputs[0])
    M['paving'] = n.set(Base_Color=paved.outputs[2], Roughness=0.8).done()

    n = Nodes('grass')
    M['grass'] = n.set(Base_Color=n.mix(n.noise(0.09, 5.0), (0.045, 0.085, 0.018), (0.13, 0.17, 0.045)), Roughness=0.9).done()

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
    lawn = n.mix(n.noise(0.11, 4.0), (0.04, 0.075, 0.018), (0.085, 0.11, 0.035))
    lawn = n.mix(n.math('SUBTRACT', n.mul(n.noise(0.006, 4.0), 2.6), 0.95, clamp=True), lawn, (0.15, 0.135, 0.07))
    yards = n.mix(n.math('SUBTRACT', n.mul(n.noise(0.028, 5.0), 7.0), 3.9, clamp=True), lawn, (0.16, 0.15, 0.115))
    edge = n.new('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
    n.put(edge.inputs[0], far.outputs['Value'])
    edge.inputs[1].default_value, edge.inputs[2].default_value = 900.0, 1700.0
    M['land'] = n.set(Base_Color=n.scale(n.mix(edge.outputs[0], yards, fields), n.math('ADD', 0.8, n.mul(n.noise(0.004, 6.0), 0.4))), Roughness=0.95).done()

    n = Nodes('mountain')
    height = n.new('ShaderNodeSeparateXYZ')
    n.t.links.new(n.new('ShaderNodeNewGeometry').outputs['Position'], height.inputs[0])
    wooded = n.mix(n.noise(0.0012, 6.0), (0.03, 0.055, 0.02), (0.1, 0.11, 0.045))
    rocky = n.math('MULTIPLY', n.math('GREATER_THAN', n.math('ADD', height.outputs[2], n.mul(n.noise(0.0008, 5.0), 500.0)), 1150.0), 0.7)
    M['mountain'] = n.set(Base_Color=n.mix(rocky, wooded, (0.26, 0.24, 0.2)), Roughness=0.95).done()

    n = Nodes('far town')
    color = n.tint()[0]
    M['far'] = n.set(Base_Color=color, Roughness=0.85).done()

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


def neighbourhood(M):
    city = Build()
    footprints, roads = Hash(60.0), Hash(40.0)
    aprons = []
    for b in SITE['buildings']:
        pts = [P(p) for p in b['pts'][:-1]]
        if area2(pts) < 0:
            pts.reverse()
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        footprints.add(pts, min(xs), min(ys), max(xs), max(ys))
        cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
        if b['role'] == 'subject':  # a forecourt of pale stone round each tower
            aprons.append(([(p[0] + unit(p[0] - cx, p[1] - cy)[0] * 13.0, p[1] + unit(p[0] - cx, p[1] - cy)[1] * 13.0) for p in pts], (0.4, 0.39, 0.36, 1)))
            continue
        h, size = b['h'], abs(area2(pts)) / 2
        grow = 1.0 + rng.uniform(4.0, 9.0) / max(6.0, math.sqrt(size))
        g = rng.uniform(0.16, 0.3)
        aprons.append(([(cx + (p[0] - cx) * grow, cy + (p[1] - cy) * grow) for p in pts], (g, g * 0.98, g * 0.93, 1)))
        seed = rng.random()
        wall = (0.6, 0.6, 0.58) if b['role'] == 'mall' else rng.choice(WALLS)
        k = 0.62 + rng.random() * 0.28
        tint = (wall[0] * k, wall[1] * k, wall[2] * k, seed)
        house = h < 9.5 and size < 330 and len(pts) <= 8 and b['kind'] != 'roof'
        top = h if house else h + 0.7
        run = 0.0
        for a, c in zip(pts, pts[1:] + pts[:1]):
            step = math.dist(a, c)
            city.wall(a, c, 0.0, top, 0, (run, run + step), tint=tint)
            run += step
        if house:
            eave = [(cx + (p[0] - cx) * 1.08, cy + (p[1] - cy) * 1.08) for p in pts]
            ridge = [(cx + (p[0] - cx) * 0.22, cy + (p[1] - cy) * 0.22) for p in pts]
            rise = min(3.4, 1.2 + math.sqrt(size) * 0.13)
            tile = (*rng.choice(TILES), 1.0)
            for i in range(len(pts)):
                j = (i + 1) % len(pts)
                city.face([(*eave[i], h - 0.15), (*eave[j], h - 0.15), (*ridge[j], h + rise), (*ridge[i], h + rise)], 2, tint=tile)
            city.flat(ridge, h + rise, 2, tile)
        else:
            g = 0.2 + rng.random() * 0.22
            roof = (g, g, g * 0.97, 1.0)
            city.flat(pts, h, 1, roof)
            # What stands on a flat roof: a stair head, a few boxes of plant.
            if size > 260:
                for _ in range(1 + int(size // 700)):
                    c = (sum(xs) / len(xs) + (rng.random() - 0.5) * (max(xs) - min(xs)) * 0.5, sum(ys) / len(ys) + (rng.random() - 0.5) * (max(ys) - min(ys)) * 0.5)
                    if inside(c, pts):
                        city.box(c, (2.5 + rng.random() * 4, 2.5 + rng.random() * 3), h, h + 1.6 + rng.random() * 1.6, rng.random() * 3.14, 1, tint=(g * 1.25, g * 1.25, g * 1.25, 1))
    city.make('city', [M['wall'], M['roof'], M['tile']])
    yards = Build()
    for pts in aprons:
        yards.flat(pts[0], 0.02, 0, pts[1])
    yards.make('yards', [M['paving']])

    # The ground: streets with their pavements, footpaths, parks, the towers' own plot.
    ground = Build()
    drives = []
    g = SITE['grounds']
    ground.flat([P(p) for p in g['plot'][:-1]], 0.03, 1, (0.36, 0.35, 0.32, 1))
    for poly in SITE['greens'] + g['lawns']:
        ground.flat([P(p) for p in poly[:-1]], 0.05, 2)
    for lot in g['parking']:
        ground.flat([P(p) for p in lot['pts'][:-1]], 0.06, 0, (0, 0, 0, 1))
    for i, road in enumerate(SITE['roads']):
        pts, w = [P(p) for p in road['pts']], road_width(road)
        for a, b in zip(pts, pts[1:]):
            roads.add((a, b, w / 2), min(a[0], b[0]) - w, min(a[1], b[1]) - w, max(a[0], b[0]) + w, max(a[1], b[1]) + w)
        if road['kind'] == 'street':
            ground.ribbon(pts, w + 5.0, 0.07, 1, (0.3, 0.295, 0.28, 1))
        lined = 1.0 if road['kind'] == 'street' and w > 6.5 else 0.0
        ground.ribbon(pts, w, 0.1 + i * 0.0003, 0, (lined, 0.075 / w, 0, 1))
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
            ground.ribbon([c, best], 4.4, 0.045, 0, (0, 0, 0, 1))
    for path in g['paths']:
        pts = [P(p) for p in path['pts']]
        if path['kind'] == 'foot':
            ground.ribbon(pts, path['w'], 0.08, 1, (0.33, 0.32, 0.29, 1))
        elif path['kind'] == 'drive':
            ground.ribbon(pts, path['w'], 0.085, 0, (0, 0, 0, 1))
    ground.make('ground', [M['asphalt'], M['paving'], M['grass']])
    return footprints, roads, drives


def in_building(p, footprints):
    return any(inside(p, poly) for poly in footprints.near(p))


def on_road(p, roads, margin=0.0):
    return any(seg_dist(p, a, b) < half + margin for a, b, half in roads.near(p, margin + 12))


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


def car_mesh(M):
    b = Build()
    b.box((0, 0), (4.3, 1.78), 0.28, 0.88, 0.0, 0)
    low = [(-1.35, -0.85), (1.0, -0.85), (1.0, 0.85), (-1.35, 0.85)]
    high = [(-0.95, -0.72), (0.45, -0.72), (0.45, 0.72), (-0.95, 0.72)]
    for i in range(4):
        j = (i + 1) % 4
        b.face([(*low[i], 0.88), (*low[j], 0.88), (*high[j], 1.42), (*high[i], 1.42)], 1)
    b.flat(high, 1.42, 0)
    for x in (-1.35, 1.35):
        for y in (-0.82, 0.82):
            b.box((x, y), (0.66, 0.24), 0.0, 0.66, 0.0, 1)
    return b.make('car', [M['paint'], M['dark']]).data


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
            place(rng.choices(kinds, weights)[0], (p[0], p[1], 0.0), rng.random() * 6.28, rng.uniform(1.0, 1.7), 'tree')
            count += 1
    print('trees', count)

    # Cars: on the move along the streets, standing in the car parks and beside the lanes.
    car = car_mesh(M)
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
                    place(car, (p[0] + d[1] * side, p[1] - d[0] * side, 0.1), heading, 1.0, 'car')
                    cars += 1
        else:
            side = rng.choice((-1, 1))
            for p, d in along(pts, lambda: rng.choice((5.4, 5.4, 5.4, 10.8, 16.2)), rng.uniform(4, 12)):
                q = (p[0] - d[1] * side * (w / 2 + 1.2), p[1] + d[0] * side * (w / 2 + 1.2))
                if rng.random() < 0.6 and not in_building(q, footprints) and not on_road(q, roads, -0.2):
                    place(car, (*q, 0.06), math.atan2(d[1], d[0]) + rng.choice((0, math.pi)), 1.0, 'car')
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
                if rng.random() < 0.72 and inside(p, pts):
                    place(car, (*p, 0.06), math.atan2(d[1], d[0]) + math.pi / 2 + (math.pi if row % 2 else 0), 1.0, 'car')
                    cars += 1
                u += 2.65
            v += 5.2 if row % 2 == 0 else 11.5
            row += 1
    print('cars', cars)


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


def towers(M):
    B = Build()
    for b in SITE['buildings']:
        if b['role'] == 'subject':
            tower(B, b)
    B.make('towers', [M['white'], M['glass'], M['rail'], M['plant'], M['roof']])


# ---- Everything beyond the map ------------------------------------------------------------

RIDGES = [  # bearing from north, how far, how high above the town, how wide (degrees), how deep
    (252.0, 6800.0, 830.0, 34.0, 2700.0),   # Vodno
    (352.0, 17500.0, 1300.0, 50.0, 6500.0),  # Skopska Crna Gora
    (300.0, 27000.0, 1500.0, 26.0, 7000.0),
    (100.0, 21000.0, 520.0, 42.0, 6500.0),
    (172.0, 23000.0, 950.0, 40.0, 7500.0),
]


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
            far.box(c, size, 0.0, h, turn, 0, tint=(wall[0] * k, wall[1] * k, wall[2] * k, 1), top_tint=(*roof, 1))
    far.make('far town', [M['far']])

    # The valley floor and the mountains round it, as one sheet.
    land = Build()
    rings = [0.0] + [220.0 * 1.14 ** k for k in range(40)]
    steps = 240

    def height(bearing, r):
        h = 0.0
        for b, far_, high, wide, deep in RIDGES:
            turn = (bearing - b + 180.0) % 360.0 - 180.0
            h += high * math.exp(-(turn / wide) ** 2) * math.exp(-((r - far_) / deep) ** 2)
        x, y = r * math.sin(math.radians(bearing)), r * math.cos(math.radians(bearing))
        rough = noise.fractal(Vector((x * 0.00018, y * 0.00018, 1.0)), 1.0, 2.0, 5)
        return max(0.0, h * (0.8 + 0.55 * rough) + max(0.0, r - 9000.0) * 0.012 * (1 + rough)) - 0.2

    grid = [[(r * math.sin(2 * math.pi * s / steps), r * math.cos(2 * math.pi * s / steps), height(360.0 * s / steps, r)) for s in range(steps)] for r in rings]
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
    sky = t.nodes.new('ShaderNodeTexSky')
    for kind in ('MULTIPLE_SCATTERING', 'NISHITA'):
        try:
            sky.sky_type = kind
            break
        except TypeError:
            pass
    sky.sun_elevation = math.radians(SUN_HEIGHT)
    sky.sun_rotation = math.radians(SUN_BEARING)
    sky.sun_size = math.radians(1.4)
    sky.altitude = 250.0
    sky.air_density, sky.aerosol_density = 1.0, 0.9
    back = next(n for n in t.nodes if n.type == 'BACKGROUND')
    t.links.new(sky.outputs[0], back.inputs['Color'])
    back.inputs['Strength'].default_value = arg('--sky', 0.06, float)
    bpy.context.scene.world = world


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
    c.samples, c.use_adaptive_sampling, c.adaptive_threshold = SAMPLES, True, 0.02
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
    scene.view_settings.exposure = arg('--exposure', 0.55, float)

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
    views = [{'file': f'{k:02d}', 'bearing': 360.0 * k / VIEWS, 'eye': [round(at.x, 2), round(at.z, 2), round(-at.y, 2)], 'aim': [round(aim.x, 2), round(aim.z, 2), round(-aim.y, 2)]} for k, at in enumerate(places)]
    fov = math.degrees(2 * math.atan(18.0 / LENS * HEIGHT / WIDTH))
    json.dump({'size': [WIDTH, HEIGHT], 'fov': round(fov, 4), 'views': views}, open(os.path.join(OUT, 'views.json'), 'w'), indent=1)
    for k, at in enumerate(places):
        if ONLY and k not in ONLY:
            continue
        eye.location = at
        eye.rotation_euler = (aim - at).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(OUT, f'{k:02d}.png')
        bpy.ops.render.render(write_still=True)
        print('rendered', k, flush=True)


def main():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    M = materials()
    footprints, roads, drives = neighbourhood(M)
    towers(M)
    life(M, footprints, roads, drives)
    beyond(M)
    light()
    if SAVE:
        bpy.ops.wm.save_as_mainfile(filepath=SAVE)
    render()


main()
