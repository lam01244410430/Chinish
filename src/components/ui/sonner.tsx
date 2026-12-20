"use client";

import { useTranslations } from "next-intl";
import { Toaster as Primitive, type ToasterProps } from "sonner";

export { toast } from "sonner";

export function Toaster(props: ToasterProps) {
  const t = useTranslations("common");
  return (
    <Primitive
      position="bottom-right"
      containerAriaLabel={t("notifications")}
      {...props}
      toastOptions={{
        ...props.toastOptions,
        closeButtonAriaLabel: t("close"),
        classNames: {
          toast: "bg-ds-surface! text-ink! border-ds-line! rounded-ds-control! shadow-ds-float!",
          description: "text-ds-muted!",
          success: "bg-ds-success-soft! text-ds-success!",
          warning: "bg-ds-warning-soft! text-ds-warning!",
          error: "bg-ds-destructive-soft! text-ds-destructive!",
          actionButton: "min-h-ds-target! min-w-ds-target! bg-brand-dark! text-ds-on-brand!",
          cancelButton: "min-h-ds-target! min-w-ds-target! bg-ds-paper! text-ink!",
          closeButton: "size-ds-target! border-ds-line! bg-ds-surface! text-ink! hover:bg-ds-paper! focus-visible:outline-brand-dark!",
          ...props.toastOptions?.classNames,
        },
      }}
    />
  );
}
