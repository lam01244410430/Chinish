"use client";

import Link from "next/link";
import { Headphones } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { ExamRoomHeader, ExamRoomStatus, ExamScoreCards, ExamSheetProgress, ExamSubmit } from "@/components/exam-room-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { ExamQuestion } from "@/server/exam-gen";
import type { ExamView } from "@/server/exams";

const pageNames = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}-${String(i + 1).padStart(2, "0")}.png`);
const shown = (q: ExamQuestion, v: string) => (q.sheet !== "tf" ? v : v === "T" ? "✓" : "✗");

/** Exam room for an official paper: the published pages and recording on the left, our answer sheet on the right. */
export function OfficialRoom({ attemptId, candidate }: { attemptId: string; candidate: string }) {
  const t = useTranslations("exam");
  const [exam, setExam] = useState<ExamView | null>(null);
  const [error, setError] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [left, setLeft] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const deadline = useRef(0);
  const draft = useRef(false);
  const live = useRef<{ answers: Record<string, string>; items: ExamQuestion[] }>({ answers: {}, items: [] });

  const apply = useCallback((e: ExamView) => {
    setExam(e);
    setAnswers((prev) => ({ ...e.answers, ...prev }));
    if (e.status === "running") {
      deadline.current = Date.now() + e.secondsLeft * 1000;
      setLeft(e.secondsLeft);
    }
    setConfirm(false);
  }, []);

  // Saves go out one at a time, each with the answers as they are when it is sent, so an older save never lands last.
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const flush = useCallback(() => {
    const send = async () => {
      const { answers: a, items } = live.current;
      const mine = Object.fromEntries(items.filter((q) => a[q.number] !== undefined).map((q) => [q.number, a[q.number]!]));
      if (Object.keys(mine).length) await api(`/api/exams/${attemptId}/answer`, { body: { answers: mine } });
    };
    return (sending.current = sending.current.catch(() => undefined).then(send));
  }, [attemptId]);

  const refresh = useCallback(
    () => api<ExamView>(`/api/exams/${attemptId}`).then((e) => apply(e), () => setError(true)),
    [attemptId, apply],
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const running = exam?.status === "running" ? exam : null;
  const sectionIndex = running?.sectionIndex ?? -1;

  // The server owns the clock: when the local countdown ends, ask it where the attempt stands.
  useEffect(() => {
    if (sectionIndex < 0) return;
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearInterval(id);
        void flush().catch(() => undefined).then(refresh);
      }
    }, 500);
    return () => clearInterval(id);
  }, [sectionIndex, refresh, flush]);

  const section = running ? running.paper.sections[running.sectionIndex]! : null;
  live.current = { answers, items: section?.items ?? [] };

  // Text being typed is saved after a pause, so a reload keeps the draft.
  useEffect(() => {
    if (!draft.current) return;
    const id = setTimeout(() => {
      draft.current = false;
      void flush().catch(() => undefined);
    }, 1500);
    return () => clearTimeout(id);
  }, [answers, flush]);

  const save = (number: number, value: string) => {
    api(`/api/exams/${attemptId}/answer`, { body: { answers: { [number]: value } } }).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };
  const choose = (number: number, value: string) => {
    setAnswers((a) => ({ ...a, [number]: value }));
    save(number, value);
  };

  const closeSection = async () => {
    if (!running) return;
    setConfirm(false);
    const last = running.sectionIndex === running.paper.sections.length - 1;
    try {
      await flush();
      apply(await api<ExamView>(last ? `/api/exams/${attemptId}/submit` : `/api/exams/${attemptId}/section`, last ? { method: "POST" } : { body: { from: running.sectionIndex } }));
    } catch {
      setSaveFailed(true);
    }
  };

  if (error || !exam) return <ExamRoomStatus error={error} />;
  const info = exam.paper.official!;
  const file = (name: string) => `/api/official/${info.id}/${name}`;

  if (exam.status === "submitted") {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-5" data-testid="exam-result">
        <div>
          <h1 className="wrap-anywhere font-hanzi text-ds-display font-extrabold" lang="zh">{info.title}</h1>
          <p className="mt-1 text-sm text-ds-muted">{t("officialNote")}</p>
        </div>
        <ExamScoreCards result={exam.result} official />
        <h2 className="text-ds-title font-bold">{t("review")}</h2>
        <ol className="grid gap-1.5 sm:grid-cols-2">
          {exam.paper.sections.flatMap((s) => s.items).map((q) => {
            const key = exam.keys[q.number];
            const mine = (exam.answers[q.number] ?? "").trim();
            const ref = exam.refs[q.number];
            return (
              <li key={q.number} className={cn("min-w-0", key === undefined && "sm:col-span-2")}>
                <Card className="wrap-anywhere flex h-full flex-wrap items-baseline gap-x-3 gap-y-1 p-3 text-sm">
                <span className="w-8 font-bold">{q.number}</span>
                {key === undefined ? (
                  <>
                    <span className="font-hanzi min-w-0 flex-1 whitespace-pre-wrap">{mine || t("blank")}</span>
                    {ref && <span className="font-hanzi basis-full text-ds-success">{t("refAnswer")} {ref}</span>}
                  </>
                ) : (
                  <>
                    <Badge variant={mine === key ? "success" : "destructive"}>{mine ? shown(q, mine) : t("blank")}</Badge>
                    {mine !== key && <span className="font-hanzi text-ds-success">{t("correctIs")} {shown(q, key)}</span>}
                  </>
                )}
                </Card>
              </li>
            );
          })}
        </ol>
        <h2 className="text-ds-title font-bold">{t("transcriptKey")}</h2>
        <div className="flex flex-col gap-2">
          {pageNames("after", info.afterPages).map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p} src={file(p)} alt="" loading="lazy" className="w-full rounded-ds-control border border-ds-line bg-ds-surface" />
          ))}
        </div>
        <Button asChild className="self-start"><Link href="/exam">{t("back")}</Link></Button>
      </div>
    );
  }

  const sec = section!;
  const lastSection = exam.sectionIndex === exam.paper.sections.length - 1;
  const answered = sec.items.filter((i) => (answers[i.number] ?? "").trim()).length;
  const bubble = (q: ExamQuestion, id: string, label: string) => {
    const on = answers[q.number] === id;
    return (
      <Button key={id} role="radio" variant="outline" size="icon" aria-checked={on} data-testid={`sheet-${q.number}-${id}`} onClick={() => choose(q.number, id)}
        className="rounded-full text-sm aria-checked:border-ds-info aria-checked:bg-ds-info-soft aria-checked:text-ds-info">{label}</Button>
    );
  };
  const typed = (q: ExamQuestion, clean: (v: string) => string = (v) => v) => ({
    value: answers[q.number] ?? "",
    lang: "zh",
    autoComplete: "off",
    "aria-label": String(q.number),
    "data-testid": `sheet-${q.number}`,
    onChange: (e: { target: { value: string } }) => {
      draft.current = true;
      setAnswers((a) => ({ ...a, [q.number]: clean(e.target.value) }));
    },
    onBlur: (e: { target: { value: string } }) => save(q.number, clean(e.target.value)),
  });

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-ds-paper text-ink" data-testid="exam-room">
      <ExamRoomHeader exam={exam} title={<span className="font-hanzi" lang="zh">{info.title}</span>} candidate={candidate} left={left} />

      {saveFailed && <p role="alert" className="bg-ds-destructive-soft px-4 py-2 text-center text-sm text-ds-destructive">{t("saveFailed")}</p>}

      <div className="mx-auto grid min-h-0 w-full max-w-7xl flex-1 grid-rows-[minmax(0,1fr)_minmax(0,42%)] gap-3 p-3 sm:p-5 landscape:min-[600px]:max-md:grid-cols-[minmax(0,1fr)_17rem] landscape:min-[600px]:max-md:grid-rows-1 md:grid-cols-[minmax(0,1fr)_22rem] md:grid-rows-1">
        <section aria-label={t("paperPages")} className="min-h-0 min-w-0">
          <Card className="flex h-full flex-col overflow-hidden">
          {sec.kind === "listening" && (
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ds-line bg-ds-info-soft p-3 text-sm text-ds-info">
              <span className="flex items-center gap-2 font-semibold"><Headphones className="size-4" aria-hidden />{t("recording")}</span>
              {/* The recording is the publisher's own file; the section has time for one full playback. */}
              <audio controls preload="metadata" src={file("audio.mp3")} className="h-14 w-full min-w-0 sm:w-auto sm:flex-1" aria-label={t("recording")} data-testid="official-audio" />
            </div>
          )}
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2" data-testid="official-pages">
            {pageNames("page", info.pages).map((p, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p} src={file(p)} alt={`${info.title} ${i + 1}/${info.pages}`} loading={i < 2 ? "eager" : "lazy"} className="mx-auto w-full max-w-4xl rounded-ds-control border border-ds-line bg-ds-surface" />
            ))}
          </div>
          </Card>
        </section>

        <aside className="min-h-0 min-w-0">
          <Card className="flex h-full flex-col gap-2.5 p-3 md:gap-4 md:p-4">
          <ExamSheetProgress answered={answered} total={sec.items.length} />
          <ol className="flex min-h-0 flex-1 flex-col divide-y divide-ds-line overflow-y-auto px-1">
            {sec.items.map((q) => (
              <li key={q.number} className="flex items-start gap-2 py-2">
                <span className="grid h-ds-target w-7 shrink-0 place-items-center text-sm font-bold">{q.number}</span>
                {q.sheet === "tf" && <div role="radiogroup" aria-label={String(q.number)} className="flex gap-1">{bubble(q, "T", "✓")}{bubble(q, "F", "✗")}</div>}
                {q.sheet === "choice" && <div role="radiogroup" aria-label={String(q.number)} className="flex min-w-0 flex-wrap gap-1">{[...(q.letters ?? "ABCD")].map((l) => bubble(q, l, l))}</div>}
                {q.sheet === "order" && <Input className="w-24 uppercase" maxLength={3} placeholder={t("orderPlaceholder")} {...typed(q, (v) => v.toUpperCase().replace(/[^A-C]/g, ""))} />}
                {q.sheet === "char" && <Input className="font-hanzi w-24 text-lg" maxLength={4} {...typed(q, (v) => v.trim())} />}
                {q.sheet === "text" && <Textarea className="font-hanzi min-h-16 min-w-0 flex-1" maxLength={2000} {...typed(q)} />}
              </li>
            ))}
          </ol>
          <ExamSubmit open={confirm} onOpenChange={setConfirm} last={lastSection} unanswered={sec.items.length - answered} onConfirm={closeSection} />
          </Card>
        </aside>
      </div>
    </div>
  );
}
