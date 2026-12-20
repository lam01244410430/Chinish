import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} aria-hidden className={cn("rounded-ds-control bg-ds-line motion-safe:animate-pulse", className)} />;
}
