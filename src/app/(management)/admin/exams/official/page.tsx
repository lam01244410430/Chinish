import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { OfficialUploadForm } from "@/components/admin/exams/official-upload-form";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/admin/ui/accordion";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { requireAdminPage } from "@/lib/admin-page";
import { adminOfficialCatalog } from "@/server/admin-official";
import { repairOfficialPaperAvailability, setOfficialPaperEnabled } from "./actions";

export default async function OfficialCatalogPage() {
  await requireAdminPage("exams", "/admin/exams/official");
  const [t, format, { rows, blob, canUpload }] = await Promise.all([
    getTranslations("admin.exams"), getFormatter(), adminOfficialCatalog(),
  ]);
  return (
    <div className="min-w-0 space-y-5">
      <Button asChild variant="outline"><Link href="/admin/exams">{t("back")}</Link></Button>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("official")}</h1>
        <p className="text-sm text-muted-foreground">{t("officialDescription")}</p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>{t("inventory")}</CardTitle>
          <CardDescription>{t(blob ? "blobBackend" : "localBackend")}{!canUpload && <> {t("noUploads")}</>}</CardDescription>
        </CardHeader>
        <CardContent>
          <Accordion type="multiple">
            {rows.map((paper) => {
              const present = paper.assets.filter((file) => file.present).length;
              const unknown = paper.assets.some((file) => file.present === null);
              const missing = paper.assets.length - present;
              return (
                <AccordionItem key={paper.id} value={paper.id}>
                  <AccordionTrigger className="min-w-0">
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-semibold">{t("paperLevel", { standard: paper.standard, level: paper.level })}</span>
                      <span className="text-muted-foreground">{paper.title}</span>
                      <Badge variant={paper.enabled ? "default" : "outline"}>{t(paper.enabled ? "enabled" : "disabled")}</Badge>
                      <Badge variant={unknown || missing > 0 ? "outline" : "secondary"}>
                        {unknown ? t("unknownAssets") : missing ? t("missingAssets", { count: missing }) : t("completeAssets")}
                      </Badge>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button asChild variant="outline" size="sm"><a href={paper.sourcePage} target="_blank" rel="noreferrer">{t("source")}</a></Button>
                      <form action={setOfficialPaperEnabled.bind(null, paper.id, !paper.enabled)}>
                        <Button variant={paper.enabled ? "outline" : "default"} size="sm" type="submit">{t(paper.enabled ? "disablePaper" : "enablePaper")}</Button>
                      </form>
                      {blob && (paper.needsAuditRepair || (paper.enabled && !paper.available && present === paper.assets.length)) && (
                        <form action={repairOfficialPaperAvailability.bind(null, paper.id)}>
                          <Button size="sm" type="submit">{t(paper.enabled && !paper.available && present === paper.assets.length ? "makeAvailable" : "repairAssetAudit")}</Button>
                        </form>
                      )}
                      <span className="text-muted-foreground">{t(paper.available ? "startsAvailable" : "startsUnavailable")}</span>
                    </div>
                    <p className="text-muted-foreground">{t("assetCount", { present, total: paper.assets.length })}</p>
                    <ul className="divide-y rounded-md border">
                      {paper.assets.map((file) => (
                        <li key={file.name} className="space-y-2 p-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <code>{file.name}</code>
                              {file.afterExam && <span className="text-muted-foreground">{t("appendix")}</span>}
                            </div>
                            <Badge variant={file.present ? "secondary" : "outline"}>{t(file.present === null ? "unchecked" : file.present ? "present" : "missing")}</Badge>
                          </div>
                          {canUpload && file.present === false && <OfficialUploadForm id={paper.id} file={file.name} type={file.type} />}
                        </li>
                      ))}
                    </ul>
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
        </CardContent>
      </Card>
    </div>
  );
}
