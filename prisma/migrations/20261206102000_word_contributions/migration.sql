-- Community contributions: user-submitted comments, meanings and examples.
-- Every submission starts PENDING; a moderator approves, rejects or hides
-- it. No backfill, no permission grant, no automatic promotion to the
-- curated dictionary. Production rollout needs a separate owner approval
-- and someone monitoring the queue.
BEGIN;
CREATE TYPE "contribution_kind" AS ENUM ('COMMENT', 'MEANING', 'EXAMPLE');
CREATE TYPE "contribution_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'HIDDEN');

CREATE TABLE "word_contribution" (
  "id" TEXT NOT NULL,
  "word_id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "reviewer_id" TEXT,
  "request_id" UUID NOT NULL,
  "kind" "contribution_kind" NOT NULL,
  "status" "contribution_status" NOT NULL DEFAULT 'PENDING',
  "body" TEXT NOT NULL,
  "language" TEXT,
  "pinyin" TEXT,
  "translation_vi" TEXT,
  "translation_en" TEXT,
  "source_note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewed_at" TIMESTAMP(3),
  CONSTRAINT "word_contribution_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "word_contribution_body_check" CHECK (char_length(btrim("body")) BETWEEN 1 AND 1000),
  CONSTRAINT "word_contribution_status_check" CHECK (("status" = 'PENDING') = ("reviewed_at" IS NULL)),
  CONSTRAINT "word_contribution_payload_check" CHECK (
    ("kind" = 'COMMENT' AND "language" IS NULL AND "source_note" IS NULL
      AND "pinyin" IS NULL AND "translation_vi" IS NULL AND "translation_en" IS NULL)
    OR ("kind" = 'MEANING' AND "language" IS NOT NULL AND "language" IN ('vi', 'en')
      AND NULLIF(btrim("source_note"), '') IS NOT NULL
      AND "pinyin" IS NULL AND "translation_vi" IS NULL AND "translation_en" IS NULL)
    OR ("kind" = 'EXAMPLE' AND "language" IS NULL AND NULLIF(btrim("source_note"), '') IS NOT NULL)
  ),
  CONSTRAINT "word_contribution_word_id_fkey" FOREIGN KEY ("word_id")
    REFERENCES "word"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "word_contribution_author_id_fkey" FOREIGN KEY ("author_id")
    REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "word_contribution_reviewer_id_fkey" FOREIGN KEY ("reviewer_id")
    REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "word_contribution_author_id_request_id_key" ON "word_contribution" ("author_id", "request_id");
CREATE INDEX "word_contribution_public_idx" ON "word_contribution" ("word_id", "status", "created_at", "id");
CREATE INDEX "word_contribution_queue_idx" ON "word_contribution" ("status", "created_at", "id");
CREATE INDEX "word_contribution_author_created_idx" ON "word_contribution" ("author_id", "created_at");
CREATE INDEX "word_contribution_reviewer_id_idx" ON "word_contribution" ("reviewer_id");
COMMIT;
