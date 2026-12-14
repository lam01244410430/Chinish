import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ExamStart } from "@/components/exam-start";
import { requireUserPage } from "@/lib/session";
import { EXAM_SPECS, type ExamStandard } from "@/server/exam-spec";
import { listExamAttempts } from "@/server/exams";
import { listOfficialPapers } from "@/server/official";

export default async function ExamPage({ searchParams }: { searchParams: Promise<{ standard?: string }> }) {
  const requestedStandard = (await searchParams).standard;
  const standard: ExamStandard = requestedStandard === "2.0" ? "2.0" : "3.0";
  const userId = await requireUserPage(standard === "2.0" ? "/exam?standard=2.0" : "/exam");
  const t = await getTranslations("exam");
  const attempts = await listExamAttempts(userId);
  const official = (await listOfficialPapers()).filter((paper) => paper.standard === standard);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-extrabold">{t("title")}</h1>
        <nav aria-label={t("standard")} className="mt-3 flex flex-wrap gap-2">
          {(["3.0", "2.0"] as const).map((option) => (
            <Link
              key={option}
              href={`/exam?standard=${option}`}
              aria-current={standard === option ? "page" : undefined}
              className={`btn min-h-11 px-3 py-1.5 ${standard === option ? "bg-brand text-white" : "btn-ghost"}`}
            >
              {option}
            </Link>
          ))}
        </nav>
      </div>
      {official.length > 0 && (
        <section className="flex flex-col gap-2" data-testid="official-papers">
          <h2 className="text-lg font-bold">{t("officialTitle")} <span className="ml-1 rounded bg-jade px-2 py-0.5 align-middle text-xs font-semibold text-white">{t("free")}</span></h2>
          <p className="text-sm text-muted">
            {t("officialIntro")}
          </p>
          <div className="card divide-y divide-line">
            {official.map((p) => (
              <div key={p.id} data-standard={p.standard} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
                <span className="w-28 font-bold">HSK {p.level} <span className="text-xs font-normal text-muted">({p.standard})</span></span>
                <span className="flex-1 text-sm text-muted">
                  <span className="hanzi block text-ink">{p.title}</span>
                  {p.sections.map((s) => `${t(s.kind)} ${s.questions} · ${s.minutes}′`).join("  |  ")}
                </span>
                {p.available && <ExamStart standard={p.standard} level={p.level} paperId={p.id} />}
              </div>
            ))}
          </div>
        </section>
      )}
      <div>
        <h2 className="text-lg font-bold">{t("generatedTitle")}</h2>
        <p className="mt-1 text-sm text-muted">{t("intro")}</p>
      </div>
      <section className="flex flex-col gap-2" data-testid="generated-papers" data-standard={standard}>
        <h3 className="font-bold">HSK {standard}</h3>
        <div className="card divide-y divide-line">
          {Object.entries(EXAM_SPECS[standard]).map(([level, sections]) => (
            <div key={level} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
              <span className="w-16 font-bold">HSK {level}</span>
              <span className="flex-1 text-sm text-muted">
                {sections.map((s) => `${t(s.kind)} ${s.questions} · ${s.minutes}′`).join("  |  ")}
              </span>
              <ExamStart standard={standard} level={Number(level)} />
            </div>
          ))}
        </div>
      </section>
      {attempts.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-bold">{t("history")}</h2>
          <ul className="card divide-y divide-line">
            {attempts.map((a) => {
              const correct = a.result?.reduce((n, r) => n + r.correct, 0) ?? 0;
              const total = a.result?.reduce((n, r) => n + r.total, 0) ?? 0;
              return (
                <li key={a.attemptId}>
                  <Link href={`/exam/${a.attemptId}`} className="flex items-center gap-4 p-3 text-sm hover:bg-paper">
                    <span className="font-bold">HSK {a.level} ({a.standard}) · {t(a.origin === "official" ? "officialBadge" : "generatedBadge")}</span>
                    <span className="flex-1 text-muted">{a.startedAt.toISOString().slice(0, 16).replace("T", " ")} UTC</span>
                    <span className="font-semibold">{a.submitted ? `${correct}/${total}` : t("inProgress")}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
