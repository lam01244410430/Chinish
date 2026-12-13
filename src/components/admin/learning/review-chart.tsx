"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/admin/ui/chart";
import type { getGameStats } from "@/server/admin-games";

export function ReviewChart({ activity, metric }: {
  activity: Awaited<ReturnType<typeof getGameStats>>["activity"];
  metric: "reviews" | "retention";
}) {
  const t = useTranslations("admin.games");
  const format = useFormatter();
  const labelDate = (value: string) => format.dateTime(new Date(value), { month: "short", day: "numeric", timeZone: "UTC" });
  const percentage = (value: number) => format.number(value, { style: "percent", maximumFractionDigits: 1 });
  const isRetention = metric === "retention";
  const axes = [
    <CartesianGrid key="grid" vertical={false} />,
    <XAxis key="date" dataKey="date" tickLine={false} axisLine={false} minTickGap={28} tickFormatter={labelDate} />,
    <YAxis key="value" tickLine={false} axisLine={false} allowDecimals={isRetention} width={46}
      domain={isRetention ? [0, 1] : [0, "auto"]} tickFormatter={isRetention ? percentage : (value: number) => format.number(value)} />,
    <ChartTooltip key="tooltip" content={<ChartTooltipContent labelFormatter={(_, payload) => {
      const point = payload[0]?.payload as (typeof activity)[number] | undefined;
      return point ? (isRetention ? t("retentionSample", { date: labelDate(point.date), count: point.eligible }) : labelDate(point.date)) : null;
    }} formatter={(value) => typeof value === "number" ? isRetention ? percentage(value) : format.number(value) : null} />} />,
  ];
  return (
    <ChartContainer config={{ [metric]: { label: t(metric), color: "var(--admin-chart)" } }} className="h-60 w-full aspect-auto">
      {isRetention ? (
        <LineChart accessibilityLayer data={activity} margin={{ right: 12 }}>
          {axes}
          <Line type="linear" dataKey="retention" stroke="var(--color-retention)" strokeWidth={2} dot isAnimationActive={false} />
        </LineChart>
      ) : (
        <BarChart accessibilityLayer data={activity} margin={{ right: 12 }}>
          {axes}
          <Bar dataKey="reviews" fill="var(--color-reviews)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      )}
    </ChartContainer>
  );
}
