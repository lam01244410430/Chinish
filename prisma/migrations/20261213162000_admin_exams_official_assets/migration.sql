CREATE INDEX "exam_attempt_origin_started_at_id_idx"
ON "exam_attempt"("origin", "started_at" DESC, "id" DESC);

CREATE TABLE "official_paper_override" (
    "paper_id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "blob_ready" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "official_paper_override_pkey" PRIMARY KEY ("paper_id")
);
