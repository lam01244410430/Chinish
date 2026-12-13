"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "../ui/chart";

export function ScoreChart({ data }: { data: { bucket: number; count: number }[] }) {
  const t = useTranslations("admin.exams");
  const format = useFormatter();
  const label = (bucket: number) => t(bucket === 4 ? "lastBucket" : "bucket", { from: bucket / 5, to: (bucket + 1) / 5 });
  return (
    <ChartContainer config={{ count: { label: t("attempts"), color: "var(--admin-chart)" } }} className="h-52 w-full aspect-auto">
      <BarChart accessibilityLayer data={data} margin={{ right: 10 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="bucket" tickFormatter={label} tickLine={false} axisLine={false} minTickGap={0} />
        <YAxis allowDecimals={false} tickFormatter={(n) => format.number(n)} width={32} tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, payload) => label(Number(payload[0]?.payload?.bucket ?? 0))} />} />
        <Bar dataKey="count" fill="var(--color-count)" radius={4} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}
