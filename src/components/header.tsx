import { BookOpen, ClipboardList, Flame, GraduationCap, Repeat, Trophy, Users, Zap } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { hasPermission } from "@/lib/admin-permissions";
import { resolveAdminRole } from "@/server/admin-access";
import { currentUserId, signOut } from "@/server/auth";
import { db } from "@/server/db";
import { getProgress } from "@/server/progress";
import { AccountMenu } from "./account-menu";
import { LocaleSwitch } from "./locale-switch";
import { Button } from "./ui/button";

export async function Header() {
  const t = await getTranslations();
  const userId = await currentUserId();
  const [account, progress] = userId ? await Promise.all([
    db.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, image: true, role: true, status: true },
    }),
    getProgress(userId),
  ]) : [null, null];
  const role = account ? resolveAdminRole(account, process.env.CHINISH_ADMIN_USER_IDS, process.env.CHINISH_MODERATOR_USER_IDS) : "USER";
  const links = [
    { href: "/dictionary", label: t("nav.dictionary"), icon: BookOpen },
    { href: "/learn", label: t("nav.learn"), icon: GraduationCap },
    { href: "/review", label: t("nav.review"), icon: Repeat, badge: progress?.reviewsDue },
    { href: "/exam", label: t("nav.exam"), icon: ClipboardList },
    { href: "/groups", label: t("nav.groups"), icon: Users },
    { href: "/leaderboard", label: t("nav.leaderboard"), icon: Trophy },
  ];
  return (
    <header data-site-header className="sticky top-3 z-30 mx-auto mt-3 w-[90%] rounded-[20px] bg-white/95 shadow-[0_1px_2px_rgba(15,23,42,0.06),0_8px_24px_rgba(15,23,42,0.10)] backdrop-blur sm:top-4 sm:mt-4 sm:rounded-[24px]">
      <div className="site-container mx-auto flex min-h-14 flex-wrap items-center gap-x-0 gap-y-1 px-4 py-2 sm:h-14 sm:flex-nowrap sm:gap-3 sm:px-6 sm:py-0">
        <Link href="/" aria-label={t("nav.brand")} className="mr-1 flex min-h-11 min-w-11 items-center gap-2 text-lg font-extrabold text-brand">
          <Image src="/brand/chinish/launcher.svg" alt="" width={32} height={32} className="h-8 w-8" priority />
          <span data-site-name className="hidden sm:inline">{t("nav.brand")}</span>
        </Link>
        <nav className="order-last flex w-full items-center justify-between gap-0.5 sm:order-none sm:w-auto sm:flex-1 sm:justify-start sm:gap-1" aria-label={t("nav.main")}>
          {links.map(({ href, label, icon: Icon, badge }) => (
            <Button key={href} asChild variant="ghost" size="sm" className="justify-start gap-1.5 px-1.5 sm:px-2.5">
              <Link href={href} prefetch={href === "/groups" ? false : undefined}>
                <Icon size={18} aria-hidden />
                <span className="hidden lg:inline">{label}</span>
                <span className="sr-only lg:hidden">{label}</span>
                {badge ? <span className="rounded-full bg-brand-dark px-1.5 text-[11px] leading-4 font-bold text-ds-on-brand">{badge}</span> : null}
              </Link>
            </Button>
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
          {account?.status === "ACTIVE" ? (
            <AccountMenu
              name={account.name?.trim() || account.email}
              image={account.image}
              isAdmin={role === "ADMIN"}
              canOpenAdmin={hasPermission(role, "workspace")}
              signOutAction={async () => {
                "use server";
                await signOut({ redirectTo: "/" });
              }}
            />
          ) : (
            <Button asChild size="sm" className="px-2 shadow-none sm:px-3">
              <Link href="/login">{t("nav.login")}</Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
