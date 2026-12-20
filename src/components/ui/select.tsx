"use client";

import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { Select as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { fieldStyles } from "./input";

export const Select = Primitive.Root;
export const SelectValue = Primitive.Value;
export const SelectGroup = Primitive.Group;

export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <div className="relative">
      <select className={cn(fieldStyles, "appearance-none pe-7", className)} {...props} />
      <ChevronDown className="pointer-events-none absolute end-2 top-1/2 size-4 -translate-y-1/2 text-ds-muted" aria-hidden />
    </div>
  );
}

export function SelectTrigger({ className, children, ...props }: ComponentProps<typeof Primitive.Trigger>) {
  return (
    <Primitive.Trigger className={cn(fieldStyles, "flex items-center justify-between gap-2 text-start data-[placeholder]:text-ds-muted [&>span:first-child]:truncate", className)} {...props}>
      {children}
      <Primitive.Icon asChild><ChevronDown className="size-4 shrink-0 text-ds-muted" aria-hidden /></Primitive.Icon>
    </Primitive.Trigger>
  );
}

export function SelectContent({ className, children, position = "popper", sideOffset = 5, ...props }: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Content position={position} sideOffset={sideOffset} className={cn("z-60 max-h-[var(--radix-select-content-available-height)] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-ds-control border border-ds-line bg-ds-surface text-ink shadow-ds-float motion-safe:animate-in fade-in zoom-in-95 duration-150", className)} {...props}>
        <Primitive.ScrollUpButton className="flex h-ds-target items-center justify-center"><ChevronUp className="size-4" aria-hidden /></Primitive.ScrollUpButton>
        <Primitive.Viewport className="p-1">{children}</Primitive.Viewport>
        <Primitive.ScrollDownButton className="flex h-ds-target items-center justify-center"><ChevronDown className="size-4" aria-hidden /></Primitive.ScrollDownButton>
      </Primitive.Content>
    </Primitive.Portal>
  );
}

export function SelectLabel({ className, ...props }: ComponentProps<typeof Primitive.Label>) {
  return <Primitive.Label className={cn("px-3 py-1.5 text-ds-caption font-bold text-ds-muted", className)} {...props} />;
}

export function SelectItem({ className, children, ...props }: ComponentProps<typeof Primitive.Item>) {
  return (
    <Primitive.Item className={cn("relative flex min-h-ds-target cursor-default select-none items-center rounded-lg py-2 ps-3 pe-9 text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-ds-paper data-[state=checked]:font-semibold data-[state=checked]:text-brand-dark", className)} {...props}>
      <Primitive.ItemText>{children}</Primitive.ItemText>
      <Primitive.ItemIndicator className="absolute end-3"><Check className="size-4" aria-hidden /></Primitive.ItemIndicator>
    </Primitive.Item>
  );
}
