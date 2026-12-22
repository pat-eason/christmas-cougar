"""Three game cases, tilted and staggered the way the magazine ads did it.

    blender -b --factory-startup -P art/box/cases.py -- <folder of sheets> <output.jpg>
"""
import math
import sys

import bpy
from mathutils import Euler, Vector

SHEETS, OUT = sys.argv[sys.argv.index("--") + 1:][:2]
# In decimetres: a 135 x 190 mm keep case, 14 mm thick, with the paper 130 x 183.
W, H, D = 1.35, 1.9, 0.145
PW, PH, SPINE = 1.30, 1.83, 0.14

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def lin(value):
    return tuple(((c / 12.92) if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in (((value >> s) & 255) / 255 for s in (16, 8, 0))) + (1,)


def material(name, color=0xffffff, rough=0.4, image=None, transmission=0.0, coat=0.0, emit=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    p = nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = lin(color)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Transmission Weight"].default_value = transmission
    p.inputs["Coat Weight"].default_value = coat
    p.inputs["Coat Roughness"].default_value = 0.06
    p.inputs["Alpha"].default_value = alpha
    if image:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(image)
        links.new(tex.outputs["Color"], p.inputs["Base Color"])
        # A little of its own light, so the print stays bright in shadow as it would in an advert.
        links.new(tex.outputs["Color"], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = emit
    return mat


def link(obj, parent=None):
    scene.collection.objects.link(obj)
    obj.parent = parent
    return obj


def slab(name, size, at, mat, parent, bevel=0.02):
    x, y, z = (s / 2 for s in size)
    verts = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    mesh.materials.append(mat)
    obj = link(bpy.data.objects.new(name, mesh), parent)
    obj.location = at
    mod = obj.modifiers.new("bevel", "BEVEL")
    mod.width, mod.segments = bevel, 5
    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


def print_(name, corners, u, mat, parent):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(corners, [], [(0, 1, 2, 3)])
    mesh.uv_layers.new().data.foreach_set("uv", [u[0], 0, u[1], 0, u[1], 1, u[0], 1])
    mesh.materials.append(mat)
    link(bpy.data.objects.new(name, mesh), parent)


def case(which, plastic, clear, at, turn, scale=1.0):
    """The front faces -y and the spine is on the left."""
    group = link(bpy.data.objects.new(which, None))
    group.location, group.rotation_euler, group.scale = at, Euler([math.radians(a) for a in turn]), (scale,) * 3
    shell = material(which + "Shell", plastic, 0.32, transmission=clear, coat=0.6)
    # Two halves with a seam, and a lip for the thumb.
    slab("front", (W, D * 0.5, H), (0, -D * 0.27, 0), shell, group, 0.026)
    slab("back", (W, D * 0.5, H), (0, D * 0.27, 0), shell, group, 0.026)
    slab("hinge", (0.04, D * 0.9, H * 0.985), (-W / 2 + 0.018, 0, 0), shell, group, 0.012)
    slab("lip", (0.02, D * 0.5, 0.34), (W / 2, 0, 0), shell, group, 0.008)
    paper = material(which + "Paper", rough=0.5, image=f"{SHEETS}/{which}.png", coat=0.85, emit=0.2)
    y, x0, z = -D * 0.52 - 0.003, -W / 2 + 0.03, PH / 2
    split = SPINE / (SPINE + PW)
    print_("cover", [(x0, y, -z), (x0 + PW, y, -z), (x0 + PW, y, z), (x0, y, z)], (split, 1), paper, group)
    x = -W / 2 - 0.004
    s = SPINE / 2 - 0.004
    print_("spine", [(x, s, -z), (x, -s, -z), (x, -s, z), (x, s, z)], (0, split), paper, group)
    return group


def area(at, target, size, energy, color, shine=True):
    data = bpy.data.lights.new("area", "AREA")
    data.size, data.energy, data.color = size, energy, lin(color)[:3]
    obj = link(bpy.data.objects.new("area", data))
    obj.location = at
    obj.visible_glossy = shine
    obj.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


# Each leans its own way and none lines up with its neighbour.
case("cube", 0x0c0b10, 0.0, (-1.62, 0.42, 0.10), (-7, -9, 27), 0.97)
case("xbox", 0x3f9a16, 0.35, (1.62, 0.36, 0.06), (-6, 9, 13), 1.0)
case("ps2", 0x08080c, 0.0, (-0.02, -0.85, -0.10), (-9, 5, 19), 1.06)

# A sunburst, because of course.
image = bpy.data.images.new("burst", 2048, 1152, float_buffer=False)
px = []
import array
buf = array.array("f")
for j in range(1152):
    for i in range(2048):
        dx, dy = (i - 1024) / 1024, (j - 500) / 1024
        a, r = math.atan2(dy, dx), math.hypot(dx, dy)
        ray = max(0.0, min(1.0, 0.5 + math.sin(a * 15 + 0.6) * r * 24))
        k = max(0.0, 1 - r * 0.85)
        lo, hi = (0.32, 0.03, 0.07), (0.80, 0.09, 0.12)
        base = [(l + (h - l) * k) * (0.86 + 0.36 * ray) for l, h in zip(lo, hi)]
        glow = max(0.0, 1 - r * 2.0) ** 2 * 0.55
        buf.extend((min(1, base[0] + glow), min(1, base[1] + glow * 0.75), min(1, base[2] + glow * 0.3), 1.0))
image.pixels.foreach_set(buf)
wall = bpy.data.materials.new("wall")
wall.use_nodes = True
nodes, links = wall.node_tree.nodes, wall.node_tree.links
nodes.clear()
tex, em, out = nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeBsdfDiffuse"), nodes.new("ShaderNodeOutputMaterial")
glow, add = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeAddShader")
tex.image = image
links.new(tex.outputs[0], em.inputs[0])
links.new(tex.outputs[0], glow.inputs[0])
glow.inputs[1].default_value = 0.55
links.new(em.outputs[0], add.inputs[0])
links.new(glow.outputs[0], add.inputs[1])
links.new(add.outputs[0], out.inputs[0])
print_("wall", [(-6, 2.6, -3.4), (6, 2.6, -3.4), (6, 2.6, 3.4), (-6, 2.6, 3.4)], (0, 1), wall, None)

area((-3.4, -5.0, 4.2), (0, 0, 0), 2.6, 330, 0xfff2de, False)
# One tall narrow window to catch along the plastic.
area((-5.2, -4.6, 2.0), (0, 0, 0), 0.7, 60, 0xffffff)
area((4.6, -3.2, 1.2), (0, 0, 0), 1.8, 190, 0xdfe6ff, False)
area((0, 1.6, 4.0), (0, 0, 0), 2.0, 160, 0xffffff, False)

world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = lin(0x40303c)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
scene.world = world

data = bpy.data.cameras.new("cam")
data.lens = 69
cam = link(bpy.data.objects.new("cam", data))
cam.location = (0, -9.2, 0.35)
cam.rotation_euler = (Vector((0, 0, -0.02)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam

scene.render.engine = "CYCLES"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as e:
    print("no GPU:", e)
scene.cycles.samples = 96
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 90
scene.view_settings.view_transform = "Standard"
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
