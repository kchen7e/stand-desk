#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "public", "icons", "icon-512.png");
const outputDir = path.join(root, "extension", "icons");
const sizes = [16, 32, 48, 128];

if (!existsSync(source)) {
  console.error("Missing source icon: public/icons/icon-512.png");
  process.exit(1);
}
if (process.platform !== "darwin") {
  console.error("Syncing extension icons requires macOS sips.");
  process.exit(1);
}

mkdirSync(outputDir, { recursive: true });

for (const size of sizes) {
  const output = path.join(outputDir, `icon${size}.png`);
  const result = spawnSync("sips", ["-z", String(size), String(size), source, "--out", output], {
    encoding: "utf8",
  });
  if (result.error || result.status !== 0) {
    console.error(
      `Could not generate extension/icons/icon${size}.png: ${
        result.error?.message ?? result.stderr?.trim() ?? `sips ended with status ${result.status}`
      }`,
    );
    process.exit(result.status ?? 1);
  }
  const actual = statSync(output).size;
  if (actual === 0) {
    console.error(`Generated extension/icons/icon${size}.png is empty`);
    process.exit(1);
  }
}

console.log(`Synced extension icons from public/icons/icon-512.png (${sizes.join(", ")} px)`);
