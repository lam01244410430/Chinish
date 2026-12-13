"use client";

import { put } from "@vercel/blob/client";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { prepareOfficialAssetUpload, publishOfficialAsset } from "@/app/(management)/admin/exams/official/actions";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

type UploadError = NonNullable<Awaited<ReturnType<typeof publishOfficialAsset>>["error"]>;

export function OfficialUploadForm({ id, file, type }: { id: string; file: string; type: string }) {
  const t = useTranslations("admin.exams");
  const inputId = useId();
  const [error, setError] = useState<UploadError | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form className="min-w-0 space-y-2" onSubmit={(event) => {
      event.preventDefault();
      const upload = new FormData(event.currentTarget).get("asset");
      if (!(upload instanceof File) || !upload.size) return;
      if (upload.name !== file) return setError("invalidAsset");
      setError(null);
      startTransition(async () => {
        try {
          const input = { id, file, originalName: upload.name, size: upload.size };
          const grant = await prepareOfficialAssetUpload(input);
          if ("error" in grant) return setError(grant.error);
          await put(grant.pathname, upload, {
            token: grant.clientToken, access: "private", contentType: type, multipart: upload.size > 5 * 1024 * 1024,
          });
          const result = await publishOfficialAsset({ ...input, grantId: grant.grantId });
          if (result.error) setError(result.error);
        } catch {
          setError("uploadFailed");
        }
      });
    }}>
      <label htmlFor={inputId} className="sr-only">{t("fileForUpload", { file })}</label>
      <div className="flex flex-wrap gap-2">
        <Input id={inputId} name="asset" type="file" accept={type} required disabled={pending} className="w-full sm:max-w-64" />
        <Button type="submit" size="sm" variant="outline" disabled={pending}>{t(pending ? "uploading" : "upload")}</Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{t(error)}</p>}
    </form>
  );
}
