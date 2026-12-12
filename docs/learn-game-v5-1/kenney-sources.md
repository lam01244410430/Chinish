# v3 asset sources — every pixel on the maps is a ready-made asset

Lam's binding constraint (2026-12-11 23:52): "không tự vẽ, tìm những nguồn
có sẵn" — no hand-drawn art. All three map backgrounds and all 13 location
markers are crops of real tilesets, composed by `compose-maps.py` (arrangement
only: base fill, decoration, one serpentine road). Nothing was drawn, traced
or recolored. The only non-tile layers are CSS colour treatments over the
tiles (HSK 5 dusk tint, HSK 7–9 vignette) and CSS ambient motion
(cloud shadows, lantern dots, embers) — no drawn scenery.

## The three packs (all Kenney, all CC0)

| Pack | Page | Licence | Zip (verified) | SHA-256 | Size |
|---|---|---|---|---|---|
| Tiny Town | https://kenney.nl/assets/tiny-town | CC0 1.0 (`License.txt` in pack: CC0 1.1, 2023-01-11) | https://opengameart.org/sites/default/files/kenney_tiny-town.zip (OpenGameArt mirror of the Kenney download) | `9768692dccff1d706408a5aedd6ca4f6cd1409506cbc84cb2f862919764be977` | 182,243 bytes |
| Tiny Farm | https://kenney.nl/assets/tiny-farm | CC0 1.0 (`License.txt`: CC0 1.0, 2026-07-01) | https://opengameart.org/sites/default/files/kenney_tiny-farm.zip (OpenGameArt mirror) | `a06f75f312c27eff15a2288475612e6f6699411be7259d408323cd15a790decc` | 191,128 bytes |
| Tiny Dungeon | https://kenney.nl/assets/tiny-dungeon | CC0 1.0 (`License.txt`: CC0 1.0, 2022-07-05) | https://opengameart.org/content/tiny-dungeon — file `kenney_tinydungeon.zip` | `c109438ab06f65fd80f9b2686a4cf9c7c11dc64444b47333ec71d602f8bb5fc7` | 98,530 bytes |

- **CC0 = public domain dedication**: free to use in personal, educational and
  commercial projects, no attribution required (crediting "Kenney.nl" is
  optional; the packs' own `License.txt` says so). No attribution is owed, but
  if the maps ship, crediting Kenney is good practice.
- **Hash verification:** each downloaded zip's SHA-256 was checked against an
  independently published value (two sources for Tiny Town, one for Tiny Farm,
  one for Tiny Dungeon) before extraction — all matched exactly.
- **Download note:** direct `kenney.nl` media URLs are bot-blocked (403 / JS
  challenge) from this machine; the OpenGameArt mirrors above were used
  instead and hash-verified. The zips + extracted packs live in `src/`
  (`tiny-town/`, `tiny-farm/`, `tiny-dungeon/`, 141/141/142 files each).
- **Not used:** the itch.io "Rice Village" pack series — its licence was never
  verified (only listed in search results), so it was not downloaded or used.
  CraftPix free tilesets were not used either (licence terms per pack would
  need checking; Kenney CC0 already covers all three worlds).

## What each world uses (tile indices are `row*12+col` on the packed sheet)

Map grid: 56×35 tiles of 16px → 896×560 px, exported at 2× (1792×1120,
NEAREST). One serpentine dirt road, 3 tiles wide, in strict lesson order:
top band (rows 4–6) → right column (cols 46–48) → middle band (rows 16–18)
→ left column (cols 8–10) → bottom band (rows 28–30). Waypoints (tile
centres): Bài 1 (9,5), Bài 2 (47,5), Bài 3 (47,17), Bài 4 (9,17),
Bài 5 boss (28,29).

- **HSK 1 Đồng lúa** (`map-hsk1.png`): Tiny Town grass (tile 0) + sparse
  flowers (1, 2); road = town dirt tiles 13/25/37 (horizontal) and 24/25/26
  (vertical); paddy plots = Tiny Farm tilled strips (48–51 / 60–63) with crop
  accents (corn 32, tomato 44, cabbage 56, wheat 66); trees = Town multi-tile
  trees (cols 3–8, rows 0–2) + Farm pines (3/15/27); animals = Farm sheep 120,
  cow 121, chicken 122; fences (Town 80–82), well (Town 104).
  Markers: Nhà gấu = Town blue house (cols 0–3, rows 4–7); Ruộng lúa = Farm
  tilled field (cols 0–3, rows 4–5); Giếng làng = Town well (tile 104);
  Cổng làng = Town castle gate (cols 3–6, rows 9–10); Kho thóc (boss) = Farm
  red barn (cols 6–8, rows 7–10).
- **HSK 5 Thành cổ lúc hoàng hôn** (`map-hsk5.png`): same Town grass ground
  as HSK 1 (on a dirt base the road's grass fringe read as bright green tape,
  so the ground is shared; the dusk identity comes from the indigo CSS tint
  overlay + city props, not the ground tiles); stone wall blocks (Town cols
  0–2, rows 8–10), fences, signpost (83), well (104), hay (93), beehive (94),
  gravel accents (43), lantern dots (CSS).
  Markers: Quảng trường = Town sign (83); Chợ đêm = Farm sacks (cols 9–10,
  rows 0–1); Nhà mái ngói = Town red house (cols 4–7, rows 4–7);
  Cổng thành = Town castle gate; Hoàng cung (boss) = Town blue house.
- **HSK 7–9 Địa ngục** (`map-hsk79.png`): Tiny Dungeon dark dirt (tile 0) +
  pebble sprinkles (24, 25); road = Dungeon tan floor (48–53); skull wall
  segments (19–20), tombstones (64, 65), torches (125–127), chests (89, 90),
  ghost (121), slime (108), bat (120), red shield (29); hell vignette (CSS);
  **no lava river** — no verified lava tile exists in these packs (Dungeon
  tiles 9–11 are wall tops with an orange band, not a lava flow), so the hell
  mood is dark ground + tan road + torches + embers (CSS), not a drawn river.
  Markers: Bãi xương = Dungeon skull (123); Bàn thờ lửa = Dungeon red torch
  (127 — the orange torch 125 read too dark at 46px, switched to red);
  Hang tối = Dungeon dark doorway (cols 9–10, rows 1–2);
  Cổng dung nham = Dungeon portcullis (cols 9–11, rows 5–7);
  Cổng quỷ (boss) = Dungeon red monster (110).

## Mascot (not third-party)

The red-scarf panda is Chinish's own brand asset (`public/brand/chinish/` on
main, PR #28) — `wave.svg` (HSK 1), `happy.svg` (HSK 5), `thinking.svg`
(HSK 7–9). Copied to `brand/chinish/` in this folder, as in v1/v2.

## Reproducing the maps

`python3 compose-maps.py` (needs Pillow) re-exports `map-*.png` and
`marker-*.png` from `src/` — same seeds, same output. The packed sheets are
tightly packed 16px tiles (stride 16, index = row*12+col); the individual
`Tiles/tile_NNNN.png` files match the packed sheet at that stride (verified
for tiles 0, 1, 12, 13).
