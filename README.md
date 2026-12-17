# StandDesk — full-stack Next.js Dashboard

A TypeScript / Next.js (App Router) version of the local StandDesk Dashboard,
built with [Ant Design](https://ant.design/) 6 and Recharts.

The BLE connection now lives in this project too: App Router route handlers use
[`@stoprocent/noble`](https://www.npmjs.com/package/@stoprocent/noble) (the
maintained noble fork) for CoreBluetooth on macOS. **No Python service is
needed** — the original Python implementation in the parent folder remains
untouched as a reference/CLI alternative.

![StandDesk Next.js Dashboard](./screenshot.png)

## Requirements

- Node.js 24+ (uses the built-in `node:sqlite` module)
- pnpm
- macOS with Bluetooth enabled (noble also supports Linux/Windows; only macOS
  CoreBluetooth has been tested here)
- The macOS Bluetooth permission for the terminal / app running `pnpm dev`

## Run it

```bash
cd stand_desk
pnpm install
pnpm dev
```

Open <http://localhost:3000>.

Do not run the old Python `desk_server.py` at the same time — both sides would
try to own the same BLE desk connection.

## What it does

- Real-time height readout, with cm / in display units
- English / 中文 interface with a header language toggle
- Stacked Up / Down arrow buttons: a single click sends one 150 ms direction tick (the smallest move unit), press and hold for continuous movement, and release to stop (no Stop button)
- The web Sit/Stand preset buttons are gone - use the physical buttons on the desk
- Desk settings: display units, a configurable Sit/stand height line, On/Off height limits, blank Min/Max inputs with the desk's current values as placeholders, and Save
- Backend auto-connect on server startup when SQLite already has a known desk,
  retrying every 10 s while disconnected. A fresh, unconfigured app stays idle
  until someone presses “Connect now” / calls `/api/connect`; an explicit
  `/api/disconnect` pauses auto-connect until the next explicit connect.
- Settings panel is disabled while connecting, waiting for a stable reading, or
  reading/saving settings
- Daily and hourly activity charts in minutes (hover a Daily activity bar for that day's Sit/Stand minutes); Weekly Activity breaks the current month into Monday–Sunday weeks (clipped to the month)
- Hourly Distribution flips to the recent activity list, and the Desk Controls card flips to Desk Settings
- Hold-to-move guard: 150 ms direction ticks, stop at the configured height limit (3 cm safety margin for the desk's deceleration), stall/timeout safety stops and automatic stop on release, blur or hidden tab
- No 3D desk preview and no Memory 3/4 controls

## Activity tracking

Raw height samples are stored in a local SQLite database (`.desk_activity.db`)
and the activity view is calculated in memory from those rows:

- The database is normalised around desk identity: `desk_config` holds each
  desk variant (primary key), `desk_addresses` holds one row per
  `(desk_variant, desk_address)` pair, and both `settings` and `activity`
  reference that pair with composite foreign keys. The most recently connected
  address is the active desk.
- While connected, every height change is recorded plus a 30 s heartbeat.
- **Below the Sit/stand line = Sit; at or above it = Stand.** The line defaults to
  86.5 cm (the midpoint of the 68.0–104.9 cm limits) and can be changed in Desk
  settings. The shared **Save** button applies the line and limits: a line-only
  change saves without moving the desk; if limits are also edited, the desk runs
  the usual travel sequence. Changing the line recalculates all history without
  rewriting samples.
- The Daily activity chart shows the current week, Monday to Sunday, in minutes
  (all seven days are always present, zero-filled where there is no data). Hover
  a bar for that day's Sit and Stand minutes. The Hourly distribution chart shows
  minutes per hour across all recorded days.
- Recent activity lists the latest recorded changes (the side the desk moved to).
- Gaps longer than 75 s are ignored (the server was not watching), so a closed
  dashboard does not count as time at the last height.
- The first activity load reads all rows for the active desk once and caches
  them in memory. Every later 2.5 s update reads only rows with
  `id > lastId` — the full table is never re-read on each tick.

## Live updates (SSE)

The browser opens one `GET /api/events` EventSource stream instead of polling
`/api/status` or `/api/activity`:

- On connect the server sends one `snapshot` with the full status and activity.
- BLE connect/disconnect/height changes are pushed immediately as `status`.
- Every 2.5 s an `activity_delta` carries only the days/hours whose figures
  changed (plus Recent activity when it changed). The browser merges the delta
  into its existing snapshot.
- If the stream drops, the browser reconnects automatically and gets a fresh
  snapshot. The 5 s stable-height settings read is timer/event driven; the page
  does not run any connection-retry loop.

## Local desk state

All state lives in this project root (override the directory with
`DESK_DATA_DIR`):

- `.desk_activity.db` — the SQLite database: desk variants, known desk
  addresses, per-desk settings and height samples (`-wal` / `-shm` are SQLite's
  transient WAL files)

Known desk variants and addresses now live in the `desk_config` and
`desk_addresses` tables; the old `.desk_address` and `.desk_config` text caches
are no longer used. The database files are in `.gitignore`.

`src/instrumentation.ts` runs once when the Next server starts and calls
`startAutoConnectOnStartup()`. It is skipped for the Edge runtime and during
`next build`, so builds never open Bluetooth.

## HTTP API (App Router route handlers)

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/events` | GET | Server-Sent Events: initial snapshot, live status and 2.5 s activity deltas |
| `/api/status` | GET | One-off status snapshot (the page uses `/api/events`) |
| `/api/connect` | POST | Explicit connect (scans when no desk is known; re-enables auto-connect) |
| `/api/disconnect` | POST | Explicit disconnect (pauses auto-connect until the next connect) |
| `/api/command` | POST | `{ "command": "stop" \| "wake" }` (legacy single-shot commands remain available) |
| `/api/move` | POST | `start` / `step` with `direction` (`up` \| `down`), or `stop` — hold-to-move and single-step |
| `/api/settings` | GET | Current unit + limit state |
| `/api/settings` | POST | `refresh`, `set_unit`, `save_limits`, `clear_limits` |
| `/api/activity` | GET | Full current activity snapshot (also warms the in-memory cache) |
| `/api/activity` | POST | `{ "threshold_mm": 865 }` — set the Sit/stand line; returns recalculated activity |

## Scripts

```bash
pnpm dev        # development server (Turbopack)
pnpm build      # production build
pnpm start      # serve the production build
pnpm lint       # ESLint
pnpm typecheck  # tsc --noEmit
```

## Layout

```text
src/
  app/
    api/…             App Router route handlers (the backend)
    layout.tsx        root layout, antd registry and theme provider
    page.tsx          renders the dashboard
    globals.css
  instrumentation.ts  server-startup auto-connect hook
  components/
    DeskDashboard.tsx main dashboard UI
    ActivityCharts.tsx recharts activity charts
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
