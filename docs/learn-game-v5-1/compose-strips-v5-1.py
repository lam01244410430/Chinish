#!/usr/bin/env python3
"""Compose the v5.1 vertical terrain strips from Kenney CC0 tiles (Tiny Town /
Tiny Farm / Tiny Dungeon) — same packs, same licence, same "arrangement
only" rule as v3/v4/v5 (see assets-v3/SOURCES.md; pack zips + hashes there).
v5.1 (Lam 2026-12-12 03:05, "Chỉnh cho rõ nét màu như bạn nhìn ra"): colour-
identity fix ONLY — layout, road, node centres, props and seeds are
identical to v5 (compose-strips-v5.py). The only change is the GROUND TINT,
graded into the strip itself (see grade_* above): HSK 1 golden strip's grass
turns golden-amber, HSK 5's grass turns dusky purple-mauve with a warm
amber top wash, HSK 7–9 is only mildly deepened. HSK 1 sparse/growing strips
are re-exported ungraded (same seeds -> same pixels as v5).
Outputs (assets-v5-1/): strip-v5-1-hsk1-sparse.png, strip-v5-1-hsk1-growing.png,
strip-v5-1-hsk1-golden.png, strip-v5-1-hsk5.png, strip-v5-1-hsk79.png.
v3/v4/v5 files are NOT touched.
"""
import math
import random
import numpy as np
from PIL import Image

SRC = "/home/hatch/workspace/chinish-learn-game-shots/assets-v3/src"
OUT = "/home/hatch/workspace/chinish-learn-game-shots/assets-v5-1"
T = 16
COLS, ROWS = 35, 39

# ---------------------------------------------------------------- v5.1 colour grades
# v5.1 (Lam 2026-12-12 03:05, "Chỉnh cho rõ nét màu như bạn nhìn ra"):
# the v5 strips graded the worlds ONLY through a CSS overlay tint, so the
# ground itself stayed the same bright green everywhere (HSK 5 strip mean
# RGB (141,194,106) ≈ HSK 1 sparse (142,193,105) — identical). v5.1 grades
# the GROUND TILES in the strip itself: only green-dominant pixels
# (hue 58°–162°, saturation > 0.2 — grass, trees, bushes) are hue-shifted,
# so the tan dirt road, houses, fences, plots and props keep their own
# colours. Applied at 1x before the 2x NEAREST export.
def _hsv(a):
    mx = a.max(axis=2); mn = a.min(axis=2); d = mx - mn
    v = mx; s = np.where(mx == 0, 0, d / np.where(mx == 0, 1, mx))
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    h = np.zeros_like(mx); mask = d > 0
    idx = (mx == r) & mask; h[idx] = ((g[idx] - b[idx]) / d[idx]) % 6
    idx = (mx == g) & mask; h[idx] = (b[idx] - r[idx]) / d[idx] + 2
    idx = (mx == b) & mask; h[idx] = (r[idx] - g[idx]) / d[idx] + 4
    return h / 6.0, s, v


def _hsv2rgb(h, s, v):
    h6 = (h * 6) % 6; i = np.floor(h6).astype(int); f = h6 - i
    p = v * (1 - s); q = v * (1 - s * f); t = v * (1 - s * (1 - f))
    out = np.zeros((*h.shape, 3))
    for k, (a, b, c) in enumerate([(v, t, p), (q, v, p), (p, v, t),
                                  (p, q, v), (t, p, v), (v, p, q)]):
        m = i == k
        out[:, :, 0][m] = a[m]; out[:, :, 1][m] = b[m]; out[:, :, 2][m] = c[m]
    return out


def _to_img(rgb):
    return Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8))


def _green_mask(h, s):
    return (h >= 0.16) & (h <= 0.45) & (s > 0.2)


def grade_golden(img):
    """HSK 1 Ch.9–10: green grass -> bright golden-amber autumn grass
    (hue ~41°, saturation x1.35, value x1.08). Trees turn autumn-gold too;
    the tan road, red/blue houses and wheat plots are untouched."""
    a = np.asarray(img.convert("RGB")).astype(np.float32) / 255.0
    h, s, v = _hsv(a)
    m = _green_mask(h, s)
    h2 = np.where(m, 0.115 + (h - 0.16) * 0.12, h)
    s2 = np.where(m, np.minimum(1, s * 1.35), s)
    v2 = np.where(m, np.minimum(1, v * 1.08), v)
    return _to_img(_hsv2rgb(h2, s2, v2))


def grade_dusk(img):
    """HSK 5: green grass -> dusky purple-mauve ground (hue ~281°,
    saturation x0.55, value x0.82), plus a baked vertical wash — warm
    amber light at the top (low sun, up to 20%) fading into dusky purple
    shadow at the bottom (up to 22%). The warm tan road stays amber, so
    road-vs-ground now reads sunset-lit street vs dusk ground."""
    a = np.asarray(img.convert("RGB")).astype(np.float32) / 255.0
    h, s, v = _hsv(a)
    m = _green_mask(h, s)
    h2 = np.where(m, 0.78 + (h - 0.16) * 0.10, h)
    s2 = np.where(m, s * 0.55, s)
    v2 = np.where(m, v * 0.82, v)
    rgb = _hsv2rgb(h2, s2, v2)
    H = rgb.shape[0]
    y = np.linspace(0, 1, H)[:, None, None]
    amber = np.array([1.0, 0.72, 0.38]); purp = np.array([0.30, 0.22, 0.48])
    w_top = np.clip(1 - y * 2.5, 0, 1) * 0.20
    w_bot = np.clip((y - 0.55) / 0.45, 0, 1) * 0.22
    rgb = rgb * (1 - w_top - w_bot) + amber * w_top + purp * w_bot
    return _to_img(rgb)


def grade_hell(img):
    """HSK 7–9: layout untouched; only a mild deepen (red pixels value
    x0.94, saturation x1.08; everything else x0.97) so hell reads a touch
    darker against the now-brighter golden / purple worlds."""
    a = np.asarray(img.convert("RGB")).astype(np.float32) / 255.0
    h, s, v = _hsv(a)
    m = (h < 0.08) | (h > 0.92)
    v2 = np.where(m, v * 0.94, v * 0.97)
    s2 = np.where(m, np.minimum(1, s * 1.08), s)
    return _to_img(_hsv2rgb(h, s2, v2))

# lesson node centres, float tile coords (px / 16): x = (280 + off) / 16,
# y = (124*i + 62) / 16 — identical to mockup-v5.html's nodeCenter().
CENTRES = [((280 + o) / T, (124 * i + 62) / T)
           for i, o in enumerate([0, 78, -8, -78, 6])]

sheets = {
    "town": Image.open(f"{SRC}/tiny-town/Tilemap/tilemap_packed.png").convert("RGBA"),
    "farm": Image.open(f"{SRC}/tiny-farm/Tilemap/tilemap_packed.png").convert("RGBA"),
    "dungeon": Image.open(f"{SRC}/tiny-dungeon/Tilemap/tilemap_packed.png").convert("RGBA"),
}


def tile(pack, idx):
    c, r = idx % 12, idx // 12
    return sheets[pack].crop((c * T, r * T, c * T + T, r * T + T))


def region(pack, c0, r0, w, h):
    return sheets[pack].crop((c0 * T, r0 * T, (c0 + w) * T, (r0 + h) * T))


def new_strip():
    return Image.new("RGBA", (COLS * T, ROWS * T))


def fill(m, pack, choices, seed):
    rnd = random.Random(seed)
    for gy in range(ROWS):
        for gx in range(COLS):
            t = tile(pack, rnd.choice(choices))
            m.paste(t, (gx * T, gy * T), t)


def put(m, pack, idx, gx, gy):
    t = tile(pack, idx)
    m.paste(t, (gx * T, gy * T), t)


def put_region(m, pack, c0, r0, w, h, gx, gy):
    r = region(pack, c0, r0, w, h)
    m.paste(r, (gx * T, gy * T), r)


# ---------------------------------------------------------------- vertical road
def catmull_rom(p0, p1, p2, p3, t):
    t2, t3 = t * t, t * t * t
    return (
        0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t
               + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
               + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t
               + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
               + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
    )


def spline_points(steps_per_seg=60):
    pts = CENTRES
    out = []
    for i in range(len(pts) - 1):
        p0 = pts[max(i - 1, 0)]
        p1, p2 = pts[i], pts[i + 1]
        p3 = pts[min(i + 2, len(pts) - 1)]
        for s in range(steps_per_seg):
            out.append(catmull_rom(p0, p1, p2, p3, s / steps_per_seg))
    out.append(pts[-1])
    return out


def road_cells(radius=1.5):
    cells = set()
    for (px, py) in spline_points():
        for gy in range(max(0, int(py - radius - 1)), min(ROWS - 1, int(py + radius + 1)) + 1):
            for gx in range(max(0, int(px - radius - 1)), min(COLS - 1, int(px + radius + 1)) + 1):
                if (gx + 0.5 - px) ** 2 + (gy + 0.5 - py) ** 2 <= radius * radius:
                    cells.add((gx, gy))
    return cells


ROAD = road_cells()
print("road cells:", len(ROAD))
_xs = [x for (x, y) in ROAD]
_ys = [y for (x, y) in ROAD]
print("road x span:", min(_xs), "->", max(_xs), " y span:", min(_ys), "->", max(_ys))


def near_centre(gx, gy, r=3):
    return any((gx + 0.5 - cx) ** 2 + (gy + 0.5 - cy) ** 2 <= r * r for (cx, cy) in CENTRES)


def free(gx, gy, w=1, h=1):
    """Usable for decoration: not on the road, in bounds, not under a node
    (node circles are 4 tiles wide; label stacks reach ~7 tiles sideways
    and ~5 tiles below each centre — the edge bands avoid all of that)."""
    return all((gx + dx, gy + dy) not in ROAD
               and 0 <= gx + dx < COLS and 0 <= gy + dy < ROWS
               and not near_centre(gx + dx, gy + dy, r=3)
               for dx in range(w) for dy in range(h))


def place(m, pack, idx, gx, gy):
    if not free(gx, gy):
        raise SystemExit(f"COLLISION: {pack} tile {idx} at ({gx},{gy}) "
                         f"is on the road or under a node")
    put(m, pack, idx, gx, gy)


def place_region(m, pack, c0, r0, w, h, gx, gy):
    if not free(gx, gy, w, h):
        raise SystemExit(f"COLLISION: {pack} region ({c0},{r0},{w}x{h}) "
                         f"at ({gx},{gy}) overlaps the road or a node")
    put_region(m, pack, c0, r0, w, h, gx, gy)


def sprinkle(m, pack, idx, n, seed):
    rnd = random.Random(seed)
    placed, tries = 0, 0
    while placed < n and tries < n * 40:
        tries += 1
        gx, gy = rnd.randrange(COLS), rnd.randrange(ROWS)
        if not free(gx, gy):
            continue
        put(m, pack, idx, gx, gy)
        placed += 1
    if placed < n:
        print(f"  note: only placed {placed}/{n} of tile {idx}")


def mini_plot(m, px, py, crops=(32, 44, 56, 66)):
    """One 5x2 tilled plot with crop accents (Tiny Farm) — fits an edge band."""
    if not free(px, py, 5, 2):
        raise SystemExit(f"COLLISION: mini plot at ({px},{py})")
    for i in range(5):
        put(m, "farm", (48, 49, 50, 51)[i % 4], px + i, py)
        put(m, "farm", (60, 61, 62, 63)[i % 4], px + i, py + 1)
    for i in range(3):
        put(m, "farm", crops[(px + i) % len(crops)], px + i, py)


def edge_tree(m, pack, c0, r0, side, gy):
    """A 2x3 tree in an edge band (side 0 = left x=1, side 1 = right x=32)."""
    place_region(m, pack, c0, r0, 2, 3, 1 if side == 0 else 32, gy)


def stamp_road(m, pack):
    if pack == "town":
        for (x, y) in ROAD:
            put(m, "town", 25, x, y)
    else:
        rnd = random.Random(7)
        for (x, y) in ROAD:
            put(m, "dungeon", rnd.choice((48, 49, 50, 51, 52, 53)), x, y)


def export(m, name, grade=None):
    if grade is not None:
        m = grade(m)
    m2 = m.resize((m.width * 2, m.height * 2), Image.NEAREST)
    m2.save(f"{OUT}/{name}.png")
    print(name, m2.size)


# ---------------------------------------------------------------- HSK 1 sparse (Ch.1-4): the starting village
def hsk1_sparse():
    m = new_strip()
    fill(m, "town", (0,), seed=11)
    sprinkle(m, "town", 1, 26, seed=12)
    sprinkle(m, "town", 2, 20, seed=13)
    mini_plot(m, 0, 8)
    mini_plot(m, 30, 20)
    edge_tree(m, "town", 3, 0, 0, 1)    # orange pine, top-left
    edge_tree(m, "town", 5, 0, 1, 4)    # green tree, top-right
    place(m, "farm", 3, 1, 24)           # pine, bottom-left
    place(m, "farm", 120, 1, 14)        # sheep, left band
    place(m, "farm", 122, 33, 12)       # chicken, right band
    place(m, "farm", 39, 2, 30)         # bush
    place(m, "farm", 78, 31, 28)        # apple tree
    place(m, "town", 104, 32, 7)        # well, right band
    place(m, "town", 80, 1, 18)         # fence
    place(m, "town", 81, 2, 18)
    place(m, "town", 82, 3, 18)
    stamp_road(m, "town")
    export(m, "strip-v5-1-hsk1-sparse")
    return m


# ---------------------------------------------------------------- HSK 1 growing (Ch.5-8): village grows
def hsk1_growing():
    m = new_strip()
    fill(m, "town", (0,), seed=11)
    sprinkle(m, "town", 1, 40, seed=12)
    sprinkle(m, "town", 2, 32, seed=13)
    mini_plot(m, 0, 8)
    mini_plot(m, 30, 20)
    mini_plot(m, 0, 26)                 # NEW plot, bottom-left
    mini_plot(m, 30, 32)                # NEW plot, bottom-right
    edge_tree(m, "town", 3, 0, 0, 1)
    edge_tree(m, "town", 5, 0, 1, 4)
    edge_tree(m, "town", 7, 0, 1, 22)   # NEW small pines, right band
    edge_tree(m, "town", 5, 0, 0, 34)   # NEW tree, bottom-left
    place(m, "farm", 120, 1, 14)
    place(m, "farm", 122, 33, 12)
    place(m, "farm", 121, 31, 26)       # NEW cow, right band
    place(m, "farm", 39, 2, 30)
    place(m, "farm", 78, 31, 28)
    place(m, "town", 104, 32, 7)
    place(m, "town", 83, 1, 21)         # signpost
    place(m, "town", 93, 32, 16)        # hay bale
    place(m, "town", 80, 1, 18)
    place(m, "town", 81, 2, 18)
    place(m, "town", 82, 3, 18)
    place(m, "town", 80, 31, 10)        # NEW fence, right band
    place(m, "town", 81, 32, 10)
    # NEW landmark: a red house appears on the bottom-right pocket.
    place_region(m, "town", 4, 4, 4, 4, 30, 34)
    stamp_road(m, "town")
    export(m, "strip-v5-1-hsk1-growing")
    return m


# ---------------------------------------------------------------- HSK 1 golden (Ch.9-10): mature harvest village
def hsk1_golden():
    m = new_strip()
    fill(m, "town", (0,), seed=11)
    sprinkle(m, "town", 1, 60, seed=12)
    sprinkle(m, "town", 2, 48, seed=13)
    mini_plot(m, 0, 8)
    mini_plot(m, 30, 20)
    mini_plot(m, 0, 26)
    mini_plot(m, 30, 32)
    mini_plot(m, 0, 14, crops=(66, 66, 32, 66))   # NEW wheat plot, left
    mini_plot(m, 30, 2, crops=(66, 32, 66, 44))   # NEW wheat plot, right
    edge_tree(m, "town", 3, 0, 0, 1)
    edge_tree(m, "town", 5, 0, 1, 4)
    edge_tree(m, "town", 7, 0, 1, 22)
    edge_tree(m, "town", 5, 0, 0, 34)
    place(m, "farm", 120, 1, 14)
    place(m, "farm", 122, 33, 12)
    place(m, "farm", 121, 31, 26)
    place(m, "farm", 120, 2, 36)         # NEW sheep, bottom-left
    place(m, "farm", 39, 2, 30)
    place(m, "farm", 78, 31, 28)
    place(m, "town", 104, 32, 7)
    place(m, "town", 83, 1, 21)
    place(m, "town", 93, 32, 16)
    place(m, "town", 93, 1, 32)         # NEW hay, bottom-left
    place(m, "town", 80, 1, 18)
    place(m, "town", 81, 2, 18)
    place(m, "town", 82, 3, 18)
    place(m, "town", 80, 31, 10)
    place(m, "town", 81, 32, 10)
    place_region(m, "town", 4, 4, 4, 4, 30, 34)   # red house (from Ch.5)
    # NEW landmark: a second (blue) house on the bottom-left pocket, and
    # market crates on the right pocket — the village is a small town.
    place_region(m, "town", 0, 4, 4, 4, 0, 34)
    place_region(m, "farm", 9, 0, 2, 2, 32, 24)
    stamp_road(m, "town")
    export(m, "strip-v5-1-hsk1-golden", grade=grade_golden)
    return m


# ---------------------------------------------------------------- HSK 5: dusk city
def hsk5():
    m = new_strip()
    fill(m, "town", (0,), seed=23)
    sprinkle(m, "town", 1, 14, seed=24)
    sprinkle(m, "town", 43, 16, seed=25)
    put_region(m, "town", 0, 8, 3, 3, 1, 6)    # wall block, left band
    put_region(m, "town", 0, 8, 3, 3, 31, 24)  # wall block, right band
    place(m, "town", 83, 1, 18)                # signpost
    place(m, "town", 104, 32, 7)               # well
    place(m, "town", 93, 32, 16)               # hay bale
    place(m, "town", 94, 1, 30)                # beehive
    edge_tree(m, "town", 3, 0, 0, 1)
    edge_tree(m, "town", 5, 0, 1, 34)
    place(m, "town", 80, 31, 10)
    place(m, "town", 81, 32, 10)
    stamp_road(m, "town")
    export(m, "strip-v5-1-hsk5", grade=grade_dusk)
    return m


# ---------------------------------------------------------------- HSK 7-9: hell
def hsk79():
    m = new_strip()
    fill(m, "dungeon", (0,), seed=31)
    sprinkle(m, "dungeon", 24, 20, seed=32)
    sprinkle(m, "dungeon", 25, 16, seed=33)
    place(m, "dungeon", 19, 1, 6)
    place(m, "dungeon", 20, 2, 6)
    place(m, "dungeon", 64, 32, 10)            # tombstone
    place(m, "dungeon", 65, 1, 20)
    place(m, "dungeon", 64, 33, 26)
    place(m, "dungeon", 127, 1, 12)            # red torch
    place(m, "dungeon", 125, 33, 18)           # orange torch
    place(m, "dungeon", 127, 32, 30)
    place(m, "dungeon", 89, 1, 24)             # chest
    place(m, "dungeon", 90, 32, 22)
    place(m, "dungeon", 121, 31, 34)           # ghost
    place(m, "dungeon", 108, 2, 34)            # slime
    place(m, "dungeon", 29, 1, 28)             # red shield/banner
    stamp_road(m, "dungeon")
    export(m, "strip-v5-1-hsk79", grade=grade_hell)
    return m


hsk1_sparse()
hsk1_growing()
hsk1_golden()
hsk5()
hsk79()
print("done")
