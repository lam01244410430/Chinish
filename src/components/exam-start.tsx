"use client";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

/** Starts a generated paper, or the official paper `paperId` when given. */
export function ExamStart({ standard, level, paperId }: { standard: string; level: number; paperId?: string }) {
  const t = useTranslations("exam");
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const start = async () => {
    setState("busy");
    try {
      const { attemptId } = await api<{ attemptId: string }>(paperId ? "/api/exams/official" : "/api/exams/start", { body: paperId ? { paperId } : { standard, level } });
      window.location.assign(`/exam/${attemptId}`);
    } catch {
      setState("error");
    }
  };
  return (
    <Button variant={state === "error" ? "destructive" : paperId ? "outline" : "secondary"} loading={state === "busy"} onClick={start} data-testid={paperId ? `exam-start-${paperId}` : `exam-start-${standard}-${level}`}>
      {state === "error" ? t("startFailed") : t("start")}
      {state !== "busy" && <ArrowRight className="size-4" aria-hidden />}
    </Button>
  );
}
