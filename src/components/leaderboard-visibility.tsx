"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setLeaderboardVisibility } from "@/app/profile/actions";
import { Checkbox } from "./ui/checkbox";

export function LeaderboardVisibility({ initialVisible }: { initialVisible: boolean }) {
  const t = useTranslations("profile");
  const [visible, setVisible] = useState(initialVisible);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-1">
      <label className="flex min-h-ds-target cursor-pointer items-center gap-3 rounded-ds-control text-sm font-semibold">
        <Checkbox
          aria-describedby="leaderboard-privacy-hint"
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
      <p id="leaderboard-privacy-hint" className="text-sm text-ds-muted">{t("leaderboardPrivacy")}</p>
      {pending && <p role="status" className="text-sm text-ds-muted">{t("savingPrivacy")}</p>}
      {error && <p role="alert" className="rounded-ds-control bg-ds-destructive-soft p-3 text-sm text-ds-destructive">{t("privacyError")}</p>}
    </div>
  );
}
