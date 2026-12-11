import { describe, expect, it } from "vitest";
import { LEARN_WORLDS, MAP_WAYPOINTS, ROAD_CHEVRONS, markerSrc, worldForLevel } from "@/lib/learn-worlds";

describe("learn worlds", () => {
  it("maps levels to worlds: rice 1-2, dusk 3-5, hell 6-7", () => {
    expect(worldForLevel(1).id).toBe("rice");
    expect(worldForLevel(2).id).toBe("rice");
    expect(worldForLevel(3).id).toBe("dusk");
    expect(worldForLevel(4).id).toBe("dusk");
    expect(worldForLevel(5).id).toBe("dusk");
    expect(worldForLevel(6).id).toBe("hell");
    expect(worldForLevel(7).id).toBe("hell");
  });

  it("serpentine road visits waypoints in strict lesson order", () => {
    const [a, b, c, d, e] = MAP_WAYPOINTS;
    expect(MAP_WAYPOINTS).toHaveLength(5);
    // Top band left -> right.
    expect(a!.y).toBe(b!.y);
    expect(a!.x).toBeLessThan(b!.x);
    // Right column down.
    expect(c!.x).toBe(b!.x);
    expect(c!.y).toBeGreaterThan(b!.y);
    // Middle band right -> left.
    expect(d!.y).toBe(c!.y);
    expect(d!.x).toBeLessThan(c!.x);
    // Left column down, bottom band to the boss at bottom-centre.
    expect(e!.y).toBeGreaterThan(d!.y);
    expect(e!.x).toBeGreaterThan(d!.x);
    expect(e!.x).toBeLessThan(c!.x);
  });

  it("has one direction chevron per road segment", () => {
    expect(ROAD_CHEVRONS).toHaveLength(4);
    expect(ROAD_CHEVRONS.map((c) => c.rot)).toEqual([0, 90, 180, 90]);
  });

  it("has one marker per road slot per world, bundled locally", () => {
    for (const world of Object.values(LEARN_WORLDS)) {
      expect(world.markerFiles).toHaveLength(5);
      for (let slot = 0; slot < 5; slot++) {
        const src = markerSrc(world, slot);
        expect(src.startsWith("/learn/worlds/marker-")).toBe(true);
        expect(src.endsWith(".png")).toBe(true);
      }
      expect(world.map.startsWith("/learn/worlds/map-")).toBe(true);
      expect(world.placeKeys).toHaveLength(5);
    }
  });

  it("reuses only real brand mascot poses", () => {
    expect(LEARN_WORLDS.rice.mascot).toBe("/brand/chinish/wave.svg");
    expect(LEARN_WORLDS.dusk.mascot).toBe("/brand/chinish/happy.svg");
    expect(LEARN_WORLDS.hell.mascot).toBe("/brand/chinish/thinking.svg");
  });
});
