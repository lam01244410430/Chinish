"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { api } from "@/lib/api";

export function ExamStart({ standard, level }: { standard: string; level: number }) {
  const t = useTranslations("exam");
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const start = async () => {
    setState("busy");
    try {
      const { attemptId } = await api<{ attemptId: string }>("/api/exams/start", { body: { standard, level } });
      window.location.assign(`/exam/${attemptId}`);
    } catch {
      setState("error");
    }
  };
  return (
    <button type="button" className="btn btn-primary px-3 py-1.5" disabled={state === "busy"} onClick={start} data-testid={`exam-start-${standard}-${level}`}>
      {state === "error" ? t("startFailed") : t("start")}
    </button>
  );
}
