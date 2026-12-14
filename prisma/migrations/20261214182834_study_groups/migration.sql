-- CreateEnum
CREATE TYPE "group_visibility" AS ENUM ('PRIVATE', 'PUBLIC');

-- CreateEnum
CREATE TYPE "group_status" AS ENUM ('ACTIVE', 'EMPTY_PENDING');

-- CreateEnum
CREATE TYPE "group_goal_unit" AS ENUM ('MINUTES', 'LESSONS', 'WORDS');

-- CreateEnum
CREATE TYPE "group_leave_reason" AS ENUM ('LEFT', 'REMOVED');

-- CreateTable
CREATE TABLE "study_group" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "visibility" "group_visibility" NOT NULL DEFAULT 'PRIVATE',
    "capacity" SMALLINT NOT NULL DEFAULT 100,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "owner_id" TEXT NOT NULL,
    "status" "group_status" NOT NULL DEFAULT 'ACTIVE',
    "empty_since" TIMESTAMP(3),
    "delete_after" TIMESTAMP(3),
    "lifecycle_version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "study_group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_member" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "alias" TEXT,
    "allow_nudge" BOOLEAN NOT NULL DEFAULT true,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMP(3),
    "left_reason" "group_leave_reason",

    CONSTRAINT "group_member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_block" (
    "group_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,

    CONSTRAINT "group_block_pkey" PRIMARY KEY ("group_id","user_id")
);

-- CreateTable
CREATE TABLE "group_invite" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "code_digest" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "group_invite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_goal" (
    "group_id" TEXT NOT NULL,
    "week_start" DATE NOT NULL,
    "unit" "group_goal_unit" NOT NULL,
    "target" INTEGER NOT NULL,

    CONSTRAINT "group_goal_pkey" PRIMARY KEY ("group_id","week_start")
);

-- CreateTable
CREATE TABLE "group_event" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "actor_id" TEXT,
    "type" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_connection" (
    "group_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "connection_id" TEXT NOT NULL,
    "valid_until" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "group_connection_pkey" PRIMARY KEY ("group_id","user_id","connection_id")
);

-- CreateTable
CREATE TABLE "group_join_attempt" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "ip_digest" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_join_attempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "study_group_visibility_created_at_id_idx" ON "study_group"("visibility", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "study_group_delete_after_idx" ON "study_group"("delete_after");

-- CreateIndex
CREATE INDEX "group_member_group_id_left_at_idx" ON "group_member"("group_id", "left_at");

-- CreateIndex
CREATE INDEX "group_member_user_id_joined_at_idx" ON "group_member"("user_id", "joined_at");

-- CreateIndex
CREATE INDEX "group_invite_group_id_idx" ON "group_invite"("group_id");

-- CreateIndex
CREATE INDEX "group_event_group_id_created_at_idx" ON "group_event"("group_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "group_connection_group_id_valid_until_idx" ON "group_connection"("group_id", "valid_until");

-- CreateIndex
CREATE INDEX "group_join_attempt_user_id_created_at_idx" ON "group_join_attempt"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "group_join_attempt_ip_digest_created_at_idx" ON "group_join_attempt"("ip_digest", "created_at");

-- AddForeignKey
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_block" ADD CONSTRAINT "group_block_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_block" ADD CONSTRAINT "group_block_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_invite" ADD CONSTRAINT "group_invite_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_goal" ADD CONSTRAINT "group_goal_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_event" ADD CONSTRAINT "group_event_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_connection" ADD CONSTRAINT "group_connection_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_connection" ADD CONSTRAINT "group_connection_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "group_member_one_active_room" ON "group_member"("user_id") WHERE "left_at" IS NULL;
CREATE UNIQUE INDEX "group_invite_active_code" ON "group_invite"("code_digest") WHERE "revoked_at" IS NULL;
ALTER TABLE "study_group" ADD CONSTRAINT "study_group_capacity_range" CHECK ("capacity" BETWEEN 2 AND 100);
ALTER TABLE "group_goal" ADD CONSTRAINT "group_goal_target_positive" CHECK ("target" BETWEEN 1 AND 100000);
