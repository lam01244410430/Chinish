"use client";

import { useRef } from "react";

type ReviewPlugin = { prepareSignOut?(options: Record<string, never>): Promise<void> };

export function SignOutForm({ action, label }: { action: () => Promise<void>; label: string }) {
  const status = useRef<"idle" | "syncing" | "ready">("idle");
  return (
    <form action={action} onSubmit={async (event) => {
      if (status.current === "ready") return;
      const { Capacitor } = window as Window & {
        Capacitor?: { getPlatform?: () => string; Plugins?: { ChinishReview?: ReviewPlugin } };
      };
      const review = Capacitor?.getPlatform?.() === "android" ? Capacitor.Plugins?.ChinishReview : undefined;
      if (!review?.prepareSignOut) return;
      event.preventDefault();
      if (status.current === "syncing") return;
      status.current = "syncing";
      const form = event.currentTarget;
      try {
        await review.prepareSignOut({});
      } catch {
        // The server can still sign out if the native bridge is unavailable.
      } finally {
        status.current = "ready";
        form.requestSubmit();
        status.current = "idle";
      }
    }}>
      <button type="submit" className="btn btn-ghost">{label}</button>
    </form>
  );
}
