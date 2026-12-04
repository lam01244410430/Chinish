import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { HanziStroke } from "@/components/hanzi-stroke";
import { HskBadge } from "@/components/hsk-badge";
import { SaveButton } from "@/components/save-button";
import { SearchBox } from "@/components/search-box";
import { SpeakButton } from "@/components/speak-button";
import { WordRow } from "@/components/word-row";
import { hasHan } from "@/lib/pinyin";
import { currentUserId } from "@/server/auth";
import { ApiError } from "@/server/errors";
import { getWord } from "@/server/words";

function Senses({ title, senses, lang }: { title: string; senses: string[]; lang: string }) {
  return (
    <section className="card p-5">
      <h2 className="mb-3 text-xs font-bold tracking-wide text-muted uppercase">{title}</h2>
      <ol className="space-y-2" lang={lang}>
        {senses.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-bold text-brand">{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default async function WordPage({ params }: { params: Promise<{ wordId: string }> }) {
  const { wordId } = await params;
  const userId = await currentUserId();
  const data = await getWord(wordId, userId).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const { word, characters, related, saved } = data;
  const t = await getTranslations("word");
  const locale = await getLocale();
  const chars = [...word.simplified].filter(hasHan).slice(0, 6);
  const vi = <Senses key="vi" title={t("meaningVi")} senses={word.meaningVi} lang="vi" />;
  const en = <Senses key="en" title={t("meaningEn")} senses={word.meaningEn} lang="en" />;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <SearchBox />
      <section className="card flex flex-wrap items-center gap-5 p-6">
        <h1 className="hanzi text-6xl font-medium sm:text-7xl" lang="zh-Hans">{word.simplified}</h1>
        <div className="flex min-w-40 flex-1 flex-col gap-2">
          <div className="flex items-center gap-3">
            <span className="text-2xl font-semibold text-brand" data-testid="pinyin">{word.pinyin}</span>
            <SpeakButton text={word.simplified} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            {word.hskLevel != null ? <HskBadge level={word.hskLevel} /> : <span className="rounded-full bg-paper px-2 py-0.5 text-xs">{t("notHsk")}</span>}
            {word.pos.map((p) => <span key={p} className="rounded-full bg-paper px-2 py-0.5 text-xs">{p}</span>)}
            {word.traditional !== word.simplified && <span>{t("traditional")}: <span className="hanzi text-base text-ink" lang="zh-Hant">{word.traditional}</span></span>}
          </div>
        </div>
        <SaveButton wordId={word.id} initialSaved={saved} signedIn={Boolean(userId)} />
      </section>

      {word.meaningVi.length === 0 && word.meaningEn.length > 0 && locale === "vi" && <p className="text-sm text-muted">{t("noVi")}</p>}
      {(locale === "vi" ? [vi, en] : [en, vi]).filter((s) => s.props.senses.length > 0)}

      {chars.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-4 text-xs font-bold tracking-wide text-muted uppercase">{t("strokes")}</h2>
          <div className="flex flex-wrap justify-center gap-5 sm:justify-start">
            {chars.map((c, i) => <HanziStroke key={`${c}${i}`} char={c} />)}
          </div>
        </section>
      )}

      {characters.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-bold tracking-wide text-muted uppercase">{t("chars")}</h2>
          <ul className="card divide-y divide-line overflow-hidden">{characters.map((w) => <li key={w.id}><WordRow word={w} locale={locale} /></li>)}</ul>
        </section>
      )}
      {related.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-bold tracking-wide text-muted uppercase">{t("related")}</h2>
          <ul className="card divide-y divide-line overflow-hidden">{related.map((w) => <li key={w.id}><WordRow word={w} locale={locale} /></li>)}</ul>
        </section>
      )}
      <p className="text-xs text-muted">{t("source")}</p>
    </div>
  );
}
