import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import React, { type ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const buttonVariants = cva(
  "inline-flex min-h-ds-target min-w-ds-target shrink-0 items-center justify-center gap-2 rounded-ds-control border border-transparent font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-dark disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-brand-dark text-ds-on-brand shadow-ds-panel hover:bg-ds-destructive active:bg-ds-destructive/90",
        secondary: "bg-ds-paper text-ink hover:bg-ds-line active:bg-ds-line/75",
        outline: "border-ds-control bg-ds-surface text-ink hover:bg-ds-paper active:bg-ds-line",
        ghost: "text-ink hover:bg-ds-paper active:bg-ds-line",
        destructive: "bg-ds-destructive text-ds-on-brand hover:bg-ds-destructive/90 active:bg-ds-destructive/80",
        link: "text-brand-dark underline-offset-4 hover:underline active:text-ds-destructive",
      },
      size: {
        sm: "px-3 text-sm",
        md: "px-4 text-sm",
        lg: "min-h-12 px-6 text-ds-body",
        icon: "size-ds-target p-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = VariantProps<typeof buttonVariants> & (
  | (ComponentProps<"button"> & { asChild?: false; loading?: boolean })
  | (ComponentProps<typeof Slot> & { asChild: true; loading?: never })
);

export function Button(props: ButtonProps) {
  if (props.asChild) {
    const { asChild, variant, size, className, ...rest } = props;
    return <Slot {...rest} className={cn(buttonVariants({ variant, size }), className)} />;
  }
  const { asChild, variant, size, className, type = "button", loading, disabled, children, ...rest } = props;
  return (
    <button {...rest} type={type} disabled={disabled || loading} aria-busy={loading || rest["aria-busy"]} className={cn(buttonVariants({ variant, size }), className)}>
      {loading && <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
