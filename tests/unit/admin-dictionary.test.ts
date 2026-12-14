import { describe, expect, it } from "vitest";
import { adminWordInput, adminWordSearchFields, dictionaryMutation, hasValidWordSpelling } from "@/lib/admin-dictionary-input";
import { dictionaryOverrideIndex, relationKey } from "@/server/dictionary-overrides";

describe("admin dictionary input", () => {
  it("normalizes editorial word data and rebuilds the public search fields", () => {
    const input = adminWordInput.parse({
      simplified: " 学习 ", traditional: "學習", pinyinNumbered: "xue2 xi2",
      pos: "V, verb, V", meaningVi: " học\r\nhọc tập\n học ", meaningEn: "study\nlearn",
    });
    expect(input).toMatchObject({ simplified: "学习", pos: ["V", "verb"], meaningVi: ["học", "học tập"] });
    expect(adminWordSearchFields(input)).toMatchObject({
      pinyinMarks: "xué xí", pinyinPlain: "xuexi", glossEn: ["study", "learn"], searchVi: "hoc | hoc tap",
    });
  });

  it("requires a sense definition, a positive ordinal, and the full prior relation identity", () => {
    expect(dictionaryMutation.safeParse({ operation: "saveSense", ordinal: 2, meaningEn: " " }).success).toBe(false);
    expect(dictionaryMutation.safeParse({ operation: "saveSense", ordinal: 0, meaningEn: "study" }).success).toBe(false);
    expect(dictionaryMutation.safeParse({ operation: "saveSense", ordinal: 2, definitionZh: "学习" }).success).toBe(true);
    expect(dictionaryMutation.safeParse({
      operation: "saveRelation", kind: "SYNONYM", relatedWordId: "related", oldKind: "ANTONYM",
    }).success).toBe(false);
  });

  it("displays compact numbered pinyin with tone marks", () => {
    const input = adminWordInput.parse({
      simplified: "学习", traditional: "學習", pinyinNumbered: "xue2xi2", pos: "", meaningEn: "", meaningVi: "",
    });
    expect(adminWordSearchFields(input)).toMatchObject({ pinyinMarks: "xué xí", pinyinPlain: "xuexi" });
  });

  it("parses word and per-character Hán Việt editorial input", () => {
    const input = adminWordInput.parse({
      simplified: "学习", traditional: "學習", pinyinNumbered: "xue2 xi2",
      pos: "", hanviet: " học tập ", meaningVi: "", meaningEn: "",
    });
    expect(input.hanviet).toBe("học tập");
    expect(adminWordInput.parse({
      simplified: "学习", traditional: "學習", pinyinNumbered: "xue2 xi2",
      pos: "", meaningVi: "", meaningEn: "",
    }).hanviet).toBeNull();
    expect(dictionaryMutation.safeParse({
      operation: "saveCharHanviet", char: "学", pinyin: "XUE2", kind: "pinyin",
      hanviet: "học", status: "certain",
    }).success).toBe(true);
    expect(dictionaryMutation.safeParse({
      operation: "saveCharHanviet", char: "学", pinyin: "xue2", kind: "general",
      hanviet: "học", status: "certain",
    }).success).toBe(false);
  });

  it("allows an imported non-Han spelling only when that field is unchanged", () => {
    const existing = { simplified: "110", traditional: "110" };
    const input = dictionaryMutation.parse({
      ...existing, operation: "saveWord", pinyinNumbered: "yao1 yao1 ling2",
      pos: "", meaningEn: "emergency number", meaningVi: "",
    });
    expect(input.operation === "saveWord" && hasValidWordSpelling(input, existing)).toBe(true);
    expect(hasValidWordSpelling(existing, null)).toBe(false);
    expect(hasValidWordSpelling({ ...existing, traditional: "112" }, existing)).toBe(false);
  });
});

describe("dictionary import protections", () => {
  it("keeps namespaces and relation identities independent and distinguishes tombstones", () => {
    const synonym = relationKey("a", "SYNONYM", "b");
    const index = dictionaryOverrideIndex([
      { entity: "word", key: "a", deleted: false },
      { entity: "sense", key: "a", deleted: true },
      { entity: "example", key: "sentence", deleted: false },
      { entity: "relation", key: synonym, deleted: true },
      { entity: "term", key: "term", deleted: false },
    ]);
    expect(index.protects("word", "a")).toBe(true);
    expect(index.deleted("word", "a")).toBe(false);
    expect(index.protects("sense", "a")).toBe(true);
    expect(index.deleted("sense", "a")).toBe(true);
    expect(index.protects("example", "sentence")).toBe(true);
    expect(index.deleted("relation", synonym)).toBe(true);
    expect(index.protects("relation", relationKey("a", "ANTONYM", "b"))).toBe(false);
    expect(index.protects("relation", relationKey("b", "SYNONYM", "a"))).toBe(false);
    expect(index.protects("term", "term")).toBe(true);
  });
});
