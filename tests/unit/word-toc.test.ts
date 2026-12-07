import { describe, expect, it } from "vitest";
import { buildWordTocEntries, wordTocHref } from "@/lib/word-toc";

describe("word detail table of contents", () => {
  it("places vocabulary before POS entries and the remaining sections", () => {
    const entries = buildWordTocEntries(
      "Từ vựng",
      [{ key: "pos-verb", targetId: "pos-verb", label: "Động từ" }],
      [{ key: "examples", targetId: "examples", label: "Ví dụ" }],
    );

    expect(entries.map(({ key }) => key)).toEqual(["vocabulary", "pos-verb", "examples"]);
  });

  it("uses unique hashes for entries sharing a heading target", () => {
    const entries = buildWordTocEntries(
      "Từ vựng",
      [
        { key: "pos-verb", targetId: "pos-verb", label: "Động từ" },
        { key: "pos-noun", targetId: "pos-verb", label: "Danh từ" },
      ],
      [],
    );

    expect(entries.map((entry) => wordTocHref(entry, entries))).toEqual([
      "#vocabulary",
      "#pos-verb",
      "#pos-noun",
    ]);
  });
});
