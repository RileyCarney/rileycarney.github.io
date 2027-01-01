---
name: carnsi-app-har-analyzer
description: >-
  Develop, style, and extend the HAR Analyzer &amp; Sanitizer — Riley Carney app (apps/har-analyzer/) in carn.si. 100% client-side HTTP Archive (`.har`) analysis and sanitization tool, hosted at `https://carn.si/apps/har-analyzer/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `HAR Analyzer &amp; Sanitizer — Riley Carney` (`apps/har-analyzer/`)

.har Analyzer & Sanitizer (apps/har-analyzer/) is a 100% client-side HTTP Archive (.har) inspection, diagnostics, and secret-redaction workbench for captures exported by Chrome, Edge, Firefox, or Safari. Everything executes locally in the browser (using a Web Worker for heavy files) with zero uploads and zero persistent storage.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/har-analyzer/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/har-analyzer/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/har-analyzer/analyze.js` | Pure-JS domain engine, parser, or logic module |
| `apps/har-analyzer/app.js` | Primary application controller & DOM wiring |
| `apps/har-analyzer/export.js` | Import/export and file serialization module |
| `apps/har-analyzer/har-parse.js` | Pure-JS domain engine, parser, or logic module |
| `apps/har-analyzer/sanitize.js` | Pure-JS domain engine, parser, or logic module |
| `apps/har-analyzer/worker.js` | Dedicated Web Worker for off-main-thread processing |
| `apps/har-analyzer/llms.txt` | AI-readable capability overview for agents |
| `apps/har-analyzer/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/har-analyzer/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/har-analyzer/sitemap.xml` | App sitemap entry |
| `apps/har-analyzer/test/har-analyzer.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Worker-Backed .har Parser**: har-parse.js and worker.js parse JSON HTTP Archive payloads off the main thread, extracting request/response metadata, headers, timings, MIME types, and status codes safely while keeping the UI responsive on large captures.
- **Metrics Aggregation & Issue Detector**: analyze.js aggregates status code distributions, resource type breakdowns, top hosts, payload weights, and slowest requests, flagging common performance and reliability issues automatically.
- **Configurable Secret & PII Sanitizer**: sanitize.js applies configurable redaction rules to strip cookies, Authorization headers, API tokens, passwords, and sensitive query parameters before a .har capture is shared with support or engineering teams.
- **Summary Exporter & Browser Capture Guide**: export.js, app.js, and index.html generate sanitized .har downloads and concise analysis summaries, paired with built-in capture instructions for Chrome, Edge, Firefox, and Safari, plus CarnSiAI actions (analyzeHar, sanitizeHar).

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, `color-mix()` dynamic tinting, `prefers-reduced-motion` support, Sticky headers/bars; rendering surface: Inline `<svg>`.
- **Typography**: `var(--d-font-body)`, `var(--d-font-head)`, `var(--d-font-mono)`.
- **Responsive Breakpoints**: `(max-width: 1080px)`, `(max-width: 640px)`, `(max-width: 760px)`, `(max-width: 960px)`, `(prefers-reduced-motion: reduce)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#file-status-bar`, `#active-mode-badge`, `#file-meta-text`, `#btn-switch-original`, `#btn-load-another`, `#main-content`, `#alert-banner`, `#alert-banner-text`, `#alert-banner-close`, `#upload-section`, `#upload-heading`, `#dropzone`, `#har-file-input`, `#btn-browse-file`, `#btn-load-demo`, `#heading-har-guide`, `#browser-guide-select`.

### Key CSS Custom Properties

- `--d-bg: #fdf8f0`
- `--d-surface: #fdf8f0`
- `--d-surface2: #f5ebd9`
- `--d-text: #1d3557`
- `--d-muted: #457b9d`
- `--d-accent: #e63946`
- `--d-accent2: #1d3557`
- `--d-border: #1d3557`
- `--d-font-head: 'Space Grotesk', 'Inter', sans-serif`
- `--d-font-body: 'Inter', -apple-system, sans-serif`
- `--d-font-mono: 'IBM Plex Mono', monospace`
- `--d-radius: 0px`
- `--d-shadow: none`
- `--riso-coral-tint: color-mix(in srgb, var(--d-accent) 12%, transparent)`

## Script Load Order & System Integrations

Load order in `apps/har-analyzer/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `../../js/loader.js`
6. `har-parse.js`
7. `analyze.js`
8. `sanitize.js`
9. `export.js`
10. `app.js`
11. `../app-telemetry.js`
12. `../system/ai/api-keys.js?v=1`
13. `../system/ai/api-keys-ui.js?v=1`
14. `../system/ai/ai-bridge.js?v=1`
15. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Web Workers, BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `POST /api/v1/apps/har-analyzer/analyzeHar (harAnalyze)`
- `POST /api/v1/apps/har-analyzer/sanitizeHar (harSanitize)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/har-analyzer/test/har-analyzer.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
