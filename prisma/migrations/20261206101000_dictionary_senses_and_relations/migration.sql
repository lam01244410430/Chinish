-- Sourced lexical data: per-sense POS/meanings, sense-to-example links and
-- explicit synonym/antonym relations. Additive only; creates no lexical
-- content and has no automatic backfill from array indices, POS tags,
-- usage notes or character overlap. Curated rows are added later by an
-- editor with a source and source reference.
BEGIN;
CREATE TYPE "word_relation_kind" AS ENUM ('SYNONYM', 'ANTONYM');

CREATE TABLE "word_sense" (
  "id" TEXT NOT NULL,
  "word_id" TEXT NOT NULL,
  "ordinal" INTEGER NOT NULL,
  "pos" TEXT,
  "meaning_vi" TEXT,
  "meaning_en" TEXT,
  "source" TEXT NOT NULL,
  "source_ref" TEXT NOT NULL,
  CONSTRAINT "word_sense_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "word_sense_ordinal_check" CHECK ("ordinal" > 0),
  CONSTRAINT "word_sense_meaning_check" CHECK (
    NULLIF(btrim("meaning_vi"), '') IS NOT NULL OR NULLIF(btrim("meaning_en"), '') IS NOT NULL
  ),
  CONSTRAINT "word_sense_word_id_fkey" FOREIGN KEY ("word_id")
    REFERENCES "word"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "word_sense_word_id_ordinal_key" ON "word_sense" ("word_id", "ordinal");
CREATE UNIQUE INDEX "word_sense_word_id_id_key" ON "word_sense" ("word_id", "id");

ALTER TABLE "example" ADD COLUMN "sense_id" TEXT;
CREATE INDEX "example_word_id_sense_id_idx" ON "example" ("word_id", "sense_id");
ALTER TABLE "example" ADD CONSTRAINT "example_word_id_sense_id_fkey"
  FOREIGN KEY ("word_id", "sense_id") REFERENCES "word_sense"("word_id", "id")
  ON DELETE NO ACTION ON UPDATE NO ACTION;

CREATE TABLE "word_relation" (
  "word_id" TEXT NOT NULL,
  "related_word_id" TEXT NOT NULL,
  "kind" "word_relation_kind" NOT NULL,
  "source" TEXT NOT NULL,
  "source_ref" TEXT NOT NULL,
  CONSTRAINT "word_relation_pkey" PRIMARY KEY ("word_id", "kind", "related_word_id"),
  CONSTRAINT "word_relation_distinct_words_check" CHECK ("word_id" <> "related_word_id"),
  CONSTRAINT "word_relation_word_id_fkey" FOREIGN KEY ("word_id")
    REFERENCES "word"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "word_relation_related_word_id_fkey" FOREIGN KEY ("related_word_id")
    REFERENCES "word"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "word_relation_related_word_id_idx" ON "word_relation" ("related_word_id");
COMMIT;
