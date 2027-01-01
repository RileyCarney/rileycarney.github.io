---
name: carnsi-app-rc-travel
description: >-
  Develop, style, and extend the RC Travel — Offline US, Canada &amp; Mexico Travel Planner app (apps/rc-travel/) in carn.si. Offline-capable travel planning and map organization web app for North America, hosted at `https://carn.si/apps/rc-travel/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `RC Travel — Offline US, Canada &amp; Mexico Travel Planner` (`apps/rc-travel/`)

Travel Planner (apps/rc-travel/) is an offline-capable travel planning and map organization application focused on North America (United States, Canada, and Mexico). It bundles local regional map manifests and vector layers under maps/ so itineraries, pins, and geography work completely offline without external map API keys, and integrates with encrypted RCSecureStore and the shared Calendar app.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/rc-travel/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/rc-travel/index.html` (`<style>`) | Embedded stylesheet (40,263 bytes) defining layout & style tokens |
| `apps/rc-travel/app.js` | Primary application controller & DOM wiring |
| `apps/rc-travel/maps/maps.js` | Supporting application module |
| `apps/rc-travel/llms.txt` | AI-readable capability overview for agents |
| `apps/rc-travel/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/rc-travel/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/rc-travel/sitemap.xml` | App sitemap entry |

## Architectural Pieces (from `tutorial.json`)

- **Local Bundled Map Manifests & Regional Layers**: maps/ stores bundled regional vector/map datasets and manifests covering overview, United States, Canada, Mexico, Pacific Northwest, Vancouver, and street/road views so geographic browsing requires zero third-party API requests.
- **Itinerary & Saved Places Organization**: index.html and app.js organize destinations, notes, dates, and travel plans locally inside window.RCSecureStore, keeping personal itineraries protected per user profile while running cleanly offline.
- **Cross-App Calendar Synchronization**: Travel Planner shares event data with apps/calendar/ (CarnsiCalendar / rc_calendar_events_v1), letting trip dates and scheduled stops appear coherently across both Travel Planner and the hub taskbar calendar popup.
- **Hub AI & Place Action Bridge**: Travel Planner exposes listPlaces (read) and addPlace (write, requires confirm: true) via CarnSiAI / WebMCP (apps/rc-travel/openapi.json), letting assistants review saved destinations or propose new stops under explicit user confirmation.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, `color-mix()` dynamic tinting, `prefers-reduced-motion` support, Sticky headers/bars, Print stylesheet rules; rendering surface: Inline `<svg>`.
- **Typography**: `var(--d-font-mono)`.
- **Responsive Breakpoints**: `(max-width: 640px)`, `(max-width:680px)`, `(max-width:760px)`, `(max-width:860px)`, `(max-width:900px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#hdr-trip-select`, `#btn-data`, `#nav-prev`, `#nav-tabs`, `#nav-next`, `#status-region`, `#storage-banner`, `#app-main`, `#print-dossier`, `#loc-dialog`, `#app-dialog`, `#map-search-dialog`, `#toast-box`.

### Key CSS Custom Properties

- `--d-bg: #141414`
- `--d-surface: #1f1f1f`
- `--d-surface2: #2b2b2b`
- `--d-text: #f2f2f2`
- `--d-muted: #b8b8b8`
- `--d-accent: #f2f2f2`
- `--d-accent2: #6b21a8`
- `--d-accent-ink: #000000`
- `--d-border: #f2f2f2`
- `--d-font-head: 'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,`
- `--d-font-body: 'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,`
- `--d-font-mono: 'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,`
- `--d-radius: 0px`
- `--d-shadow: none`

## Script Load Order & System Integrations

Load order in `apps/rc-travel/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/theme-sync.js?v=1`
2. `../system/no-zoom.js?v=1`
3. `../system/tooltips.js?v=1`
4. `../system/auth/storage-bridge.js`
5. `./app.js`
6. `../../js/loader.js`
7. `../app-telemetry.js`
8. `../system/ai/api-keys.js?v=1`
9. `../system/ai/api-keys-ui.js?v=1`
10. `../system/ai/ai-bridge.js?v=1`
11. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Canvas2D, IndexedDB, BroadcastChannel/postMessage
- **Storage Keys / Persistence**: `rc_travel_locations_v1`, `rc_travel_v1`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/rc-travel/listPlaces (travelListPlaces)`
- `POST /api/v1/apps/rc-travel/addPlace (travelAddPlace)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/test/security-policy.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
