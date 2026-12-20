"use client";

import { useLinkStatus } from "next/link";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function LearnPendingSkeleton({ label }: { label: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;

  return (
    <div data-learn-pending role="status" aria-label={label} className="pointer-events-none absolute inset-x-0 top-full mx-auto mt-3 grid max-w-4xl gap-4">
      <Card className="grid gap-4 p-4">
        <Skeleton className="h-8 w-40" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="h-ds-target w-14" />)}
        </div>
      </Card>
      <Card className="grid gap-4 p-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-72 w-full" />
      </Card>
    </div>
  );
}
