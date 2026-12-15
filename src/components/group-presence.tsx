"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { activityForPath } from "@/lib/group-activity";
import { HEARTBEAT_MS } from "@/server/groups/presence-config";
import { GROUP_CHANGED_KEY } from "./group-shared";

const CONNECTION_KEY = "chinish:presence:conn";

export function GroupPresence({ groupId }: { groupId: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const activity = activityForPath(pathname);
  const refreshed = useRef(false);
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === GROUP_CHANGED_KEY) router.refresh();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [router]);

  useEffect(() => {
    if (!groupId) return;
    let running = true;
    let interval: ReturnType<typeof setInterval> | null = null;
    let connectionId = sessionStorage.getItem(CONNECTION_KEY);
    if (!connectionId) {
      connectionId = crypto.randomUUID();
      sessionStorage.setItem(CONNECTION_KEY, connectionId);
    }

    const stopInterval = () => {
      if (interval) clearInterval(interval);
      interval = null;
    };

    const sendHeartbeat = async () => {
      if (!running || document.visibilityState !== "visible") return;
      try {
        const response = await fetch(`/api/groups/${encodeURIComponent(groupId)}/presence`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ connectionId, activity }),
          cache: "no-store",
          keepalive: false,
        });
        if (!running) return;
        if (response.status === 403 || response.status === 404) {
          running = false;
          stopInterval();
          router.refresh();
          return;
        }
        if (response.ok && !refreshed.current && pathnameRef.current.startsWith("/groups/")) {
          refreshed.current = true;
          router.refresh();
        }
      } catch {
        // A later heartbeat can recover from transient network errors.
      }
    };

    const startInterval = () => {
      stopInterval();
      if (running && document.visibilityState === "visible") {
        interval = setInterval(() => void sendHeartbeat(), HEARTBEAT_MS);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void sendHeartbeat();
        startInterval();
      } else {
        stopInterval();
      }
    };

    const onPageHide = () => {
      navigator.sendBeacon(
        `/api/groups/${encodeURIComponent(groupId)}/presence/leave`,
        new Blob([JSON.stringify({ connectionId })], { type: "application/json" }),
      );
    };

    void sendHeartbeat();
    startInterval();
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      running = false;
      stopInterval();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [activity, groupId, router]);

  return null;
}
