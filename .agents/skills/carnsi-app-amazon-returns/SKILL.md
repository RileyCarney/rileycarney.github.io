---
name: carnsi-app-amazon-returns
description: >-
  Develop, style, and extend the Amazon Returns app (apps/amazon-returns/) in carn.si. Client-side Amazon return tracker with QR-safe image storage, editable return types, order groupings, and JSON export/import, hosted at `https://carn.si/apps/amazon-returns/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Amazon Returns` (`apps/amazon-returns/`)

Amazon Returns (apps/amazon-returns/) is a standalone, zero-backend return tracker persisted locally in IndexedDB. It keeps QR codes byte-for-byte intact with no compression or resizing, organizes items by return type and Amazon order ID, provides a full-screen drop-off QR lightbox with Screen Wake Lock, and supports merge-safe JSON backups.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/amazon-returns/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/amazon-returns/assets/styles.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/amazon-returns/assets/app.js` | Primary application controller & DOM wiring |
| `apps/amazon-returns/assets/db.js` | Pure-JS domain engine, parser, or logic module |
| `apps/amazon-returns/assets/io.js` | Import/export and file serialization module |
| `apps/amazon-returns/llms.txt` | AI-readable capability overview for agents |
| `apps/amazon-returns/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/amazon-returns/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/amazon-returns/sitemap.xml` | App sitemap entry |
| `apps/amazon-returns/tests/amazon-returns.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **IndexedDB Persistence Layer**: assets/db.js manages four client-side IndexedDB object stores (items, orders, returnTypes, meta) so return records, custom drop-off categories, and original image blobs persist locally offline with zero server dependencies.
- **QR-Safe Blob Storage & Full-Screen Lightbox**: assets/app.js handles drag-and-drop, clipboard paste, and file upload of QR codes byte-for-byte without lossy re-encoding, and opens a full-screen lightbox with zoom, pan, white quiet zone padding, and Screen Wake Lock support.
- **Return Types & Order Grouping Engine**: assets/app.js and assets/io.js let users add, rename, reorder, and delete return types (reassigning affected items cleanly) and group returns under collapsible Amazon order IDs where deleting a group safely moves items to Unassigned.
- **Validation & Merge-Safe JSON Backup/Import**: assets/io.js implements pure validation, base64-embedded JSON export, and import planning defaulting to Merge with uid deduplication (plus optional Replace All), verified by tests/amazon-returns.test.js.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: Inline `<svg>`.
- **Typography**: `inherit`, `var(--font-body)`, `var(--font-heading)`, `var(--font-mono)`.
- **Responsive Breakpoints**: `(max-width: 560px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#header-count`, `#btn-settings`, `#btn-add-item`, `#btn-remove-mode`, `#btn-new-order`, `#status-banner`, `#status-banner-text`, `#status-banner-close`, `#groups-container`, `#remove-footer`, `#remove-selected-count`, `#btn-remove-cancel`, `#btn-remove-confirm`, `#item-modal`, `#item-form`, `#item-modal-title`, `#btn-item-close`.

### Key CSS Custom Properties

- `--bg: var(--d-bg, #0a0a0a)`
- `--surface: var(--d-surface, #151515)`
- `--surface-hover: var(--d-surface2, #1d1d1d)`
- `--text: var(--d-text, #f5f5f5)`
- `--text-muted: var(--d-muted, #9e9e9e)`
- `--accent: var(--d-accent, #f59e0b)`
- `--accent-2: var(--d-accent2, #d97706)`
- `--accent-ink: var(--d-accent-ink, #0a0a0a)`
- `--border: var(--d-border, #3a3a3a)`
- `--border-subtle: var(--d-surface2, #262626)`
- `--error: #e5484d`
- `--error-bg: rgba(229, 72, 77, 0.12)`
- `--ok: #22c55e`
- `--ok-bg: rgba(34, 197, 94, 0.12)`

## Script Load Order & System Integrations

Load order in `apps/amazon-returns/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/theme-sync.js?v=1`
2. `../system/no-zoom.js?v=1`
3. `../system/tooltips.js?v=1`
4. `../system/auth/storage-bridge.js`
5. `../../js/loader.js`
6. `./assets/io.js`
7. `./assets/db.js`
8. `./assets/app.js`
9. `../app-telemetry.js`
10. `../system/ai/api-keys.js?v=1`
11. `../system/ai/api-keys-ui.js?v=1`
12. `../system/ai/ai-bridge.js?v=1`
13. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: IndexedDB, BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/amazon-returns/listReturns (amazonReturnsList)`
- `POST /api/v1/apps/amazon-returns/addReturn (amazonReturnsAdd)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/amazon-returns/tests/amazon-returns.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
