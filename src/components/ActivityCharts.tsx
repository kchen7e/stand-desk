"use client";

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

interface ActivityChartsProps {
  daily: DailyStat[];
  hourly: HourlyStat[];
}

export default function ActivityCharts({ daily, hourly }: ActivityChartsProps) {
  const dailyData = daily.slice(-14).map((stat) => ({
    ...stat,
    label: stat.date.slice(5),
  }));
  const hourlyData = hourly.map((item) => ({
    ...item,
    label: String(item.hour).padStart(2, "0"),
  }));

  return (
    <>
      <Card title="Daily activity" className={styles.chartCard}>
        {dailyData.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No activity recorded yet" />
        ) : (
          <div className={styles.chartBox}>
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
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(148,163,184,0.08)" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="sit_count" name="Sit" stackId="a" fill={SIT_COLOUR} radius={[4, 4, 0, 0]} maxBarSize={44} />
                <Bar dataKey="stand_count" name="Stand" stackId="a" fill={STAND_COLOUR} radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card title="Hourly distribution" className={styles.chartCard}>
        <div className={styles.chartBox}>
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
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="sit" name="Sit" stackId="h" fill={SIT_COLOUR} />
              <Bar dataKey="stand" name="Stand" stackId="h" fill={STAND_COLOUR} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </>
  );
}
