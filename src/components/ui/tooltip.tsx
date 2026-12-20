"use client";

import { Tooltip as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const Tooltip = Primitive.Root;
export const TooltipProvider = Primitive.Provider;
export const TooltipTrigger = Primitive.Trigger;

export function TooltipContent({ className, sideOffset = 6, children, ...props }: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Content sideOffset={sideOffset} className={cn("z-60 max-w-60 rounded-lg bg-ink px-3 py-2 text-ds-caption text-ds-on-brand shadow-ds-float motion-safe:animate-in fade-in zoom-in-95 duration-150", className)} {...props}>
        {children}
        <Primitive.Arrow className="fill-ink" />
      </Primitive.Content>
    </Primitive.Portal>
  );
}
