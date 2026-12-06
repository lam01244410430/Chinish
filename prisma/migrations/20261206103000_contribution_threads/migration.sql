-- CreateEnum
CREATE TYPE "contribution_reaction" AS ENUM ('LIKE', 'DISLIKE');

-- AlterTable
ALTER TABLE "word_contribution" ADD COLUMN     "parent_id" TEXT;

-- CreateTable
CREATE TABLE "word_contribution_reaction" (
    "contribution_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" "contribution_reaction" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "word_contribution_reaction_pkey" PRIMARY KEY ("contribution_id","user_id")
);

-- CreateIndex
CREATE INDEX "word_contribution_reaction_user_id_idx" ON "word_contribution_reaction"("user_id");

-- CreateIndex
CREATE INDEX "word_contribution_thread_idx" ON "word_contribution"("word_id", "parent_id", "status", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "word_contribution_word_id_id_key" ON "word_contribution"("word_id", "id");

-- AddForeignKey
ALTER TABLE "word_contribution_reaction" ADD CONSTRAINT "word_contribution_reaction_contribution_id_fkey" FOREIGN KEY ("contribution_id") REFERENCES "word_contribution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "word_contribution_reaction" ADD CONSTRAINT "word_contribution_reaction_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE word_contribution
  ADD CONSTRAINT word_contribution_parent_fkey
  FOREIGN KEY (word_id, parent_id)
  REFERENCES word_contribution (word_id, id)
  ON DELETE CASCADE;

ALTER TABLE word_contribution
  ADD CONSTRAINT word_contribution_parent_check
  CHECK (parent_id IS NULL OR (kind = 'COMMENT' AND parent_id <> id));
