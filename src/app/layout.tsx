import type { Metadata } from "next";
import { Noto_Sans_SC } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { Header } from "@/components/header";
import { SiteFooter } from "@/components/site-footer";
import { StudyTimeTracker } from "@/components/study-time-tracker";
import "./fonts/chinish-han-ext.css";
import "./globals.css";

const notoSansSC = Noto_Sans_SC({
  weight: ["400", "500", "700"],
  display: "swap",
  preload: false,
  variable: "--font-noto-sc",
});

export const metadata: Metadata = {
  title: "Chinish — Học tiếng Trung",
  description: "Từ điển Trung–Việt–Anh và lộ trình học HSK.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={notoSansSC.variable}>
      <body className="flex min-h-screen flex-col antialiased">
        <NextIntlClientProvider>
          <Header />
          <main className="site-main mx-auto w-full flex-1 px-4 py-6">{children}</main>
          <SiteFooter />
          <StudyTimeTracker />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
