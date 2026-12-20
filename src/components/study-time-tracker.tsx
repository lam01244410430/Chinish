"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const HEARTBEAT_MS = 30_000;
const ACTIVE_WINDOW_MS = 120_000;

function surfaceForPath(pathname: string): "lesson" | "review" | "exam" | null {
  if (pathname.startsWith("/learn/lesson/")) return "lesson";
  if (pathname === "/review") return "review";
  if (pathname.startsWith("/exam/")) return "exam";
  return null;
}

function clientId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replaceAll("-", "")
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 18)}`;
}

/** Counts only visible, recently interactive time inside lesson/review/exam surfaces. */
export function StudyTimeTracker() {
  const pathname = usePathname();
  const surface = surfaceForPath(pathname);

  useEffect(() => {
    if (!surface) return;
    const id = clientId();
    let seq = 0;
    let lastInteraction = 0;
    const markActive = () => { lastInteraction = Date.now(); };
    const events = ["pointerdown", "keydown", "wheel"] as const;
    for (const event of events) window.addEventListener(event, markActive, { passive: true });
    const resetOnHidden = () => {
      if (document.visibilityState !== "visible") lastInteraction = 0;
    };
    document.addEventListener("visibilitychange", resetOnHidden);

    const beat = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      if (Date.now() - lastInteraction > ACTIVE_WINDOW_MS) return;
      seq += 1;
      void fetch("/api/study-time/heartbeat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId: id, seq, surface }),
        keepalive: true,
      }).catch(() => undefined);
    };
    const timer = window.setInterval(beat, HEARTBEAT_MS);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", resetOnHidden);
      for (const event of events) window.removeEventListener(event, markActive);
    };
  }, [surface]);

  return null;
}
