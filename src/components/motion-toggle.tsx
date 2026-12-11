"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setMotionEnabled } from "@/app/learn/actions";

/** Local key for guests / the immediate source of truth before login sync. */
const STORAGE_KEY = "chinish-motion";

/** Server value wins when set; otherwise the stored local value; otherwise
 * the OS reduced-motion setting decides the first-visit default. */
function resolveInitial(serverValue: boolean | null): boolean {
  if (serverValue != null) return serverValue;
  if (typeof window === "undefined") return true;
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === "on") return true;
  if (stored === "off") return false;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Learn world-motion toggle. OFF truly stops the animation: it puts a
 * `motion-off` class on <html> and the world CSS sets `animation: none` on
 * every world animation and hides the animated particles. The choice is
 * persisted in localStorage immediately and on the account when signed in
 * (server value wins on the next login). */
export function MotionToggle({ serverValue }: { serverValue: boolean | null }) {
  const t = useTranslations("learn");
  // First render must match the server HTML: browser-only sources
  // (localStorage / matchMedia) are resolved in the mount effect below.
  const [on, setOn] = useState(serverValue ?? true);
  const [, startTransition] = useTransition();

  // Re-resolve after mount: localStorage / matchMedia only exist in the browser.
  useEffect(() => {
    setOn(resolveInitial(serverValue));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("motion-off", !on);
  }, [on]);

  return (
    <div className="learn-motion-toggle">
      <span>{t("motion")}</span>
      <button
        type="button"
        className="learn-switch"
        role="switch"
        aria-checked={on}
        aria-label={t("motion")}
        data-testid="motion-toggle"
        onClick={() => {
          const next = !on;
          setOn(next);
          try {
            window.localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
          } catch {
            // Private mode / blocked storage: the toggle still works for this visit.
          }
          startTransition(async () => {
            try {
              await setMotionEnabled(next);
            } catch {
              // Account sync failure must not undo the local toggle.
            }
          });
        }}
      >
        <span className="learn-switch-knob" />
      </button>
      <span className="learn-switch-state">{on ? t("motionOn") : t("motionOff")}</span>
    </div>
  );
}
