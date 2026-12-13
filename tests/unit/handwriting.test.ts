import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  recognizeHandwriting,
  recognizeHandwritingGroups,
  segmentHandwritingStrokes,
  type HandwritingTemplates,
  type InkPoint,
} from "@/lib/handwriting-recognition";

const templates = JSON.parse(
  readFileSync(new URL("../../public/dictionary/handwriting-templates.json", import.meta.url), "utf8"),
) as HandwritingTemplates;

// Sample points decoded from the templates themselves (64x64 box), so each
// set matches its character near-perfectly. 好 is shifted +100 in x so the
// two characters are clearly separated, as when Lam writes them apart.
const NI: InkPoint[][] = [
  [[19, 2], [20, 11], [14, 20], [7, 29], [0, 36]],
  [[16, 21], [17, 31], [16, 42], [15, 52], [15, 62]],
  [[38, 0], [40, 8], [36, 16], [32, 24], [26, 31]],
  [[35, 23], [43, 21], [52, 19], [58, 22], [53, 29]],
  [[40, 29], [44, 39], [44, 50], [43, 61], [33, 58]],
  [[30, 40], [29, 44], [28, 47], [27, 50], [26, 53]],
  [[52, 40], [56, 42], [59, 45], [62, 49], [63, 53]],
];
const HAO_RAW: InkPoint[][] = [
  [[16, 5], [17, 18], [13, 31], [16, 42], [26, 51]],
  [[23, 22], [24, 31], [21, 40], [14, 49], [5, 54]],
  [[0, 29], [5, 30], [11, 28], [17, 27], [22, 25]],
  [[30, 15], [38, 14], [46, 12], [47, 17], [42, 23]],
  [[39, 23], [44, 33], [46, 44], [44, 55], [34, 55]],
  [[27, 34], [36, 33], [45, 32], [54, 31], [63, 32]],
];
const HAO: InkPoint[][] = HAO_RAW.map((stroke) =>
  stroke.map(([x, y]) => [x + 100, y] as InkPoint));
// 小: vertical, left-falling stroke, and a detached dot on the right.
const XIAO: InkPoint[][] = [
  [[200, 20], [200, 200]],
  [[195, 60], [120, 190]],
  [[260, 140], [300, 190]],
];
// 川: three detached verticals.
const CHUAN: InkPoint[][] = [
  [[100, 20], [100, 200]],
  [[200, 20], [200, 200]],
  [[300, 20], [300, 200]],
];
const REN: InkPoint[][] = [
  [[200, 20], [120, 200]],
  [[205, 40], [290, 200]],
];

describe("handwriting recognition", () => {
  test("single-character path is unchanged", () => {
    expect(recognizeHandwriting(NI, templates, 3)[0]).toBe("你");
    expect(recognizeHandwriting(REN, templates, 1)).toEqual(["人"]);
    expect(recognizeHandwriting([], templates)).toEqual([]);
  });

  test("two characters written apart split into one group each", () => {
    const groups = segmentHandwritingStrokes([...NI, ...HAO], templates);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveLength(7);
    expect(groups[1]).toHaveLength(6);
    const recognised = recognizeHandwritingGroups([...NI, ...HAO], templates);
    expect(recognised).toHaveLength(2);
    expect(recognised[0]!.candidates[0]).toBe("你");
    expect(recognised[1]!.candidates[0]).toBe("好");
    expect(recognised[0]!.strokes).toHaveLength(7);
    expect(recognised[1]!.strokes).toHaveLength(6);
  });

  test("a single character with detached strokes is never torn apart", () => {
    // 小's dot sits clearly right of the other strokes, and 川's verticals
    // are fully separated — geometry alone would split both, but the whole
    // character matches well, so the gate keeps it whole.
    expect(segmentHandwritingStrokes(XIAO, templates)).toHaveLength(1);
    expect(recognizeHandwritingGroups(XIAO, templates)[0]!.candidates[0]).toBe("小");
    expect(segmentHandwritingStrokes(CHUAN, templates)).toHaveLength(1);
    expect(recognizeHandwritingGroups(CHUAN, templates)[0]!.candidates).toContain("川");
  });

  test("a two-part character stays whole", () => {
    // 你 is 亻 + 尔; the second part starts right of the first, but the
    // whole character matches well, so no split is attempted.
    expect(segmentHandwritingStrokes(NI, templates)).toHaveLength(1);
  });
});
