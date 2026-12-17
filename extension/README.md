# StandDesk browser extension (Chromium)

An unpacked Manifest V3 launcher for the local StandDesk dashboard. It works in
Dia, Chrome and Edge. It is only a launcher for the same local Next.js front end;
the standalone PWA installation remains the Web App route.

## Load

1. Start the backend and front end (`pnpm dev` or `pnpm start`) at
   <http://localhost:3000>.
2. Open `chrome://extensions` in Dia, Chrome or Edge.
3. Turn on **Developer mode**, click **Load unpacked**, and select this
   `extension` folder itself (not an extracted copy of a zip; unpacked
   extensions are not auto-updated from copied folders).
4. Pin **StandDesk** and click its toolbar icon.

Clicking the toolbar icon opens a native **800×600** Chrome action popup that
embeds <http://localhost:3000/?source=extension> in an iframe. Clicking away
closes it, like Bitwarden's toolbar popup. Chrome caps action popups at
800×600, so the dashboard uses its narrower responsive layout inside the popup.
The Next.js server must be running for the dashboard to work.

To refresh the icons and produce a shareable zip from the repository root, run:

```bash
pnpm build:extension
# -> dist/standdesk-extension-v<manifest version>.zip
```

That first regenerates `extension/icons/` (16, 32, 48 and 128 px) from
`public/icons/icon-512.png`, so changing the PWA icon is enough. Use
`pnpm sync:extension-icons` alone when you only want the icon refresh.

`pnpm build:all` builds the Electron desktop app (which also runs the Next.js
build and produces the PWA assets) and packages this extension. The zip has
`manifest.json` at its root; unzip it
before choosing **Load unpacked**, or upload the zip to the Chrome Web Store.
