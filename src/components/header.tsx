import { BookOpen, ClipboardList, Flame, GraduationCap, Repeat, Trophy, UserRound, Zap } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { currentUserId } from "@/server/auth";
import { getProgress } from "@/server/progress";
import { LocaleSwitch } from "./locale-switch";

export async function Header() {
  const t = await getTranslations();
  const userId = await currentUserId();
  const progress = userId ? await getProgress(userId) : null;
  const links = [
    { href: "/dictionary", label: t("nav.dictionary"), icon: BookOpen },
    { href: "/learn", label: t("nav.learn"), icon: GraduationCap },
    { href: "/review", label: t("nav.review"), icon: Repeat, badge: progress?.reviewsDue },
    { href: "/exam", label: t("nav.exam"), icon: ClipboardList },
    { href: "/leaderboard", label: t("nav.leaderboard"), icon: Trophy },
  ];
  return (
    <header data-site-header className="sticky top-3 z-30 mx-auto mt-3 w-[90%] rounded-[20px] bg-white/95 shadow-[0_1px_2px_rgba(15,23,42,0.06),0_8px_24px_rgba(15,23,42,0.10)] backdrop-blur sm:top-4 sm:mt-4 sm:rounded-[24px]">
      <div className="site-container mx-auto flex min-h-14 flex-wrap items-center gap-x-0 gap-y-1 px-4 py-2 sm:h-14 sm:flex-nowrap sm:gap-3 sm:px-6 sm:py-0">
        <Link href="/" aria-label="Chinish" className="mr-1 flex min-h-11 min-w-11 items-center gap-2 text-lg font-extrabold text-brand">
          <Image src="/brand/chinish/launcher.svg" alt="" width={32} height={32} className="h-8 w-8" priority />
          <span data-site-name className="hidden sm:inline">Chinish</span>
        </Link>
        <nav className="order-last flex w-full items-center justify-between gap-0.5 sm:order-none sm:w-auto sm:flex-1 sm:justify-start sm:gap-1" aria-label="Main">
          {links.map(({ href, label, icon: Icon, badge }) => (
            <Link key={href} href={href} className="relative flex min-h-11 min-w-11 items-center gap-1.5 rounded-lg px-1.5 text-sm font-semibold text-ink hover:bg-paper sm:px-2.5">
              <Icon size={18} className="shrink-0" aria-hidden />
              <span className="hidden lg:inline">{label}</span>
              <span className="sr-only lg:hidden">{label}</span>
              {badge ? <span className="rounded-full bg-brand px-1.5 text-[11px] leading-4 font-bold text-white">{badge}</span> : null}
            </Link>
          ))}
        </nav>
        {progress ? (
          <Link href="/dashboard" className="flex min-h-11 min-w-11 items-center gap-0 rounded-lg px-0 text-xs font-bold hover:bg-paper sm:gap-3 sm:px-2 sm:text-sm" aria-label={t("nav.dashboard")}>
            <span className="flex items-center gap-0.5 text-orange-500 sm:gap-1"><Flame size={18} aria-hidden />{progress.streak}</span>
            <span className="flex items-center gap-0.5 text-gold sm:gap-1"><Zap size={18} aria-hidden />{progress.xp}</span>
          </Link>
        ) : null}
        <div className="ml-auto flex shrink-0 items-center sm:ml-0 sm:gap-3">
          <LocaleSwitch label={t("profile.language")} />
          {userId ? (
            <Link href="/profile" aria-label={t("nav.profile")} className="btn btn-ghost min-h-11 min-w-11 px-0 shadow-none! active:translate-y-0! sm:h-9 sm:min-h-9! sm:px-3 sm:py-0!">
              <UserRound size={18} className="sm:hidden" aria-hidden />
              <span className="hidden sm:inline">{t("nav.profile")}</span>
              <span className="sr-only sm:hidden">{t("nav.profile")}</span>
            </Link>
          ) : (
            <Link href="/login" className="btn btn-primary min-h-11 min-w-11 shrink-0 px-2 shadow-none! active:translate-y-0! sm:h-9 sm:min-h-9! sm:px-3 sm:py-0!">{t("nav.login")}</Link>
          )}
        </div>
      </div>
    </header>
  );
}
