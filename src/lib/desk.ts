export type DeskUnit = "cm" | "in";

export type DeskCommand = "sit" | "stand" | "up" | "down" | "stop";

export type HoldDirection = "up" | "down";

export interface DeskStatus {
  connected: boolean;
  /** Height in millimetres, as reported by the Python service. */
  height: number | null;
  variant: string | null;
  unit: DeskUnit;
}

export interface DailyStat {
  date: string;
  sit_ms: number;
  stand_ms: number;
}

export interface HourlyStat {
  hour: number;
  label: string;
  sit_ms: number;
  stand_ms: number;
}

export interface WeeklyStat {
  /** First day of the Monday–Sunday week inside the current month (YYYY-MM-DD). */
  start: string;
  /** Last day of the Monday–Sunday week inside the current month (YYYY-MM-DD). */
  end: string;
  sit_ms: number;
  stand_ms: number;
}

export interface MonthlyStat {
  /** Month key (YYYY-MM) for a month in the current local year. */
  month: string;
  sit_ms: number;
  stand_ms: number;
}

export interface YearlyStat {
  year: number;
  sit_ms: number;
  stand_ms: number;
}

export interface ActivityEntry {
  timestamp: string;
  position: "sit" | "stand";
  date: string;
  time: string;
  hour: number;
}

export interface ActivityData {
  daily_stats: DailyStat[];
  weekly_stats: WeeklyStat[];
  monthly_stats: MonthlyStat[];
  yearly_stats: YearlyStat[];
  hourly_distribution: HourlyStat[];
  recent: ActivityEntry[];
  /** Height below this line counts as sit; at or above counts as stand. */
  sit_stand_threshold_mm: number;
}

/** Only the activity fields that changed since the previous snapshot. */
export interface ActivityDelta {
  daily_stats?: DailyStat[];
  weekly_stats?: WeeklyStat[];
  monthly_stats?: MonthlyStat[];
  yearly_stats?: YearlyStat[];
  hourly_distribution?: HourlyStat[];
  recent?: ActivityEntry[];
  sit_stand_threshold_mm?: number;
  /** The week rolled over, so daily_stats is a complete replacement. */
  replace_daily?: boolean;
  /** The month rolled over, so weekly_stats is a complete replacement. */
  replace_weekly?: boolean;
  /** The year rolled over, so monthly_stats is a complete replacement. */
  replace_monthly?: boolean;
  /** The displayed year range changed, so yearly_stats is a complete replacement. */
  replace_yearly?: boolean;
}

export interface ActivityUpdateResponse {
  success: boolean;
  error?: string;
  activity?: ActivityData;
}

export interface ActivityImportSummary {
  desk_variants_added: number;
  addresses_added: number;
  addresses_updated: number;
  settings_added: number;
  settings_updated: number;
  activity_added: number;
  activity_skipped: number;
}

export interface ActivityImportResponse {
  success: boolean;
  error?: string;
  summary?: ActivityImportSummary;
}

export interface DeskSettings {
  unit: DeskUnit;
  unit_known: boolean;
  limit_flags: number | null;
  max_mm: number | null;
  min_mm: number | null;
  locked: boolean | null;
}

export type SettingsAction =
  | { action: "refresh" }
  | { action: "set_unit"; unit: DeskUnit }
  | { action: "save_limits"; min_mm: number; max_mm: number }
  | { action: "clear_limits" };

export interface SettingsResponse {
  success: boolean;
  error?: string;
  settings?: DeskSettings;
}

export interface CommandResponse {
  success: boolean;
  error?: string;
  needed_connection?: boolean;
}

export interface ConnectResponse {
  success: boolean;
  error?: string;
}

export interface MoveResponse {
  success: boolean;
  error?: string;
}

export async function postJson<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }
  return (await response.json()) as T;
}

/** Merge an activity delta from SSE into the latest client-side snapshot. */
export function mergeActivityDelta(activity: ActivityData, delta: ActivityDelta): ActivityData {
  let dailyStats = activity.daily_stats;
  if (delta.daily_stats) {
    if (delta.replace_daily) {
      dailyStats = delta.daily_stats;
    } else {
      const byDate = new Map(activity.daily_stats.map((day) => [day.date, day]));
      for (const day of delta.daily_stats) byDate.set(day.date, day);
      dailyStats = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
    }
  }

  let weeklyStats = activity.weekly_stats ?? [];
  if (delta.weekly_stats) {
    if (delta.replace_weekly) {
      weeklyStats = delta.weekly_stats;
    } else {
      const byStart = new Map(weeklyStats.map((week) => [week.start, week]));
      for (const week of delta.weekly_stats) byStart.set(week.start, week);
      weeklyStats = [...byStart.values()].sort((a, b) => a.start.localeCompare(b.start));
    }
  }

  let hourly = activity.hourly_distribution;
  if (delta.hourly_distribution?.length) {
    const byHour = new Map(activity.hourly_distribution.map((item) => [item.hour, item]));
    for (const item of delta.hourly_distribution) byHour.set(item.hour, item);
    hourly = [...byHour.values()].sort((a, b) => a.hour - b.hour);
  }

  let monthlyStats = activity.monthly_stats ?? [];
  if (delta.monthly_stats) {
    if (delta.replace_monthly) {
      monthlyStats = delta.monthly_stats;
    } else {
      const byMonth = new Map(monthlyStats.map((month) => [month.month, month]));
      for (const month of delta.monthly_stats) byMonth.set(month.month, month);
      monthlyStats = [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
    }
  }

  let yearlyStats = activity.yearly_stats ?? [];
  if (delta.yearly_stats) {
    if (delta.replace_yearly) {
      yearlyStats = delta.yearly_stats;
    } else {
      const byYear = new Map(yearlyStats.map((year) => [year.year, year]));
      for (const year of delta.yearly_stats) byYear.set(year.year, year);
      yearlyStats = [...byYear.values()].sort((a, b) => a.year - b.year);
    }
  }

  return {
    ...activity,
    daily_stats: dailyStats,
    weekly_stats: weeklyStats,
    monthly_stats: monthlyStats,
    yearly_stats: yearlyStats,
    hourly_distribution: hourly,
    recent: delta.recent ?? activity.recent,
    sit_stand_threshold_mm:
      delta.sit_stand_threshold_mm ?? activity.sit_stand_threshold_mm,
  };
}

/** Convert a height in millimetres to the desk's current display unit. */
export function toDisplayNumber(mm: number, unit: DeskUnit): number {
  return unit === "in" ? mm / 25.4 : mm / 10;
}

/** One-decimal display, as shown on the desk's own readout. */
export function formatDisplayNumber(mm: number, unit: DeskUnit): string {
  return toDisplayNumber(mm, unit).toFixed(1);
}

/** Convert a typed number in the current display unit back to millimetres. */
export function displayToMm(value: number, unit: DeskUnit): number {
  return Math.round(unit === "in" ? value * 25.4 : value * 10);
}

/** Both limits count as active when the desk reports flags 0x11. */
export function limitsEnabled(settings: DeskSettings | null): boolean {
  return (
    !!settings &&
    typeof settings.limit_flags === "number" &&
    (settings.limit_flags & 0x11) === 0x11
  );
}
