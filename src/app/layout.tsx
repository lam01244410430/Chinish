import type { Metadata } from "next";
import { Noto_Sans_SC } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { GroupPresence } from "@/components/group-presence";
import { Header } from "@/components/header";
import { SiteFooter } from "@/components/site-footer";
import { StudyTimeTracker } from "@/components/study-time-tracker";
import { rootClientMessages } from "@/lib/root-message-allowlist";
import { currentUserId } from "@/server/auth";
import { db } from "@/server/db";
import "./fonts/chinish-han-ext.css";
import "./globals.css";

const notoSansSC = Noto_Sans_SC({
  weight: ["400", "500", "700"],
  display: "swap",
  preload: false,
  variable: "--font-noto-sc",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("metadata");
  return {
    title: t("title"),
    description: t("description"),
    icons: {
      icon: [{ url: "/brand/chinish/launcher.svg", type: "image/svg+xml" }],
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, userId, messages] = await Promise.all([getLocale(), currentUserId(), getMessages()]);
  const membership = userId
    ? await db.groupMember.findFirst({
      where: { userId, leftAt: null },
      select: { groupId: true },
    })
    : null;
  return (
    <html lang={locale} className={notoSansSC.variable}>
      <body className="flex min-h-screen flex-col antialiased">
        <NextIntlClientProvider messages={rootClientMessages(messages)}>
          <Header />
          {userId && <GroupPresence groupId={membership?.groupId ?? null} />}
          {userId && <StudyTimeTracker />}
          <main className="site-main mx-auto w-full flex-1 px-4 py-6">{children}</main>
          <SiteFooter />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
