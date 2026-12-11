/** Learn world maps — mockup v3 (Lam approved 2026-12-12, "Chốt mockup v3, cho code").
 *
 * One world per HSK level band, rendered as a top-down map panel whose ground
 * is a real Kenney CC0 tile map bundled locally under `public/learn/worlds/`
 * (Tiny Town / Tiny Farm / Tiny Dungeon — see `public/learn/worlds/README.md`).
 * Nothing here is hand-drawn art; the only non-tile layers are CSS colour
 * treatments (dusk tint, hell vignette) and CSS ambient motion.
 *
 * Level → world mapping (task brief; v3 mockups cover HSK 1 / 5 / 7–9 only):
 * - HSK 1–2: rice fields (map-hsk1). HSK 2 is playable, same map as HSK 1.
 * - HSK 3–5: dusk city (map-hsk5). HSK 3/4 are locked/teaser-only, HSK 5 is
 *   the mockup world; HSK 5 content itself is not built yet.
 * - HSK 6, 7–9: hell (map-hsk79). HSK 6 is locked/teaser-only.
 * Mascot poses reuse the real brand assets only (wave / happy / thinking) —
 * no brave/determined pose exists, so none is invented.
 */

export type LearnWorldId = "rice" | "dusk" | "hell";

type LearnKey = "worldRice" | "worldDusk" | "worldHell";
type BossKey = "bossRice" | "bossDusk" | "bossHell";
type BubbleKey = "bubbleRice" | "bubbleDusk" | "bubbleHell";
type PlaceKey =
  | "placeRice1" | "placeRice2" | "placeRice3" | "placeRice4" | "placeRice5"
  | "placeDusk1" | "placeDusk2" | "placeDusk3" | "placeDusk4" | "placeDusk5"
  | "placeHell1" | "placeHell2" | "placeHell3" | "placeHell4" | "placeHell5";

export interface LearnWorld {
  id: LearnWorldId;
  /** Composed Kenney CC0 tile map, bundled locally. */
  map: string;
  /** Brand mascot pose standing at the current lesson. */
  mascot: string;
  /** Message keys under the "learn" namespace. */
  nameKey: LearnKey;
  bossKey: BossKey;
  bubbleKey: BubbleKey;
  placeKeys: [PlaceKey, PlaceKey, PlaceKey, PlaceKey, PlaceKey];
  /** Marker sprites (crops of the same Kenney packs), one per road slot. */
  markerFiles: [string, string, string, string, string];
}

export const LEARN_WORLDS: Record<LearnWorldId, LearnWorld> = {
  rice: {
    id: "rice",
    map: "/learn/worlds/map-hsk1.png",
    mascot: "/brand/chinish/wave.svg",
    nameKey: "worldRice",
    bossKey: "bossRice",
    bubbleKey: "bubbleRice",
    placeKeys: ["placeRice1", "placeRice2", "placeRice3", "placeRice4", "placeRice5"],
    markerFiles: [
      "marker-house-blue.png",
      "marker-field.png",
      "marker-well.png",
      "marker-gate.png",
      "marker-barn.png",
    ],
  },
  dusk: {
    id: "dusk",
    map: "/learn/worlds/map-hsk5.png",
    mascot: "/brand/chinish/happy.svg",
    nameKey: "worldDusk",
    bossKey: "bossDusk",
    bubbleKey: "bubbleDusk",
    placeKeys: ["placeDusk1", "placeDusk2", "placeDusk3", "placeDusk4", "placeDusk5"],
    markerFiles: [
      "marker-sign.png",
      "marker-crates.png",
      "marker-house-red.png",
      "marker-gate.png",
      "marker-house-blue.png",
    ],
  },
  hell: {
    id: "hell",
    map: "/learn/worlds/map-hsk79.png",
    mascot: "/brand/chinish/thinking.svg",
    nameKey: "worldHell",
    bossKey: "bossHell",
    bubbleKey: "bubbleHell",
    placeKeys: ["placeHell1", "placeHell2", "placeHell3", "placeHell4", "placeHell5"],
    markerFiles: [
      "marker-skull.png",
      "marker-torch.png",
      "marker-cave.png",
      "marker-portcullis.png",
      "marker-monster.png",
    ],
  },
};

/**
 * One continuous serpentine dirt road in strict lesson order, in percent of
 * the map panel (the mockup's 900×560 grid: Bài 1 (153,88), Bài 2 (763,88),
 * Bài 3 (763,280), Bài 4 (153,280), Bài 5 boss (458,472)).
 * Top band left→right, right column down, middle band right→left, left column
 * down, bottom band to the boss at bottom-centre.
 */
export const MAP_WAYPOINTS = [
  { x: 17, y: 15.7 },
  { x: 84.8, y: 15.7 },
  { x: 84.8, y: 50 },
  { x: 17, y: 50 },
  { x: 50.9, y: 84.3 },
] as const;

/** Direction chevrons on the road segments, in percent; rot is degrees. */
export const ROAD_CHEVRONS = [
  { x: 50.9, y: 15.7, rot: 0 },
  { x: 84.8, y: 32.9, rot: 90 },
  { x: 50.9, y: 50, rot: 180 },
  { x: 17, y: 67.1, rot: 90 },
] as const;

export function worldForLevel(level: number): LearnWorld {
  if (level <= 2) return LEARN_WORLDS.rice;
  if (level <= 5) return LEARN_WORLDS.dusk;
  return LEARN_WORLDS.hell;
}

export function markerSrc(world: LearnWorld, slot: number): string {
  return `/learn/worlds/${world.markerFiles[slot % world.markerFiles.length]!}`;
}
