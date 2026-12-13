"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "./ui/chart";

export function SignupChart({ data }: { data: { date: string; signups: number }[] }) {
  const t = useTranslations("admin.overview");
  const format = useFormatter();
  const labelDate = (value: string) => format.dateTime(new Date(value), { month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <ChartContainer config={{ signups: { label: t("signups"), color: "var(--admin-chart)" } }} className="h-60 w-full aspect-auto">
      <AreaChart accessibilityLayer data={data} margin={{ left: 0, right: 10 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={28} tickFormatter={labelDate} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} domain={[0, "auto"]} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, payload) => {
          const date = payload[0]?.payload?.date;
          return typeof date === "string" ? labelDate(date) : null;
        }} />} />
        <Area type="monotone" dataKey="signups" fill="var(--color-signups)" fillOpacity={0.15} stroke="var(--color-signups)" strokeWidth={2} isAnimationActive={false} />
      </AreaChart>
    </ChartContainer>
  );
}
