-- Reconcile the dictionary search indexes declared by
-- 20261204010000_search_indexes. That migration is recorded as applied, but
-- the six GIN indexes were absent from pg_indexes on the Oregon test DB
-- (only the B-trees and the pinyin pattern index existed). This migration is
-- idempotent: it only creates indexes that do not already exist, and it does
-- not drop indexes or modify content. Before running on production, compare
-- each same-name index definition and validity (pg_index.indisvalid)
-- against the intended definition; IF NOT EXISTS only checks the name.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS word_search_en_trgm ON word USING gin (search_en gin_trgm_ops);
CREATE INDEX IF NOT EXISTS word_search_vi_trgm ON word USING gin (search_vi gin_trgm_ops);
CREATE INDEX IF NOT EXISTS word_simplified_trgm ON word USING gin (simplified gin_trgm_ops);
CREATE INDEX IF NOT EXISTS word_traditional_trgm ON word USING gin (traditional gin_trgm_ops);
CREATE INDEX IF NOT EXISTS word_gloss_en_gin ON word USING gin (gloss_en);
CREATE INDEX IF NOT EXISTS word_gloss_vi_gin ON word USING gin (gloss_vi);
CREATE INDEX IF NOT EXISTS word_pinyin_plain_pattern ON word (pinyin_plain text_pattern_ops);
COMMIT;
