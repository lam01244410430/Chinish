import { describe, expect, it } from "vitest";
import { normalizeWordPos } from "@/lib/pos";

describe("word POS normalization", () => {
  it("normalizes known codes and lowercases unknown values", () => {
    expect(normalizeWordPos("V")).toBe("verb");
    expect(normalizeWordPos("M")).toBe("measure word");
    expect(normalizeWordPos("CUSTOM POS")).toBe("custom pos");
  });
});
