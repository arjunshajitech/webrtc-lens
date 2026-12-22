# WebRTC Lens

A simple live view of the WebRTC calls in your own browser: a static website plus a small browser extension. No database, no accounts.

    call tab -> extension -> dashboard tab     (all on the visitor's computer)

- `shared/` data format, `getStats()` normalizer, health rules (limits are in `shared/src/health.ts`)
- `extension/` WXT extension for Chromium and Firefox
- `site/` the dashboard (Vite + React)

## Run it locally

    npm install
    npm run build
    npm run dev:site          # http://localhost:5173

Load the extension:

- **Chrome, Edge, Brave, Opera:** open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, select `extension/.output/chrome-mv3`.
- **Firefox 128+:** open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, select `extension/.output/firefox-mv3/manifest.json`. If nothing appears, allow access to all sites in the add-on's Permissions tab.

Reload the dashboard, then join a call, or open `http://localhost:5173/test-call.html` for a test call that needs no camera. Tabs that were already open must be reloaded once.

## Debug reports

**Download debug report** (inside a session) saves up to the last 10 minutes of one connection, counted from when the dashboard was opened. IP addresses are hidden unless the box is ticked. **Open report** shows such a file on any device; the extension is not needed.

## Publish

1. Set `WXT_DASHBOARD_URL` in `extension/.env` to your public HTTPS address. The extension talks to that address only.
2. Check the Firefox add-on `id` in `extension/wxt.config.ts`. It cannot change after the first submission.
3. Run `npm run build` and upload `site/dist` to any static host.
4. Run `npm run zip -w extension` and submit the zip files to the stores. The texts to paste are in `STORE_LISTING.md`. Link `privacy.html` as the privacy policy.
5. Put the store links in `site/.env` (see `site/.env.example`), then build and upload the site again.

The extension asks for access to all sites because it must be present before a call starts. Expect the stores to ask about this.

## Limits

- Safari and mobile browsers are not supported yet.
- Desktop apps such as Zoom or Teams are not visible, only calls inside the browser.
- Values a browser does not report are shown as "Not supported".
- Firefox may miss connections created inside empty iframes.
