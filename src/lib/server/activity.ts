import { promises as fs } from "node:fs";
import path from "node:path";
import type { ActivityData, ActivityEntry, DailyStat, HourlyStat } from "@/lib/desk";
import { ADDRESS_CACHE_FILE, CONFIG_CACHE_FILE, LOG_FILE } from "./protocol";

/** All local state lives in the Next project root (override with DESK_DATA_DIR). */
export function dataDir(): string {
  return process.env.DESK_DATA_DIR ? path.resolve(process.env.DESK_DATA_DIR) : process.cwd();
}

export function addressFilePath(): string {
  return path.join(dataDir(), ADDRESS_CACHE_FILE);
}

export function configFilePath(): string {
  return path.join(dataDir(), CONFIG_CACHE_FILE);
}

export function logFilePath(): string {
  return path.join(dataDir(), LOG_FILE);
}

const pad = (value: number, width = 2) => String(value).padStart(width, "0");

function dateLabel(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function timeLabel(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Python's datetime.now().isoformat(), without a timezone suffix. */
function localIsoTimestamp(date = new Date()): string {
  const micros = pad(date.getMilliseconds() * 1000, 6);
  return `${dateLabel(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${micros}`;
}

export async function logPosition(position: string): Promise<void> {
  await fs.appendFile(logFilePath(), `${localIsoTimestamp()},${position}\n`, "utf8");
}

export async function parseLogFile(): Promise<ActivityEntry[]> {
  let raw: string;
  try {
    raw = await fs.readFile(logFilePath(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }

  const activities: ActivityEntry[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const comma = trimmed.indexOf(",");
    if (comma === -1) continue;
    const timestampStr = trimmed.slice(0, comma);
    const position = trimmed.slice(comma + 1);
    const parsed = new Date(timestampStr);
    if (Number.isNaN(parsed.getTime())) continue;
    activities.push({
      timestamp: timestampStr,
      position: position === "sit" || position === "stand" ? position : "sit",
      date: dateLabel(parsed),
      time: timeLabel(parsed),
      hour: parsed.getHours(),
    });
  }
  return activities;
}

export function calculateDailyStats(activities: ActivityEntry[]): DailyStat[] {
  const stats = new Map<string, DailyStat>();
  for (const activity of activities) {
    let day = stats.get(activity.date);
    if (!day) {
      day = { date: activity.date, sit_count: 0, stand_count: 0, transitions: 0 };
      stats.set(activity.date, day);
    }
    if (activity.position === "sit") day.sit_count += 1;
    else if (activity.position === "stand") day.stand_count += 1;
    day.transitions += 1;
  }
  return [...stats.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function calculateHourlyDistribution(activities: ActivityEntry[]): HourlyStat[] {
  const hourly: HourlyStat[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${pad(hour)}:00`,
    sit: 0,
    stand: 0,
  }));
  for (const activity of activities) {
    if (activity.hour >= 0 && activity.hour < 24) {
      if (activity.position === "sit") hourly[activity.hour].sit += 1;
      else if (activity.position === "stand") hourly[activity.hour].stand += 1;
    }
  }
  return hourly;
}

export async function getActivityData(): Promise<ActivityData> {
  const activities = await parseLogFile();
  const dailyStats = calculateDailyStats(activities);
  const hourlyDistribution = calculateHourlyDistribution(activities);
  const todayDate = dateLabel(new Date());
  const today =
    dailyStats.find((day) => day.date === todayDate) ?? {
      sit_count: 0,
      stand_count: 0,
      transitions: 0,
    };
  const recent = activities.slice(-20).reverse();

  return {
    daily_stats: dailyStats,
    hourly_distribution: hourlyDistribution,
    recent,
    today,
  };
}
