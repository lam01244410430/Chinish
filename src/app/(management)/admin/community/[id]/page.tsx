import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { z } from "zod";
import { queueStatuses } from "@/lib/admin-community";
import { requireAdminPage } from "@/lib/admin-page";
import { getModerationHistory } from "@/server/contributions";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/admin/ui/table";

const pageNumber = z.coerce.number().int().min(1).max(100_000).catch(1);
const metadata = z.object({ from: z.enum(queueStatuses).optional(), decision: z.enum(queueStatuses) });

export default async function ModerationHistoryPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const path = `/admin/community/${encodeURIComponent(id)}`;
  await requireAdminPage("community", path);
  const page = pageNumber.parse((await searchParams).page);
  const [t, f, history] = await Promise.all([getTranslations("admin"), getFormatter(), getModerationHistory(id, page)]);
  if (!history) notFound();
  return (
    <div className="min-w-0 space-y-5">
      <Button asChild variant="ghost"><Link href="/admin/community">{t("community.back")}</Link></Button>
      <h1 className="text-3xl font-semibold tracking-tight">{t("community.history")}</h1>
      <Card>
        <CardHeader><CardTitle>{t("community.content")}</CardTitle></CardHeader>
        <CardContent><p className="wrap-anywhere whitespace-pre-wrap">{history.body}</p></CardContent>
      </Card>
      <Card className="py-2">
        <Table aria-label={t("community.history")}>
          <TableHeader><TableRow>
            <TableHead scope="col">{t("audit.timestamp")}</TableHead>
            <TableHead scope="col">{t("community.reviewer")}</TableHead>
            <TableHead scope="col">{t("community.previousStatus")}</TableHead>
            <TableHead scope="col">{t("community.status")}</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {history.events.map((event) => {
              const meta = metadata.safeParse(event.metadata);
              return <TableRow key={event.id}>
                <TableCell>{f.dateTime(event.createdAt, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })}</TableCell>
                <TableCell>{event.actor?.name || event.actor?.email || t("audit.unknownActor")}</TableCell>
                <TableCell>{meta.success && meta.data.from ? t(`community.states.${meta.data.from}`) : t("community.unrecorded")}</TableCell>
                <TableCell>{meta.success ? <Badge variant="secondary">{t(`community.states.${meta.data.decision}`)}</Badge> : t("community.unrecorded")}</TableCell>
              </TableRow>;
            })}
            {history.events.length === 0 && <TableRow><TableCell colSpan={4}>{t("community.emptyHistory")}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
      {(page > 1 || history.hasNext) && <nav aria-label={t("community.history")} className="flex justify-end gap-2">
        {page > 1 && <Button asChild variant="outline"><Link href={`${path}?page=${page - 1}`}>{t("audit.previous")}</Link></Button>}
        {history.hasNext && <Button asChild variant="outline"><Link href={`${path}?page=${page + 1}`}>{t("audit.next")}</Link></Button>}
      </nav>}
    </div>
  );
}
