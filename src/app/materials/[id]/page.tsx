import { notFound } from "next/navigation";
import { MaterialsReader } from "@/components/materials-reader";
import { requireUserPage } from "@/lib/session";
import { db } from "@/server/db";

export default async function MaterialPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await requireUserPage(`/materials/${id}`);
  const material = await db.material.findFirst({
    where: { id, ownerId: userId },
    select: { id: true, sha256: true, title: true, fileName: true, pageCount: true, lastPage: true },
  });
  if (!material) notFound();
  return (
    <MaterialsReader
      id={material.id}
      sha256={material.sha256}
      title={material.title}
      fileName={material.fileName}
      pageCount={material.pageCount}
      lastPage={material.lastPage}
      userId={userId}
    />
  );
}
