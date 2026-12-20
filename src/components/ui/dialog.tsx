"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

export const Dialog = Primitive.Root;
export const DialogTrigger = Primitive.Trigger;
export const DialogClose = Primitive.Close;
export const DialogPortal = Primitive.Portal;

export function DialogOverlay({ className, ...props }: ComponentProps<typeof Primitive.Overlay>) {
  return <Primitive.Overlay className={cn("fixed inset-0 z-50 bg-ds-scrim motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out fade-in fade-out duration-200", className)} {...props} />;
}

export function DialogDismiss() {
  const t = useTranslations("common");
  return (
    <Primitive.Close asChild>
      <Button variant="ghost" size="icon" className="absolute end-2 top-2" aria-label={t("close")}>
        <X className="size-4" aria-hidden />
      </Button>
    </Primitive.Close>
  );
}

export function DialogContent({ className, children, ...props }: ComponentProps<typeof Primitive.Content>) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <Primitive.Content className={cn("fixed start-1/2 top-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-5 overflow-auto rounded-ds-panel border border-ds-line bg-ds-surface p-6 text-ink shadow-ds-float rtl:translate-x-1/2 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out fade-in fade-out zoom-in-95 zoom-out-95 duration-200", className)} {...props}>
        {children}
        <DialogDismiss />
      </Primitive.Content>
    </DialogPortal>
  );
}

export function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("grid gap-1 pe-10", className)} {...props} />;
}

export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-wrap justify-end gap-2", className)} {...props} />;
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof Primitive.Title>) {
  return <Primitive.Title className={cn("text-ds-title font-bold", className)} {...props} />;
}

export function DialogDescription({ className, ...props }: ComponentProps<typeof Primitive.Description>) {
  return <Primitive.Description className={cn("text-sm text-ds-muted", className)} {...props} />;
}
