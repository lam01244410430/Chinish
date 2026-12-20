import { Check } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Checkbox({ className, ...props }: Omit<ComponentProps<"input">, "type">) {
  return (
    <span className="relative grid size-ds-target shrink-0 place-items-center">
      <input
        {...props}
        type="checkbox"
        className={cn("peer absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-ds-control outline-none disabled:cursor-not-allowed", className)}
      />
      <span aria-hidden className="pointer-events-none grid size-5 place-items-center rounded border border-ds-control bg-ds-surface text-transparent peer-hover:border-brand-dark peer-checked:border-brand-dark peer-checked:bg-brand-dark peer-checked:text-ds-on-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-dark peer-disabled:opacity-50">
        <Check className="size-4" />
      </span>
    </span>
  );
}
