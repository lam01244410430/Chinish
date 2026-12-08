import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

function load<T>(file: string, key: string) {
  const window: Record<string, unknown> = {};
  const values = new Map<string, string>();
  const localStorage = { getItem: (name: string) => values.get(name), setItem: (name: string, value: string) => values.set(name, value) };
  runInNewContext(readFileSync(new URL("../../mobile/www/" + file, import.meta.url), "utf8"), { window, localStorage });
  return window[key] as T;
}

type Word = { id: string; simplified?: string };
type Lookup = { word: Word; time: string };
type Home = {
  streakInfo(dates: string[], now: Date): { lit: boolean; count: number; week: boolean[] };
  lookup(word: Word | null, now: Date): number;
  get(key: string, fallback: Lookup[]): Lookup[];
  recent(entries: Lookup[], limit: number): Lookup[];
  dismissRecent(id: string): void;
  hotWords(entries: Lookup[]): { text: string; count?: number }[];
};
const day = (number: number) => new Date(2026, 11, number, 12);

describe("Android lookup activity", () => {
  it("counts consecutive local calendar days, lights only once a day, and celebrates a milestone once", () => {
    const home = load<Home>("home.js", "chinishHome");
    expect(home.lookup(null, day(7))).toBe(0);
    expect(home.lookup(null, day(8))).toBe(0);
    expect(home.lookup(null, day(9))).toBe(3);
    expect(home.lookup(null, day(9))).toBe(0);
    expect(home.streakInfo(["2026-12-07", "2026-12-08", "2026-12-09"], day(10)))
      .toEqual({ lit: false, count: 3, week: [true, true, true, false, false, false, false] });
    expect(home.streakInfo(["2026-12-09"], day(11)).count).toBe(0);
  });

  it("timestamps repeat lookups while keeping recent suggestions distinct", () => {
    const home = load<Home>("home.js", "chinishHome");
    home.lookup({ id: "1" }, day(7));
    home.lookup({ id: "2" }, day(8));
    home.lookup({ id: "1" }, day(9));
    const history = home.get("history", []);
    expect(history.map((entry) => entry.word.id)).toEqual(["1", "2", "1"]);
    expect(history[0]!.time).toBe(day(9).toISOString());
    expect(home.recent(history, 3).map((entry) => entry.word.id)).toEqual(["1", "2"]);
  });

  it("hides a dismissed word from recent suggestions without deleting its lookup history", () => {
    const home = load<Home>("home.js", "chinishHome");
    home.lookup({ id: "1" }, day(7));
    home.lookup({ id: "2" }, day(8));
    home.lookup({ id: "1" }, day(9));
    home.dismissRecent("1");
    expect(home.recent(home.get("history", []), 3).map(({ word }) => word.id)).toEqual(["2"]);
    expect(home.get("history", []).map(({ word }) => word.id)).toEqual(["1", "2", "1"]);
    home.lookup({ id: "1" }, day(10));
    expect(home.recent(home.get("history", []), 3).map(({ word }) => word.id)).toEqual(["1", "2"]);
  });

  it("ranks real local lookup counts, without counts on offline starter suggestions", () => {
    const home = load<Home>("home.js", "chinishHome");
    expect(home.hotWords([])).toHaveLength(3);
    expect(home.hotWords([]).every((word) => word.count === undefined)).toBe(true);
    home.lookup({ id: "1", simplified: "一" }, day(7));
    home.lookup({ id: "1", simplified: "一" }, day(8));
    home.lookup({ id: "2", simplified: "你好" }, day(9));
    expect(home.hotWords(home.get("history", []))).toEqual([{ text: "一", count: 2 }, { text: "你好", count: 1 }]);
  });
});

describe("Android handwriting", () => {
  it("ranks bundled templates by stroke shape and ignores position and scale", () => {
    type Drawing = number[][][];
    type Templates = ([string, string][] | null)[];
    const { recognize } = load<{ recognize(drawing: Drawing, templates: Templates): string[] }>("handwriting.js", "chinishHandwriting");
    const templates = JSON.parse(readFileSync(new URL("../../mobile/www/handwriting-templates.json", import.meta.url), "utf8")) as Templates;
    expect(recognize([[[10, 20], [120, 20]]], templates)[0]).toBe("一");
    expect(recognize([[[100, 30], [112, 30]], [[106, 22], [106, 40]]], templates)).toContain("十");
  });
});

describe("Android locale bundles", () => {
  it("defines the same interface and game keys in Vietnamese and English", () => {
    type Bundle = { game: Record<string, unknown> };
    const vi = load<Bundle>("messages.vi.js", "chinishVi");
    const en = load<Bundle>("messages.en.js", "chinishEn");
    expect(Object.keys(vi).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(vi.game).sort()).toEqual(Object.keys(en.game).sort());
  });
});

describe("Android lesson paging", () => {
  it("asks for filtered offsets and keeps the partial final lesson revisitable", async () => {
    type Read = (method: string, options: { level: string; offset: number; defined: boolean }) => Promise<{ total: number; words: string[] }>;
    const { loadLesson } = load<{ loadLesson(data: Read, level: string, requested: number): Promise<unknown> }>("study.js", "chinishStudy");
    const offsets: number[] = [];
    const defined = Array.from({ length: 11 }, (_, index) => String(index + 1));
    const read: Read = async (method, options) => {
      expect(method).toBe("level");
      expect(options).toMatchObject({ level: "2", defined: true });
      offsets.push(options.offset);
      return { total: defined.length, words: defined.slice(options.offset, options.offset + 20) };
    };
    await expect(loadLesson(read, "2", 2)).resolves.toMatchObject({ lesson: 2, next: 3 });
    await expect(loadLesson(read, "2", 4)).resolves.toEqual({ lesson: 3, next: 3, words: ["11"] });
    expect(offsets).toEqual([5, 15, 10]);
  });
});
