---
name: carnsi-app-paint
description: >-
  Develop, style, and extend the Paint — carn.si app (apps/paint/) in carn.si. Client-side layered raster drawing and image editing application, hosted at `https://carn.si/apps/paint/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Paint — carn.si` (`apps/paint/`)

Paint (apps/paint/) is a zero-dependency client-side layered raster drawing and image editor supporting PNG, JPEG, WebP, GIF, BMP, AVIF, SVG, and ICO files plus a lossless .paint.json project format. It enforces strict CSP (connect-src 'none'), a 4K pixel-area cap (3840×2160), decompression-bomb protection, a 200 MB memory-budgeted undo/redo stack, and optional IndexedDB autosave recovery.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/paint/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/paint/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/paint/app.js` | Primary application controller & DOM wiring |
| `apps/paint/canvas-engine.js` | Rendering, canvas, input, or interactive UI module |
| `apps/paint/file-io.js` | Import/export and file serialization module |
| `apps/paint/history.js` | Pure-JS domain engine, parser, or logic module |
| `apps/paint/tools.js` | Rendering, canvas, input, or interactive UI module |
| `apps/paint/ui.js` | Rendering, canvas, input, or interactive UI module |
| `apps/paint/llms.txt` | AI-readable capability overview for agents |
| `apps/paint/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/paint/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/paint/sitemap.xml` | App sitemap entry |
| `apps/paint/test/paint.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Document Model, Layers & Compositor**: canvas-engine.js implements the document model, layer stack (add, duplicate, reorder, rename, hide/show, lock, opacity, blend modes, merge down), compositing pipeline, and pure geometry/color helpers.
- **Drawing Tools & Iterative Scanline Flood Fill**: tools.js implements Brush (pressure & hardness), Eraser, Line, Rectangle, Ellipse, iterative scanline Fill bucket, Eyedropper, Text, Rectangular Select, Move, Hand, and Zoom previews/commits.
- **Dirty-Rect Undo/Redo & Memory-Budget Eviction**: history.js tracks both dirty-rectangle pixel patches and structural layer operations, automatically evicting oldest entries when cumulative snapshots exceed the 200 MB memory budget.
- **Hardened File I/O, Magic-Byte Checks & .paint.json**: file-io.js, ui.js, and app.js validate incoming files via magic bytes (not extensions alone), enforce the 4K area cap (8,294,400 px) and decompression-bomb guards, export PNG/JPEG/WebP, serialize layered .paint.json projects, and manage optional IndexedDB autosave recovery.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, `color-mix()` dynamic tinting; rendering surface: HTML5 `<canvas>`, Inline `<svg>`.
- **Typography**: `var(--font-mono)`, `var(--font-sans)`.
- **Responsive Breakpoints**: `(max-width: 480px)`, `(max-width: 768px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#doc-dirty-dot`, `#menu-file`, `#menu-edit`, `#menu-undo`, `#menu-redo`, `#menu-image`, `#menu-crop`, `#btn-undo`, `#btn-redo`, `#btn-zoom-out`, `#zoom-readout`, `#btn-zoom-in`, `#btn-zoom-fit`, `#btn-toggle-inspector`, `#alert-banner`, `#alert-text`, `#alert-close`.

### Key CSS Custom Properties

- `--bg: var(--d-bg, #0d0d10)`
- `--surface: var(--d-surface, #141418)`
- `--surface-2: var(--d-surface2, #1b1b21)`
- `--surface-3: color-mix(in srgb, var(--d-surface2, #1b1b21) 82%, var(--d-t`
- `--border: var(--d-border, #2b2b33)`
- `--border-strong: var(--d-border, #3f3f4a)`
- `--text: var(--d-text, #f4f4f5)`
- `--muted: var(--d-muted, #a1a1aa)`
- `--accent: var(--d-accent, #c4a7e7)`
- `--accent-hover: var(--d-accent2, #d3bcef)`
- `--accent-ink: var(--d-accent-ink, #0d0d10)`
- `--danger: #f38ba8`
- `--danger-bg: #2f1b22`
- `--warn: #f9e2af`

## Script Load Order & System Integrations

Load order in `apps/paint/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/theme-sync.js?v=1`
2. `../system/no-zoom.js?v=1`
3. `../system/tooltips.js?v=1`
4. `../system/auth/storage-bridge.js`
5. `../../js/loader.js`
6. `canvas-engine.js`
7. `history.js`
8. `tools.js`
9. `file-io.js`
10. `ui.js`
11. `app.js`
12. `../app-telemetry.js`
13. `../system/ai/api-keys.js?v=1`
14. `../system/ai/api-keys-ui.js?v=1`
15. `../system/ai/ai-bridge.js?v=1`
16. `../system/ai/app-adapters.js?v=1`
17. `../system/dialog.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `dialog.js` (Themed modal dialogs)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Canvas2D, IndexedDB, FileSystemAccess, BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/paint/getCanvasInfo (paintGetCanvasInfo)`
- `POST /api/v1/apps/paint/exportImage (paintExportImage)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/paint/test/paint.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
