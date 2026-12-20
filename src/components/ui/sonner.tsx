"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { Toaster as Primitive, type ToasterProps } from "sonner";

export { toast } from "sonner";

const mobileViewport = "(width < 40rem)";

function subscribeToViewport(onChange: () => void) {
  const query = window.matchMedia(mobileViewport);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function Toaster(props: ToasterProps) {
  const t = useTranslations("common");
  const mobile = useSyncExternalStore(subscribeToViewport, () => window.matchMedia(mobileViewport).matches, () => false);
  return (
    <Primitive
      position={mobile ? "top-center" : "bottom-right"}
      containerAriaLabel={t("notifications")}
      {...props}
      toastOptions={{
        ...props.toastOptions,
        closeButtonAriaLabel: t("close"),
        classNames: {
          toast: "bg-(--ds-toast-surface)! text-(color:--ds-toast-ink)! border-ds-line! rounded-ds-control! shadow-ds-float! [--ds-toast-surface:var(--color-ds-surface)] [--ds-toast-ink:var(--color-ink)] has-[[data-close-button]]:min-h-16 has-[[data-close-button]]:pe-16!",
          description: "text-ds-muted!",
          success: "data-[type=success]:[--ds-toast-surface:var(--color-ds-success-soft)] data-[type=success]:[--ds-toast-ink:var(--color-ds-success)]",
          warning: "data-[type=warning]:[--ds-toast-surface:var(--color-ds-warning-soft)] data-[type=warning]:[--ds-toast-ink:var(--color-ds-warning)]",
          error: "data-[type=error]:[--ds-toast-surface:var(--color-ds-destructive-soft)] data-[type=error]:[--ds-toast-ink:var(--color-ds-destructive)]",
          info: "data-[type=info]:[--ds-toast-surface:var(--color-ds-info-soft)] data-[type=info]:[--ds-toast-ink:var(--color-ds-info)]",
          actionButton: "min-h-ds-target! min-w-ds-target! bg-brand-dark! text-ds-on-brand!",
          cancelButton: "min-h-ds-target! min-w-ds-target! bg-ds-paper! text-ink!",
          closeButton: "start-auto! end-2! top-2! transform-none! size-ds-target! border-ds-line! bg-(--ds-toast-surface)! text-(color:--ds-toast-ink)! hover:bg-ds-paper! focus-visible:outline-2! focus-visible:outline-brand-dark!",
          ...props.toastOptions?.classNames,
        },
      }}
    />
  );
}
