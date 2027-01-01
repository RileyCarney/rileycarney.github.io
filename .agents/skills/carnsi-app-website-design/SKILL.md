---
name: carnsi-app-website-design
description: >-
  Develop, style, and extend the Website Design — 100 Website Design Philosophies Explorer app (apps/website-design/) in carn.si. Single-file explorer of 100 distinct website design philosophies, hosted at `https://carn.si/apps/website-design/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Website Design — 100 Website Design Philosophies Explorer` (`apps/website-design/`)

Website Design Explorer (apps/website-design/) is a self-contained single-file explorer showcasing 100 distinct website visual design styles across 14 structural layout archetypes, rendered over one unified sample brand dataset. Each style includes a downloadable SKILL.md specification so both developers and AI agents can reproduce the chosen aesthetic and layout accurately.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/website-design/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/website-design/index.html` (`<style>`) | Embedded stylesheet (57,866 bytes) defining layout & style tokens |
| `apps/website-design/app.js` | Primary application controller & DOM wiring |
| `apps/website-design/llms.txt` | AI-readable capability overview for agents |
| `apps/website-design/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/website-design/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/website-design/sitemap.xml` | App sitemap entry |

## Architectural Pieces (from `tutorial.json`)

- **100 Visual Styles × 14 Layout Archetypes**: index.html and app.js separate visual surface styling (100 distinct philosophies covering palette, typography, borders, shadows, and texture) from structural layout archetypes (14 page geometries: split hero, editorial column, bento grid, docs sidebar, and more) over one unified brand site dataset.
- **Live Semantic CSS Token Engine**: Selecting a style updates semantic CSS custom properties dynamically on the preview root — changing backgrounds, inks, accents, borders, radii, font pairings, and motion characteristics instantaneously without reloading iframes or rebuilding data.
- **Gallery, Comparison Controls & Offline Execution**: The explorer runs completely offline/client-side with zero external backend, offering rapid style browsing, prev/next/random navigation, searchable filtering, and responsive preview chrome.
- **Agent-Ready SKILL.md & Hub AI Actions**: Each of the 100 website designs exports a structured SKILL.md specification capturing its palette tokens, typography pairings, spacing rhythm, and layout archetype, and exposes listStyles, exportSkillMd, and selectStyle via CarnSiAI / WebMCP.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-bg`, `--d-border`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, `color-mix()` dynamic tinting, Sticky headers/bars; rendering surface: Inline `<svg>`.
- **Typography**: `var(--d-font-body)`, `var(--d-font-head)`, `var(--d-font-mono)`, `var(--w-font-body)`.
- **Responsive Breakpoints**: `(max-width: 640px)`, `(max-width: 980px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#explorer-chrome`, `#btn-prev`, `#style-select`, `#btn-next`, `#cell-style`, `#badge-arch`, `#cell-density`, `#badge-density`, `#chrome-palette`, `#btn-mobile-random`, `#btn-mobile-undo`, `#btn-mobile-gallery`, `#btn-mobile-export`, `#btn-mobile-palette`, `#floating-console`, `#console-handle`, `#btn-random`.

### Key CSS Custom Properties

- `--w-bg: #0a0a0a`
- `--w-surface: #121212`
- `--w-surface2: #1e1e1e`
- `--w-text: #f5f5f5`
- `--w-muted: #9e9e9e`
- `--w-accent: #ffffff`
- `--w-accent2: #cfcfcf`
- `--w-border: #3a3a3a`
- `--w-font-head: 'Space Grotesk', 'Inter', sans-serif`
- `--w-font-body: 'Inter', -apple-system, sans-serif`
- `--w-font-mono: 'IBM Plex Mono', monospace`
- `--w-radius: 0px`
- `--w-shadow: none`
- `--w-grid-line: rgba(255, 255, 255, 0.08)`

## Script Load Order & System Integrations

Load order in `apps/website-design/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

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
