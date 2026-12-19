import path from "node:path";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type {
  ActivityData,
  ActivityDelta,
  ActivityEntry,
  DailyStat,
  HourlyStat,
  MonthlyStat,
  WeeklyStat,
  YearlyStat,
} from "@/lib/desk";
import { normalizeAddress } from "./protocol";

export const ACTIVITY_DB_FILE = ".desk_activity.db";
export const DEFAULT_SIT_STAND_THRESHOLD_MM = 865;
export const SAMPLE_HEARTBEAT_MS = 30_000;

const MAX_SAMPLE_GAP_MS = 75_000;
// Old text caches, read once by the legacy migration.
const LEGACY_ADDRESS_FILE = ".desk_address";
const LEGACY_CONFIG_FILE = ".desk_config";

export interface DeskIdentity {
  variant: string;
  address: string;
}

/** All local state lives in the Next project root (override with DESK_DATA_DIR). */
export function dataDir(): string {
  return process.env.DESK_DATA_DIR ? path.resolve(process.env.DESK_DATA_DIR) : process.cwd();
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
  __standDeskActivityCache?: ActivityCacheState;
};

interface ActivityCacheState {
  identityKey: string;
  thresholdMm: number;
  rows: SampleRow[];
  lastId: number;
}

function tableExists(db: DatabaseSync, name: string): boolean {
  return (
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !==
    undefined
  );
}

function readLegacyIdentity(): DeskIdentity | null {
  try {
    const variant = readFileSync(path.join(dataDir(), LEGACY_CONFIG_FILE), "utf8").trim();
    const address = normalizeAddress(readFileSync(path.join(dataDir(), LEGACY_ADDRESS_FILE), "utf8"));
    return variant && address ? { variant, address } : null;
  } catch {
    return null;
  }
}

/** One-time move from the original unscoped tables to the desk-identity schema. */
function migrateLegacyActivity(db: DatabaseSync): void {
  const hasSamples = tableExists(db, "height_samples");
  const hasSettings = tableExists(db, "app_settings");
  if (!hasSamples && !hasSettings) return;

  const identity = readLegacyIdentity();
  if (!identity) {
    console.warn(
      "Legacy activity tables found, but .desk_address/.desk_config are missing - leaving them untouched.",
    );
    return;
  }

  const now = Date.now();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("INSERT OR IGNORE INTO desk_config (desk_variant) VALUES (?)").run(identity.variant);
    db.prepare(
      `INSERT INTO desk_addresses (desk_variant, desk_address, first_seen_at, last_connected_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(desk_variant, desk_address) DO UPDATE SET
         last_connected_at = excluded.last_connected_at`,
    ).run(identity.variant, identity.address, now, now);

    let threshold = DEFAULT_SIT_STAND_THRESHOLD_MM;
    if (hasSettings) {
      const row = db
        .prepare("SELECT value FROM app_settings WHERE key = ?")
        .get("sit_stand_threshold_mm") as { value?: string } | undefined;
      const parsed = row?.value === undefined ? Number.NaN : Number(row.value);
      if (Number.isFinite(parsed) && parsed > 0) threshold = Math.round(parsed);
    }
    db.prepare(
      `INSERT INTO settings (desk_variant, desk_address, sit_stand_threshold_mm, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(desk_variant, desk_address) DO UPDATE SET
         sit_stand_threshold_mm = excluded.sit_stand_threshold_mm,
         updated_at = excluded.updated_at`,
    ).run(identity.variant, identity.address, threshold, now);

    let migrated = 0;
    if (hasSamples) {
      const row = db.prepare("SELECT COUNT(*) AS n FROM height_samples").get() as { n: number };
      migrated = Number(row.n);
      db.prepare(
        `INSERT INTO activity (desk_variant, desk_address, ts, height_mm)
         SELECT ?, ?, ts, height_mm FROM height_samples ORDER BY ts, id`,
      ).run(identity.variant, identity.address);
      db.exec("DROP TABLE height_samples");
    }
    if (hasSettings) db.exec("DROP TABLE app_settings");
    db.exec("PRAGMA user_version = 1");
    db.exec("COMMIT");
    console.log(
      `Migrated ${migrated} activity samples to the desk-identity schema (${identity.variant}, ${identity.address})`,
    );
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 2000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS desk_config (
      desk_variant TEXT PRIMARY KEY
    );

    CREATE TABLE IF NOT EXISTS desk_addresses (
      desk_variant TEXT NOT NULL,
      desk_address TEXT NOT NULL,
      first_seen_at INTEGER NOT NULL,
      last_connected_at INTEGER NOT NULL,
      PRIMARY KEY (desk_variant, desk_address),
      FOREIGN KEY (desk_variant) REFERENCES desk_config (desk_variant) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      desk_variant TEXT NOT NULL,
      desk_address TEXT NOT NULL,
      sit_stand_threshold_mm INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (desk_variant, desk_address),
      FOREIGN KEY (desk_variant, desk_address)
        REFERENCES desk_addresses (desk_variant, desk_address) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      desk_variant TEXT NOT NULL,
      desk_address TEXT NOT NULL,
      ts INTEGER NOT NULL,
      height_mm REAL NOT NULL,
      FOREIGN KEY (desk_variant, desk_address)
        REFERENCES desk_addresses (desk_variant, desk_address) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_activity_identity_ts
      ON activity (desk_variant, desk_address, ts);
  `);
  migrateLegacyActivity(db);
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

/** Shared connection for the backup/import module. */
export function getActivityDatabase(): DatabaseSync {
  return getDb();
}

/** Force the next activity read to rebuild from SQLite (used after imports). */
export function invalidateActivityCache(): void {
  globalForActivity.__standDeskActivityCache = undefined;
}

/** All known desks, most recently connected first. */
export function getKnownDeskIdentities(): DeskIdentity[] {
  return getDb()
    .prepare(
      `SELECT desk_variant AS variant, desk_address AS address
       FROM desk_addresses
       ORDER BY last_connected_at DESC, rowid DESC`,
    )
    .all() as unknown as DeskIdentity[];
}

/** The most recently connected desk is the active one for settings and activity. */
export function getActiveDeskIdentity(): DeskIdentity | null {
  return getKnownDeskIdentities()[0] ?? null;
}

export function getDeskIdentityForAddress(address: string): DeskIdentity | null {
  const row = getDb()
    .prepare(
      `SELECT desk_variant AS variant, desk_address AS address
       FROM desk_addresses
       WHERE desk_address = ?
       ORDER BY last_connected_at DESC
       LIMIT 1`,
    )
    .get(normalizeAddress(address)) as unknown as DeskIdentity | undefined;
  return row ?? null;
}

/** Record a successful connection and make this desk the active one. */
export function registerDeskConnection(
  variant: string,
  address: string,
  when = Date.now(),
): DeskIdentity {
  const normalized = normalizeAddress(address);
  const db = getDb();
  db.prepare("INSERT OR IGNORE INTO desk_config (desk_variant) VALUES (?)").run(variant);
  db.prepare(
    `INSERT INTO desk_addresses (desk_variant, desk_address, first_seen_at, last_connected_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(desk_variant, desk_address) DO UPDATE SET
       last_connected_at = excluded.last_connected_at`,
  ).run(variant, normalized, when, when);
  db.prepare(
    `INSERT OR IGNORE INTO settings (desk_variant, desk_address, sit_stand_threshold_mm, updated_at)
     VALUES (?, ?, ?, ?)`,
  ).run(variant, normalized, DEFAULT_SIT_STAND_THRESHOLD_MM, when);
  return { variant, address: normalized };
}

/** The configured height line for a desk: below = sit, at or above = stand. */
export function getSitStandThresholdMm(identity: DeskIdentity | null = getActiveDeskIdentity()): number {
  if (!identity) return DEFAULT_SIT_STAND_THRESHOLD_MM;
  const row = getDb()
    .prepare(
      "SELECT sit_stand_threshold_mm FROM settings WHERE desk_variant = ? AND desk_address = ?",
    )
    .get(identity.variant, identity.address) as { sit_stand_threshold_mm?: number } | undefined;
  const parsed = row?.sit_stand_threshold_mm === undefined ? Number.NaN : Number(row.sit_stand_threshold_mm);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SIT_STAND_THRESHOLD_MM;
}

export function setSitStandThresholdMm(value: number): number {
  const identity = getActiveDeskIdentity();
  if (!identity) throw new Error("No desk is registered yet");
  const rounded = Math.round(value);
  getDb()
    .prepare(
      `INSERT INTO settings (desk_variant, desk_address, sit_stand_threshold_mm, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(desk_variant, desk_address) DO UPDATE SET
         sit_stand_threshold_mm = excluded.sit_stand_threshold_mm,
         updated_at = excluded.updated_at`,
    )
    .run(identity.variant, identity.address, rounded, Date.now());
  return rounded;
}

/**
 * Append a raw height reading for the active desk. Readings are taken while
 * the BLE connection is live; a heartbeat repeats the current height while it
 * is idle. All time and recent-change views are derived from these rows in
 * memory on request.
 */
export function recordHeightSample(
  heightMm: number,
  timestamp = Date.now(),
  heartbeat = false,
): void {
  if (!Number.isFinite(heightMm) || heightMm <= 0) return;
  const identity = getActiveDeskIdentity();
  if (!identity) return;
  const db = getDb();
  const last = db
    .prepare(
      `SELECT ts, height_mm FROM activity
       WHERE desk_variant = ? AND desk_address = ?
       ORDER BY id DESC LIMIT 1`,
    )
    .get(identity.variant, identity.address) as { ts: number; height_mm: number } | undefined;
  if (last) {
    const sameHeight = Math.abs(last.height_mm - heightMm) < 0.5;
    const elapsed = timestamp - last.ts;
    if (elapsed <= 0) return;
    // Avoid writing identical readings from the notification stream, but let
    // the heartbeat through so there is a sample at least every 30 s.
    if (!heartbeat && sameHeight && elapsed < SAMPLE_HEARTBEAT_MS) return;
    if (heartbeat && elapsed < 1_000) return;
  }
  db.prepare(
    "INSERT INTO activity (desk_variant, desk_address, ts, height_mm) VALUES (?, ?, ?, ?)",
  ).run(identity.variant, identity.address, timestamp, heightMm);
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
  id: number;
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

/** Local Monday 00:00 for the week containing `date`. */
function startOfWeekMonday(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

/** Monday → Sunday for the week containing `now`, with missing days zero-filled. */
function buildWeekStats(daily: Map<string, DailyStat>, now: number): DailyStat[] {
  const start = startOfWeekMonday(new Date(now));
  return Array.from({ length: 7 }, (_, offset) => {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    const date = dateLabel(day);
    return daily.get(date) ?? { date, sit_ms: 0, stand_ms: 0 };
  });
}

/** Monday–Sunday weeks covering the current month, clipped to month boundaries. */
function buildMonthWeekStats(daily: Map<string, DailyStat>, now: number): WeeklyStat[] {
  const today = new Date(now);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const weeks: WeeklyStat[] = [];
  let monday = startOfWeekMonday(monthStart);

  while (monday <= monthEnd) {
    const start = monday < monthStart ? monthStart : monday;
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    const end = sunday > monthEnd ? monthEnd : sunday;

    let sitMs = 0;
    let standMs = 0;
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    while (cursor <= end) {
      const day = daily.get(dateLabel(cursor));
      if (day) {
        sitMs += day.sit_ms;
        standMs += day.stand_ms;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    weeks.push({
      start: dateLabel(start),
      end: dateLabel(end),
      sit_ms: sitMs,
      stand_ms: standMs,
    });
    monday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7);
  }

  return weeks;
}

/** January–December of the current local year, zero-filled for months without data. */
function buildMonthlyStats(daily: Map<string, DailyStat>, now: number): MonthlyStat[] {
  const year = new Date(now).getFullYear();
  const months: MonthlyStat[] = Array.from({ length: 12 }, (_, index) => ({
    month: `${year}-${pad(index + 1)}`,
    sit_ms: 0,
    stand_ms: 0,
  }));

  for (const [date, day] of daily) {
    if (!date.startsWith(`${year}-`)) continue;
    const month = months[Number(date.slice(5, 7)) - 1];
    if (!month) continue;
    month.sit_ms += day.sit_ms;
    month.stand_ms += day.stand_ms;
  }

  return months;
}

const MIN_YEARLY_RANGE = 5;
const MAX_YEARLY_RANGE = 50;

/**
 * Start at the first recorded year. If that leaves fewer than five years,
 * extend forward to five years; if the history spans more than fifty years,
 * show the most recent fifty ending at the current local year.
 */
function buildYearlyStats(daily: Map<string, DailyStat>, now: number): YearlyStat[] {
  const currentYear = new Date(now).getFullYear();
  let earliestYear = currentYear;
  for (const date of daily.keys()) {
    const year = Number(date.slice(0, 4));
    if (Number.isFinite(year) && year < earliestYear) earliestYear = year;
  }

  const firstYear = Math.max(earliestYear, currentYear - MAX_YEARLY_RANGE + 1);
  const lastYear = Math.max(currentYear, earliestYear + MIN_YEARLY_RANGE - 1);
  const totals = new Map<number, YearlyStat>();
  for (const [date, day] of daily) {
    const year = Number(date.slice(0, 4));
    if (year < firstYear || year > lastYear) continue;
    let stat = totals.get(year);
    if (!stat) {
      stat = { year, sit_ms: 0, stand_ms: 0 };
      totals.set(year, stat);
    }
    stat.sit_ms += day.sit_ms;
    stat.stand_ms += day.stand_ms;
  }

  return Array.from({ length: lastYear - firstYear + 1 }, (_, index) => {
    const year = firstYear + index;
    return totals.get(year) ?? { year, sit_ms: 0, stand_ms: 0 };
  });
}

/**
 * Keep the full activity history in memory after the first read. Every later
 * call reads only rows inserted after the last seen id, then reuses the cache.
 */
function refreshActivityCache(): { rows: SampleRow[]; thresholdMm: number } | null {
  const identity = getActiveDeskIdentity();
  if (!identity) {
    globalForActivity.__standDeskActivityCache = undefined;
    return null;
  }

  const db = getDb();
  const thresholdMm = getSitStandThresholdMm(identity);
  const identityKey = `${identity.variant}\u0000${identity.address}`;
  const cached = globalForActivity.__standDeskActivityCache;

  if (!cached || cached.identityKey !== identityKey) {
    const rows = db
      .prepare(
        `SELECT id, ts, height_mm FROM activity
         WHERE desk_variant = ? AND desk_address = ?
         ORDER BY ts ASC, id ASC`,
      )
      .all(identity.variant, identity.address) as unknown as SampleRow[];
    const lastId = rows.reduce((max, row) => Math.max(max, row.id), 0);
    globalForActivity.__standDeskActivityCache = {
      identityKey,
      thresholdMm,
      rows,
      lastId,
    };
    return { rows, thresholdMm };
  }

  const newRows = db
    .prepare(
      `SELECT id, ts, height_mm FROM activity
       WHERE desk_variant = ? AND desk_address = ? AND id > ?
       ORDER BY id ASC`,
    )
    .all(identity.variant, identity.address, cached.lastId) as unknown as SampleRow[];
  if (newRows.length > 0) {
    cached.rows.push(...newRows);
    cached.lastId = newRows[newRows.length - 1].id;
    // Normally rows arrive in time order; sort only if a late row breaks that.
    const lastTime = cached.rows[cached.rows.length - 1].ts;
    if (newRows[0].ts < lastTime) {
      cached.rows.sort((a, b) => a.ts - b.ts || a.id - b.id);
    }
  }
  cached.thresholdMm = thresholdMm;
  return { rows: cached.rows, thresholdMm };
}

export async function getActivityData(now = Date.now()): Promise<ActivityData> {
  const cache = refreshActivityCache();
  const thresholdMm = cache?.thresholdMm ?? getSitStandThresholdMm(null);
  const samples = cache?.rows ?? [];

  const daily = new Map<string, DailyStat>();
  const hourly = blankHourly();
  // The hourly chart is for the current local day only; it starts fresh at midnight.
  const todayLabel = dateLabel(new Date(now));

  const ensureDay = (date: string): DailyStat => {
    let day = daily.get(date);
    if (!day) {
      day = { date, sit_ms: 0, stand_ms: 0 };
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

      const dayLabel = dateLabel(date);
      const day = ensureDay(dayLabel);
      if (position === "sit") {
        day.sit_ms += segmentMs;
      } else {
        day.stand_ms += segmentMs;
      }
      if (dayLabel === todayLabel) {
        const hour = date.getHours();
        if (position === "sit") {
          hourly[hour].sit_ms += segmentMs;
        } else {
          hourly[hour].stand_ms += segmentMs;
        }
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

  // Recent activity: sustained changes of side while continuously observing.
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
    }
    previousPosition = position;
    previousTs = sample.ts;
  }

  const dailyStats = buildWeekStats(daily, now);
  const weeklyStats = buildMonthWeekStats(daily, now);
  const monthlyStats = buildMonthlyStats(daily, now);
  const yearlyStats = buildYearlyStats(daily, now);

  return {
    daily_stats: dailyStats,
    weekly_stats: weeklyStats,
    monthly_stats: monthlyStats,
    yearly_stats: yearlyStats,
    hourly_distribution: hourly,
    recent: recent.slice(-20).reverse(),
    sit_stand_threshold_mm: thresholdMm,
  };
}

/** Compare two snapshots and return only the fields that changed. */
export function diffActivity(previous: ActivityData, next: ActivityData): ActivityDelta | null {
  const delta: ActivityDelta = {};

  const sameDates =
    previous.daily_stats.length === next.daily_stats.length &&
    previous.daily_stats.every((day, index) => day.date === next.daily_stats[index]?.date);
  if (!sameDates) {
    delta.daily_stats = next.daily_stats;
    delta.replace_daily = true;
  } else {
    const changedDays = next.daily_stats.filter((day, index) => {
      const before = previous.daily_stats[index];
      return day.sit_ms !== before.sit_ms || day.stand_ms !== before.stand_ms;
    });
    if (changedDays.length > 0) delta.daily_stats = changedDays;
  }

  const previousWeeks = previous.weekly_stats ?? [];
  const nextWeeks = next.weekly_stats ?? [];
  const sameWeeks =
    previousWeeks.length === nextWeeks.length &&
    previousWeeks.every(
      (week, index) =>
        week.start === nextWeeks[index]?.start && week.end === nextWeeks[index]?.end,
    );
  if (!sameWeeks) {
    delta.weekly_stats = nextWeeks;
    delta.replace_weekly = true;
  } else {
    const changedWeeks = nextWeeks.filter((week, index) => {
      const before = previousWeeks[index];
      return week.sit_ms !== before.sit_ms || week.stand_ms !== before.stand_ms;
    });
    if (changedWeeks.length > 0) delta.weekly_stats = changedWeeks;
  }

  const previousMonths = previous.monthly_stats ?? [];
  const nextMonths = next.monthly_stats ?? [];
  const sameMonths =
    previousMonths.length === nextMonths.length &&
    previousMonths.every((month, index) => month.month === nextMonths[index]?.month);
  if (!sameMonths) {
    delta.monthly_stats = nextMonths;
    delta.replace_monthly = true;
  } else {
    const changedMonths = nextMonths.filter((month, index) => {
      const before = previousMonths[index];
      return month.sit_ms !== before.sit_ms || month.stand_ms !== before.stand_ms;
    });
    if (changedMonths.length > 0) delta.monthly_stats = changedMonths;
  }

  const previousYears = previous.yearly_stats ?? [];
  const nextYears = next.yearly_stats ?? [];
  const sameYears =
    previousYears.length === nextYears.length &&
    previousYears.every((year, index) => year.year === nextYears[index]?.year);
  if (!sameYears) {
    delta.yearly_stats = nextYears;
    delta.replace_yearly = true;
  } else {
    const changedYears = nextYears.filter((year, index) => {
      const before = previousYears[index];
      return year.sit_ms !== before.sit_ms || year.stand_ms !== before.stand_ms;
    });
    if (changedYears.length > 0) delta.yearly_stats = changedYears;
  }

  const previousHours = new Map(previous.hourly_distribution.map((item) => [item.hour, item]));
  const changedHours = next.hourly_distribution.filter((item) => {
    const before = previousHours.get(item.hour);
    return (
      !before ||
      item.sit_ms !== before.sit_ms ||
      item.stand_ms !== before.stand_ms ||
      item.label !== before.label
    );
  });
  if (changedHours.length > 0) delta.hourly_distribution = changedHours;

  if (JSON.stringify(previous.recent) !== JSON.stringify(next.recent)) {
    delta.recent = next.recent;
  }
  if (previous.sit_stand_threshold_mm !== next.sit_stand_threshold_mm) {
    delta.sit_stand_threshold_mm = next.sit_stand_threshold_mm;
  }

  return Object.keys(delta).length > 0 ? delta : null;
}
