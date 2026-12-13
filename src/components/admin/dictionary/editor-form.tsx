"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/admin/ui/button";
import { Textarea } from "@/components/admin/ui/textarea";
import { saveDictionary } from "@/app/(management)/admin/dictionary/actions";

export function SummaryField({ label, name, value }: { label: string; name: string; value: string }) {
  const [serverValue, setServerValue] = useState(value);
  const [draft, setDraft] = useState<string | null>(null);
  if (serverValue !== value) {
    setServerValue(value);
    if (draft === value) setDraft(null);
  }

  return (
    <label className="grid min-w-0 gap-1 text-sm font-medium">
      {label}
      <Textarea aria-label={label} name={name} maxLength={20_000} value={draft ?? value}
        onChange={(event) => setDraft(event.target.value === value ? null : event.target.value)} />
    </label>
  );
}

export function EditorForm({ wordId, operation, deleteOperation, reset, children }: {
  wordId: string | null;
  operation: string;
  deleteOperation?: string;
  reset?: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("admin.dictionary");
  const ref = useRef<HTMLFormElement>(null);
  const [result, dispatch, pending] = useActionState(saveDictionary.bind(null, wordId), { status: "idle" });
  useEffect(() => {
    if (reset && result.status === "saved") ref.current?.reset();
  }, [reset, result]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const selected = button?.value || operation;
    if (selected === deleteOperation && !window.confirm(t(selected === "deleteWord" ? "confirmWord" : selected === "deleteSense" ? "confirmSense" : "confirm"))) return;
    const values = new FormData(event.currentTarget);
    values.set("operation", selected);
    startTransition(() => dispatch(values));
  }

  return (
    <form ref={ref} onSubmit={submit} className="space-y-3">
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        {children}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" value={operation}>{pending ? t("saving") : t(operation === "assignTerm" ? "assign" : "save")}</Button>
          {deleteOperation && <Button type="submit" variant="destructive" value={deleteOperation} formNoValidate>{t("delete")}</Button>}
        </div>
      </fieldset>
      {result.status !== "idle" && !pending && (
        <p role={result.status === "saved" ? "status" : "alert"} className={result.status === "saved" ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
          {t(`status.${result.status}`)}
        </p>
      )}
    </form>
  );
}
