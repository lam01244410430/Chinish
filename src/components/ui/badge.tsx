import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const badgeVariants = cva("inline-flex w-fit items-center gap-1 rounded-full border border-transparent px-2.5 py-0.5 text-ds-caption font-semibold", {
  variants: {
    variant: {
      brand: "bg-brand-soft text-brand-dark",
      muted: "bg-ds-paper text-ds-muted",
      success: "bg-ds-success-soft text-ds-success",
      warning: "bg-ds-warning-soft text-ds-warning",
      destructive: "bg-ds-destructive-soft text-ds-destructive",
      outline: "border-ds-line text-ink",
    },
  },
  defaultVariants: { variant: "brand" },
});

export function Badge({ className, variant, ...props }: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
