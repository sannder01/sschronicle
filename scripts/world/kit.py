"""Building blocks for the rooms of the world: materials from CC0 scans and shapes made by code.

Runs inside Blender (4.5 LTS): blender -b -P scripts/world/diary_room.py -- <command>
Source scans are not in the repository; scripts/world/README.md lists where they come from.
"""
import bpy, bmesh, math, os, random
from mathutils import Vector, Matrix, noise

ASSETS = os.environ.get('WORLD_ASSETS', '/tmp/world/assets')
OUT = os.environ.get('WORLD_OUT', '/tmp/world/out')
RND = random.Random(7)


# ---------------------------------------------------------------- scene
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.unit_settings.system = 'METRIC'
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    s.cycles.max_bounces = 8
    s.cycles.diffuse_bounces = 4
    s.cycles.glossy_bounces = 4
    s.cycles.transmission_bounces = 6
    s.cycles.transparent_max_bounces = 12
    s.cycles.caustics_reflective = False
    s.cycles.caustics_refractive = False
    s.cycles.sample_clamp_indirect = 6
    s.cycles.blur_glossy = 0.6
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.02
    s.render.use_persistent_data = True
    return s


def collection(name):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


CURRENT = ['room']


def into(name):
    CURRENT[0] = name
    collection(name)


def add(name, mesh):
    o = bpy.data.objects.new(name, mesh)
    collection(CURRENT[0]).objects.link(o)
    return o


def from_bm(name, bm, smooth=True, mat=None):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.shade_smooth()
    o = add(name, me)
    if mat:
        me.materials.append(mat)
    return o


def at(o, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    o.location = loc
    o.rotation_euler = [math.radians(a) for a in rot]
    o.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    return o


# ---------------------------------------------------------------- materials
IMG = {}


def image(path, data=False, limit=None):
    key = (path, data, limit)
    if key in IMG:
        return IMG[key]
    im = bpy.data.images.load(path, check_existing=False)
    im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    if limit and max(im.size) > limit:
        k = limit / max(im.size)
        im.scale(int(im.size[0] * k), int(im.size[1] * k))
    IMG[key] = im
    return im


def tex_file(tex, kind):
    base = f'{ASSETS}/tex/{tex}'
    names = {
        'col': ('diffuse', 'diff', 'col1', 'col_1', 'col_01', 'coll1'),
        'rough': ('rough',),
        'nor': ('nor_gl',),
        'disp': ('displacement', 'disp'),
        'ao': ('ao',),
        'metal': ('metal',),
    }[kind]
    for n in names:
        for e in ('jpg', 'png', 'exr'):
            p = f'{base}/{n}.{e}'
            if os.path.exists(p):
                return p
    return None


class Nodes:
    """A thin helper to write node trees as code."""

    def __init__(self, mat):
        self.t = mat.node_tree
        self.x = 0

    def new(self, kind, **kw):
        n = self.t.nodes.new(kind)
        for k, v in kw.items():
            if k.startswith('in_'):
                key = k[3:]
                key = int(key) if key.isdigit() else key.replace('_', ' ')
                n.inputs[key].default_value = v
            else:
                setattr(n, k, v)
        return n

    def link(self, a, b):
        self.t.links.new(a, b)

    def val(self, socket, v):
        if hasattr(v, 'node'):
            self.link(v, socket)
        else:
            socket.default_value = v

    def math(self, op, a, b=0.0, c=None, clamp=False):
        n = self.new('ShaderNodeMath', operation=op, use_clamp=clamp)
        self.val(n.inputs[0], a)
        self.val(n.inputs[1], b)
        if c is not None:
            self.val(n.inputs[2], c)
        return n.outputs[0]

    def mix(self, f, a, b, blend='MIX'):
        n = self.new('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        self.val(n.inputs[0], f)
        self.val(n.inputs[6], a)
        self.val(n.inputs[7], b)
        return n.outputs[2]

    def ramp(self, f, stops, interp='LINEAR'):
        n = self.new('ShaderNodeValToRGB')
        r = n.color_ramp
        r.interpolation = interp
        while len(r.elements) < len(stops):
            r.elements.new(0.5)
        for e, (p, c) in zip(r.elements, stops):
            e.position = p
            e.color = c if len(c) == 4 else (*c, 1)
        self.val(n.inputs[0], f)
        return n.outputs[0]

    def noise(self, vec, scale, detail=6, rough=0.55, dist=0.0):
        n = self.new('ShaderNodeTexNoise', in_Scale=scale, in_Detail=detail, in_Roughness=rough, in_Distortion=dist)
        if vec is not None:
            self.link(vec, n.inputs['Vector'])
        return n.outputs[0]

    def coord(self, kind='UV'):
        return self.new('ShaderNodeTexCoord').outputs[kind]

    def mapping(self, vec, scale=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0)):
        n = self.new('ShaderNodeMapping')
        self.link(vec, n.inputs['Vector'])
        n.inputs['Scale'].default_value = scale if hasattr(scale, '__len__') else (scale,) * 3
        self.val(n.inputs['Location'], loc)
        n.inputs['Rotation'].default_value = rot
        return n.outputs[0]

    def img(self, path, vec, data=False, limit=None, box=False):
        n = self.new('ShaderNodeTexImage')
        n.image = image(path, data, limit)
        if box:
            n.projection = 'BOX'
            n.projection_blend = 0.25
        self.link(vec, n.inputs[0])
        return n.outputs[0]

    def hsv(self, col, h=0.5, s=1.0, v=1.0):
        n = self.new('ShaderNodeHueSaturation')
        self.val(n.inputs['Hue'], h)
        self.val(n.inputs['Saturation'], s)
        self.val(n.inputs['Value'], v)
        self.link(col, n.inputs['Color'])
        return n.outputs[0]


def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = Nodes(m)
    return m, n, m.node_tree.nodes['Principled BSDF']


def scan(name, tex, tint=None, h=0.5, s=1.0, v=1.0, rough=1.0, rough_add=0.0, bump=1.0, limit=2048,
         space='UV', tile=1.0, dirt=0.35, random_uv=False, spec=0.5, extra=None):
    """A scanned surface. UVs are in metres; tile is the size of one repeat in metres."""
    m, n, b = material(name)
    vec = n.coord('UV' if space == 'UV' else 'Object')
    loc = (0, 0, 0)
    if random_uv:
        r = n.new('ShaderNodeObjectInfo').outputs['Random']
        cx = n.new('ShaderNodeCombineXYZ')
        n.link(n.math('MULTIPLY', r, 7.31), cx.inputs[0])
        n.link(n.math('MULTIPLY', r, 13.7), cx.inputs[1])
        n.link(n.math('MULTIPLY', r, 5.1), cx.inputs[2])
        loc = cx.outputs[0]
    vec = n.mapping(vec, 1.0 / tile, loc)
    box = space != 'UV'
    col = n.img(tex_file(tex, 'col'), vec, limit=limit, box=box)
    col = n.hsv(col, h, s, v)
    if tint:
        col = n.mix(tint[3] if len(tint) > 3 else 1.0, col, (*tint[:3], 1), 'MULTIPLY')
    if dirt:
        d = n.ramp(n.noise(n.coord('Object'), 1.7, 8, 0.65), [(0.32, (1 - dirt,) * 3), (0.68, (1.0,) * 3)])
        col = n.mix(1.0, col, d, 'MULTIPLY')
    p = tex_file(tex, 'rough')
    if p:
        r = n.img(p, vec, True, limit, box)
        r = n.math('ADD', n.math('MULTIPLY', r, rough), rough_add, clamp=True)
        n.link(r, b.inputs['Roughness'])
    else:
        b.inputs['Roughness'].default_value = 0.6 * rough + rough_add
    p = tex_file(tex, 'nor')
    if p and bump:
        nm = n.new('ShaderNodeNormalMap', in_Strength=bump)
        n.link(n.img(p, vec, True, limit, box), nm.inputs['Color'])
        n.link(nm.outputs[0], b.inputs['Normal'])
    p = tex_file(tex, 'metal')
    if p:
        n.link(n.img(p, vec, True, limit, box), b.inputs['Metallic'])
    b.inputs['Specular IOR Level'].default_value = spec
    if extra:
        col = extra(n, b, col) or col
    n.link(col, b.inputs['Base Color'])
    return m


def plain(name, col, rough=0.5, metal=0.0, bump=0.0, bump_scale=60, var=0.15, sss=0.0, sss_col=None, sheen=0.0,
          emit=None, emit_strength=0.0, coat=0.0):
    m, n, b = material(name)
    o = n.coord('Object')
    nz = n.noise(o, 9, 8, 0.65)
    c = n.mix(1.0, (*col, 1), n.ramp(nz, [(0.3, (1 - var,) * 3), (0.7, (1.0,) * 3)]), 'MULTIPLY')
    n.link(c, b.inputs['Base Color'])
    n.link(n.math('ADD', n.math('MULTIPLY', nz, 0.25), rough - 0.12, clamp=True), b.inputs['Roughness'])
    b.inputs['Metallic'].default_value = metal
    if bump:
        bp = n.new('ShaderNodeBump', in_Strength=bump, in_Distance=0.002)
        n.link(n.noise(o, bump_scale, 6, 0.6), bp.inputs['Height'])
        n.link(bp.outputs[0], b.inputs['Normal'])
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = sss_col or (0.02, 0.008, 0.003)
        b.inputs['Subsurface Scale'].default_value = 1.0
    if sheen:
        b.inputs['Sheen Weight'].default_value = sheen
    if coat:
        b.inputs['Coat Weight'].default_value = coat
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    return m


def emitter(name, col, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    e = t.nodes.new('ShaderNodeEmission')
    e.inputs[0].default_value = (*col, 1)
    e.inputs[1].default_value = strength
    o = t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(e.outputs[0], o.inputs[0])
    return m


def brass(name='brass', dark=0.55, rough=0.3):
    """Old brass: polished where hands touch it, brown in the hollows."""
    m, n, b = material(name)
    o = n.coord('Object')
    g = n.new('ShaderNodeNewGeometry').outputs['Pointiness']
    a = n.noise(o, 14, 9, 0.7)
    k = n.ramp(n.math('ADD', n.math('MULTIPLY', g, 1.4), n.math('MULTIPLY', a, 0.6)), [(0.86, (0, 0, 0)), (1.08, (1, 1, 1))])
    n.link(n.mix(k, (0.16 * dark, 0.09 * dark, 0.035 * dark, 1), (0.78, 0.5, 0.2, 1)), b.inputs['Base Color'])
    b.inputs['Metallic'].default_value = 1.0
    n.link(n.math('ADD', n.math('MULTIPLY', n.math('SUBTRACT', 1.0, k), 0.35), rough), b.inputs['Roughness'])
    bp = n.new('ShaderNodeBump', in_Strength=0.12, in_Distance=0.001)
    n.link(n.noise(o, 120, 5, 0.7), bp.inputs['Height'])
    n.link(bp.outputs[0], b.inputs['Normal'])
    return m


def iron(name='iron', rough=0.55):
    m, n, b = material(name)
    o = n.coord('Object')
    a = n.noise(o, 22, 10, 0.7)
    n.link(n.ramp(a, [(0.35, (0.012, 0.011, 0.01)), (0.6, (0.045, 0.04, 0.036)), (0.78, (0.09, 0.05, 0.028))]), b.inputs['Base Color'])
    b.inputs['Metallic'].default_value = 0.85
    n.link(n.math('ADD', n.math('MULTIPLY', a, 0.4), rough - 0.2), b.inputs['Roughness'])
    bp = n.new('ShaderNodeBump', in_Strength=0.45, in_Distance=0.003)
    n.link(n.noise(o, 35, 8, 0.65), bp.inputs['Height'])
    n.link(bp.outputs[0], b.inputs['Normal'])
    return m


def wax(name='wax', col=(0.86, 0.74, 0.52)):
    m, n, b = material(name)
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = 0.42
    b.inputs['Subsurface Weight'].default_value = 1.0
    b.inputs['Subsurface Radius'].default_value = (0.022, 0.009, 0.0035)
    b.inputs['Subsurface Scale'].default_value = 1.0
    bp = n.new('ShaderNodeBump', in_Strength=0.2, in_Distance=0.002)
    n.link(n.noise(n.coord('Object'), 40, 4, 0.5), bp.inputs['Height'])
    n.link(bp.outputs[0], b.inputs['Normal'])
    return m


# ---------------------------------------------------------------- shapes
def uv_box(o, along='x', offset=None, scale=1.0):
    """UVs in metres, the grain of the wood (texture U) runs along the given local axis."""
    me = o.data
    uv = me.uv_layers.new(name='UVMap') if not me.uv_layers else me.uv_layers[0]
    ox, oy = offset if offset else (RND.random() * 7, RND.random() * 7)
    g = 'xyz'.index(along)
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        rest = [i for i in range(3) if i != ax]
        if g in rest:
            u, v = g, [i for i in rest if i != g][0]
        else:
            u, v = rest
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (c[u] * scale + ox, c[v] * scale + oy + ax * 1.37)
    return o


def box(name, size, bevel=0.01, segs=3, cut=None, mat=None, rough=0.0, freq=3.0, along='x', seed=None, uv=True, smooth=True):
    """A box with worn edges. cut is the distance between cuts (metres), rough is how far noise moves it."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=min(bevel, min(size) * 0.45), segments=segs, profile=0.6, affect='EDGES')
    if cut:
        for ax in range(3):
            k = int(size[ax] / cut)
            for i in range(1, k):
                p = -size[ax] / 2 + size[ax] * i / k
                no = [0, 0, 0]
                no[ax] = 1
                co = [0, 0, 0]
                co[ax] = p
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    if rough:
        s = RND.random() * 100 if seed is None else seed
        for v in bm.verts:
            q = v.co * freq + Vector((s, s * 1.7, s * 0.3))
            d = noise.fractal(q, 0.8, 2.1, 4) * rough
            v.co += (v.co.normalized() * 0.4 + v.normal * 0.6) * d
    o = from_bm(name, bm, smooth, mat)
    if uv:
        uv_box(o, along)
    return o


def grid(name, w, h, step, mat=None, uv_scale=1.0, plane='xz'):
    """A dense sheet with UVs in metres, standing (xz) or lying (xy)."""
    nx, ny = max(1, int(w / step)), max(1, int(h / step))
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    vs = []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y = w * i / nx - w / 2, h * j / ny
            vs.append(bm.verts.new((x, 0, y) if plane == 'xz' else (x, y - h / 2, 0)))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            f = bm.faces.new((vs[a], vs[a + 1], vs[a + nx + 2], vs[a + nx + 1]))
            for l in f.loops:
                c = l.vert.co
                l[uvl].uv = ((c.x + w / 2) * uv_scale, (c.z if plane == 'xz' else c.y + h / 2) * uv_scale)
    return from_bm(name, bm, True, mat)


def displace(o, tex, depth, tile, limit=2048, mid=0.5):
    """Real relief from the scan's height map (the mesh must be dense)."""
    me = o.data
    im = image(tex_file(tex, 'disp'), True, 1024)
    w, h = im.size
    px = list(im.pixels)
    ch = im.channels
    uv = me.uv_layers[0].data
    acc = {}
    for l in me.loops:
        if l.vertex_index in acc:
            continue
        u, v = uv[l.index].uv
        x, y = (u / tile % 1) * w, (v / tile % 1) * h
        x0, y0 = int(x) % w, int(y) % h
        x1, y1 = (x0 + 1) % w, (y0 + 1) % h
        fx, fy = x - int(x), y - int(y)
        g = lambda a, b: px[(b * w + a) * ch]
        acc[l.vertex_index] = (g(x0, y0) * (1 - fx) + g(x1, y0) * fx) * (1 - fy) + (g(x0, y1) * (1 - fx) + g(x1, y1) * fx) * fy
    ns = [v.normal.copy() for v in me.vertices]
    for i, d in acc.items():
        me.vertices[i].co += ns[i] * (d - mid) * depth
    me.update()
    return o


def lathe(name, profile, segs=48, mat=None, uv=True):
    """profile: list of (radius, z)."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((a[i], a[j], b[j], b[i]))
    for ring, flip in ((rings[0], True), (rings[-1], False)):
        if profile[0 if flip else -1][0] > 1e-5:
            bm.faces.new(ring[::-1] if flip else ring)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = from_bm(name, bm, True, mat)
    if uv:
        uv_box(o, 'z')
    return o


def tube(name, pts, radius, mat=None, segs=10, taper=None):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = max(1, segs // 4)
    cu.resolution_u = 8
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(pts) - 1)
    for i, (bp, p) in enumerate(zip(sp.bezier_points, pts)):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
        bp.radius = taper(i / (len(pts) - 1)) if taper else 1.0
    cu.use_fill_caps = True
    o = bpy.data.objects.new(name, cu)
    collection(CURRENT[0]).objects.link(o)
    if mat:
        cu.materials.append(mat)
    return to_mesh(o)


def to_mesh(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    n = bpy.data.objects.new(o.name, me)
    n.matrix_world = o.matrix_world
    for c in o.users_collection:
        c.objects.link(n)
    name = o.name
    bpy.data.objects.remove(o)
    n.name = name
    me.shade_smooth()
    return n


# ---------------------------------------------------------------- scanned models
LOADED = {}


def model(name, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0, only=None, skip=(), tag=None):
    """Puts a scanned model into the room. Returns the list of its parts."""
    if name not in LOADED:
        path = f'{ASSETS}/models/{name}/{name}.blend'
        with bpy.data.libraries.load(path) as (a, b):
            b.objects = a.objects
        obs = [o for o in b.objects if o and o.type == 'MESH' and not o.name.startswith('wdg')]
        for o in obs:
            o.animation_data_clear()
            for md in [x for x in o.modifiers if x.type == 'ARMATURE']:
                o.modifiers.remove(md)
        par = {o: o.matrix_world.copy() for o in obs}
        LOADED[name] = par
    m = Matrix.LocRotScale(Vector(loc), None, None) @ rot_m(rot) @ Matrix.Scale(scale, 4)
    res = []
    for o in LOADED[name]:
        if only and not any(k in o.name for k in only):
            continue
        if any(k in o.name for k in skip):
            continue
        c = o.copy()
        c.parent = None
        collection(CURRENT[0]).objects.link(c)
        base = world_of(o)
        c.matrix_world = m @ base
        c['src'] = name
        if tag:
            c['tag'] = tag
        res.append(c)
    return res


def world_of(o):
    m = o.matrix_basis.copy()
    p = o.parent
    pi = o.matrix_parent_inverse
    while p:
        m = p.matrix_basis @ pi @ m
        pi = p.matrix_parent_inverse
        p = p.parent
    return m


def rot_m(rot):
    from mathutils import Euler
    return Euler([math.radians(a) for a in rot], 'XYZ').to_matrix().to_4x4()


# ---------------------------------------------------------------- masonry
def stones(name, w, h, d, mat, course=(0.14, 0.24), length=(0.18, 0.46), gap=0.008, cut=0.03, rough=0.012, skip=None, seed=1, bevel=0.018, chips=1.0):
    """A wall face of separate hewn stones, standing on z=0, centred on x, front at y=0 (towards -y)."""
    r = random.Random(seed)
    res = []
    z = 0.0
    while z < h - 0.03:
        ch = min(r.uniform(*course), h - z)
        if h - z - ch < course[0] * 0.6:
            ch = h - z
        x = -w / 2 - r.uniform(0, length[0])
        while x < w / 2 - 0.01:
            L = r.uniform(*length)
            x0, x1 = max(x, -w / 2), min(x + L, w / 2)
            if w / 2 - x1 < length[0] * 0.5:
                x1 = w / 2
            if x1 - x0 > 0.03 and not (skip and skip((x0 + x1) / 2, z + ch / 2, x1 - x0, ch)):
                sd = d + r.uniform(-0.012, 0.02)
                b = box(f'{name}_{len(res)}', (x1 - x0 - gap, sd, ch - gap), bevel * r.uniform(0.7, 1.3), 2, cut, mat, rough * r.uniform(0.7, 1.4) * chips, 5.5, 'x', r.random() * 99)
                b.location = ((x0 + x1) / 2, sd / 2 - (sd - d), z + ch / 2)
                b.rotation_euler = (r.uniform(-0.012, 0.012), r.uniform(-0.006, 0.006), r.uniform(-0.012, 0.012))
                res.append(b)
            if x1 >= w / 2:
                break
            x += L
        z += ch
    return res


def parent_all(objs, name, loc=(0, 0, 0), rot=(0, 0, 0)):
    m = Matrix.LocRotScale(Vector(loc), None, None) @ rot_m(rot)
    for o in objs:
        o.matrix_basis = m @ o.matrix_basis
    return objs


def join(objs, name):
    """One object out of many, to keep the scene light."""
    objs = [o for o in objs if o.type == 'MESH']
    bm = bmesh.new()
    mats = []
    for o in objs:
        me = o.data.copy()
        me.transform(o.matrix_basis)
        idx = []
        for m in o.data.materials:
            if m not in mats:
                mats.append(m)
            idx.append(mats.index(m))
        for p in me.polygons:
            p.material_index = idx[p.material_index] if idx else 0
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    res = from_bm(name, bm, True)
    for m in mats:
        res.data.materials.append(m)
    col = objs[0].users_collection
    for o in objs:
        bpy.data.objects.remove(o)
    return res


# ---------------------------------------------------------------- old books
def leather(name, tex='fabric_leather_02', base=(0.35, 0.16, 0.07), limit=1024):
    """Tooled leather whose shade differs from book to book."""
    m, n, b = material(name)
    uv = n.mapping(n.coord('UV'), 5.0)
    r = n.new('ShaderNodeObjectInfo').outputs['Random']
    col = n.img(tex_file(tex, 'col'), uv, limit=limit)
    bw = n.new('ShaderNodeRGBToBW')
    n.link(col, bw.inputs[0])
    lum = n.ramp(bw.outputs[0], [(0.1, (0.25,) * 3), (0.5, (1.15,) * 3)])
    hue = n.ramp(r, [(0.0, (0.24, 0.085, 0.035)), (0.16, (0.32, 0.17, 0.07)), (0.3, (0.12, 0.03, 0.02)), (0.44, (0.05, 0.07, 0.04)),
                     (0.56, (0.42, 0.27, 0.13)), (0.68, (0.035, 0.045, 0.075)), (0.8, (0.2, 0.05, 0.03)), (0.92, (0.07, 0.045, 0.03))], 'CONSTANT')
    c = n.mix(1.0, lum, hue, 'MULTIPLY')
    g = n.new('ShaderNodeNewGeometry').outputs['Pointiness']
    wear = n.math('ADD', n.math('MULTIPLY', g, 1.6), n.math('MULTIPLY', n.noise(n.coord('Object'), 30, 8, 0.7), 0.5))
    wear = n.ramp(wear, [(1.0, (0, 0, 0)), (1.22, (1, 1, 1))])
    c = n.mix(n.math('MULTIPLY', wear, 0.75), c, (0.42, 0.26, 0.13, 1))
    n.link(c, b.inputs['Base Color'])
    n.link(n.math('ADD', n.math('MULTIPLY', n.img(tex_file(tex, 'rough'), uv, True, limit), 0.8), 0.05), b.inputs['Roughness'])
    nm = n.new('ShaderNodeNormalMap', in_Strength=0.9)
    n.link(n.img(tex_file(tex, 'nor'), uv, True, limit), nm.inputs['Color'])
    n.link(nm.outputs[0], b.inputs['Normal'])
    return m


def page_edge(name='page_edge', col=(0.62, 0.49, 0.31)):
    """The cut side of a block of old pages: hundreds of thin lines, darker towards the outside."""
    m, n, b = material(name)
    o = n.coord('Object')
    sep = n.new('ShaderNodeSeparateXYZ')
    n.link(o, sep.inputs[0])
    w = n.new('ShaderNodeTexNoise', in_Scale=1.0, in_Detail=5.0, in_Roughness=0.75)
    mp = n.mapping(o, (900, 6, 6))
    n.link(mp, w.inputs['Vector'])
    lines = n.ramp(w.outputs[0], [(0.33, (0.42,) * 3), (0.62, (1.05,) * 3)])
    c = n.mix(1.0, (*col, 1), lines, 'MULTIPLY')
    c = n.mix(1.0, c, n.ramp(n.noise(o, 11, 6), [(0.3, (0.55, 0.46, 0.36)), (0.7, (1, 1, 1))]), 'MULTIPLY')
    n.link(c, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.85
    bp = n.new('ShaderNodeBump', in_Strength=0.6, in_Distance=0.0012)
    n.link(w.outputs[0], bp.inputs['Height'])
    n.link(bp.outputs[0], b.inputs['Normal'])
    return m


BOOK_MATS = {}


def book_mats():
    if not BOOK_MATS:
        BOOK_MATS['l'] = [leather('book_a', 'fabric_leather_02'), leather('book_b', 'brown_leather'), leather('book_c', 'fabric_leather_01')]
        BOOK_MATS['p'] = [page_edge('pages_a'), page_edge('pages_b', (0.5, 0.38, 0.23)), page_edge('pages_c', (0.68, 0.57, 0.4))]
        m, n, b = material('gold_leaf')
        k = n.ramp(n.noise(n.coord('Object'), 160, 6, 0.7), [(0.42, (0, 0, 0)), (0.56, (1, 1, 1))])
        n.link(n.mix(k, (0.12, 0.06, 0.025, 1), (0.83, 0.55, 0.2, 1)), b.inputs['Base Color'])
        n.link(k, b.inputs['Metallic'])
        b.inputs['Roughness'].default_value = 0.38
        BOOK_MATS['g'] = m
    return BOOK_MATS


def old_book(name, w, h, t, r=None, mat=None, bands=None, gold=None):
    """A closed book lying flat: width along x (spine at x=0), height along y, thickness along z."""
    r = r or RND
    M = book_mats()
    lm = mat or r.choice(M['l'])
    parts = []
    cov = 0.0035
    # spine and boards as one bent sheet
    prof = []
    steps = 10
    for i in range(steps + 1):
        a = math.pi / 2 + math.pi * i / steps
        prof.append((math.cos(a) * t * 0.28, t / 2 + math.sin(a) * t / 2))
    outer = [(w, t)] + prof + [(w, 0)]
    inner = [(w, cov)] + [(math.cos(math.pi / 2 + math.pi * (steps - i) / steps) * (t * 0.28 - cov) , t / 2 + math.sin(math.pi / 2 + math.pi * (steps - i) / steps) * (t / 2 - cov)) for i in range(steps + 1)] + [(w, t - cov)]
    loop = outer + inner
    bm = bmesh.new()
    ny = max(6, int(h / 0.02))
    bandpos = []
    k = bands if bands is not None else r.choice([0, 3, 4, 4, 5])
    if k:
        bandpos = [h * (0.12 + 0.76 * i / (k - 1)) for i in range(k)]
    ys = sorted(set([h * i / ny for i in range(ny + 1)] + [y + d for y in bandpos for d in (-0.006, -0.003, 0, 0.003, 0.006)]))
    rows = []
    for y in ys:
        row = []
        lift = max([math.exp(-((y - b) / 0.0032) ** 2) for b in bandpos] or [0]) * 0.0035
        for i, (x, z) in enumerate(loop):
            dx = -lift if (1 <= i <= steps + 1) else 0
            e = 0.0016 * noise.noise(Vector((x * 22, y * 22, z * 22 + len(rows) * 0.01)))
            row.append(bm.verts.new((x + dx + e, y, z + e * 0.6)))
        rows.append(row)
    n = len(loop)
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], b[i], b[j], a[j]))
    half = len(outer)
    for row, fl in ((rows[0], False), (rows[-1], True)):
        for i in range(half - 1):
            f = (row[i], row[i + 1], row[n - 2 - i], row[n - 1 - i])
            bm.faces.new(f if fl else f[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > 1.0], offset=0.0009, segments=2, affect='EDGES')
    c = from_bm(name, bm, True, lm)
    uv_box(c, 'y')
    parts.append(c)
    # the pages
    in_ = 0.004
    pb = box(name + '_pages', (t - 2 * cov - 0.0006, h - 2 * in_, w - in_ * 1.4 - 0.002), 0.0012, 1, None, r.choice(M['p']), 0, uv=False)
    me = pb.data
    for v in me.vertices:
        if v.co.z > (w - in_) * 0.4:
            v.co.z -= 0.003 * math.cos(v.co.x / t * math.pi)
    pb.rotation_euler = (0, math.pi / 2, 0)
    pb.location = (w / 2 - in_ * 0.7 + 0.0005, h / 2, t / 2)
    parts.append(pb)
    # gold lines and a label
    if gold if gold is not None else r.random() < 0.7:
        def ring(y, tw):
            bm = bmesh.new()
            vs = []
            for i in range(steps + 1):
                a = math.pi / 2 + math.pi * i / steps
                x, z = math.cos(a) * (t * 0.28 + 0.0007), t / 2 + math.sin(a) * (t / 2 + 0.0004)
                vs.append((bm.verts.new((x, y - tw / 2, z)), bm.verts.new((x, y + tw / 2, z))))
            for p, q in zip(vs, vs[1:]):
                bm.faces.new((p[0], p[1], q[1], q[0]))
            parts.append(from_bm(name + '_gold', bm, True, M['g']))
        for y in ([b + s for b in bandpos for s in (-0.009, 0.009)] or [h * 0.1, h * 0.13, h * 0.87, h * 0.9]):
            if 0.004 < y < h - 0.004:
                ring(y, r.uniform(0.0008, 0.0016))
        if r.random() < 0.55:
            y = h * r.uniform(0.62, 0.78)
            for dy in range(r.randint(2, 4)):
                ring(y - dy * 0.0065, 0.0028)
    o = join(parts, name)
    return o


def shelf_of_books(name, width, depth, height, seed=1, lean=True, fill=0.94):
    """A row of books standing on a shelf: spines towards -y, along x, bottoms at z=0."""
    r = random.Random(seed)
    x = 0.0
    res = []
    while x < width * fill:
        t = r.uniform(0.018, 0.062)
        h = r.uniform(0.62, 0.95) * height
        w = min(depth, h * r.uniform(0.62, 0.78))
        if x + t > width:
            break
        b = old_book(f'{name}_{len(res)}', w, h, t, r)
        a = 0
        if lean and r.random() < 0.09:
            a = r.uniform(4, 11)
        # lying book -> standing: height to z, spine to -y
        m = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        pull = r.uniform(0, 0.03)
        b.matrix_basis = Matrix.Translation((x, -depth / 2 + pull, 0)) @ Matrix.Rotation(math.radians(a), 4, 'Y') @ m
        x += t / math.cos(math.radians(a)) + math.tan(math.radians(a)) * h * 0.55 + r.uniform(0.0004, 0.002)
        if r.random() < 0.05:
            x += r.uniform(0.03, 0.1)
        res.append(b)
    return res


# ---------------------------------------------------------------- light
def light_group(o, name):
    o.lightgroup = name


def groups(names):
    vl = bpy.context.view_layer
    for n in names:
        if n not in [g.name for g in vl.lightgroups]:
            vl.lightgroups.add(name=n)


def flame(name, loc, h, mat, group, r=0.35):
    """A drop of light in the shape of a flame. The camera does not see it: the site draws living fire there."""
    o = lathe(name, [(0.0001, 0), (h * r * 0.7, h * 0.12), (h * r, h * 0.3), (h * r * 0.75, h * 0.55), (h * r * 0.3, h * 0.82), (0.0001, h)], 14, mat, False)
    o.location = loc
    o.visible_camera = False
    o.visible_shadow = False
    o.lightgroup = group
    return o


# ---------------------------------------------------------------- camera and rendering
def camera(name, eye, target=None, hfov=70, rot=None, up=None):
    c = bpy.data.cameras.new(name)
    o = bpy.data.objects.new(name, c)
    bpy.context.scene.collection.objects.link(o)
    o.location = eye
    if rot:
        o.rotation_euler = [math.radians(a) for a in rot]
    else:
        d = Vector(target) - Vector(eye)
        o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    c.sensor_fit = 'HORIZONTAL'
    c.sensor_width = 36
    c.lens = 18 / math.tan(math.radians(hfov) / 2)
    c.clip_start = 0.02
    c.clip_end = 5000
    return o


def shoot(cam, path, w, h, spp=32, exposure=0.0, denoise=True):
    s = bpy.context.scene
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.resolution_percentage = 100
    s.cycles.samples = spp
    s.cycles.use_denoising = denoise
    s.view_settings.exposure = exposure
    s.render.image_settings.file_format = 'PNG'
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
