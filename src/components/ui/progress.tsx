"use client";

import { Progress as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Progress({ className, value = null, max = 100, ...props }: Omit<ComponentProps<typeof Primitive.Root>, "children">) {
  const limit = Number.isFinite(max) && max > 0 ? max : 100;
  const current = value !== null && Number.isFinite(value) ? Math.min(limit, Math.max(0, value)) : null;
  return (
    <Primitive.Root value={current} max={limit} className={cn("h-2.5 w-full overflow-hidden rounded-full bg-ds-line", className)} {...props}>
      <Primitive.Indicator
        className="h-full rounded-full bg-brand-dark transition-[width] duration-300 data-[state=indeterminate]:motion-safe:animate-pulse"
        style={{ width: current === null ? "35%" : `${(current / limit) * 100}%` }}
      />
    </Primitive.Root>
  );
}
