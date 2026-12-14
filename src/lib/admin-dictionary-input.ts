import { z } from "zod";
import { foldText, numberedToMarks, pinyinPlain, toGlosses } from "./pinyin";

const text = (max: number) => z.string().trim().max(max);
const required = (max: number) => text(max).min(1);
const optional = (max: number) => text(max).optional().transform((value) => value || null);
const list = (max: number, separator: RegExp, limit: number) => text(max)
  .transform((value) => [...new Set(value.split(separator).map((item) => item.trim()).filter(Boolean))])
  .pipe(z.array(required(limit)).max(100));
const id = required(128);
const kind = z.enum(["SYNONYM", "ANTONYM"]);

export const adminWordInput = z.object({
  simplified: required(120),
  traditional: required(120),
  pinyinNumbered: required(240).refine((value) => /[A-Za-züÜ]/.test(value) && !/[^\p{Script=Latin}\d ':·.,_-]/u.test(value)),
  pos: list(512, /,/, 48),
  hanviet: optional(240),
  meaningVi: list(20_000, /\r?\n/, 2_000),
  meaningEn: list(20_000, /\r?\n/, 2_000),
});

export function hasValidWordSpelling(
  word: Pick<z.output<typeof adminWordInput>, "simplified" | "traditional">,
  existing: typeof word | null,
) {
  return (["simplified", "traditional"] as const).every((field) =>
    word[field] === existing?.[field] || /\p{Script=Han}/u.test(word[field]));
}

export function adminWordSearchFields({ pinyinNumbered, meaningEn, meaningVi }: z.output<typeof adminWordInput>) {
  return {
    pinyinMarks: numberedToMarks(pinyinNumbered.replace(/([a-zü:][1-5])(?=[a-zü])/giu, "$1 ")),
    pinyinPlain: pinyinPlain(pinyinNumbered),
    ...adminWordMeaningSearchFields({ meaningEn, meaningVi }),
  };
}

export function adminWordMeaningSearchFields({ meaningEn, meaningVi }: Pick<z.output<typeof adminWordInput>, "meaningEn" | "meaningVi">) {
  return {
    glossEn: toGlosses(meaningEn),
    glossVi: toGlosses(meaningVi),
    searchEn: foldText(meaningEn.join(" | ")),
    searchVi: foldText(meaningVi.join(" | ")),
  };
}

const sense = z.object({
  id: id.optional(),
  ordinal: z.coerce.number().int().min(1).max(10_000),
  pos: optional(120),
  meaningVi: optional(2_000),
  meaningEn: optional(2_000),
  definitionZh: optional(2_000),
  grammarPattern: optional(1_000),
}).refine((row) => !!(row.meaningVi || row.meaningEn || row.definitionZh));

const example = z.object({
  id: id.optional(),
  textZh: required(2_000).refine((value) => /\p{Script=Han}/u.test(value)),
  pinyin: optional(1_000),
  translationVi: optional(2_000),
  translationEn: optional(2_000),
  senseId: optional(128),
});

const relation = z.object({ kind, relatedWordId: id, oldKind: kind.optional(), oldRelatedWordId: id.optional() })
  .refine(({ oldKind, oldRelatedWordId }) => Boolean(oldKind) === Boolean(oldRelatedWordId));

const charHanviet = z.object({
  char: required(8),
  pinyin: text(32).optional().transform((value) => (value ?? "").toLowerCase()),
  kind: z.enum(["pinyin", "general"]),
  hanviet: required(120),
  status: z.enum(["certain", "rule-inferred", "provisional"]),
}).refine((row) => row.kind === "general" ? row.pinyin === "" : row.pinyin !== "");

export const dictionaryMutation = z.discriminatedUnion("operation", [
  adminWordInput.extend({ operation: z.literal("saveWord") }),
  z.object({ operation: z.literal("deleteWord") }),
  sense.safeExtend({ operation: z.literal("saveSense") }),
  z.object({ operation: z.literal("deleteSense"), id }),
  example.extend({ operation: z.literal("saveExample") }),
  z.object({ operation: z.literal("deleteExample"), id }),
  relation.safeExtend({ operation: z.literal("saveRelation") }),
  z.object({ operation: z.literal("deleteRelation"), oldKind: kind, oldRelatedWordId: id }),
  z.object({ operation: z.literal("assignTerm"), termId: id }),
  charHanviet.safeExtend({ operation: z.literal("saveCharHanviet") }),
]);

export const dictionaryFilters = z.object({
  q: text(160).optional().default(""),
  hsk: z.enum(["", "none", "1", "2", "3", "4", "5", "6", "7"]).optional().default(""),
  pos: text(48).optional().default(""),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
});

export const importHistoryFilters = dictionaryFilters.pick({ page: true });
