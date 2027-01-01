---
name: carnsi-app-sheet
description: >-
  Develop, style, and extend the Sheet app (apps/sheet/) in carn.si. Sheet (apps/sheet/) is a client-side table graph and spreadsheet app with click-and-drag range highlighting, Shift+click selection, inline editing, bulk fill (text, numbers, or true/false), a live... Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Sheet` (`apps/sheet/`)

Sheet (apps/sheet/) is a client-side table graph and spreadsheet app with click-and-drag range highlighting, Shift+click selection, inline editing, bulk fill (text, numbers, or true/false), a live table graph summary, CSV export, and two-way Custom NPC editing synced with NPC Settings.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/sheet/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/sheet/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/sheet/app.js` | Primary application controller & DOM wiring |
| `apps/sheet/sheet-engine.js` | Pure-JS domain engine, parser, or logic module |
| `apps/sheet/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/sheet/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |

## Architectural Pieces (from `tutorial.json`)

- **Mode Switcher & Live Range Selection**: Switch between Custom NPCs mode (all imported NPCs and their boolean feature flags) and Blank Sheet mode (editable A–H spreadsheet grid). The header pill displays the active A1 range and cell count live.
- **Bulk Fill, Boolean Toggles & Export Toolbar**: Filter rows, type any value into the fill bar, and apply Fill Selected across an entire highlighted range. Quick buttons set true/false, toggle booleans, export CSV or selected NPC JSON, and delete selected rows.
- **Live Table Graph Summary**: computeGraphSeries() aggregates every visible row in real time — graphing true counts and percentages across Enabled and all 11 NPC feature flags, or numeric sums and counts in Blank Sheet mode.
- **Drag-to-Highlight Spreadsheet Grid**: Click and drag cells, Shift+Click ranges, click row/column headers, navigate with Arrow keys, Space to toggle booleans, and double-click or press Enter to edit cells inline. Changes in Custom NPC mode persist immediately to NPC Settings.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-fg`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, Sticky headers/bars; rendering surface: Semantic HTML DOM.
- **Typography**: `var(--sh-font)`, `var(--sh-font-head)`.
- **Responsive Breakpoints**: `(max-width: 640px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#sheet-tab-npcs`, `#sheet-tab-blank`, `#sheet-selection-info`, `#sheet-toolbar`, `#sheet-search`, `#sheet-fill-input`, `#sheet-fill-btn`, `#sheet-set-true-btn`, `#sheet-set-false-btn`, `#sheet-toggle-btn`, `#sheet-add-row-btn`, `#sheet-export-csv-btn`, `#sheet-export-npcs-btn`, `#sheet-open-studio-btn`, `#sheet-delete-rows-btn`, `#sheet-status`, `#sheet-graph-panel`.

### Key CSS Custom Properties

- `--sh-bg: var(--d-bg, #0d1117)`
- `--sh-surface: var(--d-surface, #161b22)`
- `--sh-surface2: var(--d-surface2, #1f2630)`
- `--sh-text: var(--d-text, #e6edf3)`
- `--sh-muted: var(--d-muted, #8b949e)`
- `--sh-border: var(--d-border, #30363d)`
- `--sh-accent: var(--d-accent, #2f81f7)`
- `--sh-accent-fg: var(--d-accent-fg, #ffffff)`
- `--sh-select-bg: rgba(47, 129, 247, 0.24)`
- `--sh-danger: #d1242f`
- `--sh-ok: #2da44e`
- `--sh-radius: var(--d-radius, 0px)`
- `--sh-border-w: var(--d-border-w, 2px)`
- `--sh-shadow: var(--d-shadow, none)`

## Script Load Order & System Integrations

Load order in `apps/sheet/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `../system/mascot/ri-custom-npcs.js`
6. `sheet-engine.js`
7. `app.js`
8. `../../js/loader.js`
9. `../app-telemetry.js`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- Uses standard Hub AI / API key contract (`openapi.json`) or standalone UI.

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/test/sheet.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
