-- CreateTable
CREATE TABLE "auth_attempt" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "email_digest" TEXT,
    "ip_digest" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_attempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "auth_attempt_scope_email_digest_created_at_idx" ON "auth_attempt"("scope", "email_digest", "created_at");

-- CreateIndex
CREATE INDEX "auth_attempt_scope_ip_digest_created_at_idx" ON "auth_attempt"("scope", "ip_digest", "created_at");
