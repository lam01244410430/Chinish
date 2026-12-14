import { getTranslations } from "next-intl/server";
import { LocaleSwitch } from "@/components/locale-switch";
import { LeaderboardVisibility } from "@/components/leaderboard-visibility";
import { requireUserPage } from "@/lib/session";
import { signOut } from "@/server/auth";
import { db } from "@/server/db";

export default async function ProfilePage() {
  const userId = await requireUserPage("/profile");
  const t = await getTranslations();
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, name: true, showOnLeaderboard: true } });
  return (
    <div className="mx-auto flex max-w-md flex-col gap-5">
      <h1 className="text-2xl font-extrabold">{t("profile.title")}</h1>
      <div className="card space-y-4 p-5">
        <div>
          <p className="text-xs font-bold text-muted uppercase">{t("auth.email")}</p>
          <p className="wrap-anywhere">{user.email}</p>
        </div>
        {user.name && <p className="font-semibold">{user.name}</p>}
        <section id="preferences" className="scroll-mt-32 space-y-4">
          <h2 className="font-semibold">{t("accountMenu.settings")}</h2>
          <div>
            <p className="mb-1 text-xs font-bold text-muted uppercase">{t("profile.language")}</p>
            <LocaleSwitch label={t("profile.language")} />
          </div>
          <LeaderboardVisibility initialVisible={user.showOnLeaderboard} />
        </section>
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <button type="submit" className="btn btn-ghost">{t("profile.signOut")}</button>
        </form>
      </div>
    </div>
  );
}
