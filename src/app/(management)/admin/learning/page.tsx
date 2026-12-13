import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { requireAdminPage } from "@/lib/admin-page";
import { getAdminPath, getLearningStats } from "@/server/admin-learning";

export default async function AdminLearningPage() {
  await requireAdminPage("learning", "/admin/learning");
  const [units, stats, t, format] = await Promise.all([
    getAdminPath(), getLearningStats(), getTranslations("admin.learning"), getFormatter(),
  ]);
  const counts = ["started", "completed", "passed", "xp", "activeStreaks", "longestStreak"] as const;

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>
      <Card>
        <CardHeader><CardTitle>{t("stats")}</CardTitle><CardDescription>{t("statsDescription")}</CardDescription></CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {counts.map((key) => (
              <div key={key} className="space-y-1 rounded-lg bg-admin-muted p-3">
                <dt className="text-sm text-muted-foreground">{t(key)}</dt>
                <dd className="text-xl font-semibold tabular-nums">{format.number(stats[key])}</dd>
              </div>
            ))}
            {([["completionRate", stats.completed, stats.started], ["passRate", stats.passed, stats.completed]] as const).map(([key, part, total]) => (
              <div key={key} className="space-y-1 rounded-lg bg-admin-muted p-3">
                <dt className="text-sm text-muted-foreground">{t(key)}</dt>
                <dd className="text-xl font-semibold tabular-nums">{total ? format.number(part / total, { style: "percent", maximumFractionDigits: 1 }) : t("unavailable")}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{t("tree")}</CardTitle><CardDescription>{t("treeDescription")}</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {!units.length && <p className="text-sm text-muted-foreground">{t("emptyPath")}</p>}
          {units.map((unit, index) => (
            <details key={unit.id} open={index === 0} className="rounded-lg border">
              <summary className="cursor-pointer rounded-lg bg-admin-muted px-4 py-3 font-medium">
                {t("unit", { level: unit.level, index: unit.index })} <span className="ms-2 text-sm text-muted-foreground">{t("lessonCount", { count: unit.lessons.length })}</span>
              </summary>
              <ol className="divide-y px-4">
                {unit.lessons.map((lesson) => (
                  <li key={lesson.id} className="space-y-2 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 wrap-anywhere font-medium">{t("lesson", { index: lesson.index })}{lesson.title && <> · {lesson.title}</>}</span>
                      <Badge variant={lesson.published ? "secondary" : "outline"}>{t(lesson.published ? "published" : "unpublished")}</Badge>
                      <span className="text-xs text-muted-foreground">{t("pathOrder", { order: lesson.pathOrder })}</span>
                      <Button asChild variant="outline" size="sm" className="sm:ms-auto">
                        <Link href={`/admin/learning/${encodeURIComponent(lesson.id)}`}>{t("edit")}</Link>
                      </Button>
                    </div>
                    <ol className="flex flex-wrap gap-1.5" aria-label={t("words")}>
                      {lesson.words.map(({ hskTermId, hskTerm: { word } }) => (
                        <li key={hskTermId}><Badge variant="outline" className="max-w-full whitespace-normal"><span lang="zh">{word.simplified}</span> {word.pinyinMarks}</Badge></li>
                      ))}
                    </ol>
                  </li>
                ))}
              </ol>
            </details>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
