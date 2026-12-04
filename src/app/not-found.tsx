import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function NotFound() {
  const t = await getTranslations("common");
  return (
    <div className="flex flex-col items-center gap-4 py-24 text-center">
      <p className="hanzi text-6xl text-line">无</p>
      <h1 className="text-xl font-bold">{t("notFound")}</h1>
      <Link href="/" className="btn btn-primary">{t("home")}</Link>
    </div>
  );
}
