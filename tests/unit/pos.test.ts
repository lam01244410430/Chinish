import { describe, expect, it } from "vitest";
import { browseTypeForPos, normalizeWordPos } from "@/lib/pos";

describe("word POS normalization", () => {
  it("normalizes known codes and lowercases unknown values", () => {
    expect(normalizeWordPos("V")).toBe("verb");
    expect(normalizeWordPos("M")).toBe("measure word");
    expect(normalizeWordPos("CUSTOM POS")).toBe("custom pos");
    expect(normalizeWordPos("AUX")).toBe("particle");
    expect(normalizeWordPos("INTJ")).toBe("interjection");
    expect(normalizeWordPos("PHONETIC")).toBe("onomatopoeia");
    expect(normalizeWordPos("PREFIX")).toBe("prefix");
    expect(normalizeWordPos("SUFFIX")).toBe("suffix");
  });

  it("maps measure words and classifiers to the same browse type", () => {
    expect(browseTypeForPos("M")).toBe("classifier");
    expect(browseTypeForPos("measure word")).toBe("classifier");
    expect(browseTypeForPos("CL")).toBe("classifier");
    expect(browseTypeForPos("N")).toBeNull();
  });
});
