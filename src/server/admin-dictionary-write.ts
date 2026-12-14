import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { adminWordMeaningSearchFields, adminWordSearchFields, dictionaryMutation, hasValidWordSpelling } from "@/lib/admin-dictionary-input";
import { idOf, keyOf } from "@/lib/dictionary-identity";
import { logAdminAction } from "./admin-audit";
import { requirePermission } from "./admin-auth";
import { db } from "./db";
import { lockDictionaryWrites, relationKey, setDictionaryOverride, syncDictionaryHskLevels } from "./dictionary-overrides";

export type DictionaryResult = {
  status: "idle" | "saved" | "invalid" | "duplicate" | "notFound" | "inUse" | "denied";
  wordId?: string;
  previousWordId?: string;
};

type SenseMeanings = { meaningEn: string | null; meaningVi: string | null };

async function hasImportedSummary(tx: Prisma.TransactionClient, wordId: string) {
  const overrides = await tx.dictionaryOverride.findMany({
    where: { key: wordId, entity: { in: ["word", "sense-summary"] } },
  });
  return !overrides.some(({ entity }) => entity === "word") || overrides.some(({ entity }) => entity === "sense-summary");
}

async function syncMirroredSense(
  tx: Prisma.TransactionClient,
  word: { id: string; source: string; meaningEn: string[]; meaningVi: string[] },
  before: SenseMeanings & { source: string },
  after?: SenseMeanings,
) {
  const field = before.source === "chinish" ? "meaningVi"
    : before.source === "wiktionary" && word.source === "wiktionary" ? "meaningEn" : null;
  if (!field) return;
  const previous = before[field];
  const replacement = after?.[field];
  if (!previous || previous === replacement || word[field].filter((value) => value === previous).length !== 1) return;
  if (!await hasImportedSummary(tx, word.id)) return;
  if (await tx.wordSense.findFirst({
    where: { wordId: word.id, [field]: previous }, select: { id: true },
  })) return;
  const meanings = { meaningEn: word.meaningEn, meaningVi: word.meaningVi };
  meanings[field] = replacement && !word[field].includes(replacement)
    ? word[field].map((value) => value === previous ? replacement : value)
    : word[field].filter((value) => value !== previous);
  await tx.word.update({ where: { id: word.id }, data: { ...meanings, ...adminWordMeaningSearchFields(meanings) } });
  await setDictionaryOverride(tx, "word", word.id);
  await setDictionaryOverride(tx, "sense-summary", word.id);
}

export async function mutateAdminDictionary(wordId: string | null, fields: FormData): Promise<DictionaryResult> {
  const actor = await requirePermission("dictionary");
  const parsed = dictionaryMutation.safeParse(Object.fromEntries(fields));
  if (!parsed.success) return { status: "invalid" };
  const input = parsed.data;

  try {
    return await db.$transaction(async (tx): Promise<DictionaryResult> => {
      await lockDictionaryWrites(tx);
      const audit = async (action: string, targetType: string, targetId: string, parent?: string) => {
        await logAdminAction({
          actorId: actor.id, action: `dictionary.${action}`, targetType, targetId,
          ...(parent && { metadata: { wordId: parent } }),
        }, tx);
      };
      if (input.operation === "saveWord") {
        const { operation: _, ...word } = input;
        const existing = wordId ? await tx.word.findUnique({
          where: { id: wordId }, select: { simplified: true, traditional: true, meaningEn: true, meaningVi: true },
        }) : null;
        if (wordId && !existing) return { status: "notFound" };
        if (!hasValidWordSpelling(word, existing)) return { status: "invalid" };
        const data = { ...word, ...adminWordSearchFields(word) };
        const sourceId = idOf(keyOf({ trad: word.traditional, simp: word.simplified, pinyin: word.pinyinNumbered }));
        const id = wordId ?? (await tx.word.findUnique({ where: { id: sourceId }, select: { id: true } })
          ? randomUUID() : sourceId);
        const keepImportedSummary = existing && (["meaningEn", "meaningVi"] as const).every((field) =>
          word[field].length === existing[field].length && word[field].every((value, index) => value === existing[field][index]))
          && await hasImportedSummary(tx, id);
        if (wordId) await tx.word.update({ where: { id }, data });
        else await tx.word.create({ data: { id, ...data, source: "admin" } });
        await setDictionaryOverride(tx, "word", id);
        // A non-empty admin reading is protected from re-seeding; clearing
        // it removes the protection so a later seed can fill it again.
        if (word.hanviet) await setDictionaryOverride(tx, "hanviet", id);
        else await tx.dictionaryOverride.deleteMany({ where: { entity: "hanviet", key: id } });
        if (keepImportedSummary) await setDictionaryOverride(tx, "sense-summary", id);
        else await tx.dictionaryOverride.deleteMany({ where: { entity: "sense-summary", key: id } });
        await audit(wordId ? "word.update" : "word.create", "word", id);
        return { status: "saved", wordId: id };
      }
      if (!wordId) return { status: "invalid" };
      const word = await tx.word.findUnique({ where: { id: wordId }, select: { id: true, source: true, meaningEn: true, meaningVi: true } });
      if (!word) return { status: "notFound" };

      switch (input.operation) {
        case "deleteWord": {
          await tx.$queryRaw`SELECT id FROM word WHERE id = ${wordId} FOR UPDATE`;
          const [terms, cards, contributions, attempts] = await Promise.all([
            tx.hskTerm.count({ where: { wordId } }),
            tx.reviewCard.count({ where: { wordId } }),
            tx.wordContribution.count({ where: { wordId } }),
            tx.$queryRaw<{ in_use: boolean }[]>`
              SELECT EXISTS (
                SELECT 1 FROM lesson_attempt AS pending
                WHERE pending.completed_at IS NULL
                  AND pending.exercises @> ${JSON.stringify({ keys: [{ wordIds: [wordId] }] })}::jsonb
                  AND NOT EXISTS (
                    SELECT 1 FROM lesson_attempt AS later
                    WHERE later.user_id = pending.user_id AND later.lesson_id = pending.lesson_id
                      AND later.started_at > pending.started_at AND later.completed_at IS NOT NULL AND later.passed
                  )
              ) AS in_use
            `,
          ]);
          if (terms || cards || contributions || attempts[0]?.in_use) return { status: "inUse" };
          await tx.word.delete({ where: { id: wordId } });
          await setDictionaryOverride(tx, "word", wordId, true);
          await tx.dictionaryOverride.deleteMany({ where: { entity: "sense-summary", key: wordId } });
          await audit("word.delete", "word", wordId);
          break;
        }
        case "saveSense": {
          const { operation: _, id, ...data } = input;
          const previous = id ? await tx.wordSense.findUniqueOrThrow({
            where: { wordId_id: { wordId, id } }, select: { meaningEn: true, meaningVi: true, source: true },
          }) : null;
          const sense = id
            ? await tx.wordSense.update({ where: { wordId_id: { wordId, id } }, data })
            : await tx.wordSense.create({ data: { ...data, wordId, source: "admin", sourceRef: "" } });
          if (previous) await syncMirroredSense(tx, word, previous, sense);
          await setDictionaryOverride(tx, "sense", sense.id);
          await audit(id ? "sense.update" : "sense.create", "wordSense", sense.id, wordId);
          break;
        }
        case "deleteSense": {
          const examples = await tx.example.findMany({ where: { wordId, senseId: input.id }, select: { id: true } });
          await tx.example.updateMany({ where: { wordId, senseId: input.id }, data: { senseId: null } });
          for (const example of examples) await setDictionaryOverride(tx, "example", example.id);
          const sense = await tx.wordSense.delete({ where: { wordId_id: { wordId, id: input.id } } });
          await syncMirroredSense(tx, word, sense);
          await setDictionaryOverride(tx, "sense", input.id, true);
          await audit("sense.delete", "wordSense", input.id, wordId);
          break;
        }
        case "saveExample": {
          const { operation: _, id, ...data } = input;
          if (data.senseId && !await tx.wordSense.findUnique({
            where: { wordId_id: { wordId, id: data.senseId } }, select: { id: true },
          })) return { status: "notFound" };
          const example = id
            ? await tx.example.update({ where: { id, wordId }, data })
            : await tx.example.create({ data: { ...data, wordId, source: "admin" } });
          await setDictionaryOverride(tx, "example", example.id);
          await audit(id ? "example.update" : "example.create", "example", example.id, wordId);
          break;
        }
        case "deleteExample":
          await tx.example.delete({ where: { id: input.id, wordId } });
          await setDictionaryOverride(tx, "example", input.id, true);
          await audit("example.delete", "example", input.id, wordId);
          break;
        case "saveRelation": {
          const { kind, relatedWordId, oldKind, oldRelatedWordId } = input;
          if (wordId === relatedWordId) return { status: "invalid" };
          if (!await tx.word.findUnique({ where: { id: relatedWordId }, select: { id: true } })) return { status: "notFound" };
          const row = { wordId, kind, relatedWordId };
          const changed = oldKind !== kind || oldRelatedWordId !== relatedWordId;
          if (oldKind && oldRelatedWordId) {
            await tx.wordRelation.update({
              where: { wordId_kind_relatedWordId: { wordId, kind: oldKind, relatedWordId: oldRelatedWordId } },
              data: { kind, relatedWordId },
            });
            if (changed) await setDictionaryOverride(tx, "relation", relationKey(wordId, oldKind, oldRelatedWordId), true);
          } else {
            await tx.wordRelation.create({ data: { ...row, source: "admin", sourceRef: "" } });
          }
          const key = relationKey(wordId, kind, relatedWordId);
          await setDictionaryOverride(tx, "relation", key);
          await audit(oldKind ? "relation.update" : "relation.create", "wordRelation", key, wordId);
          break;
        }
        case "deleteRelation": {
          const { oldKind: kind, oldRelatedWordId: relatedWordId } = input;
          await tx.wordRelation.delete({ where: { wordId_kind_relatedWordId: { wordId, kind, relatedWordId } } });
          const key = relationKey(wordId, kind, relatedWordId);
          await setDictionaryOverride(tx, "relation", key, true);
          await audit("relation.delete", "wordRelation", key, wordId);
          break;
        }
        case "saveCharHanviet": {
          const { operation: _, ...row } = input;
          await tx.charHanviet.upsert({
            where: { char_pinyin_kind: { char: row.char, pinyin: row.pinyin, kind: row.kind } },
            create: { ...row, source: "admin" },
            update: { hanviet: row.hanviet, status: row.status, source: "admin" },
          });
          await audit("charHanviet.update", "charHanviet", `${row.char}|${row.pinyin}|${row.kind}`, wordId);
          break;
        }
        case "assignTerm": {
          const term = await tx.hskTerm.findUnique({ where: { id: input.termId }, select: { wordId: true } });
          if (!term) return { status: "notFound" };
          await tx.hskTerm.update({ where: { id: input.termId }, data: { wordId } });
          await setDictionaryOverride(tx, "term", input.termId);
          await syncDictionaryHskLevels(tx, [wordId, term.wordId]);
          await audit("term.assign", "hskTerm", input.termId, wordId);
          return { status: "saved", wordId, previousWordId: term.wordId };
        }
      }

      return { status: "saved", wordId };
    }, { timeout: 15_000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return { status: "duplicate" };
      if (error.code === "P2025") return { status: "notFound" };
      if (error.code === "P2003") return { status: "inUse" };
    }
    throw error;
  }
}
