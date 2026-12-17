-- Near-synonym distinctions ("Phân biệt A ⇄ B") for one unordered word
-- pair. The pair is canonical (word_a_id < word_b_id) so the unique index
-- also rejects the same pair listed in the opposite direction.
CREATE TABLE "word_distinction" (
    "id" TEXT NOT NULL,
    "word_a_id" TEXT NOT NULL,
    "word_b_id" TEXT NOT NULL,
    "same" TEXT,
    "a_note" TEXT,
    "b_note" TEXT,
    "source" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "word_distinction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "word_distinction_pair_order_check" CHECK ("word_a_id" < "word_b_id"),
    CONSTRAINT "word_distinction_content_check" CHECK (
        NULLIF(btrim(COALESCE("same", '')), '') IS NOT NULL
        OR NULLIF(btrim(COALESCE("a_note", '')), '') IS NOT NULL
        OR NULLIF(btrim(COALESCE("b_note", '')), '') IS NOT NULL
    )
);

CREATE UNIQUE INDEX "word_distinction_pair_key" ON "word_distinction"("word_a_id", "word_b_id");
CREATE INDEX "word_distinction_word_b_id_idx" ON "word_distinction"("word_b_id");

ALTER TABLE "word_distinction" ADD CONSTRAINT "word_distinction_word_a_id_fkey"
    FOREIGN KEY ("word_a_id") REFERENCES "word"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "word_distinction" ADD CONSTRAINT "word_distinction_word_b_id_fkey"
    FOREIGN KEY ("word_b_id") REFERENCES "word"("id") ON DELETE CASCADE ON UPDATE CASCADE;
