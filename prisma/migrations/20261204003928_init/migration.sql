-- CreateTable
CREATE TABLE "word" (
    "id" TEXT NOT NULL,
    "simplified" TEXT NOT NULL,
    "traditional" TEXT NOT NULL,
    "pinyin_numbered" TEXT NOT NULL,
    "pinyin_marks" TEXT NOT NULL,
    "pinyin_plain" TEXT NOT NULL,
    "pos" TEXT[],
    "meaning_en" TEXT[],
    "meaning_vi" TEXT[],
    "gloss_en" TEXT[],
    "gloss_vi" TEXT[],
    "search_en" TEXT NOT NULL DEFAULT '',
    "search_vi" TEXT NOT NULL DEFAULT '',
    "hsk_level" SMALLINT,
    "source" TEXT NOT NULL,

    CONSTRAINT "word_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hsk_term" (
    "id" TEXT NOT NULL,
    "word_id" TEXT NOT NULL,
    "level" SMALLINT NOT NULL,
    "level_label" TEXT NOT NULL,
    "simplified_raw" TEXT NOT NULL,
    "traditional_raw" TEXT NOT NULL,
    "pinyin_raw" TEXT NOT NULL,
    "pos" TEXT NOT NULL,
    "web_no" INTEGER,
    "variants" JSONB,
    "cedict_keys" TEXT[],
    "is_affix_example" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "hsk_term_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "example" (
    "id" TEXT NOT NULL,
    "word_id" TEXT NOT NULL,
    "text_zh" TEXT NOT NULL,
    "pinyin" TEXT,
    "translation_en" TEXT,
    "translation_vi" TEXT,
    "source" TEXT NOT NULL,
    "source_ref" TEXT,

    CONSTRAINT "example_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_run" (
    "id" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL,
    "finished_at" TIMESTAMP(3) NOT NULL,
    "hsk_commit" TEXT NOT NULL,
    "cedict_date" TEXT NOT NULL,
    "counts" JSONB NOT NULL,
    "discrepancies" JSONB NOT NULL,

    CONSTRAINT "import_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "email_verified" TIMESTAMP(3),
    "name" TEXT,
    "image" TEXT,
    "locale" TEXT NOT NULL DEFAULT 'vi',
    "password_hash" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account" (
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_account_id" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "account_pkey" PRIMARY KEY ("provider","provider_account_id")
);

-- CreateTable
CREATE TABLE "session" (
    "session_token" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "verification_token" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verification_token_pkey" PRIMARY KEY ("identifier","token")
);

-- CreateTable
CREATE TABLE "unit" (
    "id" TEXT NOT NULL,
    "level" SMALLINT NOT NULL,
    "index" INTEGER NOT NULL,

    CONSTRAINT "unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson" (
    "id" TEXT NOT NULL,
    "unit_id" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "path_order" INTEGER NOT NULL,

    CONSTRAINT "lesson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_word" (
    "lesson_id" TEXT NOT NULL,
    "hsk_term_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "lesson_word_pkey" PRIMARY KEY ("lesson_id","hsk_term_id")
);

-- CreateTable
CREATE TABLE "lesson_attempt" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "lesson_id" TEXT NOT NULL,
    "exercises" JSONB NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "total" INTEGER NOT NULL,
    "correct" INTEGER NOT NULL DEFAULT 0,
    "score" DECIMAL(4,3) NOT NULL DEFAULT 0,
    "passed" BOOLEAN NOT NULL DEFAULT false,
    "xp_earned" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "lesson_attempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_progress" (
    "user_id" TEXT NOT NULL,
    "lesson_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "best_score" DECIMAL(4,3) NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "lesson_progress_pkey" PRIMARY KEY ("user_id","lesson_id")
);

-- CreateTable
CREATE TABLE "user_progress" (
    "user_id" TEXT NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "streak_current" INTEGER NOT NULL DEFAULT 0,
    "streak_longest" INTEGER NOT NULL DEFAULT 0,
    "last_active_utc_date" DATE,

    CONSTRAINT "user_progress_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "review_card" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "word_id" TEXT NOT NULL,
    "due" TIMESTAMP(3) NOT NULL,
    "stability" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "difficulty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "elapsed_days" INTEGER NOT NULL DEFAULT 0,
    "scheduled_days" INTEGER NOT NULL DEFAULT 0,
    "learning_steps" INTEGER NOT NULL DEFAULT 0,
    "reps" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "state" SMALLINT NOT NULL DEFAULT 0,
    "last_review" TIMESTAMP(3),
    "origin" TEXT NOT NULL,

    CONSTRAINT "review_card_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_log" (
    "id" TEXT NOT NULL,
    "card_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "rating" SMALLINT NOT NULL,
    "state" SMALLINT NOT NULL,
    "due" TIMESTAMP(3) NOT NULL,
    "stability" DOUBLE PRECISION NOT NULL,
    "difficulty" DOUBLE PRECISION NOT NULL,
    "elapsed_days" INTEGER NOT NULL,
    "scheduled_days" INTEGER NOT NULL,
    "reviewed_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "review_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "word_simplified_idx" ON "word"("simplified");

-- CreateIndex
CREATE INDEX "word_traditional_idx" ON "word"("traditional");

-- CreateIndex
CREATE INDEX "word_pinyin_plain_idx" ON "word"("pinyin_plain");

-- CreateIndex
CREATE INDEX "word_hsk_level_idx" ON "word"("hsk_level");

-- CreateIndex
CREATE UNIQUE INDEX "word_simplified_traditional_pinyin_numbered_key" ON "word"("simplified", "traditional", "pinyin_numbered");

-- CreateIndex
CREATE INDEX "hsk_term_level_id_idx" ON "hsk_term"("level", "id");

-- CreateIndex
CREATE INDEX "hsk_term_word_id_idx" ON "hsk_term"("word_id");

-- CreateIndex
CREATE INDEX "example_word_id_idx" ON "example"("word_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "session_session_token_key" ON "session"("session_token");

-- CreateIndex
CREATE UNIQUE INDEX "unit_level_index_key" ON "unit"("level", "index");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_path_order_key" ON "lesson"("path_order");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_unit_id_index_key" ON "lesson"("unit_id", "index");

-- CreateIndex
CREATE INDEX "lesson_attempt_user_id_lesson_id_completed_at_idx" ON "lesson_attempt"("user_id", "lesson_id", "completed_at");

-- CreateIndex
CREATE INDEX "review_card_user_id_due_idx" ON "review_card"("user_id", "due");

-- CreateIndex
CREATE UNIQUE INDEX "review_card_user_id_word_id_key" ON "review_card"("user_id", "word_id");

-- CreateIndex
CREATE INDEX "review_log_user_id_reviewed_at_idx" ON "review_log"("user_id", "reviewed_at");

-- AddForeignKey
ALTER TABLE "hsk_term" ADD CONSTRAINT "hsk_term_word_id_fkey" FOREIGN KEY ("word_id") REFERENCES "word"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "example" ADD CONSTRAINT "example_word_id_fkey" FOREIGN KEY ("word_id") REFERENCES "word"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson" ADD CONSTRAINT "lesson_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_word" ADD CONSTRAINT "lesson_word_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_word" ADD CONSTRAINT "lesson_word_hsk_term_id_fkey" FOREIGN KEY ("hsk_term_id") REFERENCES "hsk_term"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_attempt" ADD CONSTRAINT "lesson_attempt_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_attempt" ADD CONSTRAINT "lesson_attempt_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_progress" ADD CONSTRAINT "user_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_card" ADD CONSTRAINT "review_card_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_card" ADD CONSTRAINT "review_card_word_id_fkey" FOREIGN KEY ("word_id") REFERENCES "word"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_log" ADD CONSTRAINT "review_log_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "review_card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_log" ADD CONSTRAINT "review_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
