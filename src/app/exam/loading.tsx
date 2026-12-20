import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";

export default async function ExamLoading() {
  const t = await getTranslations("exam");
  return (
    <div className="mx-auto grid max-w-6xl gap-5" role="status" aria-label={t("loading")}>
      <Skeleton className="h-36 w-full" />
      <Skeleton className="h-28 w-full" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-56 w-full" />)}
      </div>
    </div>
  );
}
