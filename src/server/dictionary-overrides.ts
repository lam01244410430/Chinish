import type { Prisma } from "@prisma/client";

export type DictionaryEntity = "word" | "sense" | "example" | "relation" | "term" | "sense-summary" | "hanviet";

export function relationKey(wordId: string, kind: string, relatedWordId: string) {
  return JSON.stringify([wordId, kind, relatedWordId]);
}

export async function lockDictionaryWrites(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(781242110)`;
}

export function setDictionaryOverride(tx: Prisma.TransactionClient, entity: DictionaryEntity, key: string, deleted = false) {
  return tx.dictionaryOverride.upsert({
    where: { entity_key: { entity, key } },
    create: { entity, key, deleted },
    update: { deleted },
  });
}

export function dictionaryOverrideIndex(rows: { entity: string; key: string; deleted: boolean }[]) {
  const index = new Map(rows.map(({ entity, key, deleted }) => [JSON.stringify([entity, key]), deleted]));
  return {
    protects: (entity: DictionaryEntity, key: string) => index.has(JSON.stringify([entity, key])),
    deleted: (entity: DictionaryEntity, key: string) => index.get(JSON.stringify([entity, key])) === true,
  };
}

export async function syncDictionaryHskLevels(tx: Prisma.TransactionClient, wordIds: string[]) {
  if (!wordIds.length) return;
  await tx.$executeRaw`
    UPDATE word AS w
    SET hsk_level = (
      SELECT min(t.level) FROM hsk_term AS t WHERE t.word_id = w.id
    )
    WHERE w.id = ANY(${wordIds}::text[])
  `;
}

type ImportedHskTerm = Record<string, unknown> & { id: string; word_id: string };

export async function upsertImportedHskTerms(tx: Prisma.TransactionClient, terms: ImportedHskTerm[], protectedIds: string[]) {
  await tx.$executeRaw`
    INSERT INTO hsk_term (id, word_id, level, level_label, simplified_raw, traditional_raw, pinyin_raw, pos, web_no, variants, cedict_keys)
    SELECT id, word_id, level, level_label, simplified_raw, traditional_raw, pinyin_raw, pos, web_no, variants, cedict_keys
    FROM jsonb_to_recordset(${JSON.stringify(terms)}::jsonb) AS x(id text, word_id text, level smallint, level_label text, simplified_raw text, traditional_raw text, pinyin_raw text, pos text, web_no int, variants jsonb, cedict_keys text[])
    ON CONFLICT (id) DO UPDATE SET
      word_id = CASE WHEN hsk_term.id = ANY(${protectedIds}::text[]) THEN hsk_term.word_id ELSE EXCLUDED.word_id END,
      level = EXCLUDED.level, level_label = EXCLUDED.level_label, simplified_raw = EXCLUDED.simplified_raw,
      traditional_raw = EXCLUDED.traditional_raw, pinyin_raw = EXCLUDED.pinyin_raw, pos = EXCLUDED.pos,
      web_no = EXCLUDED.web_no, variants = EXCLUDED.variants, cedict_keys = EXCLUDED.cedict_keys
  `;
}
