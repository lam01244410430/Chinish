import type { CSSProperties } from "react";
import { getTranslations } from "next-intl/server";
import type { BrowseWordType } from "@/lib/word-types";
import GooeyNav from "@/components/reactbits/gooey-nav";

export async function DictionaryWordTypeTabs({ availableTypes, selected, query = "" }: {
  availableTypes: readonly BrowseWordType[];
  selected?: BrowseWordType;
  query?: string;
}) {
  const [search, dictionary, word] = await Promise.all([
    getTranslations("search"), getTranslations("dictionary"), getTranslations("word"),
  ]);
  const q = query ? encodeURIComponent(query) : "";
  const items = [
    { label: word("vocabulary"), href: q ? `/dictionary?q=${q}&mode=results` : "/dictionary" },
    ...availableTypes.map((type) => ({
      label: dictionary(`pos.${type}`),
      href: `/dictionary?mode=results&type=${type}${q ? `&q=${q}` : ""}`,
    })),
  ];
  const label = search("categoryNavigation");
  const activeIndex = selected ? availableTypes.indexOf(selected) + 1 : 0;
  return (
    <div className="w-full min-w-0 max-w-full overflow-x-auto overflow-y-clip sm:flex sm:justify-center"
      data-testid="word-type-navigation-scroll" tabIndex={0} aria-label={label}>
      <GooeyNav ariaLabel={label} items={items} activeIndex={activeIndex} theme="light" size="sm"
        hoverEffect={false} noWrap className="max-w-full"
        style={{ "--gn-ink": "var(--color-ink)", "--gn-muted": "var(--color-muted)" } as CSSProperties} />
    </div>
  );
}
