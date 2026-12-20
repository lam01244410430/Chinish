"use client";

import { Check, CircleAlert, Clock3 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import type { ExamView } from "@/server/exams";

type RunningExam = Extract<ExamView, { status: "running" }>;

export function ExamRoomHeader({ exam, title, candidate, left, tools }: {
  exam: RunningExam; title: ReactNode; candidate: string; left: number; tools?: ReactNode;
}) {
  const t = useTranslations("exam");
  const time = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  return (
    <header className="shrink-0 border-b border-ds-line bg-ds-surface">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:px-5 sm:py-3">
        <div className="min-w-0">
          <h1 className="wrap-anywhere text-sm font-extrabold sm:text-ds-title">{title}</h1>
          <p className="wrap-anywhere text-ds-caption text-ds-muted">{t("candidate")}: {candidate}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {tools}
          <div className={cn("flex items-center gap-2 rounded-ds-control px-2.5 py-2 sm:px-4", left <= 60 ? "bg-ds-destructive-soft text-ds-destructive" : "bg-ds-info-soft text-ds-info")}>
            <Clock3 className="size-4 shrink-0" aria-hidden />
            <span className="sr-only sm:not-sr-only sm:text-ds-caption sm:font-semibold">{t("timer")}</span>
            <span className="font-mono text-lg leading-none font-bold tabular-nums" role="timer" aria-label={t("timer")} data-testid="exam-timer">{time}</span>
          </div>
        </div>
      </div>
      <ol className="mx-auto flex max-w-7xl gap-1 px-3 pb-2 sm:px-5" aria-label={t("sections")}>
        {exam.paper.sections.map((section, i) => (
          <li key={section.kind} aria-current={i === exam.sectionIndex ? "step" : undefined}
            className={cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-x-2 rounded-ds-control px-1 py-1.5 text-center text-ds-caption sm:flex-row sm:px-3",
              i === exam.sectionIndex ? "bg-brand-soft font-bold text-brand-dark" : "bg-ds-paper text-ds-muted")}>
            <span className="flex flex-wrap items-center justify-center gap-x-1">
              {i < exam.sectionIndex && <Check className="size-3" aria-hidden />}
              {t(section.kind)}
            </span>
            <span className="opacity-80">{t("sectionMeta", { questions: t("questions", { n: section.items.length }), minutes: t("minutes", { n: section.minutes }) })}</span>
          </li>
        ))}
      </ol>
    </header>
  );
}

export function ExamSheetProgress({ answered, total }: { answered: number; total: number }) {
  const t = useTranslations("exam");
  return (
    <div className="grid shrink-0 gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className="text-sm font-extrabold">{t("sheet")}</h2>
        <Badge variant="muted" className="tabular-nums">{answered}/{total}</Badge>
      </div>
      <Progress value={answered} max={total} aria-label={t("answered")} className="h-1.5" />
    </div>
  );
}

export function ExamSubmit({ open, onOpenChange, last, unanswered, onConfirm }: {
  open: boolean; onOpenChange: (open: boolean) => void; last: boolean; unanswered: number; onConfirm: () => void;
}) {
  const t = useTranslations("exam");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button className="mt-auto" data-testid="exam-close-section">{t(last ? "submit" : "nextSection")}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(last ? "confirmSubmit" : "confirmSection")}</DialogTitle>
          <DialogDescription>{t("unanswered", { n: unanswered })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">{t("cancel")}</Button></DialogClose>
          <Button onClick={onConfirm} data-testid="exam-confirm">{t("confirm")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ExamRoomStatus({ error }: { error: boolean }) {
  const t = useTranslations("exam");
  return error ? (
    <EmptyState className="mx-auto max-w-xl" role="alert" title={t("loadFailed")} icon={<CircleAlert />}
      action={<Button asChild variant="outline"><Link href="/exam">{t("back")}</Link></Button>} />
  ) : (
    <div className="mx-auto grid max-w-6xl gap-4" role="status" aria-label={t("loading")}>
      <Skeleton className="h-24 w-full" />
      <div className="grid gap-3 md:grid-cols-[1fr_17rem]">
        <Skeleton className="h-72 w-full sm:h-96" />
        <Skeleton className="h-36 w-full md:h-96" />
      </div>
    </div>
  );
}

export function ExamScoreCards({ result, official }: { result: Extract<ExamView, { status: "submitted" }>["result"]; official?: boolean }) {
  const t = useTranslations("exam");
  const correct = result.reduce((n, r) => n + r.correct, 0);
  const total = result.reduce((n, r) => n + r.total, 0);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {result.map((section) => (
        <Card key={section.kind} className="p-4 text-center">
          <p className="text-sm text-ds-muted">{t(section.kind)}</p>
          <p className="text-ds-title font-extrabold tabular-nums">{section.total ? `${section.correct}/${section.total}` : "–"}</p>
          {section.ungraded > 0 && <p className="text-ds-caption text-ds-muted">{t(official ? "selfCheck" : "ungraded", { n: section.ungraded })}</p>}
        </Card>
      ))}
      <Card className="border-brand/20 bg-brand-soft p-4 text-center">
        <p className="text-sm text-ds-muted">{t("total")}</p>
        <p className="text-ds-title font-extrabold text-brand-dark tabular-nums" data-testid="exam-total">{correct}/{total}</p>
        <p className="text-ds-caption text-ds-muted">{total ? Math.round((correct / total) * 100) : 0}%</p>
      </Card>
    </div>
  );
}
