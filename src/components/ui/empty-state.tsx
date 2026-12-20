import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

type EmptyStateProps = Omit<ComponentProps<"div">, "children" | "title"> & {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
};

export function EmptyState({ title, description, icon, action, className, ...props }: EmptyStateProps) {
  return (
    <div className={cn("grid justify-items-center gap-3 rounded-ds-panel border border-dashed border-ds-control bg-ds-paper p-6 text-center text-ink sm:p-8", className)} {...props}>
      {icon && <div aria-hidden className="grid size-12 place-items-center rounded-ds-control bg-ds-surface text-brand-dark">{icon}</div>}
      <h3 className="text-ds-title font-bold">{title}</h3>
      {description && <p className="max-w-sm text-sm text-ds-muted">{description}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
