"use client";

import { useTranslations } from "next-intl";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function ExamLevelFilter({ level, levels }: { level: string; levels: { value: string; href: string }[] }) {
  const t = useTranslations("exam");
  return (
    <Select value={level} onValueChange={(value) => {
      const item = levels.find((option) => option.value === value);
      if (item) window.location.assign(item.href);
    }}>
      <SelectTrigger className="w-auto min-w-0" aria-label={t("levelFilter")}><SelectValue /></SelectTrigger>
      <SelectContent>
        {levels.map(({ value }) => (
          <SelectItem key={value} value={value}>{value === "all" ? t("allLevels") : t("levelTitle", { level: value })}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
