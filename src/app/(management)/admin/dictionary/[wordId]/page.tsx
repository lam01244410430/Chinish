import { notFound } from "next/navigation";
import { WordEditor } from "@/components/admin/dictionary/word-editor";
import { requireAdminPage } from "@/lib/admin-page";
import { readAdminWord } from "@/server/admin-dictionary-read";

export default async function AdminWordPage({ params }: { params: Promise<{ wordId: string }> }) {
  const { wordId } = await params;
  await requireAdminPage("dictionary", `/admin/dictionary/${encodeURIComponent(wordId)}`);
  if (wordId === "new") return <WordEditor word={null} />;
  const word = await readAdminWord(wordId);
  if (!word) notFound();
  return <WordEditor word={word} />;
}
