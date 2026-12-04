CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX word_search_en_trgm ON word USING gin (search_en gin_trgm_ops);
CREATE INDEX word_search_vi_trgm ON word USING gin (search_vi gin_trgm_ops);
CREATE INDEX word_simplified_trgm ON word USING gin (simplified gin_trgm_ops);
CREATE INDEX word_traditional_trgm ON word USING gin (traditional gin_trgm_ops);
CREATE INDEX word_gloss_en_gin ON word USING gin (gloss_en);
CREATE INDEX word_gloss_vi_gin ON word USING gin (gloss_vi);
CREATE INDEX word_pinyin_plain_pattern ON word (pinyin_plain text_pattern_ops);
