-- Study groups and active learning-minute heartbeats. Segments are immutable
-- 30-second ledger rows keyed by the client session sequence so retries do not count twice.
BEGIN;
CREATE TYPE "study_group_role" AS ENUM ('OWNER', 'MEMBER');
CREATE TYPE "study_surface" AS ENUM ('LESSON', 'REVIEW', 'EXAM');

CREATE TABLE "study_group" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "invite_code" TEXT NOT NULL,
  "weekly_goal_minutes" INTEGER NOT NULL,
  "is_public" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "study_group_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "study_group_name_check" CHECK (char_length(btrim("name")) BETWEEN 3 AND 60),
  CONSTRAINT "study_group_weekly_goal_check" CHECK ("weekly_goal_minutes" BETWEEN 60 AND 10000)
);
CREATE UNIQUE INDEX "study_group_invite_code_key" ON "study_group"("invite_code");
CREATE INDEX "study_group_public_created_idx" ON "study_group"("is_public", "created_at");

CREATE TABLE "study_group_member" (
  "group_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "role" "study_group_role" NOT NULL DEFAULT 'MEMBER',
  "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "study_group_member_pkey" PRIMARY KEY ("group_id", "user_id"),
  CONSTRAINT "study_group_member_group_id_fkey" FOREIGN KEY ("group_id")
    REFERENCES "study_group"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "study_group_member_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "study_group_member_user_idx" ON "study_group_member"("user_id", "joined_at");
CREATE INDEX "study_group_member_group_role_idx" ON "study_group_member"("group_id", "role");

CREATE TABLE "study_time_segment" (
  "user_id" TEXT NOT NULL,
  "client_id" TEXT NOT NULL,
  "seq" INTEGER NOT NULL,
  "surface" "study_surface" NOT NULL,
  "seconds" INTEGER NOT NULL DEFAULT 30,
  "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "study_time_segment_pkey" PRIMARY KEY ("user_id", "client_id", "seq"),
  CONSTRAINT "study_time_segment_seconds_check" CHECK ("seconds" BETWEEN 1 AND 60),
  CONSTRAINT "study_time_segment_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "study_time_segment_user_occurred_idx" ON "study_time_segment"("user_id", "occurred_at");
CREATE INDEX "study_time_segment_occurred_idx" ON "study_time_segment"("occurred_at");
COMMIT;
