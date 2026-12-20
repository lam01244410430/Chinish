import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function DictionaryResultsSkeleton({ label }: { label: string }) {
  return (
    <Card className="grid gap-5 p-5" role="status" aria-label={label} aria-busy="true">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center gap-4">
          <Skeleton className="size-11" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </Card>
  );
}
