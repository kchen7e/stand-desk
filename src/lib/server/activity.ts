import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ActivityData, ActivityEntry, DailyStat, HourlyStat } from "@/lib/desk";
import { ADDRESS_CACHE_FILE, CONFIG_CACHE_FILE } from "./protocol";

export const ACTIVITY_DB_FILE = ".desk_activity.db";
export const DEFAULT_SIT_STAND_THRESHOLD_MM = 865;
export const SAMPLE_HEARTBEAT_MS = 30_000;

const MAX_SAMPLE_GAP_MS = 75_000;
const THRESHOLD_KEY = "sit_stand_threshold_mm";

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

export function activityDbFilePath(): string {
  return path.join(dataDir(), ACTIVITY_DB_FILE);
}

interface ActivityDbHandle {
  path: string;
  db: DatabaseSync;
}

const globalForActivity = globalThis as typeof globalThis & {
  __standDeskActivityDb?: ActivityDbHandle;
};

function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS height_samples (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      height_mm REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_height_samples_ts ON height_samples(ts);
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  return db;
}

function getDb(): DatabaseSync {
  const file = activityDbFilePath();
  const existing = globalForActivity.__standDeskActivityDb;
  if (existing && existing.path === file) return existing.db;
  if (existing) {
    try {
      existing.db.close();
    } catch {
      // ignore a stale handle
    }
  }
  const db = openDatabase(file);
  globalForActivity.__standDeskActivityDb = { path: file, db };
  return db;
}

/** The configured height line: below = sit, at or above = stand. */
export function getSitStandThresholdMm(): number {
  const row = getDb()
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(THRESHOLD_KEY) as { value?: string } | undefined;
  const parsed = row?.value === undefined ? Number.NaN : Number(row.value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SIT_STAND_THRESHOLD_MM;
}

export function setSitStandThresholdMm(value: number): number {
  const rounded = Math.round(value);
  getDb()
    .prepare(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .run(THRESHOLD_KEY, String(rounded));
  return rounded;
}

/**
 * Append a raw height reading. Readings are taken while the BLE connection is
 * live; a heartbeat repeats the current height while it is idle. All time and
 * transition statistics are derived from these rows in memory on request.
 */
export function recordHeightSample(
  heightMm: number,
  timestamp = Date.now(),
  heartbeat = false,
): void {
  if (!Number.isFinite(heightMm) || heightMm <= 0) return;
  const db = getDb();
  const last = db
    .prepare("SELECT ts, height_mm FROM height_samples ORDER BY id DESC LIMIT 1")
    .get() as { ts: number; height_mm: number } | undefined;
  if (last) {
    const sameHeight = Math.abs(last.height_mm - heightMm) < 0.5;
    const elapsed = timestamp - last.ts;
    if (elapsed <= 0) return;
    // Avoid writing identical readings from the notification stream, but let
    // the heartbeat through so there is a sample at least every 30 s.
    if (!heartbeat && sameHeight && elapsed < SAMPLE_HEARTBEAT_MS) return;
    if (heartbeat && elapsed < 1_000) return;
  }
  db.prepare("INSERT INTO height_samples (ts, height_mm) VALUES (?, ?)").run(timestamp, heightMm);
}

export type SitStandPosition = "sit" | "stand";

export function classifyHeight(heightMm: number, thresholdMm: number): SitStandPosition {
  return heightMm < thresholdMm ? "sit" : "stand";
}

const pad = (value: number, width = 2) => String(value).padStart(width, "0");

function dateLabel(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function timeLabel(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localIsoTimestamp(date: Date): string {
  const micros = pad(date.getMilliseconds() * 1000, 6);
  return `${dateLabel(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${micros}`;
}

interface SampleRow {
  ts: number;
  height_mm: number;
}

function blankHourly(): HourlyStat[] {
  return Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${pad(hour)}:00`,
    sit_ms: 0,
    stand_ms: 0,
  }));
}

export async function getActivityData(now = Date.now()): Promise<ActivityData> {
  const thresholdMm = getSitStandThresholdMm();
  const samples = getDb()
    .prepare("SELECT ts, height_mm FROM height_samples ORDER BY ts ASC, id ASC")
    .all() as unknown as SampleRow[];

  const daily = new Map<string, DailyStat>();
  const hourly = blankHourly();

  const ensureDay = (date: string): DailyStat => {
    let day = daily.get(date);
    if (!day) {
      day = { date, sit_ms: 0, stand_ms: 0, transitions: 0 };
      daily.set(date, day);
    }
    return day;
  };

  /** Attribute [start, end) to the posture of the sampled height, split per local hour. */
  const addTime = (start: number, end: number, position: SitStandPosition) => {
    let cursor = start;
    while (cursor < end) {
      const date = new Date(cursor);
      const nextHour = new Date(cursor);
      nextHour.setMinutes(0, 0, 0);
      nextHour.setHours(nextHour.getHours() + 1);
      const segmentEnd = Math.min(end, nextHour.getTime());
      const segmentMs = segmentEnd - cursor;
      if (segmentMs <= 0) break;

      const day = ensureDay(dateLabel(date));
      const hour = date.getHours();
      if (position === "sit") {
        day.sit_ms += segmentMs;
        hourly[hour].sit_ms += segmentMs;
      } else {
        day.stand_ms += segmentMs;
        hourly[hour].stand_ms += segmentMs;
      }
      cursor = segmentEnd;
    }
  };

  // Time between consecutive readings belongs to the height of the earlier one.
  // Gaps bigger than a couple of heartbeats mean we were not watching: skip them.
  for (let i = 0; i < samples.length - 1; i += 1) {
    const a = samples[i];
    const b = samples[i + 1];
    const gap = b.ts - a.ts;
    if (gap > 0 && gap <= MAX_SAMPLE_GAP_MS) {
      addTime(a.ts, b.ts, classifyHeight(a.height_mm, thresholdMm));
    }
  }

  // Extend the final reading to now only while the heartbeat is still fresh.
  if (samples.length > 0) {
    const last = samples[samples.length - 1];
    if (now > last.ts && now - last.ts <= MAX_SAMPLE_GAP_MS) {
      addTime(last.ts, now, classifyHeight(last.height_mm, thresholdMm));
    }
  }

  // A transition is a sustained change of height classification while we were
  // continuously observing (small gaps only). Threshold changes reclassify history.
  const recent: ActivityEntry[] = [];
  let previousPosition: SitStandPosition | null = null;
  let previousTs = 0;
  for (const sample of samples) {
    const position = classifyHeight(sample.height_mm, thresholdMm);
    const gap = sample.ts - previousTs;
    if (
      previousPosition !== null &&
      position !== previousPosition &&
      gap > 0 &&
      gap <= MAX_SAMPLE_GAP_MS
    ) {
      const when = new Date(sample.ts);
      recent.push({
        timestamp: localIsoTimestamp(when),
        position,
        date: dateLabel(when),
        time: timeLabel(when),
        hour: when.getHours(),
      });
      ensureDay(dateLabel(when)).transitions += 1;
    }
    previousPosition = position;
    previousTs = sample.ts;
  }

  const dailyStats = [...daily.values()].sort((a, b) => a.date.localeCompare(b.date));
  const todayDate = dateLabel(new Date(now));
  const today = daily.get(todayDate) ?? { date: todayDate, sit_ms: 0, stand_ms: 0, transitions: 0 };

  return {
    daily_stats: dailyStats,
    hourly_distribution: hourly,
    recent: recent.slice(-20).reverse(),
    today,
    sit_stand_threshold_mm: thresholdMm,
  };
}
