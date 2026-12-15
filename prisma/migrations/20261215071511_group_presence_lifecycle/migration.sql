-- CreateEnum
CREATE TYPE "group_activity" AS ENUM ('LOBBY', 'LESSON', 'REVIEW', 'EXAM', 'DICTIONARY', 'DOCUMENT');

-- AlterTable
ALTER TABLE "group_connection" ADD COLUMN     "activity" "group_activity" NOT NULL DEFAULT 'LOBBY',
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "study_group" ADD COLUMN     "owner_since" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "study_group" SET "owner_since" = "created_at";
