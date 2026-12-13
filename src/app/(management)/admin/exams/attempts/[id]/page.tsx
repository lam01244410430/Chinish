import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { requireAdminPage } from "@/lib/admin-page";
import { getGeneratedAttempt } from "@/server/admin-exams";

export default async function AttemptDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdminPage("exams", `/admin/exams/attempts/${encodeURIComponent(id)}`);
  const [attempt, t, format] = await Promise.all([getGeneratedAttempt(id), getTranslations("admin.exams"), getFormatter()]);
  if (!attempt) notFound();
  const timestamp = (date: Date | null) => date ? format.dateTime(date, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) : t("notAvailable");
  const fields = [
    ["attemptId", attempt.id],
    ["learner", attempt.user.name ? t("learnerWithEmail", { name: attempt.user.name, email: attempt.user.email }) : attempt.user.email],
    ["startedAt", timestamp(attempt.startedAt)],
    ["sectionStartedAt", timestamp(attempt.sectionStart)],
    ["submittedAt", timestamp(attempt.submittedAt)],
  ] as const;
  return (
    <div className="min-w-0 space-y-5">
      <Button asChild variant="outline"><Link href="/admin/exams">{t("back")}</Link></Button>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("attemptDetail")}</h1>
        <p className="text-sm text-muted-foreground">{t("detailDescription")}</p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>{t("paperLevel", { standard: attempt.standard, level: attempt.level })}</CardTitle>
          <CardDescription><Badge variant="secondary">{t(attempt.submittedAt ? "submitted" : "notSubmitted")}</Badge></CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fields.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-sm text-muted-foreground">{t(label)}</dt><dd className="break-all font-medium">{value}</dd></div>)}
          </dl>
        </CardContent>
      </Card>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("sectionProgress")}</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {attempt.progress.map(({ kind, answered, questions, result }, index) => (
            <Card key={kind}>
              <CardHeader><CardTitle>{t(kind)}</CardTitle>{!attempt.submittedAt && index === attempt.sectionIndex && <CardDescription>{t("lastRecordedSection")}</CardDescription>}</CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p>{t("answered", { answered, questions })}</p>
                {result && <><p>{t("sectionScore", result)}</p>{result.ungraded > 0 && <p>{t("ungraded", { count: result.ungraded })}</p>}</>}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
