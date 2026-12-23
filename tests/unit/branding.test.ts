import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("site branding metadata", () => {
  it("declares the existing launcher SVG as the browser icon", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toContain('url: "/brand/chinish/launcher.svg"');
    expect(existsSync("public/brand/chinish/launcher.svg")).toBe(true);
  });
});
