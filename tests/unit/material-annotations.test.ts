import { describe, expect, it } from "vitest";
import { strokeHitBySegment, type Stroke } from "@/lib/material-annotations";

function stroke(points: number[]): Stroke {
  return {
    id: "geometry-stroke-1",
    tool: "pen",
    color: "#111827",
    width: 0.003,
    points,
  };
}

describe("stroke eraser geometry", () => {
  it("hits a stroke crossed between two far swipe endpoints", () => {
    expect(strokeHitBySegment(stroke([0.5, 0.4, 0.5, 0.6]), 0.1, 0.5, 0.9, 0.5)).toBe(true);
  });

  it("does not hit a parallel stroke 0.05 away", () => {
    expect(strokeHitBySegment(stroke([0.2, 0.5, 0.8, 0.5]), 0.1, 0.55, 0.9, 0.55)).toBe(false);
  });

  it("hits a stroke near a single eraser point", () => {
    expect(strokeHitBySegment(stroke([0.2, 0.5, 0.8, 0.5]), 0.4, 0.51, 0.4, 0.51)).toBe(true);
  });
});
