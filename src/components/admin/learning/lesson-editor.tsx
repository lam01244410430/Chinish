"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Input } from "@/components/admin/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/admin/ui/select";
import type { saveLesson } from "@/app/(management)/admin/learning/[lessonId]/actions";

type Term = { id: string; word: { simplified: string; pinyinMarks: string } };
type Result = Awaited<ReturnType<typeof saveLesson>> | "failed";
const normalized = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

export function LessonEditor({ id, revision, title, published, termIds, terms, save }: {
  id: string;
  revision: number;
  title: string | null;
  published: boolean;
  termIds: string[];
  terms: Term[];
  save: typeof saveLesson;
}) {
  const t = useTranslations("admin.learning");
  const [editRevision, setEditRevision] = useState(revision);
  const [name, setName] = useState(title ?? "");
  const [isPublished, setPublished] = useState(published);
  const [ordered, setOrdered] = useState(termIds);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<Result>();
  const [pending, startTransition] = useTransition();
  const byId = new Map(terms.map((term) => [term.id, term.word]));
  const search = normalized(query.trim());
  const matches = search ? terms.filter(({ id, word }) => !ordered.includes(id) &&
    normalized(`${word.simplified} ${word.pinyinMarks} ${id}`).includes(search)).slice(0, 8) : [];
  const move = (index: number, offset: number) => {
    setResult(undefined);
    setOrdered((previous) => {
      const list = [...previous];
      [list[index], list[index + offset]] = [list[index + offset]!, list[index]!];
      return list;
    });
  };
  const dirty = name.trim() !== (title ?? "") || isPublished !== published ||
    ordered.length !== termIds.length || ordered.some((termId, index) => termId !== termIds[index]);

  return (
    <Card>
      <CardHeader><CardTitle>{t("editor")}</CardTitle><CardDescription>{t("editorDescription")}</CardDescription></CardHeader>
      <CardContent>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (pending || !dirty || !ordered.length || result === "conflict") return;
          startTransition(async () => {
            setResult(undefined);
            try {
              const saved = await save({ id, revision: editRevision, title: name, published: isPublished, termIds: ordered });
              if (saved === "saved") setEditRevision((value) => value + 1);
              setResult(saved);
            } catch {
              setResult("failed");
            }
          });
        }}>
          <fieldset disabled={pending} className="min-w-0 space-y-5">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="grid gap-1.5 text-sm font-medium">
                {t("editorTitle")} <Input value={name} maxLength={120} onChange={(event) => { setName(event.target.value); setResult(undefined); }} />
              </label>
              <div className="grid gap-1.5 text-sm font-medium">
                <label htmlFor="lesson-publication">{t("publication")}</label>
                <Select value={isPublished ? "published" : "unpublished"} disabled={pending}
                  onValueChange={(value) => { setPublished(value === "published"); setResult(undefined); }}>
                  <SelectTrigger id="lesson-publication" className="w-full sm:min-w-40"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="published">{t("published")}</SelectItem>
                    <SelectItem value="unpublished">{t("unpublished")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <div className="space-y-2">
                <h2 className="font-medium">{t("words")}</h2>
                {!ordered.length && <p className="text-sm text-muted-foreground">{t("emptyWords")}</p>}
                <ol className="divide-y rounded-lg border px-2 sm:px-3" aria-label={t("words")}>
                  {ordered.map((termId, index) => {
                    const word = byId.get(termId);
                    const display = word ? `${word.simplified} · ${word.pinyinMarks}` : termId;
                    return (
                      <li key={termId} className="flex items-center justify-between gap-2 py-1.5">
                        <span className="min-w-0 wrap-anywhere text-sm"><span className="me-2 text-muted-foreground">{t("position", { position: index + 1 })}</span>{display}</span>
                        <div className="flex shrink-0 gap-1">
                          <Button type="button" variant="outline" size="icon" aria-label={t("moveUp", { word: display })} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button>
                          <Button type="button" variant="outline" size="icon" aria-label={t("moveDown", { word: display })} disabled={index === ordered.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
                          <Button type="button" variant="ghost" size="icon" aria-label={t("remove", { word: display })} onClick={() => {
                            setOrdered((list) => list.filter((item) => item !== termId)); setResult(undefined);
                          }}><Trash2 /></Button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
              <div className="space-y-2">
                <label className="grid gap-2 text-sm font-medium">
                  {t("wordSearch")}
                  <Input type="search" placeholder={t("searchPlaceholder")} value={query} onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
                    }} />
                </label>
                <p className="text-sm text-muted-foreground">{t(search && !matches.length ? "noTerms" : "searchHelp")}</p>
                <ul className="space-y-1">
                  {matches.map((term) => (
                    <li key={term.id}>
                      <Button type="button" variant="outline" disabled={ordered.length >= 40} className="h-auto w-full justify-start whitespace-normal text-start"
                        onClick={() => { setOrdered((list) => [...list, term.id]); setResult(undefined); }}>
                        <Plus /> <span className="min-w-0 wrap-anywhere">{t("add", { word: `${term.word.simplified} · ${term.word.pinyinMarks}` })}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={!dirty || !ordered.length || result === "conflict"}>{t(pending ? "saving" : "save")}</Button>
              {result && <p role="status" className="text-sm text-muted-foreground">{t(`result.${result}`)}</p>}
              {result === "conflict" && <Button type="button" variant="outline" onClick={() => window.location.reload()}>{t("reload")}</Button>}
            </div>
          </fieldset>
        </form>
      </CardContent>
    </Card>
  );
}
