"use client";

import { Tabs as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const Tabs = Primitive.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof Primitive.List>) {
  return <Primitive.List className={cn("inline-flex max-w-full flex-wrap items-center gap-1 rounded-ds-control border border-ds-line bg-ds-paper p-1 data-[orientation=vertical]:flex-col", className)} {...props} />;
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof Primitive.Trigger>) {
  return <Primitive.Trigger className={cn("min-h-ds-target min-w-ds-target rounded-ds-control px-3 text-sm font-semibold text-ds-muted transition-colors hover:bg-ds-surface/70 active:bg-ds-line focus-visible:outline-2 focus-visible:outline-brand-dark disabled:cursor-not-allowed disabled:opacity-50 data-[state=active]:bg-ds-surface data-[state=active]:text-brand-dark data-[state=active]:shadow-ds-panel", className)} {...props} />;
}

export function TabsContent({ className, ...props }: ComponentProps<typeof Primitive.Content>) {
  return <Primitive.Content className={cn("mt-3 rounded-ds-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-dark", className)} {...props} />;
}
