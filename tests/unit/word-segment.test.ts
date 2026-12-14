import { describe, expect, it } from "vitest";
import { chooseWordCandidate, primaryWordCandidate, type WordCandidate } from "@/lib/word-segment";

const w = (id: string, simplified: string, traditional: string, pinyinNumbered: string, hskLevel: number | null = null): WordCandidate =>
  ({ id, simplified, traditional, pinyinNumbered, hskLevel });

// Pre-ordered primary-first (HSK asc nulls last, then id), as the server query returns them.
const hou = [w("after", "后", "後", "hou4", 1), w("empress", "后", "后", "hou4", 3), w("surname-hou", "后", "后", "Hou4")];
const mian = [w("face", "面", "面", "mian4", 1), w("noodle", "面", "麵", "mian4", 2)];
const gan = [w("dry", "干", "乾", "gan1", 2), w("do", "干", "幹", "gan4", 1), w("qian", "乾", "乾", "qian2")];
const hao = [w("good", "好", "好", "hao3", 1), w("like", "好", "好", "hao4", 1)];
const ruan = [w("surname-ruan", "阮", "阮", "Ruan3"), w("instrument", "阮", "阮", "ruan3")];

describe("chooseWordCandidate", () => {
  it("bare simplified names the primary entry of that spelling", () => {
    expect(chooseWordCandidate(hao, "好")?.id).toBe("good");
    expect(chooseWordCandidate(hou, "后")?.id).toBe("after");
  });

  it("bare traditional names that entry, never the simplified homograph", () => {
    expect(chooseWordCandidate(mian, "麵")?.id).toBe("noodle");
    expect(chooseWordCandidate(hou, "後")?.id).toBe("after");
    expect(chooseWordCandidate(gan, "乾")?.id).toBe("qian");
  });

  it("p+t together pick the specific entry, both t values of 后 included", () => {
    expect(chooseWordCandidate(hou, "后", "hou4", "后")?.id).toBe("empress");
    expect(chooseWordCandidate(hou, "后", "hou4", "後")?.id).toBe("after");
    expect(chooseWordCandidate(mian, "面", "mian4", "麵")?.id).toBe("noodle");
    expect(chooseWordCandidate(hao, "好", "hao4", "好")?.id).toBe("like");
  });

  it("pinyin case separates surname from common word", () => {
    expect(chooseWordCandidate(ruan, "阮", "Ruan3", "阮")?.id).toBe("surname-ruan");
    expect(chooseWordCandidate(ruan, "阮", "ruan3", "阮")?.id).toBe("instrument");
    expect(chooseWordCandidate(hou, "后", "Hou4", "后")?.id).toBe("surname-hou");
  });

  it("invalid or ambiguous p/t names nothing (404, no silent fallback)", () => {
    expect(chooseWordCandidate(hao, "好", "hao2", "好")).toBeNull();
    expect(chooseWordCandidate(hao, "好", "hao3", "號")).toBeNull();
    expect(chooseWordCandidate(hou, "后", "hou4")).toBeNull();
    expect(chooseWordCandidate(mian, "面", "mian4")).toBeNull();
    expect(chooseWordCandidate(ruan, "阮", "RUAN3", "阮")).toBeNull();
  });

  it("reading spacing is ignored (APK numbered has no spaces)", () => {
    const study = [w("study", "学习", "學習", "xue2 xi2", 1)];
    expect(chooseWordCandidate(study, "学习", "xue2xi2", "學習")?.id).toBe("study");
  });

  it("legacy id picks that entry and validates p/t against it", () => {
    expect(chooseWordCandidate(hou, "after", undefined, undefined, "after")?.id).toBe("after");
    expect(chooseWordCandidate(hou, "after", "hou4", "後", "after")?.id).toBe("after");
    expect(chooseWordCandidate(hou, "after", "hou4", "后", "after")).toBeNull();
  });
});

describe("primaryWordCandidate", () => {
  it("primary is computed over the chosen simplified spelling only", () => {
    const noodle = chooseWordCandidate(mian, "麵")!;
    expect(primaryWordCandidate(mian, noodle).id).toBe("face");
    const after = chooseWordCandidate(hou, "後")!;
    expect(primaryWordCandidate(hou, after).id).toBe("after");
    const qian = chooseWordCandidate(gan, "乾")!;
    expect(primaryWordCandidate(gan, qian).id).toBe("qian");
  });
});
