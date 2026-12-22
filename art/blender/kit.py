"""
Modelling helpers for the game's props.

Everything is authored in *game* coordinates: x to the right, y up, z towards
the front of the object, metres, standing at the origin. Each asset becomes one
Blender object whose material names are the game's texture keys and whose
vertex colours carry both the tint and a baked, painterly ambient shadow.
"""
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

MAX_EDGE = 0.32
AO_REACH = 0.28


def rgb(value):
    return ((value >> 16 & 255) / 255, (value >> 8 & 255) / 255, (value & 255) / 255)


def shade(value, k):
    """A lighter (k > 1) or darker version of a 0xRRGGBB colour."""
    parts = [min(255, int((value >> s & 255) * k)) for s in (16, 8, 0)]
    return parts[0] << 16 | parts[1] << 8 | parts[2]


class Asset:
    def __init__(self, name, ground=True, smooth=48):
        self.name = name
        self.ground = ground
        self.smooth = smooth
        self.verts = []
        self.faces = []  # (indices, key, uvs or None)
        self.tints = []  # per vertex
        self.unlit = set()  # vertices that skip baked shadow
        self.reach = AO_REACH
        self.strength = 1.0  # how dark the baked shadow goes

    # -- plumbing ---------------------------------------------------------

    def _take(self, bm, tint, key, matrix=None, uvs=None, lit=True, subdivide=True):
        if subdivide:
            for _ in range(3):
                long = [e for e in bm.edges if e.calc_length() > MAX_EDGE * 1.6]
                if not long:
                    break
                bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
        bm.verts.ensure_lookup_table()
        bm.verts.index_update()
        start = len(self.verts)
        for v in bm.verts:
            co = matrix @ v.co if matrix else v.co.copy()
            self.verts.append(co)
            self.tints.append(rgb(tint))
            if not lit:
                self.unlit.add(len(self.verts) - 1)
        for f in bm.faces:
            self.faces.append(([start + v.index for v in f.verts], key, uvs))
        bm.free()

    @staticmethod
    def _place(x, y, z, rx=0.0, ry=0.0, rz=0.0):
        rot = Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rx, 4, "X")
        return Matrix.Translation((x, y, z)) @ rot

    # -- shapes -----------------------------------------------------------

    def box(self, x, y, z, w, h, d, tint, key="oak", r=None, taper=1.0, rx=0.0, ry=0.0, rz=0.0, seg=1, lit=True):
        """A bevelled box centred on x/z with its bottom at y."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts)
        small = min(w, h, d)
        if r is None:
            r = 0.0 if small < 0.02 else min(0.045, small * 0.3)
        if r > 0:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, segments=seg, affect="EDGES", profile=0.5,
                            clamp_overlap=True)
        if taper != 1.0:
            for v in bm.verts:
                k = 1 + (taper - 1) * (v.co.y / h + 0.5)
                v.co.x *= k
                v.co.z *= k
        self._take(bm, tint, key, self._place(x, y + h / 2, z, rx, ry, rz), lit=lit)
        return self

    def puff(self, x, y, z, w, h, d, tint, key="fabric", round=0.55, cuts=4, rx=0.0, ry=0.0, rz=0.0):
        """A stuffed cushion: a box pulled towards an ellipsoid."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2.0)
        bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=cuts, use_grid_fill=True)
        for v in bm.verts:
            a, b, c = v.co
            s = Vector((
                a * math.sqrt(max(0, 1 - b * b / 2 - c * c / 2 + b * b * c * c / 3)),
                b * math.sqrt(max(0, 1 - a * a / 2 - c * c / 2 + a * a * c * c / 3)),
                c * math.sqrt(max(0, 1 - a * a / 2 - b * b / 2 + a * a * b * b / 3)),
            ))
            p = v.co.lerp(s, round)
            v.co = Vector((p.x * w / 2, p.y * h / 2, p.z * d / 2))
        self._take(bm, tint, key, self._place(x, y + h / 2, z, rx, ry, rz), subdivide=False)
        return self

    def lathe(self, x, y, z, profile, tint, key="gloss", sides=16, rx=0.0, ry=0.0, rz=0.0, sx=1.0, sz=1.0,
              lit=True):
        """A surface of revolution from (radius, height) pairs, bottom to top."""
        bm = bmesh.new()
        rings = []
        for radius, height in profile:
            if radius <= 0.0005:
                rings.append([bm.verts.new((0, height, 0))])
                continue
            rings.append([bm.verts.new((math.cos(i / sides * math.tau) * radius * sx, height,
                                        -math.sin(i / sides * math.tau) * radius * sz)) for i in range(sides)])
        for low, high in zip(rings, rings[1:]):
            for i in range(sides):
                j = (i + 1) % sides
                if len(low) == 1:
                    bm.faces.new((low[0], high[j], high[i])) if len(high) > 1 else None
                elif len(high) == 1:
                    bm.faces.new((low[i], low[j], high[0]))
                else:
                    bm.faces.new((low[i], low[j], high[j], high[i]))
        bm.normal_update()
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        self._take(bm, tint, key, self._place(x, y, z, rx, ry, rz), lit=lit, subdivide=False)
        return self

    def cyl(self, x, y, z, radius, height, tint, key="gloss", sides=12, top=None, lip=None, **kw):
        """An upright cylinder (or cone, with `top`) with softened rims."""
        top = radius if top is None else top
        lip = min(0.02, radius * 0.25, height * 0.25) if lip is None else lip
        profile = [(0, 0), (max(0, radius - lip), 0), (radius, lip), (top, height - lip), (max(0, top - lip), height),
                   (0, height)]
        return self.lathe(x, y, z, profile, tint, key, sides, **kw)

    def ball(self, x, y, z, rx, ry, rz, tint, key="gloss", sides=12, lit=True):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=sides, v_segments=max(5, sides * 2 // 3), radius=1.0)
        bmesh.ops.scale(bm, vec=(rx, ry, rz), verts=bm.verts)
        self._take(bm, tint, key, self._place(x, y, z), subdivide=False, lit=lit)
        return self

    def tube(self, points, radius, tint, key="metal", sides=7, steps=4, end_radius=None):
        """A round bar along a smooth curve through the points."""
        pts = [Vector(p) for p in points]
        path = []
        for i in range(len(pts) - 1):
            p0 = pts[max(0, i - 1)]
            p1, p2 = pts[i], pts[i + 1]
            p3 = pts[min(len(pts) - 1, i + 2)]
            for k in range(steps):
                t = k / steps
                path.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                                   + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t))
        path.append(pts[-1])
        end_radius = radius if end_radius is None else end_radius
        bm = bmesh.new()
        normal = None
        rings = []
        for i, p in enumerate(path):
            tangent = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            if normal is None:
                normal = tangent.orthogonal().normalized()
            else:
                normal = (normal - tangent * normal.dot(tangent)).normalized()
            side = tangent.cross(normal)
            r = radius + (end_radius - radius) * (i / (len(path) - 1))
            rings.append([bm.verts.new(p + (normal * math.cos(a) + side * math.sin(a)) * r)
                          for a in (j / sides * math.tau for j in range(sides))])
        for low, high in zip(rings, rings[1:]):
            for j in range(sides):
                bm.faces.new((low[j], low[(j + 1) % sides], high[(j + 1) % sides], high[j]))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        self._take(bm, tint, key, subdivide=False)
        return self

    def panel(self, x, y, z, w, h, key, tint=0xFFFFFF, rx=0.0, ry=0.0, rz=0.0):
        """A flat, front-facing picture with its texture fitted across it."""
        bm = bmesh.new()
        corners = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
        bm.faces.new([bm.verts.new((cx, cy, 0)) for cx, cy in corners])
        self._take(bm, tint, key, self._place(x, y, z, rx, ry, rz), uvs=[(0, 0), (1, 0), (1, 1), (0, 1)],
                   lit=False, subdivide=False)
        return self

    def flat(self, x, y, z, w, d, key, tint=0xFFFFFF, ry=0.0):
        """A horizontal fitted picture: rugs and table linen."""
        return self.panel(x, y, z, w, d, key, tint, rx=-math.pi / 2, ry=ry)

    def drape(self, x, y, z, w, h, depth, folds, tint, key="fabric", gather=0.0, cols=None):
        """A hanging curtain with soft vertical folds, pinched in by `gather` at waist height."""
        cols = cols or folds * 6
        rows = 5
        bm = bmesh.new()
        front, back = [], []
        for j in range(rows + 1):
            v = j / rows
            pinch = 1 - gather * math.exp(-((v - 0.36) ** 2) / 0.02)
            fr, bk = [], []
            for i in range(cols + 1):
                u = i / cols
                wave = math.sin(u * folds * math.tau) * depth * (1.15 - 0.35 * v)
                px = (u - 0.5) * w * pinch
                fr.append(bm.verts.new((px, v * h, wave + 0.012)))
                bk.append(bm.verts.new((px, v * h, wave - 0.012)))
            front.append(fr)
            back.append(bk)
        for j in range(rows):
            for i in range(cols):
                bm.faces.new((front[j][i], front[j][i + 1], front[j + 1][i + 1], front[j + 1][i]))
                bm.faces.new((back[j][i + 1], back[j][i], back[j + 1][i], back[j + 1][i + 1]))
        self._take(bm, tint, key, self._place(x, y, z), subdivide=False)
        return self

    # -- finishing --------------------------------------------------------

    def _face_data(self):
        normals, areas = [], []
        for idx, _, _ in self.faces:
            pts = [self.verts[i] for i in idx]
            n = Vector((0, 0, 0))
            for a, b in zip(pts, pts[1:] + pts[:1]):
                n += a.cross(b)
            areas.append(n.length / 2)
            normals.append(n.normalized() if n.length > 1e-12 else Vector((0, 1, 0)))
        return normals, areas

    def _bake(self, vertex_normals):
        polys = [idx for idx, _, _ in self.faces]
        verts = list(self.verts)
        if self.ground:
            n = len(verts)
            verts += [Vector((-6, -0.001, -6)), Vector((6, -0.001, -6)), Vector((6, -0.001, 6)),
                      Vector((-6, -0.001, 6))]
            polys = polys + [[n, n + 3, n + 2, n + 1]]
        tree = BVHTree.FromPolygons(verts, polys)
        rng = random.Random(7)
        samples = []
        while len(samples) < 22:
            p = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)))
            if 0.05 < p.length <= 1:
                samples.append(p.normalized())
        cache = {}
        colors = []
        for i, co in enumerate(self.verts):
            tint = self.tints[i]
            if i in self.unlit:
                colors.append((*tint, 1.0))
                continue
            n = vertex_normals[i]
            key = (round(co.x, 3), round(co.y, 3), round(co.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
            occ = cache.get(key)
            if occ is None:
                origin = co + n * 0.012
                total = 0.0
                for s in samples:
                    ray = s if s.dot(n) > 0 else -s
                    hit = tree.ray_cast(origin, ray, self.reach)
                    if hit[0] is not None:
                        total += 1 - 0.6 * hit[3] / self.reach
                occ = cache[key] = total / len(samples)
            occ = min(1.0, occ * 1.15) * self.strength
            # A gentle painted gradient: darker low down, warmer up top.
            height = min(1.0, max(0.0, co.y / 0.9)) if self.ground else 1.0
            lift = 0.9 + 0.1 * height + 0.05 * max(0.0, n.y)
            colors.append((
                min(1.0, tint[0] * lift * (1 - 0.56 * occ)),
                min(1.0, tint[1] * lift * (1 - 0.58 * occ)),
                min(1.0, tint[2] * lift * (1 - 0.44 * occ)),
                1.0,
            ))
        return colors

    def build(self, collection):
        normals, areas = self._face_data()
        around = [[] for _ in self.verts]
        for f, (idx, _, _) in enumerate(self.faces):
            for i in idx:
                around[i].append(f)
        limit = math.cos(math.radians(self.smooth))

        def corner_normal(f, i):
            n = Vector((0, 0, 0))
            for g in around[i]:
                if normals[g].dot(normals[f]) >= limit:
                    n += normals[g] * areas[g]
            return n.normalized() if n.length > 1e-12 else normals[f]

        vertex_normals = [Vector((0, 1, 0))] * len(self.verts)
        for i, faces in enumerate(around):
            n = Vector((0, 0, 0))
            for g in faces:
                n += normals[g] * areas[g]
            if n.length > 1e-12:
                vertex_normals[i] = n.normalized()
        colors = self._bake(vertex_normals)

        def to_blender(v):
            return (v.x, -v.z, v.y)

        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([to_blender(v) for v in self.verts], [], [idx for idx, _, _ in self.faces])
        keys = []
        for _, key, _ in self.faces:
            if key not in keys:
                keys.append(key)
        for key in keys:
            mesh.materials.append(bpy.data.materials.get(key) or bpy.data.materials.new(key))
        uv_layer = mesh.uv_layers.new(name="UVMap")
        loop_normals = []
        for f, poly in enumerate(mesh.polygons):
            idx, key, uvs = self.faces[f]
            poly.material_index = keys.index(key)
            for corner, loop in enumerate(poly.loop_indices):
                uv_layer.data[loop].uv = uvs[corner] if uvs else (0, 0)
                loop_normals.append(to_blender(corner_normal(f, idx[corner])))
        attr = mesh.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(colors):
            attr.data[i].color = c
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0
        mesh.shade_smooth()
        mesh.normals_split_custom_set(loop_normals)
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        collection.objects.link(obj)
        return obj
