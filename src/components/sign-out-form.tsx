"use client";

import { useRef } from "react";

type ReviewPlugin = { signOut(options: Record<string, never>): Promise<void> };

export function SignOutForm({ action, label }: { action: () => Promise<void>; label: string }) {
  const status = useRef<"idle" | "clearing" | "ready">("idle");
  return (
    <form action={action} onSubmit={async (event) => {
      if (status.current === "ready") return;
      const { Capacitor } = window as Window & {
        Capacitor?: { getPlatform?: () => string; Plugins?: { ChinishReview?: ReviewPlugin } };
      };
      const review = Capacitor?.getPlatform?.() === "android" ? Capacitor.Plugins?.ChinishReview : undefined;
      if (!review) return;
      event.preventDefault();
      if (status.current === "clearing") return;
      status.current = "clearing";
      const form = event.currentTarget;
      try {
        await review.signOut({});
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
