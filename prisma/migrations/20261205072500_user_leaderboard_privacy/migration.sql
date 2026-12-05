-- Existing accounts remain visible until they explicitly opt out.
ALTER TABLE "user" ADD COLUMN "show_on_leaderboard" BOOLEAN NOT NULL DEFAULT true;
