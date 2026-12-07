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

  it("skips non-Han code points and keeps one remaining Han character as the root", () => {
    const idiom = hanziWordTree("一分耕耘，一分收获");
    expect(idiom?.char).toBe("一分耕耘，一分收获");
    expect(idiom?.children?.map(({ char }) => char)).toEqual([...`一分耕耘一分收获`]);
    expect(idiom?.children?.every(({ char }) => /\p{Script=Han}/u.test(char))).toBe(true);

    const oneCharacter = hanziWordTree("A经，");
    expect(oneCharacter?.char).toBe("经");
    expect(oneCharacter?.children?.map(({ char }) => char)).toEqual(["纟", "𢀖"]);
  });

  it("does not add a duplicate word node for a single character", () => {
    const tree = hanziWordTree("经");
    expect(tree?.char).toBe("经");
    expect(tree?.children?.map(({ char }) => char)).toEqual(["纟", "𢀖"]);
  });

  it("uses the hand-authored decomposition for 经", () => {
    expect(hanziTree("经")?.children?.map(({ char }) => char)).toEqual(["纟", "𢀖"]);
    expect(hanziTree("经")?.children?.[1]).toMatchObject({ char: "𢀖", hasTreeEntry: false });
    expect(hanziTree("泽")?.children?.[1]).toMatchObject({ char: "𠬤", hasTreeEntry: false });
    expect(hanziTree("𢀖")).toBeNull();
    expect(hanziTree("𠬤")).toBeNull();
  });

  it("uses the reviewed IDS components and atomic entries", () => {
    const decompositions = {
      "劲": ["𢀖", "力"],
      "茎": ["艹", "𢀖"],
      "颈": ["𢀖", "页"],
      "泽": ["氵", "𠬤"],
      "绎": ["纟", "𠬤"],
      "译": ["讠", "𠬤"],
      "择": ["扌", "𠬤"],
      "释": ["釆", "𠬤"],
      "探": ["扌", "罙"],
      "惠": ["叀", "心"],
    };
    for (const [char, children] of Object.entries(decompositions)) {
      expect(hanziTree(char)?.children?.map(({ char: child }) => child)).toEqual(children);
    }
    expect(hanziTree("向")).toMatchObject({
      op: "⿱",
      children: [{ char: "丿" }, { op: "⿵", children: [{ char: "冂" }, { char: "口" }] }],
    });
    for (const char of ["以", "伞", "击", "后", "声", "斗", "页", "丝"]) {
      expect(hanziTree(char)).toMatchObject({ char, atomic: true });
      expect(hanziTree(char)?.children).toBeUndefined();
    }
  });

  it("marks 年 as an atomic character", () => {
    expect(hanziTree("年")).toMatchObject({ char: "年", atomic: true });
    expect(hanziTree("年")?.children).toBeUndefined();
  });

  it("keeps partial unknown decompositions atomic with their source radical", () => {
    expect(hanziTree("姊")).toMatchObject({ char: "姊", atomic: true });
    expect(hanziTree("姊")?.children).toBeUndefined();
    expect(hanziRadical("姊")?.char).toBe("女");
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
