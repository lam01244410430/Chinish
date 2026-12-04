-- DropIndex
DROP INDEX "word_gloss_en_gin";

-- DropIndex
DROP INDEX "word_gloss_vi_gin";

-- DropIndex
DROP INDEX "word_search_en_trgm";

-- DropIndex
DROP INDEX "word_search_vi_trgm";

-- DropIndex
DROP INDEX "word_simplified_trgm";

-- DropIndex
DROP INDEX "word_traditional_trgm";

-- CreateTable
CREATE TABLE "exam_attempt" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "standard" TEXT NOT NULL,
    "level" SMALLINT NOT NULL,
    "origin" TEXT NOT NULL DEFAULT 'generated',
    "paper" JSONB NOT NULL,
    "keys" JSONB NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "section_index" INTEGER NOT NULL DEFAULT 0,
    "section_start" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_at" TIMESTAMP(3),
    "result" JSONB,

    CONSTRAINT "exam_attempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "exam_attempt_user_id_started_at_idx" ON "exam_attempt"("user_id", "started_at");

-- AddForeignKey
ALTER TABLE "exam_attempt" ADD CONSTRAINT "exam_attempt_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
