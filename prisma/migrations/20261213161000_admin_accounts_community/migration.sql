ALTER TABLE "user" ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "admin_audit_log_target_type_target_id_created_at_idx"
ON "admin_audit_log"("target_type", "target_id", "created_at");
