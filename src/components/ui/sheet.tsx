"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { Dialog as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { DialogDismiss, DialogOverlay } from "./dialog";

export {
  Dialog as Sheet,
  DialogTrigger as SheetTrigger,
  DialogClose as SheetClose,
  DialogHeader as SheetHeader,
  DialogFooter as SheetFooter,
  DialogTitle as SheetTitle,
  DialogDescription as SheetDescription,
} from "./dialog";

const sheetVariants = cva("fixed z-50 flex flex-col gap-5 overflow-auto border-ds-line bg-ds-surface p-6 text-ink shadow-ds-float motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out duration-200", {
  variants: {
    side: {
      right: "inset-y-0 right-0 w-[min(100%,24rem)] border-s rounded-s-ds-panel slide-in-from-right slide-out-to-right",
      left: "inset-y-0 left-0 w-[min(100%,24rem)] border-e rounded-e-ds-panel slide-in-from-left slide-out-to-left",
      bottom: "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-ds-panel border-t slide-in-from-bottom slide-out-to-bottom",
      top: "inset-x-0 top-0 max-h-[85dvh] rounded-b-ds-panel border-b slide-in-from-top slide-out-to-top",
    },
  },
  defaultVariants: { side: "right" },
});

export function SheetContent({ className, side, children, ...props }: ComponentProps<typeof Primitive.Content> & VariantProps<typeof sheetVariants>) {
  return (
    <Primitive.Portal>
      <DialogOverlay />
      <Primitive.Content className={cn(sheetVariants({ side }), className)} {...props}>
        {children}
        <DialogDismiss />
      </Primitive.Content>
    </Primitive.Portal>
  );
}
