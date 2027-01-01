---
name: carnsi-app-calendar
description: >-
  Develop, style, and extend the Calendar | Day Breakdown app (apps/calendar/) in carn.si. Client-side calendar day breakdown and shared event manager with Travel Planner integration, hosted at `https://carn.si/apps/calendar/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Calendar | Day Breakdown` (`apps/calendar/`)

Calendar (apps/calendar/) is a client-side day breakdown and shared event manager backed by encrypted window.RCSecureStore (rc_calendar_events_v1) when signed in. It provides day-by-day navigation, event CRUD with optional times and locations, theme syncing, cross-app sharing with the Hub taskbar calendar and Travel Planner (rc-travel), and RiApp bridge integration.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/calendar/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/calendar/calendar.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/calendar/calendar-data.js` | Bundled static dataset, scenarios, or templates |
| `apps/calendar/calendar-day.js` | Primary application controller & DOM wiring |
| `apps/calendar/llms.txt` | AI-readable capability overview for agents |
| `apps/calendar/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/calendar/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/calendar/test/calendar.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Encrypted Shared Event Store**: calendar-data.js (CarnsiCalendar) encapsulates reading, writing, sorting, and normalizing calendar events stored in rc_calendar_events_v1 via window.RCSecureStore, sharing one canonical source of truth with the taskbar calendar popup and Travel Planner.
- **Day Breakdown View & Date Navigation**: index.html, calendar.css, and calendar-day.js render a day-by-day schedule view with previous/next controls, quick jump to today, and direct YYYY-MM-DD date routing, styled cleanly with --d-* theme variables.
- **Event Creation, Editing & Time Normalization**: calendar-day.js manages local event creation, editing, and deletion with optional start/end times, all-day toggles, and locations, enforcing safe DOM rendering with textContent and clean validation.
- **RiApp & Hub AI Capability Bridge**: calendar-day.js registers structured RiApp capabilities (calendar.goto, calendar.today, calendar.listEvents, calendar.nextEvent) that also back CarnSiAI / WebMCP actions (listEvents, nextEvent, gotoDate, createEvent with write confirmation).

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: HTML5 `<canvas>`, Inline `<svg>`.
- **Typography**: `var(--d-font-body, 'JetBrains Mono', ui-monospace, Consolas, monospace)`, `var(--d-font-head, var(--d-font-body, 'JetBrains Mono', ui-monospace, Consolas, `, `var(--d-font-mono, 'JetBrains Mono', ui-monospace, Consolas, monospace)`.
- **Responsive Breakpoints**: `(max-width: 420px)`, `(max-width: 680px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#day-prev`, `#day-title`, `#day-next`, `#day-today`, `#day-jump`, `#day-new`, `#day-sub`, `#day-allday`, `#day-list`, `#day-minimap`, `#ev-modal`, `#ev-modal-title`, `#ev-save`, `#ev-close`, `#ev-form`, `#ev-title`, `#ev-date`.

## Script Load Order & System Integrations

Load order in `apps/calendar/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `../system/mascot/ri-app-client.js`
6. `calendar-data.js`
7. `calendar-day.js`
8. `../../js/loader.js`
9. `../app-telemetry.js`
10. `../system/ai/api-keys.js?v=1`
11. `../system/ai/api-keys-ui.js?v=1`
12. `../system/ai/ai-bridge.js?v=1`
13. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `ri-app-client.js` (Ri Mascot bridge)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Canvas2D, BroadcastChannel/postMessage
- **Storage Keys / Persistence**: `rc_calendar_events_v1`, `rc_travel_v1`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/calendar/listEvents (calendarListEvents)`
- `POST /api/v1/apps/calendar/createEvent (calendarCreateEvent)`
- `POST /api/v1/apps/calendar/gotoDate (calendarGotoDate)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/calendar/test/calendar.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
