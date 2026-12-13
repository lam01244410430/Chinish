-- Chinish curated dictionary: Chinese explanation and grammar pattern per
-- sense. Additive only. The meaning check is relaxed so a sense may carry
-- only a Chinese explanation.
ALTER TABLE "word_sense" ADD COLUMN "definition_zh" TEXT;
ALTER TABLE "word_sense" ADD COLUMN "grammar_pattern" TEXT;
ALTER TABLE "word_sense" DROP CONSTRAINT "word_sense_meaning_check";
ALTER TABLE "word_sense" ADD CONSTRAINT "word_sense_meaning_check" CHECK (
  NULLIF(btrim("meaning_vi"), '') IS NOT NULL
  OR NULLIF(btrim("meaning_en"), '') IS NOT NULL
  OR NULLIF(btrim("definition_zh"), '') IS NOT NULL
);
