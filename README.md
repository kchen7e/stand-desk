# StandDesk — full-stack Next.js dashboard

A TypeScript / Next.js (App Router) version of the local StandDesk dashboard,
built with [Ant Design](https://ant.design/) 6 and Recharts.

The BLE connection now lives in this project too: App Router route handlers use
[`@stoprocent/noble`](https://www.npmjs.com/package/@stoprocent/noble) (the
maintained noble fork) for CoreBluetooth on macOS. **No Python service is
needed** — the original Python implementation in the parent folder remains
untouched as a reference/CLI alternative.

![StandDesk Next.js dashboard](./screenshot.png)

## Requirements

- Node.js 20.9+ (developed on Node 24)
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
- Stacked Up / Down arrow buttons: a single click sends one 150 ms direction tick (the smallest move unit), press and hold for continuous movement, and release to stop (no Stop button)
- The web Sit/Stand preset buttons are gone - use the physical buttons on the desk
- Desk settings: display units, On/Off height limits, blank Min/Max inputs with
  the desk's current values as placeholders, and Save
- Auto-connect when the page opens, with a retry every 10 seconds
- Settings panel is disabled while connecting, waiting for a stable reading, or
  reading/saving settings
- Today's sit/stand statistics, daily and hourly activity charts, recent activity
- Hold-to-move guard: 150 ms direction ticks, stop at the configured height limit (3 cm safety margin for the desk's deceleration), stall/timeout safety stops and automatic stop on release, blur or hidden tab
- No 3D desk preview and no Memory 3/4 controls

## Local desk state

All state lives in this project root (override the directory with
`DESK_DATA_DIR`):

- `.desk_address` — cached CoreBluetooth UUID (copied from the parent project)
- `.desk_config` — detected desk variant (`JIECANG_0xFE60` on this desk)
- `.desk_log` — activity CSV (copied from the parent project)

These three files are in `.gitignore`.

## HTTP API (App Router route handlers)

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/status` | GET | Connection, height (mm), variant, display unit |
| `/api/connect` | POST | Connect to the desk via noble |
| `/api/disconnect` | POST | Disconnect |
| `/api/command` | POST | `{ "command": "stop" \| "wake" }` (legacy single-shot commands remain available) |
| `/api/move` | POST | `start` / `step` with `direction` (`up` \| `down`), or `stop` — hold-to-move and single-step |
| `/api/settings` | GET | Current unit + limit state |
| `/api/settings` | POST | `refresh`, `set_unit`, `save_limits`, `clear_limits` |
| `/api/activity` | GET | Today's stats, daily/hourly distribution, recent log |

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
  components/
    DeskDashboard.tsx main dashboard UI
    ActivityCharts.tsx recharts activity charts
    Providers.tsx     antd dark theme
  lib/
    desk.ts           API types and unit helpers
    use-desk.ts       polling, auto-connect and actions hook
    server/
      protocol.ts     Jiecang framing, opcodes and desk variants
      runtime.ts      noble connection, notifications, commands, settings
      activity.ts     activity log + statistics
```
