"""
The pre-rendered shots. The cougar is the game's own, posed frame by frame by
bake.js; this gives it fur, weather and a film camera.

    blender -b --factory-startup -P trailer/cg/render.py -- <cache> [shot ...]
    options: --frames=0,30,60 (only these), --draft (half size, fewer samples)
"""
import json
import math
import os
import random
import struct
import sys
import zlib

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
ARGS = sys.argv[sys.argv.index("--") + 1:]
CACHE = ARGS[0]
FLAGS = [a for a in ARGS[1:] if a.startswith("--")]
ONLY = [a for a in ARGS[1:] if not a.startswith("--")]
DRAFT = "--draft" in FLAGS
FRAMES = next(([int(v) for v in f[9:].split(",")] for f in FLAGS if f.startswith("--frames=")), None)
FPS = 30


def lin(c):
    """The game's colours are display colours; Blender wants light."""
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def hexc(value, alpha=1.0):
    rgb = lin([((value >> s) & 255) / 255 for s in (16, 8, 0)])
    return (float(rgb[0]), float(rgb[1]), float(rgb[2]), alpha)


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def keys(t, table):
    """Interpolates [(time, value or tuple)] with eased segments."""
    if t <= table[0][0]:
        return table[0][1]
    for (t0, a), (t1, b) in zip(table, table[1:]):
        if t <= t1:
            k = smooth((t - t0) / (t1 - t0))
            if isinstance(a, tuple):
                return tuple(x + (y - x) * k for x, y in zip(a, b))
            return a + (b - a) * k
    return table[-1][1]


# -- materials ----------------------------------------------------------------

def material(name, color=(0.8, 0.8, 0.8, 1), rough=0.7, emit=None, strength=0.0, metal=0.0, image=None,
             attribute=None, bump=None, scale=1.0, sheen=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Sheen Weight"].default_value = sheen
    source = None
    if image is not None:
        tex = tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        if scale != 1.0:
            coord = tree.nodes.new("ShaderNodeTexCoord")
            mapping = tree.nodes.new("ShaderNodeMapping")
            mapping.inputs["Scale"].default_value = (scale, scale, scale)
            tree.links.new(coord.outputs["UV"], mapping.inputs["Vector"])
            tree.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
        source = tex.outputs["Color"]
    if attribute:
        attr = tree.nodes.new("ShaderNodeAttribute")
        attr.attribute_name = attribute
        if source is None:
            source = attr.outputs["Color"]
        else:
            mix = tree.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            tree.links.new(source, mix.inputs[6])
            tree.links.new(attr.outputs["Color"], mix.inputs[7])
            source = mix.outputs[2]
    if source is not None:
        tree.links.new(source, bsdf.inputs["Base Color"])
    if emit is not None or strength:
        bsdf.inputs["Emission Strength"].default_value = strength
        if emit is not None:
            bsdf.inputs["Emission Color"].default_value = emit
        elif source is not None:
            tree.links.new(source, bsdf.inputs["Emission Color"])
        else:
            bsdf.inputs["Emission Color"].default_value = color
    if bump:
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = bump[0]
        noise.inputs["Detail"].default_value = 6
        geo = tree.nodes.new("ShaderNodeNewGeometry")
        tree.links.new(geo.outputs["Position"], noise.inputs["Vector"])
        node = tree.nodes.new("ShaderNodeBump")
        node.inputs["Strength"].default_value = bump[1]
        node.inputs["Distance"].default_value = 0.05
        tree.links.new(noise.outputs["Fac"], node.inputs["Height"])
        tree.links.new(node.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def game_texture(name):
    path = os.path.join(CACHE, "tex", name + ".png")
    return bpy.data.images.load(path, check_existing=True) if os.path.exists(path) else None


# -- geometry helpers ---------------------------------------------------------

def link(obj):
    bpy.context.collection.objects.link(obj)
    return obj


def mesh_object(name, verts, faces, mat, smooth_shade=True, uvs=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    if smooth_shade:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", np.asarray(uvs, dtype=np.float32).ravel())
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    if mat:
        mesh.materials.append(mat)
    return link(obj)


def box(center, size, mat, bevel=0.0):
    x, y, z = center
    a, b, c = (s / 2 for s in size)
    verts = [(x + i * a, y + j * b, z + k * c) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    obj = mesh_object("box", verts, faces, mat, smooth_shade=False)
    if bevel:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 3
    return obj


def sphere(center, radius, mat, subdivisions=3):
    import bmesh
    mesh = bpy.data.meshes.new("sphere")
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.materials.append(mat)
    obj = link(bpy.data.objects.new("sphere", mesh))
    obj.location = center
    return obj


def cone(base, radius, height, mat, sides=12):
    x, y, z = base
    verts = [(x + math.cos(i / sides * math.tau) * radius, y + math.sin(i / sides * math.tau) * radius, z) for i in range(sides)]
    verts.append((x, y, z + height))
    faces = [(i, (i + 1) % sides, sides) for i in range(sides)]
    return mesh_object("cone", verts, faces, mat, smooth_shade=False)


def light(kind, location, energy, color, size=1.0, target=None, shadow=True):
    data = bpy.data.lights.new("light", kind)
    data.energy = energy
    data.color = color[:3]
    if kind == "AREA":
        data.size = size
    elif kind == "POINT":
        data.shadow_soft_size = size
    elif kind == "SUN":
        data.angle = 0.08
    data.use_shadow = shadow
    obj = link(bpy.data.objects.new("light", data))
    obj.location = location
    if target is not None:
        aim(obj, target)
    return obj


def aim(obj, target, roll=0.0):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    if roll:
        obj.rotation_euler.rotate_axis("Z", roll)


# -- the baked cougar ---------------------------------------------------------

def to_blender(p):
    """three.js is y-up and the cat faces -z; Blender is z-up and it faces +y."""
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], axis=-1)


class Fur:
    """Short strands grown from fixed points on a mesh, so they follow it as it moves."""

    def __init__(self, parts, count, length, holder, trim=None, fine=1.0):
        rng = np.random.default_rng(5)
        tris, areas, owners = [], [], []
        for part in parts:
            t = part.tris
            first = part.frame(0)
            area = np.linalg.norm(np.cross(first[t[:, 1]] - first[t[:, 0]], first[t[:, 2]] - first[t[:, 0]]), axis=1)
            tris.append(t)
            areas.append(area)
            owners.append(np.full(len(t), len(owners)))
        self.parts = parts
        areas_all = np.concatenate(areas)
        pick = rng.choice(len(areas_all), size=count, p=areas_all / areas_all.sum())
        owner = np.concatenate(owners)[pick]
        offsets = np.cumsum([0] + [len(t) for t in tris])
        bary = rng.random((count, 2))
        flip = bary.sum(1) > 1
        bary[flip] = 1 - bary[flip]
        self.roots = []
        colors = np.zeros((count, 3), dtype=np.float32)
        order = 0
        for i, part in enumerate(parts):
            mine = owner == i
            idx = tris[i][pick[mine] - offsets[i]]
            w = np.concatenate([bary[mine], 1 - bary[mine].sum(1, keepdims=True)], axis=1)
            self.roots.append((idx, w))
            colors[order:order + mine.sum()] = (part.colors[idx] * w[:, :, None]).sum(1)
            order += mine.sum()
        self.jitter = rng.normal(0, 0.55, (count, 3))
        self.length = length * rng.uniform(0.6, 1.35, (count, 1))

        if trim:
            # Shave round the painted eyes and clip the face short.
            first = []
            for part, (idx, w) in zip(parts, self.roots):
                first.append((part.frame(0)[idx] * w[:, :, None]).sum(1))
            keep, scale = trim(np.concatenate(first), colors, np.concatenate([np.full(len(idx), p.info["id"]) for p, (idx, w) in zip(parts, self.roots)]))
            start = 0
            for i, (idx, w) in enumerate(self.roots):
                mine = keep[start:start + len(idx)]
                start += len(idx)
                self.roots[i] = (idx[mine], w[mine])
            colors, self.jitter, self.length = colors[keep], self.jitter[keep], (self.length * scale[:, None])[keep]
            count = int(keep.sum())
        self.count = count

        curves = bpy.data.hair_curves.new("fur")
        curves.add_curves([3] * count)
        col = curves.attributes.new("col", "FLOAT_COLOR", "POINT")
        shade = np.ones((count, 3, 4), dtype=np.float32)
        # Darker at the root, sun-bleached at the tip.
        tint = lin(colors)
        for k, gain in enumerate((0.7, 1.0, 1.45)):
            shade[:, k, :3] = np.clip(tint * gain, 0, 1)
        col.data.foreach_set("color", shade.ravel())
        radius = curves.attributes.new("radius", "FLOAT", "POINT")
        radius.data.foreach_set("value", np.tile(np.array([0.0017, 0.0011, 0.0002], dtype=np.float32) * fine, count))
        curves.materials.append(material("furStrand", rough=0.55, attribute="col", sheen=0.2))
        self.curves = curves
        self.obj = link(bpy.data.objects.new("fur", curves))
        self.obj.parent = holder

    def update(self, frame):
        roots, normals = [], []
        for part, (idx, w) in zip(self.parts, self.roots):
            p = part.frame(frame)
            corners = p[idx]
            roots.append((corners * w[:, :, None]).sum(1))
            n = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
            normals.append(n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9))
        root = np.concatenate(roots)
        normal = np.concatenate(normals)
        # Fur lies back towards the tail and droops a little.
        flow = np.array([0.0, -1.0, -0.45])
        flow = flow - normal * (normal @ flow)[:, None]
        flow /= np.linalg.norm(flow, axis=1, keepdims=True) + 1e-9
        direction = normal * 0.55 + flow * 0.8 + self.jitter * 0.22
        direction /= np.linalg.norm(direction, axis=1, keepdims=True)
        points = np.empty((self.count, 3, 3), dtype=np.float32)
        points[:, 0] = root - normal * 0.002
        points[:, 1] = root + direction * self.length * 0.55 + normal * self.length * 0.12
        points[:, 2] = root + direction * self.length
        self.curves.points.foreach_set("position", points.ravel())
        self.curves.update_tag()


class Part:
    def __init__(self, info, positions, offset, stride):
        self.info = info
        self.count = info["count"]
        self.data = positions
        self.offset = offset
        self.stride = stride
        self.warp = None
        index = info["index"] or list(range(self.count))
        self.tris = np.array(index, dtype=np.int64).reshape(-1, 3)
        self.colors = np.array(info["color"] or [1.0] * self.count * 3, dtype=np.float32).reshape(-1, 3)

    def frame(self, f):
        start = f * self.stride + self.offset
        p = to_blender(self.data[start:start + self.count * 3].reshape(-1, 3))
        return self.warp(p) if self.warp else p


class Cougar:
    def __init__(self, name, eye_glow=0.35, fur=60000, length=0.028, fine=1.0):
        folder = os.path.join(CACHE, "cg", name)
        with open(os.path.join(folder, "meshes.json")) as f:
            self.meta = json.load(f)
        positions = np.fromfile(os.path.join(folder, "positions.bin"), dtype=np.float32)
        stride = sum(m["count"] * 3 for m in self.meta["meshes"])
        self.frames = self.meta["frames"]
        self.holder = link(bpy.data.objects.new("cougar", None))
        self.parts, self.objects = [], []
        offset = 0
        images = {}

        def image(key):
            if key not in images:
                images[key] = bpy.data.images.load(os.path.join(folder, key + ".png"))
            return images[key]

        eye_files = sorted(f for f in os.listdir(folder) if f.startswith("eyes_"))
        self.eyes = [(int(f[5:9]), bpy.data.images.load(os.path.join(folder, f))) for f in eye_files]
        self.eye_node = None
        for i, info in enumerate(self.meta["meshes"]):
            part = Part(info, positions, offset, stride)
            offset += info["count"] * 3
            self.parts.append(part)
            mesh = bpy.data.meshes.new("part")
            mesh.from_pydata(part.frame(0).tolist(), [], part.tris.tolist())
            mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
            if info["uv"]:
                uv = np.array(info["uv"], dtype=np.float32).reshape(-1, 2)
                mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", uv[part.tris.ravel()].ravel())
            col = mesh.attributes.new("col", "FLOAT_COLOR", "POINT")
            rgba = np.ones((part.count, 4), dtype=np.float32)
            rgba[:, :3] = lin(part.colors)
            col.data.foreach_set("color", rgba.ravel())
            if i == self.meta["eyeMesh"]:
                mat = material("eyes", rough=0.12, image=self.eyes[0][1], strength=eye_glow)
                tex = next(n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE")
                tex.extension = "CLIP"
                mat.node_tree.links.new(tex.outputs["Alpha"], mat.node_tree.nodes["Principled BSDF"].inputs["Alpha"])
                mat.surface_render_method = "DITHERED"
                self.eye_node = tex
            else:
                glossy = info["texture"] is None
                mat = material(f"part{i}", rough=0.35 if glossy else 0.62,
                               image=image(info["texture"]) if info["texture"] else None, attribute="col",
                               strength=info["emissive"] * 1.5, sheen=0.35)
            mesh.materials.append(mat)
            obj = link(bpy.data.objects.new("part", mesh))
            obj.parent = self.holder
            self.objects.append(obj)

        # Fur goes where the game painted fur (the texture the body wears),
        # and on the muzzle and toes.
        body = max(self.parts, key=lambda p: p.count).info["texture"]
        coat = [p for p in self.parts if p.info["texture"] == body or p.info["role"] in ("pad", "jaw")]
        self.roles = np.array([p.info["role"] for p in self.parts])
        self.fur = Fur(coat, fur, length, self.holder, self.trim, fine) if fur else None
        self.set(0)

    def trim(self, roots, colours, ids):
        """Which strands to keep, and how long to cut each."""
        decal = self.parts[self.meta["eyeMesh"]]
        width, height = self.eyes[0][1].size
        paint = np.zeros(width * height * 4, dtype=np.float32)
        alpha = np.zeros((height, width), dtype=np.float32)
        for _, img in self.eyes:
            img.pixels.foreach_get(paint)
            alpha = np.maximum(alpha, paint[3::4].reshape(height, width))
        uv = np.array(decal.info["uv"], dtype=np.float32).reshape(-1, 2)
        x = np.clip((uv[:, 0] * (width - 1)).astype(int), 0, width - 1)
        y = np.clip((uv[:, 1] * (height - 1)).astype(int), 0, height - 1)
        painted = alpha[y, x] > 0.2
        verts = decal.frame(0)
        keep = np.ones(len(roots), dtype=bool)
        near = np.full(len(roots), 9.0)
        roles = self.roles[ids]
        head = np.isin(roles, ["head", "pad", "jaw"])
        # Lips and gums are part of the jaw and the pads, and stay bare.
        keep &= ~(np.isin(roles, ["pad", "jaw"]) & (colours[:, 1] < 0.72))
        points = roots[head]
        nearest = np.full(len(points), 9.0)
        distance = np.full(len(points), 9.0)
        for start in range(0, len(points), 2000):
            d = np.linalg.norm(points[start:start + 2000, None, :] - verts[None, :, :], axis=2)
            distance[start:start + 2000] = d.min(1)
            nearest[start:start + 2000] = np.where(painted[None, :], d, 9.0).min(1)
        inside = np.zeros(len(roots), dtype=bool)
        inside[head] = (nearest < 0.02) & (distance < 0.05)
        near[head] = nearest
        keep &= ~inside
        scale = np.ones(len(roots))
        scale[head] = 0.62
        scale = np.where(near < 0.05, scale * 0.55, scale)
        scale = np.where(np.isin(roles, ["pad", "jaw", "paw"]), 0.45, scale)
        return keep, scale

    def set(self, f):
        f = max(0, min(self.frames - 1, int(f)))
        visible = self.meta["visible"][f]
        for part, obj, shown in zip(self.parts, self.objects, visible):
            obj.data.vertices.foreach_set("co", part.frame(f).astype(np.float32).ravel())
            obj.data.update()
            obj.hide_render = not shown
        if self.eye_node:
            current = self.eyes[0][1]
            for at, img in self.eyes:
                if at <= f:
                    current = img
            self.eye_node.image = current
        if self.fur:
            self.fur.update(f)

    def refine(self, keep=()):
        """Welds the seams the game needs and rounds off its polygons, for close-ups."""
        for part, obj in zip(self.parts, self.objects):
            if part is self.parts[self.meta["eyeMesh"]]:
                continue
            obj.modifiers.new("weld", "WELD").merge_threshold = 0.0004
            if part.info["texture"] in keep:
                continue
            sub = obj.modifiers.new("smooth", "SUBSURF")
            sub.levels = sub.render_levels = 1 if DRAFT else 2

    def eye_centre(self):
        p = self.parts[self.meta["eyeMesh"]].frame(0)
        return Vector(p.mean(axis=0).tolist())

    def place(self, location, heading=0.0, scale=1.0):
        """heading 0 faces +y (away from a camera looking down +y)."""
        self.holder.location = location
        self.holder.rotation_euler = (0, 0, heading)
        self.holder.scale = (scale, scale, scale)

    def world(self, local):
        m = Matrix.LocRotScale(self.holder.location, self.holder.rotation_euler, self.holder.scale)
        return m @ Vector(local)


# -- weather and sky ----------------------------------------------------------

def sky(top=0x050a24, horizon=0x1b2c66, stars=1.0, strength=1.0):
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    tree = world.node_tree
    bg = tree.nodes["Background"]
    coord = tree.nodes.new("ShaderNodeTexCoord")
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    tree.links.new(coord.outputs["Generated"], split.inputs[0])
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = -0.0
    ramp.color_ramp.elements[0].color = hexc(horizon)
    ramp.color_ramp.elements[1].position = 0.45
    ramp.color_ramp.elements[1].color = hexc(top)
    tree.links.new(split.outputs["Z"], ramp.inputs["Fac"])
    color = ramp.outputs["Color"]
    if stars:
        voronoi = tree.nodes.new("ShaderNodeTexVoronoi")
        voronoi.inputs["Scale"].default_value = 130
        tree.links.new(coord.outputs["Generated"], voronoi.inputs["Vector"])
        dots = tree.nodes.new("ShaderNodeMapRange")
        dots.inputs["From Min"].default_value = 0.075
        dots.inputs["From Max"].default_value = 0.02
        dots.inputs["To Max"].default_value = stars * 2.2
        tree.links.new(voronoi.outputs["Distance"], dots.inputs["Value"])
        add = tree.nodes.new("ShaderNodeMix")
        add.data_type = "RGBA"
        add.blend_type = "ADD"
        add.inputs["Factor"].default_value = 1.0
        tree.links.new(color, add.inputs[6])
        tree.links.new(dots.outputs["Result"], add.inputs[7])
        color = add.outputs[2]
    tree.links.new(color, bg.inputs["Color"])
    bg.inputs["Strength"].default_value = strength


class Snow:
    """Flakes that fall and drift inside a box."""

    def __init__(self, count, low, high, size, wind=0.25, fall=0.7, seed=3, strength=0.5):
        rng = np.random.default_rng(seed)
        self.low = np.array(low, dtype=np.float32)
        self.span = np.array(high, dtype=np.float32) - self.low
        self.base = rng.random((count, 3)).astype(np.float32) * self.span
        self.phase = rng.random(count).astype(np.float32) * math.tau
        self.speed = rng.uniform(0.7, 1.3, count).astype(np.float32)
        self.wind, self.fall = wind, fall
        r = (rng.uniform(0.5, 1.5, count) * size).astype(np.float32)
        g = (1 + 5 ** 0.5) / 2
        ico = np.array([(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g),
                        (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)], dtype=np.float32) / math.hypot(1, g)
        self.shape = ico[None, :, :] * r[:, None, None]
        tri = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
               (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
        faces = [tuple(i * 12 + v for v in f) for i in range(count) for f in tri]
        mat = material("flake", hexc(0xf2f6ff), rough=0.5, strength=strength)
        self.obj = mesh_object("snow", self.shape.reshape(-1, 3), faces, mat)
        self.obj.visible_shadow = False
        self.update(0)

    def update(self, t):
        p = self.base.copy()
        p[:, 2] -= t * self.fall * self.speed
        p[:, 0] += t * self.wind + np.sin(t * 1.7 + self.phase) * 0.12
        p[:, 1] += np.cos(t * 1.1 + self.phase) * 0.08
        p = np.mod(p, self.span) + self.low
        self.obj.data.vertices.foreach_set("co", (self.shape + p[:, None, :]).ravel())
        self.obj.data.update()


def moon(center, radius, strength=2.6):
    mat = material("moon", hexc(0x000000), rough=1)
    tree = mat.node_tree
    bsdf = tree.nodes["Principled BSDF"]
    geo = tree.nodes.new("ShaderNodeNewGeometry")
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.6 / radius
    noise.inputs["Detail"].default_value = 8
    noise.inputs["Roughness"].default_value = 0.62
    tree.links.new(geo.outputs["Position"], noise.inputs["Vector"])
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.38
    ramp.color_ramp.elements[0].color = hexc(0xb9bfd2)
    ramp.color_ramp.elements[1].position = 0.64
    ramp.color_ramp.elements[1].color = hexc(0xfff6d8)
    tree.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = strength
    obj = sphere(center, radius, mat, 5)
    obj.visible_shadow = False
    return obj


def halo(center, radius, color, strength, facing):
    """A soft glow: a disc whose opacity falls away from its middle."""
    sides = 64
    u = Vector(facing).orthogonal().normalized()
    v = Vector(facing).normalized().cross(u)
    verts = [Vector(center)] + [Vector(center) + (u * math.cos(a) + v * math.sin(a)) * radius for a in (i / sides * math.tau for i in range(sides))]
    faces = [(0, 1 + i, 1 + (i + 1) % sides) for i in range(sides)]
    mat = bpy.data.materials.new("halo")
    mat.use_nodes = True
    mat.surface_render_method = "BLENDED"
    tree = mat.node_tree
    tree.nodes.remove(tree.nodes["Principled BSDF"])
    out = tree.nodes["Material Output"]
    attr = tree.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "glow"
    power = tree.nodes.new("ShaderNodeMath")
    power.operation = "POWER"
    power.inputs[1].default_value = 2.2
    tree.links.new(attr.outputs["Fac"], power.inputs[0])
    gain = tree.nodes.new("ShaderNodeMath")
    gain.operation = "MULTIPLY"
    gain.inputs[1].default_value = strength
    tree.links.new(power.outputs[0], gain.inputs[0])
    emit = tree.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = color
    tree.links.new(gain.outputs[0], emit.inputs["Strength"])
    clear = tree.nodes.new("ShaderNodeBsdfTransparent")
    add = tree.nodes.new("ShaderNodeAddShader")
    tree.links.new(clear.outputs[0], add.inputs[0])
    tree.links.new(emit.outputs[0], add.inputs[1])
    tree.links.new(add.outputs[0], out.inputs["Surface"])
    obj = mesh_object("halo", verts, faces, mat)
    glow = obj.data.attributes.new("glow", "FLOAT", "POINT")
    glow.data.foreach_set("value", [1.0] + [0.0] * sides)
    obj.visible_shadow = False
    return obj


def vapour(color, density):
    """Glowing mist on a ball: thick in the middle, nothing at the edge."""
    mat = bpy.data.materials.new("vapour")
    mat.use_nodes = True
    mat.surface_render_method = "BLENDED"
    mat.use_transparency_overlap = True
    tree = mat.node_tree
    tree.nodes.remove(tree.nodes["Principled BSDF"])
    facing = tree.nodes.new("ShaderNodeLayerWeight")
    facing.inputs["Blend"].default_value = 0.5
    soft = tree.nodes.new("ShaderNodeMapRange")
    soft.interpolation_type = "SMOOTHSTEP"
    soft.inputs["From Min"].default_value = 0.95
    soft.inputs["From Max"].default_value = 0.0
    soft.inputs["To Max"].default_value = density
    tree.links.new(facing.outputs["Facing"], soft.inputs["Value"])
    emit = tree.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = color
    emit.inputs["Strength"].default_value = 0.75
    clear = tree.nodes.new("ShaderNodeBsdfTransparent")
    mix = tree.nodes.new("ShaderNodeMixShader")
    tree.links.new(soft.outputs["Result"], mix.inputs["Fac"])
    tree.links.new(clear.outputs[0], mix.inputs[1])
    tree.links.new(emit.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], tree.nodes["Material Output"].inputs["Surface"])
    return mat


# -- the rooftop --------------------------------------------------------------

def rooftop():
    """A snowbound house. The ridge runs along x at z = 0; the street is towards -y."""
    rng = random.Random(11)
    snow = material("roofSnow", hexc(0xdfe8fb), rough=0.55, bump=(7, 0.5))
    shingle = material("shingle", hexc(0x8a5a58), rough=0.85, image=game_texture("roof"))
    siding = material("siding", hexc(0x9fb2cc), rough=0.8, image=game_texture("siding"))
    trim = material("trim", hexc(0xf1eadb), rough=0.6)
    brick = material("brick", hexc(0xd8b0a0), rough=0.85, image=game_texture("brick"))
    glass = material("glassLit", hexc(0x201408), strength=2.4, emit=hexc(0xffb656))
    dark = material("glassDark", hexc(0x10182e), rough=0.1)
    half, drop, run = 7.0, 3.2, 4.4

    for side in (-1, 1):
        # The roof deck, then a lumpy quilt of snow that stops short of the eaves.
        uv = [(0, 0), (9, 0), (9, 4), (0, 4)]
        quad = [(-half, side * run, -drop), (half, side * run, -drop), (half, 0, 0), (-half, 0, 0)]
        mesh_object("deck", quad, [(0, 1, 2, 3) if side < 0 else (3, 2, 1, 0)], shingle, False, uv)
        nx, ny = 110, 46
        verts, faces = [], []
        for j in range(ny + 1):
            v = j / ny
            for i in range(nx + 1):
                x = -half - 0.05 + (2 * half + 0.1) * i / nx
                ragged = 0.9 + 0.035 * math.sin(x * 3.1 + side) + 0.025 * math.sin(x * 8.3)
                y, z = side * run * v * ragged, -drop * v * ragged
                lump = 0.13 + 0.05 * math.sin(x * 1.3 + j * 0.21) + 0.03 * math.sin(x * 4.7 - j * 0.5)
                lump *= 1 - smooth((v - 0.86) / 0.14) * 0.8
                verts.append((x, y, z + lump))
        for j in range(ny):
            for i in range(nx):
                a = j * (nx + 1) + i
                quad = (a, a + 1, a + nx + 2, a + nx + 1)
                faces.append(quad[::-1] if side < 0 else quad)
        mesh_object("drift", verts, faces, snow)
        # Gutter, icicles and fairy lights.
        box((0, side * run, -drop - 0.08), (2 * half + 0.2, 0.16, 0.14), trim, 0.03)
        ice = material("ice", hexc(0xbfd8ff), rough=0.08, strength=0.12)
        for k in range(150):
            x = -half + k * 2 * half / 150 + rng.uniform(-0.03, 0.03)
            long = rng.uniform(0.05, 0.34) * (1 if k % 3 else 1.6)
            c = cone((x, side * (run + 0.04), -drop - 0.12), rng.uniform(0.014, 0.03), -long, ice, 6)
            c.visible_shadow = False
    colours = (0xff3b30, 0x34e06a, 0x39a0ff, 0xffd23d)
    bulbs = [material(f"bulb{i}", hexc(c), strength=7.0) for i, c in enumerate(colours)]
    for k in range(64):
        x = -half + 0.1 + k * (2 * half - 0.2) / 63
        sag = abs(math.sin(k * math.pi / 7)) * 0.13
        sphere((x, -run - 0.12, -drop - 0.22 - sag), 0.052, bulbs[k % 4], 1)

    # Gable ends, ridge cap and walls.
    for x in (-half, half):
        verts = [(x, -run, -drop), (x, run, -drop), (x, 0, 0)]
        mesh_object("gable", verts, [(0, 1, 2) if x > 0 else (2, 1, 0)], siding, False, [(0, 0), (4, 0), (2, 1.6)])
    for i in range(70):
        x = -half + i * 2 * half / 69
        sphere((x, 0, 0.11 + rng.uniform(-0.02, 0.02)), rng.uniform(0.14, 0.19), snow, 2)
    box((0, 0, -drop - 2.6), (2 * half - 0.5, 2 * run - 0.5, 5.0), siding)
    for i, x in enumerate((-4.6, -1.6, 1.6, 4.6)):
        y = -run + 0.24
        box((x, y, -drop - 1.6), (1.5, 0.08, 1.7), trim, 0.02)
        box((x, y - 0.03, -drop - 1.6), (1.3, 0.08, 1.5), glass if i in (1, 3) else dark)
        for dx, dz, w, h in ((0, 0, 0.07, 1.5), (0, 0, 1.3, 0.07)):
            box((x + dx, y - 0.09, -drop - 1.6 + dz), (w, 0.04, h), trim)
        box((x, y - 0.1, -drop - 2.5), (1.6, 0.2, 0.12), snow, 0.05)
        if i in (1, 3):
            light("AREA", (x, y - 0.35, -drop - 1.6), 40, hexc(0xffb656), 1.2, target=(x, y - 4, -drop - 3))

    # Chimney.
    box((3.9, 0.55, 0.2), (1.1, 0.9, 2.0), brick, 0.02)
    box((3.9, 0.55, 1.28), (1.3, 1.1, 0.18), trim, 0.03)
    for i in range(14):
        sphere((3.9 + rng.uniform(-0.5, 0.5), 0.55 + rng.uniform(-0.4, 0.4), 1.4), rng.uniform(0.12, 0.2), snow, 2)

    # Pines, neighbours and the ground far below.
    needle = material("needles", hexc(0x2c5a58), rough=0.9, image=game_texture("needles"))
    ground = -drop - 5.1
    box((0, 30, ground - 0.5), (260, 200, 1.0), material("ground", hexc(0xaebbe0), rough=0.7, bump=(0.5, 0.6)))

    def pine(x, y, size):
        for k in range(5):
            r = size * (1.25 - k * 0.2)
            z = ground + size * (0.5 + k * 0.72)
            cone((x, y, z), r, size * 1.25, needle, 18)
            cone((x, y, z + size * 0.62), r * 0.55, size * 0.66, snow, 18)

    for x, y, s in ((-12.5, 2, 2.2), (12, 4, 2.5), (-17, 12, 2.8), (18, 14, 2.4), (-24, 26, 3.0), (27, 30, 3.2), (-9, 18, 1.7)):
        pine(x, y, s)
    for i in range(34):
        x = rng.uniform(-70, 70)
        y = rng.uniform(28, 75)
        if abs(x) < 9:
            continue
        if i % 2:
            pine(x, y, rng.uniform(2.0, 3.4))
            continue
        w, h = rng.uniform(5, 9), rng.uniform(2.4, 3.6)
        box((x, y, ground + h / 2), (w, 4, h), material("far", hexc(0x1a2448), rough=1))
        mesh_object("farRoof", [(x - w / 2 - 0.3, y - 2.2, ground + h), (x + w / 2 + 0.3, y - 2.2, ground + h), (x, y, ground + h + 2.2)], [(0, 1, 2)], snow, False)
        for k in range(rng.randint(1, 3)):
            box((x - w / 3 + k * w / 3, y - 2.05, ground + h * 0.45), (0.7, 0.05, 0.8), glass)


def moonlight(front=1.0):
    light("SUN", (0, 8, 8), 2.6, hexc(0x9fb8ff), target=(0, 0, 3))  # from behind: the rim
    light("SUN", (-7, -9, 9), 0.75 * front, hexc(0x6f86d8), target=(0, 0, 0))  # sky fill


# -- camera and output --------------------------------------------------------

def camera(lens, focus=None, fstop=2.8):
    data = bpy.data.cameras.new("cam")
    data.lens = lens
    data.sensor_width = 36
    if focus is not None:
        data.dof.use_dof = True
        data.dof.focus_distance = focus
        data.dof.aperture_fstop = fstop
    obj = link(bpy.data.objects.new("cam", data))
    bpy.context.scene.camera = obj
    return obj


def fresh(samples=48):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 16 if DRAFT else samples
    scene.eevee.use_shadows = True
    scene.eevee.use_raytracing = True
    scene.render.resolution_x = 960 if DRAFT else 1920
    scene.render.resolution_y = 540 if DRAFT else 1080
    scene.render.image_settings.file_format = "PNG"
    scene.render.hair_type = "STRIP"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    return scene


def run(name, seconds, build):
    if ONLY and name not in ONLY:
        return
    scene = fresh()
    update = build()
    out = os.path.join(CACHE, "cg_out", name)
    os.makedirs(out, exist_ok=True)
    count = round(seconds * FPS)
    for f in FRAMES or range(count):
        if f >= count:
            continue
        update(f / FPS, f)
        scene.render.filepath = os.path.join(out, f"{f:05d}.png")
        bpy.ops.render.render(write_still=True)
        print(f"CG {name} {f + 1}/{count}", flush=True)


# -- shots --------------------------------------------------------------------

def moonrise():
    """Crane up from a warm window to the moon; something large crosses it."""
    sky()
    rooftop()
    moonlight()
    at = Vector((6.5, 70, 15))
    moon(at, 9.5)
    halo(at + Vector((0, 2, 0)), 30, hexc(0x8ea6ff), 0.55, (0, -1, 0))
    flakes = Snow(2600, (-14, -13, -9), (14, 10, 9), 0.022)
    cat = Cougar("leap", fur=20000)
    cam = camera(34, focus=16, fstop=4)
    start, end = Vector((-0.6, -15.5, -4.4)), Vector((-0.6, -17.5, 1.2))

    def update(t, f):
        cam.location = start.lerp(end, smooth(t / 3.6))
        aim(cam, keys(t, [(0, (-0.2, 0, -4.4)), (3.4, (1.6, 0, 2.4)), (5.0, (1.9, 0, 2.7))]))
        flakes.update(t)
        # The leap: along an arc that crosses the face of the moon.
        k = (t - 2.55) / 2.1
        toward = (at - end).normalized()
        centre = end + toward * 21
        arc = Vector(((k - 0.5) * 12.5, 0, math.sin(max(0, min(1, k)) * math.pi) * 2.0 - 2.9))
        cat.place(centre + arc, heading=-math.pi / 2, scale=2.0)
        cat.holder.rotation_euler = (0, keys(k, [(0, -0.3), (1, 0.34)]), -math.pi / 2)
        cat.holder.hide_render = not 0 <= k <= 1.05
        for child in cat.holder.children:
            child.hide_viewport = False
            if not 0 <= k <= 1.05:
                child.hide_render = True
        if 0 <= k <= 1.05:
            cat.fur.obj.hide_render = False
            cat.set((t - 2.55) * FPS)

    return update


def ridge():
    """Black against the moon on the ridge. It turns its head to us."""
    sky()
    rooftop()
    at = Vector((1.2, 60, 6.5))
    moon(at, 10)
    halo(at + Vector((0, 2, 0)), 26, hexc(0x9fb4ff), 0.6, (0, -1, 0))
    light("SUN", (0, 8, 5), 4.5, hexc(0xaec4ff), target=(0, 0, 1))
    light("SUN", (-6, -8, 4), 0.16, hexc(0x5a6ec0), target=(0, 0, 0))
    light("POINT", (-1.6, -2.4, 0.4), 8, hexc(0x7f9cff), 0.6)
    flakes = Snow(1400, (-9, -9, -4), (9, 8, 7), 0.017, seed=8)
    cat = Cougar("ridge", eye_glow=1.6)
    cat.place((0, 0, 0.17), heading=-math.pi / 2 - 0.12, scale=1.15)
    cam = camera(62, focus=8.4, fstop=2.2)

    def update(t, f):
        k = smooth(t / 3.9)
        cam.location = Vector((0.4, -9.6, -0.35)).lerp(Vector((0.55, -7.4, 0.12)), k)
        aim(cam, (0.2, 0, keys(t, [(0, 1.25), (3.9, 1.12)])))
        cam.data.dof.focus_distance = (cam.location - Vector((0, 0, 0.9))).length
        flakes.update(t + 20)
        cat.set(f)

    return update


def eyes():
    """Total dark. Two eyes open, find us, and narrow."""
    sky(top=0x010209, horizon=0x030616, stars=0)
    cat = Cougar("eyes", eye_glow=2.3, fur=110000, length=0.022)
    cat.place((0, 0, 0), heading=math.pi)
    centre = cat.world(cat.eye_centre())
    light("AREA", centre + Vector((1.1, 0.5, 0.45)), 2.4, hexc(0x6d8cff), 0.35, target=centre)
    light("AREA", centre + Vector((-1.2, 0.35, -0.1)), 1.2, hexc(0x3550b8), 0.35, target=centre)
    light("AREA", centre + Vector((0.1, -1.4, -0.9)), 0.35, hexc(0xff9a50), 0.5, target=centre)
    light("AREA", centre + Vector((0.0, -1.2, 0.9)), 0.8, hexc(0x8ea0ff), 0.8, target=centre)
    flakes = Snow(90, (-1.2, -1.6, -0.2), (1.2, 0.1, 2.2), 0.005, fall=0.12, wind=0.05, strength=0.15)
    cam = camera(105, focus=1.7, fstop=1.6)

    def update(t, f):
        k = smooth(t / 2.6)
        cam.location = centre + Vector((0.04, -keys(t, [(0, 1.92), (2.6, 1.56)]), 0.1))
        aim(cam, centre + Vector((0, 0, -0.004 - 0.008 * k)))
        cam.data.dof.focus_distance = (cam.location - centre).length - 0.02
        flakes.update(t)
        cat.set(f)

    return update


def roar():
    """The scream from the roof."""
    sky()
    rooftop()
    at = Vector((-9, 62, 24))
    moon(at, 10)
    halo(at + Vector((0, 2, 0)), 30, hexc(0x9fb4ff), 0.6, (0.14, -1, -0.38))
    light("SUN", (3, 8, 6), 4.2, hexc(0xaec4ff), target=(0, 0, 1))
    light("AREA", (2.4, -2.6, 1.6), 55, hexc(0xbccaff), 2.0, target=(0, 0, 1))
    light("AREA", (-2.8, -1.6, -0.2), 22, hexc(0xff9d55), 1.0, target=(0, 0, 1))
    flakes = Snow(1500, (-8, -7, -3), (8, 6, 6), 0.016, wind=2.4, fall=0.9, seed=4)
    cat = Cougar("roar", eye_glow=1.1)
    cat.place((0, 0, 0.17), heading=math.pi - 0.42, scale=1.2)
    cam = camera(48, focus=3.6, fstop=2.4)
    mist = vapour(hexc(0xdfe8ff), 0.1)
    puffs = [sphere((0, 0, -20), 1.0, mist, 3) for _ in range(46)]
    rng = random.Random(9)
    seeds = [(rng.uniform(0, 1), rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(0.7, 1.3)) for _ in puffs]

    def update(t, f):
        loud = smooth((t - 0.75) / 0.2) * (1 - smooth((t - 3.3) / 0.3))
        shake = Vector((math.sin(t * 71), 0, math.sin(t * 57 + 1))) * 0.028 * loud
        cam.location = Vector((0.55, -keys(t, [(0, 4.5), (0.7, 4.3), (1.0, 3.55), (3.9, 3.3)]), 0.8)) + shake
        aim(cam, Vector((0.14, -0.1, keys(t, [(0, 1.0), (1.0, 1.24)]))) + shake * 0.5, roll=keys(t, [(0, 0.0), (1.1, -0.07)]))
        cam.data.dof.focus_distance = (cam.location - cat.world((0, 0.6, 0.95))).length
        flakes.update(t + 5)
        cat.set(f)
        mouth = cat.world((0, 0.74, 0.8))
        forward = (cat.world((0, 1.7, 0.95)) - mouth).normalized()
        side = forward.orthogonal().normalized()
        up = forward.cross(side)
        for puff, (offset, a, b, speed) in zip(puffs, seeds):
            age = (t * 1.5 * speed + offset) % 1.0
            puff.hide_render = loud < 0.05
            puff.location = mouth + forward * age * 0.9 + (side * a + up * b) * age * 0.34
            s = (0.018 + age * 0.1) * loud
            puff.scale = (s, s, s)

    return update


def lick():
    """One last look: a raised brow and a lick of the chops."""
    sky(top=0x0a0614, horizon=0x1c0e26, stars=0)
    cat = Cougar("lick", eye_glow=0.55, fur=100000, length=0.022)
    cat.place((0, 0, 0), heading=math.pi - 0.16)
    centre = cat.world(cat.eye_centre()) + Vector((0, 0, -0.08))
    light("AREA", centre + Vector((1.0, -0.9, 0.6)), 17, hexc(0xffc98a), 0.8, target=centre)
    light("AREA", centre + Vector((-1.3, 0.5, 0.3)), 26, hexc(0x5d7cff), 0.6, target=centre)
    light("AREA", centre + Vector((-0.5, -1.4, -0.5)), 4, hexc(0x9fb0ff), 1.0, target=centre)
    flakes = Snow(160, (-1.4, -1.6, -0.4), (1.4, 1.2, 2.4), 0.006, fall=0.2, wind=0.1, strength=0.3)
    cam = camera(78, focus=2.0, fstop=2.0)

    def update(t, f):
        cam.location = centre + Vector((0.05, -keys(t, [(0, 2.25), (2.2, 1.9)]), 0.03))
        aim(cam, centre)
        cam.data.dof.focus_distance = (cam.location - centre).length - 0.08
        flakes.update(t + 3)
        cat.set(f)

    return update


PROPS = {}


def prop(name, at, turn=0.0, scale=1.0, tip=(0.0, 0.0)):
    """A piece of the game's furniture, wearing the game's own painted textures."""
    if not PROPS or name not in bpy.data.objects:
        PROPS.clear()
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "public/models/props.glb"))
        for o in set(bpy.data.objects) - before:
            PROPS[o.name] = o
            o.hide_render = True
        for mat in [m for m in bpy.data.materials if m.name in {s.material.name for o in PROPS.values() if o.type == "MESH" for s in o.material_slots if s.material}]:
            key = mat.name
            path = os.path.join(CACHE, "tex", key + ".png")
            shiny = {"gloss": 0.18, "metal": 0.25, "oak": 0.42, "leather": 0.4, "candy": 0.25, "white": 0.5}.get(key, 0.8)
            made = material("prop_" + key, rough=shiny, image=bpy.data.images.load(path) if os.path.exists(path) else None, attribute="Color",
                            strength=9.0 if key == "glow" else 0.0, sheen=0.3 if key in {"fabric", "knit", "fur"} else 0.0)
            mat.user_remap(made)
    source = PROPS[name]
    obj = link(source.copy())
    obj.hide_render = False
    obj.location = at
    obj.rotation_mode = "XYZ"
    obj.rotation_euler = (tip[0], tip[1], turn)
    obj.scale = (scale,) * 3
    return obj


def parlour(seed=3):
    """The living room at the worst possible moment."""
    rng = random.Random(seed)
    wall = material("wall", rough=0.85, image=game_texture("wallpaperBlue"))
    floor = material("floor", hexc(0xd9b48a), rough=0.32, image=game_texture("parquet"))
    trim = material("trim", hexc(0xe6d3b4), rough=0.5)
    panel = material("panel", hexc(0x8a4e38), rough=0.5, image=game_texture("panel"))
    mesh_object("floor", [(-7, -6, 0), (7, -6, 0), (7, 4, 0), (-7, 4, 0)], [(0, 1, 2, 3)], floor, False, [(0, 0), (8, 0), (8, 6), (0, 6)])
    mesh_object("back", [(-7, 4, 0), (7, 4, 0), (7, 4, 14), (-7, 4, 14)], [(0, 1, 2, 3)], wall, False, [(0, 0), (9, 0), (9, 9.3), (0, 9.3)])
    for x, sx in ((-4.2, 1), (4.2, -1)):
        quad = [(x, -6, 0), (x, 4, 0), (x, 4, 14), (x, -6, 14)]
        mesh_object("side", quad, [(0, 1, 2, 3)], wall, False, [(0, 0), (6, 0), (6, 9.3), (0, 9.3)])
    box((0, 3.95, 0.5), (14, 0.08, 1.0), panel)
    box((0, 3.92, 1.03), (14, 0.14, 0.07), trim, 0.02)
    box((0, 3.92, 0.09), (14, 0.12, 0.18), trim, 0.02)
    prop("rug", (0.1, 0.4, 0.01), 0.12, 1.7)
    return rng


def cover(cut=False):
    """The picture on the box. See art/box/README.md for what it is copying."""
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = (660, 930) if DRAFT else (1560, 2196)
    if "--fine" in FLAGS:
        scene.render.engine = "CYCLES"
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for device in prefs.devices:
            device.use = True
        scene.cycles.device = "GPU"
        scene.cycles.samples = 24 if DRAFT else 32 if cut else 64
        scene.cycles.use_denoising = True
    world = bpy.data.worlds.new("night")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = hexc(0x2a3570)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.15
    scene.world = world
    parlour()
    prop("fireplace", (0.15, 3.62, 0), 0, 1.35)
    prop("garland", (0.15, 3.2, 2.05), 0, 1.35)
    prop("tree", (-2.5, 2.3, 0), 0.4, 1.5, tip=(0.05, 0.16))
    prop("presents", (-1.9, 1.0, 0), 0.5, 1.3)
    prop("armchair", (2.75, 1.9, 0), -0.6, 1.3)
    prop("floorLamp", (2.9, 3.0, 0), 0, 1.35)

    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.view_settings.look = "None"
    warm, cold = hexc(0xff8a3c), hexc(0x5f7dff)
    light("AREA", (0.15, 2.9, 0.9), 520, warm, 1.4, target=(0, -1, 1.2))
    # Key from high on the right, cold rim from the window side, warm rim from the fire side.
    light("AREA", (1.9, -3.7, 3.7), 190, hexc(0xfff0dc), 1.6, target=(-0.1, -0.8, 1.3))
    light("AREA", (-3.2, -0.2, 2.8), 520, cold, 1.3, target=(0, -0.6, 1.3))
    light("AREA", (3.3, 1.0, 3.2), 620, hexc(0xff9440), 1.0, target=(0.2, -0.4, 1.8))
    light("AREA", (-0.5, -4.4, 0.5), 22, hexc(0x9fb4ff), 2.0, target=(-0.2, -1, 1.2))

    cat = Cougar("coverCat", eye_glow=0.9, fur=0 if "--bare" in FLAGS else 620000, length=0.015, fine=0.42)
    cat.place((0.06, 0.5, 0.3), heading=math.pi, scale=2.05)
    cat.holder.rotation_euler = (-0.02, 0.0, math.pi + 0.1)
    kid = Cougar("coverKid", eye_glow=0.2, fur=0)
    kid.place((-0.4, -1.86, 0.06), heading=math.pi - 0.2, scale=1.0)
    # The hat is separate cones that only just touch, so rounding them would part them.
    cat.refine(keep=("tex_3",))
    kid.refine()
    cam = camera(19.8, focus=2.2, fstop=11.0)
    cam.data.shift_y = 0.085

    # The fire it came through, and what is left of the hearth.
    rng = random.Random(8)
    fire = bpy.data.materials.new("fire")
    fire.use_nodes = True
    tree = fire.node_tree
    tree.nodes.remove(tree.nodes["Principled BSDF"])
    fire.surface_render_method = "BLENDED"
    grad = tree.nodes.new("ShaderNodeAttribute")
    grad.attribute_name = "heat"
    glow = tree.nodes.new("ShaderNodeEmission")
    glow.inputs[1].default_value = 1.5
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = hexc(0xe81c00), hexc(0xffc81e)
    ramp.color_ramp.elements.new(0.45).color = hexc(0xff6a00)
    clear = tree.nodes.new("ShaderNodeBsdfTransparent")
    mix = tree.nodes.new("ShaderNodeMixShader")
    tree.links.new(grad.outputs["Fac"], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], glow.inputs[0])
    tree.links.new(grad.outputs["Alpha"], mix.inputs[0])
    tree.links.new(clear.outputs[0], mix.inputs[1])
    tree.links.new(glow.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], tree.nodes["Material Output"].inputs["Surface"])
    for i in range(30):
        # Licks of flame: ribbons that taper, curl and thin out towards the tip.
        x, y, tall = 0.15 + rng.uniform(-0.62, 0.62), 3.25 - rng.uniform(0, 0.75), rng.uniform(0.6, 1.75)
        wide, bend, phase = rng.uniform(0.1, 0.24), rng.uniform(-0.35, 0.35), rng.uniform(0, 6)
        verts, faces, heat = [], [], []
        for k in range(17):
            v = k / 16
            w = wide * (math.sin(math.pi * min(1, v * 0.8 + 0.2)) ** 0.8) * (1 - v * 0.6) * (0 if k == 16 else 1)
            cx = x + bend * v * v + math.sin(v * 7 + phase) * 0.09 * v
            for side in (-1, 0, 1):
                verts.append((cx + side * w, y - v * v * 0.5, 0.15 + tall * v))
                hot = max(0.0, (1 - v * 1.1)) * (1 if side == 0 else 0.45)
                heat.append((hot, hot, hot, (1.0 if side == 0 else 0.12) * (1 - v) ** 0.5))
        for k in range(16):
            for j in (0, 1):
                q = k * 3 + j
                faces.append((q, q + 1, q + 4, q + 3))
        lick_ = mesh_object("flame", verts, faces, fire)
        attr = lick_.data.attributes.new("heat", "FLOAT_COLOR", "POINT")
        attr.data.foreach_set("color", [c for h in heat for c in h])
        lick_.visible_shadow = False
    brick = material("loose", hexc(0x9c3f2c), rough=0.85, bump=(30, 0.5))
    ember = material("ember", hexc(0xff7a20), emit=hexc(0xff6a10), strength=2.2)
    for x, y, z, big in ((-1.15, -1.3, 2.35, 1.0), (1.15, -1.7, 0.62, 1.0), (1.45, 0.2, 1.0, 1.2), (-1.5, 0.6, 1.5, 1.1), (1.0, 1.6, 0.5, 1.2), (-0.75, 1.9, 0.5, 1.1),
                         (1.7, 1.3, 2.9, 1.2), (-1.2, 1.9, 2.7, 1.2), (0.75, 2.3, 0.25, 1.2), (-0.35, 2.2, 0.15, 1.0), (1.35, -0.6, 0.12, 1.0), (1.85, 0.5, 1.75, 1.0)):
        b = box((x, y, z), (0.24 * big, 0.12 * big, 0.09 * big), brick, 0.012)
        b.rotation_euler = [rng.uniform(0, 6) for _ in range(3)]
    for i in range(170):
        sphere((rng.uniform(-2.2, 2.4), rng.uniform(-2.2, 2.8), rng.uniform(0.1, 3.6)), rng.uniform(0.004, 0.013), ember, 2).visible_shadow = False

    def update(t, f):
        cam.location = Vector((0.1, -3.6, 0.8))
        aim(cam, Vector((0.06, 0, 1.95)), roll=-0.1)
        cam.data.dof.focus_distance = 2.3
        cat.set(0)
        kid.set(0)

    if cut:
        # Just the cougar on clear film, so its hat and claws can hang in front of the logo.
        scene.render.film_transparent = True
        for o in bpy.data.objects:
            if o.type == "MESH" and o not in cat.objects:
                o.visible_camera = False
    return update


def woff_to_ttf(source, target):
    """Blender cannot read web fonts, but a WOFF file is only a zipped TrueType."""
    with open(source, "rb") as f:
        data = f.read()
    flavor, = struct.unpack(">I", data[4:8])
    count, = struct.unpack(">H", data[12:14])
    tables = []
    for i in range(count):
        tag, offset, comp, orig, checksum = struct.unpack(">4sIIII", data[44 + i * 20:64 + i * 20])
        raw = data[offset:offset + comp]
        tables.append((tag, checksum, zlib.decompress(raw) if comp < orig else raw))
    power = 2 ** int(math.log2(count))
    header = struct.pack(">IHHHH", flavor, count, power * 16, int(math.log2(power)), count * 16 - power * 16)
    offset = 12 + 16 * count
    records, body = b"", b""
    for tag, checksum, raw in tables:
        records += struct.pack(">4sIII", tag, checksum, offset + len(body), len(raw))
        body += raw + b"\0" * (-len(raw) % 4)
    with open(target, "wb") as f:
        f.write(header + records + body)


# -- the logo -----------------------------------------------------------------

RIPS = []


def rip_image():
    """Three claw marks, seen from the front: red is the gash, green the torn lip round it."""
    if "rips" in bpy.data.images:
        return bpy.data.images["rips"]
    w, h = 1536, 1024
    x, z = np.meshgrid(np.linspace(0, 6, w), np.linspace(-2, 2, h))
    gash, lip = np.zeros((h, w)), np.zeros((h, w))
    lean = 0.52
    along, across = np.array([-math.sin(lean), -math.cos(lean)]), np.array([math.cos(lean), -math.sin(lean)])
    for i, (cx, cz, length, width) in enumerate(((2.55, -0.4, 2.3, 0.066), (3.12, -0.42, 2.9, 0.085), (3.68, -0.5, 2.4, 0.066))):
        u = ((x - cx) * along[0] + (z - cz) * along[1]) / length + 0.5
        s = np.sin(np.clip(u, 0, 1) * math.pi)
        d = np.abs((x - cx) * across[0] + (z - cz) * across[1] - (s - 0.6) * 0.16)
        # Ragged, as if through hard candy.
        rag = 0.012 * np.sin(u * 61 + i) + 0.008 * np.sin(u * 143 + 2 * i)
        edge = width * s ** 0.7 + rag * s - d
        gash = np.maximum(gash, np.clip(edge * 130 + 0.5, 0, 1))
        lip = np.maximum(lip, np.clip((edge + 0.034 * s) * 130 + 0.5, 0, 1))
    image = bpy.data.images.new("rips", w, h, float_buffer=True, is_data=True)
    image.pixels.foreach_set(np.stack([gash, lip, gash * 0, gash * 0 + 1], -1).astype(np.float32).ravel())
    return image


def rippable(mat):
    """Lets the claw marks go right through a material. RIPS holds the switches."""
    tree = mat.node_tree
    bsdf = tree.nodes["Principled BSDF"]
    geo = tree.nodes.new("ShaderNodeNewGeometry")
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    u, v = tree.nodes.new("ShaderNodeMapRange"), tree.nodes.new("ShaderNodeMapRange")
    u.inputs["From Min"].default_value, u.inputs["From Max"].default_value = 0, 6
    v.inputs["From Min"].default_value, v.inputs["From Max"].default_value = -2, 2
    join = tree.nodes.new("ShaderNodeCombineXYZ")
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image, tex.extension = rip_image(), "CLIP"
    parts = tree.nodes.new("ShaderNodeSeparateColor")
    switch = tree.nodes.new("ShaderNodeValue")
    switch.outputs[0].default_value = 1
    RIPS.append(switch)
    tree.links.new(geo.outputs["Position"], split.inputs[0])
    tree.links.new(split.outputs["X"], u.inputs["Value"])
    tree.links.new(split.outputs["Z"], v.inputs["Value"])
    tree.links.new(u.outputs[0], join.inputs[0])
    tree.links.new(v.outputs[0], join.inputs[1])
    tree.links.new(join.outputs[0], tex.inputs["Vector"])
    tree.links.new(tex.outputs["Color"], parts.inputs[0])

    def times(socket):
        node = tree.nodes.new("ShaderNodeMath")
        node.operation = "MULTIPLY"
        tree.links.new(socket, node.inputs[0])
        tree.links.new(switch.outputs[0], node.inputs[1])
        return node.outputs[0]

    keep = tree.nodes.new("ShaderNodeMath")
    keep.operation = "SUBTRACT"
    keep.inputs[0].default_value = 1
    tree.links.new(times(parts.outputs["Red"]), keep.inputs[1])
    tree.links.new(keep.outputs[0], bsdf.inputs["Alpha"])
    lip = times(parts.outputs["Green"])
    for name in ("Base Color", "Emission Color"):
        socket = bsdf.inputs[name]
        mix = tree.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        if socket.links:
            tree.links.new(socket.links[0].from_socket, mix.inputs[6])
        else:
            mix.inputs[6].default_value = socket.default_value
        mix.inputs[7].default_value = hexc(0xfffbe6)
        tree.links.new(lip, mix.inputs["Factor"])
        tree.links.new(mix.outputs[2], socket)
    mat.surface_render_method = "DITHERED"
    return mat


def gradient(name, stops, low, high, rough=0.2, glow=0.38):
    """Glossy plastic, shaded from bottom to top of the letter it is on."""
    mat = material(name, rough=rough)
    tree = mat.node_tree
    bsdf = tree.nodes["Principled BSDF"]
    coord = tree.nodes.new("ShaderNodeTexCoord")
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    span = tree.nodes.new("ShaderNodeMapRange")
    span.inputs["From Min"].default_value = low
    span.inputs["From Max"].default_value = high
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements.remove(ramp.color_ramp.elements[1])
    for i, (at, colour) in enumerate(stops):
        e = ramp.color_ramp.elements[0] if i == 0 else ramp.color_ramp.elements.new(at)
        e.position = at
        e.color = hexc(colour)
    tree.links.new(coord.outputs["Object"], split.inputs[0])
    tree.links.new(split.outputs["Y"], span.inputs["Value"])
    tree.links.new(span.outputs[0], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], bsdf.inputs["Base Color"])
    tree.links.new(ramp.outputs[0], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = glow
    bsdf.inputs["Coat Weight"].default_value = 0.35
    bsdf.inputs["Coat Roughness"].default_value = 0.08
    return rippable(mat)


def to_mesh(obj):
    """Bakes a text object down to triangles, in place."""
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
    out = link(bpy.data.objects.new(obj.name, mesh))
    out.matrix_world = obj.matrix_world.copy()
    bpy.data.objects.remove(obj)
    return out


class Letter:
    """One fat letter: a glossy face in a cream rim on a deep navy slab, with snow on its shoulders."""

    def __init__(self, char, font, size, face, rim, slab, snow, seed, edge=0.055, deep=1.0):
        self.group = link(bpy.data.objects.new(char, None))
        self.size = size
        self.layers = []
        for offset, extrude, depth, bevel, mat in ((0.0, 0.10, 0.0, 0.035, face), (edge, 0.09, 0.07, 0.02, rim), (edge + 0.085, 0.2, 0.22, 0.012, slab)):
            curve = bpy.data.curves.new(char, "FONT")
            curve.body, curve.font, curve.size = char, font, size
            curve.align_x, curve.align_y = "CENTER", "CENTER"
            curve.offset = (offset - bevel * 0.5) * size * 0.55
            curve.extrude = extrude * size * 0.5
            curve.bevel_depth, curve.bevel_resolution = bevel * size, 4
            curve.materials.append(mat)
            obj = link(bpy.data.objects.new(char, curve))
            obj.rotation_euler = (math.pi / 2, 0, 0)
            obj.location = (0, depth * size, 0)
            self.layers.append(obj)
        bpy.context.view_layer.update()
        self.layers = [to_mesh(o) for o in self.layers]
        for o in self.layers:
            o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
            o.data.set_sharp_from_angle(angle=math.radians(38))
        # Growing a sharp inside corner can throw out a spike; trim to the size it should be.
        face_ = np.array([o.matrix_world @ v.co for o in self.layers[:1] for v in o.data.vertices])
        for o, grow in zip(self.layers[1:], (edge, edge + 0.085)):
            g = grow * size * 0.62
            for v in o.data.vertices:
                v.co.x = min(max(v.co.x, face_[:, 0].min() - g), face_[:, 0].max() + g)
                v.co.y = min(max(v.co.y, face_[:, 2].min() - g), face_[:, 2].max() + g)
        # Centre the letter on its own ink.
        co = np.array([o.matrix_world @ v.co for o in self.layers[1:2] for v in o.data.vertices])
        lo, hi = co.min(0), co.max(0)
        self.width, self.height = hi[0] - lo[0], hi[2] - lo[2]
        shift = Vector((-(lo[0] + hi[0]) / 2, 0, -(lo[2] + hi[2]) / 2))
        for o in self.layers:
            o.location += shift
        bpy.context.view_layer.update()
        self.cap = self.snowfall(snow, seed, deep)
        for o in self.layers + [self.cap]:
            o.parent = self.group

    def snowfall(self, mat, seed, deep):
        """Snow settled on every ledge that faces the sky, thickest in the middle, dripping at the ends."""
        rng = random.Random(seed)
        rim = self.layers[1]
        inverse = rim.matrix_world.inverted()
        s = self.size
        step = 0.035 * s
        runs, run_ = [], []
        for i in range(int(self.width / step) + 1):
            x = -self.width / 2 + i * step
            hit, at, normal, _ = rim.ray_cast(inverse @ Vector((x, 0.05 * s, 9)), inverse.to_3x3() @ Vector((0, 0, -1)))
            at = rim.matrix_world @ at if hit else None
            flat = hit and (rim.matrix_world.to_3x3() @ normal).normalized().z > 0.72 and at.z > self.height * 0.08
            if flat and (not run_ or abs(at.z - run_[-1].z) < 0.09 * s):
                run_.append(at)
            else:
                if len(run_) > 3:
                    runs.append(run_)
                run_ = [at] if flat else []
        if len(run_) > 3:
            runs.append(run_)
        balls = bpy.data.metaballs.new("snow")
        balls.resolution = balls.render_resolution = 0.022 * s
        balls.threshold = 0.25
        for points in runs:
            n = len(points)
            for i, p in enumerate(points):
                u = i / (n - 1)
                fat = (0.055 + 0.05 * math.sin(u * math.pi) ** 0.6 + rng.uniform(-0.008, 0.012)) * s * deep
                for y in (-0.07, 0.03, 0.12):
                    e = balls.elements.new()
                    e.co = (p.x, y * s, p.z + fat * 0.25)
                    e.radius = fat * 1.35
                # A drip hanging down over the face now and then.
                if rng.random() < 0.3 and 0.05 < u < 0.95:
                    for k in range(rng.randint(2, 4)):
                        e = balls.elements.new()
                        e.co = (p.x, -0.095 * s, p.z - (0.02 + k * 0.035) * s)
                        e.radius = (0.075 - k * 0.011) * s * deep
        obj = link(bpy.data.objects.new(f"snow{seed}", balls))
        if not balls.elements:
            return obj
        bpy.context.view_layer.update()
        mesh = to_mesh(obj)
        mesh.data.materials.clear()
        mesh.data.materials.append(mat)
        mesh.data.polygons.foreach_set("use_smooth", [True] * len(mesh.data.polygons))
        return mesh

    def put(self, x, z, tilt=0.0, turn=0.0, y=0.0):
        self.home = Vector((x, y, z))
        self.tilt = (0, tilt, turn)
        self.group.location = self.home
        self.group.rotation_euler = self.tilt


class Streak:
    """The flash of one claw going past: drawn on from the top, gone from the top."""

    STEPS, LEAN = 24, 0.52

    def __init__(self, i, mat):
        n = self.STEPS
        self.i = i
        faces = [(2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2) for k in range(n)]
        self.obj = mesh_object("streak", [Vector((0, 0, 0))] * (2 * n + 2), faces, mat, False)

    def set(self, t):
        """`t` runs from 0, as the claw lands, to 1, when the light has gone."""
        self.obj.hide_render = not 0 < t < 1
        if self.obj.hide_render:
            return
        head, tail = min(1, t * 2.6), max(0, t * 1.7 - 0.7)
        along = Vector((-math.sin(self.LEAN), 0, -math.cos(self.LEAN)))
        across = Vector((math.cos(self.LEAN), 0, -math.sin(self.LEAN)))
        co = []
        for k in range(self.STEPS + 1):
            u = tail + (head - tail) * k / self.STEPS
            bow = math.sin(u * math.pi)
            p = Vector((3.12 + self.i * 0.57, -0.5, -0.42)) + along * (u - 0.5) * 5.4 + across * (bow - 0.6) * 0.2
            w = 0.15 * math.sin(k / self.STEPS * math.pi) ** 0.7
            co += [*(p + across * w), *(p - across * w)]
        self.obj.data.vertices.foreach_set("co", co)
        self.obj.data.update()


class Shards:
    """Splinters thrown off by a blow. Each bit flies, spins and falls out of shot."""

    def __init__(self, count, mats, seed, start, spread, size, push):
        rng = random.Random(seed)
        self.bits = []
        for i in range(count):
            s = size * rng.uniform(0.5, 1.5)
            verts = [Vector((rng.uniform(-1, 1), rng.uniform(-0.4, 0.4), rng.uniform(-1, 1))) * s for _ in range(4)]
            obj = mesh_object("shard", verts, [(0, 1, 2), (0, 2, 3), (0, 3, 1), (1, 3, 2)], mats[i % len(mats)], False)
            at = start(rng)
            away = Vector((rng.uniform(-1, 1), rng.uniform(-1.3, -0.3), rng.uniform(-0.5, 1.2))) * spread + push(at)
            self.bits.append((obj, at, away, Vector([rng.uniform(-14, 14) for _ in range(3)])))

    def set(self, t):
        for obj, at, away, spin in self.bits:
            obj.hide_render = not 0 < t < 1.5
            obj.location = at + away * t + Vector((0, 0, -5.2 * t * t))
            obj.rotation_euler = spin * t
            obj.scale = [max(0.0, 1 - t * 0.6)] * 3


def wreath(radius, thick, seed=4):
    """A fat ring of fir with lights and berries: the O the cougar comes through."""
    rng = random.Random(seed)
    group = link(bpy.data.objects.new("wreath", None))
    parts = []
    # Built facing us: the ring lies in the x-z plane.
    verts, faces = [], []
    a, b = 48, 14
    for i in range(a):
        for j in range(b):
            t, p = i / a * math.tau, j / b * math.tau
            r = radius + math.cos(p) * thick * 0.72
            verts.append((math.cos(t) * r, math.sin(p) * thick * 0.72, math.sin(t) * r))
            faces.append((i * b + j, i * b + (j + 1) % b, ((i + 1) % a) * b + (j + 1) % b, ((i + 1) % a) * b + j))
    parts.append(mesh_object("ring", verts, faces, material("firDark", hexc(0x0b4a2c), rough=0.8)))
    greens = [material(f"fir{i}", hexc(c), rough=0.45, strength=0.06) for i, c in enumerate((0x12793f, 0x1f9a4c, 0x3fbf5b))]
    leaves = [([], []) for _ in greens]
    for i in range(620):
        t = i / 620 * math.tau * 7 + rng.uniform(-0.05, 0.05)
        p = rng.uniform(-2.9, 0.35)
        out = Vector((math.cos(t) * math.cos(p), math.sin(p), math.sin(t) * math.cos(p)))
        ring = Vector((math.cos(t), 0, math.sin(t)))
        tangent = Vector((-math.sin(t), 0, math.cos(t)))
        base = ring * radius + out * thick * 0.6
        tip = (out * 0.75 + tangent * rng.uniform(0.5, 1.0)).normalized()
        side = tip.cross(out).normalized()
        up = side.cross(tip)
        n, w = thick * rng.uniform(0.62, 0.92), thick * rng.uniform(0.13, 0.19)
        v, f = leaves[rng.choice((0, 0, 1, 1, 2))]
        o = len(v)
        v += [base, base + tip * n * 0.45 + side * w, base + tip * n * 0.45 + up * w * 0.8, base + tip * n * 0.45 - side * w, base + tip * n]
        f += [(o, o + 1, o + 2), (o, o + 2, o + 3), (o + 1, o + 4, o + 2), (o + 2, o + 4, o + 3)]
    for (v, f), mat in zip(leaves, greens):
        parts.append(mesh_object("fir", v, f, mat, False))
    bulbs = [material(f"bulb{i}", hexc(c), rough=0.08, strength=1.1) for i, c in enumerate((0xff3030, 0xffc531, 0x4fb4ff, 0xff7be0))]
    for i in range(14):
        t = (i + 0.5) / 14 * math.tau
        if -2.25 < math.atan2(math.sin(t), math.cos(t)) < -0.9:
            continue
        r = radius + thick * (0.35 if i % 2 else -0.15)
        parts.append(sphere((math.cos(t) * r, -thick * 0.98, math.sin(t) * r), thick * 0.23, bulbs[i % 4], 3))
    # The dark it comes out of.
    dark = material("hole", hexc(0x07051c), rough=1)
    disc = [(math.cos(i / 40 * math.tau) * radius, thick * 0.3, math.sin(i / 40 * math.tau) * radius) for i in range(40)]
    parts.append(mesh_object("hole", disc, [tuple(range(40))], dark, False))
    for p in parts:
        p.parent = group
    return group


def tail_piece(points, width, coat, tip):
    """The other end of the cougar, hooked out from behind the last letter."""
    p = np.array(points, dtype=float)
    p = np.vstack([p[0] * 2 - p[1], p, p[-1] * 2 - p[-2]])
    path = []
    for i in range(1, len(p) - 2):
        for u in np.linspace(0, 1, 14, endpoint=i == len(p) - 3):
            a, b, c, d = p[i - 1:i + 3]
            path.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
    path = np.array(path)
    sides, n = 20, len(path)
    verts = []
    for i in range(n):
        t = Vector((path[min(i + 1, n - 1)] - path[max(i - 1, 0)])[:3]).normalized()
        side = t.cross(Vector((0, 1, 0))).normalized()
        up = side.cross(t)
        for k in range(sides):
            a = k / sides * math.tau
            verts.append(Vector(path[i][:3]) + (side * math.cos(a) + up * math.sin(a)) * width * path[i][3])
    faces = [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for i in range(n - 1) for k in range(sides)]
    faces.append(tuple(range((n - 1) * sides, n * sides)))
    obj = mesh_object("tail", verts, faces, coat)
    obj.data.materials.append(tip)
    dark = [1 if (f // sides) > n * 0.68 else 0 for f in range(len(faces))]
    obj.data.polygons.foreach_set("material_index", dark)
    return obj


class Title:
    """Everything in the logo, put together and standing still."""

    HEAD = 2.34
    HOLE = Vector((-1.98, 0, -0.42))

    def __init__(self, sequence):
        ttf = os.path.join(CACHE, "lilita.ttf")
        if not os.path.exists(ttf):
            woff_to_ttf(os.path.join(ROOT, "node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff"), ttf)
        font = bpy.data.fonts.load(ttf)
        gold = gradient("gold", ((0, 0xe0331a), (0.3, 0xff7a12), (0.62, 0xffc21c), (1, 0xfff27a)), -0.75, 0.8)
        ice = gradient("ice", ((0, 0x58b4ff), (0.45, 0xc9ecff), (0.6, 0xffffff), (1, 0xffffff)), -0.32, 0.32, glow=0.2)
        cream = rippable(material("cream", hexc(0xfff3d6), rough=0.25, strength=0.22))
        berry = material("berry", hexc(0xe0142c), rough=0.3, strength=0.35)
        slab = material("slab", hexc(0x1a0f4a), rough=0.35)
        snow = material("cap", hexc(0xf3f8ff), rough=0.55, strength=0.42)

        # COUGAR: big at both ends, bouncing along an arch, each letter with its own lean.
        self.big = []
        x = 0.0
        plan = (("C", 2.95, -0.13, -0.1), ("O", 0, 0, 0), ("U", 2.35, 0.06, 0.02), ("G", 2.5, -0.05, -0.06), ("A", 2.5, 0.05, 0.03), ("R", 3.0, 0.12, -0.12))
        x = self.HOLE.x + 1.1
        for i, (char, size, tilt, dz) in enumerate(plan):
            if char == "O":
                continue
            letter = Letter(char, font, size, gold, cream, slab, snow, 20 + i, deep=0.62)
            if char == "C":
                letter.put(self.HOLE.x - 0.98 - letter.width / 2, -0.62 + dz, tilt, 0.12)
            else:
                letter.put(x + letter.width / 2, -0.5 + dz, tilt, -0.03 * i, y=0.05 * (i % 2))
                x += letter.width - 0.02 * size
            self.big.append(letter)
        # THE and CHRISTMAS sit either side of the hat, on the same arch.
        self.small = []
        c = self.big[0].home.x
        for word, size, centre, level, bend in (("THE", 1.02, c + 0.08, 1.12, 0.03), ("CHRISTMAS", 1.3, 1.92, 1.3, 0.05)):
            row = [Letter(ch, font, size * (1.1 if k in (0, len(word) - 1) else 1), ice, berry, slab, snow, 60 + k + len(word), edge=0.075, deep=0.85) for k, ch in enumerate(word)]
            total = sum(l.width for l in row) - 0.03 * size * (len(row) - 1)
            at = centre - total / 2
            for k, l in enumerate(row):
                u = (at + l.width / 2 - centre) / (total / 2)
                hop = 0.045 * (1 if k % 2 else -1)
                l.put(at + l.width / 2, level + 0.2 * (1 - u * u) + hop, u * bend * 3 + (0.05 if k % 2 else -0.05), 0, y=-0.12)
                at += l.width - 0.03 * size
            self.small.append(row)

        self.wreath = wreath(0.88, 0.27)
        self.wreath.location = self.HOLE
        self.cat = Cougar(sequence, eye_glow=0.55, fur=0)
        self.cat.place(self.HOLE + Vector((0, 0.26, -0.86 * self.HEAD)), heading=math.pi, scale=self.HEAD)
        for part in self.cat.parts:
            part.warp = lambda p, soft=part.info["texture"] is not None: self.squeeze(p, soft)
        # A toy, not an animal: brighter than life.
        for obj in self.cat.objects:
            tree = obj.data.materials[0].node_tree
            bsdf = tree.nodes["Principled BSDF"]
            glow, paint = bsdf.inputs["Emission Strength"], bsdf.inputs["Base Color"]
            if glow.default_value < 0.4:
                glow.default_value = 0.4
                if paint.links:
                    tree.links.new(paint.links[0].from_socket, bsdf.inputs["Emission Color"])

        r = self.big[-1]
        right = r.home.x + r.width / 2
        coat, tip = material("tailCoat", hexc(0xd9924a), rough=0.6, strength=0.06), material("tailTip", hexc(0x4a2a1c), rough=0.7)
        self.tail = tail_piece([(-0.9, 0.7, -0.3, 1), (-0.3, 0.7, -0.72, 1), (0.25, 0.6, -0.66, 1), (0.56, 0.5, -0.2, 1), (0.42, 0.42, 0.3, 1), (0.42, 0.38, 0.78, 1.15),
                                (0.78, 0.34, 1.12, 1.5), (1.14, 0.3, 0.98, 1.15), (1.24, 0.3, 0.72, 0.1)], 0.14, coat, tip)
        self.tail.location = (right, 0, -0.2)

        light("AREA", (-4, -6, 5), 620, hexc(0xfff1dc), 3.0, target=(0, 0, 0))
        light("AREA", (8, -3.5, 2.5), 260, hexc(0x9fc0ff), 3.0, target=(1, 0, 0))
        light("AREA", (0, 3.5, 4.5), 420, hexc(0xff9a7a), 4.0, target=(0, 0, 0))
        light("AREA", self.HOLE + Vector((0.4, -3.2, 1.2)), 60, hexc(0xffe2c0), 1.0, target=self.HOLE)

    def squeeze(self, p, soft):
        """Whatever is still behind the wreath has to fit through the hole in it."""
        s = self.HEAD
        y = 0.26 - p[:, 1] * s
        # The chest stays back in the dark; only the head and the arms come out.
        under = soft * np.clip((0.83 - p[:, 2]) / 0.04, 0, 1) * np.clip((p[:, 2] - 0.54) / 0.05, 0, 1)
        x, z = p[:, 0] * s, (p[:, 2] - 0.86) * s
        r = np.hypot(x, z)
        room = np.interp(y, [-0.34, -0.12, 0.1], [9.0, 0.8, 0.62])
        # The hat rides over the top of the wreath, not through it.
        room = room + np.clip((z - 0.8) / 0.25, 0, 1) * 9
        k = np.minimum(1, room / np.maximum(r, 1e-6))
        out = p.copy()
        out[:, 0] = x * k / s
        out[:, 1] -= under * 0.8 / s
        out[:, 2] = z * k / s + 0.86
        return out

    def tear(self, on):
        for switch in RIPS:
            switch.outputs[0].default_value = 1.0 if on else 0.0

    def words(self):
        return [l for row in self.small for l in row] + self.big


def bright(scene):
    """Toy colours: straight to the screen, no film."""
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"


def lens(cam, dist, z=-0.75):
    """From a little below, so the slabs tower."""
    cam.location = (0.34, -dist, z)
    aim(cam, (0.34, 0, 0.2))


def logo():
    """The letters pile in, claws rake COUGAR, a held breath, and the cougar comes through the O."""
    bright(bpy.context.scene)
    sky(top=0x0a1450, horizon=0x2347b4, stars=0.8)
    title = Title("logo")
    halo((-0.2, 3.4, 0), 9.5, hexc(0x4f7dff), 0.55, (0, -1, 0))
    flakes = Snow(700, (-7, -5, -4), (7, 3, 5), 0.02, wind=0.4, fall=0.8, seed=21)
    cam = camera(42, focus=12.5, fstop=4.0)
    white = material("scratch", hexc(0xfff6d8), strength=6)
    streaks = [Streak(i, white) for i in (-1, 0, 1)]
    gilt = [material("chip0", hexc(0xffc21c), rough=0.2, strength=0.7), material("chip1", hexc(0xff7a12), rough=0.2, strength=0.7),
            material("chip2", hexc(0xfff3d6), rough=0.3, strength=0.7)]
    chips = Shards(80, gilt, 5, lambda g: Vector((3.12 + g.choice((-1, 0, 1)) * 0.57 - g.uniform(-1, 1) * 0.55, -0.5, -0.42 + g.uniform(-1.1, 1.1))), 2.2, 0.1,
                   lambda at: Vector((-1.2, -1.6, 0)))
    ring = [material("leaf0", hexc(0x1f9a4c), rough=0.5, strength=0.15), material("leaf1", hexc(0x12793f), rough=0.5, strength=0.15),
            material("leaf2", hexc(0xff3030), rough=0.2, strength=0.8), material("leaf3", hexc(0xf3f8ff), rough=0.5, strength=0.6)]

    def rim(g):
        a = g.uniform(0, math.tau)
        return title.HOLE + Vector((math.cos(a) * 0.9, -0.3, math.sin(a) * 0.9))

    leaves = Shards(110, ring, 9, rim, 1.6, 0.085, lambda at: (at - title.HOLE).normalized() * 4.2 + Vector((0, -2.2, 0.8)))
    words = title.words()
    order = title.small[0] + [title.big[0]] + title.big[1:] + title.small[1]
    starts = {id(l): 0.02 + 0.2 * i / len(order) for i, l in enumerate(order)}
    RIP, BURST = 1.12, 1.75
    claw = Vector((3.12, 0, -0.42))

    def pop(k):
        """Drops in, squashes on landing and settles."""
        if k <= 0:
            return None
        fall = max(0.0, 1 - k)
        ring = math.exp(-3.2 * max(0, k - 1)) * math.cos((k - 1) * 5.2) if k > 1 else 0
        return fall, ring

    def update(t, f):
        hit = max(0, 1 - abs(t - BURST - 0.1) / 0.3)
        rip = max(0, 1 - abs(t - RIP - 0.05) / 0.16)
        # The wreath trembles before it gives.
        nerves = max(0, min(1, (t - RIP - 0.2) / 0.35)) if t < BURST else 0
        shake = 0.13 * hit + 0.12 * rip + 0.05 * max(0, 1 - abs(t - 0.32) / 0.15)
        for i, l in enumerate(words):
            state = pop((t - starts[id(l)]) / 0.2)
            for c in l.group.children:
                c.hide_render = state is None
            if state is None:
                continue
            fall, ring = state
            # Everything jumps when the cougar arrives.
            away = l.home - title.HOLE
            jolt = math.exp(-5 * max(0, t - BURST - away.length * 0.02)) * math.sin(max(0, t - BURST - away.length * 0.02) * 22) if t > BURST else 0
            bob = 0.018 * math.sin(t * 2.4 + i * 0.7)
            # The claws knock the letters they catch.
            struck = l.home - claw
            late = t - RIP - 0.05
            blow = math.exp(-5.5 * late) * math.cos(late * 24) * math.exp(-(struck.x / 1.9) ** 2) if late > 0 and l in title.big else 0
            l.group.location = l.home + Vector((0, -fall * 3, fall * fall * 4 + bob)) + away.normalized() * jolt * 0.16 + Vector((-0.2, 0.25, -0.12)) * blow
            l.group.rotation_euler = (0, l.tilt[1] + ring * 0.1 * (1 if i % 2 else -1) + jolt * 0.06 + bob * 0.5 - blow * 0.16, l.tilt[2])
            l.group.scale = (1 + ring * 0.16, 1, 1 - ring * 0.2)
        k = pop((t - 0.14) / 0.2)
        for c in title.wreath.children:
            c.hide_render = k is None
        if k:
            puff = math.exp(-5 * max(0, t - BURST)) * math.sin(max(0, t - BURST) * 20) if t > BURST else 0
            swell = 1 + k[1] * 0.12 + puff * 0.2
            title.wreath.scale = (swell, 1, swell)
            title.wreath.location = title.HOLE + Vector((math.sin(t * 80) * 0.035 * nerves, -k[0] * 3, k[0] ** 2 * 4 + math.sin(t * 67) * 0.03 * nerves))
        title.cat.set(f)
        for o in title.cat.objects:
            o.hide_render = o.hide_render or t < BURST - 0.12
        title.tail.hide_render = t < 0.6
        title.tail.rotation_euler = (0, 0.12 * math.sin(t * 2.6) - 1.6 * max(0, 1 - (t - 0.6) / 0.25), 0)
        title.tear(t > RIP + 0.09)
        for i, s in enumerate(streaks):
            s.set((t - RIP - i * 0.03) / 0.26)
        chips.set(t - RIP - 0.06)
        leaves.set(t - BURST)
        dist = keys(t, [(0, 13.4), (0.35, 14.3), (RIP, 14.0), (RIP + 0.1, 14.4), (BURST - 0.05, 12.9), (BURST + 0.13, 15.0), (2.5, 14.1), (4.0, 13.4)])
        lens(cam, dist)
        cam.location += Vector((math.sin(t * 90) * shake, 0, math.sin(t * 73) * shake))
        cam.data.dof.focus_distance = dist - 0.3
        flakes.update(t)

    return update


def still(name, frames, width, height, look, only):
    """Pieces of the logo on nothing at all, for the title screen."""
    def build():
        scene = bpy.context.scene
        bright(scene)
        scene.render.film_transparent = True
        scene.render.resolution_x, scene.render.resolution_y = width, height
        title = Title("mark")
        title.tear(True)
        cam = camera(42)
        lens(cam, 14.0)
        look(cam, width / height)
        cat = title.cat.objects
        if only == "cat":
            # Hidden behind the wreath where it should be, but the wreath itself is not in the picture.
            for obj in bpy.data.objects:
                if obj.type in {"MESH", "CURVE"} and obj not in cat:
                    obj.hide_render = obj.parent is not title.wreath
                    obj.is_holdout = True
        else:
            for obj in cat:
                obj.hide_render = True

        def update(t, f):
            title.cat.set(round(f * frames[1]))
            if only == "words":
                for obj in cat:
                    obj.hide_render = True
        return update
    run(name, frames[0] / FPS, build)


run("moonrise", 5.0, moonrise)
run("ridge", 3.9, ridge)
run("eyes", 2.6, eyes)
run("roar", 3.9, roar)
run("logo", 4.0, logo)
run("lick", 2.2, lick)
run("cover", 0.04, cover)
run("coverCut", 0.04, lambda: cover(cut=True))
still("markWords", (1, 1), 1800, 1000, lambda cam, ratio: None, "words")
still("markCat", (36, 2.5), 1800, 1000, lambda cam, ratio: None, "cat")
