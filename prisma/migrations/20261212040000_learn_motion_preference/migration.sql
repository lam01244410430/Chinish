ALTER TABLE "user"
    ADD COLUMN "motion_off" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "motion_preference_set" BOOLEAN NOT NULL DEFAULT false;
