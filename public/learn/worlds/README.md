# Learn world maps — sources & licence

The three map grounds (`map-hsk1.png`, `map-hsk5.png`, `map-hsk79.png`) and
the 13 location markers (`marker-*.png`) are crops of real tilesets, composed
by `compose-maps.py` (arrangement only: base fill, decoration, one serpentine
road). Nothing was drawn, traced or recolored. The only non-tile layers are
CSS colour treatments over the tiles (HSK 5 dusk tint, HSK 7–9 vignette) and
CSS ambient motion (cloud shadows, lantern dots, embers).

## The three packs (all Kenney, all CC0 1.0 — public domain, no attribution required)

| Pack | Page | Zip (verified SHA-256) |
|---|---|---|
| Tiny Town | https://kenney.nl/assets/tiny-town | OpenGameArt mirror `kenney_tiny-town.zip`, `9768692dccff1d706408a5aedd6ca4f6cd1409506cbc84cb2f862919764be977` |
| Tiny Farm | https://kenney.nl/assets/tiny-farm | OpenGameArt mirror `kenney_tiny-farm.zip`, `a06f75f312c27eff15a2288475612e6f6699411be7259d408323cd15a790decc` |
| Tiny Dungeon | https://kenney.nl/assets/tiny-dungeon | OpenGameArt `kenney_tinydungeon.zip`, `c109438ab06f65fd80f9b2686a4cf9c7c11dc64444b47333ec71d602f8bb5fc7` |

Each downloaded zip's SHA-256 was checked against an independently published
value before extraction — all matched exactly. Credit to Kenney (kenney.nl) is
optional under CC0 but good practice.

## What each world uses

- **HSK 1–2 rice fields** (`map-hsk1.png`): Tiny Town grass + dirt road;
  Tiny Farm paddy plots, crops, barn, animals. Markers: blue house, tilled
  field, well, castle gate, red barn (boss).
- **HSK 3–5 dusk city** (`map-hsk5.png`): same Town grass ground (the dusk
  identity is the indigo CSS tint + lantern dots + city props, not the
  ground tiles); stone walls, signpost, well, fences. Markers: sign, sacks,
  red house, castle gate, blue house (boss).
- **HSK 6, 7–9 hell** (`map-hsk79.png`): Tiny Dungeon dark dirt + tan road;
  skulls, tombstones, torches, chests. **No lava river** — no verified lava
  tile exists in these packs, so hell is dark ground + tan road + torches +
  CSS embers. Markers: skull, red torch, dark doorway, portcullis, red
  monster (boss).

## Not used

The itch.io "Rice Village" pack series — its licence was never verified, so
it was not downloaded or used. The mascot is Chinish's own brand asset
(`public/brand/chinish/`), not third-party art.

Full per-world tile list: `~/workspace/chinish-learn-game-shots/assets-v3/SOURCES.md`.
