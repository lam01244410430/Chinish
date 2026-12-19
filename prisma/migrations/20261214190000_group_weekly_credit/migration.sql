ALTER TABLE "review_log" ADD COLUMN "request_id" UUID,
ADD COLUMN "session_id" UUID,
ADD COLUMN "next_due" TIMESTAMP(3),
ADD COLUMN "next_state" SMALLINT;

CREATE TABLE "group_credit" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "week_start" DATE NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" "group_goal_unit" NOT NULL,
    "source_key" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_credit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "review_log_user_id_request_id_key" ON "review_log"("user_id", "request_id");
CREATE INDEX "review_log_user_id_session_id_reviewed_at_idx" ON "review_log"("user_id", "session_id", "reviewed_at");
CREATE UNIQUE INDEX "group_credit_group_id_week_start_user_id_kind_source_key_key" ON "group_credit"("group_id", "week_start", "user_id", "kind", "source_key");
CREATE INDEX "group_credit_group_id_week_start_kind_idx" ON "group_credit"("group_id", "week_start", "kind");
CREATE INDEX "group_credit_user_id_idx" ON "group_credit"("user_id");

ALTER TABLE "group_credit" ADD CONSTRAINT "group_credit_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_credit" ADD CONSTRAINT "group_credit_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
