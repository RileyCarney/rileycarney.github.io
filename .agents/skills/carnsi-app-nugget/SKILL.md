---
name: carnsi-app-nugget
description: >-
  Develop, style, and extend the Nugget app (apps/nugget/) in carn.si. Displays every bite-sized 'nugget' that the desktop mascot ('Ri') can chat out, along with whether and when each nugget was shown to the user. Nuggets are tracked write-once so Ri never shows the... Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Nugget` (`apps/nugget/`)

Nugget (apps/nugget/) displays every bite-sized knowledge "nugget" that the desktop mascot Ri can chat out, along with write-once tracking of whether and when each nugget was shown to the user. It includes progress tracking, status/category/search filters, expandable cards, media rendering, and focusNugget integration via RiApp and CarnSiAI.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/nugget/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/nugget/nugget.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/nugget/nugget-media.js` | Supporting application module |
| `apps/nugget/nugget.js` | Primary application controller & DOM wiring |
| `apps/nugget/llms.txt` | AI-readable capability overview for agents |
| `apps/nugget/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/nugget/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |

## Architectural Pieces (from `tutorial.json`)

- **Immutable Nugget Catalog & Write-Once Tracking**: nugget.js reads from RCRiNuggets (apps/system/mascot/ri-nuggets.js), which stores curated unique entries and write-once seenAt timestamps so Ri never repeats a nugget after showing it once.
- **Progress Bar, Status/Category/Search Filters**: index.html, nugget.css, and nugget.js provide a live completion progress bar plus instant filtering across seen/unseen status, category chips, and full-text search over titles, summaries, and details.
- **Expandable Card List & Embedded Media Helper**: nugget.js and nugget-media.js render expandable knowledge cards safely using DOM creation (textContent / safe attributes) and coordinate lightweight visual media helpers without external network requests.
- **Live Updates, RiApp & Hub AI Actions**: nugget.js listens for live mascot events to refresh timestamps automatically and registers the focusNugget RiApp action alongside CarnSiAI read actions (listNuggets, focusNugget).

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: Semantic HTML DOM.
- **Typography**: `'Linux Libertine', Georgia, 'Times New Roman', serif`, `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Lato, Helvetica, Arial, s`, `Georgia, 'Times New Roman', serif`, `inherit`.
- **Responsive Breakpoints**: `(max-width: 520px)`, `(max-width: 620px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#nugget-count`, `#nugget-remaining`, `#nugget-bar`, `#nugget-bar-fill`, `#nugget-category`, `#nugget-search`, `#nugget-list`, `#nugget-empty`, `#wiki-modal`, `#wiki-backdrop`, `#wiki-close`, `#wiki-content`, `#wiki-title`, `#wiki-body`.

### Key CSS Custom Properties

- `--ng-bg: var(--d-bg, #0d1117)`
- `--ng-surface: var(--d-surface, #161b22)`
- `--ng-surface2: var(--d-surface2, #1f2630)`
- `--ng-text: var(--d-text, #e6edf3)`
- `--ng-muted: var(--d-muted, #8b949e)`
- `--ng-border: var(--d-border, #30363d)`
- `--ng-accent: var(--d-accent, #8a5cc4)`
- `--ng-accent-bg: var(--d-accent2, var(--d-accent, #6b3fa0))`
- `--ng-gold: #e3b341`
- `--ng-seen: #3fb950`
- `--ng-font: var(--d-font-mono, ui-monospace, SFMono-Regular, Menlo, Mona`

## Script Load Order & System Integrations

Load order in `apps/nugget/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/theme-sync.js?v=1`
2. `../system/no-zoom.js?v=1`
3. `../system/tooltips.js?v=1`
4. `../system/auth/storage-bridge.js`
5. `../system/mascot/ri-app-client.js`
6. `../system/mascot/ri-nuggets.js`
7. `nugget-media.js`
8. `nugget.js`
9. `../../js/loader.js`
10. `../app-telemetry.js`
11. `../system/ai/api-keys.js?v=1`
12. `../system/ai/api-keys-ui.js?v=1`
13. `../system/ai/ai-bridge.js?v=1`
14. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `ri-app-client.js` (Ri Mascot bridge)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Standard DOM / Browser APIs
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/nugget/listNuggets (nuggetList)`
- `POST /api/v1/apps/nugget/focusNugget (nuggetFocus)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/test/ri-mascot.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
