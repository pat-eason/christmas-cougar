"""
The kid and the cougar. Each body part is built from simple overlapping forms
and then voxel-merged into one continuous surface, so there are no seams at the
joints. The skeleton's proportions come from src/render/anatomy.json, which the
game also uses to weight these meshes to their bones.

    blender -b --factory-startup -P art/blender/characters.py

Colours that a player can change (skin, pyjamas, fur, hair) are left white and
tinted in the game; only the baked shading is stored for those.
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
from kit import Asset, rgb  # noqa: E402

with open(os.path.join(ROOT, "src", "render", "anatomy.json")) as f:
    ANATOMY = json.load(f)

WHITE = 0xFFFFFF


class Clay:
    """A lump being modelled: forms are added, then merged into one skin."""

    def __init__(self):
        self.bm = bmesh.new()

    def _add(self, verts, faces):
        made = [self.bm.verts.new(v) for v in verts]
        for f in faces:
            self.bm.faces.new([made[i] for i in f])

    def blob(self, centre, radii, rz=0.0, rx=0.0, ry=0.0):
        """An ellipsoid."""
        temp = bmesh.new()
        bmesh.ops.create_icosphere(temp, subdivisions=3, radius=1.0)
        rot = Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rx, 4, "X")
        matrix = Matrix.Translation(centre) @ rot @ Matrix.Diagonal((*radii, 1.0))
        temp.verts.index_update()
        self._add([matrix @ v.co for v in temp.verts], [[v.index for v in f.verts] for f in temp.faces])
        temp.free()
        return self

    def limb(self, points, radii, sides=20, steps=8):
        """A round-ended tube along a smooth curve. Each radius is r or (rx, rz)."""
        pts = [Vector(p) for p in points]
        rad = [(r, r) if isinstance(r, (int, float)) else r for r in radii]
        path = []
        for i in range(len(pts) - 1):
            p0 = pts[max(0, i - 1)]
            p1, p2 = pts[i], pts[i + 1]
            p3 = pts[min(len(pts) - 1, i + 2)]
            for k in range(steps):
                t = k / steps
                p = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                           + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
                s = t * t * (3 - 2 * t)
                path.append((p, tuple(rad[i][j] + (rad[i + 1][j] - rad[i][j]) * s for j in range(2))))
        path.append((pts[-1], rad[-1]))

        first = (path[1][0] - path[0][0]).normalized()
        side = first.cross(Vector((0, 0, 1)) if abs(first.y) > 0.7 else Vector((0, 1, 0))).normalized()
        sections = []
        for i, (p, r) in enumerate(path):
            tangent = (path[min(i + 1, len(path) - 1)][0] - path[max(i - 1, 0)][0]).normalized()
            side = (side - tangent * side.dot(tangent)).normalized()
            sections.append((p, tangent, side.copy(), r, 0.0, 1.0))

        def cap(sec, sign):
            p, t, s, r, _, _ = sec
            return [(p, t, s, r, sign * math.sin(a), math.cos(a)) for a in (0.5, 1.0, 1.4)]

        sections = cap(sections[0], -1)[::-1] + sections + cap(sections[-1], 1)
        verts, faces = [], []
        for p, t, s, r, lift, shrink in sections:
            other = s.cross(t).normalized()
            for k in range(sides):
                a = k / sides * math.tau
                verts.append(p + s * math.cos(a) * r[0] * shrink + other * math.sin(a) * r[1] * shrink
                             + t * lift * min(r))
        for i in range(len(sections) - 1):
            for k in range(sides):
                a, b = i * sides + k, i * sides + (k + 1) % sides
                faces.append([a, a + sides, b + sides, b])
        faces.append(list(range(sides)))
        faces.append([(len(sections) - 1) * sides + k for k in range(sides)][::-1])
        self._add(verts, faces)
        return self

    def chain(self, rings, side=1, grow=0.0):
        """A limb straight from the anatomy file."""
        return self.limb([(side * r["p"][0], r["p"][1], r["p"][2]) for r in rings],
                         [(r["rx"] + grow, r.get("rz", r["rx"]) + grow) for r in rings])

    def cone(self, base, tip, radius, sides=12, squash=1.0):
        """A pointed form: claws, teeth, tufts."""
        base, tip = Vector(base), Vector(tip)
        axis = (tip - base).normalized()
        side = axis.orthogonal().normalized()
        other = axis.cross(side)
        verts = [base + (side * math.cos(i / sides * math.tau) + other * math.sin(i / sides * math.tau) * squash)
                 * radius for i in range(sides)] + [tip, base - axis * radius * 0.4]
        faces = []
        for i in range(sides):
            j = (i + 1) % sides
            faces += [[i, j, sides], [j, i, sides + 1]]
        self._add(verts, faces)
        return self

    def finish(self, voxel, tris, smooth=4, shape=None):
        """Merge everything into one surface, relax it and thin it out."""
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        mesh = bpy.data.meshes.new("clay")
        self.bm.to_mesh(mesh)
        self.bm.free()
        obj = bpy.data.objects.new("clay", mesh)
        bpy.context.scene.collection.objects.link(obj)

        def evaluate():
            graph = bpy.context.evaluated_depsgraph_get()
            out = obj.evaluated_get(graph)
            done = out.to_mesh()
            done.calc_loop_triangles()
            verts = [Vector(v.co) for v in done.vertices]
            faces = [list(t.vertices) for t in done.loop_triangles]
            out.to_mesh_clear()
            return verts, faces

        remesh = obj.modifiers.new("remesh", "REMESH")
        remesh.mode = "VOXEL"
        remesh.voxel_size = voxel
        if smooth:
            relax = obj.modifiers.new("smooth", "SMOOTH")
            relax.factor = 0.6
            relax.iterations = smooth
        _, faces = evaluate()
        if len(faces) > tris:
            thin = obj.modifiers.new("decimate", "DECIMATE")
            thin.ratio = tris / len(faces)
        verts, faces = evaluate()
        if shape:
            for v in verts:
                shape(v)
        bpy.data.objects.remove(obj)
        bpy.data.meshes.remove(mesh)
        return verts, faces


class Figure(Asset):
    """An asset made of merged lumps, one colour role each."""

    def __init__(self, name):
        super().__init__(name, ground=False, smooth=80)
        self.reach = 0.11
        self.strength = 0.72

    def skin(self, lump, role, tint=WHITE, voxel=0.011, tris=1500, smooth=4, shape=None, mirror=False, lit=True):
        verts, faces = lump.finish(voxel, tris, smooth, shape)
        start = len(self.verts)
        for v in verts:
            self.verts.append(Vector((-v.x, v.y, v.z)) if mirror else v)
            self.tints.append(tint(v) if callable(tint) else rgb(tint))
            if not lit:
                self.unlit.add(len(self.verts) - 1)
        for f in faces:
            idx = [start + i for i in f]
            self.faces.append((idx[::-1] if mirror else idx, role, None))
        return self


# -- the kid ------------------------------------------------------------------

KID = ANATOMY["kid"]


def kid_body():
    """Two-piece pyjamas a size too big: a shirt that hangs over the hips,
    wide sleeves and trousers that bunch at the ankles."""
    a = Figure("kidBody")
    trousers = Clay()
    for s in (-1, 1):
        trousers.limb([(s * 0.07, 0.47, 0.0), (s * 0.084, 0.36, 0.0), (s * 0.093, 0.255, -0.002), (s * 0.1, 0.165, 0.0),
                       (s * 0.102, 0.112, 0.0)],
                      [(0.088, 0.1), (0.082, 0.088), 0.071, 0.077, 0.082])
        trousers.blob((s * 0.064, 0.452, 0.03), (0.09, 0.085, 0.1))  # seat
        trousers.blob((s * 0.094, 0.262, -0.012), (0.066, 0.06, 0.066))  # knees
        for y, r in ((0.128, 0.09), (0.168, 0.084)):
            trousers.blob((s * 0.102, y, -0.003), (r, 0.024, r))  # bunched folds
    a.skin(trousers, "pj", voxel=0.0085, tris=1900, smooth=4)

    shirt = Clay().limb([(0, 0.39, 0.004), (0, 0.48, 0.002), (0, 0.6, -0.002), (0, 0.7, 0), (0, 0.762, 0)],
                        [(0.164, 0.14), (0.15, 0.128), (0.137, 0.116), (0.136, 0.106), (0.086, 0.078)], sides=28)
    shirt.blob((0, 0.555, -0.026), (0.122, 0.095, 0.104))  # tummy
    for s in (-1, 1):
        shirt.limb([(s * 0.075, 0.742, 0), (s * 0.155, 0.7, 0), (s * 0.204, 0.6, 0), (s * 0.234, 0.515, 0),
                    (s * 0.244, 0.478, 0)], [0.07, 0.066, 0.058, 0.065, 0.071])
        shirt.blob((s * 0.21, 0.6, 0.012), (0.065, 0.043, 0.066))  # elbows
        shirt.blob((s * 0.108, 0.735, 0.0), (0.074, 0.06, 0.074))  # shoulders
        shirt.blob((s * 0.235, 0.515, 0.0), (0.081, 0.024, 0.078), rz=s * 0.3)  # a fold above the cuff

    def hem(v):
        # The shirt ends in a clean edge, a little lower at the back.
        if abs(v.x) < 0.19:
            v.y = max(v.y, 0.392 - v.z * 0.12)

    a.skin(shirt, "pj", voxel=0.0085, tris=3000, smooth=4, shape=hem)

    # White piping: cuffs, hem, collar, placket and pocket.
    trim = Clay()

    def ring(cx, cy, cz, rx, rz, thick, tilt=0.0, lean=0.0):
        pts = []
        for i in range(17):
            t = i / 16 * math.tau
            dx, dz = math.cos(t) * rx, math.sin(t) * rz
            pts.append((cx + dx * math.cos(tilt), cy + dx * math.sin(tilt) + dz * lean, cz + dz))
        trim.limb(pts, [thick] * 17, sides=8, steps=3)

    ring(0, 0.396, 0.004, 0.155, 0.131, 0.0125, lean=-0.12)
    for s in (-1, 1):
        ring(s * 0.247, 0.474, 0, 0.062, 0.062, 0.019, s * 0.3)
        ring(s * 0.102, 0.104, 0, 0.076, 0.076, 0.02, s * -0.06)
        # Big floppy collar points.
        trim.limb([(s * 0.012, 0.778, -0.082), (s * 0.062, 0.766, -0.098), (s * 0.112, 0.728, -0.096)],
                  [(0.02, 0.013), (0.042, 0.014), (0.008, 0.007)], sides=12, steps=6)
        trim.limb([(s * 0.03, 0.786, -0.06), (s * 0.082, 0.784, -0.012), (s * 0.05, 0.79, 0.062), (0, 0.792, 0.076)],
                  [0.018, 0.02, 0.02, 0.018], sides=10, steps=5)
    trim.limb([(0.034, 0.655, -0.121), (0.066, 0.652, -0.117), (0.098, 0.655, -0.104)], [0.0085, 0.0085, 0.0085], sides=8)
    a.skin(trim, "trim", voxel=0.006, tris=1700, smooth=2)
    buttons = Clay()
    for y, z in ((0.462, -0.128), (0.54, -0.133), (0.618, -0.126), (0.69, -0.112)):
        buttons.blob((0, y, z), (0.018, 0.018, 0.011))
    a.skin(buttons, "brass", voxel=0.004, tris=320, smooth=1)
    return a


def kid_neck():
    return Figure("kidNeck").skin(Clay().chain(KID["neck"]), "skin", voxel=0.012, tris=300)


def kid_head():
    """Big smooth cranium, soft cheeks, a small chin and a pointed button nose.
    Eyes and mouth are painted on in the game (src/render/face.ts)."""
    a = Figure("kidHead")
    a.strength = 0.4
    c = Clay()
    c.blob((0, 1.07, 0.004), (0.236, 0.226, 0.22))  # skull
    c.blob((0, 0.992, -0.05), (0.19, 0.122, 0.158))  # jaw and cheeks
    c.blob((0, 0.93, -0.096), (0.074, 0.048, 0.06))  # chin
    for s in (-1, 1):
        c.blob((s * 0.232, 1.038, 0.02), (0.03, 0.056, 0.04))  # ears
    c.limb([(0, 1.02, -0.19), (0, 1.008, -0.226), (0, 1.002, -0.244)], [0.028, 0.014, 0.007], sides=12, steps=5)
    a.skin(c, "skin", voxel=0.0068, tris=3600, smooth=16)
    return a


def kid_hand(name, mirror, grip=False):
    """A big, soft mitt of a hand, on the right. Like the consoles did, it is
    swapped for a second model when it closes on something."""
    c = Clay()
    c.blob((0.264, 0.422, 0.0), (0.043, 0.056, 0.051), rz=0.25)
    if grip:
        for i, z in enumerate((-0.044, -0.015, 0.014, 0.041)):
            r = (0.021, 0.0225, 0.022, 0.019)[i]
            c.limb([(0.278, 0.402, z), (0.276, 0.366, z), (0.246, 0.352, z), (0.228, 0.374, z), (0.236, 0.394, z)],
                   [r, r, r * 0.96, r * 0.9, r * 0.8], sides=12, steps=4)
        c.limb([(0.25, 0.44, -0.04), (0.224, 0.408, -0.058), (0.222, 0.376, -0.044), (0.228, 0.362, -0.02)],
               [0.025, 0.021, 0.019, 0.016], sides=12, steps=4)
    else:
        for i, z in enumerate((-0.044, -0.0155, 0.0135, 0.0405)):
            length = (0.066, 0.075, 0.07, 0.054)[i]
            fan = z * 0.22
            c.limb([(0.268, 0.402, z), (0.277, 0.4 - length * 0.55, z + fan * 0.6), (0.267, 0.4 - length, z + fan)],
                   [0.0195, 0.0185, 0.0165], sides=12, steps=5)
        c.limb([(0.25, 0.442, -0.036), (0.228, 0.414, -0.066), (0.222, 0.384, -0.074)], [0.025, 0.02, 0.0165],
               sides=12, steps=5)
    c.blob((0.252, 0.466, 0.0), (0.037, 0.034, 0.036))  # wrist, tucked into the cuff
    return Figure(name).skin(c, "skin", voxel=0.0052, tris=900, smooth=3, mirror=mirror)


def kid_foot(name, mirror):
    c = Clay()
    c.blob((0.103, 0.05, -0.022), (0.069, 0.049, 0.104))
    c.blob((0.108, 0.046, -0.075), (0.074, 0.042, 0.06))  # ball of the foot
    c.blob((0.101, 0.088, 0.014), (0.051, 0.054, 0.056))  # ankle
    c.blob((0.099, 0.047, 0.045), (0.054, 0.047, 0.052))  # heel
    for i, (x, size) in enumerate(((0.06, 0.034), (0.094, 0.0275), (0.122, 0.025), (0.146, 0.022), (0.167, 0.0185))):
        c.blob((x, 0.028 + size * 0.22, -0.137 + i * i * 0.0042), (size * 0.72, size * 0.8, size))

    def sole(v):
        v.y = max(v.y, 0.003)

    return Figure(name).skin(c, "skin", voxel=0.0055, tris=900, smooth=3, shape=sole, mirror=mirror)


def kid_shoe(name, mirror):
    a = Figure(name)
    upper = Clay()
    upper.blob((0.104, 0.074, -0.05), (0.082, 0.062, 0.132))
    upper.blob((0.104, 0.098, 0.015), (0.072, 0.058, 0.07))
    upper.blob((0.104, 0.064, -0.13), (0.076, 0.05, 0.072))
    a.skin(upper, "white", 0xE0332B, voxel=0.007, tris=600, smooth=3, mirror=mirror)

    def flat_bottom(v):
        v.y = max(v.y, 0.001)

    sole = Clay()
    sole.blob((0.104, 0.022, -0.062), (0.098, 0.036, 0.158))
    sole.blob((0.104, 0.028, -0.17), (0.072, 0.032, 0.05))
    a.skin(sole, "white", 0xF6F2E8, voxel=0.007, tris=350, smooth=2, shape=flat_bottom, mirror=mirror)
    white = Clay().blob((0.104, 0.062, -0.176), (0.062, 0.038, 0.04))
    for i, z in enumerate((-0.085, -0.052, -0.02)):
        y = 0.133 + i * 0.011
        white.limb([(0.072, y - 0.012, z), (0.104, y, z), (0.136, y - 0.012, z)], [0.011] * 3, sides=8, steps=4)
    white.blob((0.104, 0.155, 0.0), (0.038, 0.022, 0.03), rx=-0.4)  # tongue
    a.skin(white, "white", 0xFAF7EF, voxel=0.0055, tris=420, smooth=1, mirror=mirror)
    return a


# Hair. The shapes follow the reference photos listed in docs/art-direction.md.
# Every style is a few dozen fat locks laid over the skull and melted together,
# the way sixth-generation characters wore it: clear silhouettes, no strands.
# How each one moves is in src/render/hair.ts.

def on(az, el, out=0.0):
    """A point on the skull. `az` runs round from the nose (0) by the right ear
    (90) to the back (180); `el` is height, 90 at the crown. `out` lifts it off."""
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e) * (0.243 + out), 1.08 + math.sin(e) * (0.226 + out),
                   0.016 - math.cos(a) * math.cos(e) * (0.232 + out)))


def dome(x, z, out=0.0):
    """The top of the head at a point seen from above."""
    left = 1 - (x / 0.258) ** 2 - ((z - 0.016) / 0.25) ** 2
    return Vector((x, 1.08 + (0.238 + out) * math.sqrt(max(0.06, left)), z))


def lock(c, points, radius, tip=0.005, belly=0.9):
    """A lock of hair: thick through the middle, coming to a point."""
    n = len(points) - 1
    radii = []
    for i in range(n + 1):
        t = i / n
        radii.append(max(tip, radius * (belly + (1 - belly) * min(1, t * 3)) * (1 - max(0, (t - 0.45) / 0.55) ** 1.6)))
    c.limb(points, radii, sides=10, steps=5)


def scalp(c, grow=0.0, low=0.0):
    """The cap of hair over the skull, clear of the face and ears."""
    c.blob((0, 1.13, 0.05), (0.25 + grow, 0.196 + grow, 0.22 + grow))
    c.blob((0, 1.07 - low, 0.088), (0.23 + grow, 0.18 + grow, 0.168 + grow))
    for s in (-1, 1):
        c.blob((s * 0.212, 1.12, 0.03), (0.042 + grow, 0.088, 0.1))
    return c


def bobble(c, centre, r):
    return c.blob(centre, (r, r, r))


def ring(c, centre, axis, radius, thick):
    """A hair tie round `axis`."""
    axis = Vector(axis).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    for i in range(14):
        t = i / 14 * math.tau
        c.blob(Vector(centre) + (u * math.cos(t) + v * math.sin(t)) * radius, (thick, thick, thick))
    return c


def hair_crew():
    """Clipped close at the sides, a level brush on top, a square hairline."""
    c = Clay()
    c.blob((0, 1.1, 0.018), (0.2445, 0.204, 0.224))
    c.blob((0, 1.07, 0.06), (0.236, 0.17, 0.19))
    c.blob((0, 1.2, -0.002), (0.208, 0.122, 0.196))
    for i in range(9):
        for j in range(9):
            x, z = -0.16 + i * 0.04 + (j % 2) * 0.02, -0.165 + j * 0.042
            if (x / 0.185) ** 2 + ((z + 0.002) / 0.19) ** 2 > 1:
                continue
            top = 1.318 - 2.3 * x * x - 1.5 * z * z
            c.cone((x * 0.95, top - 0.05, z), (x * 1.12, top + 0.018, z - 0.014), 0.032, sides=8)

    def hairline(v):
        # Squared off across the forehead and round the ears.
        if v.z < -0.1 and v.y < 1.2:
            v.z = -0.1
        if abs(v.x) > 0.19 and -0.05 < v.z < 0.08 and v.y < 1.1:
            v.x *= 0.9

    return Figure("hairCrew").skin(c, "hair", voxel=0.0068, tris=2400, smooth=1, shape=hairline)


def hair_side():
    """Parted on the left and combed across, with a proud wave at the front."""
    c = scalp(Clay(), -0.006)
    part = -0.105
    for i in range(7):
        z = -0.115 + i * 0.047
        drop = 1.13 - i * 0.012
        lift = 0.022 * (1 - i / 7)
        lock(c, [(part + 0.012, 1.283 - abs(z) * 0.2, z), (part + 0.1, 1.322 + lift - z * z * 1.6, z - 0.012),
                 (0.13, 1.302 + lift - z * z * 1.5, z), (0.226, 1.215, z + 0.014), (0.252, drop, z + 0.03)], 0.05)
    # The wave.
    lock(c, [(part, 1.258, -0.12), (-0.05, 1.315, -0.18), (0.06, 1.318, -0.208), (0.165, 1.262, -0.186), (0.232, 1.17, -0.115)], 0.058)
    lock(c, [(part + 0.01, 1.235, -0.155), (-0.03, 1.258, -0.21), (0.075, 1.25, -0.228), (0.178, 1.185, -0.178)], 0.042)
    lock(c, [(part, 1.25, -0.13), (-0.17, 1.225, -0.142), (-0.226, 1.15, -0.112), (-0.24, 1.08, -0.075)], 0.036)
    for s in (-1, 1):  # sideburns
        lock(c, [(s * 0.23, 1.16, -0.07), (s * 0.24, 1.09, -0.055), (s * 0.236, 1.02, -0.05)], 0.028)
    # Combed straight down on the short side.
    for i in range(6):
        z = -0.095 + i * 0.048
        lock(c, [(part - 0.028, 1.278 - abs(z) * 0.2, z), (-0.2, 1.23, z + 0.006), (-0.25, 1.15, z + 0.016), (-0.246, 1.06, z + 0.03)], 0.04)
    for i in range(7):
        az = 125 + i * 18.5
        lock(c, [on(az, 55, 0.012), on(az, 25, 0.024), on(az, -2, 0.016), on(az, -26, -0.006)], 0.05)
    return Figure("hairSide").skin(c, "hair", voxel=0.0066, tris=3400, smooth=1)


def hair_shaggy():
    """Choppy layers in every direction, flicked out at the ends, in the eyes."""
    c = scalp(Clay())
    # Under layer: long, uneven, turned out at the neck.
    for i in range(12):
        az = 62 + i * 21.5
        long = (0, 11, 4, 14, 7)[i % 5]
        lock(c, [on(az, 40, 0.02), on(az + 3, 8, 0.036), on(az + 5, -24, 0.03), on(az + 11, -40 - long, 0.07)], 0.056)
    # Top layer: shorter, from the crown, lifting off the one beneath.
    for i in range(13):
        az = 40 + i * 23
        el = (20, 7, 14)[i % 3]
        lock(c, [on(az - 30, 80, 0.012), on(az - 8, 55, 0.046), on(az, el + 14, 0.052), on(az + 7, el - 10, 0.088)], 0.054)
    # The fringe, all lengths.
    for x0, x1, y1, r in ((-0.1, -0.2, 1.165, 0.046), (-0.06, -0.135, 1.19, 0.048), (-0.01, -0.055, 1.158, 0.05),
                          (0.03, 0.03, 1.196, 0.044), (0.06, 0.115, 1.162, 0.05), (0.1, 0.2, 1.17, 0.046)):
        deep = math.sqrt(max(0.0, 1 - (x1 / 0.27) ** 2))
        lock(c, [dome(x0 * 0.7, -0.03, 0.01), dome(x0, -0.11, 0.022), dome(x1 * 0.88, -0.166 * deep, 0.034), (x1 * 0.98, 1.226, -0.232 * deep), (x1, y1, -0.234 * deep)], r)
    for x, z, dx, dz in ((0.0, 0.03, 0.06, 0.05), (-0.07, 0.08, -0.075, 0.06), (0.08, -0.02, 0.09, -0.03), (-0.03, -0.03, -0.055, -0.06)):
        lock(c, [(x, 1.29, z), (x + dx * 0.4, 1.36, z + dz * 0.3), (x + dx, 1.392, z + dz)], 0.042)
    return Figure("hairShaggy").skin(c, "hair", voxel=0.0066, tris=4400, smooth=1)


def bangs(c, low=1.185, part=0.0, r=0.045):
    """Two sheaves of fringe falling away from a parting."""
    for s in (-1, 1):
        for i in range(4):
            x = part + s * (0.03 + i * 0.05)
            end = part * 0.4 + s * (0.075 + i * 0.05)
            deep = math.sqrt(max(0.05, 1 - (end / 0.268) ** 2))
            lock(c, [dome(part + s * 0.012, 0.0 - i * 0.004, 0.004), dome(x * 0.8, -0.085 + i * 0.012, 0.01), dome(end * 0.86, -0.158 * deep, 0.03),
                     (end * 0.98, 1.232 - i * 0.006, -0.23 * deep), (end, low - i * 0.014, -0.236 * deep)], r)


def hair_mid():
    """To the jaw all round, tucked under at the ends, with a side parting."""
    c = scalp(Clay(), 0.004)
    n = 17
    for i in range(n):
        az = 66 + i * (228 / (n - 1))
        side = abs(180 - az) / 114  # 0 at the back, 1 beside the face
        el = -58 + side * 5
        lock(c, [on(az * 0.86 + 180 * 0.14, 68, 0.01), on(az, 38, 0.03), on(az, 4, 0.046), on(az, -30, 0.052),
                 on(az, -46, 0.03), on(az, el, -0.03)], 0.056, tip=0.018)
    bangs(c, 1.2, -0.07)
    # The sweep of hair in front of each ear.
    for s in (-1, 1):
        lock(c, [(s * 0.1, 1.29, -0.09), (s * 0.206, 1.235, -0.128), (s * 0.262, 1.12, -0.092), (s * 0.27, 0.99, -0.07), (s * 0.225, 0.905, -0.088)], 0.048)
    return Figure("hairMid").skin(c, "hair", voxel=0.0072, tris=4000, smooth=2)


def hair_curly():
    """A big springy mop: fat curls over the top, loose ringlets round the edge."""
    c = scalp(Clay(), 0.012)
    n = 92
    for i in range(n):
        u = (i + 0.5) / n
        az = (i * 137.508) % 360
        el = 90 - math.degrees(math.acos(1 - u * 1.42))
        front = min(az, 360 - az)
        if front < 62 and el < 38:
            continue
        r = (0.046, 0.058, 0.051, 0.064)[i % 4]
        # Each curl is a little doughnut lying on the surface, not a ball.
        p = on(az, el, 0.034 + (i % 3) * 0.012)
        out = (p - Vector((0, 1.08, 0.016))).normalized()
        a = out.orthogonal().normalized()
        b = out.cross(a)
        spin = i * 1.7
        pts = [p + (a * math.cos(t + spin) + b * math.sin(t + spin)) * r * 0.62 + out * (0.016 * t / 5.4)
               for t in (0, 0.9, 1.8, 2.7, 3.6, 4.5, 5.4)]
        c.limb(pts, [r * 0.3, r * 0.42, r * 0.46, r * 0.46, r * 0.44, r * 0.4, r * 0.2], sides=8, steps=2)
    # Ringlets: corkscrews that hang from the edge of the mop.
    for az, el, long in ((48, 34, 0.1), (68, 22, 0.15), (-50, 33, 0.09), (-70, 20, 0.16), (100, -8, 0.12), (-102, -6, 0.13),
                         (128, -16, 0.12), (-130, -18, 0.11), (152, -20, 0.13), (-155, -20, 0.12), (180, -22, 0.14), (16, 52, 0.075), (-20, 52, 0.085)):
        top = on(az, el, 0.03)
        way = Vector((math.sin(math.radians(az)), 0, -math.cos(math.radians(az))))
        across = Vector((way.z, 0, -way.x))
        pts, rad = [], []
        for k in range(13):
            t = k / 12
            swirl = t * math.tau * (1.6 + long * 5)
            wide = 0.022 * (1 - t * 0.35)
            pts.append(top + Vector((0, -long * t, 0)) + way * (math.sin(swirl) * wide + 0.02 * t) + across * math.cos(swirl) * wide)
            rad.append(0.019 * (1 - t * 0.55))
        c.limb(pts, rad, sides=8, steps=3)
    return Figure("hairCurly").skin(c, "hair", voxel=0.0068, tris=5200, smooth=1)


def hair_long():
    """Straight and heavy, half way down the back, over the shoulders in front."""
    c = scalp(Clay(), 0.002)
    n = 15
    for i in range(n):
        az = 84 + i * (192 / (n - 1))
        a = math.radians(az)
        side = abs(math.sin(a))
        hem = 0.6 + (0.03, 0.0, 0.018)[i % 3] + side * 0.05
        sx, sz = math.sin(a), -math.cos(a)
        back = max(0.0, sz)
        lock(c, [on(az, 66, 0.012), on(az, 36, 0.028), on(az, 2, 0.04), (sx * 0.262, 0.96, 0.03 + back * 0.215 + sz * 0.03),
                 (sx * 0.235, 0.8, 0.05 + back * 0.17), (sx * 0.2, hem, 0.066 + back * 0.15)], 0.058, tip=0.008)
    for s in (-1, 1):
        lock(c, [(s * 0.02, 1.312, -0.04), (s * 0.12, 1.302, -0.138), (s * 0.224, 1.2, -0.128), (s * 0.264, 1.05, -0.086),
                 (s * 0.246, 0.9, -0.09), (s * 0.196, 0.735, -0.135)], 0.046)
        lock(c, [(s * 0.03, 1.31, 0.0), (s * 0.16, 1.29, -0.07), (s * 0.254, 1.16, -0.05), (s * 0.276, 1.0, -0.03),
                 (s * 0.256, 0.84, -0.05), (s * 0.215, 0.68, -0.09)], 0.05)
    # A few light strands across the brow.
    for x, end, y in ((0.02, 0.085, 1.2), (0.025, 0.14, 1.185), (-0.02, -0.085, 1.21), (-0.025, -0.145, 1.18)):
        deep = math.sqrt(1 - (end / 0.268) ** 2)
        lock(c, [(x, 1.312, -0.03), (end * 0.6, 1.306, -0.142), (end * 0.95, 1.254, -0.224 * deep), (end * 1.12, y, -0.234 * deep)], 0.036)
    return Figure("hairLong").skin(c, "hair", voxel=0.0076, tris=5000, smooth=2)


def swept(c, gather, count=13, part=False):
    """Hair pulled tight over the skull towards a tie, leaving comb lines."""
    g = Vector(gather)
    for i in range(count):
        az = -96 + i * (192 / (count - 1))
        start = on(az, 34 if abs(az) < 60 else 14 - (abs(az) - 60) * 0.5, 0.004)
        if abs(az) < 60:
            start = on(az, 40, 0.006)
        mid = start.lerp(g, 0.5)
        push = (mid - Vector((0, 1.08, 0.016))).normalized()
        surface = Vector((0, 1.08, 0.016)) + push * 0.253
        c.limb([start, start.lerp(surface, 0.55) + push * 0.022, surface + push * 0.004, surface.lerp(g, 0.6) + push * 0.012, g],
               [0.02, 0.036, 0.04, 0.034, 0.022], sides=10, steps=5)


def hair_pony():
    c = scalp(Clay(), -0.012)
    swept(c, (0, 1.215, 0.236))
    for i in range(7):  # up from the nape
        az = 120 + i * 20
        lock(c, [on(az, -34, -0.002), on(az, -8, 0.012), on(180 + (az - 180) * 0.5, 14, 0.014), (0, 1.2, 0.232)], 0.036, tip=0.018)
    # Swept bangs and a wisp by each ear.
    for x0, end, y, r in ((-0.02, 0.07, 1.205, 0.042), (0.0, 0.135, 1.188, 0.044), (0.03, 0.195, 1.165, 0.04), (-0.05, -0.12, 1.196, 0.04), (-0.07, -0.19, 1.175, 0.036)):
        deep = math.sqrt(1 - (end / 0.268) ** 2)
        lock(c, [dome(x0, -0.05, 0.004), dome(x0 * 0.6 + end * 0.4, -0.13, 0.026), (end * 0.95, 1.246, -0.226 * deep), (end * 1.06, y, -0.234 * deep)], r)
    for s in (-1, 1):
        lock(c, [(s * 0.19, 1.225, -0.12), (s * 0.244, 1.13, -0.1), (s * 0.24, 1.03, -0.095), (s * 0.222, 0.965, -0.11)], 0.024)
    return Figure("hairPony").skin(c, "hair", voxel=0.0066, tris=3200, smooth=1)


def tail_pony():
    a = Figure("tailPony")
    c = Clay()
    root = Vector((0, 1.215, 0.225))
    c.blob(root, (0.036, 0.036, 0.04))
    for dx, dz, long, r in ((0, 0.0, 0.0, 0.066), (-0.03, -0.012, 0.03, 0.05), (0.03, -0.01, 0.018, 0.05), (-0.014, 0.026, 0.05, 0.046), (0.018, 0.024, 0.045, 0.046)):
        lock(c, [root, (dx * 0.6, 1.262, 0.3 + dz * 0.5), (dx * 1.1, 1.21, 0.375 + dz), (dx * 1.3, 1.08, 0.4 + dz),
                 (dx * 1.2, 0.94 + long * 0.4, 0.386 + dz), (dx * 0.6, 0.8 + long, 0.362 + dz * 1.4)], r)
    a.skin(c, "hair", voxel=0.0068, tris=1500, smooth=1)
    tie = ring(Clay(), (0, 1.226, 0.248), (0, 0.5, 1), 0.04, 0.019)
    return a.skin(tie, "tie", voxel=0.006, tris=300, smooth=1)


def parted(name, gathers):
    """Centre-parted hair drawn to each side, for pigtails and plaits."""
    c = scalp(Clay(), -0.012)
    gx, gy, gz = gathers
    for s in (-1, 1):
        g = Vector((s * gx, gy, gz))
        for i in range(9):
            z = -0.135 + i * 0.045
            top = Vector((s * 0.016, 1.08 + 0.222 * math.sqrt(max(0.1, 1 - (z / 0.262) ** 2)), 0.016 + z))
            mid = top.lerp(g, 0.5)
            push = (mid - Vector((0, 1.08, 0.016))).normalized()
            mid = Vector((0, 1.08, 0.016)) + push * 0.256
            c.limb([top, dome(top.x * 0.4 + mid.x * 0.6, top.z * 0.6 + mid.z * 0.4, 0.004), mid, mid.lerp(g, 0.55) + push * 0.01, g], [0.018, 0.033, 0.036, 0.032, 0.022], sides=10, steps=5)
        for i in range(4):  # from the nape
            az = s * (112 + i * 20)
            lock(c, [on(s * 176, 20 - i * 14, 0.0), on(az, 2 - i * 8, 0.014), g], 0.034, tip=0.018)
    bangs(c, 1.19, 0.0, 0.042)
    return Figure(name).skin(c, "hair", voxel=0.0066, tris=3400, smooth=1)


def tail_pig(name, mirror):
    """A fluffy bunch with a pair of bobbles."""
    a = Figure(name)
    c = Clay()
    root = Vector((0.236, 1.16, 0.045))
    c.blob(root, (0.04, 0.036, 0.036))
    for dx, dz, long, r in ((0, 0, 0, 0.066), (0.02, -0.034, 0.035, 0.05), (0.014, 0.036, 0.025, 0.05), (-0.022, 0.012, 0.05, 0.044), (0.036, 0.004, 0.055, 0.044)):
        lock(c, [root, (0.312 + dx * 0.4, 1.168, 0.045 + dz * 0.5), (0.374 + dx, 1.08, 0.045 + dz), (0.376 + dx, 0.96, 0.042 + dz * 1.1),
                 (0.4 + dx * 1.5, 0.836 + long, 0.03 + dz * 1.7)], r)
    a.skin(c, "hair", voxel=0.0068, tris=1300, smooth=1, mirror=mirror)
    tie = Clay()
    bobble(tie, (0.262, 1.196, 0.018), 0.03)
    bobble(tie, (0.268, 1.192, 0.074), 0.03)
    ring(tie, (0.262, 1.163, 0.045), (1, 0.1, 0), 0.036, 0.013)
    return a.skin(tie, "tie", voxel=0.0055, tris=460, smooth=1, mirror=mirror)


def tail_braid(name, mirror):
    """A three-strand plait: fat links leaning left and right in turn."""
    a = Figure(name)
    c = Clay()
    path = [Vector(p) for p in ((0.232, 1.07, 0.06), (0.27, 0.98, 0.05), (0.268, 0.87, 0.02), (0.25, 0.76, -0.022), (0.236, 0.665, -0.05))]
    links = 9
    for i in range(links):
        t = i / (links - 1) * (len(path) - 1)
        k = min(int(t), len(path) - 2)
        p = path[k].lerp(path[k + 1], t - k)
        fat = 1 - 0.32 * i / links
        for s, dz in ((-1, -0.007), (1, 0.007)):
            lift = 0.013 if s > 0 else 0.0
            c.blob(p + Vector((s * 0.018 * fat, lift, dz)), (0.022 * fat, 0.04 * fat, 0.031 * fat), rz=s * 0.72)
    end = path[-1]
    for dx, dz in ((0, 0), (0.014, -0.01), (-0.014, 0.008)):
        lock(c, [end, end + Vector((dx, -0.04, dz)), end + Vector((dx * 2.2, -0.1, dz * 2 - 0.012))], 0.026)
    a.skin(c, "hair", voxel=0.0052, tris=2000, smooth=1, mirror=mirror)
    tie = ring(Clay(), end + Vector((0, 0.004, 0)), (0.1, 1, 0.3), 0.022, 0.013)
    return a.skin(tie, "tie", voxel=0.005, tris=260, smooth=1, mirror=mirror)


def rim(c, y, rx, rz, z, tilt, thick):
    pts = []
    for i in range(25):
        t = i / 24 * math.tau
        pz = math.sin(t) * rz
        pts.append((math.cos(t) * rx, y - pz * math.sin(tilt), z + pz * math.cos(tilt)))
    c.limb(pts, [thick] * 25, sides=10, steps=3)


def cap_base():
    a = Figure("capBase")
    c = Clay()
    c.blob((0, 1.2, 0.025), (0.264, 0.172, 0.256), rx=0.2)
    c.blob((0.03, 1.3, 0.035), (0.14, 0.1, 0.14))

    def open_bottom(v):
        floor = 1.19 - (v.z - 0.02) * 0.2
        v.y = max(v.y, floor)

    a.skin(c, "cloth", voxel=0.012, tris=800, smooth=4, shape=open_bottom)
    band = Clay()
    rim(band, 1.197, 0.256, 0.246, 0.022, 0.2, 0.036)
    a.skin(band, "trim", voxel=0.01, tris=900, smooth=2)
    return a


def cap_tail():
    a = Figure("capTail")
    c = Clay().limb([(0.0, 1.3, 0.035), (0.08, 1.45, 0.04), (0.2, 1.52, 0.05), (0.31, 1.45, 0.07), (0.352, 1.35, 0.084)],
                    [0.14, 0.078, 0.047, 0.035, 0.028])
    a.skin(c, "cloth", voxel=0.011, tris=800, smooth=4)
    pom = Clay().blob((0.357, 1.325, 0.086), (0.052, 0.052, 0.052))
    for i in range(16):
        d = Vector((math.cos(i * 2.4), 1 - 2 * (i + 0.5) / 16, math.sin(i * 2.4))).normalized() * 0.045
        pom.blob(Vector((0.357, 1.325, 0.086)) + d, (0.024, 0.024, 0.024))
    a.skin(pom, "trim", voxel=0.007, tris=420, smooth=1)
    return a


def beanie():
    a = Figure("beanie")
    c = Clay().blob((0, 1.19, 0.022), (0.272, 0.2, 0.264), rx=0.25)

    def open_bottom(v):
        v.y = max(v.y, 1.175 - (v.z - 0.02) * 0.25)

    a.skin(c, "cloth", voxel=0.012, tris=800, smooth=3, shape=open_bottom)
    band = Clay()
    rim(band, 1.185, 0.26, 0.25, 0.022, 0.25, 0.042)
    a.skin(band, "trim", voxel=0.01, tris=900, smooth=2)
    return a


def beanie_pom():
    c = Clay().blob((0, 1.45, 0.06), (0.068, 0.068, 0.068))
    for i in range(26):
        d = Vector((math.cos(i * 2.4), 1 - 2 * (i + 0.5) / 26, math.sin(i * 2.4))).normalized() * 0.062
        c.blob(Vector((0, 1.45, 0.06)) + d, (0.03, 0.03, 0.03))
    return Figure("beaniePom").skin(c, "trim", voxel=0.008, tris=600, smooth=1)


def antlers(name, base, reach):
    """Antlers rooted at x = +-base[0]; `reach` scales them."""
    c = Clay()
    bx, by, bz = base
    for s in (-1, 1):
        def at(dx, dy, dz):
            return (s * (bx + dx * reach), by + dy * reach, bz + dz * reach)

        c.limb([at(0, -0.02, 0), at(0.08, 0.15, 0), at(0.19, 0.2, -0.01), at(0.22, 0.29, -0.02)],
               [0.032, 0.026, 0.022, 0.017], sides=10)
        c.limb([at(0.08, 0.14, 0), at(0.06, 0.26, -0.01)], [0.024, 0.016], sides=10)
        c.limb([at(0.17, 0.19, -0.01), at(0.29, 0.21, -0.02)], [0.02, 0.015], sides=10)
    return Figure(name).skin(c, "white", 0x9A6A40, voxel=0.009, tris=900, smooth=2)


# -- the cougar ---------------------------------------------------------------

CAT = ANATOMY["cougar"]
MOUTH_Y = 0.8


def cougar_body():
    c = Clay().chain(CAT["torso"]).chain(CAT["neck"]).chain(CAT["tail"])
    for s in (-1, 1):
        c.chain(CAT["scap"], s).chain(CAT["foreleg"], s).chain(CAT["hindleg"], s)
        c.blob((s * 0.105, 0.505, -0.3), (0.112, 0.138, 0.122))  # the meat of the chest
        c.blob((s * 0.168, 0.545, -0.235), (0.099, 0.145, 0.123), rx=0.3)  # shoulder
        c.blob((s * 0.206, 0.235, -0.178), (0.074, 0.105, 0.078), rx=-0.45)  # heavy forearm
        c.blob((s * 0.21, 0.135, -0.24), (0.086, 0.07, 0.088))  # wrist, into a big mitt
        c.blob((s * 0.128, 0.545, 0.4), (0.125, 0.177, 0.189), rx=-0.35)  # haunch
        c.blob((s * 0.172, 0.43, 0.33), (0.078, 0.12, 0.105), rx=-0.55)  # thigh
        c.blob((s * 0.19, 0.2, 0.49), (0.053, 0.066, 0.053))  # hock
        c.blob((s * 0.19, 0.125, 0.44), (0.07, 0.07, 0.07))  # hind foot
        c.blob((s * 0.198, 0.3, -0.115), (0.056, 0.064, 0.058))  # elbow
        # Feathering behind the elbows, hocks and thighs.
        c.cone((s * 0.205, 0.31, -0.115), (s * 0.222, 0.225, -0.03), 0.046)
        c.cone((s * 0.195, 0.235, 0.51), (s * 0.205, 0.165, 0.585), 0.036)
        c.cone((s * 0.155, 0.45, 0.5), (s * 0.175, 0.345, 0.585), 0.066)
    c.blob((0, 0.5, -0.31), (0.135, 0.11, 0.118))  # brisket
    for s in (-1, 1):
        for x, y, z, r in ((0.05, 0.46, -0.37, 0.06), (0.112, 0.52, -0.375, 0.058), (0.035, 0.585, -0.41, 0.058),
                           (0.1, 0.62, -0.385, 0.052)):
            c.cone((s * x, y + 0.045, z + 0.05), (s * x * 1.46, y - 0.085, z - 0.07), r)  # chest ruff
    # The tail ends in a fat brush.
    c.blob((0, 0.385, 1.335), (0.097, 0.113, 0.099), rx=-0.5)
    for dx, dy in ((0, 0.05), (0.035, 0.012), (-0.035, 0.018)):
        c.cone((dx * 0.8, 0.41, 1.35), (dx * 1.6, 0.545 + dy, 1.455 - abs(dx) * 0.4), 0.062)
    a = Figure("cougarBody")
    a.reach = 0.16
    return a.skin(c, "fur", voxel=0.0112, tris=7600, smooth=4)


def cougar_paw(name="cougarPaw", spread=False):
    """Centred on x = z = 0, standing on the floor, toes towards -z. The
    spread one, all claws, is for grabbing hold of things."""
    a = Figure(name)

    def sole(v):
        v.y = max(v.y, 0.002)

    c = Clay()
    c.blob((0, 0.08, 0.008), (0.118, 0.079, 0.122))
    c.blob((0, 0.118, 0.03), (0.082, 0.076, 0.08))
    a.skin(c, "fur", voxel=0.009, tris=560, smooth=3, shape=sole)
    xs = (-0.112, -0.04, 0.04, 0.112) if spread else (-0.083, -0.0285, 0.0285, 0.083)
    toes, claws, pads = Clay(), Clay(), Clay()
    for x in xs:
        outer = abs(x) > 0.06
        front = (-0.094 if outer else -0.142) if spread else (-0.084 if outer else -0.112)
        turn = x * (2.2 if spread else 0.6)
        toes.blob((x, 0.05, front), (0.036, 0.047, 0.056), ry=-turn)
        dx = math.sin(turn)
        long = 0.1 if spread else 0.05
        claws.cone((x + dx * 0.03, 0.056, front - 0.036), (x + dx * (0.036 + long), 0.006 if not spread else 0.018, front - 0.04 - long),
                   0.0165 if spread else 0.0135)
        pads.blob((x, 0.007, front + 0.004), (0.022, 0.009, 0.026))
    pads.blob((0, 0.007, -0.02), (0.05, 0.009, 0.036))
    a.skin(toes, "belly", voxel=0.0055, tris=640, smooth=2, shape=sole)
    a.skin(claws, "claw", voxel=0.004, tris=260, smooth=0, lit=False)
    a.skin(pads, "nose", voxel=0.005, tris=300, smooth=1)
    return a


def cougar_head():
    a = Figure("cougarHead")
    a.reach = 0.12
    c = Clay()
    c.blob((0, 0.93, -0.5), (0.232, 0.212, 0.212))  # skull
    c.blob((0, 0.895, -0.64), (0.08, 0.072, 0.1))  # bridge of the nose
    c.limb([(0, 0.955, -0.665), (0, 0.926, -0.712), (0, 0.914, -0.735)], [0.026, 0.036, 0.036])
    for s in (-1, 1):
        c.blob((s * 0.14, 0.872, -0.54), (0.128, 0.098, 0.124))  # jowls
        c.limb([(s * 0.035, 1.034, -0.672), (s * 0.1, 1.062, -0.65), (s * 0.17, 1.046, -0.592)],
               [0.02, 0.026, 0.014], sides=12, steps=5)  # brow
        for y, z, dy, out, r in ((0.915, -0.49, -0.02, 0.352, 0.064), (0.855, -0.485, -0.075, 0.325, 0.06),
                                 (0.975, -0.46, 0.03, 0.32, 0.056)):
            c.cone((s * 0.17, y, z), (s * out, y + dy, z + 0.045), r, squash=0.62)  # cheek ruff
    for x, y in ((0, 1.17), (-0.05, 1.15), (0.05, 1.15)):
        c.cone((x * 0.6, 1.11, -0.5), (x * 1.5, y + 0.03, -0.455), 0.05)  # a scruffy crown

    def mouth(v):
        # A flat roof for the mouth, with the jowls hanging a little lower at the sides to cover the jaw.
        if v.z < -0.47:
            v.y = max(v.y, MOUTH_Y - 0.02 * min(1, max(0, (abs(v.x) - 0.105) / 0.03)))

    a.skin(c, "fur", voxel=0.0095, tris=3600, smooth=9, shape=mouth)
    for s in (-1, 1):
        ruff = Clay()
        for y, out in ((0.885, 0.325), (0.84, 0.29)):
            ruff.cone((s * 0.16, y + 0.012, -0.53), (s * out, y - 0.052, -0.488), 0.052, squash=0.55)
        a.skin(ruff, "belly", voxel=0.0075, tris=240, smooth=2)
    return a


def lip(edge, width, up=True):
    """Black skin round the edge of the mouth, fading into the fur."""
    def tint(v):
        top = edge(v) if callable(edge) else edge
        t = (v.y - top) / width if up else (top - v.y) / width
        k = 0.1 + 0.9 * min(1, max(0, t)) ** 1.5
        return (k, k * 0.96, k)
    return tint


def cougar_pad(name, mirror):
    """One whisker pad, on the right: it lifts when the cougar snarls."""
    a = Figure(name)
    a.reach = 0.08

    def lips(v):
        # The inside of the lip is hollow, so the teeth have somewhere to go.
        v.y = max(v.y, MOUTH_Y - 0.012)

    pad = Clay().blob((0.07, 0.868, -0.695), (0.09, 0.07, 0.083))
    pad.blob((0.056, 0.834, -0.712), (0.062, 0.05, 0.056))  # the lip hangs fuller at the front
    pad.blob((0.118, 0.842, -0.645), (0.056, 0.055, 0.076))  # and runs back into the cheek
    a.skin(pad, "belly", tint=lip(MOUTH_Y - 0.011, 0.011), voxel=0.0058, tris=1000, smooth=3, shape=lips, mirror=mirror)
    # A cougar's black patch, where the whiskers meet the cheek.
    a.skin(Clay().blob((0.136, 0.892, -0.664), (0.045, 0.04, 0.05), rz=-0.5), "patch", voxel=0.006, tris=200, smooth=2,
           mirror=mirror)
    dots = Clay()
    for dx, dy in ((0.04, 0.012), (0.072, -0.01), (0.038, -0.03)):
        dots.blob((0.055 + dx, 0.866 + dy, -0.766 + dx * 0.16), (0.0085, 0.0085, 0.008))
    a.skin(dots, "dark", voxel=0.0035, tris=130, smooth=0, mirror=mirror)
    return a


def cougar_jaw():
    """The lower jaw: slim, hinged back by the ears, with a big square chin. Its
    top is cut flat; the gums, teeth and tongue are set into it in the game."""
    a = Figure("cougarJaw")
    a.reach = 0.08
    c = Clay()
    for s in (-1, 1):
        c.limb([(s * 0.118, 0.79, -0.45), (s * 0.108, 0.768, -0.54), (s * 0.084, 0.757, -0.63), (s * 0.042, 0.762, -0.69), (0, 0.762, -0.7)],
               [0.046, 0.042, 0.038, 0.037, 0.037])
        c.blob((s * 0.034, 0.735, -0.69), (0.045, 0.04, 0.043))  # chin
    c.blob((0, 0.757, -0.55), (0.105, 0.034, 0.13))  # floor of the mouth
    c.cone((0, 0.722, -0.675), (0, 0.672, -0.655), 0.042)  # a scruff under the chin

    c.blob((0, 0.785, -0.708), (0.066, 0.034, 0.03))  # the lower lip, which fits up between the pads

    def top(v):
        front = min(1, max(0, (-0.67 - v.z) / 0.02)) * max(0, 1 - (v.x / 0.07) ** 2)
        return 0.787 + 0.017 * front

    def flat(v):
        v.y = min(v.y, top(v))

    return a.skin(c, "belly", tint=lip(lambda v: top(v) - 0.002, 0.011, up=False), voxel=0.0062, tris=1700, smooth=4, shape=flat)


def cougar_nose():
    a = Figure("cougarNose")
    a.reach = 0.06
    nose = Clay().blob((0, 0.915, -0.768), (0.06, 0.036, 0.034))
    nose.blob((0, 0.89, -0.763), (0.028, 0.034, 0.028))
    return a.skin(nose, "nose", voxel=0.0045, tris=420, smooth=3)


def cougar_ear(name, mirror):
    a = Figure(name)
    a.reach = 0.08
    outer = Clay().limb([(0.15, 1.08, -0.465), (0.19, 1.17, -0.47), (0.222, 1.255, -0.47)],
                        [(0.092, 0.048), (0.07, 0.036), (0.016, 0.012)])

    def cup(v):
        if v.z < -0.49:
            v.z = -0.49 + (v.z + 0.49) * 0.25

    a.skin(outer, "fur", voxel=0.0075, tris=500, smooth=3, shape=cup, mirror=mirror)
    inner = Clay().limb([(0.162, 1.11, -0.494), (0.19, 1.17, -0.5), (0.206, 1.215, -0.496)],
                        [(0.042, 0.012), (0.034, 0.01), (0.008, 0.006)], sides=14)
    a.skin(inner, "inner", voxel=0.0045, tris=200, smooth=2, mirror=mirror)
    tip = Clay().limb([(0.208, 1.215, -0.47), (0.226, 1.268, -0.47), (0.244, 1.315, -0.47)],
                      [0.026, 0.017, 0.004], sides=10)
    a.skin(tip, "dark", voxel=0.005, tris=160, smooth=2, mirror=mirror)
    return a


# -- the scuffle --------------------------------------------------------------

def dust_puff():
    """One lobe of a cartoon dust cloud, about a metre across."""
    c = Clay().blob((0, 0, 0), (0.36, 0.34, 0.36))
    for i in range(11):
        u = (i + 0.5) / 11
        polar, theta = math.acos(1 - 2 * u), i * 2.39996
        d = Vector((math.sin(polar) * math.cos(theta), math.cos(polar), math.sin(polar) * math.sin(theta)))
        r = 0.19 + (i % 3) * 0.035
        c.blob(d * 0.3, (r, r, r))
    a = Figure("dustPuff")
    a.reach = 0.3
    a.strength = 0.5
    return a.skin(c, "white", 0xF1E9DA, voxel=0.045, tris=420, smooth=3)


# -- export -------------------------------------------------------------------

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    figures = [
        kid_body(), kid_neck(), kid_head(),
        kid_hand("kidHandR", False), kid_hand("kidHandL", True),
        kid_hand("kidGripR", False, True), kid_hand("kidGripL", True, True),
        kid_foot("kidFootR", False), kid_foot("kidFootL", True),
        kid_shoe("kidShoeR", False), kid_shoe("kidShoeL", True),
        hair_crew(), hair_side(), hair_shaggy(), hair_mid(), hair_curly(), hair_long(), hair_pony(), tail_pony(),
        parted("hairPig", (0.236, 1.16, 0.045)), tail_pig("tailPigR", False), tail_pig("tailPigL", True),
        parted("hairBraid", (0.232, 1.075, 0.06)), tail_braid("tailBraidR", False), tail_braid("tailBraidL", True),
        cap_base(), cap_tail(), beanie(), beanie_pom(),
        antlers("kidAntlers", (0.11, 1.27, 0.03), 1.0),
        cougar_body(), cougar_paw(), cougar_paw("cougarPawWide", True), cougar_head(), cougar_pad("cougarPadR", False), cougar_pad("cougarPadL", True), cougar_jaw(), cougar_nose(), cougar_ear("cougarEarR", False),
        cougar_ear("cougarEarL", True), antlers("cougarAntlers", (0.075, 1.11, -0.47), 1.0),
        dust_puff(),
    ]
    collection = bpy.data.collections.new("characters")
    bpy.context.scene.collection.children.link(collection)
    total = 0
    for i, figure in enumerate(figures):
        figure.build(collection)
        total += len(figure.faces)
    out = os.path.join(ROOT, "public", "models", "characters.glb")
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_vertex_color="ACTIVE",
                              export_active_vertex_color_when_no_material=True, export_all_vertex_colors=False,
                              export_materials="EXPORT", export_animations=False)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "characters.blend"), compress=True)
    print(f"FIGURES {len(figures)}  TRIANGLES {total}  " + " ".join(f"{f.name}:{len(f.faces)}" for f in figures))


main()
