import { ArrowRight, BookOpen, ClipboardList, Clock3, FileCheck2, FileText, History } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ExamLevelFilter } from "@/components/exam-level-filter";
import { ExamStart } from "@/components/exam-start";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUserPage } from "@/lib/session";
import { EXAM_SPECS, type ExamStandard } from "@/server/exam-spec";
import { listExamAttempts } from "@/server/exams";
import { listOfficialPapers } from "@/server/official";

const SERIES = ["hsk", "hskk", "tocfl", "bct", "yct"] as const;

function catalogHref(series: typeof SERIES[number], standard: ExamStandard, level?: string) {
  const query = new URLSearchParams();
  if (series !== "hsk") query.set("series", series);
  if (series === "hsk" || standard === "2.0") query.set("standard", standard);
  if (level) query.set("level", level);
  return `/exam?${query}`;
}

export default async function ExamPage({ searchParams }: { searchParams: Promise<{ series?: string; standard?: string; level?: string }> }) {
  const requested = await searchParams;
  const standard: ExamStandard = requested.standard === "2.0" ? "2.0" : "3.0";
  const series = SERIES.find((option) => option === requested.series) ?? "hsk";
  const levels = Object.keys(EXAM_SPECS[standard]);
  const level = levels.find((option) => option === requested.level);
  const userId = await requireUserPage(series === "hsk" && !level && standard === "3.0" ? "/exam" : catalogHref(series, standard, level));
  const t = await getTranslations("exam");
  const attempts = await listExamAttempts(userId);
  const official = (await listOfficialPapers()).filter((paper) => paper.standard === standard && (!level || String(paper.level) === level));
  const generated = Object.entries(EXAM_SPECS[standard]).filter(([paperLevel]) => !level || paperLevel === level);

  return (
    <div className="mx-auto grid max-w-6xl gap-4 sm:gap-6">
      <header className="relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-ds-panel border border-brand/20 bg-ds-paper p-4 shadow-ds-panel sm:p-6">
        <ClipboardList className="pointer-events-none absolute -end-5 -bottom-10 hidden size-52 -rotate-12 text-brand/10 sm:block" aria-hidden />
        <div className="relative grid gap-1">
          <h1 className="text-ds-display font-extrabold tracking-tight">{t("catalogTitle")}</h1>
          <p className="max-w-xl text-sm text-ds-muted">{t("catalogIntro")}</p>
        </div>
        <div className="relative flex flex-wrap gap-1">
          {series === "hsk" && <Button asChild variant="outline"><Link href="#official-papers"><FileCheck2 className="size-4" aria-hidden />{t("officialTitle")}</Link></Button>}
          <Button asChild variant="ghost"><Link href="#exam-history"><History className="size-4" aria-hidden />{t("history")}</Link></Button>
        </div>
      </header>
      <Card className="flex flex-wrap items-end gap-x-6 gap-y-3 p-3 sm:p-4">
        <nav aria-label={t("examType")} className="flex flex-wrap gap-1">
          {SERIES.map((option) => (
            <Button key={option} asChild variant={series === option ? "primary" : "ghost"} size="sm" className="px-2 sm:px-3">
              <a href={catalogHref(option, standard, level)} aria-current={series === option ? "page" : undefined}>{t(option)}</a>
            </Button>
          ))}
        </nav>
        {series === "hsk" && (
          <div className="flex w-full flex-wrap gap-x-4 gap-y-2 border-t border-ds-line pt-3 md:w-auto md:border-s md:border-t-0 md:ps-5 md:pt-0">
            <nav aria-label={t("standard")} className="grid gap-1">
              <p className="text-ds-caption font-semibold text-ds-muted">{t("standard")}</p>
              <div className="flex gap-1">
                {(["3.0", "2.0"] as const).map((option) => (
                  <Button key={option} asChild variant={standard === option ? "secondary" : "ghost"} size="sm">
                    <a href={catalogHref("hsk", option, level)} aria-current={standard === option ? "page" : undefined}>{option}</a>
                  </Button>
                ))}
              </div>
            </nav>
            <div className="grid gap-1">
              <p className="text-ds-caption font-semibold text-ds-muted">{t("levelFilter")}</p>
              <ExamLevelFilter level={level ?? "all"} levels={[{ value: "all", href: catalogHref("hsk", standard) }, ...levels.map((value) => ({ value, href: catalogHref("hsk", standard, value) }))]} />
            </div>
          </div>
        )}
      </Card>
      {series === "hsk" ? (
        <>
          <section className="grid gap-4" data-testid="generated-papers" data-standard={standard} aria-labelledby="generated-title">
            <div className="grid gap-1">
              <h2 id="generated-title" className="text-ds-title font-extrabold">{t("generatedTitle")}</h2>
              <p className="max-w-3xl text-sm text-ds-muted">{t("intro")}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {generated.map(([paperLevel, sections]) => (
                <PaperCard key={paperLevel} level={Number(paperLevel)} standard={standard} sections={sections} />
              ))}
            </div>
          </section>
          <section id="official-papers" className="grid scroll-mt-20 gap-4" data-testid="official-papers" aria-labelledby="official-title">
            <div className="grid gap-1">
              <h2 id="official-title" className="flex flex-wrap items-center gap-2 text-ds-title font-extrabold">{t("officialTitle")} <Badge variant="success">{t("free")}</Badge></h2>
              <p className="max-w-3xl text-sm text-ds-muted">{t("officialIntro")}</p>
            </div>
            {official.length ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {official.map((paper) => (
                  <PaperCard key={paper.id} level={paper.level} standard={standard} sections={paper.sections} official={paper} />
                ))}
              </div>
            ) : <EmptyState title={t("noPapers")} description={t("noOfficialPapers")} icon={<FileText />} />}
          </section>
        </>
      ) : (
        <EmptyState title={t("noPapers")} description={t("noSeriesPapers", { series: t(series) })} icon={<BookOpen />}
          action={<Button asChild variant="outline"><a href={catalogHref("hsk", standard, level)}>{t("hsk")}</a></Button>} />
      )}
      <section id="exam-history" className="grid scroll-mt-20 gap-4" aria-labelledby="exam-history-title">
        <h2 id="exam-history-title" className="text-ds-title font-extrabold">{t("history")}</h2>
        {attempts.length ? (
          <Card>
            <ul className="divide-y divide-ds-line">
              {attempts.map((attempt) => {
                const correct = attempt.result?.reduce((n, r) => n + r.correct, 0) ?? 0;
                const total = attempt.result?.reduce((n, r) => n + r.total, 0) ?? 0;
                return (
                  <li key={attempt.attemptId} className="flex flex-wrap items-center justify-between gap-2 p-4">
                    <div className="grid gap-1 text-sm">
                      <p className="font-bold">{t("levelTitle", { level: attempt.level })} · {attempt.standard} · {t(attempt.origin === "official" ? "officialBadge" : "generatedBadge")}</p>
                      <p className="text-ds-caption text-ds-muted">{t("historyTime", { time: attempt.startedAt.toISOString().slice(0, 16).replace("T", " ") })}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={attempt.submitted ? "success" : "warning"}>{attempt.submitted ? `${correct}/${total}` : t("inProgress")}</Badge>
                      <Button asChild variant="outline">
                        <Link href={`/exam/${attempt.attemptId}`}>{t(attempt.submitted ? "viewResult" : "resume")} <ArrowRight className="size-4" aria-hidden /></Link>
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : <EmptyState title={t("noAttempts")} description={t("noAttemptsDetail")} icon={<History />} />}
      </section>
    </div>
  );
}

async function PaperCard({ level, standard, sections, official }: {
  level: number; standard: ExamStandard;
  sections: { kind: string; questions: number; minutes: number }[];
  official?: { id: string; title: string; available: boolean };
}) {
  const t = await getTranslations("exam");
  const totals = sections.reduce((sum, s) => ({ questions: sum.questions + s.questions, minutes: sum.minutes + s.minutes }), { questions: 0, minutes: 0 });
  return (
    <Card className="flex min-w-0 flex-col" data-standard={official ? standard : undefined}>
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-ds-control bg-ds-paper p-2.5 text-brand-dark">
            {official ? <FileCheck2 className="size-5" aria-hidden /> : <FileText className="size-5" aria-hidden />}
          </span>
          <Badge variant={official ? "success" : "muted"}>{t(official ? "officialBadge" : "generatedBadge")}</Badge>
        </div>
        <h3 className="text-ds-title font-bold">{t("levelTitle", { level })} <span className="text-sm font-medium text-ds-muted">· {standard}</span></h3>
        {official && <p className="wrap-anywhere font-hanzi text-sm text-ds-muted" lang="zh">{official.title}</p>}
      </CardHeader>
      <CardContent className="flex-1">
        <dl className="grid gap-1 border-t border-ds-line pt-3 text-sm">
          {sections.map((section) => (
            <div key={section.kind} className="flex flex-wrap justify-between gap-x-2">
              <dt className="font-medium">{t(section.kind)}</dt>
              <dd className="text-ds-muted">{t("sectionMeta", { questions: t("questions", { n: section.questions }), minutes: t("minutes", { n: section.minutes }) })}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
      <CardFooter className="items-center justify-between">
        <p className="flex flex-wrap items-center gap-1.5 text-ds-caption font-semibold text-ds-muted">
          <Clock3 className="size-3.5" aria-hidden />{t("minutes", { n: totals.minutes })}<span aria-hidden>·</span>{t("questions", { n: totals.questions })}
        </p>
        {!official || official.available
          ? <ExamStart standard={standard} level={level} paperId={official?.id} />
          : <Badge variant="outline">{t("unavailable")}</Badge>}
      </CardFooter>
    </Card>
  );
}
