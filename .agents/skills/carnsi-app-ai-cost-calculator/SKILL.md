---
name: carnsi-app-ai-cost-calculator
description: >-
  Develop, style, and extend the AI Cost Calculator — Riley Carney app (apps/ai-cost-calculator/) in carn.si. 100% client-side estimator comparing AI API and subscription costs, hosted at `https://carn.si/apps/ai-cost-calculator/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `AI Cost Calculator — Riley Carney` (`apps/ai-cost-calculator/`)

AI Cost Calculator (apps/ai-cost-calculator/) is a 100% client-side estimator that compares API and subscription costs across major AI providers for what you are doing. Pick a workload, estimate tokens from your own text, choose providers, and read per-run, per-day and per-month costs in USD or a converted currency. Prices are a dated draft snapshot; nothing is uploaded and the only optional network call is the exchange-rate refresh.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/ai-cost-calculator/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/ai-cost-calculator/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/ai-cost-calculator/app.js` | Primary application controller & DOM wiring |
| `apps/ai-cost-calculator/convert.js` | Pure-JS domain engine, parser, or logic module |
| `apps/ai-cost-calculator/estimate.js` | Pure-JS domain engine, parser, or logic module |
| `apps/ai-cost-calculator/export.js` | Import/export and file serialization module |
| `apps/ai-cost-calculator/fx-data.js` | Bundled static dataset, scenarios, or templates |
| `apps/ai-cost-calculator/pricing-data.js` | Bundled static dataset, scenarios, or templates |
| `apps/ai-cost-calculator/pricing.js` | Pure-JS domain engine, parser, or logic module |
| `apps/ai-cost-calculator/scenarios.js` | Bundled static dataset, scenarios, or templates |
| `apps/ai-cost-calculator/llms.txt` | AI-readable capability overview for agents |
| `apps/ai-cost-calculator/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/ai-cost-calculator/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/ai-cost-calculator/sitemap.xml` | App sitemap entry |
| `apps/ai-cost-calculator/test/ai-cost-calculator.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Step 1: Pick Your Workload**: Choose what you are doing (chat, coding agent, RAG, summarising, batch, vision, voice or custom), then fill in the numbers. Each preset turns your answers into input tokens, output tokens and API calls per run.
- **Step 2: Estimate Tokens From Text**: Paste text, code or JSON, or load a small text file, to get an approximate token count with a low/high band. One click sends it to the Custom workload as input tokens.
- **Step 3: Choose Providers and Custom Models**: Tick the providers to compare. Add a custom model for anything not listed, such as OpenRouter, Vertex AI, a new release, or a self-hosted GPU with your own price per million tokens.
- **Step 4: Read the Results**: The table ranks every selected model by expected monthly cost with per-run and per-day figures and a percent-over-cheapest column. Hover a monthly figure for the low-to-high range. The bar chart shows the cheapest 12.
- **Step 5: Currency and Subscription Plans**: Switch the display currency (USD, EUR, GBP, JPY and more). A bundled rate snapshot works offline, and 'Refresh rates' fetches today's rates only when you click. The plans table compares flat subscriptions with your cheapest API cost.
- **Step 6: Export and Share**: Download CSV or JSON, copy a Markdown table, or copy a share link that stores your settings in the URL. Reset clears everything back to defaults. Nothing is uploaded.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, Sticky headers/bars; rendering surface: HTML5 `<canvas>`.
- **Typography**: `var(--d-font-body)`, `var(--d-font-mono)`.
- **Responsive Breakpoints**: `(max-width: 800px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#main-content`, `#price-banner`, `#card-workload`, `#h-workload`, `#scenario`, `#fields`, `#cached`, `#days`, `#batch`, `#how`, `#formula`, `#card-estimator`, `#est-text`, `#est-kind`, `#est-file`, `#est-out`, `#est-apply`.

### Key CSS Custom Properties

- `--d-bg: #f4f1ea`
- `--d-surface: #fff`
- `--d-surface2: #ece7db`
- `--d-text: #1b2430`
- `--d-muted: #5b6675`
- `--d-accent: #1f6feb`
- `--d-accent2: #c2410c`
- `--d-border: #1b2430`
- `--d-font-body: system-ui, -apple-system, 'Segoe UI', sans-serif`
- `--d-font-mono: ui-monospace, Menlo, Consolas, monospace`
- `--d-radius: 0px`
- `--d-border-w: 1px`

## Script Load Order & System Integrations

Load order in `apps/ai-cost-calculator/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `../../js/loader.js`
6. `pricing-data.js`
7. `fx-data.js`
8. `estimate.js`
9. `pricing.js`
10. `convert.js`
11. `scenarios.js`
12. `export.js`
13. `app.js`
14. `../app-telemetry.js`
15. `../system/ai/api-keys.js?v=1`
16. `../system/ai/api-keys-ui.js?v=1`
17. `../system/ai/ai-bridge.js?v=1`
18. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Canvas2D
- **Storage Keys / Persistence**: `carnsi_ai_cost_calc_v1`, `carnsi_ai_cost_fx_v1`

### OpenAPI / WebMCP Endpoints

- `POST /api/v1/apps/ai-cost-calculator/estimateTokens (aiCostEstimateTokens)`
- `POST /api/v1/apps/ai-cost-calculator/estimateCost (aiCostEstimateCost)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/ai-cost-calculator/test/ai-cost-calculator.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
