#!/usr/bin/env python3
"""Create roadless ("open") variants of the v5.1 terrain strips.

The original strips bake in the vertical lesson road. The app now draws the
road dynamically so it can follow either the vertical or horizontal lesson
nodes exactly; these variants remove only that baked road while preserving
the upright terrain/props. Requires Pillow and is not needed at runtime.
Run from the repository root: python3 docs/learn-game-v5-1/compose-open-strips.py
"""
from collections import Counter
from pathlib import Path
from PIL import Image

T = 16
COLS, ROWS = 35, 39
SCALE = 2
CENTRES = [((280 + o) / T, (124 * i + 62) / T) for i, o in enumerate([0, 78, -8, -78, 6])]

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
    for px, py in spline_points():
        for gy in range(max(0, int(py - radius - 1)), min(ROWS - 1, int(py + radius + 1)) + 1):
            for gx in range(max(0, int(px - radius - 1)), min(COLS - 1, int(px + radius + 1)) + 1):
                if (gx + 0.5 - px) ** 2 + (gy + 0.5 - py) ** 2 <= radius * radius:
                    cells.add((gx, gy))
    return cells

road = road_cells()
root = Path('public/learn/strips')
for source in sorted(root.glob('strip-v5-1-*.png')):
    if source.stem.endswith('-open'):
        continue
    image = Image.open(source).convert('RGB')
    width, height = image.size
    cell = T * SCALE
    mask = bytearray(width * height)
    for gx, gy in road:
        x0, y0 = gx * cell, gy * cell
        for y in range(y0, min(y0 + cell, height)):
            row = y * width
            for x in range(x0, min(x0 + cell, width)):
                mask[row + x] = 1

    pixels = image.load()
    for y in range(height):
        counts = Counter()
        row = y * width
        for x in range(width):
            if not mask[row + x]:
                counts[pixels[x, y]] += 1
        fill = counts.most_common(1)[0][0]
        for x in range(width):
            if mask[row + x]:
                pixels[x, y] = fill

    target = source.with_name(source.stem + '-open.png')
    image.save(target)
    print(target, image.size)
