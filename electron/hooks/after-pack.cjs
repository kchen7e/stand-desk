const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

// Copy the complete Next standalone server (including symlinked node_modules)
// into Resources/server after electron-builder packs the Electron code.
exports.default = async function afterPack(context) {
  const projectDir = context.packager.projectDir;
  const source = path.join(projectDir, ".next", "standalone");

  if (!fs.existsSync(path.join(source, "server.js"))) {
    throw new Error("Missing .next/standalone/server.js; run pnpm build and prepare-standalone first.");
  }
  if (!fs.existsSync(path.join(source, "node_modules"))) {
    throw new Error("Missing .next/standalone/node_modules; the standalone server was not prepared.");
  }

  const resourcesDir =
    context.electronPlatformName === "darwin"
      ? path.join(
          context.appOutDir,
          `${context.packager.appInfo.productFilename}.app`,
          "Contents",
          "Resources",
        )
      : path.join(context.appOutDir, "resources");
  const destination = path.join(resourcesDir, "server");

  fs.rmSync(destination, { recursive: true, force: true });
  fs.cpSync(source, destination, { recursive: true, verbatimSymlinks: true });
  console.log(`Copied standalone server + node_modules → ${destination}`);

  if (context.electronPlatformName === "darwin") {
    const appPath = path.join(
      context.appOutDir,
      `${context.packager.appInfo.productFilename}.app`,
    );
    // electron-builder is configured with identity: null (no Developer ID
    // certificate available), so ad-hoc sign the finished scratch app. Without
    // this, macOS LaunchServices/Finder launches exit immediately on arm64.
    execFileSync("codesign", ["--force", "--deep", "--sign", "-", "--timestamp=none", appPath], {
      stdio: "inherit",
    });
    execFileSync("codesign", ["--verify", "--deep", "--strict", appPath], { stdio: "inherit" });
    console.log(`Ad-hoc signed and verified ${appPath}`);
  }
};
