import { notFound } from "next/navigation";
import { ModulePlaceholder } from "@/components/admin/module-placeholder";
import { adminModules } from "@/lib/admin-modules";
import { requireAdminPage } from "@/lib/admin-page";

const placeholders = adminModules.filter(({ id }) => id !== "overview" && id !== "community" && id !== "audit" && id !== "paid");

export default async function ModulePage({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const entry = placeholders.find(({ id }) => id === module);
  if (!entry) notFound();
  await requireAdminPage(entry.id, entry.path);
  return <ModulePlaceholder id={entry.id} />;
}
