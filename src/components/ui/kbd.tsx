import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return <kbd className={cn("inline-flex min-h-5 min-w-5 items-center justify-center rounded-md border border-current/20 bg-ds-surface/15 px-1.5 font-mono text-ds-caption font-semibold", className)} {...props} />;
}
