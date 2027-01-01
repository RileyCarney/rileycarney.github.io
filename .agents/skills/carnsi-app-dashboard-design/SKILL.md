---
name: carnsi-app-dashboard-design
description: >-
  Develop, style, and extend the Dashboard UI Design — 100 Dashboard Design Philosophies Explorer app (apps/dashboard-design/) in carn.si. Single-file explorer of 100 distinct dashboard design philosophies, hosted at `https://carn.si/apps/dashboard-design/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Dashboard UI Design — 100 Dashboard Design Philosophies Explorer` (`apps/dashboard-design/`)

Dashboard Design Explorer (apps/dashboard-design/) is a self-contained client-side explorer of 100 distinct dashboard visual design philosophies rendered over one unified dataset (a fictional cryogenic photonic interconnect project). Each style ships with a downloadable SKILL.md specification so both humans and AI agents can reproduce the aesthetic consistently.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/dashboard-design/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/dashboard-design/index.html` (`<style>`) | Embedded stylesheet (51,876 bytes) defining layout & style tokens |
| `apps/dashboard-design/app.js` | Primary application controller & DOM wiring |
| `apps/dashboard-design/llms.txt` | AI-readable capability overview for agents |
| `apps/dashboard-design/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/dashboard-design/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/dashboard-design/sitemap.xml` | App sitemap entry |

## Architectural Pieces (from `tutorial.json`)

- **Unified Benchmark Dataset**: index.html and app.js hold a single structured sample dataset (cryogenic photonic interconnect metrics, status series, and table rows) so switching between all 100 styles isolates visual design differences from data differences.
- **Tokenized Theme & Style Registry**: The style catalog inside index.html / app.js maps each of the 100 dashboard design philosophies to structured CSS custom properties (surfaces, borders, accents, typography, spacing, and radii) applied dynamically at runtime.
- **Interactive Picker, Gallery & Keyboard Navigation**: The explorer UI provides prev/next cycling, random discovery, undo history, searchable gallery browsing, and keyboard shortcuts so users can rapidly compare candidate dashboard aesthetics.
- **Agent-Ready SKILL.md Exporter & Hub AI Actions**: index.html / app.js generates a structured SKILL.md specification per dashboard style and exposes listStyles, exportSkillMd, and selectStyle actions through CarnSiAI / WebMCP so AI coding agents can fetch exact design rules deterministically.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-grid-line`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, Sticky headers/bars; rendering surface: Inline `<svg>`.
- **Typography**: `var(--d-font-body)`, `var(--d-font-body, 'Inter', sans-serif)`, `var(--d-font-head)`, `var(--d-font-head, 'Inter', sans-serif)`.
- **Responsive Breakpoints**: `(max-width: 640px)`, `(max-width: 980px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#explorer-chrome`, `#btn-prev`, `#style-select`, `#btn-next`, `#cell-style`, `#badge-arch`, `#cell-density`, `#badge-density`, `#chrome-palette`, `#btn-mobile-random`, `#btn-mobile-undo`, `#btn-mobile-gallery`, `#btn-mobile-export`, `#btn-mobile-palette`, `#floating-console`, `#console-handle`, `#btn-random`.

### Key CSS Custom Properties

- `--d-bg: #0a0a0a`
- `--d-surface: #121212`
- `--d-surface2: #1e1e1e`
- `--d-text: #f5f5f5`
- `--d-muted: #9e9e9e`
- `--d-accent: #ffffff`
- `--d-accent2: #cfcfcf`
- `--d-border: #3a3a3a`
- `--d-font-head: 'Space Grotesk', 'Inter', sans-serif`
- `--d-font-body: 'Inter', -apple-system, sans-serif`
- `--d-font-mono: 'IBM Plex Mono', monospace`
- `--d-radius: 0px`
- `--d-shadow: none`

## Script Load Order & System Integrations

Load order in `apps/dashboard-design/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `./app.js`
6. `../../js/loader.js`
7. `../app-telemetry.js`
8. `../system/ai/api-keys.js?v=1`
9. `../system/ai/api-keys-ui.js?v=1`
10. `../system/ai/ai-bridge.js?v=1`
11. `../system/ai/app-adapters.js?v=1`
12. `../system/dialog.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `dialog.js` (Themed modal dialogs)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Standard DOM / Browser APIs
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/{designApp}/listStyles (designListStyles)`
- `GET /api/v1/apps/{designApp}/exportSkillMd (designExportSkillMd)`
- `POST /api/v1/apps/{designApp}/selectStyle (designSelectStyle)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/test/design-styles-and-drives.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
