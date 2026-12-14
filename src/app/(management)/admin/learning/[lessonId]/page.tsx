import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { LessonEditor } from "@/components/admin/learning/lesson-editor";
import { requireAdminPage } from "@/lib/admin-page";
import { pickMeaning } from "@/i18n/locales";
import { getAdminLesson } from "@/server/admin-learning";
import { previewLesson } from "@/server/lessons";
import type { Label } from "@/server/types";
import { saveLesson } from "./actions";

export default async function AdminLessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  await requireAdminPage("learning", `/admin/learning/${encodeURIComponent(lessonId)}`);
  const [lesson, exercises, t, q, locale] = await Promise.all([
    getAdminLesson(lessonId), previewLesson(lessonId), getTranslations("admin.learning"), getTranslations("lesson"), getLocale(),
  ]);
  if (!lesson) notFound();
  const label = (value: Label) => value.zh ?? pickMeaning(locale, value.en, value.vi);
  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <Button asChild variant="outline" size="sm"><Link href="/admin/learning">{t("back")}</Link></Button>
        <p className="text-sm text-muted-foreground">{t("unit", { level: lesson.unit.level, index: lesson.unit.index })}</p>
        <h1 className="text-3xl font-semibold tracking-tight">{t("editHeading", { index: lesson.index })}</h1>
      </header>
      <LessonEditor key={lesson.id} id={lesson.id} revision={lesson.revision} title={lesson.title}
        published={lesson.published} termIds={lesson.words.map((word) => word.hskTermId)} terms={lesson.terms} save={saveLesson} />
      <Card>
        <CardHeader><CardTitle>{t("preview")}</CardTitle><CardDescription>{t("previewDescription")}</CardDescription></CardHeader>
        <CardContent>
          {!exercises?.length && <p className="text-sm text-muted-foreground">{t("emptyPreview")}</p>}
          <ol className="grid gap-3 lg:grid-cols-2">
            {exercises?.map((exercise) => (
              <li key={exercise.index} className="space-y-2 rounded-lg border p-3">
                <div className="font-medium">{q(`q_${exercise.type}`)}</div>
                {exercise.type === "matching" ? (
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    {[exercise.left, exercise.right].map((options, index) => (
                      <ul key={index} className="space-y-1 break-words">{options.map((option) => <li key={option.id}>{label(option.label)}</li>)}</ul>
                    ))}
                  </div>
                ) : exercise.type === "arrange_chars" ? (
                  <>
                    <p className="text-sm">{label(exercise.prompt.meaning)} · {exercise.prompt.pinyin}</p>
                    <ul className="flex flex-wrap gap-2">
                      {exercise.tokens.map((token) => <li key={token.id} className="rounded-md bg-admin-muted px-2 py-1 text-sm">{token.text}</li>)}
                    </ul>
                  </>
                ) : (
                  <>
                    <p className="text-sm">{exercise.prompt.hanzi} {exercise.prompt.pinyin}{exercise.prompt.translation && <> {label(exercise.prompt.translation)}</>}{exercise.prompt.audioText && <> · {t("audio", { text: exercise.prompt.audioText })}</>}</p>
                    <ul className="flex flex-wrap gap-2">
                      {exercise.options.map((option) => <li key={option.id} className="rounded-md bg-admin-muted px-2 py-1 text-sm">{label(option.label)}</li>)}
                    </ul>
                  </>
                )}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
