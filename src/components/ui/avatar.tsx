"use client";

import { Avatar as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Avatar({ className, ...props }: ComponentProps<typeof Primitive.Root>) {
  return <Primitive.Root className={cn("inline-flex size-ds-target shrink-0 overflow-hidden rounded-full bg-ds-paper", className)} {...props} />;
}

export function AvatarImage({ className, ...props }: ComponentProps<typeof Primitive.Image>) {
  return <Primitive.Image className={cn("size-full object-cover", className)} {...props} />;
}

export function AvatarFallback({ className, ...props }: ComponentProps<typeof Primitive.Fallback>) {
  return <Primitive.Fallback className={cn("grid size-full place-items-center bg-brand-soft text-sm font-bold text-brand-dark", className)} {...props} />;
}
