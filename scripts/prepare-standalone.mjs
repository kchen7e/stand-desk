#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const standalone = path.join(root, ".next", "standalone");
if (!existsSync(path.join(standalone, "server.js"))) {
  console.error("Missing .next/standalone/server.js — run `pnpm build` first (output: standalone).");
  process.exit(1);
}

for (const [from, to] of [
  [path.join(root, ".next", "static"), path.join(standalone, ".next", "static")],
  [path.join(root, "public"), path.join(standalone, "public")],
]) {
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
  console.log(`Copied ${path.relative(root, from)} → ${path.relative(root, to)}`);
}

// Seed only: the Electron main process copies this into the writable user-data
// directory on first run. Existing desktop data is never overwritten.
const seedDir = path.join(standalone, "seed");
rmSync(seedDir, { recursive: true, force: true });
mkdirSync(seedDir, { recursive: true });
for (const name of [".desk_activity.db", ".desk_activity.db-wal", ".desk_activity.db-shm"]) {
  const from = path.join(root, name);
  if (existsSync(from)) cpSync(from, path.join(seedDir, name));
}
console.log("Prepared seed data snapshot in .next/standalone/seed");
