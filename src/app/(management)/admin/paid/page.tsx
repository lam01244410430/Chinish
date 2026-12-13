import { ModulePlaceholder } from "@/components/admin/module-placeholder";
import { requireAdminPage } from "@/lib/admin-page";

export default async function PaidPage() {
  await requireAdminPage("paid", "/admin/paid");
  return <ModulePlaceholder id="paid" />;
}
