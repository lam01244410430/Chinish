import { Search } from "lucide-react";
import { getTranslations } from "next-intl/server";

export async function SearchBox({ defaultValue = "", large = false, autoFocus = false }: { defaultValue?: string; large?: boolean; autoFocus?: boolean }) {
  const t = await getTranslations("search");
  return (
    <form action="/dictionary" role="search" className="flex w-full gap-2">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" size={large ? 22 : 18} />
        <input
          name="q"
          type="search"
          defaultValue={defaultValue}
          autoFocus={autoFocus}
          autoComplete="off"
          maxLength={100}
          placeholder={t("placeholder")}
          aria-label={t("placeholder")}
          className={`input !pl-11 ${large ? "py-4 text-lg shadow-sm" : ""}`}
        />
      </div>
      <button type="submit" className={`btn btn-primary ${large ? "px-6 text-base" : ""}`}>{t("button")}</button>
    </form>
  );
}
