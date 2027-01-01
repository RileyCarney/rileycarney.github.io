---
name: carnsi-app-icon-design
description: >-
  Develop, style, and extend the Icon UI Design — 200 Icon Design Styles Explorer app (apps/icon-design/) in carn.si. Single-file explorer of 200 distinct icon design styles across 20 categories and 16 interactive subjects/topics, with live SVG rendering, Desktop & Mobile app showcases, and per-style SKILL.md... Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Icon UI Design — 200 Icon Design Styles Explorer` (`apps/icon-design/`)

Icon Design Styles Explorer (apps/icon-design/) is a self-contained single-file explorer of 200 distinct icon design styles across 20 categories and 16 interactive vector subjects (Camera, Rocket, Leaf, Shield, Terminal, and more). Every style applies live multi-layer SVG treatments across optical size scales, Desktop and Mobile app contexts, a real-time 7-token palette editor, standalone .svg download, and SKILL.md export.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/icon-design/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/icon-design/index.html` (`<style>`) | Embedded stylesheet (43,227 bytes) defining layout & style tokens |
| `apps/icon-design/app.js` | Primary application controller & DOM wiring |
| `apps/icon-design/llms.txt` | AI-readable capability overview for agents |
| `apps/icon-design/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/icon-design/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/icon-design/sitemap.xml` | App sitemap entry |

## Architectural Pieces (from `tutorial.json`)

- **200-Style × 16-Subject Compositional Matrix**: index.html and app.js decouple 200 visual treatments (20 categories × 10 styles: flat, hairline, glassmorphism, claymorphism, pixel art, halftone, neon glow, blueprint, and more) from 16 geometric vector subjects so every combination renders live without storing 3,200 static SVGs.
- **Optical Size Scale & Wireframe Inspector**: The preview stage displays each icon simultaneously at 64px, 48px, 32px, 24px, and 16px alongside a wireframe comparison view so designers can catch detail collapse or muddy contrast at small taskbar and mobile sizes.
- **Desktop & Mobile Context Showcases + 7-Token Palette Editor**: Live showcase frames place icons inside Desktop App (1280px) and Mobile App (390px) contexts with a Both | Desktop | Mobile toggle, wired to a 7-token color palette editor that updates CSS variables and re-renders active SVGs in real time.
- **Standalone SVG, SKILL.md & 200-Spec ZIP Export**: Users can download standalone .svg files, copy or export per-style SKILL.md specifications, or download 200-icon-designs-skills.zip, while AI agents can call listStyles, exportSkillMd, and selectStyle via CarnSiAI.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-bg`, `--d-border`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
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

Load order in `apps/icon-design/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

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
