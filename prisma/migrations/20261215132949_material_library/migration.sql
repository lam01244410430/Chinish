-- CreateEnum
CREATE TYPE "material_status" AS ENUM ('PENDING', 'READY');

-- CreateTable
CREATE TABLE "material" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "page_count" INTEGER,
    "sha256" TEXT,
    "storage_key" TEXT NOT NULL,
    "status" "material_status" NOT NULL DEFAULT 'PENDING',
    "rights_confirmed_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ready_at" TIMESTAMP(3),

    CONSTRAINT "material_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_progress" (
    "user_id" TEXT NOT NULL,
    "material_id" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_progress_pkey" PRIMARY KEY ("user_id","material_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "material_storage_key_key" ON "material"("storage_key");

-- CreateIndex
CREATE INDEX "material_owner_id_status_idx" ON "material"("owner_id", "status");

-- AddForeignKey
ALTER TABLE "material" ADD CONSTRAINT "material_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_progress" ADD CONSTRAINT "material_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_progress" ADD CONSTRAINT "material_progress_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "material"("id") ON DELETE CASCADE ON UPDATE CASCADE;
