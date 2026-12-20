"use client";

import { Switch as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Switch({ className, ...props }: ComponentProps<typeof Primitive.Root>) {
  return (
    <Primitive.Root className={cn("group inline-flex min-h-ds-target min-w-ds-target shrink-0 items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-dark disabled:cursor-not-allowed disabled:opacity-50", className)} {...props}>
      <span aria-hidden className="flex h-6 w-11 items-center rounded-full bg-ds-control p-0.5 transition-colors group-hover:bg-ds-muted group-data-[state=checked]:bg-brand-dark group-data-[state=checked]:group-hover:bg-ds-destructive">
        <Primitive.Thumb className="size-5 rounded-full bg-ds-on-brand shadow-ds-panel transition-transform data-[state=checked]:translate-x-5 rtl:data-[state=checked]:-translate-x-5" />
      </span>
    </Primitive.Root>
  );
}
