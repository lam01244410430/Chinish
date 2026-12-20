import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DesignSystemPreview } from "./preview";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("designSystem");
  return { title: t("name"), robots: { index: false, follow: false } };
}

export default function Page() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DesignSystemPreview />;
}
