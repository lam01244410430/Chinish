import { describe, expect, it } from "vitest";
import { wordHref } from "@/lib/word-url";

describe("wordHref", () => {
  it("puts the hanzi in the URL, not an id", () => {
    expect(wordHref("三思")).toBe(`/dictionary/${encodeURIComponent("三思")}`);
  });
  it("adds the reading only when disambiguating", () => {
    expect(wordHref("好", "hao4")).toBe(`/dictionary/${encodeURIComponent("好")}?p=hao4`);
  });
});
