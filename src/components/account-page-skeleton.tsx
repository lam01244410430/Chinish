import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { Card, CardContent, CardHeader } from "./ui/card";
import { Skeleton } from "./ui/skeleton";

const layouts = {
  groups: { width: "max-w-5xl", columns: "lg:grid-cols-[minmax(0,1fr)_22rem]", count: 2 },
  dashboard: { width: "max-w-4xl", columns: "grid-cols-2 sm:grid-cols-4", count: 4 },
  leaderboard: { width: "max-w-4xl", columns: "", count: 2 },
  profile: { width: "max-w-xl", columns: "", count: 2 },
  auth: { width: "max-w-md", columns: "", count: 1 },
};

export function AccountPageSkeleton({ page }: { page: keyof typeof layouts }) {
  const t = useTranslations("common");
  const { width, columns, count } = layouts[page];
  return (
    <div role="status" className={cn("mx-auto grid w-full gap-5", width)}>
      <span className="sr-only">{t("loading")}</span>
      <Card aria-hidden className="bg-ds-paper">
        <CardHeader className="flex items-center gap-4">
          <Skeleton className="size-12 shrink-0" />
          <div className="grid w-full max-w-xs gap-2">
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-4 w-full" />
          </div>
        </CardHeader>
      </Card>
      <div aria-hidden className={cn("grid gap-4", columns)}>
        {Array.from({ length: count }, (_, i) => (
          <Card key={i}>
            <CardHeader><Skeleton className="h-5 w-2/3 max-w-40" /></CardHeader>
            <CardContent className="grid gap-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
