export type LearnWorldParticle = "leaf" | "lantern" | "paper" | "neon" | "ink" | "ember";

export type LearnWorld = {
  strip?: string;
  particle: LearnWorldParticle;
};

/** Visual structure for each HSK world. Localized copy stays in messages/*.json. */
export const LEARN_WORLDS: Record<number, LearnWorld> = {
  1: { strip: "hsk1-growing-open", particle: "leaf" },
  2: { strip: "hsk1-golden-open", particle: "lantern" },
  3: { particle: "paper" },
  4: { strip: "hsk5-open", particle: "neon" },
  5: { strip: "hsk5-open", particle: "lantern" },
  6: { particle: "ink" },
  7: { strip: "hsk79-open", particle: "ember" },
};

export function getLearnWorld(level: number): LearnWorld {
  return LEARN_WORLDS[level] ?? LEARN_WORLDS[1]!;
}

export const LEARN_PARTICLES = Array.from({ length: 18 }, (_, index) => ({
  x: (index * 37 + 11) % 100,
  y: (index * 53 + 17) % 100,
  size: 4 + ((index * 7) % 9),
  delay: -((index * 1.37) % 12),
  duration: 9 + (index % 5) * 2,
}));
