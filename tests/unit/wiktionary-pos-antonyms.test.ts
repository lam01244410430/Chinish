import { describe, expect, it } from "vitest";
import { planImport, type DictionaryWordRow } from "../../scripts/import-wiktionary-pos-antonyms";

const words: DictionaryWordRow[] = [
  { id: "tangshui", simplified: "糖水", traditional: "糖水", pinyinNumbered: "tang2 shui3", pos: [] },
  { id: "da", simplified: "大", traditional: "大", pinyinNumbered: "da4", pos: ["Adj"] },
  { id: "xiao", simplified: "小", traditional: "小", pinyinNumbered: "xiao3", pos: ["Adj", "Prefix"] },
];

describe("Wiktionary POS/antonym import plan", () => {
  it("fills POS only where empty and never overwrites existing POS", () => {
    const plan = planImport(
      [
        { key: "糖水|糖水[tang2 shui3]", pos: ["noun"] },
        { key: "大|大[da4]", pos: ["adjective"] },
      ],
      words,
    );
    expect(plan.posFills).toEqual([{ id: "tangshui", pos: ["noun"] }]);
    expect(plan.stats.wordsGainingPos).toBe(1);
    expect(plan.stats.wordsPosAlreadyPresent).toBe(1);
  });

  it("creates antonym relations in both directions without duplicates", () => {
    const plan = planImport(
      [
        { key: "大|大[da4]", antonyms: ["小|小[xiao3]"] },
        { key: "小|小[xiao3]", antonyms: ["大|大[da4]", "小|小[xiao3]"] },
      ],
      words,
    );
    expect(plan.antonymRelations.map((r) => `${r.wordId}->${r.relatedWordId}`).sort())
      .toEqual(["da->xiao", "xiao->da"]);
    expect(plan.stats.antonymPairs).toBe(1);
  });

  it("counts unmatched derived entries and antonym targets", () => {
    const plan = planImport(
      [
        { key: "不存在|不存在[bu4 cun2 zai4]", pos: ["noun"] },
        { key: "大|大[da4]", antonyms: ["不存在|不存在[bu4 cun2 zai4]"] },
      ],
      words,
    );
    expect(plan.stats.entriesMatched).toBe(1);
    expect(plan.stats.entriesUnmatched).toBe(1);
    expect(plan.stats.antonymTargetsUnmatched).toBe(1);
    expect(plan.antonymRelations).toEqual([]);
  });
});
