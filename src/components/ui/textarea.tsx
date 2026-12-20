import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { fieldStyles } from "./input";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(fieldStyles, "min-h-24 resize-y", className)} {...props} />;
}
