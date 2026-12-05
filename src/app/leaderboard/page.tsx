import Link from "next/link";
import { Medal } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/session";
import { getLeaderboard, leaderboardMetric } from "@/server/leaderboard";

const metrics = ["total", "today", "streak"] as const;
const medalStyles = ["bg-amber-100 text-amber-800", "bg-slate-200 text-slate-700", "bg-orange-100 text-orange-800"];

export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const metric = leaderboardMetric((await searchParams).tab);
  const userId = await requireUserPage(`/leaderboard?tab=${metric}`);
  const [t, format, board] = await Promise.all([
    getTranslations("leaderboard"), getFormatter(), getLeaderboard(userId, metric),
  ]);
  const valueLabel = metric === "streak" ? t("days") : t("xp");

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-extrabold">{t("title")}</h1>
        <p className="mt-2 text-sm text-muted">{t("description")}</p>
      </div>
      <nav className="flex gap-1 border-b border-line" aria-label={t("tabs")}>
        {metrics.map((tab) => (
          <Link
            key={tab}
            href={`/leaderboard?tab=${tab}`}
            aria-current={metric === tab ? "page" : undefined}
            className={`min-w-0 flex-1 border-b-2 px-2 py-3 text-center text-sm font-bold focus-visible:outline-2 focus-visible:outline-brand ${metric === tab ? "border-brand bg-brand-soft text-brand-dark" : "border-transparent text-muted hover:bg-white hover:text-ink"}`}
          >
            {t(tab)}
          </Link>
        ))}
      </nav>
      {board.self && (
        <section className="rounded-2xl border border-brand/30 bg-brand-soft p-4" data-testid="leaderboard-self" aria-label={t("yourRank", { rank: board.self.rank })}>
          <p className="font-bold text-brand-dark">{t("yourRank", { rank: board.self.rank })}</p>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 break-all font-semibold">{board.self.name}</span>
            <span className="tabular-nums">{format.number(board.self.value)} {valueLabel} · {t("passedCount", { n: board.self.lessonsPassed })}</span>
          </div>
          {!board.showOnLeaderboard && <p className="mt-2 text-sm text-brand-dark">{t("hidden")}</p>}
        </section>
      )}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm tabular-nums" data-testid="leaderboard-table">
          <caption className="sr-only">{t("top50", { metric: t(metric) })}</caption>
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th scope="col" className="px-3 py-3 text-left sm:px-4">{t("rank")}</th>
              <th scope="col" className="px-2 py-3 text-left">{t("name")}</th>
              <th scope="col" className="px-2 py-3 text-right">{valueLabel}</th>
              <th scope="col" className="px-3 py-3 text-right sm:px-4">{t("passed")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {board.entries.map((entry) => (
              <tr key={entry.userId} data-self={entry.userId === userId} className={entry.userId === userId ? "bg-brand-soft font-semibold" : "hover:bg-paper"}>
                <td className="px-3 py-3 sm:px-4">
                  {entry.rank <= 3 ? (
                    <span className={`inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-full px-2 font-bold ${medalStyles[entry.rank - 1]}`} aria-label={t("medal", { rank: entry.rank })}>
                      <Medal size={16} aria-hidden />{entry.rank}
                    </span>
                  ) : entry.rank}
                </td>
                <th scope="row" className="max-w-40 break-all px-2 py-3 text-left font-medium sm:max-w-80">
                  {entry.name}
                  {entry.userId === userId && <span className="ml-1 text-brand-dark">{t("you")}</span>}
                </th>
                <td className="px-2 py-3 text-right">{format.number(entry.value)}</td>
                <td className="px-3 py-3 text-right sm:px-4">{format.number(entry.lessonsPassed)}</td>
              </tr>
            ))}
            {board.entries.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-muted">{t("empty")}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted">{t("rankingNote")}</p>
      <Link href="/profile" className="text-sm font-semibold text-brand underline underline-offset-4">{t("privacySettings")}</Link>
    </div>
  );
}
