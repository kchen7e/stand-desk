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
import type { DailyStat, HourlyStat, MonthlyStat, WeeklyStat, YearlyStat } from "@/lib/desk";
import type { Language, MessageKey, Translator } from "@/lib/i18n";
import styles from "./DeskDashboard.module.css";

export const SIT_COLOUR = "#60a5fa";
export const STAND_COLOUR = "#34d399";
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
const toHours = (ms: number) => ms / 3_600_000;
const WEEKDAY_KEYS: MessageKey[] = [
  "weekday.sun",
  "weekday.mon",
  "weekday.tue",
  "weekday.wed",
  "weekday.thu",
  "weekday.fri",
  "weekday.sat",
];

function weekdayLabel(date: string, t: Translator): string {
  const [year, month, day] = date.split("-").map(Number);
  const localDate = new Date(year, month - 1, day);
  return `${t(WEEKDAY_KEYS[localDate.getDay()])} ${day}`;
}

interface DailyActivityChartProps {
  daily: DailyStat[];
  t: Translator;
  className?: string;
  extra?: ReactNode;
}

export function DailyActivityChart({ daily, t, className, extra }: DailyActivityChartProps) {
  const dailyData = daily.map((stat) => ({
    ...stat,
    label: weekdayLabel(stat.date, t),
    sit_hours: toHours(stat.sit_ms),
    stand_hours: toHours(stat.stand_ms),
  }));

  return (
    <Card
      title={t("charts.dailyTitle")}
      className={className ? `${styles.chartCard} ${className}` : styles.chartCard}
      extra={extra}
    >
      {dailyData.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("charts.dailyEmpty")} />
      ) : (
        <div className={styles.chartBox} onClick={(event) => event.stopPropagation()}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyData} margin={{ top: 4, right: 8, left: 4, bottom: 0 }}>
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
                tickFormatter={(value) => `${value}${t("charts.hourUnit")}`}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                cursor={{ fill: "rgba(148,163,184,0.08)" }}
                formatter={(value) => `${Number(value).toFixed(1)} ${t("charts.hourUnit")}`}
              />
              <Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="stand_hours" name={t("charts.stand")} stackId="a" fill={STAND_COLOUR} maxBarSize={44} />
              <Bar
                dataKey="sit_hours"
                name={t("charts.sit")}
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
  t: Translator;
  className?: string;
  extra?: ReactNode;
}

export function HourlyDistributionChart({ hourly, t, className, extra }: HourlyDistributionChartProps) {
  const hourlyData = hourly.map((item) => ({
    ...item,
    label: String(item.hour).padStart(2, "0"),
    sit_minutes: toMinutes(item.sit_ms),
    stand_minutes: toMinutes(item.stand_ms),
  }));

  return (
    <Card
      title={t("charts.hourlyTitle")}
      className={className ? `${styles.chartCard} ${className}` : styles.chartCard}
      extra={extra}
    >
      <div className={styles.chartBox} onClick={(event) => event.stopPropagation()}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={hourlyData} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={GRID_COLOUR} vertical={false} />
            <XAxis
              dataKey="label"
              interval={2}
              tickFormatter={(value) => `${value}${t("charts.hourSuffix")}`}
              tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
              tickFormatter={(value) => `${value}${t("charts.minuteUnit")}`}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ fill: "rgba(148,163,184,0.08)" }}
              labelFormatter={(label) => `${label}:00`}
              formatter={(value) => `${Number(value).toFixed(1)} ${t("charts.minuteUnit")}`}
            />
            <Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="stand_minutes" name={t("charts.stand")} stackId="h" fill={STAND_COLOUR} />
            <Bar
              dataKey="sit_minutes"
              name={t("charts.sit")}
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

function formatMonthLabel(monthKey: string, language: Language): string {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(year, (month || 1) - 1, 1);
  return new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en-GB", {
    month: "long",
    year: "numeric",
  }).format(date);
}

function weekRangeLabel(week: WeeklyStat): string {
  const startDay = Number(week.start.slice(8, 10));
  const endDay = Number(week.end.slice(8, 10));
  return startDay === endDay ? `${startDay}` : `${startDay}\u2013${endDay}`;
}

interface WeeklyActivityChartProps {
  weekly: WeeklyStat[];
  t: Translator;
  language: Language;
  className?: string;
  extra?: ReactNode;
}

export function WeeklyActivityChart({ weekly, t, language, className, extra }: WeeklyActivityChartProps) {
  const now = new Date();
  const fallbackMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthKey = weekly[0]?.start.slice(0, 7) ?? fallbackMonth;
  const title = t("charts.weeklyTitle").replace("{month}", formatMonthLabel(monthKey, language));
  const weeklyData = weekly.map((week) => ({
    ...week,
    label: weekRangeLabel(week),
    sit_hours: toHours(week.sit_ms),
    stand_hours: toHours(week.stand_ms),
  }));

  return (
    <Card
      title={title}
      className={className ? `${styles.chartCard} ${className}` : styles.chartCard}
      extra={extra}
    >
      {weeklyData.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("charts.weeklyEmpty")} />
      ) : (
        <div className={styles.chartBox} onClick={(event) => event.stopPropagation()}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeklyData} margin={{ top: 4, right: 8, left: 4, bottom: 0 }}>
              <CartesianGrid stroke={GRID_COLOUR} vertical={false} />
              <XAxis
                dataKey="label"
                interval={0}
                tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
                tickFormatter={(value) => `${value}${t("charts.hourUnit")}`}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                cursor={{ fill: "rgba(148,163,184,0.08)" }}
                formatter={(value) => `${Number(value).toFixed(1)} ${t("charts.hourUnit")}`}
              />
              <Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="stand_hours" name={t("charts.stand")} stackId="w" fill={STAND_COLOUR} maxBarSize={44} />
              <Bar
                dataKey="sit_hours"
                name={t("charts.sit")}
                stackId="w"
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

function formatShortMonth(monthKey: string, language: Language): string {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(year, (month || 1) - 1, 1);
  return new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "en-GB", {
    month: "short",
  }).format(date);
}

interface MonthlyActivityChartProps {
  monthly: MonthlyStat[];
  t: Translator;
  language: Language;
  className?: string;
  extra?: ReactNode;
}

export function MonthlyActivityChart({
  monthly,
  t,
  language,
  className,
  extra,
}: MonthlyActivityChartProps) {
  const year = monthly[0]?.month.slice(0, 4) ?? String(new Date().getFullYear());
  const title = t("charts.monthlyTitle").replace("{year}", year);
  const monthlyData = monthly.map((stat) => ({
    ...stat,
    label: formatShortMonth(stat.month, language),
    fullLabel: formatMonthLabel(stat.month, language),
    sit_hours: toHours(stat.sit_ms),
    stand_hours: toHours(stat.stand_ms),
  }));

  return (
    <Card
      title={title}
      className={className ? `${styles.chartCard} ${className}` : styles.chartCard}
      extra={extra}
    >
      {monthlyData.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("charts.monthlyEmpty")} />
      ) : (
        <div className={styles.chartBox} onClick={(event) => event.stopPropagation()}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyData} margin={{ top: 4, right: 8, left: 4, bottom: 0 }}>
              <CartesianGrid stroke={GRID_COLOUR} vertical={false} />
              <XAxis
                dataKey="label"
                interval={0}
                tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
                tickFormatter={(value) => `${value}${t("charts.hourUnit")}`}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                cursor={{ fill: "rgba(148,163,184,0.08)" }}
                labelFormatter={(label, payload) =>
                  payload?.[0]?.payload?.fullLabel ?? String(label)
                }
                formatter={(value) => `${Number(value).toFixed(1)} ${t("charts.hourUnit")}`}
              />
              <Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} />
              <Bar
                dataKey="stand_hours"
                name={t("charts.stand")}
                stackId="m"
                fill={STAND_COLOUR}
                maxBarSize={36}
              />
              <Bar
                dataKey="sit_hours"
                name={t("charts.sit")}
                stackId="m"
                fill={SIT_COLOUR}
                radius={[4, 4, 0, 0]}
                maxBarSize={36}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

interface YearlyActivityChartProps {
  yearly: YearlyStat[];
  t: Translator;
  className?: string;
  extra?: ReactNode;
}

export function YearlyActivityChart({ yearly, t, className, extra }: YearlyActivityChartProps) {
  const yearlyData = yearly.map((stat) => ({
    ...stat,
    label: String(stat.year),
    sit_hours: toHours(stat.sit_ms),
    stand_hours: toHours(stat.stand_ms),
  }));

  return (
    <Card
      title={t("charts.yearlyTitle")}
      className={className ? `${styles.chartCard} ${className}` : styles.chartCard}
      extra={extra}
    >
      {yearlyData.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("charts.yearlyEmpty")} />
      ) : (
        <div className={styles.chartBox} onClick={(event) => event.stopPropagation()}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={yearlyData} margin={{ top: 4, right: 8, left: 4, bottom: 0 }}>
              <CartesianGrid stroke={GRID_COLOUR} vertical={false} />
              <XAxis
                dataKey="label"
                interval="preserveStartEnd"
                minTickGap={12}
                tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: AXIS_COLOUR, fontSize: 11 }}
                tickFormatter={(value) => `${value}${t("charts.hourUnit")}`}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                cursor={{ fill: "rgba(148,163,184,0.08)" }}
                formatter={(value) => `${Number(value).toFixed(1)} ${t("charts.hourUnit")}`}
              />
              <Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} />
              <Bar
                dataKey="stand_hours"
                name={t("charts.stand")}
                stackId="y"
                fill={STAND_COLOUR}
                maxBarSize={44}
              />
              <Bar
                dataKey="sit_hours"
                name={t("charts.sit")}
                stackId="y"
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
