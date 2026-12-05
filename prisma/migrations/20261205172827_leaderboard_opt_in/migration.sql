-- AlterTable
ALTER TABLE "user" ALTER COLUMN "show_on_leaderboard" SET DEFAULT false;

-- Existing learners must opt in again before their profile can appear publicly.
UPDATE "user" SET "show_on_leaderboard" = false;
