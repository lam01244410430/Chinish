import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ShieldOff } from "lucide-react";
import { Button } from "@/components/admin/ui/button";

export default async function AccessDeniedPage() {
  const t = await getTranslations("admin");
  return (
    <div data-admin className="grid place-items-center bg-background p-6 text-foreground">
      <div className="max-w-md space-y-4 text-center">
        <ShieldOff className="mx-auto text-primary" aria-hidden />
        <h1 className="text-2xl font-semibold">{t("denied.title")}</h1>
        <p className="text-muted-foreground">{t("denied.description")}</p>
        <Button asChild variant="outline"><Link href="/">{t("backToSite")}</Link></Button>
      </div>
    </div>
  );
}
