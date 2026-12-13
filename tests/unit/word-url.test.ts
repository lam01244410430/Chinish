import { describe, expect, it } from "vitest";
import { wordHref } from "@/lib/word-url";

describe("wordHref", () => {
  it("puts the hanzi in the URL, not an id", () => {
    expect(wordHref("三思")).toBe(`/dictionary/${encodeURIComponent("三思")}`);
  });
  it("adds the reading only when disambiguating", () => {
    expect(wordHref("好", "hao4")).toBe(`/dictionary/${encodeURIComponent("好")}?p=hao4`);
  });
  it("keeps t even when traditional equals simplified, and preserves pinyin case", () => {
    expect(wordHref("后", "hou4", "后")).toBe(`/dictionary/${encodeURIComponent("后")}?p=hou4&t=${encodeURIComponent("后")}`);
    expect(wordHref("阮", "Ruan3", "阮")).toBe(`/dictionary/${encodeURIComponent("阮")}?p=Ruan3&t=${encodeURIComponent("阮")}`);
  });
});
