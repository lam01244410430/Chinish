"use client";

import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";

// The footer line differs on the home landing: the data-source attribution
// (dictionaryHome.footerAttribution) instead of the generic footer. The
// route is only known client-side, so this is a small client component used
// by the root layout.
export function SiteFooter() {
  const pathname = usePathname();
  const tCommon = useTranslations("common");
  const tHome = useTranslations("dictionaryHome");
  return (
    <footer className="border-t border-line bg-white">
      <div className="site-container mx-auto px-4 py-4 text-center text-xs text-muted">
        {pathname === "/" ? tHome("footerAttribution") : tCommon("footer")}
      </div>
    </footer>
  );
}
