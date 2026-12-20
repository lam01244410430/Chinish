import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const fieldStyles = "w-full min-h-ds-target rounded-ds-control border border-ds-control bg-ds-surface px-3 py-2 text-ds-body text-ink placeholder:text-ds-muted transition-colors enabled:hover:border-ds-muted focus-visible:border-brand-dark focus-visible:outline-2 focus-visible:outline-brand-dark aria-invalid:border-ds-destructive aria-invalid:focus-visible:outline-ds-destructive disabled:cursor-not-allowed disabled:opacity-50";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(fieldStyles, className)} {...props} />;
}
