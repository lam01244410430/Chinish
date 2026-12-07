import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { SearchBox } from "@/components/search-box";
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
  const [data, allowedBrowseTypes] = await Promise.all([
    getWord(wordId, userId).catch((e) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }),
    getAllowedBrowseTypes(),
  ]);
  const approved = await listApprovedContributions(wordId, locale, { viewerId: userId });
  const ownStatuses = userId ? await listOwnContributionStatuses(wordId, userId) : [];
  return (
    <div data-dictionary-wide className="flex w-full flex-col gap-4">
      <SearchBox />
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
