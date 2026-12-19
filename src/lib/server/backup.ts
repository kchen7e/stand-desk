import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ActivityImportSummary } from "@/lib/desk";
import {
  getActivityDatabase,
  getActiveDeskIdentity,
  invalidateActivityCache,
} from "./activity";
import { normalizeAddress } from "./protocol";

export const MAX_IMPORT_BYTES = 64 * 1024 * 1024;

const SQLITE_HEADER = "SQLite format 3\u0000";
const MIN_THRESHOLD_MM = 300;
const MAX_THRESHOLD_MM = 2000;
const MAX_HEIGHT_MM = 5000;

const REQUIRED_COLUMNS: Record<string, string[]> = {
  desk_config: ["desk_variant"],
  desk_addresses: ["desk_variant", "desk_address", "first_seen_at", "last_connected_at"],
  settings: ["desk_variant", "desk_address", "sit_stand_threshold_mm", "updated_at"],
  activity: ["desk_variant", "desk_address", "ts", "height_mm"],
};

export class ActivityImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActivityImportError";
  }
}

interface ImportedAddress {
  desk_variant: string;
  desk_address: string;
  first_seen_at: number;
  last_connected_at: number;
}

interface ImportedSetting {
  desk_variant: string;
  desk_address: string;
  sit_stand_threshold_mm: number;
  updated_at: number;
}

interface ImportedActivity {
  desk_variant: string;
  desk_address: string;
  ts: number;
  height_mm: number;
}

interface ValidatedImport {
  variants: string[];
  addresses: ImportedAddress[];
  settings: ImportedSetting[];
  activity: ImportedActivity[];
}

function invalid(message: string): never {
  throw new ActivityImportError(message);
}

function requireText(value: unknown, field: string, maxLength = 200): string {
  if (typeof value !== "string") invalid(`${field} must be a string.`);
  const text = value.trim();
  if (
    text.length === 0 ||
    text.length > maxLength ||
    text.includes("\u0000")
  ) {
    invalid(`${field} must be a non-empty string up to ${maxLength} characters.`);
  }
  return text;
}

function requireInteger(value: unknown, field: string, min = 0): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min) {
    invalid(`${field} must be an integer greater than or equal to ${min}.`);
  }
  return value;
}

function requireNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    invalid(`${field} must be a finite number.`);
  }
  return value;
}

function validateImportedDatabase(incoming: DatabaseSync): ValidatedImport {
  const integrity = incoming.prepare("PRAGMA integrity_check").all() as Array<
    Record<string, unknown>
  >;
  if (integrity.length !== 1 || integrity[0]?.integrity_check !== "ok") {
    invalid("The SQLite file failed its integrity check.");
  }

  const tables = new Set(
    (
      incoming
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as Array<{ name: unknown }>
    ).map((row) => String(row.name)),
  );
  for (const [table, columns] of Object.entries(REQUIRED_COLUMNS)) {
    if (!tables.has(table)) invalid(`The database is missing the required "${table}" table.`);
    const present = new Set(
      (
        incoming.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: unknown }>
      ).map((row) => String(row.name)),
    );
    for (const column of columns) {
      if (!present.has(column)) {
        invalid(`The "${table}" table is missing the required "${column}" column.`);
      }
    }
  }

  const foreignKeyProblems = incoming.prepare("PRAGMA foreign_key_check").all();
  if (foreignKeyProblems.length > 0) {
    invalid("The database has broken foreign-key references.");
  }

  const variants: string[] = [];
  const variantSet = new Set<string>();
  const configRows = incoming
    .prepare("SELECT desk_variant FROM desk_config")
    .all() as Array<Record<string, unknown>>;
  for (let index = 0; index < configRows.length; index += 1) {
    const variant = requireText(configRows[index]?.desk_variant, `desk_config row ${index + 1} desk_variant`, 128);
    if (variantSet.has(variant)) invalid(`desk_config row ${index + 1} duplicates desk_variant "${variant}".`);
    variantSet.add(variant);
    variants.push(variant);
  }

  const addresses: ImportedAddress[] = [];
  const addressSet = new Set<string>();
  const addressRows = incoming
    .prepare(
      "SELECT desk_variant, desk_address, first_seen_at, last_connected_at FROM desk_addresses",
    )
    .all() as Array<Record<string, unknown>>;
  for (let index = 0; index < addressRows.length; index += 1) {
    const row = addressRows[index];
    const deskVariant = requireText(row?.desk_variant, `desk_addresses row ${index + 1} desk_variant`, 128);
    const rawAddress = requireText(row?.desk_address, `desk_addresses row ${index + 1} desk_address`, 64);
    const deskAddress = normalizeAddress(rawAddress);
    if (!/^[0-9a-f]{6,64}$/.test(deskAddress) || deskAddress !== rawAddress) {
      invalid(`desk_addresses row ${index + 1} has an invalid desk_address.`);
    }
    if (!variantSet.has(deskVariant)) {
      invalid(`desk_addresses row ${index + 1} references an unknown desk_variant.`);
    }
    const firstSeenAt = requireInteger(row?.first_seen_at, `desk_addresses row ${index + 1} first_seen_at`, 1);
    const lastConnectedAt = requireInteger(
      row?.last_connected_at,
      `desk_addresses row ${index + 1} last_connected_at`,
      1,
    );
    if (firstSeenAt > lastConnectedAt) {
      invalid(`desk_addresses row ${index + 1} has first_seen_at after last_connected_at.`);
    }
    const key = `${deskVariant}\u0000${deskAddress}`;
    if (addressSet.has(key)) invalid(`desk_addresses row ${index + 1} is duplicated.`);
    addressSet.add(key);
    addresses.push({
      desk_variant: deskVariant,
      desk_address: deskAddress,
      first_seen_at: firstSeenAt,
      last_connected_at: lastConnectedAt,
    });
  }

  if (addresses.length === 0) {
    invalid("The backup does not contain a desk identity to import.");
  }
  if (addresses.length !== 1 || addresses[0].desk_variant !== variants[0] || variants.length !== 1) {
    invalid("The backup contains another desk. Only single-desk backups can be imported.");
  }

  const settings: ImportedSetting[] = [];
  const settingsSeen = new Set<string>();
  const settingRows = incoming
    .prepare(
      "SELECT desk_variant, desk_address, sit_stand_threshold_mm, updated_at FROM settings",
    )
    .all() as Array<Record<string, unknown>>;
  for (let index = 0; index < settingRows.length; index += 1) {
    const row = settingRows[index];
    const deskVariant = requireText(row?.desk_variant, `settings row ${index + 1} desk_variant`, 128);
    const deskAddress = requireText(row?.desk_address, `settings row ${index + 1} desk_address`, 64);
    const key = `${deskVariant}\u0000${deskAddress}`;
    if (!addressSet.has(key)) invalid(`settings row ${index + 1} references an unknown desk.`);
    if (settingsSeen.has(key)) invalid(`settings row ${index + 1} is duplicated.`);
    settingsSeen.add(key);
    const threshold = requireInteger(
      row?.sit_stand_threshold_mm,
      `settings row ${index + 1} sit_stand_threshold_mm`,
    );
    if (threshold < MIN_THRESHOLD_MM || threshold > MAX_THRESHOLD_MM) {
      invalid(
        `settings row ${index + 1} sit_stand_threshold_mm must be between ${MIN_THRESHOLD_MM} and ${MAX_THRESHOLD_MM}.`,
      );
    }
    settings.push({
      desk_variant: deskVariant,
      desk_address: deskAddress,
      sit_stand_threshold_mm: threshold,
      updated_at: requireInteger(row?.updated_at, `settings row ${index + 1} updated_at`, 1),
    });
  }

  const activity: ImportedActivity[] = [];
  const activityRows = incoming
    .prepare(
      `SELECT desk_variant, desk_address, ts, height_mm
       FROM activity ORDER BY ts ASC, rowid ASC`,
    )
    .all() as Array<Record<string, unknown>>;
  for (let index = 0; index < activityRows.length; index += 1) {
    const row = activityRows[index];
    const deskVariant = requireText(row?.desk_variant, `activity row ${index + 1} desk_variant`, 128);
    const deskAddress = requireText(row?.desk_address, `activity row ${index + 1} desk_address`, 64);
    const key = `${deskVariant}\u0000${deskAddress}`;
    if (!addressSet.has(key)) invalid(`activity row ${index + 1} references an unknown desk.`);
    const height = requireNumber(row?.height_mm, `activity row ${index + 1} height_mm`);
    if (height <= 0 || height > MAX_HEIGHT_MM) {
      invalid(`activity row ${index + 1} height_mm must be greater than 0 and at most ${MAX_HEIGHT_MM}.`);
    }
    activity.push({
      desk_variant: deskVariant,
      desk_address: deskAddress,
      ts: requireInteger(row?.ts, `activity row ${index + 1} ts`, 1),
      height_mm: height,
    });
  }

  return { variants, addresses, settings, activity };
}

function mergeImportedData(imported: ValidatedImport): ActivityImportSummary {
  const db = getActivityDatabase();
  const summary: ActivityImportSummary = {
    desk_variants_added: 0,
    addresses_added: 0,
    addresses_updated: 0,
    settings_added: 0,
    settings_updated: 0,
    activity_added: 0,
    activity_skipped: 0,
  };

  db.exec("BEGIN IMMEDIATE");
  try {
    const insertVariant = db.prepare(
      "INSERT OR IGNORE INTO desk_config (desk_variant) VALUES (?)",
    );
    const insertAddress = db.prepare(
      `INSERT INTO desk_addresses (desk_variant, desk_address, first_seen_at, last_connected_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(desk_variant, desk_address) DO UPDATE SET
         first_seen_at = MIN(desk_addresses.first_seen_at, excluded.first_seen_at),
         last_connected_at = MAX(desk_addresses.last_connected_at, excluded.last_connected_at)`,
    );
    const insertSetting = db.prepare(
      `INSERT INTO settings (desk_variant, desk_address, sit_stand_threshold_mm, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(desk_variant, desk_address) DO UPDATE SET
         sit_stand_threshold_mm = excluded.sit_stand_threshold_mm,
         updated_at = excluded.updated_at
       WHERE excluded.updated_at > settings.updated_at`,
    );
    const insertActivity = db.prepare(
      `INSERT INTO activity (desk_variant, desk_address, ts, height_mm)
       SELECT ?, ?, ?, ?
       WHERE NOT EXISTS (
         SELECT 1 FROM activity
         WHERE desk_variant = ? AND desk_address = ? AND ts = ? AND height_mm = ?
       )`,
    );

    const existingVariants = new Set(
      (db.prepare("SELECT desk_variant FROM desk_config").all() as Array<{ desk_variant: string }>).map(
        (row) => row.desk_variant,
      ),
    );
    const existingAddresses = new Set(
      (
        db
          .prepare("SELECT desk_variant, desk_address FROM desk_addresses")
          .all() as Array<{ desk_variant: string; desk_address: string }>
      ).map((row) => `${row.desk_variant}\u0000${row.desk_address}`),
    );
    const existingSettings = new Map(
      (
        db
          .prepare("SELECT desk_variant, desk_address, updated_at FROM settings")
          .all() as Array<{ desk_variant: string; desk_address: string; updated_at: number }>
      ).map((row) => [`${row.desk_variant}\u0000${row.desk_address}`, row.updated_at]),
    );

    for (const variant of imported.variants) {
      if (!existingVariants.has(variant)) {
        summary.desk_variants_added += 1;
        existingVariants.add(variant);
      }
      insertVariant.run(variant);
    }

    for (const address of imported.addresses) {
      const key = `${address.desk_variant}\u0000${address.desk_address}`;
      if (existingAddresses.has(key)) summary.addresses_updated += 1;
      else {
        summary.addresses_added += 1;
        existingAddresses.add(key);
      }
      insertAddress.run(
        address.desk_variant,
        address.desk_address,
        address.first_seen_at,
        address.last_connected_at,
      );
    }

    for (const setting of imported.settings) {
      const key = `${setting.desk_variant}\u0000${setting.desk_address}`;
      const previousUpdatedAt = existingSettings.get(key);
      if (previousUpdatedAt === undefined) summary.settings_added += 1;
      else if (setting.updated_at > previousUpdatedAt) summary.settings_updated += 1;
      insertSetting.run(
        setting.desk_variant,
        setting.desk_address,
        setting.sit_stand_threshold_mm,
        setting.updated_at,
      );
    }

    for (const sample of imported.activity) {
      const result = insertActivity.run(
        sample.desk_variant,
        sample.desk_address,
        sample.ts,
        sample.height_mm,
        sample.desk_variant,
        sample.desk_address,
        sample.ts,
        sample.height_mm,
      );
      summary.activity_added += Number(result.changes);
    }
    summary.activity_skipped = imported.activity.length - summary.activity_added;

    db.exec("COMMIT");
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback failures
    }
    throw error;
  }

  return summary;
}

export async function exportActivityDatabase(): Promise<{
  filename: string;
  bytes: Uint8Array;
}> {
  const directory = await mkdtemp(path.join(tmpdir(), "standdesk-export-"));
  const snapshot = path.join(directory, "standdesk-activity.db");
  try {
    getActivityDatabase().prepare("VACUUM INTO ?").run(snapshot);
    const bytes = await readFile(snapshot);
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate(),
    ).padStart(2, "0")}`;
    const identity = getActiveDeskIdentity();
    const safePart = (value: string, maxLength: number) =>
      value
        .replace(/[^a-zA-Z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, maxLength);
    const identityPart = identity
      ? [
          safePart(identity.variant, 32),
          safePart(normalizeAddress(identity.address), 8),
        ]
          .filter(Boolean)
          .join("-")
      : "";
    return { filename: `standdesk-${identityPart || "backup"}-${date}.db`, bytes };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function importActivityDatabase(bytes: Uint8Array): Promise<ActivityImportSummary> {
  if (bytes.byteLength === 0) invalid("The selected file is empty.");
  if (bytes.byteLength > MAX_IMPORT_BYTES) {
    invalid(`The database file is too large (maximum ${MAX_IMPORT_BYTES / 1024 / 1024} MB).`);
  }
  if (Buffer.from(bytes.subarray(0, SQLITE_HEADER.length)).toString("latin1") !== SQLITE_HEADER) {
    invalid("The selected file is not a SQLite database.");
  }

  const directory = await mkdtemp(path.join(tmpdir(), "standdesk-import-"));
  const uploadPath = path.join(directory, "upload.db");
  try {
    await writeFile(uploadPath, bytes);
    let validated: ValidatedImport | null = null;
    let incoming: DatabaseSync | null = null;
    try {
      try {
        incoming = new DatabaseSync(uploadPath, { readOnly: true });
      } catch {
        invalid("The selected file could not be opened as a SQLite database.");
      }
      validated = validateImportedDatabase(incoming);
    } finally {
      if (incoming) {
        try {
          incoming.close();
        } catch {
          // ignore close failures
        }
      }
    }

    const importedIdentity = validated.addresses[0];
    const activeIdentity = getActiveDeskIdentity();
    if (
      activeIdentity &&
      (activeIdentity.variant !== importedIdentity.desk_variant ||
        normalizeAddress(activeIdentity.address) !== importedIdentity.desk_address)
    ) {
      invalid("This backup belongs to a different desk than the one currently configured.");
    }

    const summary = mergeImportedData(validated);
    invalidateActivityCache();
    return summary;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
