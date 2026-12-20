import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { BrowseWordType } from "@/lib/word-types";
import { Button } from "@/components/ui/button";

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
      <nav aria-label={label} className="inline-flex max-w-full gap-1 whitespace-nowrap p-1">
        {items.map(({ label, href }, index) => (
          <Button key={href} asChild variant={index === activeIndex ? "secondary" : "ghost"} size="sm">
            <Link href={href} aria-current={index === activeIndex ? "true" : undefined}>{label}</Link>
          </Button>
        ))}
      </nav>
    </div>
  );
}
