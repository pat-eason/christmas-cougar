"""
Every piece of furniture, decoration and clutter in the game.

Run headless to rebuild public/models/props.glb (and art/blender/props.blend,
which opens as a browsable shelf of all of them):

    blender -b --factory-startup -P art/blender/props.py

Furniture keeps the footprint given in src/sim/furniture.ts so it matches the
collision boxes. Fronts face +z. Wall items hang on the plane z = 0, ceiling
items hang down from y = 0, table items stand on y = 0.
"""
import math
import os
import random
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from kit import Asset, shade  # noqa: E402

WOOD = 0xA9683A
DARK = 0x6B3E25
PALE = 0xD9A86C
BRASS = 0xE8B94F
IRON = 0x45464F
STEEL = 0xB9C2CC
WHITE = 0xF4F1EA
CREAM = 0xEFE3C4
RED = 0xC0323A
GREEN = 0x2F7A4C
BLUE = 0x35639C
BLACK = 0x23232A

ASSETS = []


def asset(name=None, **options):
    def register(build):
        ASSETS.append((name or build.__name__, options, build))
        return build
    return register


# -- shared parts ----------------------------------------------------------

def turned_legs(a, w, d, h, tint=DARK, t=0.06, inset=0.09):
    """Chunky lathe-turned legs with a bulb near the top."""
    profile = [(0, 0), (t * 0.62, 0), (t * 0.8, h * 0.07), (t * 0.55, h * 0.14), (t * 0.62, h * 0.6),
               (t * 1.05, h * 0.74), (t * 0.62, h * 0.84), (t * 0.95, h * 0.88), (t * 0.95, h), (0, h)]
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.lathe(sx * (w / 2 - inset), 0, sz * (d / 2 - inset), profile, tint, "oak", 10)


def knob(a, x, y, z, s=0.028, tint=BRASS):
    a.ball(x, y, z, s, s, s, tint, "metal", 10)


def drawers(a, x, y, z, w, h, rows, cols, tint, pulls="knob"):
    """Raised drawer or door fronts on a face at depth z."""
    cw, ch = w / cols, h / rows
    for r in range(rows):
        for c in range(cols):
            px = x - w / 2 + cw * (c + 0.5)
            py = y + ch * r
            # Dark reveal around each drawer, visible even in flat room light.
            a.box(px, py + 0.004, z + 0.003, cw - 0.018, ch - 0.01, 0.012, shade(tint, 0.48), r=0)
            a.box(px, py + 0.015, z, cw - 0.04, ch - 0.035, 0.035, shade(tint, 1.1), r=0.012)
            if pulls == "knob":
                if cw > 0.5:
                    for s in (-1, 1):
                        knob(a, px + s * cw * 0.22, py + ch / 2, z + 0.03)
                else:
                    knob(a, px, py + ch / 2, z + 0.03)
            else:
                a.tube([(px - 0.07, py + ch - 0.07, z + 0.02), (px - 0.05, py + ch - 0.07, z + 0.05),
                        (px + 0.05, py + ch - 0.07, z + 0.05), (px + 0.07, py + ch - 0.07, z + 0.02)],
                       0.009, pulls, steps=3, sides=6)


def carcass(a, w, d, h, tint, top=None, foot=0.08):
    """The body of a cabinet: plinth, box and an overhanging top."""
    a.box(0, 0, -0.02, w - 0.08, foot, d - 0.09, shade(tint, 0.6))
    a.box(0, foot, -0.01, w - 0.02, h - foot - 0.04, d - 0.04, tint)
    a.box(0, h - 0.055, 0, w, 0.055, d, top or shade(tint, 1.12), r=0.018)


def candle(a, x, y, z, h=0.16, tint=CREAM):
    a.cyl(x, y, z, 0.024, h, tint, "gloss", 8)
    a.ball(x, y + h + 0.025, z, 0.012, 0.03, 0.012, 0xFFC347, "glow", 8, lit=False)


def bauble(a, x, y, z, s, tint):
    a.ball(x, y, z, s, s, s, tint, "gloss", 8, lit=False)


def gift(a, x, y, z, w, h, d, paper, ribbon, ry=0.0):
    a.box(x, y, z, w, h, d, paper, "fabric", r=0.015, ry=ry)
    a.box(x, y, z, w * 0.16, h + 0.006, d + 0.008, ribbon, "gloss", r=0.004, ry=ry)
    a.box(x, y, z, w + 0.008, h + 0.004, d * 0.16, ribbon, "gloss", r=0.004, ry=ry)
    for s in (-1, 1):
        a.tube([(x, y + h, z), (x + s * w * 0.2, y + h + w * 0.16, z), (x + s * w * 0.3, y + h + w * 0.04, z),
                (x, y + h + 0.005, z)], 0.012, ribbon, "gloss", sides=5, steps=4)
    a.ball(x, y + h + 0.012, z, 0.022, 0.016, 0.022, ribbon)


def book(a, x, y, z, w, h, d, tint, ry=0.0):
    a.box(x, y, z, w, h, d, tint, "leather", r=0.006, ry=ry)
    a.box(x + 0.006, y + 0.008, z, w - 0.004, h - 0.016, d - 0.014, CREAM, "cardboard", r=0.0, ry=ry)


def shelf_books(a, x0, x1, y, z, depth, height, rng):
    colors = [0x9E2F35, 0x2F5C8E, 0x3F7A4A, 0xC08F3A, 0x6B4A7C, 0xD8CDB2, 0x7A4A2C, 0x1F6470]
    x = x0
    while x < x1 - 0.04:
        w = rng.uniform(0.035, 0.075)
        if rng.random() < 0.08:
            x += rng.uniform(0.08, 0.16)
            continue
        h = height * rng.uniform(0.66, 0.98)
        lean = 0.2 if rng.random() < 0.14 else 0.0
        tint = rng.choice(colors)
        a.box(x + w / 2, y, z, w * 0.92, h, depth * rng.uniform(0.8, 1.0), tint, "leather", r=0.006, rz=lean)
        a.box(x + w / 2, y + h * 0.72, z + depth * 0.46, w * 0.7, 0.018, 0.02, BRASS, "metal", r=0.0, rz=lean)
        x += w + (0.05 if lean else 0.002)


# -- bedroom ---------------------------------------------------------------

@asset()
def bed(a, wide=False):
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.lathe(sx * 0.55, 0, sz * 1.0, [(0, 0), (0.05, 0), (0.07, 0.05), (0.05, 0.1), (0.06, 0.34), (0, 0.34)],
                    DARK, "oak", 10)
    a.box(0, 0.32, 0, 1.2, 0.14, 2.1, WOOD)
    a.puff(0, 0.42, 0.02, 1.16, 0.2, 2.02, WHITE, round=0.3)
    a.puff(0, 0.5, 0.05, 1.12, 0.11, 1.9, CREAM, round=0.3, cuts=5)  # the sheet
    # Curved headboard and low footboard with ball finials.
    a.box(0, 0.36, -1.02, 1.14, 0.62, 0.08, WOOD)
    a.tube([(-0.58, 0.96, -1.02), (-0.3, 1.1, -1.02), (0, 1.16, -1.02), (0.3, 1.1, -1.02), (0.58, 0.96, -1.02)],
           0.05, DARK, "oak")
    a.puff(0, 0.84, -1.02, 0.92, 0.3, 0.1, WOOD, "oak", round=0.6, cuts=4)
    a.box(0, 0.3, 1.02, 1.16, 0.36, 0.07, WOOD)
    for x, z, h in ((-0.6, -1.02, 1.0), (0.6, -1.02, 1.0), (-0.6, 1.02, 0.7), (0.6, 1.02, 0.7)):
        a.cyl(x, 0.02, z, 0.05, h, DARK, "oak", 10)
        a.ball(x, h + 0.075, z, 0.065, 0.065, 0.065, DARK, "oak", 10)

    if wide:
        # Widen the boards and mattress but keep the turned posts round.
        for v in a.verts:
            v.x += max(-0.6, min(0.6, v.x * 1.25))
    for x in ([-0.6, 0.6] if wide else [0.04]):
        a.puff(x, 0.6, -0.75, 0.79, 0.235, 0.395, WHITE, round=0.68, ry=0.14 if x > 0 else -0.09)


@asset()
def doubleBed(a):
    bed(a, wide=True)


@asset()
def bench(a):
    turned_legs(a, 1.38, 0.48, 0.37, inset=0.085)
    a.box(0, 0.33, 0, 1.4, 0.09, 0.5, WOOD)
    a.puff(0, 0.4, 0, 1.38, 0.11, 0.49, GREEN, "knit", round=0.5)
    for x in (-0.56, -0.28, 0, 0.28, 0.56):
        knob(a, x, 0.37, 0.25, 0.016)


@asset()
def sideboard(a):
    turned_legs(a, 2.1, 0.6, 0.18)
    carcass(a, 2.1, 0.6, 0.94, DARK, WOOD, foot=0.16)
    drawers(a, 0, 0.18, 0.28, 2, 0.48, 1, 4, WOOD)
    drawers(a, 0, 0.66, 0.28, 2, 0.21, 1, 3, WOOD, BRASS)
    for x in (-0.82, 0.82):
        candle(a, x, 0.94, 0, 0.24, RED)
    for x in (-0.4, 0, 0.4):
        for k in range(4):
            a.cyl(x, 0.94 + k * 0.023, 0, 0.135, 0.024, WHITE, "gloss", 12, top=0.16)


@asset()
def workLight(a):
    # A tripod floodlight with a protective wire cage.
    for k in range(3):
        t = math.tau * k / 3
        a.tube([(0, 0.57, 0), (0.32 * math.sin(t), 0.02, 0.32 * math.cos(t))], 0.025, IRON, steps=1)
    a.cyl(0, 0.32, 0, 0.034, 1.04, BRASS, "metal")
    a.box(0, 1.29, 0, 0.45, 0.34, 0.19, 0xE58A1C, "metal", r=0.036)
    for sign in (-1, 1):
        a.box(0, 1.33, sign * 0.1, 0.37, 0.25, 0.015, 0xFFE59F, "glow", lit=False)
        for j in range(-2, 3):
            a.box(j * 0.07, 1.32, sign * 0.119, 0.014, 0.27, 0.016, IRON, "metal")
    a.tube([(-0.15, 1.62, 0), (-0.14, 1.71, 0), (0.14, 1.71, 0), (0.15, 1.62, 0)], 0.019, IRON)


@asset()
def musicStand(a):
    a.cyl(0, 0, 0, 0.19, 0.045, IRON, "metal")
    a.cyl(0, 0.045, 0, 0.019, 0.99, BRASS, "metal")
    a.box(0, 0.97, 0, 0.55, 0.38, 0.04, DARK, rx=-0.26)
    a.box(0, 0.95, 0.075, 0.57, 0.045, 0.13, WOOD)
    for x in (-0.12, 0.12):
        a.box(x, 0.995, 0.03, 0.23, 0.32, 0.009, CREAM, "cardboard", rx=-0.26)
        for j in range(8):
            a.box(x, 1.035 + j * 0.032, 0.07 - j * 0.0085, 0.18, 0.008, 0.006, IRON, r=0)


@asset()
def playMat(a):
    a.box(0, 0, 0, 3.6, 0.01, 2.8, DARK, "knit", r=0)
    for i in range(5):
        for j in range(4):
            tint = (RED, 0xE6B740, BLUE, GREEN)[(i + j * 3) % 4]
            a.box((i - 2) * 0.72, 0.01, (j - 1.5) * 0.7, 0.71, 0.02, 0.69, tint, "knit", r=0.008)


@asset()
def manorRug(a):
    a.box(0, 0, 0, 5.4, 0.01, 3.8, 0x1C2A4A, "knit", r=0)
    a.flat(0, 0.014, 0, 5.3, 3.7, "rugBlue")



@asset()
def bedQuilt(a):
    """The bedclothes on their own, so that they can be thrown off."""
    # Quilt: a plump top that spills over both sides, with a turned-down sheet.
    a.puff(0, 0.52, 0.27, 1.24, 0.17, 1.5, RED, "knit", round=0.35, cuts=6)
    for s in (-1, 1):
        a.puff(s * 0.59, 0.34, 0.28, 0.09, 0.27, 1.46, shade(RED, 0.85), "knit", round=0.3, cuts=4, rx=s * 0.045)
    a.puff(0, 0.585, -0.43, 1.22, 0.1, 0.2, CREAM, round=0.45, cuts=4)
    for z, tint in ((0.0, CREAM), (0.55, GREEN), (0.68, CREAM)):
        a.box(0, 0.655, z, 1.04, 0.022, 0.075, tint, "knit", r=0.008)


@asset()
def wardrobe(a):
    turned_legs(a, 1.2, 0.65, 0.14, t=0.07)
    a.box(0, 0.12, 0, 1.16, 1.86, 0.6, 0x8A4F2C)
    a.box(0, 1.96, 0, 1.28, 0.08, 0.7, DARK, r=0.025)
    a.tube([(-0.55, 2.04, 0.26), (-0.25, 2.14, 0.26), (0, 2.2, 0.26), (0.25, 2.14, 0.26), (0.55, 2.04, 0.26)],
           0.035, DARK, "oak")
    knob(a, 0, 2.24, 0.26, 0.045)
    for s in (-1, 1):
        a.box(s * 0.29, 0.2, 0.31, 0.55, 1.72, 0.04, 0x9C5C33, r=0.012)
        a.box(s * 0.29, 0.34, 0.335, 0.39, 0.62, 0.02, 0x8A4F2C, r=0.02)
        for i in range(7):
            a.box(s * 0.29, 1.22 + i * 0.085, 0.335, 0.39, 0.05, 0.03, DARK, r=0.012, rx=0.5)
        knob(a, s * 0.07, 1.05, 0.36, 0.035)
        a.box(s * 0.07, 0.9, 0.338, 0.035, 0.09, 0.015, BRASS, "metal")


@asset()
def dresser(a):
    carcass(a, 1.2, 0.5, 0.98, 0x9A5B32)
    drawers(a, -0.0, 0.12, 0.235, 1.12, 0.78, 3, 1, 0x9A5B32)
    a.box(0, 0.98, 0.02, 0.62, 0.012, 0.36, CREAM, "knit", r=0.003)


@asset()
def nightstand(a):
    turned_legs(a, 0.5, 0.5, 0.18, t=0.04, inset=0.06)
    a.box(0, 0.17, -0.01, 0.46, 0.4, 0.45, 0x9A5B32)
    a.box(0, 0.56, 0, 0.52, 0.045, 0.5, shade(WOOD, 1.12), r=0.015)
    drawers(a, 0, 0.19, 0.215, 0.42, 0.36, 2, 1, 0x9A5B32)


@asset()
def chest(a):
    a.box(0, 0.04, 0, 1.18, 0.5, 0.68, RED, "oak", r=0.04)
    a.lathe(0, 0.52, 0, [(0, -0.59), (0.2, -0.59), (0.2, 0.59), (0, 0.59)], BLUE, "oak", 20, rz=math.pi / 2,
            sx=0.82, sz=1.72)
    for x in (-0.52, 0.52):
        a.box(x, 0.02, 0, 0.09, 0.54, 0.71, BRASS, "metal", r=0.012)
        a.tube([(x, 0.52, 0.345), (x, 0.66, 0.24), (x, 0.705, 0), (x, 0.66, -0.24), (x, 0.52, -0.345)], 0.028,
               BRASS)
    a.box(0, 0.42, 0.35, 0.16, 0.18, 0.04, BRASS, "metal")
    knob(a, 0, 0.47, 0.38, 0.022, IRON)
    for i, x in enumerate((-0.3, -0.1, 0.1, 0.3)):
        a.ball(x, 0.25, 0.345, 0.055, 0.055, 0.012, (0xF2C94C, 0xF4F1EA, 0x58B368, 0xF4F1EA)[i], "gloss", 10)
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.ball(sx * 0.52, 0.035, sz * 0.27, 0.055, 0.035, 0.055, DARK, "oak", 8)


# -- living and dining -----------------------------------------------------

def sofa(a, w, tint, seats):
    dark = shade(tint, 0.82)
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.lathe(sx * (w / 2 - 0.12), 0, sz * 0.32, [(0, 0), (0.03, 0), (0.055, 0.11), (0, 0.11)], DARK, "oak", 8)
    a.box(0, 0.1, 0.0, w - 0.06, 0.26, 0.86, dark, "fabric", r=0.08)
    a.puff(0, 0.3, -0.3, w - 0.14, 0.62, 0.3, dark, round=0.3, cuts=5, rx=-0.1)
    inner = w - 0.4
    sw = inner / seats
    for i in range(seats):
        x = -inner / 2 + sw * (i + 0.5)
        sag = 0.035 if seats == 3 and i == 1 else 0
        a.puff(x, 0.32, 0.12, sw + 0.01, 0.215 - sag, 0.64, tint, round=0.48, rx=0.045)
        a.tube([(x - sw * 0.44, 0.41, 0.42), (x, 0.395 - sag, 0.442), (x + sw * 0.44, 0.41, 0.42)],
               0.009, shade(tint, 1.35), "fabric", sides=5, steps=3)
        a.puff(x, 0.47, -0.15, sw - 0.02, 0.46 - sag, 0.255, tint, round=0.53, rx=-0.19, rz=0.045 * (i - (seats - 1) / 2))
    for s in (-1, 1):
        x = s * (w / 2 - 0.12)
        a.box(x, 0.14, 0.01, 0.2, 0.42, 0.84, dark, "fabric", r=0.06)
        a.lathe(x, 0.57, 0.01, [(0, -0.42), (0.105, -0.41), (0.125, -0.3), (0.125, 0.36), (0.105, 0.42), (0, 0.43)],
                tint, "fabric", 14, rx=math.pi / 2)
        knob(a, x, 0.57, 0.445, 0.035)


@asset()
def couch(a):
    sofa(a, 2.2, 0x3F8462, 3)
    a.puff(-0.66, 0.5, -0.02, 0.4, 0.36, 0.16, RED, "knit", round=0.6, rz=0.16, rx=-0.22)
    a.puff(0.7, 0.5, -0.02, 0.36, 0.33, 0.15, CREAM, "knit", round=0.6, rz=-0.2, rx=-0.22)
    # A blanket thrown over one arm.
    a.puff(0.99, 0.66, 0.06, 0.34, 0.08, 0.5, 0xC9A24A, "knit", round=0.3, rz=-0.05)
    a.puff(1.1, 0.34, 0.06, 0.06, 0.38, 0.48, 0xC9A24A, "knit", round=0.3)
    for i in range(7):
        a.cyl(1.11, 0.27, -0.14 + i * 0.065, 0.012, 0.09, CREAM, "knit", 6)


@asset()
def armchair(a):
    sofa(a, 0.9, 0xB4483C, 1)
    for s in (-1, 1):
        a.puff(s * 0.3, 0.72, -0.3, 0.18, 0.28, 0.24, shade(0xB4483C, 0.9), round=0.6, cuts=4)
    a.puff(0.02, 0.5, 0.0, 0.3, 0.27, 0.13, CREAM, "knit", round=0.6, rx=-0.3, rz=0.1)


@asset()
def coffeeTable(a):
    turned_legs(a, 1.16, 0.66, 0.4, t=0.055, inset=0.08)
    a.box(0, 0.38, 0, 1.2, 0.065, 0.7, WOOD, r=0.028)
    a.box(0, 0.33, 0, 1.0, 0.06, 0.52, DARK)
    a.box(0, 0.14, 0, 0.98, 0.028, 0.48, DARK, r=0.008)
    for i, tint in enumerate((RED, BLUE, CREAM)):
        book(a, -0.18, 0.17 + i * 0.038, 0.02, 0.3, 0.036, 0.22, tint, ry=i * 0.18 - 0.15)
    a.box(0.24, 0.17, 0, 0.26, 0.07, 0.2, 0xC9A24A, "fabric")


@asset()
def table(a):
    turned_legs(a, 1.56, 0.96, 0.74, t=0.075, inset=0.12)
    a.box(0, 0.72, 0, 1.6, 0.075, 1.0, WOOD, r=0.025)
    a.box(0, 0.63, 0, 1.34, 0.1, 0.74, DARK)
    # A tablecloth that hangs over the long sides, high enough to crawl under.
    a.box(0, 0.793, 0, 1.64, 0.012, 1.04, 0xB8323A, "knit", r=0.004)
    for s in (-1, 1):
        a.drape(0, 0.55, s * 0.522, 1.64, 0.248, 0.014, 9, 0xB8323A, "knit")
        a.box(0, 0.806, s * 0.34, 1.64, 0.006, 0.05, CREAM, "knit", r=0.0)


@asset()
def chair(a):
    for sx in (-1, 1):
        a.tube([(sx * 0.19, 0, 0.2), (sx * 0.19, 0.45, 0.2)], 0.03, DARK, "oak", end_radius=0.035)
        a.tube([(sx * 0.2, 0, -0.24), (sx * 0.19, 0.45, -0.2), (sx * 0.2, 0.92, -0.25)], 0.033, DARK, "oak")
        a.tube([(sx * 0.19, 0.18, 0.2), (sx * 0.19, 0.18, -0.21)], 0.018, DARK, "oak", steps=1)
    a.box(0, 0.43, 0, 0.48, 0.06, 0.48, WOOD, r=0.025)
    a.puff(0, 0.47, 0.01, 0.44, 0.08, 0.42, RED, "knit", round=0.45, cuts=4)
    for x in (-0.08, 0.08):
        a.tube([(x, 0.49, -0.21), (x, 0.82, -0.245)], 0.018, WOOD, "oak", steps=1)
    a.tube([(-0.22, 0.86, -0.25), (0, 0.93, -0.27), (0.22, 0.86, -0.25)], 0.045, WOOD, "oak")


@asset()
def desk(a, sewing=False):
    turned_legs(a, 1.36, 0.66, 0.74, t=0.05, inset=0.07)
    a.box(0, 0.73, 0, 1.4, 0.06, 0.7, WOOD, r=0.022)
    a.box(0.44, 0.24, -0.01, 0.42, 0.5, 0.62, 0x8A4F2C)
    drawers(a, 0.44, 0.25, 0.305, 0.4, 0.46, 3, 1, 0x8A4F2C)
    a.box(-0.24, 0.793, 0.08, 0.48, 0.006, 0.32, GREEN, "leather", r=0.0)
    if sewing:
        # Flywheel, needle, spool, and an unfinished patchwork quilt.
        a.box(-0.18, 0.8, 0, 0.64, 0.065, 0.31, BLACK, "metal")
        a.box(0.02, 0.86, 0, 0.16, 0.33, 0.18, IRON, "gloss")
        a.box(-0.17, 1.105, 0, 0.54, 0.14, 0.18, IRON, "gloss", r=0.05)
        a.box(-0.39, 0.985, 0, 0.11, 0.18, 0.15, BLACK, "metal")
        a.cyl(-0.39, 0.866, 0, 0.009, 0.13, STEEL, "metal")
        a.cyl(0.115, 1.155, 0, 0.11, 0.05, BRASS, "metal", rx=0, rz=math.pi / 2)
        a.cyl(-0.15, 1.245, 0, 0.034, 0.085, RED, "knit")
        for i, color in enumerate((RED, CREAM, GREEN)):
            a.puff(0.42, 0.79 + i * 0.067, -0.04, 0.38, 0.08, 0.43, color, "knit", ry=0.04 * i)
        return
    # A beige computer with a chunky monitor.
    a.box(-0.24, 0.79, -0.16, 0.46, 0.36, 0.34, 0xD9D2BE, "gloss", r=0.05)
    a.box(-0.24, 0.83, 0.008, 0.38, 0.28, 0.012, BLACK, "gloss")
    a.panel(-0.24, 0.97, 0.018, 0.34, 0.24, "screen")
    a.box(-0.24, 0.795, 0.19, 0.4, 0.028, 0.13, 0xD9D2BE, "gloss", r=0.008)
    a.box(-0.24, 0.822, 0.19, 0.36, 0.006, 0.09, 0x8F8A7C, "fabric", r=0.0)
    a.cyl(0.2, 0.795, 0.14, 0.04, 0.09, RED, "gloss", 12)
    for i in range(4):
        a.tube([(0.2, 0.86, 0.14), (0.18 + i * 0.015, 0.99, 0.12 + (i % 2) * 0.04)], 0.006,
               (BRASS, BLUE, GREEN, RED)[i], "gloss", sides=5, steps=1)


@asset()
def sewingDesk(a):
    desk(a, sewing=True)


@asset()
def tv(a):
    carcass(a, 1.5, 0.45, 0.52, DARK, foot=0.07)
    drawers(a, 0, 0.09, 0.205, 1.42, 0.37, 1, 3, DARK)
    # A deep-backed tube television.
    a.box(0, 0.53, -0.05, 1.04, 0.66, 0.28, 0x34353E, "gloss", r=0.06)
    a.box(0, 0.6, -0.2, 0.7, 0.5, 0.14, 0x2A2B33, "gloss", r=0.08)
    a.box(-0.07, 0.585, 0.09, 0.8, 0.55, 0.012, BLACK, "gloss", r=0.02)
    a.panel(-0.07, 0.86, 0.1, 0.72, 0.48, "screen")
    for i, y in enumerate((1.04, 0.95)):
        a.cyl(0.42, y, 0.09, 0.039, 0.047, STEEL, "metal", 10, rx=math.pi / 2)
    for i in range(5):
        a.box(0.42, 0.64 + i * 0.034, 0.093, 0.09, 0.012, 0.008, BLACK, "gloss", r=0.0)
    for s in (-1, 1):
        a.tube([(0, 1.19, -0.08), (s * 0.24, 1.48, -0.1)], 0.008, STEEL, steps=1, sides=5)
        a.ball(s * 0.24, 1.49, -0.1, 0.02, 0.02, 0.02, STEEL, "metal", 8)


@asset()
def tree(a):
    a.cyl(0, 0, 0, 0.24, 0.28, 0xA83C2E, "gloss", 14, top=0.3)
    a.cyl(0, 0.26, 0, 0.09, 0.24, DARK, "oak", 10)
    tiers = [(0.36, 0.62, 0.56), (0.72, 0.53, 0.52), (1.05, 0.44, 0.48), (1.37, 0.35, 0.44), (1.68, 0.25, 0.42),
             (1.95, 0.15, 0.34)]
    rng = random.Random(3)
    for i, (y, radius, height) in enumerate(tiers):
        green = (0x23663C, 0x2C7846)[i % 2]
        sides = 22
        bm_profile = [(0, y + 0.08), (radius * 0.96, y), (radius, y + 0.05), (radius * 0.5, y + height * 0.5),
                      (radius * 0.12, y + height), (0, y + height)]
        a.lathe(0, 0, 0, bm_profile, green, "needles", sides, ry=i * 0.4)
        # Drooping tips break up the cone.
        for k in range(11):
            ang = k / 11 * math.tau + i * 0.57
            x, z = math.cos(ang) * radius * 0.9, math.sin(ang) * radius * 0.9
            a.tube([(x * 0.55, y + height * 0.34, z * 0.55), (x, y + 0.08, z), (x * (1.15 + 0.12 * math.sin(ang * 4)), y - 0.055 * (k % 3), z * (1.15 + 0.12 * math.sin(ang * 4)))],
                   0.055, shade(green, 1.12), "needles", sides=5, steps=3, end_radius=0.008)
    for i in range(34):
        t = i / 34
        y = 0.45 + t * 1.75
        r = 0.6 * (1 - t) + 0.09
        ang = i * 2.399
        bauble(a, math.cos(ang) * r, y, math.sin(ang) * r, 0.087 if i % 6 == 0 else rng.uniform(0.04, 0.06),
               (RED, BRASS, 0x3D7BD0, 0xD9D9E4, 0x9B4FB0)[i % 5])
    garland = []
    for i in range(40):
        t = i / 39
        ang = t * math.tau * 3.2
        r = 0.62 * (1 - t) + 0.08
        garland.append((math.cos(ang) * r, 0.52 + t * 1.6 + math.sin(ang * 4) * 0.059, math.sin(ang) * r))
    a.tube(garland, 0.017, BRASS, "metal", sides=5, steps=3)
    # Star on top.
    for k in range(5):
        ang = k / 5 * math.tau
        a.tube([(0, 2.34, 0), (math.sin(ang) * 0.16, 2.34 + math.cos(ang) * 0.16, 0)], 0.045, 0xFFD84A, "gloss",
               sides=4, steps=1, end_radius=0.004)
    a.ball(0, 2.34, 0, 0.06, 0.06, 0.06, 0xFFE27A, "glow", 10, lit=False)


@asset()
def fireplace(a):
    a.box(0, 0, 0.0, 2.0, 0.09, 0.55, 0x8C8780, "concrete", r=0.02)
    for s in (-1, 1):
        a.box(s * 0.74, 0.08, -0.06, 0.48, 1.04, 0.4, 0xFFFFFF, "brick", r=0.02)
        a.box(s * 0.74, 0.09, 0.15, 0.34, 0.99, 0.05, CREAM, "gloss", r=0.015)
        for k in (-0.07, 0.0, 0.07):
            a.box(s * 0.74 + k, 0.2, 0.18, 0.025, 0.72, 0.02, shade(CREAM, 0.88), "gloss", r=0.01)
    a.box(0, 0.86, -0.06, 1.0, 0.26, 0.4, 0xFFFFFF, "brick", r=0.02)
    a.box(0, 0.87, 0.15, 1.08, 0.2, 0.05, CREAM, "gloss", r=0.015)
    a.box(0, 0.08, -0.24, 1.0, 0.8, 0.04, 0x1A0E0A, "concrete", r=0.0)
    a.box(0, 1.1, 0.01, 2.14, 0.1, 0.56, DARK, r=0.03)
    a.box(0, 1.06, 0.01, 2.02, 0.05, 0.48, WOOD, r=0.015)
    for x in (-0.395, 0, 0.395):
        a.box(x, 0.025, 0.32, 0.385, 0.084, 0.18, 0x796058, "concrete", r=0.015)
    # Chimney breast above.
    a.box(0, 1.2, -0.14, 1.2, 1.7, 0.25, 0xFFFFFF, "brick", r=0.02)
    a.box(0, 2.84, -0.14, 1.3, 0.08, 0.29, CREAM, "gloss", r=0.015)
    for i, x in enumerate((-0.2, 0.02, 0.22)):
        a.cyl(x, 0.14 + (i == 1) * 0.07, 0.02, 0.06, 0.5, 0x5A3420, "oak", 8, rz=math.pi / 2,
              ry=(i - 1) * 0.3)
    for x in (-0.34, 0.34):
        a.tube([(x, 0.09, 0.18), (x, 0.26, 0.2), (x * 0.8, 0.3, 0.14)], 0.022, IRON)
        a.ball(x, 0.31, 0.2, 0.035, 0.035, 0.035, BRASS, "metal", 8)
    for x in (-0.82, 0.82):
        candle(a, x, 1.2, 0.06, 0.2, RED)
        a.cyl(x, 1.2, 0.06, 0.05, 0.02, BRASS, "metal", 10)


@asset()
def stocking(a):
    a.puff(0, 1.02, 0.0, 0.17, 0.3, 0.09, RED, "knit", round=0.42, cuts=4, rz=0.06)
    a.puff(0.06, 0.95, 0.0, 0.29, 0.15, 0.1, RED, "knit", round=0.6, cuts=4, rz=0.14)
    a.puff(0.17, 0.955, 0.0, 0.11, 0.13, 0.11, GREEN, "knit", round=0.7, cuts=3)
    a.puff(-0.015, 1.27, 0.0, 0.21, 0.11, 0.12, WHITE, "knit", round=0.45, cuts=4)
    a.tube([(0.02, 1.36, 0.02), (0.0, 1.43, 0.0), (-0.02, 1.37, -0.02)], 0.006, BRASS, sides=4, steps=3)
    a.cyl(0.035, 1.34, 0.02, 0.018, 0.12, RED, "candy", 8, rz=-0.3)


@asset()
def presents(a):
    # A trailing ribbon and the envelope that slipped off the green box.
    a.box(-0.19, 0.006, 0.255, 0.23, 0.009, 0.14, CREAM, "cardboard", r=0, ry=-0.28)
    a.tube([(-0.14, 0.018, 0.14), (-0.08, 0.055, 0.22), (0.015, 0.021, 0.31),
            (0.09, 0.065, 0.32), (0.18, 0.018, 0.285)], 0.013, BRASS, "metal", sides=5, steps=4)
    gift(a, -0.21, 0, -0.06, 0.45, 0.34, 0.42, 0x2F7A4C, BRASS, 0.1)
    gift(a, 0.24, 0, 0.1, 0.33, 0.24, 0.34, RED, WHITE, -0.25)
    gift(a, -0.18, 0.34, -0.06, 0.26, 0.2, 0.26, BLUE, WHITE, 0.4)
    gift(a, 0.2, 0, -0.24, 0.22, 0.16, 0.2, 0xB15FB8, BRASS, 0.2)


@asset()
def curtain(a):
    a.tube([(-0.78, 2.4, 0.02), (0.78, 2.4, 0.02)], 0.025, BRASS, steps=1)
    for s in (-1, 1):
        a.ball(s * 0.8, 2.4, 0.02, 0.05, 0.05, 0.05, BRASS, "metal", 10)
    a.drape(0, 0.03, 0.02, 1.4, 2.35, 0.09, 7, 0x9A2F44)
    a.box(0, 2.3, 0.1, 1.52, 0.16, 0.08, 0x7A2234, "fabric", r=0.03)
    for i in range(12):
        a.ball(-0.69 + i * 0.125, 2.29, 0.12, 0.022, 0.03, 0.022, BRASS, "knit", 7)


@asset()
def rug(a):
    a.box(0, 0, 0, 2.4, 0.012, 1.8, 0x6E2028, "knit", r=0.003)
    a.flat(0, 0.016, 0, 2.34, 1.74, "rugRed")


@asset()
def cuckoo(a):
    a.box(0, 0, 0, 0.72, 0.1, 0.42, DARK, r=0.025)
    a.box(0, 0.09, 0, 0.62, 1.3, 0.36, 0x7A4326)
    a.box(0, 0.32, 0.185, 0.4, 0.86, 0.02, 0x2A170E, r=0.008)
    a.tube([(0.02, 1.12, 0.2), (-0.03, 0.55, 0.2)], 0.012, BRASS, steps=1)
    a.cyl(-0.03, 0.55, 0.2, 0.11, 0.025, BRASS, "metal", 18, rx=math.pi / 2)
    for x in (-0.11, 0.12):
        a.lathe(x, 0.6 + x, 0.2, [(0, 0), (0.035, 0.03), (0.03, 0.2), (0, 0.22)], 0x8A5A2A, "oak", 8)
    a.box(0, 1.39, 0, 0.78, 0.72, 0.42, WOOD)
    a.cyl(0, 1.66, 0.19, 0.22, 0.04, DARK, "oak", 20, rx=math.pi / 2)
    a.panel(0, 1.66, 0.235, 0.38, 0.38, "clockFace")
    a.box(0, 1.92, 0.21, 0.16, 0.14, 0.03, 0x2A170E)
    a.ball(0, 1.99, 0.23, 0.035, 0.035, 0.035, 0xF2C94C, "gloss", 8)
    for s in (-1, 1):
        a.box(s * 0.26, 2.19, 0, 0.66, 0.07, 0.52, 0x5A2C1E, r=0.02, rz=s * -0.6)
        for k in range(3):
            a.ball(s * (0.34 - k * 0.06), 1.5 + k * 0.17, 0.22, 0.05, 0.07, 0.02, GREEN, "needles", 8)
    a.ball(0, 2.36, 0, 0.07, 0.09, 0.07, DARK, "oak", 8)


@asset()
def bookshelf(a):
    a.box(0, 0.06, -0.17, 1.56, 2.08, 0.05, DARK)
    a.box(0, 0, 0, 1.6, 0.08, 0.4, DARK, r=0.02)
    for s in (-1, 1):
        a.box(s * 0.76, 0.06, 0, 0.08, 2.08, 0.38, 0x8A4F2C)
    for i in range(4):
        a.box(0, 0.58 + i * 0.52, 0.0, 1.48, 0.045, 0.36, WOOD, r=0.012)
    a.box(0, 2.12, 0, 1.66, 0.1, 0.44, DARK, r=0.03)
    rng = random.Random(11)
    for i in range(4):
        y = 0.1 + i * 0.52 + (0.02 if i else 0)
        shelf_books(a, -0.71, 0.71 if i != 2 else 0.25, y, 0.02, 0.24, 0.44, rng)
    a.ball(0.5, 1.26, 0.02, 0.1, 0.11, 0.1, 0x4E8FB0, "gloss", 12)
    a.cyl(0.5, 1.14, 0.02, 0.07, 0.03, BRASS, "metal", 10)


@asset()
def plant(a):
    a.cyl(0, 0, 0, 0.17, 0.36, 0xC0673E, "gloss", 16, top=0.23)
    a.cyl(0, 0.34, 0, 0.245, 0.06, 0xAE5A34, "gloss", 16)
    a.cyl(0, 0.385, 0, 0.2, 0.02, 0x3A241A, "carpetGreen", 14)
    rng = random.Random(5)
    for i in range(16):
        ang = i * 2.4
        reach = rng.uniform(0.18, 0.34)
        top = rng.uniform(0.75, 1.28)
        x, z = math.cos(ang) * reach, math.sin(ang) * reach
        a.tube([(0, 0.38, 0), (x * 0.4, top * 0.85, z * 0.4), (x, top, z)], 0.012, 0x3F6A34, "needles", sides=5,
               steps=4)
        a.ball(x, top, z, 0.1, 0.025, 0.1, (0x3E8A46, 0x57A552, 0x2F7038)[i % 3], "gloss", 10)


@asset()
def piano(a):
    for x, z in ((-0.72, 0.7), (0.72, 0.7), (0, -0.82)):
        a.lathe(x, 0, z, [(0, 0), (0.05, 0), (0.06, 0.06), (0.045, 0.5), (0.085, 0.62), (0.085, 0.72), (0, 0.72)],
                0x1C1B22, "gloss", 12)
    a.box(0, 0.7, 0.34, 1.74, 0.26, 1.0, 0x1F1E26, "gloss", r=0.05)
    a.lathe(-0.3, 0.7, -0.22, [(0, 0), (0.55, 0), (0.57, 0.04), (0.57, 0.22), (0.55, 0.26), (0, 0.26)], 0x1F1E26,
            "gloss", 24, sz=1.3)
    a.box(0.33, 0.7, -0.05, 0.9, 0.26, 0.9, 0x1F1E26, "gloss", r=0.12)
    a.box(0, 0.965, 0.0, 1.66, 0.035, 1.5, 0x2A2933, "gloss", r=0.015)
    a.box(0, 0.74, 0.9, 1.6, 0.075, 0.2, 0x1F1E26, "gloss")
    for i in range(24):
        a.box(-0.73 + i * 0.0635, 0.81, 0.91, 0.056, 0.022, 0.17, WHITE, "gloss", r=0.004)
        if i % 7 not in (2, 6):
            a.box(-0.73 + i * 0.0635 + 0.032, 0.83, 0.87, 0.032, 0.022, 0.1, 0x121218, "gloss", r=0.003)
    a.box(0, 1.0, 0.62, 0.66, 0.26, 0.025, 0x1F1E26, "gloss", rx=-0.25)
    a.box(0, 1.03, 0.645, 0.46, 0.2, 0.008, CREAM, "cardboard", r=0.0, rx=-0.25)
    for x in (-0.07, 0.07):
        a.tube([(x, 0.7, 0.5), (x, 0.08, 0.6)], 0.012, BRASS, steps=1)
        a.box(x, 0.05, 0.65, 0.05, 0.03, 0.14, BRASS, "metal")


@asset()
def poolTable(a):
    for sx in (-1, 1):
        for sz in (-1, 0, 1):
            a.lathe(sx * 0.62, 0, sz * 1.18,
                    [(0, 0), (0.09, 0), (0.11, 0.08), (0.075, 0.2), (0.11, 0.5), (0.13, 0.66), (0, 0.66)], DARK, "oak",
                    12)
    a.box(0, 0.62, 0, 1.56, 0.18, 2.76, 0x7A4326, r=0.04)
    a.box(0, 0.795, 0, 1.36, 0.02, 2.56, 0x1F8A55, "knit", r=0.003)
    for sx in (-1, 1):
        a.box(sx * 0.74, 0.79, 0, 0.13, 0.07, 2.78, DARK, r=0.025)
        for sz in (-0.66, 0.66):
            a.box(sx * 0.655, 0.8, sz, 0.05, 0.045, 1.14, 0x237A4C, "knit")
    for sz in (-1, 1):
        a.box(0, 0.79, sz * 1.34, 1.4, 0.07, 0.13, DARK, r=0.025)
        a.box(0, 0.8, sz * 1.255, 1.12, 0.045, 0.05, 0x237A4C, "knit")
    for sx in (-1, 1):
        for sz in (-1, 0, 1):
            a.cyl(sx * 0.66, 0.84, sz * 1.27, 0.065, 0.022, 0x14120F, "leather", 12)
    colors = [0xF2C94C, BLUE, RED, 0x7A4FB0, 0xE8782E, GREEN, 0x8E2630, BLACK]
    k = 0
    for row in range(4):
        for i in range(row + 1):
            bauble(a, (i - row / 2) * 0.078, 0.853, 0.55 + row * 0.068, 0.037, colors[k % 8])
            k += 1
    bauble(a, 0.04, 0.853, -0.7, 0.037, WHITE)
    a.tube([(-0.45, 0.88, -1.15), (0.3, 0.88, -0.05)], 0.018, PALE, "oak", steps=1, end_radius=0.008)


@asset()
def globe(a):
    for k in range(3):
        ang = k / 3 * math.tau
        a.tube([(math.cos(ang) * 0.32, 0, math.sin(ang) * 0.32),
                (math.cos(ang) * 0.12, 0.22, math.sin(ang) * 0.12),
                (math.cos(ang) * 0.2, 0.52, math.sin(ang) * 0.2)], 0.028, DARK, "oak")
    a.cyl(0, 0.48, 0, 0.3, 0.05, WOOD, "oak", 20)
    a.ball(0, 0.86, 0, 0.29, 0.29, 0.29, 0x3E86B8, "gloss", 22)
    rng = random.Random(9)
    for i in range(12):
        t, p = rng.uniform(0, math.tau), rng.uniform(-0.9, 1.0)
        c = math.sqrt(1 - p * p)
        a.ball(math.cos(t) * c * 0.265, 0.86 + p * 0.265, math.sin(t) * c * 0.265, rng.uniform(0.05, 0.09),
               rng.uniform(0.04, 0.08), rng.uniform(0.05, 0.09), (0x6FA552, 0xC3A24E)[i % 2], "gloss", 10)
    ring = [(math.sin(i / 16 * math.tau) * 0.33, 0.86 + math.cos(i / 16 * math.tau) * 0.33, 0) for i in range(17)]
    a.tube(ring, 0.016, BRASS, "metal", sides=6, steps=3)


@asset()
def armor(a):
    a.box(0, 0, 0, 0.7, 0.1, 0.6, DARK, r=0.03)
    a.box(0, 0.09, 0, 0.56, 0.05, 0.46, 0x8C8780, "concrete")
    for s in (-1, 1):
        x = s * 0.13
        a.box(x, 0.13, 0.05, 0.15, 0.09, 0.27, STEEL, "metal", r=0.04)
        a.lathe(x, 0.2, 0, [(0, 0), (0.06, 0), (0.085, 0.3), (0.065, 0.36), (0.09, 0.4), (0.105, 0.72), (0, 0.74)],
                STEEL, "metal", 12)
        a.ball(x, 0.57, 0.04, 0.085, 0.07, 0.075, shade(STEEL, 1.1), "metal", 12)
        a.ball(s * 0.34, 1.53, 0, 0.14, 0.11, 0.13, shade(STEEL, 1.1), "metal", 14)
        a.tube([(s * 0.35, 1.5, 0), (s * 0.42, 1.2, 0.02), (s * 0.34, 0.95, 0.16)], 0.07, STEEL, "metal", sides=10,
               end_radius=0.05)
        a.ball(s * 0.33, 0.93, 0.18, 0.065, 0.075, 0.065, IRON, "metal", 10)
    a.cyl(0, 0.9, 0, 0.24, 0.16, shade(STEEL, 0.85), "metal", 16, top=0.19)
    a.lathe(0, 1.04, 0, [(0, 0), (0.19, 0), (0.2, 0.08), (0.28, 0.36), (0.3, 0.48), (0.22, 0.58), (0.1, 0.62),
                         (0, 0.62)], STEEL, "metal", 18, sz=0.7)
    a.box(0, 1.16, 0.195, 0.028, 0.34, 0.025, BRASS, "metal")
    a.ball(0, 1.82, 0, 0.17, 0.2, 0.18, shade(STEEL, 1.08), "metal", 18)
    a.cyl(0, 1.64, 0, 0.13, 0.08, STEEL, "metal", 14)
    a.box(0, 1.83, 0.16, 0.24, 0.03, 0.04, BLACK, "leather")
    for i in range(4):
        a.box(-0.06 + i * 0.04, 1.72, 0.165, 0.014, 0.08, 0.02, BLACK, "leather", r=0.0)
    a.tube([(0, 2.01, 0), (0, 2.16, -0.06), (0, 2.06, -0.24)], 0.055, RED, "fur", end_radius=0.012)
    a.tube([(0.36, 0.1, 0.24), (0.34, 2.02, 0.2)], 0.022, DARK, "oak", steps=1)
    a.lathe(0.34, 1.98, 0.2, [(0, 0), (0.045, 0.02), (0.075, 0.1), (0.015, 0.28), (0, 0.3)], STEEL, "metal", 8,
            sz=0.35)


@asset()
def grandStatue(a):
    stone = 0xD8D2C6
    a.box(0, 0, 0, 0.9, 0.12, 0.9, 0xA59F94, "concrete", r=0.03)
    a.box(0, 0.11, 0, 0.72, 0.52, 0.72, stone, "gloss", r=0.04)
    a.box(0, 0.62, 0, 0.84, 0.09, 0.84, 0xA59F94, "concrete", r=0.025)
    a.lathe(0, 0.7, 0, [(0, 0), (0.33, 0), (0.29, 0.12), (0.18, 0.55), (0.14, 0.78), (0.21, 0.98), (0.19, 1.08),
                        (0.07, 1.14), (0, 1.14)], stone, "gloss", 14, sz=0.82)
    a.ball(0, 2.0, 0.02, 0.13, 0.16, 0.13, stone, "gloss", 16)
    for i in range(9):
        ang = i / 9 * math.tau
        a.ball(math.cos(ang) * 0.11, 2.08 + math.sin(i * 2) * 0.02, math.sin(ang) * 0.11 - 0.02, 0.065, 0.06,
               0.065, shade(stone, 0.92), "gloss", 8)
    a.tube([(-0.17, 1.66, 0), (-0.34, 1.42, 0.12), (-0.14, 1.36, 0.24)], 0.06, stone, "gloss", end_radius=0.04)
    a.tube([(0.17, 1.66, 0), (0.36, 1.86, 0.06), (0.32, 2.14, 0.1)], 0.06, stone, "gloss", end_radius=0.04)
    a.ball(0.32, 2.2, 0.1, 0.07, 0.07, 0.07, BRASS, "metal", 10)


# -- kitchen and bathroom --------------------------------------------------

@asset()
def counter(a):
    a.box(0, 0, -0.04, 1.96, 0.09, 0.5, 0x4A3A30)
    a.box(0, 0.08, -0.02, 2.0, 0.8, 0.58, 0x8FB7A4, "oak")
    drawers(a, 0, 0.09, 0.28, 1.96, 0.56, 1, 4, 0x8FB7A4, STEEL)
    drawers(a, 0, 0.66, 0.28, 1.96, 0.2, 1, 4, 0x8FB7A4, STEEL)
    a.box(0, 0.875, 0.01, 2.0, 0.055, 0.66, 0x56585F, "gloss", r=0.015)
    a.box(0, 0.93, -0.3, 2.0, 0.12, 0.03, 0xE8E2D2, "gloss")


@asset()
def island(a):
    a.box(0, 0, 0, 1.88, 0.09, 0.84, 0x34404C)
    a.box(0, 0.08, 0, 1.96, 0.8, 0.92, 0x5F7F99, "oak")
    drawers(a, 0, 0.09, 0.455, 1.92, 0.56, 1, 3, 0x5F7F99, BRASS)
    drawers(a, 0, 0.66, 0.455, 1.92, 0.2, 1, 3, 0x5F7F99, BRASS)
    for s in (-1, 1):
        a.box(s * 0.985, 0.2, 0, 0.02, 0.58, 0.7, shade(0x5F7F99, 1.1), "oak", r=0.008)
    a.box(0, 0.875, 0, 2.08, 0.07, 1.04, PALE, "oak", r=0.025)


@asset()
def fridge(a):
    enamel = 0xC9E6DE
    a.box(0, 0.05, -0.03, 0.9, 1.95, 0.66, enamel, "gloss", r=0.09, seg=3)
    a.box(0, 0.1, 0.31, 0.86, 1.16, 0.08, shade(enamel, 1.03), "gloss", r=0.05, seg=3)
    a.box(0, 1.3, 0.31, 0.86, 0.66, 0.08, shade(enamel, 1.03), "gloss", r=0.05, seg=3)
    for y0, y1 in ((0.72, 1.18), (1.38, 1.72)):
        a.tube([(-0.32, y0, 0.35), (-0.32, y0 + 0.04, 0.41), (-0.32, y1 - 0.04, 0.41), (-0.32, y1, 0.35)], 0.022,
               STEEL, sides=8, steps=4)
    for x, y, tint in ((0.05, 1.7, RED), (0.22, 1.62, 0xF2C94C), (0.1, 1.5, BLUE), (0.25, 1.82, GREEN)):
        a.ball(x, y, 0.355, 0.035, 0.035, 0.012, tint, "gloss", 8)
    a.box(0.16, 0.82, 0.355, 0.22, 0.28, 0.006, WHITE, "cardboard", r=0.0, rz=0.07)
    for i, tint in enumerate((RED, GREEN, BLUE)):
        a.box(0.11 + i * 0.05, 0.9 + (i % 2) * 0.06, 0.36, 0.04, 0.08, 0.002, tint, "cardboard", r=0.0, rz=0.07)
    for s in (-1, 1):
        a.cyl(s * 0.36, 0, 0.2, 0.035, 0.07, IRON, "metal", 8)


@asset()
def stove(a):
    a.box(0, 0.02, 0, 0.8, 0.88, 0.62, WHITE, "gloss", r=0.04)
    a.box(0, 0.22, 0.315, 0.66, 0.46, 0.035, 0xE6E2D8, "gloss", r=0.02)
    a.box(0, 0.32, 0.337, 0.44, 0.24, 0.012, 0x2A2C34, "gloss")
    a.tube([(-0.28, 0.64, 0.34), (-0.26, 0.64, 0.39), (0.26, 0.64, 0.39), (0.28, 0.64, 0.34)], 0.018, STEEL,
           sides=8, steps=4)
    a.box(0, 0.89, 0.0, 0.82, 0.045, 0.65, 0x33353C, "gloss", r=0.012)
    for x in (-0.2, 0.2):
        for z in (-0.15, 0.15):
            a.cyl(x, 0.93, z, 0.11, 0.015, 0x23252B, "metal", 14)
            for k in range(4):
                ang = k / 4 * math.tau
                a.box(x + math.cos(ang) * 0.075, 0.942, z + math.sin(ang) * 0.075, 0.09, 0.022, 0.018, IRON,
                      "metal", r=0.004, ry=-ang)
    for i in range(5):
        a.cyl(-0.26 + i * 0.13, 0.82, 0.3, 0.03, 0.045, IRON, "metal", 10, rx=math.pi / 2)
    a.box(0, 0.93, -0.3, 0.82, 0.2, 0.05, WHITE, "gloss", r=0.015)
    # A kettle left on the back burner.
    a.lathe(0.2, 0.95, -0.15, [(0, 0), (0.09, 0), (0.115, 0.05), (0.09, 0.13), (0.035, 0.16), (0, 0.165)], RED,
            "gloss", 14)
    a.tube([(0.11, 1.0, -0.15), (0.06, 1.2, -0.15), (0.3, 1.2, -0.15), (0.29, 1.05, -0.15)], 0.012, BLACK, "gloss",
           sides=6)
    a.ball(0.2, 1.13, -0.15, 0.022, 0.022, 0.022, BLACK, "gloss", 8)


@asset()
def bathtub(a):
    a.lathe(0, 0, 0, [(0, 0.12), (0.3, 0.12), (0.36, 0.18), (0.385, 0.5), (0.42, 0.57), (0.4, 0.6), (0.355, 0.58),
                      (0.32, 0.26), (0.26, 0.21), (0, 0.21)], WHITE, "gloss", 28, sx=2.14, sz=0.95)
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.tube([(sx * 0.62, 0.19, sz * 0.26), (sx * 0.7, 0.09, sz * 0.31), (sx * 0.68, 0.03, sz * 0.33)], 0.05,
                   BRASS, sides=8, end_radius=0.028)
            a.ball(sx * 0.68, 0.032, sz * 0.33, 0.04, 0.032, 0.04, BRASS, "metal", 8)
    a.tube([(-0.83, 0.56, 0), (-0.83, 0.76, 0), (-0.72, 0.8, 0), (-0.66, 0.72, 0)], 0.026, BRASS)
    for z in (-0.11, 0.11):
        a.tube([(-0.84, 0.57, z), (-0.84, 0.68, z)], 0.014, BRASS, steps=1)
        knob(a, -0.84, 0.69, z, 0.03)
    for i, (x, z, s) in enumerate(((0.3, 0.05, 0.1), (0.42, -0.08, 0.08), (0.2, -0.1, 0.07), (0.5, 0.08, 0.06))):
        a.ball(x, 0.25 + s * 0.3, z, s, s * 0.7, s, 0xF2F8FF, "white", 10)
    a.ball(-0.15, 0.27, 0.04, 0.09, 0.065, 0.07, 0xFFD230, "gloss", 12)
    a.ball(-0.09, 0.35, 0.04, 0.05, 0.05, 0.05, 0xFFD230, "gloss", 12)
    a.ball(-0.035, 0.345, 0.04, 0.035, 0.018, 0.025, 0xF07B24, "gloss", 8)


@asset()
def toilet(a):
    a.lathe(0, 0, 0.06, [(0, 0), (0.15, 0), (0.13, 0.08), (0.12, 0.2), (0.21, 0.36), (0.23, 0.41), (0, 0.41)],
            WHITE, "gloss", 18, sz=1.15)
    a.lathe(0, 0.4, 0.07, [(0, 0), (0.235, 0), (0.245, 0.03), (0.23, 0.055), (0, 0.06)], 0xD9C9A4, "oak", 18, sz=1.14)
    a.box(0, 0.4, -0.25, 0.5, 0.46, 0.19, WHITE, "gloss", r=0.05, seg=3)
    a.box(0, 0.85, -0.25, 0.54, 0.055, 0.22, WHITE, "gloss", r=0.022)
    a.box(0, 0.22, -0.18, 0.24, 0.2, 0.16, WHITE, "gloss", r=0.05)
    a.tube([(-0.2, 0.76, -0.15), (-0.2, 0.76, -0.11), (-0.12, 0.74, -0.11)], 0.014, STEEL, sides=6)


@asset()
def sink(a):
    a.box(0, 0, -0.03, 0.82, 0.09, 0.4, 0x4A3A30)
    a.box(0, 0.08, -0.01, 0.9, 0.74, 0.48, 0x9BB3C4, "oak")
    drawers(a, 0, 0.09, 0.235, 0.86, 0.72, 1, 2, 0x9BB3C4, STEEL)
    a.box(0, 0.81, 0.01, 0.94, 0.075, 0.54, WHITE, "gloss", r=0.025)
    a.lathe(0, 0.86, 0.06, [(0, 0.012), (0.15, 0.012), (0.19, 0.04), (0.215, 0.05), (0.19, 0.052), (0.14, 0.028),
                            (0, 0.026)], 0xD5E4EA, "gloss", 18, sx=1.25, sz=0.85)
    a.tube([(0, 0.88, -0.17), (0, 1.08, -0.17), (0, 1.11, -0.08), (0, 1.04, -0.02)], 0.022, STEEL)
    for x in (-0.14, 0.14):
        a.cyl(x, 0.885, -0.17, 0.022, 0.05, STEEL, "metal", 8)
        a.ball(x, 0.945, -0.17, 0.035, 0.022, 0.035, STEEL, "metal", 8)


# -- utility, garage and outdoors -------------------------------------------

def carton(a, x, y, z, w, h, d, tint=0xC79A62, ry=0.0):
    a.box(x, y, z, w, h, d, tint, "cardboard", r=0.015, ry=ry)
    a.box(x, y + h - 0.004, z, w * 0.16, 0.008, d + 0.005, 0xD9BE8A, "gloss", r=0.0, ry=ry)
    a.box(x, y + h * 0.62, z, w * 0.16 , h * 0.38, d + 0.006, 0xD9BE8A, "gloss", r=0.0, ry=ry)


@asset()
def boxes(a):
    carton(a, -0.25, 0, 0.02, 0.66, 0.62, 0.8, ry=0.05)
    carton(a, 0.32, 0, -0.08, 0.5, 0.5, 0.7, 0xD2A871, -0.09)
    carton(a, -0.18, 0.62, -0.05, 0.56, 0.54, 0.6, 0xB98D58, 0.18)
    carton(a, 0.3, 0.5, 0.0, 0.34, 0.26, 0.4, 0xC79A62, 0.3)
    a.drape(0.3, 0.76, 0.0, 0.22, 0.22, 0.03, 2, RED, "knit")


@asset()
def shelf(a):
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.box(sx * 0.77, 0, sz * 0.19, 0.05, 1.9, 0.05, 0x6E7884, "metal", r=0.008)
    for i in range(4):
        a.box(0, 0.1 + i * 0.58, 0, 1.6, 0.04, 0.45, 0x8E98A4, "metal", r=0.008)
    carton(a, -0.42, 0.14, 0, 0.52, 0.36, 0.36)
    carton(a, 0.28, 0.14, 0.02, 0.4, 0.3, 0.34, 0xD2A871, 0.1)
    for i, tint in enumerate((RED, BLUE, 0xE8E2D2, GREEN)):
        a.cyl(0.02 + i * 0.19, 0.72, (i % 2) * 0.05 - 0.02, 0.08, 0.2 + (i % 2) * 0.05, tint, "gloss", 14)
        a.cyl(0.02 + i * 0.19, 0.92 + (i % 2) * 0.05, (i % 2) * 0.05 - 0.02, 0.084, 0.022, STEEL, "metal", 14)
    a.box(-0.45, 0.72, 0, 0.55, 0.22, 0.3, RED, "oak")
    a.tube([(-0.6, 0.94, 0), (-0.55, 1.01, 0), (-0.35, 1.01, 0), (-0.3, 0.94, 0)], 0.018, BLACK, "gloss")
    carton(a, -0.3, 1.3, 0, 0.45, 0.28, 0.3, 0xB98D58, -0.12)
    a.lathe(0.4, 1.3, 0, [(0, 0), (0.12, 0), (0.15, 0.2), (0.13, 0.24), (0, 0.24)], 0x4D7E9A, "gloss", 12)
    a.ball(0.1, 1.41, 0.04, 0.11, 0.11, 0.11, 0xE8782E, "leather", 12)
    carton(a, 0.12, 1.88, 0, 0.8, 0.14, 0.34)


@asset()
def washer(a):
    a.box(0, 0.04, 0, 0.8, 0.96, 0.76, WHITE, "gloss", r=0.05)
    a.cyl(0, 0.46, 0.37, 0.27, 0.05, STEEL, "metal", 22, rx=math.pi / 2)
    a.cyl(0, 0.46, 0.4, 0.2, 0.035, 0x3B5468, "gloss", 22, rx=math.pi / 2)
    a.ball(-0.04, 0.41, 0.43, 0.09, 0.055, 0.008, RED, "knit", 10)
    a.ball(0.06, 0.45, 0.43, 0.07, 0.04, 0.008, CREAM, "knit", 10)
    a.box(0, 0.85, 0.375, 0.74, 0.12, 0.025, 0xD6DCE2, "gloss")
    for x, tint in ((-0.24, STEEL), (-0.12, STEEL), (0.22, RED)):
        a.cyl(x, 0.91, 0.39, 0.034, 0.035, tint, "metal", 10, rx=math.pi / 2)
    a.cyl(-0.2, 1.0, -0.1, 0.075, 0.2, 0x2F7BD0, "gloss", 12)
    a.cyl(-0.2, 1.2, -0.1, 0.035, 0.05, RED, "gloss", 10)
    a.puff(0.18, 0.99, -0.05, 0.3, 0.11, 0.34, WHITE, "knit", round=0.4, cuts=4)
    a.puff(0.19, 1.08, -0.05, 0.27, 0.09, 0.3, BLUE, "knit", round=0.4, cuts=4)


@asset()
def workbench(a):
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.box(sx * 0.82, 0, sz * 0.28, 0.09, 0.88, 0.09, 0x50555E, "metal", r=0.015)
    a.box(0, 0.25, 0, 1.7, 0.035, 0.6, 0x50555E, "metal")
    a.box(0, 0.86, 0, 1.8, 0.1, 0.7, 0xB98446, "oak", r=0.02)
    a.box(0, 0.96, -0.32, 1.8, 0.72, 0.045, 0x9A7A52, "cardboard")
    a.box(-0.5, 0.96, 0.05, 0.42, 0.2, 0.22, RED, "gloss", r=0.02)
    a.tube([(-0.62, 1.16, 0.05), (-0.58, 1.23, 0.05), (-0.42, 1.23, 0.05), (-0.38, 1.16, 0.05)], 0.014, BLACK, "gloss")
    a.box(0.45, 0.96, 0.02, 0.14, 0.14, 0.2, BLUE, "metal")
    a.tube([(0.45, 1.04, 0.14), (0.45, 1.04, 0.26)], 0.015, STEEL, steps=1)
    a.tube([(0.14, 0.985, 0.18), (0.22, 0.985, -0.06)], 0.018, WOOD, "oak", steps=1)
    a.box(0.23, 0.965, -0.09, 0.14, 0.05, 0.05, IRON, "metal", ry=0.3)
    for i, x in enumerate((-0.62, -0.36, -0.1, 0.16)):
        a.tube([(x, 1.52, -0.29), (x, 1.2, -0.29)], 0.015, (STEEL, WOOD)[i % 2], sides=6, steps=1)
        if i % 2:
            a.box(x, 1.48, -0.29, 0.14, 0.06, 0.04, IRON, "metal")
        else:
            a.ball(x, 1.55, -0.29, 0.05, 0.05, 0.015, STEEL, "metal", 10)
    a.cyl(0.6, 1.36, -0.27, 0.17, 0.02, STEEL, "metal", 20, rx=math.pi / 2)
    a.cyl(0.6, 1.36, -0.25, 0.05, 0.03, RED, "gloss", 10, rx=math.pi / 2)


@asset()
def car(a):
    paint = 0xA8303C
    a.box(0, 0.36, 0, 1.9, 0.48, 3.94, paint, "gloss", r=0.2, seg=4)
    a.box(0, 0.28, 0, 1.8, 0.16, 3.2, shade(paint, 0.55), "gloss", r=0.05)
    a.box(0, 0.74, 1.28, 1.72, 0.18, 1.3, paint, "gloss", r=0.09, seg=3)
    a.box(0, 0.8, -0.4, 1.74, 0.6, 2.06, 0x6E93AE, "gloss", r=0.27, seg=4, taper=0.82)
    a.box(0, 1.3, -0.45, 1.5, 0.13, 1.62, paint, "gloss", r=0.06, seg=3)
    a.box(0, 1.42, -0.45, 1.34, 0.05, 1.46, 0xEEF3FA, "white", r=0.025)
    for s in (-1, 1):
        a.box(s * 0.835, 0.82, -0.36, 0.05, 0.54, 0.09, paint, "gloss", r=0.02, rz=s * 0.19)
        a.ball(s * 0.98, 0.92, 0.66, 0.1, 0.08, 0.07, paint, "gloss", 10)
        a.tube([(s * 0.956, 0.7, -0.02), (s * 0.956, 0.7, 0.14)], 0.018, STEEL, steps=1)
        for z in (-1.28, 1.3):
            a.cyl(s * 0.85, 0.34, z, 0.33, 0.24, 0x1D1E24, "leather", 20, rz=math.pi / 2, lip=0.07)
            a.cyl(s * 0.985, 0.34, z, 0.18, 0.03, STEEL, "metal", 16, rz=math.pi / 2)
            a.ball(s * 1.0, 0.34, z, 0.04, 0.07, 0.07, IRON, "metal", 8)
            a.tube([(s * 0.96, 0.34, z + 0.42), (s * 0.96, 0.71, z + 0.3), (s * 0.96, 0.75, z),
                    (s * 0.96, 0.71, z - 0.3), (s * 0.96, 0.34, z - 0.42)], 0.045, shade(paint, 0.8), "gloss")
        a.ball(s * 0.62, 0.66, 1.95, 0.16, 0.11, 0.05, 0xFFF4C4, "gloss", 14)
        a.box(s * 0.66, 0.6, -1.96, 0.28, 0.17, 0.04, 0xD8342C, "gloss", r=0.015)
    a.box(0, 0.42, 1.95, 1.86, 0.15, 0.12, STEEL, "metal", r=0.05)
    a.box(0, 0.42, -1.95, 1.86, 0.15, 0.12, STEEL, "metal", r=0.05)
    for i in range(3):
        a.box(0, 0.6 + i * 0.05, 1.965, 0.6, 0.022, 0.02, STEEL, "metal", r=0.006)
    a.box(0, 0.58, -1.975, 0.36, 0.15, 0.012, 0xF2F0E8, "gloss", r=0.0)


@asset()
def reception(a):
    a.box(0, 0, 0.3, 2.6, 1.05, 0.18, 0x80482A)
    for i in range(3):
        x = -0.84 + i * 0.84
        a.box(x, 0.16, 0.4, 0.68, 0.72, 0.025, 0x9A5B32, r=0.012)
        a.box(x, 0.26, 0.415, 0.48, 0.52, 0.02, 0x80482A, r=0.02)
    a.box(0, 0, 0.41, 2.66, 0.11, 0.05, DARK)
    a.box(0, 1.04, 0.22, 2.72, 0.075, 0.48, 0x4A2C1C, "gloss", r=0.025)
    for s in (-1, 1):
        a.box(s * 1.22, 0, -0.08, 0.16, 1.04, 0.62, 0x80482A)
    a.lathe(0.7, 1.115, 0.2, [(0, 0), (0.09, 0), (0.085, 0.02), (0.06, 0.07), (0, 0.085)], BRASS, "metal", 14)
    knob(a, 0.7, 1.21, 0.2, 0.016)
    a.box(-0.4, 1.115, 0.2, 0.34, 0.035, 0.26, GREEN, "leather")
    a.box(-0.4, 1.15, 0.2, 0.3, 0.008, 0.22, CREAM, "cardboard", r=0.0)
    a.tube([(-0.34, 1.165, 0.24), (-0.2, 1.18, 0.14)], 0.008, BLACK, "gloss", steps=1)
    a.cyl(0.2, 1.115, 0.16, 0.05, 0.12, RED, "candy", 10)


@asset()
def mailboxes(a):
    a.box(0, 0.45, -0.01, 2.04, 1.2, 0.3, 0x80482A)
    for i in range(6):
        for j in range(4):
            x, y = -0.8 + i * 0.32, 0.52 + j * 0.27
            a.box(x, y, 0.145, 0.29, 0.235, 0.035, 0xC9A04A, "metal", r=0.012)
            a.box(x, y + 0.155, 0.168, 0.14, 0.022, 0.008, 0x2A2420, "leather", r=0.0)
            knob(a, x, y + 0.07, 0.17, 0.02, STEEL)
            if (i * 7 + j * 3) % 8 == 0:
                a.box(x + 0.04, y + 0.17, 0.19, 0.11, 0.09, 0.006, WHITE, "cardboard", r=0.0, rz=0.25)
    for s in (-1, 1):
        a.tube([(s * 0.9, 0, 0.05), (s * 0.9, 0.46, 0.05)], 0.035, DARK, "oak", steps=1)


@asset()
def vending(a):
    a.box(0, 0.05, -0.02, 1.0, 1.95, 0.74, 0xC0303A, "gloss", r=0.06)
    a.box(-0.13, 0.55, 0.35, 0.66, 1.28, 0.02, 0x1D2A38, "gloss")
    colors = [RED, 0xF2C94C, GREEN, BLUE, 0xE8782E]
    for row in range(4):
        y = 0.66 + row * 0.29
        a.box(-0.13, y - 0.03, 0.37, 0.62, 0.02, 0.05, STEEL, "metal", r=0.0)
        for i in range(4):
            x = -0.36 + i * 0.152
            tint = colors[(row * 2 + i) % 5]
            if row % 2:
                a.cyl(x, y, 0.385, 0.045, 0.17, tint, "gloss", 10)
            else:
                a.puff(x, y, 0.385, 0.11, 0.17, 0.045, tint, "gloss", round=0.3, cuts=3)
    a.box(0.34, 0.95, 0.355, 0.2, 0.66, 0.02, 0xD6DCE2, "metal")
    a.box(0.34, 1.45, 0.37, 0.13, 0.08, 0.008, 0x58E08A, "glow", r=0.0, lit=False)
    for r in range(3):
        for c in range(2):
            a.box(0.305 + c * 0.07, 1.28 - r * 0.07, 0.37, 0.045, 0.045, 0.014, IRON, "gloss", r=0.006)
    a.box(-0.13, 0.2, 0.355, 0.66, 0.22, 0.03, 0x16161C, "gloss")
    a.box(-0.13, 1.87, 0.355, 0.82, 0.1, 0.02, 0xFFF2D0, "glow", lit=False)


@asset()
def acUnit(a):
    a.box(0, 0.06, 0, 1.6, 1.04, 1.2, 0xA9B2BA, "metal", r=0.06)
    for x in (-0.65, 0.65):
        a.box(x, 0, 0, 0.12, 0.09, 1.24, IRON, "metal")
    a.cyl(0, 1.09, 0, 0.45, 0.06, 0x565C64, "metal", 22)
    for k in range(4):
        a.box(0, 1.14, 0, 0.86, 0.014, 0.12, 0x30343A, "metal", r=0.004, ry=k * math.pi / 4)
    a.cyl(0, 1.15, 0, 0.09, 0.03, STEEL, "metal", 12)
    for i in range(7):
        a.box(0, 0.2 + i * 0.11, 0.605, 1.3, 0.05, 0.02, 0x6E757E, "metal", r=0.008, rx=0.4)
    a.puff(-0.4, 1.09, -0.3, 0.7, 0.14, 0.55, 0xEEF3FA, "white", round=0.6, cuts=4)


@asset()
def chimney(a):
    a.box(0, 0, 0, 1.2, 1.62, 1.2, 0xFFFFFF, "brick", r=0.02)
    a.box(0, 1.58, 0, 1.38, 0.2, 1.38, 0x80848C, "concrete", r=0.04)
    for x in (-0.25, 0.25):
        a.cyl(x, 1.77, 0, 0.14, 0.32, 0xC0673E, "gloss", 12, top=0.11)
    for x, z, s in ((-0.4, 0.35, 0.55), (0.42, -0.3, 0.45), (0.1, 0.45, 0.35)):
        a.puff(x, 1.75, z, s, 0.14, s * 0.8, 0xEEF3FA, "white", round=0.65, cuts=4)


@asset()
def chimneyOpen(a):
    """The one on the roof in the opening: a real flue, big enough for a cougar."""
    for side in (-1, 1):
        a.box(side * 0.575, 0, 0, 0.21, 2.25, 1.46, 0xFFFFFF, "brick", r=0.015)
        a.box(0, 0, side * 0.625, 0.94, 2.25, 0.21, 0xFFFFFF, "brick", r=0.015)
        a.box(side * 0.63, 2.22, 0, 0.34, 0.18, 1.72, 0x80848C, "concrete", r=0.04)
        a.box(0, 2.22, side * 0.69, 0.96, 0.18, 0.34, 0x80848C, "concrete", r=0.04)
        a.box(side * 0.64, 2.06, 0, 0.26, 0.12, 1.58, 0xD9C9C0, "brick", r=0.015)
        a.box(0, 2.06, side * 0.7, 0.96, 0.12, 0.26, 0xD9C9C0, "brick", r=0.015)
        # Soot all the way down.
        a.box(side * 0.462, 1.0, 0, 0.012, 1.34, 1.03, 0x0B090D, "white", r=0)
        a.box(0, 1.0, side * 0.512, 0.93, 1.34, 0.012, 0x0B090D, "white", r=0)
    a.box(0, 0.98, 0, 0.93, 0.02, 1.03, 0x050407, "white", r=0)
    for x, z, w, d in ((-0.66, -0.66, 0.44, 0.4), (0.62, 0.72, 0.5, 0.34), (-0.7, 0.62, 0.36, 0.44), (0.66, -0.6, 0.4, 0.46)):
        a.puff(x, 2.37, z, w, 0.13, d, 0xEEF3FA, "white", round=0.65, cuts=4)


@asset()
def chimneyPot(a):
    a.cyl(0, 0, 0, 0.13, 0.05, 0xA9502F, "gloss", 14)
    a.cyl(0, 0.04, 0, 0.115, 0.34, 0xC0673E, "gloss", 14, top=0.095)
    a.cyl(0, 0.36, 0, 0.12, 0.05, 0xA9502F, "gloss", 14)
    a.cyl(0, 0.405, 0, 0.085, 0.012, 0x1A1216, "white", 14)


# -- wall decoration --------------------------------------------------------

def frame(a, x, y, w, h, art, tint=BRASS, bar=0.05):
    for s in (-1, 1):
        a.box(x + s * (w / 2), y - h / 2 - bar / 2, 0.025, bar, h + bar, 0.05, tint, "metal", r=0.014)
        a.box(x, y + s * (h / 2) - bar / 2, 0.025, w - bar, bar, 0.05, tint, "metal", r=0.014)
    a.panel(x, y, 0.022, w - bar * 0.6, h - bar * 0.6, art)


@asset(ground=False)
def paintingLandscape(a):
    frame(a, 0, 1.75, 1.0, 0.68, "paintingLandscape", bar=0.07)


@asset(ground=False)
def paintingPortrait(a):
    frame(a, 0, 1.78, 0.62, 0.82, "paintingPortrait", bar=0.08)
    for x, y in ((-0.31, 1.37), (0.31, 1.37), (-0.31, 2.19), (0.31, 2.19)):
        a.ball(x, y, 0.05, 0.05, 0.05, 0.025, BRASS, "metal", 8)


@asset(ground=False)
def paintingDuchess(a):
    frame(a, 0, 1.77, 0.68, 0.79, "paintingDuchess", DARK, 0.055)


@asset(ground=False)
def paintingHound(a):
    frame(a, 0, 1.72, 0.68, 0.62, "paintingHound", WOOD, 0.07)


@asset(ground=False)
def paintingStill(a):
    frame(a, 0, 1.7, 0.66, 0.54, "paintingStill", DARK, 0.06)


@asset(ground=False)
def poster(a):
    a.box(0, 1.24, 0.004, 0.62, 0.84, 0.008, CREAM, "cardboard", r=0.0)
    a.panel(0, 1.66, 0.014, 0.56, 0.78, "poster")
    for x in (-0.27, 0.27):
        for y in (1.29, 2.03):
            a.ball(x, y, 0.016, 0.018, 0.018, 0.012, RED, "gloss", 8)


@asset(ground=False)
def photoFrames(a):
    frame(a, -0.27, 1.72, 0.28, 0.36, "paintingPortrait", DARK, 0.035)
    frame(a, 0.14, 1.82, 0.36, 0.26, "paintingLandscape", BRASS, 0.035)
    frame(a, 0.12, 1.47, 0.24, 0.24, "paintingStill", WHITE, 0.035)


def ring_points(cx, cy, rx, ry, z, n=20):
    return [(cx + math.sin(i / n * math.tau) * rx, cy + math.cos(i / n * math.tau) * ry, z) for i in range(n + 1)]


@asset(ground=False)
def mirror(a):
    a.cyl(0, 1.62, 0.015, 0.34, 0.02, 0xBFD8E6, "metal", 28, rx=math.pi / 2)
    a.tube(ring_points(0, 1.62, 0.35, 0.35, 0.04), 0.035, BRASS, "metal", sides=8, steps=3)
    for i in range(12):
        ang = i / 12 * math.tau
        a.ball(math.sin(ang) * 0.4, 1.62 + math.cos(ang) * 0.4, 0.04, 0.028, 0.028, 0.02, BRASS, "metal", 8)


@asset(ground=False)
def wallClock(a):
    a.cyl(0, 2.05, 0.035, 0.22, 0.07, DARK, "oak", 24, rx=math.pi / 2)
    a.panel(0, 2.05, 0.075, 0.36, 0.36, "clockFace")


def bow(a, x, y, z, s, tint=RED):
    for side in (-1, 1):
        a.puff(x + side * s * 0.6, y - s * 0.3, z, s * 1.1, s * 0.7, s * 0.4, tint, "fabric", round=0.6, cuts=3,
               rz=side * 0.35)
        a.tube([(x, y - s * 0.1, z), (x + side * s * 0.5, y - s * 1.1, z + 0.01), (x + side * s * 0.6, y - s * 1.8, z)],
               s * 0.18, tint, "fabric", sides=4, steps=3)
    a.ball(x, y, z + s * 0.12, s * 0.28, s * 0.28, s * 0.22, tint, "fabric", 8)


@asset(ground=False)
def wreath(a):
    rng = random.Random(2)
    a.tube(ring_points(0, 1.78, 0.27, 0.27, 0.07), 0.075, 0x2A6A3E, "needles", sides=8, steps=3)
    for i in range(56):
        ang = i / 56 * math.tau
        r = 0.27 + rng.uniform(-0.07, 0.07)
        x, y = math.sin(ang) * r, 1.78 + math.cos(ang) * r
        a.tube([(x, y, 0.08), (x + math.cos(ang) * 0.1 + rng.uniform(-0.03, 0.03),
                               y - math.sin(ang) * 0.1 + rng.uniform(-0.03, 0.03), 0.1)], 0.028, (0x2F7A46, 0x3C8C50)[i % 2],
               "needles", sides=4, steps=1, end_radius=0.003)
    for i in range(9):
        ang = i / 9 * math.tau + 0.3
        bauble(a, math.sin(ang) * 0.29, 1.78 + math.cos(ang) * 0.29, 0.14, 0.03, (RED, BRASS)[i % 2])
    bow(a, 0, 1.52, 0.17, 0.09)


@asset(ground=False)
def garland(a):
    """A 2 m swag for mantels, banisters and door heads. Hangs from y = 0."""
    pts = [(-1.0, 0.0, 0.07), (-0.66, -0.13, 0.09), (-0.33, -0.05, 0.08), (0, -0.0, 0.07), (0.33, -0.05, 0.08),
           (0.66, -0.13, 0.09), (1.0, 0.0, 0.07)]
    a.tube(pts, 0.06, 0x286338, "needles", sides=8)
    rng = random.Random(4)
    for i in range(90):
        t = i / 89
        x = -1.0 + 2.0 * t
        y = -0.13 * abs(math.sin(t * math.pi * 2)) ** 1.2
        ang = rng.uniform(0, math.tau)
        a.tube([(x, y, 0.08), (x + rng.uniform(-0.09, 0.09), y + math.sin(ang) * 0.11, 0.09 + math.cos(ang) * 0.08)],
               0.026, (0x2F7A46, 0x3C8C50)[i % 2], "needles", sides=4, steps=1, end_radius=0.003)
    for i in range(11):
        t = (i + 0.5) / 11
        bauble(a, -1.0 + 2.0 * t, -0.13 * abs(math.sin(t * math.pi * 2)) ** 1.2 - 0.05, 0.15, 0.032,
               (RED, BRASS, 0x3D7BD0)[i % 3])
    for x in (-1.0, 0.0, 1.0):
        bow(a, x, 0.02, 0.15, 0.07)


@asset(ground=False)
def windowDressing(a):
    """Curtains, rod and a sill wreath around a 0.8 m window."""
    a.tube([(-0.62, 2.22, 0.07), (0.62, 2.22, 0.07)], 0.018, BRASS, steps=1)
    for s in (-1, 1):
        a.ball(s * 0.64, 2.22, 0.07, 0.035, 0.035, 0.035, BRASS, "metal", 8)
        a.drape(s * 0.46, 0.72, 0.08, 0.3, 1.48, 0.03, 3, 0xA0344A, gather=0.45, cols=12)
        a.box(s * 0.46, 1.23, 0.105, 0.2, 0.05, 0.05, BRASS, "knit")
    a.drape(0, 2.02, 0.09, 1.18, 0.22, 0.018, 8, 0x86283C, cols=24)


@asset(ground=False)
def wallShelf(a):
    a.box(0, 1.45, 0.11, 0.9, 0.035, 0.22, WOOD, r=0.01)
    for x in (-0.34, 0.34):
        a.tube([(x, 1.45, 0.19), (x, 1.34, 0.06), (x, 1.27, 0.02)], 0.014, IRON)
    rng = random.Random(8)
    shelf_books(a, -0.4, 0.02, 1.485, 0.1, 0.16, 0.28, rng)
    a.cyl(0.18, 1.485, 0.11, 0.055, 0.16, 0x3D7BD0, "gloss", 12, top=0.03)
    a.cyl(0.34, 1.485, 0.11, 0.07, 0.07, CREAM, "gloss", 12)
    a.ball(0.34, 1.6, 0.11, 0.07, 0.07, 0.07, 0x4A9A50, "needles", 10)


@asset(ground=False)
def sconce(a):
    a.box(0, 1.72, 0.02, 0.12, 0.24, 0.04, BRASS, "metal", r=0.02)
    a.tube([(0, 1.8, 0.04), (0, 1.77, 0.14), (0, 1.86, 0.17)], 0.014, BRASS)
    a.cyl(0, 1.86, 0.17, 0.06, 0.02, BRASS, "metal", 12)
    a.lathe(0, 1.88, 0.17, [(0, 0), (0.045, 0), (0.08, 0.06), (0.055, 0.14), (0.065, 0.17), (0, 0.17)], 0xFFE4A8,
            "glow", 14, lit=False)


@asset(ground=False)
def upperCabinet(a):
    a.box(0, 1.55, 0.17, 1.96, 0.72, 0.34, 0x8FB7A4)
    drawers(a, 0, 1.57, 0.345, 1.92, 0.68, 1, 4, 0x8FB7A4, STEEL)
    a.box(0, 2.27, 0.18, 2.02, 0.07, 0.38, shade(0x8FB7A4, 1.15), r=0.02)
    a.box(0, 1.515, 0.1, 1.9, 0.02, 0.2, 0xFFE9B8, "glow", lit=False)


@asset(ground=False)
def potRack(a):
    a.tube([(-0.55, 1.75, 0.09), (0.55, 1.75, 0.09)], 0.016, IRON, steps=1)
    for x in (-0.55, 0.55):
        a.tube([(x, 1.75, 0.09), (x, 1.75, 0.0)], 0.014, IRON, steps=1)
    for i, x in enumerate((-0.4, -0.12, 0.14, 0.38)):
        a.tube([(x, 1.76, 0.1), (x, 1.56, 0.1)], 0.012, BLACK, "gloss", steps=1)
        if i == 2:
            a.ball(x, 1.48, 0.1, 0.07, 0.09, 0.03, STEEL, "metal", 12)
        else:
            a.cyl(x, 1.44, 0.07, 0.13 - i * 0.012, 0.055, (0xC0673E, IRON, 0, 0xB0663A)[i] or IRON, "metal", 18,
                  rx=math.pi / 2)


@asset(ground=False)
def coatHooks(a):
    a.box(0, 1.55, 0.02, 1.0, 0.1, 0.035, DARK)
    for x in (-0.36, -0.12, 0.12, 0.36):
        a.tube([(x, 1.6, 0.04), (x, 1.58, 0.11), (x, 1.66, 0.13)], 0.012, BRASS, sides=6)
    for x, tint in ((-0.36, RED), (0.12, BLUE)):
        a.puff(x, 0.98, 0.12, 0.34, 0.66, 0.15, tint, "knit", round=0.35, cuts=5)
        for s in (-1, 1):
            a.tube([(x + s * 0.12, 1.54, 0.12), (x + s * 0.2, 1.1, 0.13)], 0.05, shade(tint, 0.85), "knit",
                   end_radius=0.04)
        a.puff(x, 1.56, 0.12, 0.18, 0.1, 0.13, shade(tint, 0.8), "knit", round=0.6, cuts=3)
    a.tube([(0.36, 1.62, 0.12), (0.34, 1.3, 0.14), (0.4, 0.98, 0.13)], 0.045, GREEN, "knit")
    a.puff(-0.12, 1.7, 0.1, 0.24, 0.13, 0.2, 0xF2C94C, "knit", round=0.7, cuts=4)
    a.ball(-0.12, 1.85, 0.1, 0.04, 0.04, 0.04, WHITE, "knit", 8)


@asset(ground=False)
def towelRail(a):
    a.tube([(-0.34, 1.25, 0.08), (0.34, 1.25, 0.08)], 0.014, STEEL, steps=1)
    for x in (-0.34, 0.34):
        a.tube([(x, 1.25, 0.08), (x, 1.25, 0.0)], 0.012, STEEL, steps=1)
    a.drape(-0.06, 0.72, 0.09, 0.36, 0.55, 0.018, 3, 0x5FB0C8, "knit")
    a.box(-0.06, 0.82, 0.115, 0.34, 0.05, 0.015, WHITE, "knit")


@asset(ground=False)
def medicineCabinet(a):
    a.box(0, 1.35, 0.06, 0.52, 0.62, 0.12, WHITE, "gloss", r=0.02)
    a.box(0, 1.39, 0.122, 0.44, 0.54, 0.012, 0xBFD8E6, "metal")
    knob(a, 0.18, 1.64, 0.14, 0.018, STEEL)
    a.box(0, 2.0, 0.07, 0.56, 0.08, 0.1, 0xFFF0C8, "glow", r=0.03, lit=False)


@asset(ground=False)
def toolBoard(a):
    a.box(0, 1.15, 0.02, 1.2, 0.8, 0.035, 0xB89668, "cardboard")
    for i, x in enumerate((-0.45, -0.25, -0.05)):
        a.tube([(x, 1.82, 0.06), (x, 1.34, 0.06)], 0.018, (WOOD, RED, STEEL)[i], sides=6, steps=1)
    a.box(-0.45, 1.8, 0.06, 0.18, 0.07, 0.05, IRON, "metal")
    a.box(-0.25, 1.28, 0.06, 0.07, 0.14, 0.02, STEEL, "metal")
    a.tube(ring_points(-0.05, 1.86, 0.05, 0.05, 0.06, 10), 0.016, STEEL, sides=5, steps=2)
    a.box(0.28, 1.45, 0.055, 0.5, 0.16, 0.012, STEEL, "metal", rz=0.5)
    a.box(0.1, 1.33, 0.065, 0.14, 0.13, 0.035, WOOD, rz=0.5)
    a.tube(ring_points(0.35, 1.72, 0.15, 0.15, 0.07, 14), 0.028, 0xE8782E, "gloss", sides=6, steps=2)


@asset(ground=False)
def dartboard(a):
    z = 0.02
    for radius, tint in ((0.27, BLACK), (0.22, CREAM), (0.17, BLACK), (0.12, CREAM), (0.07, GREEN), (0.03, RED)):
        a.cyl(0, 1.68, z, radius, 0.02, tint, "fabric", 24, rx=math.pi / 2)
        z += 0.006
    for x, y in ((0.05, 1.74), (-0.09, 1.62)):
        a.tube([(x, y, 0.06), (x + 0.02, y + 0.01, 0.17)], 0.007, STEEL, steps=1, sides=5)
        a.box(x + 0.022, y - 0.02, 0.18, 0.005, 0.06, 0.05, RED, "gloss", r=0.0)


@asset(ground=False)
def antlers(a):
    a.puff(0, 1.83, 0.03, 0.34, 0.42, 0.06, DARK, "oak", round=0.55, cuts=4)
    a.ball(0, 2.02, 0.1, 0.09, 0.1, 0.09, 0x8A6A48, "fur", 12)
    for s in (-1, 1):
        bone = 0xE8DCC0
        a.tube([(s * 0.05, 2.08, 0.1), (s * 0.24, 2.26, 0.16), (s * 0.44, 2.34, 0.2), (s * 0.5, 2.5, 0.2)], 0.032,
               bone, "oak", end_radius=0.008)
        a.tube([(s * 0.22, 2.25, 0.16), (s * 0.2, 2.45, 0.2)], 0.022, bone, "oak", end_radius=0.006, steps=2)
        a.tube([(s * 0.4, 2.33, 0.19), (s * 0.58, 2.34, 0.24)], 0.018, bone, "oak", end_radius=0.005, steps=2)


@asset(ground=False)
def acWall(a):
    a.box(0, 2.22, 0.12, 0.95, 0.3, 0.23, WHITE, "gloss", r=0.08, seg=3)
    for i in range(3):
        a.box(0, 2.235 + i * 0.025, 0.235, 0.82, 0.008, 0.012, 0x9AA2AA, "gloss", r=0.0)
    a.box(0.34, 2.44, 0.237, 0.06, 0.018, 0.008, 0x58E08A, "glow", r=0.0, lit=False)


@asset(ground=False)
def radiator(a):
    for i in range(10):
        a.box(-0.405 + i * 0.09, 0.14, 0.09, 0.062, 0.6, 0.11, 0xE6E0D0, "gloss", r=0.03)
    for y in (0.19, 0.69):
        a.tube([(-0.43, y, 0.09), (0.43, y, 0.09)], 0.022, 0xE6E0D0, "gloss", steps=1)
    a.cyl(0.47, 0.66, 0.09, 0.03, 0.07, BRASS, "metal", 8)


# -- ceiling ----------------------------------------------------------------

@asset(ground=False)
def pendantLamp(a):
    a.cyl(0, -0.03, 0, 0.09, 0.03, BRASS, "metal", 14)
    a.tube([(0, -0.02, 0), (0, -0.3, 0)], 0.01, IRON, steps=1)
    a.lathe(0, -0.52, 0, [(0.27, 0), (0.285, 0.02), (0.2, 0.16), (0.07, 0.23), (0, 0.235)], 0xC9563C, "gloss", 20)
    a.ball(0, -0.48, 0, 0.1, 0.085, 0.1, 0xFFF0C0, "glow", 12, lit=False)


@asset(ground=False)
def flushLamp(a):
    a.cyl(0, -0.04, 0, 0.27, 0.04, BRASS, "metal", 22)
    a.lathe(0, -0.15, 0, [(0, 0), (0.13, 0.015), (0.22, 0.07), (0.24, 0.115), (0, 0.115)], 0xFFEFC8, "glow", 20,
            lit=False)
    knob(a, 0, -0.165, 0, 0.02)


@asset(ground=False)
def chandelier(a):
    a.tube([(0, 0, 0), (0, -0.34, 0)], 0.014, BRASS, steps=1)
    a.lathe(0, -0.62, 0, [(0, 0), (0.05, 0.02), (0.09, 0.09), (0.035, 0.16), (0.06, 0.24), (0, 0.28)], BRASS, "metal", 14)
    for i in range(6):
        ang = i / 6 * math.tau
        x, z = math.cos(ang), math.sin(ang)
        a.tube([(x * 0.04, -0.5, z * 0.04), (x * 0.24, -0.62, z * 0.24), (x * 0.42, -0.5, z * 0.42)], 0.015, BRASS)
        a.cyl(x * 0.42, -0.5, z * 0.42, 0.045, 0.018, BRASS, "metal", 10)
        a.cyl(x * 0.42, -0.485, z * 0.42, 0.018, 0.1, CREAM, "gloss", 8)
        a.ball(x * 0.42, -0.355, z * 0.42, 0.018, 0.036, 0.018, 0xFFD878, "glow", 8, lit=False)
        a.ball(x * 0.3, -0.67, z * 0.3, 0.02, 0.05, 0.02, 0xD8ECFF, "gloss", 6, lit=False)
    a.ball(0, -0.7, 0, 0.05, 0.07, 0.05, 0xD8ECFF, "gloss", 10, lit=False)


# -- floor clutter ----------------------------------------------------------

@asset()
def floorLamp(a):
    a.cyl(0, 0, 0, 0.17, 0.035, BRASS, "metal", 18)
    a.tube([(0, 0.03, 0), (0, 1.42, 0)], 0.018, BRASS, steps=1)
    a.ball(0, 0.72, 0, 0.035, 0.05, 0.035, BRASS, "metal", 10)
    a.lathe(0, 1.34, 0, [(0.26, 0), (0.265, 0.02), (0.14, 0.3), (0.13, 0.31), (0, 0.31)], 0xF4C97A, "glow", 20,
            lit=False)
    for i in range(14):
        ang = i / 14 * math.tau
        a.cyl(math.cos(ang) * 0.255, 1.28, math.sin(ang) * 0.255, 0.009, 0.07, RED, "knit", 5)


@asset()
def teddyBear(a):
    fur = 0xB07A42
    a.puff(0, 0.03, 0, 0.24, 0.28, 0.2, fur, "fur", round=0.8, cuts=5)
    a.ball(0, 0.39, 0.02, 0.12, 0.11, 0.11, fur, "fur", 14)
    a.ball(0, 0.37, 0.12, 0.055, 0.045, 0.04, 0xE4C48E, "fur", 10)
    a.ball(0, 0.385, 0.16, 0.018, 0.014, 0.012, BLACK, "gloss", 8)
    for s in (-1, 1):
        a.ball(s * 0.09, 0.49, 0.0, 0.048, 0.048, 0.03, fur, "fur", 10)
        a.ball(s * 0.09, 0.49, 0.022, 0.026, 0.026, 0.012, 0xE4C48E, "fur", 8)
        a.ball(s * 0.042, 0.42, 0.11, 0.015, 0.017, 0.01, BLACK, "gloss", 8)
        a.tube([(s * 0.09, 0.26, 0.02), (s * 0.18, 0.17, 0.09)], 0.048, fur, "fur", end_radius=0.042)
        a.tube([(s * 0.08, 0.07, 0.03), (s * 0.13, 0.05, 0.19)], 0.055, fur, "fur")
        a.ball(s * 0.13, 0.05, 0.2, 0.045, 0.045, 0.018, 0xE4C48E, "fur", 8)
    bow(a, 0, 0.29, 0.11, 0.04)


@asset()
def toyBlocks(a):
    colors = [RED, BLUE, GREEN, 0xF2C94C]
    spots = [(-0.14, 0, 0.02, 0.1), (0.0, 0, -0.03, -0.3), (-0.07, 0.11, -0.01, 0.5), (0.17, 0, 0.11, 0.7),
             (0.05, 0, 0.17, -0.1)]
    for i, (x, y, z, ry) in enumerate(spots):
        tint = colors[i % 4]
        a.box(x, y, z, 0.11, 0.11, 0.11, tint, "oak", r=0.016, ry=ry)
        a.box(x, y + 0.11, z, 0.06, 0.006, 0.06, CREAM, "gloss", r=0.0, ry=ry)
    a.lathe(0.2, 0, -0.13, [(0, 0), (0.06, 0), (0.06, 0.03), (0, 0.03)], DARK, "oak", 12)
    for i in range(4):
        a.lathe(0.2, 0.03 + i * 0.033, -0.13, [(0, 0), (0.058 - i * 0.009, 0.005), (0.05 - i * 0.009, 0.032),
                                               (0, 0.033)], colors[i], "gloss", 14)
    a.ball(0.2, 0.18, -0.13, 0.022, 0.022, 0.022, RED, "gloss", 8)


@asset()
def toyTrain(a):
    for i, tint in enumerate((RED, BLUE, GREEN)):
        x = -0.26 + i * 0.25
        a.box(x, 0.06, 0, 0.21, 0.05, 0.12, DARK, "oak")
        if i == 0:
            a.cyl(x - 0.01, 0.15, 0, 0.052, 0.14, tint, "gloss", 12, rz=math.pi / 2)
            a.box(x + 0.065, 0.1, 0, 0.08, 0.13, 0.12, tint, "gloss")
            a.cyl(x - 0.06, 0.18, 0, 0.022, 0.07, BLACK, "gloss", 8, top=0.03)
        else:
            a.box(x, 0.1, 0, 0.19, 0.07, 0.11, tint, "gloss")
            a.ball(x, 0.19, 0, 0.04, 0.035, 0.04, 0xF2C94C, "gloss", 8)
        for sx in (-0.06, 0.06):
            for sz in (-0.07, 0.07):
                a.cyl(x + sx, 0.04, sz, 0.04, 0.022, 0xF2C94C, "gloss", 12, rx=math.pi / 2)
    for z in (-0.07, 0.07):
        a.box(0, 0, z, 0.86, 0.012, 0.016, STEEL, "metal", r=0.0)
    for i in range(9):
        a.box(-0.4 + i * 0.1, 0, 0, 0.035, 0.008, 0.19, DARK, "oak", r=0.0)


@asset()
def toyRobot(a):
    a.box(0, 0.12, 0, 0.18, 0.2, 0.13, STEEL, "metal", r=0.025)
    a.box(0, 0.34, 0, 0.14, 0.12, 0.11, STEEL, "metal", r=0.022)
    for s in (-1, 1):
        a.ball(s * 0.033, 0.41, 0.058, 0.02, 0.02, 0.01, 0xFF5A3C, "gloss", 8, lit=False)
        a.box(s * 0.05, 0, 0.01, 0.06, 0.13, 0.08, RED, "gloss")
        a.tube([(s * 0.1, 0.27, 0), (s * 0.15, 0.2, 0.02), (s * 0.14, 0.13, 0.06)], 0.022, IRON)
    a.box(0, 0.17, 0.068, 0.1, 0.08, 0.008, BLUE, "gloss", r=0.0)
    a.tube([(0, 0.46, 0), (0, 0.53, 0)], 0.006, IRON, steps=1)
    a.ball(0, 0.54, 0, 0.018, 0.018, 0.018, RED, "gloss", 8)


@asset()
def beachBall(a):
    a.ball(0, 0.15, 0, 0.15, 0.15, 0.15, WHITE, "gloss", 20)
    for k, tint in enumerate((RED, BLUE, 0xF2C94C)):
        ang = k / 3 * math.tau
        a.ball(math.cos(ang) * 0.052, 0.15, math.sin(ang) * 0.052, 0.104, 0.147, 0.104, tint, "gloss", 16)


def shoe(a, x, z, ry, tint):
    a.puff(x, 0, z, 0.11, 0.09, 0.24, tint, "leather", round=0.55, cuts=4, ry=ry)
    a.box(x, 0, z, 0.115, 0.022, 0.24, CREAM, "leather", r=0.01, ry=ry)


@asset()
def shoePile(a):
    shoe(a, -0.19, 0.0, 0.15, BLUE)
    shoe(a, -0.06, 0.02, -0.05, BLUE)
    shoe(a, 0.12, 0.05, 0.6, 0x7A4A2C)
    shoe(a, 0.23, -0.07, 1.4, 0x7A4A2C)
    a.box(0, 0, 0, 0.66, 0.008, 0.4, 0x5A4636, "carpetGreen", r=0.0)


@asset()
def umbrellaStand(a):
    a.cyl(0, 0, 0, 0.14, 0.46, 0x2F6A7A, "gloss", 16, top=0.16)
    a.cyl(0, 0.45, 0, 0.17, 0.035, BRASS, "metal", 16)
    for i, tint in enumerate((RED, BLACK)):
        x = -0.05 + i * 0.1
        a.lathe(x, 0.3, 0, [(0, 0), (0.035, 0.08), (0.055, 0.42), (0.01, 0.52), (0, 0.52)], tint, "fabric", 10,
                rz=(i - 0.5) * 0.22)
        a.tube([(x, 0.78, 0), (x + (i - 0.5) * 0.1, 0.95, 0), (x + (i - 0.5) * 0.18, 0.93, 0)], 0.014, DARK, "oak")


@asset()
def trashCan(a):
    a.cyl(0, 0, 0, 0.14, 0.4, 0x8E98A4, "metal", 16, top=0.17)
    a.cyl(0, 0.39, 0, 0.18, 0.03, 0x6E7884, "metal", 16)
    for x, z, s in ((0.02, 0.03, 0.06), (-0.07, -0.02, 0.05), (0.06, -0.07, 0.045)):
        a.puff(x, 0.38, z, s * 2, s * 1.6, s * 2, CREAM, "cardboard", round=0.75, cuts=3, ry=x * 20, rz=0.3)
    a.puff(0.27, 0, 0.1, 0.11, 0.09, 0.11, CREAM, "cardboard", round=0.7, cuts=3, ry=0.7)


@asset()
def laundryBasket(a):
    a.cyl(0, 0, 0, 0.22, 0.36, 0xD2A871, "cardboard", 16, top=0.27)
    for y in (0.09, 0.2, 0.31):
        a.tube([(math.cos(i / 16 * math.tau) * (0.228 + y * 0.13), y, math.sin(i / 16 * math.tau) * (0.228 + y * 0.13))
                for i in range(17)], 0.014, 0xA97C46, "oak", sides=5, steps=2)
    for x, y, z, tint in ((-0.08, 0.33, 0.0, RED), (0.09, 0.34, 0.05, BLUE), (0.0, 0.4, -0.05, WHITE),
                          (0.02, 0.32, 0.12, GREEN)):
        a.puff(x, y, z, 0.24, 0.11, 0.2, tint, "knit", round=0.6, cuts=4, ry=x * 9)
    a.tube([(0.2, 0.38, 0.1), (0.3, 0.3, 0.14), (0.31, 0.14, 0.14)], 0.035, BLUE, "knit")


@asset()
def paintCans(a):
    for x, y, z, tint in ((-0.15, 0, 0, BLUE), (0.13, 0, 0.04, RED), (-0.02, 0.24, 0.02, 0xF2C94C)):
        a.cyl(x, y, z, 0.12, 0.23, 0xC9D0D8, "metal", 16)
        a.cyl(x, y + 0.04, z, 0.123, 0.13, tint, "gloss", 16)
        a.cyl(x, y + 0.228, z, 0.11, 0.012, shade(tint, 1.2), "gloss", 16)
    a.tube([(0.22, 0.02, 0.2), (0.44, 0.02, 0.1)], 0.016, WOOD, "oak", steps=1)
    a.box(0.19, 0.0, 0.215, 0.08, 0.035, 0.06, 0x3A2A20, "fur", ry=-0.45)


@asset()
def tires(a):
    for i in range(3):
        a.lathe(0.01 * i, i * 0.2, 0, [(0.17, 0.02), (0.27, 0), (0.34, 0.05), (0.34, 0.15), (0.27, 0.2), (0.17, 0.18),
                                       (0.17, 0.02)], 0x2A2B32, "leather", 24)
    a.cyl(0.02, 0.45, 0, 0.17, 0.04, STEEL, "metal", 18)


@asset()
def sled(a):
    """Leans against a wall behind it."""
    for s in (-1, 1):
        a.tube([(s * 0.2, 0.06, 0.34), (s * 0.2, 0.02, 0.2), (s * 0.2, 0.5, 0.1), (s * 0.2, 1.05, -0.02)], 0.022, RED,
               "gloss")
    for i in range(3):
        a.box(-0.13 + i * 0.13, 0.12, 0.13, 0.11, 0.94, 0.025, WOOD, rx=-0.2)
    a.tube([(-0.2, 0.06, 0.34), (0, 0.22, 0.42), (0.2, 0.06, 0.34)], 0.007, CREAM, "knit")


@asset()
def bicycle(a):
    for x in (-0.48, 0.48):
        a.tube([(x + math.sin(i / 18 * math.tau) * 0.3, 0.32 + math.cos(i / 18 * math.tau) * 0.3, 0) for i in range(19)],
               0.032, 0x222228, "leather", sides=8, steps=2)
        for k in range(6):
            ang = k / 6 * math.tau
            a.tube([(x, 0.32, 0), (x + math.sin(ang) * 0.28, 0.32 + math.cos(ang) * 0.28, 0)], 0.005, STEEL, steps=1,
                   sides=4)
        a.cyl(x, 0.32, 0, 0.03, 0.08, STEEL, "metal", 10, rx=math.pi / 2)
    frame_c = 0x2E8FB0
    for p, q in (((-0.48, 0.32), (-0.1, 0.34)), ((-0.48, 0.32), (-0.18, 0.66)), ((-0.1, 0.34), (-0.2, 0.74)),
                 ((-0.1, 0.34), (0.34, 0.64)), ((-0.18, 0.66), (0.32, 0.72)), ((0.48, 0.32), (0.3, 0.84))):
        a.tube([(*p, 0), (*q, 0)], 0.024, frame_c, "gloss", steps=1)
    a.puff(-0.21, 0.74, 0, 0.24, 0.07, 0.12, BLACK, "leather", round=0.5, cuts=3)
    a.tube([(0.3, 0.84, 0), (0.28, 0.94, 0), (0.36, 0.96, 0.18)], 0.016, STEEL)
    a.tube([(0.28, 0.94, 0), (0.36, 0.96, -0.18)], 0.016, STEEL, steps=2)


@asset()
def waterHeater(a):
    a.cyl(0, 0.1, 0, 0.3, 1.45, 0xE6E0D0, "gloss", 22, lip=0.09)
    for x in (-0.18, 0.18):
        a.cyl(x, 0, 0.14, 0.035, 0.12, IRON, "metal", 8)
    a.tube([(-0.12, 1.55, 0), (-0.12, 2.0, 0), (-0.3, 2.15, -0.1)], 0.035, 0xB0663A)
    a.tube([(0.12, 1.55, 0), (0.12, 2.3, 0)], 0.035, STEEL, steps=1)
    a.box(0, 0.6, 0.29, 0.2, 0.28, 0.04, 0xC9C2B0, "gloss")
    a.cyl(0, 0.95, 0.31, 0.06, 0.03, RED, "gloss", 12, rx=math.pi / 2)


@asset()
def logBasket(a):
    a.cyl(0, 0, 0, 0.21, 0.28, 0x8A5A2A, "cardboard", 14, top=0.26)
    a.tube([(-0.26, 0.27, 0), (-0.2, 0.46, 0), (0.2, 0.46, 0), (0.26, 0.27, 0)], 0.02, 0x6E4420, "oak")
    for x, y, z, ry in ((-0.09, 0.3, 0.0, 0.2), (0.09, 0.3, 0.02, -0.15), (0.0, 0.39, -0.01, 0.6)):
        a.cyl(x, y, z, 0.07, 0.34, 0x7A4A28, "oak", 10, rx=math.pi / 2, ry=ry)


@asset()
def pizzaBoxes(a):
    for i in range(3):
        a.box(i * 0.015, i * 0.055, -i * 0.01, 0.42, 0.05, 0.42, 0xD8BE90, "cardboard", r=0.006, ry=i * 0.22 - 0.2)
    a.cyl(0.02, 0.166, 0.0, 0.13, 0.006, RED, "gloss", 18)
    for x, y, tint in ((0.26, 0.11, RED), (-0.27, 0.07, BLUE)):
        a.cyl(x, 0, y, 0.038, 0.13, tint, "gloss", 12)
        a.cyl(x, 0.128, y, 0.03, 0.008, STEEL, "metal", 12)


@asset()
def bustPedestal(a):
    stone = 0xDCD6CA
    a.box(0, 0, 0, 0.38, 0.09, 0.38, DARK, r=0.02)
    a.lathe(0, 0.08, 0, [(0, 0), (0.14, 0), (0.1, 0.1), (0.085, 0.82), (0.14, 0.93), (0, 0.93)], WOOD, "oak", 16)
    a.box(0, 1.0, 0, 0.34, 0.055, 0.34, DARK, r=0.015)
    a.lathe(0, 1.055, 0, [(0, 0), (0.14, 0), (0.17, 0.1), (0.06, 0.17), (0.055, 0.21), (0, 0.21)], stone, "gloss", 16,
            sz=0.65)
    a.ball(0, 1.36, 0.01, 0.095, 0.115, 0.1, stone, "gloss", 14)
    a.ball(0, 1.345, 0.105, 0.022, 0.03, 0.025, stone, "gloss", 8)
    for i in range(8):
        ang = i / 8 * math.tau
        a.ball(math.cos(ang) * 0.082, 1.43, math.sin(ang) * 0.082 - 0.02, 0.045, 0.042, 0.045, shade(stone, 0.9),
               "gloss", 8)


@asset()
def floorVase(a):
    a.lathe(0, 0, 0, [(0, 0), (0.11, 0), (0.19, 0.18), (0.17, 0.4), (0.075, 0.56), (0.07, 0.62), (0.11, 0.68),
                      (0, 0.66)], 0x2F5C9E, "gloss", 18)
    for y in (0.17, 0.42):
        a.tube([(math.cos(i / 18 * math.tau) * (0.19 if y < 0.3 else 0.165), y,
                 math.sin(i / 18 * math.tau) * (0.19 if y < 0.3 else 0.165)) for i in range(19)], 0.011, BRASS, sides=5,
               steps=2)
    rng = random.Random(12)
    for i in range(9):
        x, z = rng.uniform(-0.2, 0.2), rng.uniform(-0.2, 0.2)
        h = rng.uniform(0.95, 1.3)
        a.tube([(0, 0.6, 0), (x * 0.5, h * 0.85, z * 0.5), (x, h, z)], 0.008, 0x5A4426, "oak", sides=4, steps=3)
        a.ball(x, h, z, 0.03, 0.05, 0.03, (RED, 0xF4F1EA)[i % 2], "gloss", 8)


@asset()
def bathMat(a):
    a.puff(0, -0.02, 0, 0.75, 0.05, 0.5, 0x5FB0C8, "knit", round=0.2, cuts=5)
    for x in (-0.22, 0.0, 0.22):
        a.box(x, 0.027, 0, 0.06, 0.004, 0.44, WHITE, "knit", r=0.0)


@asset()
def doormat(a):
    a.box(0, 0, 0, 0.85, 0.018, 0.55, 0x9A7448, "carpetRed", r=0.006)
    a.box(0, 0.019, 0, 0.72, 0.003, 0.42, 0xB58C58, "cardboard", r=0.0)
    for x in (-0.24, -0.12, 0, 0.12, 0.24):
        a.box(x, 0.022, 0, 0.075, 0.003, 0.12, 0x6E2028, "knit", r=0.0)


@asset()
def rugRound(a):
    a.cyl(0, 0, 0, 0.9, 0.01, 0x2F6A7A, "knit", 32)
    for r, tint in ((0.72, CREAM), (0.56, RED), (0.4, 0x2F6A7A), (0.24, CREAM), (0.1, RED)):
        a.cyl(0, (0.9 - r) * 0.006 + 0.003, 0, r, 0.01, tint, "knit", 32)


@asset()
def rugBlue(a):
    a.box(0, 0, 0, 3.0, 0.01, 2.1, 0x1C2A4A, "knit", r=0.003)
    a.flat(0, 0.014, 0, 2.94, 2.04, "rugBlue")


@asset()
def rugGreen(a):
    a.box(0, 0, 0, 1.9, 0.01, 1.3, 0x1C3A28, "knit", r=0.003)
    a.flat(0, 0.014, 0, 1.84, 1.24, "rugGreen")


@asset()
def runner(a):
    """A hall runner, 1 m long; tiles end to end."""
    a.box(0, 0, 0, 1.0, 0.008, 1.0, 0x8E2A30, "carpetRed", r=0.0)
    for s in (-1, 1):
        a.box(s * 0.38, 0.008, 0, 0.07, 0.004, 1.0, BRASS, "knit", r=0.0)
        a.box(s * 0.29, 0.008, 0, 0.025, 0.004, 1.0, CREAM, "knit", r=0.0)


# -- things on top of furniture ----------------------------------------------

@asset()
def tableLamp(a):
    a.lathe(0, 0, 0, [(0, 0), (0.08, 0), (0.085, 0.02), (0.04, 0.05), (0.075, 0.12), (0.03, 0.2), (0, 0.2)], 0x3D7BD0,
            "gloss", 14)
    a.tube([(0, 0.18, 0), (0, 0.27, 0)], 0.01, BRASS, steps=1)
    a.lathe(0, 0.22, 0, [(0.15, 0), (0.155, 0.012), (0.085, 0.17), (0, 0.17)], 0xF4D08A, "glow", 18, lit=False)


@asset()
def bookStack(a):
    for i, (tint, w, ry) in enumerate(((BLUE, 0.24, 0.1), (RED, 0.21, -0.2), (GREEN, 0.19, 0.3))):
        book(a, 0, i * 0.045, 0, w, 0.043, w * 0.72, tint, ry)


@asset()
def mug(a):
    a.lathe(0, 0, 0, [(0, 0), (0.038, 0), (0.042, 0.01), (0.044, 0.095), (0.038, 0.095), (0.036, 0.02), (0, 0.02)], RED,
            "gloss", 14)
    a.cyl(0, 0.078, 0, 0.037, 0.008, 0x5A3420, "gloss", 12)
    a.tube([(0.042, 0.075, 0), (0.075, 0.065, 0), (0.07, 0.03, 0), (0.04, 0.025, 0)], 0.008, RED, "gloss", sides=6)
    a.ball(0.008, 0.09, 0.004, 0.014, 0.012, 0.014, WHITE, "white", 8)


@asset()
def cookiePlate(a):
    """Milk and cookies, left out for the other fellow."""
    a.lathe(0, 0, 0, [(0, 0), (0.09, 0), (0.13, 0.016), (0.125, 0.022), (0.09, 0.01), (0, 0.01)], WHITE, "gloss", 20)
    for x, y, z in ((-0.04, 0.012, 0.0), (0.04, 0.012, 0.03), (0.02, 0.012, -0.05), (0.0, 0.032, 0.0)):
        a.cyl(x, y, z, 0.042, 0.018, 0xC98B45, "cardboard", 12)
        for dx, dz in ((0.012, 0.008), (-0.014, -0.006), (0.0, -0.018)):
            a.ball(x + dx, y + 0.019, z + dz, 0.008, 0.005, 0.008, 0x4A2A16, "gloss", 6)
    a.cyl(0.18, 0, -0.02, 0.034, 0.12, 0xE8F2FA, "gloss", 14)
    a.cyl(0.18, 0.12, -0.02, 0.03, 0.004, WHITE, "white", 14)


@asset()
def fruitBowl(a):
    a.lathe(0, 0, 0, [(0, 0), (0.07, 0), (0.08, 0.02), (0.17, 0.09), (0.155, 0.095), (0.07, 0.035), (0, 0.035)],
            0x3F7A9A, "gloss", 20)
    for x, y, z, tint in ((-0.06, 0.08, 0.0, RED), (0.06, 0.08, 0.02, 0xE8A22E), (0.0, 0.08, -0.06, 0x8EB53A),
                          (0.01, 0.135, 0.0, RED)):
        a.ball(x, y, z, 0.05, 0.048, 0.05, tint, "gloss", 12)
    a.tube([(-0.02, 0.1, 0.06), (0.05, 0.14, 0.09), (0.12, 0.12, 0.06)], 0.022, 0xF2D34A, "gloss", end_radius=0.012)


@asset()
def toaster(a):
    a.box(0, 0.012, 0, 0.28, 0.18, 0.17, STEEL, "metal", r=0.06, seg=3)
    a.box(0, 0.0, 0, 0.29, 0.03, 0.18, BLACK, "gloss")
    for z in (-0.035, 0.035):
        a.box(0, 0.19, z, 0.19, 0.008, 0.03, BLACK, "leather", r=0.0)
    a.box(-0.03, 0.19, -0.035, 0.12, 0.05, 0.022, 0xD29A52, "cardboard", r=0.01)
    a.box(0.146, 0.09, 0, 0.02, 0.025, 0.05, BLACK, "gloss")


@asset()
def cookingPot(a):
    a.cyl(0, 0, 0, 0.14, 0.14, 0xC0673E, "metal", 20)
    a.cyl(0, 0.138, 0, 0.148, 0.018, 0xD07848, "metal", 20)
    a.ball(0, 0.175, 0, 0.03, 0.022, 0.03, BLACK, "gloss", 10)
    for s in (-1, 1):
        a.tube([(s * 0.14, 0.11, -0.04), (s * 0.19, 0.11, 0), (s * 0.14, 0.11, 0.04)], 0.013, BLACK, "gloss", steps=3)


@asset()
def candleStick(a):
    a.lathe(0, 0, 0, [(0, 0), (0.08, 0), (0.075, 0.015), (0.02, 0.035), (0.016, 0.18), (0.03, 0.2), (0, 0.2)], BRASS,
            "metal", 14)
    candle(a, 0, 0.19, 0, 0.13)


@asset()
def candelabra(a):
    a.lathe(0, 0, 0, [(0, 0), (0.11, 0), (0.1, 0.02), (0.022, 0.05), (0.018, 0.3), (0.035, 0.34), (0, 0.34)], BRASS,
            "metal", 16)
    for s in (-1, 1):
        a.tube([(0, 0.2, 0), (s * 0.09, 0.17, 0), (s * 0.17, 0.25, 0), (s * 0.17, 0.3, 0)], 0.012, BRASS)
        a.cyl(s * 0.17, 0.29, 0, 0.032, 0.016, BRASS, "metal", 10)
        candle(a, s * 0.17, 0.3, 0, 0.14)
    candle(a, 0, 0.34, 0, 0.17)


@asset()
def snowGlobe(a):
    a.cyl(0, 0, 0, 0.075, 0.045, DARK, "oak", 16, top=0.065)
    a.ball(0, 0.115, 0, 0.082, 0.082, 0.082, 0xC4E4F8, "gloss", 18, lit=False)
    a.ball(0.0, 0.09, 0.073, 0.03, 0.022, 0.014, WHITE, "white", 8)
    a.lathe(0, 0.095, 0.078, [(0, 0), (0.022, 0), (0, 0.055)], GREEN, "needles", 8)


@asset()
def photoStand(a):
    a.box(0, 0.0, 0, 0.17, 0.2, 0.018, BRASS, "metal", rx=-0.16)
    a.panel(0, 0.1, 0.012, 0.13, 0.155, "paintingPortrait", rx=-0.16)
    a.box(0, 0, -0.045, 0.02, 0.13, 0.008, DARK, "oak", rx=0.45)


@asset()
def radio(a):
    a.box(0, 0.0, 0, 0.32, 0.2, 0.12, 0xB4483C, "gloss", r=0.04)
    a.box(-0.06, 0.035, 0.062, 0.14, 0.13, 0.008, CREAM, "knit", r=0.0)
    for y in (0.13, 0.065):
        a.cyl(0.09, y, 0.065, 0.028, 0.025, BRASS, "metal", 12, rx=math.pi / 2)
    a.tube([(0.12, 0.2, -0.02), (0.22, 0.38, -0.04)], 0.005, STEEL, steps=1, sides=4)


@asset()
def phone(a):
    a.box(0, 0, 0, 0.2, 0.06, 0.18, RED, "gloss", r=0.025, taper=0.75)
    a.cyl(0, 0.058, 0.02, 0.055, 0.012, CREAM, "gloss", 16)
    a.cyl(0, 0.068, 0.02, 0.018, 0.008, BRASS, "metal", 10)
    a.tube([(-0.11, 0.09, -0.04), (-0.09, 0.115, -0.04), (0.09, 0.115, -0.04), (0.11, 0.09, -0.04)], 0.026, RED, "gloss")
    for x in (-0.11, 0.11):
        a.ball(x, 0.085, -0.04, 0.038, 0.028, 0.038, RED, "gloss", 10)


@asset()
def plateSetting(a):
    for x in (-0.42, 0.42):
        for z in (-0.25, 0.25):
            a.lathe(x, 0, z, [(0, 0), (0.08, 0), (0.125, 0.014), (0.12, 0.018), (0.08, 0.008), (0, 0.008)], WHITE, "gloss",
                    20)
            a.box(x + 0.155, 0, z, 0.012, 0.006, 0.17, STEEL, "metal", r=0.002)
            a.box(x - 0.155, 0, z, 0.012, 0.006, 0.17, STEEL, "metal", r=0.002)
            a.cyl(x + 0.13, 0, z - math.copysign(0.13, z), 0.032, 0.09, 0xD8ECFF, "gloss", 12)
    a.lathe(0, 0, 0, [(0, 0), (0.09, 0), (0.17, 0.03), (0, 0.03)], 0x3F7A9A, "gloss", 20, sx=1.5)
    a.puff(0, 0.03, 0, 0.34, 0.14, 0.22, 0xB5702E, "leather", round=0.75, cuts=5)
    for s in (-1, 1):
        a.tube([(s * 0.1, 0.09, 0.08), (s * 0.21, 0.13, 0.11)], 0.028, 0xA8621F, "leather", end_radius=0.01)
    for x in (-0.22, 0.22):
        candle(a, x, 0, 0.0, 0.18, RED)


@asset()
def gingerbreadHouse(a):
    a.box(0, 0, 0, 0.4, 0.02, 0.34, WHITE, "gloss", r=0.006)
    a.box(0, 0.02, 0, 0.24, 0.15, 0.18, 0xB8773A, "cardboard", r=0.008)
    for s in (-1, 1):
        a.box(0, 0.195, s * 0.062, 0.29, 0.022, 0.17, 0xA8662C, "cardboard", r=0.006, rx=s * 0.72)
        for i in range(6):
            bauble(a, -0.12 + i * 0.048, 0.188, s * 0.115, 0.012, (RED, GREEN, 0xF2C94C)[i % 3])
    a.box(0, 0.255, 0, 0.3, 0.022, 0.028, WHITE, "gloss", r=0.008)
    a.box(0, 0.02, 0.092, 0.06, 0.09, 0.008, DARK, "gloss", r=0.0)
    for x in (-0.075, 0.075):
        a.box(x, 0.07, 0.092, 0.045, 0.045, 0.008, 0xFFD86A, "glow", r=0.0, lit=False)
    for x in (-0.17, 0.17):
        a.cyl(x, 0.02, 0.12, 0.013, 0.1, WHITE, "candy", 8)


@asset()
def bottles(a):
    for x, z, h, tint in ((-0.07, 0, 0.2, 0x3F9A8A), (0.03, 0.02, 0.15, 0xC85A8A), (0.1, -0.03, 0.11, CREAM)):
        a.lathe(x, 0, z, [(0, 0), (0.036, 0), (0.038, h * 0.68), (0.015, h * 0.82), (0.015, h), (0, h)], tint, "gloss", 12)
        a.cyl(x, h, z, 0.018, 0.022, WHITE, "gloss", 8)


@asset()
def paperStack(a):
    for i in range(5):
        a.box(i * 0.006 - 0.01, i * 0.012, 0, 0.21, 0.011, 0.28, CREAM if i % 2 else WHITE, "cardboard", r=0.0,
              ry=i * 0.09 - 0.18)
    for i in range(4):
        a.box(0.004, 0.062, -0.07 + i * 0.045, 0.14, 0.002, 0.012, 0x4A5468, "cardboard", r=0.0, ry=0.18)
    a.tube([(-0.09, 0.066, 0.1), (0.1, 0.066, 0.05)], 0.007, BLUE, "gloss", steps=1)


# -- outdoors ---------------------------------------------------------------

def pine(a, x, z, height, radius):
    a.cyl(x, 0, z, radius * 0.16, height * 0.16, DARK, "oak", 8)
    for i in range(4):
        t = i / 4
        r = radius * (1 - t * 0.74)
        y = height * (0.12 + t * 0.66)
        h = height * (0.36 - t * 0.06)
        a.lathe(x, y, z, [(0, h * 0.14), (r, 0), (r * 0.94, h * 0.1), (r * 0.36, h * 0.62), (0, h)], 0x3C8A68, "needles",
                14, ry=i)
        a.lathe(x, y, z, [(r * 0.62, h * 0.4), (r * 0.42, h * 0.63), (r * 0.1, h * 0.95), (0, h * 1.06)], 0xE6EEFA,
                "white", 14, ry=i + 0.2)


@asset()
def pineTree(a):
    pine(a, 0, 0, 3.0, 0.9)


@asset()
def snowyBush(a):
    for x, y, z, s in ((-0.3, 0.02, 0.0, 0.62), (0.22, 0.04, 0.08, 0.7), (-0.02, 0.2, -0.06, 0.6)):
        a.puff(x, y, z, s, s * 0.75, s * 0.8, 0x3C8660, "needles", round=0.78, cuts=5, ry=x * 4)
        a.puff(x, y + s * 0.52, z, s * 0.76, s * 0.3, s * 0.6, 0xEEF3FA, "white", round=0.75, cuts=4)
    for i in range(12):
        a.ball(-0.5 + i * 0.09, 0.22 + (i * 5 % 4) * 0.09, 0.34, 0.022, 0.022, 0.022, RED, "gloss", 6)


@asset()
def snowman(a):
    for y, r in ((0.34, 0.38), (0.82, 0.28), (1.18, 0.2)):
        a.ball(0, y, 0, r, r * 0.94, r, 0xF2F6FD, "white", 18)
    a.tube([(0, 1.18, 0.17), (0.02, 1.17, 0.36)], 0.035, 0xF07B24, "gloss", steps=1, end_radius=0.004)
    for x in (-0.07, 0.07):
        a.ball(x, 1.24, 0.175, 0.026, 0.028, 0.02, BLACK, "gloss", 8)
    for y in (0.74, 0.86, 0.98):
        a.ball(0, y, 0.275 - abs(y - 0.82) * 0.25, 0.03, 0.03, 0.02, BLACK, "gloss", 8)
    a.tube([(math.cos(i / 14 * math.tau) * 0.19, 1.04, math.sin(i / 14 * math.tau) * 0.19) for i in range(15)], 0.05, RED,
           "knit", sides=8, steps=2)
    a.tube([(0.12, 1.03, 0.16), (0.16, 0.86, 0.24), (0.15, 0.72, 0.29)], 0.045, RED, "knit")
    a.cyl(0, 1.33, 0, 0.2, 0.025, BLACK, "fabric", 16)
    a.cyl(0, 1.35, 0, 0.13, 0.2, BLACK, "fabric", 16, top=0.14)
    a.cyl(0, 1.37, 0, 0.137, 0.045, RED, "fabric", 16)
    for s in (-1, 1):
        a.tube([(s * 0.24, 0.88, 0), (s * 0.48, 1.0, 0.04), (s * 0.66, 1.2, 0.02)], 0.022, DARK, "oak", end_radius=0.008)
        a.tube([(s * 0.5, 1.02, 0.04), (s * 0.66, 1.02, 0.1)], 0.012, DARK, "oak", steps=1, end_radius=0.004)


@asset()
def fence(a):
    """A 1 m run of picket fence along x, capped with snow."""
    for y in (0.24, 0.62):
        a.box(0, y, -0.035, 1.0, 0.07, 0.035, 0xD8D4CA, "oak", r=0.0)
    for i in range(5):
        x = -0.4 + i * 0.2
        a.box(x, 0.02, 0, 0.11, 0.78, 0.03, WHITE, "oak", r=0.0)
        a.lathe(x, 0.8, 0, [(0.075, 0), (0, 0.11)], 0xEEF3FA, "white", 4, ry=math.pi / 4, sz=0.35)


@asset()
def lampPost(a):
    a.cyl(0, 0, 0, 0.16, 0.2, BLACK, "gloss", 12, top=0.11)
    a.tube([(0, 0.18, 0), (0, 2.5, 0)], 0.055, BLACK, "gloss", steps=1, end_radius=0.04)
    a.cyl(0, 2.48, 0, 0.11, 0.04, BLACK, "gloss", 10)
    a.cyl(0, 2.52, 0, 0.11, 0.3, 0xFFE6A0, "glow", 8, top=0.17, lit=False)
    a.lathe(0, 2.81, 0, [(0.22, 0), (0.05, 0.14), (0, 0.16)], BLACK, "gloss", 8)
    a.puff(0, 2.86, 0, 0.3, 0.12, 0.3, 0xEEF3FA, "white", round=0.8, cuts=3)
    bow(a, 0, 2.3, 0.08, 0.09)


@asset()
def postbox(a):
    a.box(0, 0, 0, 0.09, 0.95, 0.09, WOOD)
    a.box(0, 0.93, 0.04, 0.24, 0.15, 0.42, RED, "gloss", r=0.02)
    a.lathe(0, 1.075, 0.04, [(0, -0.21), (0.12, -0.21), (0.12, 0.21), (0, 0.21)], RED, "gloss", 18, rx=math.pi / 2)
    a.box(0.135, 1.04, 0.12, 0.015, 0.2, 0.03, IRON, "metal")
    a.box(0.135, 1.2, 0.17, 0.015, 0.07, 0.13, 0xF2C94C, "gloss")
    a.puff(0, 1.18, 0.02, 0.24, 0.07, 0.44, 0xEEF3FA, "white", round=0.6, cuts=4)


# -- the outside of the building, for the opening cutscene ---------------------

def exterior_window(a, lit):
    """A 1.1 x 1.4 window with shutters and a snowy sill; its bottom at y = 0."""
    trim = 0xF1EADB
    if lit:
        a.box(0, 0.06, 0.02, 1.0, 1.3, 0.02, 0xFFD27A, "glow", r=0.0, lit=False)
        for s in (-1, 1):
            a.drape(s * 0.36, 0.08, 0.042, 0.26, 1.24, 0.006, 3, 0xC06A3A, "glow", gather=0.4, cols=10)
    else:
        a.box(0, 0.06, 0.02, 1.0, 1.3, 0.02, 0x2A3C68, "gloss", r=0.0)
    for x in (-0.53, 0.0, 0.53):
        a.box(x, 0.02, 0.07, 0.08 if x else 0.05, 1.38, 0.05, trim, "gloss")
    for y in (0.02, 0.68, 1.34):
        a.box(0, y, 0.07, 1.14, 0.08 if y != 0.68 else 0.05, 0.05, trim, "gloss")
    a.box(0, 1.42, 0.09, 1.3, 0.12, 0.12, trim, "gloss", r=0.03)
    a.box(0, -0.08, 0.11, 1.3, 0.1, 0.18, trim, "gloss", r=0.03)
    a.puff(0, -0.02, 0.13, 1.24, 0.12, 0.2, 0xEEF3FA, "white", round=0.7, cuts=3)
    for s in (-1, 1):
        x = s * 0.79
        a.box(x, 0.03, 0.04, 0.4, 1.36, 0.06, 0x2F6A4E, "oak", r=0.02)
        for i in range(9):
            a.box(x, 0.14 + i * 0.13, 0.08, 0.3, 0.06, 0.02, 0x3A7E5E, "oak", r=0.008, rx=0.4)


@asset(ground=False)
def extWindowLit(a):
    exterior_window(a, True)


@asset(ground=False)
def extWindowDark(a):
    exterior_window(a, False)


@asset()
def porch(a):
    """Front door, steps, awning, wreath and lanterns, against a wall at z = 0."""
    a.box(0, 0, 0.6, 2.4, 0.14, 1.2, 0x8C8780, "concrete", r=0.03)
    a.box(0, 0.12, 0.42, 1.8, 0.1, 0.84, 0xA59F94, "concrete", r=0.03)
    a.box(0, 0.2, 0.04, 1.3, 2.3, 0.08, 0x9E2B30, "oak", r=0.02)
    for x in (-0.3, 0.3):
        for y, h in ((0.45, 0.7), (1.35, 0.9)):
            a.box(x, y, 0.09, 0.42, h, 0.03, 0x86222A, "oak", r=0.02)
    for s in (-1, 1):
        a.box(s * 0.75, 0.2, 0.07, 0.16, 2.4, 0.12, 0xF1EADB, "gloss", r=0.03)
        a.cyl(s * 1.05, 0.14, 1.05, 0.07, 2.5, 0xF1EADB, "gloss", 10)
        a.box(s * 0.98, 1.6, 0.1, 0.16, 0.26, 0.14, 0x23232A, "gloss", r=0.03)
        a.box(s * 0.98, 1.64, 0.17, 0.1, 0.18, 0.03, 0xFFD886, "glow", r=0.01, lit=False)
    a.box(0, 2.5, 0.08, 1.7, 0.14, 0.16, 0xF1EADB, "gloss", r=0.04)
    for s in (-1, 1):
        a.box(s * 0.68, 2.82, 0.6, 1.52, 0.1, 1.4, 0x3B3F4A, "oak", r=0.02, rz=s * -0.36)
        a.puff(s * 0.68, 2.91, 0.6, 1.56, 0.14, 1.42, 0xEEF3FA, "white", round=0.45, cuts=4, rz=s * -0.36)
    knob(a, 0.5, 1.25, 0.14, 0.055)
    a.tube(ring_points(0, 1.95, 0.24, 0.24, 0.16), 0.08, 0x3C8A52, "needles", sides=8, steps=2)
    for i in range(9):
        ang = i / 9 * math.tau
        bauble(a, math.sin(ang) * 0.25, 1.95 + math.cos(ang) * 0.25, 0.24, 0.035, (RED, BRASS)[i % 2])
    bow(a, 0, 1.7, 0.26, 0.09)


# -- export -----------------------------------------------------------------

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    collection = bpy.context.scene.collection
    objects = []
    triangles = 0
    for name, options, build in ASSETS:
        a = Asset(name, **options)
        build(a)
        obj = a.build(collection)
        obj.data.calc_loop_triangles()
        count = len(obj.data.loop_triangles)
        triangles += count
        print(f"ASSET {name:20s} {count:6d} triangles")
        objects.append(obj)
    print(f"ASSETS {len(objects)}  TRIANGLES {triangles}")

    root = os.path.dirname(os.path.dirname(HERE))
    out = os.path.join(root, "public", "models")
    os.makedirs(out, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(out, "props.glb"), export_format="GLB", export_yup=True, export_normals=True,
        export_texcoords=True, export_materials="EXPORT", export_vertex_color="ACTIVE",
        export_active_vertex_color_when_no_material=True, export_animations=False, export_skins=False,
    )
    # Lay everything out in rows so the .blend is easy to browse and tweak.
    for i, obj in enumerate(objects):
        obj.location = ((i % 12) * 3.6, -(i // 12) * 4.2, 0)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "props.blend"), compress=True)


main()
