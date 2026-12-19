import { ExternalLink } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { ReleaseTable } from "@/components/admin/android/release-table";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { requireAdminPage } from "@/lib/admin-page";
import { getAndroidReleaseOverview } from "@/server/admin-android";

export default async function AdminAndroidPage() {
  await requireAdminPage("android", "/admin/android");
  const [overview, t, format] = await Promise.all([getAndroidReleaseOverview(), getTranslations("admin"), getFormatter()]);
  const { build, offline, github, ota, applicationId, releasesURL, workflowURL } = overview;
  const update = github.latest?.update;
  const fields = ["versionCode", "versionName", "sha256", "size", "url", "digest"] as const;
  const byteSize = (size: number) => format.number(size, { style: "unit", unit: "byte" });

  return (
    <div className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("modules.android")}</h1>
          <p className="text-sm text-muted-foreground">{t("android.description")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><a href={releasesURL}>{t("android.releases")} <ExternalLink /></a></Button>
          <Button asChild><a href={workflowURL}>{t("android.workflow")} <ExternalLink /></a></Button>
        </div>
      </header>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("android.ota")}</CardTitle>
            <CardDescription>{github.latestTag ?? t("android.notAvailable")}</CardDescription>
          </CardHeader>
          <CardContent><Badge variant="outline" className="h-auto whitespace-normal">{t(`android.${ota}`)}</Badge></CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("android.repoBuild")}</CardTitle>
            <CardDescription>
              {build ? t("android.version", { versionName: build.versionName, versionCode: format.number(build.versionCode) }) : t("android.notAvailable")}
            </CardDescription>
          </CardHeader>
          {build && <CardContent><code className="break-all text-xs">{build.applicationId}</code></CardContent>}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("android.pack")}</CardTitle>
            <CardDescription>{t(`android.packSource.${offline.source}`)}</CardDescription>
          </CardHeader>
          {offline.source !== "unavailable" && <CardContent><code className="text-xs">{offline.manifest.id}</code></CardContent>}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("android.invariant")}</CardTitle>
            <CardDescription>{t("android.invariantDescription", { applicationId })}</CardDescription>
          </CardHeader>
          {build?.matchesApplicationId === false && <CardContent>{t("android.idMismatch")}</CardContent>}
        </Card>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("android.validation")}</CardTitle>
            <CardDescription>{t("android.validationDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            {update?.state === "available" ? (
              <dl className="divide-y">
                {fields.map((field) => (
                  <div key={field} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <dt className="text-sm">{t(`android.checks.${field}`)}</dt>
                    <dd><Badge variant="outline">{t(update.validation.checks[field] === null
                      ? "android.digestUnverified" : update.validation.checks[field] ? "android.passed" : "android.invalid")}</Badge></dd>
                  </div>
                ))}
              </dl>
            ) : <p className="text-sm text-muted-foreground">{t(`android.${ota}`)}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("android.packDetails")}</CardTitle>
            <CardDescription>{t("android.packDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            {offline.source !== "unavailable" ? (
              <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2 text-sm">
                <dt>{t("android.packFields.file")}</dt><dd className="break-all">{offline.manifest.file}</dd>
                <dt>{t("android.packFields.schema")}</dt><dd>{format.number(offline.manifest.schema)}</dd>
                <dt>{t("android.packFields.search")}</dt><dd>{offline.manifest.search}</dd>
                <dt>{t("android.packFields.bytes")}</dt><dd>{byteSize(offline.manifest.bytes)}</dd>
                <dt>{t("android.packFields.gzipBytes")}</dt><dd>{byteSize(offline.manifest.gzipBytes)}</dd>
                <dt>{t("android.packFields.sha256")}</dt><dd><code className="break-all text-xs">{offline.manifest.sha256}</code></dd>
                {(["word", "sense", "example", "hsk", "synonym", "antonym", "distinction"] as const).map((key) => (
                  <PackCount key={key} label={t(`android.packFields.${key}`)} value={format.number(offline.manifest.rows[key])} />
                ))}
              </dl>
            ) : <p className="text-sm text-muted-foreground">{t("android.packSource.unavailable")}</p>}
          </CardContent>
        </Card>
      </div>
      <section className="min-w-0 space-y-3">
        <h2 className="text-lg font-semibold">{t("android.releases")}</h2>
        <ReleaseTable releases={github.releases} unavailable={github.state === "unavailable"} />
      </section>
    </div>
  );
}

function PackCount({ label, value }: { label: string; value: string }) {
  return <><dt>{label}</dt><dd>{value}</dd></>;
}
