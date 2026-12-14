-- Hán Việt readings: a nullable column on word plus an internal
-- per-character table. char_hanviet.status/source are moderation-only
-- metadata and are never exposed in product DTOs or UI.
ALTER TABLE "word" ADD COLUMN "hanviet" TEXT;

CREATE TABLE "char_hanviet" (
    "char" TEXT NOT NULL,
    "pinyin" TEXT NOT NULL DEFAULT '',
    "hanviet" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    CONSTRAINT "char_hanviet_pkey" PRIMARY KEY ("char", "pinyin", "kind")
);

CREATE INDEX "char_hanviet_char_idx" ON "char_hanviet" ("char");

-- Users can report a wrong Hán Việt reading as its own contribution kind.
ALTER TYPE "contribution_kind" ADD VALUE 'HANVIET';

ALTER TABLE "word_contribution" DROP CONSTRAINT "word_contribution_payload_check";
ALTER TABLE "word_contribution" ADD CONSTRAINT "word_contribution_payload_check" CHECK (
    ("kind" = 'COMMENT' AND "language" IS NULL AND "source_note" IS NULL
      AND "pinyin" IS NULL AND "translation_vi" IS NULL AND "translation_en" IS NULL)
    OR ("kind" = 'MEANING' AND "language" IS NOT NULL AND "language" IN ('vi', 'en')
      AND NULLIF(btrim("source_note"), '') IS NOT NULL
      AND "pinyin" IS NULL AND "translation_vi" IS NULL AND "translation_en" IS NULL)
    OR ("kind" = 'EXAMPLE' AND "language" IS NULL AND NULLIF(btrim("source_note"), '') IS NOT NULL)
    OR ("kind"::text = 'HANVIET' AND "language" IS NULL
      AND "pinyin" IS NULL AND "translation_vi" IS NULL AND "translation_en" IS NULL)
  );
