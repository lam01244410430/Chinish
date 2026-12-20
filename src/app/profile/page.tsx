import { LogOut, Settings2, UserRound } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LocaleSwitch } from "@/components/locale-switch";
import { LeaderboardVisibility } from "@/components/leaderboard-visibility";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { requireUserPage } from "@/lib/session";
import { signOut } from "@/server/auth";
import { db } from "@/server/db";

export default async function ProfilePage() {
  const userId = await requireUserPage("/profile");
  const t = await getTranslations();
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, name: true, showOnLeaderboard: true } });
  return (
    <div className="mx-auto grid max-w-xl gap-5 sm:py-6">
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-ds-line bg-ds-paper">
          <span className="mb-2 grid size-12 place-items-center rounded-ds-control bg-brand-soft text-brand-dark">
            <UserRound aria-hidden className="size-6" />
          </span>
          <h1 className="text-ds-display font-extrabold tracking-tight">{t("profile.title")}</h1>
          <CardDescription>{t("profile.description")}</CardDescription>
        </CardHeader>
        <CardContent className="pt-5 sm:pt-6">
          <div className="flex items-center gap-3 rounded-ds-control bg-ds-paper p-4">
            <Avatar className="size-12 shrink-0" aria-hidden><AvatarFallback>{Array.from(user.name || user.email)[0]?.toLocaleUpperCase()}</AvatarFallback></Avatar>
            <div className="min-w-0">
              {user.name && <p className="wrap-anywhere font-bold">{user.name}</p>}
              <p className="text-ds-caption font-semibold text-ds-muted">{t("auth.email")}</p>
              <p className="wrap-anywhere text-sm">{user.email}</p>
            </div>
          </div>
        </CardContent>
        <CardFooter>
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/" });
            }}
          >
            <Button type="submit" variant="outline"><LogOut className="size-4" aria-hidden />{t("profile.signOut")}</Button>
          </form>
        </CardFooter>
      </Card>
      <Card id="preferences" className="scroll-mt-32">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Settings2 className="size-5 text-brand-dark" aria-hidden />{t("accountMenu.settings")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">{t("profile.language")}</p>
            <LocaleSwitch label={t("profile.language")} />
          </div>
          <Separator />
          <LeaderboardVisibility initialVisible={user.showOnLeaderboard} />
        </CardContent>
      </Card>
    </div>
  );
}
