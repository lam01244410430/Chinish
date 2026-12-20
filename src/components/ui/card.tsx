import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const cardStyles = "rounded-ds-panel border border-ds-line bg-ds-surface text-ink shadow-ds-panel";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn(cardStyles, className)} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("grid gap-1 p-5 sm:p-6", className)} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentProps<"h2">) {
  return <h2 className={cn("text-ds-title font-bold", className)} {...props} />;
}

export function CardDescription({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("text-sm text-ds-muted", className)} {...props} />;
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("p-5 pt-0 sm:p-6 sm:pt-0", className)} {...props} />;
}

export function CardFooter({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-wrap gap-2 p-5 pt-0 sm:p-6 sm:pt-0", className)} {...props} />;
}
