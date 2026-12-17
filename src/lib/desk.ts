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
  transitions: number;
}

export interface HourlyStat {
  hour: number;
  label: string;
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
  hourly_distribution: HourlyStat[];
  recent: ActivityEntry[];
  today: {
    date?: string;
    sit_ms: number;
    stand_ms: number;
    transitions: number;
  };
  /** Height below this line counts as sit; at or above counts as stand. */
  sit_stand_threshold_mm: number;
}

export interface ActivityUpdateResponse {
  success: boolean;
  error?: string;
  activity?: ActivityData;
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

export async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }
  return (await response.json()) as T;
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

/** Compact human-readable duration, e.g. "2h 05m", "12m" or "<1m". */
export function formatDuration(ms: number): string {
  if (ms <= 0) return "0m";
  const totalMinutes = Math.floor(ms / 60_000);
  if (totalMinutes < 1) return "<1m";
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${String(minutes).padStart(2, "0")}m` : `${minutes}m`;
}

/** Both limits count as active when the desk reports flags 0x11. */
export function limitsEnabled(settings: DeskSettings | null): boolean {
  return (
    !!settings &&
    typeof settings.limit_flags === "number" &&
    (settings.limit_flags & 0x11) === 0x11
  );
}
