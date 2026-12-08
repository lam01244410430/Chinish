"""Generate the original Chinish panda SVGs and Android launcher resources."""

import argparse
from pathlib import Path

import cairosvg


ROOT = Path(__file__).resolve().parents[1]
BRAND = ROOT / "mobile/www/assets/brand"
RES = ROOT / "mobile/android/app/src/main/res"
INK, FUR, RED, RUBY, ROSE, GOLD, JADE = (
    "#1d2433", "#fff8ed", "#d9363e", "#9d2936", "#f4a6a2", "#ffc963", "#55c7a2"
)


def path(d, fill, stroke=None, width=2):
    border = (
        f' stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round"'
        if stroke else ""
    )
    return f'<path fill="{fill}" d="{d}"{border}/>'


def dot(x, y, r, color):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color}"/>'


def oval(x, y, rx, ry, color):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{color}"/>'


def star(x, y, r, color):
    return path(
        f"M{x} {y-r}q0 {r} {r} {r}q{-r} 0 {-r} {r}q0 {-r} {-r} {-r}q{r} 0 {r} {-r}z",
        color,
    )


# Path-only geometry for both the web mark and Android VectorDrawable.
EARS = "M45 41a10 10 0 1 1-20 0a10 10 0 1 1 20 0z M83 41a10 10 0 1 1-20 0a10 10 0 1 1 20 0z"
HEAD = "M54 34c15 0 27 10 27 23 0 12-11 20-27 20S27 69 27 57c0-13 12-23 27-23z"
PATCHES = "M48 46c5 3 2 12-4 15-5 3-10 1-10-4 0-6 8-14 14-11z M60 46c-5 3-2 12 4 15 5 3 10 1 10-4 0-6-8-14-14-11z"
EYES = "M46 52a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M66 52a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"
NOSE = "M50 58q4-2 8 0 .5 2-4 4-4.5-2-4-4z"
SCARF = "M34 69q22 11 41-1l1 6q-4 3-9 4l5 5-9 1-5-4q-13 1-24-5z"
BRUSH = "M67 75l11-22 3 1-10 23z M78 53q-1-5 7-12 0 8-3 13z"
SMILES = {
    "smile": "M49 63q3 4 5 0 2 4 5 0",
    "happy": "M49 63q5 3 10 0-1 7-5 7t-5-7z",
    "thinking": "M52 66q3-3 6 0",
    "sleepy": "M52 65a2 2 0 1 1 4 0 2 2 0 0 1-4 0",
}


def face(mood="smile"):
    eyes = path(EYES, FUR)
    if mood == "happy":
        eyes = path("M41 53q3-4 6-1m14 0q3-3 6 1", "none", FUR, 1.5)
    if mood == "sleepy":
        eyes = path("M41 51q3 4 6 1m14 0q3 3 6-1", "none", FUR, 1.5)
    return "".join([
        path(EARS, INK), dot(35, 40, 4.6, "#586376"), dot(73, 40, 4.6, "#586376"),
        path(HEAD, FUR, INK, 2.2), path(PATCHES, INK), eyes,
        oval(39, 64, 3.7, 1.8, ROSE), oval(69, 64, 3.7, 1.8, ROSE),
        path(NOSE, INK),
        path(SMILES[mood], INK if mood in ("happy", "sleepy") else "none", INK, 1.2),
    ])


def svg(body, box="0 0 108 108"):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}">\n{body}\n</svg>\n'


def mascot(pose):
    arm_left, arm_right, mood = {
        "wave": ("M42 77Q31 80 22 65", "M67 77q10 5 13-2", "smile"),
        "happy": ("M40 77q-8-4-13-11", "M68 77q8-4 13-11", "happy"),
        "thinking": ("M41 77q-8 5-7 10", "M68 78q12-4 3-13", "thinking"),
        "celebrate": ("M42 76q-12-2-17-17", "M67 76q12-5 17-17", "happy"),
        "empty": ("M41 77q-7 6 1 10", "M67 77q7 6-1 10", "smile"),
    }[pose]
    accent = {
        "wave": star(18, 49, 6, GOLD) + star(92, 53, 4, JADE),
        "happy": dot(20, 48, 3, JADE) + star(87, 44, 7, GOLD),
        "thinking": dot(89, 43, 2, JADE) + dot(95, 41, 2, JADE) + dot(101, 39, 2, JADE),
        "celebrate": star(19, 43, 8, GOLD) + star(93, 45, 7, JADE) + star(62, 23, 6, GOLD)
            + path("M17 57l-6-4m85 3 6-5m-62-28-3-5m45 9 4-4", "none", ROSE, 2),
        "empty": star(19, 52, 4, JADE) + star(86, 48, 5, GOLD),
    }[pose]
    brush = path("M79 77l16-24", "none", RUBY, 4) + path("M92 57q-1-5 7-11 0 7-4 12z", INK, FUR, 1)
    book = path("M40 82q7-4 14 1 7-5 14-1l-2 11q-6-2-12 1-6-3-12-1z", JADE, INK)
    return svg("".join([
        oval(54, 99, 32, 4, "#73839736"), accent,
        oval(54, 83, 23, 14, INK), oval(54, 83, 16, 11, FUR),
        oval(38, 93, 10, 6, INK), oval(70, 93, 10, 6, INK),
        path(arm_left, "none", INK, 9), path(arm_right, "none", INK, 9),
        face(mood), path(SCARF, RED, RUBY, 1.2),
        brush if pose == "wave" else book if pose == "empty" else "",
        dot(79, 77, 4.4, INK) if pose == "wave" else "",
    ]), "8 15 96 92")


# Stable avatar slugs are saved on-device; keep existing slugs when adding designs.
AVATARS = {
    "ink": ("#f9d9d6", RED, "smile", ""),
    "bamboo": ("#bdebd7", "#227e67", "happy", path("M67 39q12-12 19-2-10 6-19 2m2 1q5-12 13-13-2 8-13 13", "#178169", FUR, 1)),
    "lantern": ("#ffe6af", RUBY, "happy", oval(72, 36, 7, 8, RED) + path("M68 28h8m-8 16h8m-4 0v5", "none", GOLD)),
    "moon": ("#d9d8f9", "#504a9c", "sleepy", path("M65 30a8 8 0 1 0 10 11q-10 1-10-11z", GOLD, INK, 1.3)),
    "peach": ("#ffd9c2", "#b25138", "smile", path("M64 39q-5-9 2-9 3 0 5 3 4-3 7 1 2 6-9 10z", ROSE, RUBY, 1.5) + path("M70 32q0-5 7-6-1 5-7 6z", "#227e67")),
    "cloud": ("#d1eaf9", "#327694", "thinking", path("M63 40q-4-1-2-5 1-2 4-2 1-6 6-5 4 0 5 5 5 0 5 4t-5 4z", FUR, "#327694", 1.6)),
    "scholar": ("#e2e7ed", "#465369", "thinking", path("M34 50h16v8H34zm24 0h16v8H58zm-8 3h8", "none", GOLD, 1.3)),
    "lotus": ("#f4d6ea", "#a43b75", "smile", path("M65 41q-5-1-7-7 5 0 8 3 0-6 4-10 4 4 3 10 4-4 9-3-2 7-10 9z", ROSE, RUBY, 1.5)),
    "tea": ("#daeabf", "#407547", "sleepy", path("M61 34h17q1 9-8 9t-9-9zm17 2h4q0 4-5 4m-6-8q-2-2 0-4", FUR, "#407547", 1.5)),
    "plum": ("#e9d7fa", "#7d479c", "happy", dot(70, 36, 7, "#ad5fb2") + dot(75, 40, 5, "#ad5fb2") + dot(69, 43, 5, "#ad5fb2") + dot(71, 39, 2.6, GOLD)),
    "ocean": ("#c4eef2", "#187487", "smile", path("M61 42q4-12 12-13 7-1 9 6-6-3-8 3 4 1 8 0-8 8-21 4z", "#2ba2ae", FUR, 1.3)),
    "spark": ("#f6dfa9", "#a25a23", "happy", star(73, 36, 9, GOLD) + star(81, 44, 4, RED)),
}


def avatar(palette, scarf, mood, detail):
    return svg(
        dot(54, 54, 35, palette) + star(28, 66, 4, FUR) + star(80, 69, 5, FUR)
        + face(mood) + path(SCARF, scarf) + detail,
        "18 18 72 72",
    )


ICON = [
    (EARS, INK), (SCARF, RUBY), (HEAD, INK),
    ("M54 36c14 0 25 9 25 21 0 11-10 18-25 18s-25-7-25-18c0-12 11-21 25-21z", FUR),
    (PATCHES, INK), (EYES, FUR), (NOSE, INK), (BRUSH, GOLD),
]
MONO = [
    (EARS, "#000000"),
    (HEAD + PATCHES + NOSE, "#000000"),
    (EYES, "#000000"),
    ("M39 78q14 5 27 0l4 5-9 1-4-3q-10 1-18-3z" + BRUSH, "#000000"),
]


def write(file, contents):
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(contents, encoding="utf-8")


def vector(name, layers, mono=False):
    contents = "\n".join(
        f'    <path android:fillColor="{color}" android:pathData="{d}"'
        + (' android:fillType="evenOdd"' if mono else "") + "/>"
        for d, color in layers
    )
    write(RES / f"drawable/{name}.xml", (
        '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
        '    android:width="108dp" android:height="108dp"\n'
        f'    android:viewportWidth="108" android:viewportHeight="108">\n{contents}\n</vector>\n'
    ))


def icon_tile(round_icon):
    tile = dot(54, 54, 39, RED) if round_icon else '<rect x="15" y="15" width="78" height="78" rx="16" fill="' + RED + '"/>'
    return svg(tile + "".join(path(d, c) for d, c in ICON), "15 15 78 78")


def rasterize(source, size, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    cairosvg.svg2png(
        bytestring=source.encode(), output_width=size, output_height=size, write_to=str(target),
    )


def sheet(target):
    artwork = []
    for row, labels in enumerate((
        ("wave", "happy", "thinking", "celebrate", "empty", "launcher"),
        tuple(AVATARS)[:6], tuple(AVATARS)[6:],
    )):
        for col, label in enumerate(labels):
            x, y = 28 + col * 124, 70 + row * 130
            artwork.append(f'<rect x="{x}" y="{y}" width="112" height="116" rx="16" fill="#ffffff"/>')
            name = label if row == 0 else "avatar-" + label
            source = (BRAND / f"{name}.svg").read_text(encoding="utf-8")
            artwork.append(source.replace("<svg ", f'<svg x="{x+14}" y="{y+8}" width="84" height="84" ', 1))
            artwork.append(f'<text x="{x+56}" y="{y+104}" text-anchor="middle" font-size="13">{label.title()}</text>')
    source = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="788" height="468" viewBox="0 0 788 468">'
        '<rect width="788" height="468" fill="#f3efea"/><g font-family="DejaVu Sans" fill="#1d2433">'
        '<text x="30" y="32" font-size="22" font-weight="bold">Chinish · Panda &amp; ink</text>'
        '<text x="30" y="53" font-size="13">Mascot poses / launcher mark / offline avatars</text>'
        + "".join(artwork) + "</g></svg>"
    )
    target.parent.mkdir(parents=True, exist_ok=True)
    cairosvg.svg2png(bytestring=source.encode(), write_to=str(target))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sheet", type=Path, help="Optional contact-sheet PNG location")
    args = parser.parse_args()
    for pose in ("wave", "happy", "thinking", "celebrate", "empty"):
        write(BRAND / f"{pose}.svg", mascot(pose))
    for name, colors in AVATARS.items():
        write(BRAND / f"avatar-{name}.svg", avatar(*colors))
    write(BRAND / "launcher.svg", icon_tile(False))
    vector("chinish_mark", ICON)
    vector("chinish_mark_mono", MONO, mono=True)
    for density, size in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
        for round_icon, name in [(False, "ic_launcher"), (True, "ic_launcher_round")]:
            rasterize(icon_tile(round_icon), size, RES / f"mipmap-{density}/{name}.png")
    if args.sheet:
        sheet(args.sheet)


if __name__ == "__main__":
    main()
