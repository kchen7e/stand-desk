# StandDesk — Next.js desk dashboard

A local dashboard for a Jiecang standing desk, built with Next.js (App Router),
[Ant Design](https://ant.design/) 6 and Recharts. It talks to the desk directly
over Bluetooth Low Energy using [`@stoprocent/noble`](https://www.npmjs.com/package/@stoprocent/noble)
and keeps its activity history in SQLite. No Python service is needed; the
original Python implementation in the parent folder remains as a reference/CLI
alternative.

![StandDesk dashboard showing the height readout, desk controls and activity charts](./docs/screenshot.png)

## Quick start

Requirements:

- Node.js 24+ (uses the built-in `node:sqlite` module)
- pnpm
- macOS with Bluetooth enabled (noble also supports Linux/Windows; only macOS
  CoreBluetooth has been tested here)
- The macOS Bluetooth permission for the terminal/app running `pnpm dev`

```bash
cd stand_desk
pnpm install
pnpm dev
```

Open <http://localhost:3000>.

Do not run the old Python `desk_server.py` at the same time — both would try to
own the same BLE desk connection.

## Install as an app (PWA)

With the server running on this Mac, open <http://localhost:3000> in Chrome or
Edge and use the install icon in the address bar (or the browser's **Install
app** menu). Safari users can use **File → Add to Dock**. The installed window
is just the front end: keep `pnpm dev` or `pnpm start` running so the Next.js
server can hold the BLE connection. Installing from another device requires
serving the app over HTTPS; a plain `http://192.168…` address is not a valid
install context. The service worker caches the app shell network-first and
never caches `/api/*`, so desk data is always live. In Chrome/Edge, the first
standalone launch requests a centred **1280×820** desktop window; after that
the browser remembers your own resize. Safari's Add to Dock ignores that
script and opens at its own default size — resize it manually. (The web-app
manifest itself has no window-size field.)

### Browser extension (Chromium)

The `extension/` folder is an unpacked Manifest V3 action popup for **Dia,
Chrome and Edge**. Open `chrome://extensions`, enable **Developer mode**, click
**Load unpacked**, and choose the repo's `extension/` folder itself — not an
extracted copy of the zip, because unpacked extensions are not auto-updated
from a copied folder. Clicking the StandDesk toolbar icon
opens a native **800×600** action popup that embeds the dashboard in an iframe;
clicking away closes it, just like Bitwarden's toolbar popup. (Chrome caps
action popups at 800×600, so this uses the narrower responsive layout.) It
still requires the Next.js server. See [extension/README.md](extension/README.md).

### Desktop app (Electron, macOS)

For a self-contained desktop app, `pnpm build:desktop` bundles the backend and
frontend into `release/mac-arm64/StandDesk Desktop.app`:

- Electron starts the bundled Next standalone server on `127.0.0.1:3000`
  (or on the next free port, or it reuses an already-running StandDesk server).
- The dashboard opens in a **1020×820** window without browser chrome. On macOS
  the title bar is hidden and the native traffic-light buttons sit inside the
  content area; drag the top band to move the window.
- Closing the window with the red button or **File → Close Window** (Cmd+W)
  hides it to the tray; the backend and BLE connection keep running in the
  background. The tray menu has **Open StandDesk**, **Launch at Login** (packaged
  app only) and **Quit StandDesk**. Quit (or Cmd+Q) stops the backend.
- Builds are **ad-hoc signed**, not notarised. The app is intended for this Mac
  (drag it to Applications to install it); a Developer ID certificate and
  notarisation would be needed to distribute it to other Macs.
- The packaged app's writable data lives in
  `~/Library/Application Support/StandDesk Desktop/data` — on first launch a
  snapshot of the repo's `.desk_activity.db*` is copied there. `pnpm dev`,
  `pnpm start` and unpackaged Electron dev (`pnpm electron:dev` /
  `pnpm electron:start`) all use the project-root database (or `DESK_DATA_DIR`
  when set).

`pnpm electron:dev` builds the standalone app and opens the unpackaged Electron
window for quick iteration. `pnpm electron:start` reopens that build without
rebuilding (after `pnpm build` + `node scripts/prepare-standalone.mjs`).
`pnpm build:all` now builds the Electron app, PWA assets and the browser
extension together.

Run `pnpm build:extension` to produce `dist/standdesk-extension-v<version>.zip`;
it first regenerates the extension's 16/32/48/128 icons from
`public/icons/icon-512.png` (the PWA icon is the source of truth). There is no
separate PWA artifact: `pnpm build` (or `pnpm build:desktop`) generates the
manifest route and the static service worker/icons are served directly from
`public/`.

## Features

### Desk controls

- Real-time height readout in cm / in. Three-digit readings use a slightly
  smaller number so the unit stays inside the card.
- English / 中文 interface with a header language toggle.
- Up / Down buttons: a click sends one 150 ms direction tick (the smallest move
  unit), hold for continuous movement, and release to stop. Movement also stops
  automatically at the configured height limits (3 cm deceleration margin), on
  stall/timeout, on blur or when the tab is hidden. There is no Stop button.
- The old web Sit/Stand preset buttons are not included; use the physical
  buttons on the desk.
- On startup the server auto-connects when SQLite already has a known desk and
  retries every 10 s while disconnected. A fresh, unconfigured app stays idle
  until **Connect now** / `POST /api/connect`; `POST /api/disconnect` pauses
  auto-connect until the next explicit connect.

### Desk settings

- The **Desk Controls** card flips to **Desk Settings** — click **Desk Settings ⇄**
  or anywhere on the card outside the Up/Down buttons. The back is the same
  size and scrolls; click **Desk Controls ⇄** or the header to flip back.
- Display units, a configurable **Sit / Stand Line**, On/Off **Height Limits**,
  and blank Min/Max inputs showing the desk's current values as placeholders.
- The line hint is in the ⓘ tooltip beside **Sit / Stand Line**. It explains that
  below the line counts as Sit and at or above it counts as Stand, and that
  saving the line recalculates activity.
- The settings controls are disabled while connecting, waiting for a stable
  reading, or reading/saving settings.

### Data import and export

- **Export database** in **Desk Settings** downloads a single SQLite file
  named for the active desk and date (for example
  `standdesk-JIECANG_0xFE60-e7388aa0-2026-12-19.db`; no identity falls back to
  `standdesk-backup-YYYY-MM-DD.db`) containing the desks, settings and full
  activity history. The snapshot is made with `VACUUM INTO`, so it is one
  self-contained file.
- **Import database** accepts a StandDesk `.db` export and **merges** it into
  the current data. It validates the SQLite header, `integrity_check`,
  foreign keys, required tables/columns and row values before changing
  anything. The backup must contain exactly one desk identity and it must match
  the currently configured desk; backups containing another desk are rejected
  without changing data. On an empty database, a single-desk backup is accepted.
- Merging keeps existing records and adds missing ones: activity samples are
  deduplicated by desk + timestamp + height, addresses keep the earliest
  `first_seen_at` and latest `last_connected_at`, and newer settings win by
  `updated_at`.

### Activity

- **Daily Activity** — the current week, Monday to Sunday, in stacked Sit/Stand
  hours. All seven days are shown, zero-filled when there is no data. It flips
  to **Weekly Activity** via **Weekly Activity ⇄**; **Daily Activity ⇄** flips
  back.
- **Weekly Activity** — the current month, grouped into Monday–Sunday weeks
  clipped to the month (for example `1–6`, `7–13`, `14–20`). All weeks of the
  month are shown; future weeks are zero. The card title shows the current
  month (e.g. `December 2026`) and updates on the live month rollover.
- **Monthly Activity** — the current calendar year, January to December, in
  stacked Sit/Stand hours. All 12 months are shown, zero-filled when there is
  no data. It flips to **Yearly Activity** via **Yearly Activity ⇄**; **Monthly
  Activity ⇄** flips back.
- **Yearly Activity** — one bar per year, starting at the first recorded year.
  If that history is shorter than 5 years, the axis extends forward to a
  minimum of 5 years; histories older than 50 years show the most recent 50
  years ending with the current year. Missing years are zero-filled.
- **Hourly Distribution** — minutes per hour for **today only**, starting fresh
  at local midnight. It flips to **Recent Activity**, the latest recorded
  posture changes (up to 20), via **Recent Activity ⇄**; **Hourly Distribution
  ⇄** flips back.
- Daily, Weekly, Monthly and Yearly charts use stacked Stand (green) and Sit
  (blue) hours with hour-suffixed y-axis ticks. Hourly Distribution uses
  minute-suffixed y-axis ticks and minute tooltips. Tooltips on hover follow
  the chart's unit.

## How it works

### Activity tracking

Raw height samples live in SQLite (`.desk_activity.db`); the activity view is
calculated in memory from those rows.

- Desk identity is normalised: `desk_config` holds each desk variant,
  `desk_addresses` holds each `(desk_variant, desk_address)` pair, and
  `settings` and `activity` reference that pair with composite foreign keys.
  The most recently connected address is the active desk.
- While connected, every height change is recorded plus a 30 s heartbeat.
- **Below the Sit / Stand line = Sit; at or above it = Stand.** The line
  defaults to 86.5 cm and can be changed in Desk Settings. Saving the shared
  form applies the line and limits: a line-only change saves without moving the
  desk; editing limits also runs the travel sequence. Because the firmware only
  supports "set current height as min/max", the stored limits are the actual
  resting heights reached (about a 1 cm tolerance).
- Changing the line recalculates all history without rewriting samples.
- Daily stats cover the current Monday–Sunday week. Weekly stats cover the
  Monday–Sunday weeks that overlap the current month, clipped to month
  boundaries. Hourly stats aggregate across all recorded days.
- Recent activity lists the latest recorded side changes.
- Gaps longer than 75 s are ignored (the server was not watching), so a closed
  dashboard does not count as time at the last height.
- The first activity load reads all rows for the active desk and caches them in
  memory. Later 2.5 s updates read only rows with `id > lastId` — the full table
  is not re-read on each tick.

### Live updates (SSE)

The browser opens one `GET /api/events` EventSource stream instead of polling
`/api/status` or `/api/activity`.

- On connect the server sends one `snapshot` with the full status and activity.
- BLE connect/disconnect/height changes are pushed immediately as `status`.
- Every 2.5 s an `activity_delta` carries only the days, weeks and hours whose
  figures changed (plus Recent activity and the threshold when they change).
  Week and month rollovers send full replacements (`replace_daily`,
  `replace_weekly`). The browser merges the delta into its existing snapshot.
- If the stream drops, the browser reconnects automatically and receives a
  fresh snapshot. The 5 s stable-height settings read is timer/event driven;
  the page does not run a connection-retry loop.

### Local state

All state lives in the project root for `pnpm dev` / `pnpm start` and for
unpackaged Electron dev (override the directory with `DESK_DATA_DIR`). The
packaged Electron app instead keeps its copy under
`~/Library/Application Support/StandDesk Desktop/data`, seeded from a snapshot
of these files on first launch:

- `.desk_activity.db` — the SQLite database: desk variants, known desk
  addresses, per-desk settings and height samples (`-wal` / `-shm` are
  transient WAL files).

Known desk variants and addresses live in the `desk_config` and
`desk_addresses` tables; the old `.desk_address` and `.desk_config` text caches
are unused. Database files are gitignored.

`src/instrumentation.ts` runs once at Next server start and calls
`startAutoConnectOnStartup()`. It is skipped for the Edge runtime and during
`next build`, so builds never open Bluetooth.

## HTTP API

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/events` | GET | Server-Sent Events: initial snapshot, live status and 2.5 s activity deltas |
| `/api/status` | GET | One-off status snapshot (the page uses `/api/events`) |
| `/api/connect` | POST | Explicit connect (scans when no desk is known; re-enables auto-connect) |
| `/api/disconnect` | POST | Explicit disconnect (pauses auto-connect until the next connect) |
| `/api/command` | POST | `{ "command": "stop" \| "wake" }` — legacy single-shot commands |
| `/api/move` | POST | `start` / `step` with `direction` (`up` \| `down`), or `stop` — hold-to-move and single-step |
| `/api/settings` | GET | Current unit + limit state |
| `/api/settings` | POST | `refresh`, `set_unit`, `save_limits`, `clear_limits` |
| `/api/activity` | GET | Full activity snapshot (daily, weekly, hourly, recent); also warms the cache |
| `/api/activity` | POST | `{ "threshold_mm": 865 }` — set the Sit/Stand line; returns recalculated activity |

## Development

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Development server (Turbopack) — <http://localhost:3000> |
| `pnpm build` | Production build, including the PWA manifest/icons/service worker |
| `pnpm sync:extension-icons` | Regenerate `extension/icons/` from `public/icons/icon-512.png` |
| `pnpm build:extension` | Sync the extension icons, then package `extension/` as `dist/standdesk-extension-v<version>.zip` |
| `pnpm build:desktop` | Build the Next standalone server and package `release/mac-arm64/StandDesk Desktop.app` (ad-hoc signed) |
| `pnpm electron:dev` | Build and launch the unpackaged Electron window from source |
| `pnpm electron:start` | Reopen the last prepared standalone Electron build |
| `pnpm build:all` | `pnpm build:desktop` + `pnpm build:extension` (desktop app, PWA assets and extension zip) |
| `pnpm start` | Serve the production build for a browser |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | `tsc --noEmit` |

### Project layout

```text
docs/screenshot.png  the README screenshot
extension/          unpacked Chromium toolbar popup (800×600)
electron/
  main.cjs            Electron main: Next server child, 1020×820 window, tray, quit
  hooks/              electron-builder beforeBuild (skip root deps) + afterPack (server copy + ad-hoc sign)
  build/icon.icns     macOS app icon
electron-builder.yml  electron-builder packaging config (macOS arm64 .app)
scripts/
  prepare-standalone.mjs  Copy static/public + data seed into .next/standalone
  start-electron.mjs      Launch Electron with ELECTRON_RUN_AS_NODE removed
public/
  sw.js               PWA service worker (network-first shell cache)
  icons/              PWA and Apple touch icons
src/
  app/
    api/…             App Router route handlers (the backend)
    manifest.ts       web app manifest
    layout.tsx        root layout, metadata, antd registry and theme provider
    page.tsx          renders the dashboard
    globals.css
  instrumentation.ts  server-startup auto-connect hook
  components/
    DeskDashboard.tsx main dashboard UI
    ActivityCharts.tsx recharts daily, weekly and hourly charts
    PwaRegister.tsx   service-worker registration
    Providers.tsx     antd dark theme
  lib/
    desk.ts           API types and unit helpers
    i18n.ts           English/Chinese UI dictionary and translator
    use-desk.ts       EventSource client and actions hook
    server/
      desk-events.ts  in-process status event bus for SSE subscribers
      protocol.ts     Jiecang framing, opcodes and desk variants
      runtime.ts      noble connection, notifications, commands, settings
      activity.ts     SQLite height samples + in-memory activity calculations
```
