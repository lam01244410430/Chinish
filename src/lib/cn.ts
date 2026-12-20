import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const merge = extendTailwindMerge({
  extend: { theme: { spacing: ["ds-target"], text: ["ds-caption", "ds-body", "ds-title", "ds-display"] } },
});

export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs));
}
