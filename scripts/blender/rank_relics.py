"""Builds the eight rank relics for the progress page.

Run:  blender -b -P scripts/blender/rank_relics.py -- <out_dir> [<blend_dir>]
Writes <out_dir>/<rank>.glb (animated, for the site), <out_dir>/<rank>.png (a still render;
the site serves it as <rank>.webp, 480 px)
and, when <blend_dir> is given, an editable <rank>.blend for each rank.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else 'public/ranks')
BLEND_DIR = os.path.abspath(argv[1]) if len(argv) > 1 else None
os.makedirs(OUT, exist_ok=True)
if BLEND_DIR:
    os.makedirs(BLEND_DIR, exist_ok=True)

FRAMES = 240
TAU = math.tau

RANKS = {
    'e': dict(glow='#a1a1aa', tiers=1),
    'd': dict(glow='#d08a4e', tiers=1),
    'c': dict(glow='#8fd3ff', tiers=2),
    'b': dict(glow='#8b5cf6', tiers=2),
    'a': dict(glow='#f2c14e', tiers=3),
    's': dict(glow='#c084fc', tiers=3),
    'ss': dict(glow='#7c3aed', tiers=3),
    'sss': dict(glow='#fff4d6', tiers=3),
}


def hex_rgba(value, alpha=1.0):
    value = value.lstrip('#')
    srgb = [int(value[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, alpha)


def material(name, color, metallic=0.0, roughness=0.5, emission=None, strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = hex_rgba(color)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if emission:
        bsdf.inputs['Emission Color'].default_value = hex_rgba(emission)
        bsdf.inputs['Emission Strength'].default_value = strength
    return mat


def assign(obj, mat, smooth=False):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = smooth
    return obj


def mesh_object(name, build):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def bipyramid(name, radius, top, bottom, sides=6, jitter=0.0, seed=1):
    rnd = random.Random(seed)

    def build(bm):
        ring = []
        for i in range(sides):
            a = TAU * i / sides
            r = radius * (1 + rnd.uniform(-jitter, jitter))
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), rnd.uniform(-jitter, jitter) * radius)))
        apex = bm.verts.new((0, 0, top))
        base = bm.verts.new((0, 0, -bottom))
        for i in range(sides):
            a, b = ring[i], ring[(i + 1) % sides]
            bm.faces.new((a, b, apex))
            bm.faces.new((b, a, base))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    return mesh_object(name, build)


def rock(name, radius, seed):
    rnd = random.Random(seed)

    def build(bm):
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=radius)
        for v in bm.verts:
            v.co *= 1 + rnd.uniform(-0.18, 0.14)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    return mesh_object(name, build)


def add(op, **kwargs):
    op(**kwargs)
    return bpy.context.active_object


def torus(name, major, minor, location=(0, 0, 0), rotation=(0, 0, 0), segments=72):
    obj = add(bpy.ops.mesh.primitive_torus_add, major_radius=major, minor_radius=minor,
              major_segments=segments, minor_segments=10, location=location, rotation=rotation)
    obj.name = name
    return obj


def spin(obj, axis='Z', turns=1, frames=FRAMES):
    """Linear rotation that loops: `turns` full turns over the animation."""
    index = 'XYZ'.index(axis)
    start = obj.rotation_euler.copy()
    obj.keyframe_insert('rotation_euler', index=index, frame=0)
    obj.rotation_euler[index] = start[index] + TAU * turns
    obj.keyframe_insert('rotation_euler', index=index, frame=frames)
    obj.rotation_euler = start


def pivot(name, location=(0, 0, 0), rotation=(0, 0, 0)):
    empty = bpy.data.objects.new(name, None)
    empty.location = location
    empty.rotation_euler = rotation
    bpy.context.collection.objects.link(empty)
    return empty


def edges_glow(source, mat, thickness=0.012):
    """A thin glowing copy of a crystal's edges."""
    copy = source.copy()
    copy.data = source.data.copy()
    copy.name = source.name + '_edges'
    bpy.context.collection.objects.link(copy)
    mod = copy.modifiers.new('wire', 'WIREFRAME')
    mod.thickness = thickness
    mod.use_even_offset = True
    copy.scale = (1.015, 1.015, 1.015)
    assign(copy, mat)
    copy.parent = source.parent
    return copy


def pedestal(tiers, stone, inlay):
    top = 0.0
    for i in range(tiers):
        radius = 0.95 - 0.17 * i
        h = 0.14
        obj = add(bpy.ops.mesh.primitive_cylinder_add, vertices=8, radius=radius, depth=h,
                  location=(0, 0, top + h / 2), rotation=(0, 0, math.pi / 8))
        obj.name = f'pedestal_{i}'
        bevel = obj.modifiers.new('bevel', 'BEVEL')
        bevel.width = 0.025
        bevel.segments = 2
        assign(obj, stone)
        top += h
    if inlay is not None:
        ring = torus('inlay', 0.95 - 0.17 * (tiers - 1) - 0.06, 0.012, location=(0, 0, top + 0.004), segments=8)
        ring.rotation_euler = (0, 0, math.pi / 8)
        assign(ring, inlay)
    return top


def orbit(name, count, radius, height, size, mat, tilt=(0, 0, 0), turns=1, seed=3, smooth=False):
    rnd = random.Random(seed)
    center = pivot(name, location=(0, 0, height), rotation=tilt)
    for i in range(count):
        a = TAU * i / count
        shard = bipyramid(f'{name}_{i}', size, size * 2.2, size * 1.4, sides=5, jitter=0.25, seed=seed + i)
        shard.parent = center
        shard.location = (radius * math.cos(a), radius * math.sin(a), rnd.uniform(-0.08, 0.08))
        shard.rotation_euler = (rnd.uniform(0, 1), rnd.uniform(0, 1), a)
        assign(shard, mat, smooth)
        spin(shard, 'Z', turns=2)
    spin(center, 'Z', turns=turns)
    return center


def build_e(glow):
    stone = material('stone', '#6b6b70', roughness=0.92)
    top = pedestal(1, material('pedestal', '#2a2a2e', roughness=0.7), None)
    main = rock('stone', 0.42, seed=11)
    main.location = (0, 0, top + 0.5)
    main.scale = (0.9, 0.8, 1.35)
    main.rotation_euler = (0.18, -0.1, 0.4)
    assign(main, stone)
    for i, (x, y, r) in enumerate([(0.55, 0.25, 0.12), (-0.45, -0.4, 0.09), (0.2, -0.6, 0.07)]):
        pebble = rock(f'pebble_{i}', r, seed=20 + i)
        pebble.location = (x, y, top + r * 0.7)
        assign(pebble, stone)


def build_d(glow):
    top = pedestal(1, material('pedestal', '#26262a', roughness=0.6), None)
    iron = material('iron', '#55585e', metallic=1.0, roughness=0.42)
    ember = material('ember', '#3a2a20', emission=glow, strength=3.0)
    crystal = bipyramid('crystal', 0.36, 0.78, 0.46, jitter=0.06, seed=4)
    crystal.location = (0, 0, top + 0.75)
    assign(crystal, iron)
    spin(crystal, 'Z', turns=1)
    ring = torus('ring', 0.62, 0.028, location=(0, 0, top + 0.72), rotation=(0.2, 0, 0))
    assign(ring, ember)
    spin(ring, 'Z', turns=-1)


def build_c(glow):
    inlay = material('inlay', '#1d2a33', emission=glow, strength=4.0)
    top = pedestal(2, material('pedestal', '#2b2d31', roughness=0.5), inlay)
    steel = material('steel', '#cfd4dc', metallic=1.0, roughness=0.16)
    crystal = bipyramid('crystal', 0.34, 0.95, 0.5, seed=5)
    crystal.location = (0, 0, top + 0.5)
    assign(crystal, steel)
    for i in range(5):
        a = TAU * i / 5 + 0.3
        side = bipyramid(f'side_{i}', 0.13, 0.42, 0.18, sides=5, jitter=0.1, seed=30 + i)
        side.location = (0.3 * math.cos(a), 0.3 * math.sin(a), top + 0.12)
        side.rotation_euler = (0.55 * -math.sin(a), 0.55 * math.cos(a), a)
        assign(side, steel)
    ring = torus('ring', 0.7, 0.018, location=(0, 0, top + 0.6), rotation=(0.45, 0.1, 0))
    assign(ring, inlay)
    spin(ring, 'Z', turns=1)


def build_b(glow):
    inlay = material('inlay', '#17121f', emission=glow, strength=4.0)
    top = pedestal(2, material('pedestal', '#1e1e22', roughness=0.45), inlay)
    obsidian = material('obsidian', '#0c0c10', metallic=0.3, roughness=0.06)
    shadow = material('shadow', '#120d1c', emission=glow, strength=6.0)
    holder = pivot('float', location=(0, 0, top + 0.95))
    crystal = bipyramid('crystal', 0.32, 1.0, 0.6, seed=6)
    crystal.parent = holder
    assign(crystal, obsidian)
    edges_glow(crystal, shadow)
    spin(holder, 'Z', turns=1)
    orbit('shards', 6, 0.68, top + 0.9, 0.07, obsidian, tilt=(0.25, 0, 0), turns=-1, seed=40)


def build_a(glow):
    gold = material('gold', '#d8aa4a', metallic=1.0, roughness=0.22)
    inlay = material('inlay', '#2a210f', emission=glow, strength=4.0)
    top = pedestal(3, material('pedestal', '#ececf0', roughness=0.35), inlay)
    pearl = material('pearl', '#f4f4f6', metallic=0.1, roughness=0.12)
    trim = material('trim', '#2a210f', emission=glow, strength=5.0)
    holder = pivot('float', location=(0, 0, top + 0.95))
    crystal = bipyramid('crystal', 0.33, 0.95, 0.58, seed=7)
    crystal.parent = holder
    assign(crystal, pearl)
    edges_glow(crystal, trim, 0.01)
    spin(holder, 'Z', turns=1)
    for i, tilt in enumerate([(1.15, 0, 0), (1.15, 0, math.pi / 2)]):
        frame = pivot(f'gimbal_{i}', location=(0, 0, top + 0.95), rotation=tilt)
        ring = torus(f'ring_{i}', 0.72 - i * 0.08, 0.022)
        ring.parent = frame
        ring.location = (0, 0, 0)
        assign(ring, gold, smooth=True)
        spin(frame, 'Z', turns=1 if i == 0 else -1)


def build_s(glow):
    gold = material('gold', '#d8aa4a', metallic=1.0, roughness=0.2)
    inlay = material('inlay', '#1f1428', emission=glow, strength=4.5)
    top = pedestal(3, material('pedestal', '#1c1b20', roughness=0.4), inlay)
    dark = material('royal', '#17121f', metallic=0.4, roughness=0.08)
    aura = material('aura', '#1f1428', emission=glow, strength=7.0)
    holder = pivot('float', location=(0, 0, top + 1.0))
    crystal = bipyramid('crystal', 0.34, 1.05, 0.6, seed=8)
    crystal.parent = holder
    assign(crystal, dark)
    edges_glow(crystal, aura)
    crown = pivot('crown', location=(0, 0, top + 1.0))
    band = torus('band', 0.46, 0.03)
    band.parent = crown
    assign(band, gold, smooth=True)
    for i in range(8):
        a = TAU * i / 8
        h = 0.32 if i % 2 == 0 else 0.2
        spike = add(bpy.ops.mesh.primitive_cone_add, vertices=4, radius1=0.06, depth=h,
                    location=(0.46 * math.cos(a), 0.46 * math.sin(a), h / 2))
        spike.name = f'spike_{i}'
        spike.parent = crown
        assign(spike, gold)
    spin(holder, 'Z', turns=1)
    spin(crown, 'Z', turns=-1)
    orbs = pivot('orbs', location=(0, 0, top + 1.0), rotation=(0.35, 0, 0))
    for i in range(3):
        a = TAU * i / 3
        orb = add(bpy.ops.mesh.primitive_ico_sphere_add, subdivisions=2, radius=0.045,
                  location=(0.82 * math.cos(a), 0.82 * math.sin(a), 0))
        orb.name = f'orb_{i}'
        orb.parent = orbs
        assign(orb, aura, smooth=True)
    spin(orbs, 'Z', turns=1)
    ring = torus('halo', 0.82, 0.008)
    ring.parent = orbs
    assign(ring, gold, smooth=True)


def build_ss(glow):
    inlay = material('inlay', '#160b26', emission=glow, strength=5.0)
    top = pedestal(3, material('pedestal', '#121215', roughness=0.35), inlay)
    void = material('void', '#07070a', metallic=0.5, roughness=0.05)
    shadow = material('shadow', '#160b26', emission=glow, strength=9.0)
    holder = pivot('float', location=(0, 0, top + 1.05))
    crystal = bipyramid('crystal', 0.38, 1.15, 0.65, seed=9)
    crystal.parent = holder
    assign(crystal, void)
    edges_glow(crystal, shadow, 0.014)
    for i in range(3):
        a = TAU * i / 3
        sub = bipyramid(f'twin_{i}', 0.14, 0.5, 0.3, seed=60 + i)
        sub.parent = holder
        sub.location = (0.42 * math.cos(a), 0.42 * math.sin(a), -0.35)
        sub.rotation_euler = (0.5 * -math.sin(a), 0.5 * math.cos(a), a)
        assign(sub, void)
        edges_glow(sub, shadow, 0.008)
    spin(holder, 'Z', turns=1)
    orbit('ring_low', 9, 0.82, top + 0.75, 0.06, void, tilt=(0.3, 0.1, 0), turns=-1, seed=70)
    orbit('ring_high', 7, 0.62, top + 1.55, 0.05, shadow, tilt=(-0.35, 0, 0), turns=1, seed=80)


def build_sss(glow):
    gold = material('gold', '#e6c36a', metallic=1.0, roughness=0.18)
    inlay = material('inlay', '#ffffff', emission=glow, strength=6.0)
    top = pedestal(3, material('pedestal', '#f2f2f5', roughness=0.3), inlay)
    light = material('core', '#ffffff', emission=glow, strength=14.0)
    shell = material('shell', '#f6f6f8', metallic=1.0, roughness=0.12)
    center = top + 1.05
    core = add(bpy.ops.mesh.primitive_ico_sphere_add, subdivisions=3, radius=0.24, location=(0, 0, center))
    core.name = 'core'
    assign(core, light, smooth=True)
    cage = add(bpy.ops.mesh.primitive_ico_sphere_add, subdivisions=1, radius=0.5, location=(0, 0, center))
    cage.name = 'cage'
    wire = cage.modifiers.new('wire', 'WIREFRAME')
    wire.thickness = 0.022
    assign(cage, shell)
    spin(cage, 'Z', turns=1)
    halo = torus('halo', 0.95, 0.014, location=(0, 0.2, center + 0.05), rotation=(math.pi / 2, 0, 0))
    assign(halo, light, smooth=True)
    for i, tilt in enumerate([(1.2, 0, 0), (1.2, 0, TAU / 3), (1.2, 0, 2 * TAU / 3)]):
        frame = pivot(f'gimbal_{i}', location=(0, 0, center), rotation=tilt)
        ring = torus(f'ring_{i}', 0.72, 0.016)
        ring.parent = frame
        ring.location = (0, 0, 0)
        assign(ring, gold, smooth=True)
        bead = add(bpy.ops.mesh.primitive_ico_sphere_add, subdivisions=2, radius=0.04, location=(0.72, 0, 0))
        bead.name = f'bead_{i}'
        bead.parent = frame
        bead.location = (0.72, 0, 0)
        assign(bead, light, smooth=True)
        spin(frame, 'Z', turns=1 if i % 2 == 0 else -1)
    for i in range(4):
        a = TAU * i / 4 + math.pi / 4
        shard = bipyramid(f'pillar_{i}', 0.07, 0.36, 0.12, sides=4, seed=90 + i)
        shard.location = (0.62 * math.cos(a), 0.62 * math.sin(a), top + 0.12)
        assign(shard, gold)


BUILDERS = dict(e=build_e, d=build_d, c=build_c, b=build_b, a=build_a, s=build_s, ss=build_ss, sss=build_sss)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.frame_start = 0
    scene.frame_end = FRAMES
    scene.render.fps = 30
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    return scene


def stage(scene, glow):
    """Camera and lights for the still render; not exported."""
    cam_data = bpy.data.cameras.new('camera')
    cam_data.lens = 58
    cam = bpy.data.objects.new('camera', cam_data)
    scene.collection.objects.link(cam)
    cam.location = (0, -6.2, 2.6)
    direction = Vector((0, 0, 1.1)) - cam.location
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    for name, loc, energy, color in [
        ('key', (-2.5, -3, 4), 900, '#ffffff'),
        ('rim', (2.5, 3, 3), 700, glow),
        ('fill', (3, -2, 1), 250, '#ffffff'),
    ]:
        data = bpy.data.lights.new(name, 'AREA')
        data.energy = energy
        data.size = 2.5
        data.color = hex_rgba(color)[:3]
        light = bpy.data.objects.new(name, data)
        scene.collection.objects.link(light)
        light.location = loc
        light.rotation_euler = (Vector((0, 0, 1)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.35
    scene.world = world
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    try:
        scene.view_settings.view_transform = 'AgX'
    except TypeError:
        pass


def export(scene, rank):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in scene.objects:
        if obj.type in {'MESH', 'EMPTY'}:
            obj.select_set(True)
    path = os.path.join(OUT, rank + '.glb')
    options = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                   export_animations=True, export_yup=True)
    try:
        bpy.ops.export_scene.gltf(**options, export_animation_mode='SCENE')
    except TypeError:
        bpy.ops.export_scene.gltf(**options)
    return path


for rank, info in RANKS.items():
    scene = reset()
    BUILDERS[rank](info['glow'])
    scene.frame_set(0)
    glb = export(scene, rank)
    stage(scene, info['glow'])
    scene.frame_set(30)
    scene.render.filepath = os.path.join(OUT, rank + '.png')
    bpy.ops.render.render(write_still=True)
    if BLEND_DIR:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, f'rank_{rank}.blend'))
    print('RANK_DONE', rank, os.path.getsize(glb))
