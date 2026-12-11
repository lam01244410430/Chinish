ALTER TABLE "review_card" ADD COLUMN "saved_at" TIMESTAMP(3);

CREATE INDEX "review_card_user_id_saved_at_id_idx" ON "review_card"("user_id", "saved_at" DESC, "id" DESC);
