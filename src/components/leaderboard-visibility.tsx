"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setLeaderboardVisibility } from "@/app/profile/actions";

export function LeaderboardVisibility({ initialVisible }: { initialVisible: boolean }) {
  const t = useTranslations("profile");
  const [visible, setVisible] = useState(initialVisible);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-2 border-t border-line pt-4">
      <label className="flex cursor-pointer items-start gap-3 text-sm font-semibold">
        <input
          type="checkbox"
          className="mt-0.5 h-5 w-5 shrink-0 accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          checked={visible}
          disabled={pending}
          onChange={(event) => {
            const next = event.target.checked;
            const previous = visible;
            setVisible(next);
            setError(false);
            startTransition(async () => {
              try {
                await setLeaderboardVisibility(next);
              } catch {
                setVisible(previous);
                setError(true);
              }
            });
          }}
        />
        {t("showOnLeaderboard")}
      </label>
      <p className="text-sm text-muted">{t("leaderboardPrivacy")}</p>
      {pending && <p role="status" className="text-sm text-muted">{t("savingPrivacy")}</p>}
      {error && <p role="alert" className="text-sm text-brand">{t("privacyError")}</p>}
    </div>
  );
}
