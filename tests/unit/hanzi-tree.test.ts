import { describe, expect, it } from "vitest";
import { hanVietCharReading } from "@/lib/hanviet";
import { hanziRadical, hanziTree } from "@/server/hanzi-tree";

describe("hanziTree", () => {
  it("parses the nested decomposition for 学 and marks 子 as its radical", () => {
    const tree = hanziTree("学");
    expect(tree?.op).toBe("⿱");
    expect(tree?.children?.[0]).toMatchObject({
      op: "⿱",
      children: [{ char: "⺍" }, { char: "冖" }],
    });
    expect(tree?.children?.[1]).toMatchObject({ char: "子", isRadical: true });
    expect(hanziRadical("学")).toEqual({ char: "子", hanViet: "tử" });
  });

  it("turns unknown IDS placeholders into question-mark leaves", () => {
    const tree = hanziTree("习");
    expect(tree?.children?.[0]).toMatchObject({ char: "?" });
  });

  it("caps recursive component expansion", () => {
    expect(hanziTree("日")?.children?.[0]?.op).toBe("⿱");
    expect(hanziTree("日", 1)?.children?.[0]?.children).toBeUndefined();
  });

  it("returns null for characters without a decomposition", () => {
    expect(hanziTree("🦊")).toBeNull();
  });

  it("returns only unambiguous character readings", () => {
    expect(hanVietCharReading("子")).toBe("tử");
    expect(hanVietCharReading("仿")).toBeNull();
  });
});
