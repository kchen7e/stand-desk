"use strict";

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  nativeImage,
  shell,
  utilityProcess,
} = require("electron");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

const APP_NAME = "StandDesk Desktop";
const DEFAULT_PORT = 3000;
const PORT_ATTEMPTS = 20;
const WINDOW_SIZE = { width: 1020, height: 820, minWidth: 760, minHeight: 600 };

app.setName(APP_NAME);

let mainWindow = null;
let tray = null;
let serverProcess = null;
let serverPort = null;
let serverWasStarted = false;
let backendReady = false;
let isQuitting = false;
let logFile = null;
let launchAtLogin = false;

function log(...args) {
  const line = `[${new Date().toISOString()}] ${args
    .map((arg) => (arg instanceof Error ? arg.stack : String(arg)))
    .join(" ")}`;
  console.log(line);
  if (!logFile) return;
  try {
    fs.appendFileSync(logFile, line + "\n");
  } catch {
    // Logging must never break the app.
  }
}

function initLogging() {
  try {
    fs.mkdirSync(app.getPath("logs"), { recursive: true });
    logFile = path.join(app.getPath("logs"), "standdesk.log");
  } catch {
    logFile = null;
  }
}

function serverDirectory() {
  if (app.isPackaged) return path.join(process.resourcesPath, "server");
  return path.join(app.getAppPath(), ".next", "standalone");
}

function dataDirectory() {
  // Packaged builds keep their writable copy in Application Support.
  // Unpackaged dev shares the project-root database with `pnpm dev`.
  const dir = app.isPackaged
    ? path.join(app.getPath("userData"), "data")
    : process.env.DESK_DATA_DIR
      ? path.resolve(process.env.DESK_DATA_DIR)
      : app.getAppPath();
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function seedDataIfNeeded(dataDir) {
  if (!app.isPackaged) return;
  if (fs.existsSync(path.join(dataDir, ".desk_activity.db"))) return;
  const seedDir = path.join(serverDirectory(), "seed");
  let copied = false;
  for (const name of [".desk_activity.db", ".desk_activity.db-wal", ".desk_activity.db-shm"]) {
    const from = path.join(seedDir, name);
    if (!fs.existsSync(from)) continue;
    fs.copyFileSync(from, path.join(dataDir, name));
    copied = true;
  }
  if (copied) log("Seeded desktop data from", seedDir);
}

function probeStandDesk(port) {
  return new Promise((resolve) => {
    const request = http.get(
      { host: "127.0.0.1", port, path: "/api/status", timeout: 800 },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          if (body.length < 8192) body += chunk;
        });
        response.on("end", () => {
          if (response.statusCode !== 200) return resolve(null);
          try {
            const status = JSON.parse(body);
            if (status && typeof status.connected === "boolean" && "variant" in status) {
              resolve(status);
            } else {
              resolve(null);
            }
          } catch {
            resolve(null);
          }
        });
      },
    );
    request.on("timeout", () => {
      request.destroy();
      resolve(null);
    });
    request.on("error", () => resolve(null));
  });
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => server.close(() => resolve(true)));
    server.listen(port, "127.0.0.1");
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForBackend(port, getExitCode) {
  const started = Date.now();
  while (Date.now() - started < 30_000) {
    const exitCode = getExitCode();
    if (exitCode !== null) {
      throw new Error(`The local Next server exited during startup (code ${exitCode}).`);
    }
    if (await probeStandDesk(port)) return;
    await delay(250);
  }
  throw new Error("Timed out waiting for the local Next server to start.");
}

async function startBackend(port) {
  const dir = serverDirectory();
  const entry = path.join(dir, "server.js");
  if (!fs.existsSync(entry)) {
    throw new Error(
      "The standalone Next server is missing. Run `pnpm build` then `pnpm build:desktop` (or `pnpm build:all`).",
    );
  }

  const dataDir = dataDirectory();
  seedDataIfNeeded(dataDir);

  log(`Starting Next standalone server on 127.0.0.1:${port} from ${dir}`);
  const childEnv = {
    ...process.env,
    NODE_ENV: "production",
    HOSTNAME: "127.0.0.1",
    PORT: String(port),
    DESK_DATA_DIR: dataDir,
    NEXT_TELEMETRY_DISABLED: "1",
  };
  // A utility process runs Node inside Electron's own helper process. Unlike
  // spawning this app's executable with ELECTRON_RUN_AS_NODE=1, it is not
  // registered with LaunchServices as a second foreground app, so no extra
  // Dock tile appears.
  delete childEnv.ELECTRON_RUN_AS_NODE;

  let exitCode = null;
  const child = utilityProcess.fork(entry, [], {
    cwd: dir,
    env: childEnv,
    stdio: ["ignore", "pipe", "pipe"],
    serviceName: "StandDesk Backend",
  });

  serverProcess = child;
  serverWasStarted = true;
  serverPort = port;

  child.stdout?.on("data", (chunk) => log("[next]", String(chunk).trimEnd()));
  child.stderr?.on("data", (chunk) => log("[next:err]", String(chunk).trimEnd()));
  child.on("exit", (code) => {
    exitCode = code;
    log(`Next server exited (code ${code})`);
    if (serverProcess === child) serverProcess = null;
    if (isQuitting) return;
    if (backendReady) {
      void dialog
        .showMessageBox({
          type: "error",
          title: APP_NAME,
          message: "The local StandDesk backend stopped unexpectedly.",
          detail: `Start it again from the tray menu or relaunch the app. (exit code ${code})`,
        })
        .finally(() => {
          isQuitting = true;
          app.quit();
        });
    }
  });

  try {
    await waitForBackend(port, () => exitCode);
    backendReady = true;
  } catch (error) {
    try {
      child.kill();
    } catch {
      // ignore
    }
    serverProcess = null;
    serverWasStarted = false;
    serverPort = null;
    throw error;
  }
}

async function ensureBackend() {
  const existing = await probeStandDesk(DEFAULT_PORT);
  if (existing) {
    serverPort = DEFAULT_PORT;
    serverWasStarted = false;
    backendReady = true;
    log("Using the already-running StandDesk server on 127.0.0.1:3000");
    return;
  }

  for (let port = DEFAULT_PORT; port <= DEFAULT_PORT + PORT_ATTEMPTS; port += 1) {
    if (await isPortAvailable(port)) {
      await startBackend(port);
      return;
    }
  }
  throw new Error("No free local port was found for the StandDesk backend.");
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: WINDOW_SIZE.width,
    height: WINDOW_SIZE.height,
    minWidth: WINDOW_SIZE.minWidth,
    minHeight: WINDOW_SIZE.minHeight,
    show: false,
    center: true,
    backgroundColor: "#070d1a",
    title: APP_NAME,
    // Hide the macOS title bar but keep the native traffic-light buttons
    // inside the content area (we reserve top space + a drag strip for them).
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("close", (event) => {
    if (isQuitting) return;
    event.preventDefault();
    mainWindow.hide();
    log("Window hidden to tray; backend stays running.");
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.loadURL(`http://127.0.0.1:${serverPort}/?source=electron`);
}

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  log("Main window shown.");
}

function configureMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac
      ? [
          {
            label: APP_NAME,
            submenu: [
              { role: "about" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          },
        ]
      : []),
    { label: "File", submenu: [{ role: "close" }] },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  const iconDir = path.join(serverDirectory(), "public", "icons");
  const iconPath = [path.join(iconDir, "icon-192.png"), path.join(iconDir, "icon-512.png")].find(
    (candidate) => fs.existsSync(candidate),
  );
  let image = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
  if (!iconPath || image.isEmpty()) {
    log("Tray icon missing in", iconDir);
  } else if (process.platform === "darwin") {
    image = image.resize({ width: 16, height: 16 });
  }

  tray = new Tray(image);
  tray.setToolTip(APP_NAME);

  launchAtLogin = app.isPackaged ? app.getLoginItemSettings().openAtLogin : false;
  const items = [
    { label: "Open StandDesk", click: showWindow },
    { type: "separator" },
  ];
  if (app.isPackaged) {
    items.push({
      label: "Launch at Login",
      type: "checkbox",
      checked: launchAtLogin,
      click: (menuItem) => {
        launchAtLogin = menuItem.checked;
        app.setLoginItemSettings({ openAtLogin: launchAtLogin });
      },
    });
    items.push({ type: "separator" });
  }
  items.push({
    label: "Quit StandDesk",
    click: () => {
      isQuitting = true;
      app.quit();
    },
  });

  tray.setContextMenu(Menu.buildFromTemplate(items));
}

function stopBackend() {
  const child = serverProcess;
  serverProcess = null;
  if (!child || !serverWasStarted) return;
  serverWasStarted = false;
  log("Stopping Next server");
  try {
    child.kill();
  } catch {
    // ignore
  }
  const timer = setTimeout(() => {
    try {
      child.kill();
    } catch {
      // ignore
    }
  }, 3000);
  timer.unref();
}

async function startApp() {
  initLogging();
  configureMenu();
  try {
    await ensureBackend();
    createWindow();
    createTray();
    if (!app.isPackaged && process.platform === "darwin" && app.dock) {
      try {
        app.dock.setIcon(path.join(serverDirectory(), "public", "icons", "icon-512.png"));
      } catch {
        // optional
      }
    }
  } catch (error) {
    log(error);
    dialog.showErrorBox(
      `${APP_NAME} could not start`,
      error instanceof Error ? error.message : String(error),
    );
    isQuitting = true;
    app.quit();
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", showWindow);
  app.on("before-quit", () => {
    isQuitting = true;
  });
  app.on("will-quit", stopBackend);
  app.on("window-all-closed", () => {
    // Keep the backend/tray alive until Quit is chosen.
  });
  app.on("activate", showWindow);
  app.whenReady().then(startApp).catch((error) => {
    log(error);
    dialog.showErrorBox(`${APP_NAME} could not start`, String(error));
    isQuitting = true;
    app.quit();
  });
}
