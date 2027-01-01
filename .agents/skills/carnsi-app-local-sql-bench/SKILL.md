---
name: carnsi-app-local-sql-bench
description: >-
  Develop, style, and extend the Local SQL Bench app (apps/local-sql-bench/) in carn.si. 100% client-side zero-upload local SQL analytics and data profiling workbench, hosted at `https://carn.si/apps/local-sql-bench/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Local SQL Bench` (`apps/local-sql-bench/`)

Local SQL Bench (apps/local-sql-bench/) is a 100% client-side, zero-upload SQL analytics and data profiling workbench for CSV, TSV, JSON, JSONL, and gzip-compressed .gz files. It pairs a streaming ingest pipeline with a pure-JS relational SQL engine running inside a Dedicated Worker, OPFS scratch storage, statistical column profiling, Canvas/SVG charting, formula-safe exporters, and optional schema-only Chrome Built-in AI NL→SQL drafting.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/local-sql-bench/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/local-sql-bench/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/local-sql-bench/app.js` | Primary application controller & DOM wiring |
| `apps/local-sql-bench/chart-canvas.js` | Rendering, canvas, input, or interactive UI module |
| `apps/local-sql-bench/engine-adapter.js` | Adapter / bridge layer for AI or engine integration |
| `apps/local-sql-bench/exporters.js` | Import/export and file serialization module |
| `apps/local-sql-bench/nl-sql-adapter.js` | Adapter / bridge layer for AI or engine integration |
| `apps/local-sql-bench/opfs-store.js` | Pure-JS domain engine, parser, or logic module |
| `apps/local-sql-bench/profiler.js` | Pure-JS domain engine, parser, or logic module |
| `apps/local-sql-bench/sql-engine.js` | Pure-JS domain engine, parser, or logic module |
| `apps/local-sql-bench/sql-worker.js` | Dedicated Web Worker for off-main-thread processing |
| `apps/local-sql-bench/stream-ingest.js` | Pure-JS domain engine, parser, or logic module |
| `apps/local-sql-bench/llms.txt` | AI-readable capability overview for agents |
| `apps/local-sql-bench/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/local-sql-bench/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/local-sql-bench/sitemap.xml` | App sitemap entry |
| `apps/local-sql-bench/test/chart-and-security.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/local-sql-bench/test/exporters.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/local-sql-bench/test/fixtures/generate-rows.js` | Node test suite / test fixture (`node --test`) |
| `apps/local-sql-bench/test/nl-sql-adapter.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/local-sql-bench/test/profiler.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/local-sql-bench/test/sql-engine.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/local-sql-bench/test/stream-ingest.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Streaming Ingest & Type Inference**: stream-ingest.js parses RFC 4180 CSV/TSV files (BOM, CRLF/LF, chunk-boundary quote safe), flattens nested JSON/JSONL records, decompresses .gz inputs via DecompressionStream('gzip'), and infers column types locally without uploading rows.
- **Worker-Isolated Pure-JS SQL Engine & Adapter**: sql-engine.js, engine-adapter.js, sql-worker.js, and opfs-store.js execute relational SQL (WITH CTEs, DISTINCT, INNER/LEFT JOIN, GROUP BY, HAVING, ORDER BY, LIMIT/OFFSET, aggregates, CASE, LIKE, IN, BETWEEN) inside a Dedicated Worker behind a WASM-ready adapter, wiping OPFS scratch storage on lock/sign-out.
- **Column Profiler & Canvas/SVG Chart Renderer**: profiler.js computes null percentages, cardinality, min/max, mean/median/stddev, top-5 values, and histograms, while chart-canvas.js draws bar, line, scatter, and histogram visuals in Canvas 2D / escaped SVG alongside accessible HTML data tables.
- **Schema-Only NL→SQL & Formula-Safe Exporters**: nl-sql-adapter.js builds optional Chrome Built-in AI prompts containing only table schemas (never raw row data), while exporters.js writes formula-injection-safe CSV/TSV plus JSON, JSONL, Markdown, and SQL INSERT statements.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, Sticky headers/bars; rendering surface: HTML5 `<canvas>`.
- **Typography**: `var(--d-font-body, system-ui, sans-serif)`, `var(--d-font-head, inherit)`, `var(--d-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)`.
- **Responsive Breakpoints**: `(max-width: 820px)`.
- **Key DOM Landmarks / IDs**: `#storage-mode-badge`, `#snippet-mode-badge`, `#standalone-link`, `#btn-clear-all`, `#main-content`, `#alert-banner`, `#alert-banner-text`, `#alert-banner-close`, `#storage-warning-banner`, `#storage-warning-text`, `#table-count-label`, `#dropzone`, `#file-input`, `#btn-browse`, `#btn-load-demo`, `#chk-all-text`, `#ingest-progress`, `#ingest-progress-text`.

## Script Load Order & System Integrations

Load order in `apps/local-sql-bench/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `sql-engine.js`
6. `opfs-store.js`
7. `engine-adapter.js`
8. `stream-ingest.js`
9. `profiler.js`
10. `chart-canvas.js`
11. `nl-sql-adapter.js`
12. `exporters.js`
13. `app.js`
14. `../app-telemetry.js`
15. `../system/ai/api-keys.js?v=1`
16. `../system/ai/api-keys-ui.js?v=1`
17. `../system/ai/ai-bridge.js?v=1`
18. `../system/ai/app-adapters.js?v=1`
19. `../system/dialog.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `dialog.js` (Themed modal dialogs)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Web Workers, OPFS, Canvas2D, BroadcastChannel/postMessage
- **Storage Keys / Persistence**: `rc_sql_bench_v1`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/local-sql-bench/listTables (sqlBenchListTables)`
- `POST /api/v1/apps/local-sql-bench/runQuery (sqlBenchRunQuery)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/local-sql-bench/test/chart-and-security.test.js apps/local-sql-bench/test/exporters.test.js apps/local-sql-bench/test/nl-sql-adapter.test.js apps/local-sql-bench/test/profiler.test.js apps/local-sql-bench/test/sql-engine.test.js apps/local-sql-bench/test/stream-ingest.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
