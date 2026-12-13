import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/admin/ui/button";

export async function DictionaryPagination({ page, hasNext, path, filters, label }: {
  page: number; hasNext: boolean; path: string; filters?: Record<string, string>; label: string;
}) {
  if (!hasNext && page === 1) return null;
  const t = await getTranslations("admin.dictionary");
  const href = (target: number) => `${path}?${new URLSearchParams({ ...filters, page: String(target) })}`;
  return (
    <nav aria-label={label} className="flex flex-wrap justify-end gap-2">
      {page > 1 && <Button asChild variant="outline"><Link href={href(page - 1)}>{t("previous")}</Link></Button>}
      {hasNext && <Button asChild variant="outline"><Link href={href(page + 1)}>{t("next")}</Link></Button>}
    </nav>
  );
}
