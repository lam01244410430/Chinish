import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Header } from "@/components/header";
import "./globals.css";

export const metadata: Metadata = {
  title: "Chinish — Học tiếng Trung",
  description: "Từ điển Trung–Việt–Anh và lộ trình học HSK.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const t = await getTranslations("common");
  return (
    <html lang={locale}>
      <body className="flex min-h-screen flex-col antialiased">
        <NextIntlClientProvider>
          <Header />
          <main className="site-main mx-auto w-full flex-1 px-4 py-6">{children}</main>
          <footer className="border-t border-line bg-white">
            <div className="site-container mx-auto px-4 py-4 text-center text-xs text-muted">{t("footer")}</div>
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
