"use client";

import { useTranslations } from "next-intl";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("common");
  return (
    <div className="flex flex-col items-center gap-4 py-24 text-center" role="alert">
      <h1 className="text-xl font-bold">{t("error")}</h1>
      <button type="button" className="btn btn-primary" onClick={reset}>{t("retry")}</button>
    </div>
  );
}
