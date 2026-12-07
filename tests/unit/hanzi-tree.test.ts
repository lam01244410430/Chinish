import { describe, expect, it } from "vitest";
import treeData from "@/data/hanzi-tree.json";
import { hanVietCharReading } from "@/lib/hanviet";
import { hanziRadical, hanziTree, hanziWordTree, type HanziTreeNode } from "@/server/hanzi-tree";
import overrides from "../../data/hanzi-tree-overrides.json";

function containsQuestion(node: HanziTreeNode | null): boolean {
  return node?.char === "?" || Boolean(node?.children?.some(containsQuestion));
}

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

  it("builds one word root with recursively decomposed character children", () => {
    const tree = hanziWordTree("学习");
    expect(tree?.char).toBe("学习");
    expect(tree?.children?.map(({ char }) => char)).toEqual(["学", "习"]);
    expect(tree?.children?.[0]).toMatchObject({
      hanViet: "học",
      children: [{ op: "⿱" }, { char: "子", isRadical: true }],
    });
    expect(tree?.children?.[0]?.children?.[0]?.children?.map(({ char }) => char)).toEqual(["⺍", "冖"]);
    expect(tree?.children?.[1]).toMatchObject({ hanViet: "tập", atomic: true });
    expect(tree?.children?.[1]?.children).toBeUndefined();
  });

  it("does not add a duplicate word node for a single character", () => {
    const tree = hanziWordTree("经");
    expect(tree?.char).toBe("经");
    expect(tree?.children?.map(({ char }) => char)).toEqual(["纟", "圣"]);
  });

  it("uses the hand-authored decomposition for 经", () => {
    expect(hanziTree("经")?.children?.map(({ char }) => char)).toEqual(["纟", "圣"]);
  });

  it("marks 年 as an atomic character", () => {
    expect(hanziTree("年")).toMatchObject({ char: "年", atomic: true });
    expect(hanziTree("年")?.children).toBeUndefined();
  });

  it("uses each missing HSK character as its own radical", () => {
    for (const char of [..."一乙人入八刁厂又士女寸已弓心戈手母氏牙牛瓦矛而身鸟"]) {
      expect(hanziTree(char)).toMatchObject({ char, atomic: true });
      expect(hanziTree(char)?.children).toBeUndefined();
      expect(hanziRadical(char)?.char).toBe(char);
    }
  });

  it("contains no unresolved question marks in the generated trees", () => {
    expect(Object.keys(overrides)).toHaveLength(198);
    const characters = new Set([...Object.keys(treeData), ...Object.keys(overrides)]);
    const unresolved = [...characters].filter((char) => containsQuestion(hanziTree(char)));
    expect(unresolved).toEqual([]);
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
