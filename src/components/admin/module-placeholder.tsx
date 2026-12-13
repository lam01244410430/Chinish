import { Construction, ShoppingBag } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { AdminModule } from "@/lib/admin-modules";
import { Badge } from "./ui/badge";
import { Card, CardContent } from "./ui/card";

export async function ModulePlaceholder({ id }: { id: AdminModule["id"] }) {
  const t = await getTranslations("admin");
  const paid = id === "paid";
  const Icon = paid ? ShoppingBag : Construction;

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-semibold tracking-tight text-foreground">{t(`modules.${id}`)}</h1>
      <Card>
        <CardContent className="flex flex-col items-center gap-4 px-4 py-10 text-center sm:py-16">
          <div className="grid size-14 place-items-center rounded-xl bg-accent text-accent-foreground"><Icon className="size-6" aria-hidden /></div>
          <Badge variant="secondary" aria-disabled>{t("soon")}</Badge>
          <h2 className="text-xl font-semibold">{t(paid ? "paid.title" : "placeholder.title")}</h2>
          <p className="max-w-sm text-sm text-muted-foreground">{t(paid ? "paid.description" : "placeholder.description")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
