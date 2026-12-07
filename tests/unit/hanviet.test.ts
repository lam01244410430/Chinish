import { describe, expect, it } from "vitest";
import readings from "@/data/hanviet.json";
import { hanVietCharReading, hanVietReading } from "@/lib/hanviet";

describe("hanVietReading", () => {
  it.each([
    ["陶醉", "tao2 zui4", "đào tuý"],
    ["學習", "xue2 xi2", "học tập"],
    ["丟失", "diū shī", "đâu thất"],
    ["丟失", "diūshī", "đâu thất"],
    ["中國", "Zhong1 guo2", "trung quốc"],
    ["東西", "dong1 xi5", "đông tây"],
    ["覺得", "jue2 de5", "giác đắc"],
    ["音樂", "yin1 yue4", "âm nhạc"],
    ["一點兒", "yi1 dian3 r5", "nhất điểm nhi"],
  ])("reads %s (%s)", (traditional, pinyin, expected) => {
    expect(hanVietReading(traditional, pinyin)).toBe(expected);
  });

  it.each([
    ["不太", "bù tài", "bất thái"],
    ["效仿", "xiàofǎng", null],
    ["有勁兒", "yǒujìnr", null],
    ["難以想象", "nányǐ-xiǎngxiàng", "nan dĩ tưởng tượng"],
    ["很難說", "hěn nánshuō", "ngận nan thuyết"],
    ["綠", "Lǜ", "lục"],
  ])("reads tone-marked pinyin for %s (%s)", (traditional, pinyin, expected) => {
    expect(hanVietReading(traditional, pinyin)).toBe(expected);
  });

  it("returns null when a character reading is ambiguous or missing", () => {
    expect(hanVietReading("銀行", "yin2 hang2")).toBeNull();
    expect(hanVietReading("學習", "xue2")).toBeNull();
    expect(hanVietReading("A", "a1")).toBeNull();
    expect(hanVietReading("不", "xyzq")).toBeNull();
  });

  it("returns a character reading only when all source rows agree", () => {
    expect(hanVietCharReading("分")).toBeNull();
    expect(hanVietCharReading("行")).toBeNull();
    expect(hanVietCharReading("子")).toBe("tử");
    expect(hanVietCharReading("学")).toBe("học");
    expect(hanVietCharReading("习")).toBe("tập");
  });

  it("uses empty markers for ambiguous character readings", () => {
    expect(readings.char["分"]).toBe("");
    expect(readings.char["行"]).toBe("");
    const values = Object.entries(readings)
      .filter(([name]) => name !== "char")
      .flatMap(([, record]) => Object.values(record));
    expect(values.length).toBeGreaterThan(0);
    expect(values.every((value) => value.length > 0)).toBe(true);
  });
});
