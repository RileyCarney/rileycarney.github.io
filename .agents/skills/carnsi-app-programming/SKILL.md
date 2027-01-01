---
name: carnsi-app-programming
description: >-
  Develop, style, and extend the Programming app (apps/programming/) in carn.si. 100% client-side web development IDE with syntax highlighting, autocorrect, formatting, minification, live HTML/CSS/SVG preview, sandboxed JS runner, and virtual `/data/` Files system saving,... Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Programming` (`apps/programming/`)

Programming (apps/programming/) is a 100% client-side web development IDE for carn.si. Built with zero innerHTML and zero eval, it provides multi-line syntax highlighting via DOM token nodes, live and batch autocorrect for HTML/CSS/JS/JSON, formatting and minification, a sandboxed live preview and JS console runner, and full file persistence inside the shared virtual /data/ Files system.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/programming/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/programming/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/programming/app.js` | Primary application controller & DOM wiring |
| `apps/programming/programming-engine.js` | Pure-JS domain engine, parser, or logic module |
| `apps/programming/llms.txt` | AI-readable capability overview for agents |
| `apps/programming/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/programming/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |

## Architectural Pieces (from `tutorial.json`)

- **IDE Toolbar & Actions**: The top bar provides quick access to file creation, starter templates, disk import, saving to /data/, autocorrect, formatting, minification, running/previewing code, and downloading files.
- **Virtual /data/ Files Explorer**: The left explorer pane lists folders and files stored inside the shared virtual /data/ Files system, with live filtering, drag-and-drop import, lock indicators, rename, and delete controls.
- **Syntax-Highlighted Code Editor**: The central editor overlays a transparent textarea on top of a synchronized token layer rendered purely with DOM spans, delivering pixel-aligned syntax highlighting, line numbers, auto-indentation, and live word-boundary autocorrect.
- **Live Preview, Console & Problems**: The right-hand output pane renders HTML, CSS, and SVG inside a sandboxed iframe with sibling file bundling, captures JavaScript console output and runtime errors, and lists diagnostics with one-click fixes.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (Uses `--d-*` tokens via `theme-sync.js`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: Semantic HTML DOM.
- **Typography**: `'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Monaco, Cons`, `Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`.
- **Responsive Breakpoints**: `(max-width: 900px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#prog-topbar`, `#prog-path-badge`, `#prog-toggle-sidebar-btn`, `#prog-new-file-btn`, `#prog-new-folder-btn`, `#prog-template-btn`, `#prog-template-menu`, `#prog-import-btn`, `#prog-file-input`, `#prog-save-btn`, `#prog-save-as-btn`, `#prog-autocorrect-btn`, `#prog-live-autocorrect`, `#prog-format-btn`, `#prog-minify-btn`, `#prog-run-btn`, `#prog-download-btn`.

### Key CSS Custom Properties

- `--p-bg: #0f141d`
- `--p-surface: #151c27`
- `--p-surface-2: #1c2533`
- `--p-editor-bg: #0d1117`
- `--p-border: #2a3444`
- `--p-text: #e6edf3`
- `--p-muted: #8b949e`
- `--p-accent: #38bdf8`
- `--p-accent-ink: #082f49`
- `--p-run: #22c55e`
- `--p-run-ink: #052e16`
- `--p-danger: #f87171`
- `--p-warn: #facc15`
- `--p-info: #60a5fa`

## Script Load Order & System Integrations

Load order in `apps/programming/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/theme-sync.js?v=1`
2. `../system/no-zoom.js?v=1`
3. `../system/tooltips.js?v=1`
4. `../system/auth/storage-bridge.js`
5. `../system/virtual-files.js?v=1`
6. `../system/dialog.js?v=1`
7. `../system/ai/ai-bridge.js`
8. `../system/ai/app-adapters.js`
9. `programming-engine.js`
10. `app.js`
11. `../../js/loader.js`
12. `../app-telemetry.js`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `virtual-files.js` (`/data/` IndexedDB virtual filesystem)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `dialog.js` (Themed modal dialogs)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/programming/getState (programmingGetState)`
- `POST /api/v1/apps/programming/analyzeCode (programmingAnalyzeCode)`
- `POST /api/v1/apps/programming/autocorrectCode (programmingAutocorrectCode)`
- `POST /api/v1/apps/programming/formatCode (programmingFormatCode)`
- `GET /api/v1/apps/programming/listFiles (programmingListFiles)`
- `POST /api/v1/apps/programming/saveFile (programmingSaveFile)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/test/programming.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
