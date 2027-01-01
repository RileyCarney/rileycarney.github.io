---
name: carnsi-app-browser
description: >-
  Develop, style, and extend the Browser app (apps/browser/) in carn.si. Client-side Browser application under apps/browser/. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Browser` (`apps/browser/`)

Client-side web application under `apps/browser/`.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/browser/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/browser/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/browser/app.js` | Primary application controller & DOM wiring |
| `apps/browser/browser-core.js` | Pure-JS domain engine, parser, or logic module |

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-fg`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: Semantic HTML DOM.
- **Typography**: `var(--br-font)`, `var(--br-font-ui)`.
- **Responsive Breakpoints**: `(max-width: 640px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#br-tabs`, `#br-new-tab-btn`, `#br-back-btn`, `#br-forward-btn`, `#br-reload-btn`, `#br-home-btn`, `#br-omnibox-form`, `#br-sec-badge`, `#br-url-input`, `#br-bookmark-btn`, `#br-go-btn`, `#br-open-ext-link`, `#br-history-btn`, `#br-bookmarks-bar`, `#br-embed-banner`, `#br-embed-msg`, `#br-banner-ext-link`.

### Key CSS Custom Properties

- `--br-bg: var(--d-bg, #0d1117)`
- `--br-surface: var(--d-surface, #161b22)`
- `--br-surface2: var(--d-surface2, #1f2630)`
- `--br-text: var(--d-text, #e6edf3)`
- `--br-muted: var(--d-muted, #8b949e)`
- `--br-border: var(--d-border, #30363d)`
- `--br-accent: var(--d-accent, #2f81f7)`
- `--br-accent-fg: var(--d-accent-fg, #ffffff)`
- `--br-ok: #2da44e`
- `--br-warn: #d29922`
- `--br-danger: #d1242f`
- `--br-radius: var(--d-radius, 0px)`
- `--br-border-w: var(--d-border-w, 2px)`
- `--br-font: var(--d-font-mono, ui-monospace, SFMono-Regular, Menlo, Mona`

## Script Load Order & System Integrations

Load order in `apps/browser/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `browser-core.js`
6. `app.js`
7. `../../js/loader.js`
8. `../app-telemetry.js`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Standard DOM / Browser APIs
- **Storage Keys / Persistence**: `carnsi_browser_bookmarks_v1`, `carnsi_browser_engine_v1`, `carnsi_browser_history_v1`

### OpenAPI / WebMCP Endpoints

- Uses standard Hub AI / API key contract (`openapi.json`) or standalone UI.

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/test/browser.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
