-- CreateTable
CREATE TABLE "material_annotation" (
    "material_id" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "strokes" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_annotation_pkey" PRIMARY KEY ("material_id","page")
);

-- AddForeignKey
ALTER TABLE "material_annotation" ADD CONSTRAINT "material_annotation_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "material"("id") ON DELETE CASCADE ON UPDATE CASCADE;
