import { notFound } from "next/navigation";
import { SearchBox } from "@/components/search-box";
import { WordDetail } from "@/components/word-detail";
import { currentUserId } from "@/server/auth";
import { ApiError } from "@/server/errors";
import { getWord } from "@/server/words";

export default async function WordPage({ params }: { params: Promise<{ wordId: string }> }) {
  const { wordId } = await params;
  const userId = await currentUserId();
  const data = await getWord(wordId, userId).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <SearchBox />
      <WordDetail {...data} signedIn={Boolean(userId)} />
    </div>
  );
}
