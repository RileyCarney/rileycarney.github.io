---
name: carnsi-app-general-design
description: >-
  Develop, style, and extend the General Design — Design Styles Across Disciplines Explorer app (apps/general-design/) in carn.si. Single-file explorer of design styles and formats across many disciplines, with the same picker, gallery and SKILL.md export as dashboard-design, hosted at `https://carn.si/apps/general-design/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `General Design — Design Styles Across Disciplines Explorer` (`apps/general-design/`)

General Design Catalog (apps/general-design/) is a self-contained offline explorer of design styles and formats spanning graphic, web/UI, product, architecture, interior, typography, fashion, motion, game/illustration, landscape/urban, and experience/service design. It pairs each catalog entry with era context, visual descriptions, keyboard-driven navigation, and downloadable SKILL.md specifications.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/general-design/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/general-design/index.html` (`<style>`) | Embedded stylesheet (43,196 bytes) defining layout & style tokens |
| `apps/general-design/app.js` | Primary application controller & DOM wiring |
| `apps/general-design/llms.txt` | AI-readable capability overview for agents |
| `apps/general-design/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/general-design/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/general-design/sitemap.xml` | App sitemap entry |

## Architectural Pieces (from `tutorial.json`)

- **Multi-Discipline Style Taxonomy**: index.html and app.js organize design movements and formats with era metadata and concise descriptions grouped by discipline (graphic, web/UI, product, architecture, interior, typography, fashion, motion, game/illustration, landscape/urban, and experience/service).
- **Picker, Randomizer, Undo Stack & Searchable Gallery**: The explorer provides a live style picker, prev/next stepping, random selection, undo history, auto-fit scaling, searchable discipline-filtered gallery, and keyboard shortcuts (arrows, R, Z, A, E, F, Esc).
- **Visual Preview & Auto-Fit Framing**: Each selected style renders into an adaptive preview stage with auto-fit geometry so varied formats — from poster proportions to architectural sheets and UI frames — remain legible inside desktop and mobile viewports.
- **Per-Style SKILL.md & Bulk ZIP Export**: Users can download an individual SKILL.md spec for any style or export a complete ZIP archive of all specs, while AI agents can call listStyles, exportSkillMd, and selectStyle via CarnSiAI / WebMCP.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, Sticky headers/bars; rendering surface: Inline `<svg>`.
- **Typography**: `var(--d-font-body)`, `var(--d-font-head)`, `var(--d-font-mono)`.
- **Responsive Breakpoints**: `(max-width: 640px)`.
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

Load order in `apps/general-design/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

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

- **Browser APIs**: BroadcastChannel/postMessage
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
