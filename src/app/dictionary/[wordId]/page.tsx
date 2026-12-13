import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { SearchBox } from "@/components/search-box";
import { DictionaryWordTypeTabs } from "@/components/dictionary-word-type-tabs";
import { RecordDictionaryLookup } from "@/components/record-dictionary-lookup";
import { TIER_ONE_WORD_TYPES } from "@/lib/word-types";
import styles from "@/components/word-detail.module.css";
import { WordDetail } from "@/components/word-detail";
import { WordContributions } from "@/components/word-contributions";
import { currentUserId } from "@/server/auth";
import { listApprovedContributions, listOwnContributionStatuses } from "@/server/contributions";
import { ApiError } from "@/server/errors";
import { getWord } from "@/server/words";
import { getAllowedBrowseTypes } from "@/server/search";

export default async function WordPage({ params }: { params: Promise<{ wordId: string }> }) {
  const { wordId } = await params;
  const userId = await currentUserId();
  const locale = await getLocale();
  const [data, allowedBrowseTypes, messages, search] = await Promise.all([
    getWord(wordId, userId).catch((e) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }),
    getAllowedBrowseTypes(),
    getMessages(),
    getTranslations("search"),
  ]);
  const approved = await listApprovedContributions(wordId, locale, { viewerId: userId });
  const ownStatuses = userId ? await listOwnContributionStatuses(wordId, userId) : [];
  return (
    <div data-dictionary-wide data-word-detail className={`flex w-full flex-col gap-4 ${styles.page}`}>
      <div className="flex w-full min-w-0 flex-col gap-4">
        {/* Keep the established dictionary field label on the detail search. */}
        <NextIntlClientProvider messages={{
          search: messages.search,
          dictionarySearch: { ...messages.dictionarySearch as Record<string, string>, placeholder: search("placeholder") },
        }}>
          <SearchBox key={data.word.id} variant="detail" backHref="/dictionary" defaultValue={data.word.simplified} />
        </NextIntlClientProvider>
        <div className="hidden sm:block">
          <DictionaryWordTypeTabs availableTypes={TIER_ONE_WORD_TYPES.filter((type) => allowedBrowseTypes.includes(type))} />
        </div>
      </div>
      <RecordDictionaryLookup word={data.word} />
      <WordDetail
        key={data.word.id}
        {...data}
        allowedBrowseTypes={allowedBrowseTypes}
        signedIn={Boolean(userId)}
        contributions={
          <WordContributions
            wordId={wordId}
            initialItems={approved.items}
            initialCursor={approved.nextCursor}
            initialTotal={approved.total}
            ownStatuses={ownStatuses}
            signedIn={Boolean(userId)}
          />
        }
      />
    </div>
  );
}
