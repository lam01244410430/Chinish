"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import type { AccountStatus, UserRole } from "@prisma/client";
import { changeAccount } from "@/app/(management)/admin/users/actions";
import { Button } from "@/components/admin/ui/button";
import { NativeSelect } from "@/components/admin/ui/native-select";

const roles = ["USER", "MODERATOR", "ADMIN"] as const;
const errors = ["self_lockout", "last_admin", "forbidden", "unauthorized", "conflict", "not_found", "bad_request"] as const;

export function AccountControls({ id, role, status }: { id: string; role: UserRole; status: AccountStatus }) {
  const t = useTranslations("admin.users");
  const [armed, setArmed] = useState<"status" | "signout" | null>(null);
  const [result, submit, pending] = useActionState(async (_: Awaited<ReturnType<typeof changeAccount>> | null, data: FormData) => {
    const type = data.get("type");
    const change = type === "status" ? { type, status: status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" } as const
      : type === "signout" ? { type } as const
      : { type: "role", role: data.get("role") as UserRole } as const;
    const next = await changeAccount(id, change);
    setArmed(null);
    return next;
  }, null);
  const error = result?.ok === false ? errors.find((code) => code === result.error) ?? "internal" : null;
  const statusAction = status === "ACTIVE" ? t("suspend") : t("reactivate");
  return (
    <form action={submit} className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm font-medium">{t("role")}
          <NativeSelect key={role} name="role" defaultValue={role} disabled={pending}>
            {roles.map((option) => <option key={option} value={option}>{t(`roles.${option}`)}</option>)}
          </NativeSelect>
        </label>
        <Button type="submit" name="type" value="role" disabled={pending || !!armed}>{t("saveRole")}</Button>
      </div>
      {!armed && <div className="flex flex-wrap gap-2">
        <Button type="button" variant={status === "ACTIVE" ? "destructive" : "outline"} onClick={() => setArmed("status")} disabled={pending}>{statusAction}</Button>
        <Button type="button" variant="outline" onClick={() => setArmed("signout")} disabled={pending}>{t("forceSignout")}</Button>
      </div>}
      {armed && <div className="space-y-2 rounded-md border bg-admin-muted p-3">
        <p className="text-sm">{t(armed === "signout" ? "confirmSignout" : status === "ACTIVE" ? "confirmSuspend" : "confirmReactivate")}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="type" value={armed} disabled={pending}>{t("confirm")}</Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setArmed(null)}>{t("cancel")}</Button>
        </div>
      </div>}
      {error && <p role="alert" className="text-sm text-destructive">{t(`errors.${error}`)}</p>}
      {result?.ok && <p role="status" className="text-sm text-muted-foreground">{t("saved")}</p>}
    </form>
  );
}
