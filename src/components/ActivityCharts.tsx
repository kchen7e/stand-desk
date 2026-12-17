"use client";

import type { ReactNode } from "react";
import { Card, Empty } from "antd";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DailyStat, HourlyStat } from "@/lib/desk";
import styles from "./DeskDashboard.module.css";

const SIT_COLOUR = "#60a5fa";
const STAND_COLOUR = "#34d399";
const GRID_COLOUR = "rgba(148, 163, 184, 0.12)";
const AXIS_COLOUR = "#8fa3c0";

const tooltipStyle = {
  backgroundColor: "#101b31",
  border: "1px solid rgba(148, 163, 184, 0.3)",
  borderRadius: 10,
  color: "#e6edf9",
  fontSize: 12,
};

const toMinutes = (ms: number) => Math.round(ms / 6_000) / 10;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function weekdayLabel(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const localDate = new Date(year, month - 1, day);
  return `${WEEKDAYS[localDate.getDay()]} ${day}`;
}

interface DailyActivityChartProps {
  daily: DailyStat[];
  className?: string;
  extra?: ReactNode;
}

export function DailyActivityChart({ daily, className, extra }: DailyActivityChartProps) {
  const dailyData = daily.map((stat) => ({
    ...stat,
    label: weekdayLabel(stat.date),
    sit_minutes: toMinutes(stat.sit_ms),
    stand_minutes: toMinutes(stat.stand_ms),
  }));

  return (
    <Card
      title="Daily activity (Mon-Sun, minutes)"
      className={className ? `${styles.chartCard} ${className}` : styles.chartCard}
      extra={extra}
    >
      {dailyData.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No activity recorded yet" />
      ) : (
        <div className={styles.chartBox} onClick={(event) => event.stopPropagation()}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid stroke={GRID_COLOUR} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                cursor={{ fill: "rgba(148,163,184,0.08)" }}
                formatter={(value) => `${Number(value).toFixed(1)} min`}
              />
              <Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="stand_minutes" name="Stand" stackId="a" fill={STAND_COLOUR} maxBarSize={44} />
              <Bar
                dataKey="sit_minutes"
                name="Sit"
                stackId="a"
                fill={SIT_COLOUR}
                radius={[4, 4, 0, 0]}
                maxBarSize={44}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

interface HourlyDistributionChartProps {
  hourly: HourlyStat[];
}

export function HourlyDistributionChart({ hourly }: HourlyDistributionChartProps) {
  const hourlyData = hourly.map((item) => ({
    ...item,
    label: String(item.hour).padStart(2, "0"),
    sit_minutes: toMinutes(item.sit_ms),
    stand_minutes: toMinutes(item.stand_ms),
  }));

  return (
    <Card title="Hourly distribution (minutes)" className={styles.chartCard}>
      <div className={styles.chartBox} onClick={(event) => event.stopPropagation()}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={hourlyData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid stroke={GRID_COLOUR} vertical={false} />
            <XAxis
              dataKey="label"
              interval={2}
              tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ fill: "rgba(148,163,184,0.08)" }}
              labelFormatter={(label) => `${label}:00`}
              formatter={(value) => `${Number(value).toFixed(1)} min`}
            />
            <Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="stand_minutes" name="Stand" stackId="h" fill={STAND_COLOUR} />
            <Bar
              dataKey="sit_minutes"
              name="Sit"
              stackId="h"
              fill={SIT_COLOUR}
              radius={[3, 3, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
