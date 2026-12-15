import { getTranslations } from "next-intl/server";
import { MaterialsShelf } from "@/components/materials-shelf";
import { requireUserPage } from "@/lib/session";
import { listMaterials } from "@/server/materials/library";

export default async function MaterialsPage() {
  const userId = await requireUserPage("/materials");
  const [items, t] = await Promise.all([
    listMaterials(userId),
    getTranslations("materials"),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4" data-materials-page>
      <h1 className="text-2xl font-extrabold">{t("title")}</h1>
      <MaterialsShelf items={items} userId={userId} />
    </div>
  );
}
