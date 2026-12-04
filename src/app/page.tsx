import { BookOpen, Brain, Map } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SearchBox } from "@/components/search-box";
import { currentUserId } from "@/server/auth";

const EXAMPLES = ["你好", "nihao", "xin chào", "hello", "学习"];

export default async function Home() {
  if (await currentUserId()) redirect("/learn");
  const t = await getTranslations();
  const features = [
    { icon: BookOpen, title: t("home.f1t"), desc: t("home.f1d") },
    { icon: Map, title: t("home.f2t"), desc: t("home.f2d") },
    { icon: Brain, title: t("home.f3t"), desc: t("home.f3d") },
  ];
  return (
    <div className="flex flex-col items-center gap-10 py-8 sm:py-14">
      <div className="max-w-2xl text-center">
        <h1 className="text-3xl leading-tight font-extrabold tracking-tight sm:text-5xl">{t("home.title")}</h1>
        <p className="mt-4 text-base text-muted sm:text-lg">{t("home.subtitle")}</p>
      </div>
      <div className="w-full max-w-2xl">
        <SearchBox large />
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
          {t("search.hint")}
          {EXAMPLES.map((q) => (
            <Link key={q} href={`/dictionary?q=${encodeURIComponent(q)}`} className="hanzi rounded-full border border-line bg-white px-3 py-1 text-ink hover:border-brand hover:text-brand">{q}</Link>
          ))}
        </p>
      </div>
      <Link href="/signup" className="btn btn-jade px-8 py-3.5 text-base">{t("home.cta")}</Link>
      <div className="grid w-full gap-4 sm:grid-cols-3">
        {features.map(({ icon: Icon, title, desc }) => (
          <div key={title} className="card p-5">
            <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><Icon size={22} /></span>
            <h2 className="font-bold">{title}</h2>
            <p className="mt-1 text-sm text-muted">{desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
