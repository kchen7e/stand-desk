#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extensionDir = path.join(root, "extension");
const manifestPath = path.join(extensionDir, "manifest.json");
const requiredFiles = [
  "manifest.json",
  "popup.html",
  "popup.css",
  "icons/icon16.png",
  "icons/icon32.png",
  "icons/icon48.png",
  "icons/icon128.png",
];

for (const relative of requiredFiles) {
  if (!existsSync(path.join(extensionDir, relative))) {
    console.error(`Missing extension file: extension/${relative}`);
    process.exit(1);
  }
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (typeof manifest.version !== "string" || manifest.version.length === 0) {
  console.error("extension/manifest.json has no version");
  process.exit(1);
}

const distDir = path.join(root, "dist");
const zipPath = path.join(distDir, `standdesk-extension-v${manifest.version}.zip`);
mkdirSync(distDir, { recursive: true });
for (const name of readdirSync(distDir)) {
  if (/^standdesk-extension-v.*\.zip$/.test(name)) rmSync(path.join(distDir, name), { force: true });
}

const result = spawnSync("zip", ["-r", "-X", zipPath, ".", "-x", "*.DS_Store"], {
  cwd: extensionDir,
  stdio: "inherit",
});

if (result.error || result.status !== 0) {
  console.error(
    result.error
      ? `Could not run the "zip" command: ${result.error.message}`
      : `zip exited with status ${result.status}`,
  );
  process.exit(result.status ?? 1);
}

const sizeKb = (statSync(zipPath).size / 1024).toFixed(1);
console.log(`\nCreated ${path.relative(root, zipPath)} (${sizeKb} KB)`);
