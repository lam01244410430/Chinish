import { Prisma } from "@prisma/client";
import type { z } from "zod";
import type { dictionaryFilters, importHistoryFilters } from "@/lib/admin-dictionary-input";
import { normalizeWordPos } from "@/lib/pos";
import { foldText, pinyinPlain, toneOf } from "@/lib/pinyin";
import readingData from "@/data/hanviet.json";
import treeData from "@/data/hanzi-tree.json";
import { escapeLike } from "./admin-audit";
import { db } from "./db";

const PAGE_SIZE = 25;

export async function listAdminWords({ q, hsk, pos, page }: z.output<typeof dictionaryFilters>) {
  const raw = escapeLike(q);
  const folded = escapeLike(foldText(q));
  const plain = pinyinPlain(q);
  const hasTone = /\d/.test(q) || toneOf(q) !== 5;
  const isTonelessPinyin = /^(?:u:|[a-zü '\-])+$/iu.test(q.normalize("NFC"));
  const matches = { contains: raw, mode: "insensitive" } as const;
  const numbered = escapeLike(q.replace(/([a-zü:][1-5])\s*(?=[a-zü])/gi, "$1 "));
  const posRows = await db.$queryRaw<{ pos: string }[]>`
    SELECT DISTINCT unnest(pos) AS pos FROM word
  `;
  const choices = [...new Set(posRows.map((row) => normalizeWordPos(row.pos)))].sort();
  const where: Prisma.WordWhereInput = {
    ...(hsk && { hskTerms: hsk === "none" ? { none: {} } : { some: { level: Number(hsk) } } }),
    ...(pos && { pos: { hasSome: posRows.filter((row) => normalizeWordPos(row.pos) === pos).map((row) => row.pos) } }),
    ...(q && { OR: [
      { id: q },
      { simplified: matches },
      { traditional: matches },
      ...(hasTone ? [{ pinyinNumbered: matches }, { pinyinNumbered: { ...matches, contains: numbered } }, { pinyinMarks: matches }]
        : plain && isTonelessPinyin ? [{ pinyinPlain: { contains: plain } }] : []),
      ...(folded ? [{ searchEn: { contains: folded } }, { searchVi: { contains: folded } }] : []),
      { senses: { some: { OR: [{ meaningVi: matches }, { meaningEn: matches }, { definitionZh: matches }] } } },
    ] }),
  };
  const rows = await db.word.findMany({
    where,
    orderBy: [{ hskLevel: { sort: "asc", nulls: "last" } }, { simplified: "asc" }, { id: "asc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    select: {
      id: true, simplified: true, traditional: true, pinyinMarks: true, meaningEn: true, meaningVi: true,
      hskTerms: { distinct: ["level"], orderBy: { level: "asc" }, select: { level: true } }, pos: true,
      senses: { orderBy: { ordinal: "asc" }, take: 2, select: { meaningEn: true, meaningVi: true, definitionZh: true } },
    },
  });
  return { rows: rows.slice(0, PAGE_SIZE), choices, hasNext: rows.length > PAGE_SIZE && page < 10_000 };
}

export async function readAdminWord(id: string) {
  const [word, override] = await Promise.all([
    db.word.findUnique({
      where: { id },
      select: {
        id: true, simplified: true, traditional: true, pinyinNumbered: true, pos: true,
        meaningVi: true, meaningEn: true, source: true, hanviet: true,
        senses: { orderBy: { ordinal: "asc" }, select: {
          id: true, ordinal: true, pos: true, meaningVi: true, meaningEn: true, definitionZh: true, grammarPattern: true, source: true,
        } },
        examples: { orderBy: { id: "asc" }, select: {
          id: true, textZh: true, pinyin: true, translationVi: true, translationEn: true, senseId: true, source: true,
        } },
        outgoingRelations: { orderBy: [{ kind: "asc" }, { relatedWordId: "asc" }], select: {
          kind: true, relatedWordId: true, relatedWord: { select: { simplified: true, pinyinMarks: true } }, source: true,
        } },
        hskTerms: { orderBy: [{ level: "asc" }, { id: "asc" }], select: {
          id: true, levelLabel: true, simplifiedRaw: true, pinyinRaw: true,
        } },
      },
    }),
    db.dictionaryOverride.findUnique({ where: { entity_key: { entity: "word", key: id } }, select: { deleted: true } }),
  ]);
  if (!word) return null;
  const charHanviet = await db.charHanviet.findMany({
    where: { char: { in: [...new Set([...word.simplified, ...word.traditional])] } },
    orderBy: [{ char: "asc" }, { kind: "asc" }, { pinyin: "asc" }],
    select: { char: true, pinyin: true, hanviet: true, kind: true, status: true, source: true },
  });
  return { ...word, charHanviet, protected: override?.deleted === false };
}

export async function listAdminImports({ page }: z.output<typeof importHistoryFilters>) {
  const [rows, words, senses, examples, wordsWithSenses, wordsWithExamples, wordsWithVi, hskTerms, charHanvietChars, runs] = await Promise.all([
    db.importRun.findMany({
      orderBy: [{ finishedAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE + 1,
    }),
    db.word.count(),
    db.wordSense.count(),
    db.example.count(),
    db.word.count({ where: { senses: { some: {} } } }),
    db.word.count({ where: { examples: { some: {} } } }),
    db.word.count({ where: { OR: [{ NOT: { meaningVi: { isEmpty: true } } }, { senses: { some: { meaningVi: { not: null } } } }] } }),
    db.hskTerm.count(),
    db.charHanviet.groupBy({ by: ["char"] }).then((groups) => groups.length),
    db.importRun.count(),
  ]);
  return {
    rows: rows.slice(0, PAGE_SIZE).map((row) => ({
      ...row, startedAt: row.startedAt.toISOString(), finishedAt: row.finishedAt.toISOString(),
      discrepancies: Array.isArray(row.discrepancies) ? row.discrepancies.filter((item): item is string => typeof item === "string") : null,
    })),
    hasNext: rows.length > PAGE_SIZE && page < 10_000,
    totals: { words, senses, examples, wordsWithSenses, wordsWithExamples, wordsWithVi, hskTerms, runs,
      hanViet: charHanvietChars || Object.keys(readingData.char).length, hanziTree: Object.keys(treeData).length },
  };
}
