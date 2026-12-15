import { MaterialsShelf } from "@/components/materials-shelf";
import { requireUserPage } from "@/lib/session";
import { listMaterials } from "@/server/materials/library";

export default async function MaterialsPage() {
  const userId = await requireUserPage("/materials");
  const items = await listMaterials(userId);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4" data-materials-page>
      <MaterialsShelf items={items} userId={userId} />
    </div>
  );
}
