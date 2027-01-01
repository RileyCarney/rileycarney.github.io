---
name: carnsi-app-solitaire
description: >-
  Develop, style, and extend the Solitaire app (apps/solitaire/) in carn.si. Classic client-side Klondike Solitaire game with drag-and-drop cards, Draw 1/3 modes, undo, and mobile-friendly controls, hosted at `https://carn.si/apps/solitaire/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Solitaire` (`apps/solitaire/`)

Solitaire (apps/solitaire/) is a standalone, zero-dependency Klondike Solitaire game built with semantic HTML, CSS, and modular vanilla JavaScript. It models the 7 tableau piles, 4 foundations, stock, and waste with unified Pointer Events drag-and-drop, Draw 1/3 modes, auto-move, undo history, move/timer tracking, and localStorage persistence.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/solitaire/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/solitaire/assets/styles.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/solitaire/assets/js/deck.js` | Pure-JS domain engine, parser, or logic module |
| `apps/solitaire/assets/js/game.js` | Pure-JS domain engine, parser, or logic module |
| `apps/solitaire/assets/js/input.js` | Rendering, canvas, input, or interactive UI module |
| `apps/solitaire/assets/js/main.js` | Primary application controller & DOM wiring |
| `apps/solitaire/assets/js/render.js` | Rendering, canvas, input, or interactive UI module |
| `apps/solitaire/assets/js/storage.js` | Pure-JS domain engine, parser, or logic module |
| `apps/solitaire/llms.txt` | AI-readable capability overview for agents |
| `apps/solitaire/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/solitaire/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/solitaire/sitemap.xml` | App sitemap entry |
| `apps/solitaire/test/game.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Pure Klondike Rules & Deck Engine**: assets/js/deck.js and assets/js/game.js implement card creation, Fisher-Yates shuffling, Draw 1 / Draw 3 stock recycling, legal tableau/foundation move validation, win detection, and undo snapshots with zero DOM dependencies (verified by test/game.test.js).
- **Unified Pointer Events Drag-and-Drop**: assets/js/input.js uses the W3C Pointer Events API (pointerdown, pointermove, pointerup) to unify mouse, touch, and pen interactions for single cards and face-up runs, plus tap/click and keyboard auto-move shortcuts.
- **Responsive Card Layout & Renderer**: assets/js/render.js, assets/styles.css, and index.html render crisp stacked cards, suit iconography, flip/move transitions, and responsive sizing down to 320px mobile viewports.
- **Local Persistence & Hub AI Actions**: assets/js/storage.js saves and restores active games, timers, move counters, and Draw 1/3 preferences in localStorage, while assets/js/main.js coordinates lifecycle events and CarnSiAI exposes getGameState and newGame.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, `color-mix()` dynamic tinting, `prefers-reduced-motion` support; rendering surface: Inline `<svg>`.
- **Typography**: `var(--font-body)`, `var(--font-heading)`, `var(--font-mono)`.
- **Responsive Breakpoints**: `(max-width: 390px)`, `(max-width: 520px)`, `(prefers-reduced-motion: reduce)`.
- **Key DOM Landmarks / IDs**: `#stat-moves`, `#stat-timer`, `#btn-undo`, `#btn-new-game`, `#btn-settings`, `#board`, `#stock-pile`, `#waste-pile`, `#sr-status`, `#anim-layer`, `#drag-layer`, `#settings-modal`, `#settings-heading`, `#btn-settings-close`, `#draw-mode-label`, `#btn-draw-1`, `#btn-draw-3`, `#win-modal`.

### Key CSS Custom Properties

- `--bg: var(--d-bg, #0a0a0a)`
- `--surface: var(--d-surface, #151515)`
- `--surface-hover: var(--d-surface2, #1f1f1f)`
- `--text: var(--d-text, #f5f5f5)`
- `--text-muted: var(--d-muted, #9e9e9e)`
- `--accent: var(--d-accent, #c251ec)`
- `--accent-2: var(--d-accent2, #7a31c4)`
- `--accent-ink: var(--d-accent-ink, #ffffff)`
- `--border: var(--d-border, #3a3a3a)`
- `--border-subtle: var(--d-surface2, #242424)`
- `--radius: var(--d-radius, 0px)`
- `--border-w: var(--d-border-w, 1px)`
- `--shadow: var(--d-shadow, none)`
- `--card-bg: #faf9f6`

## Script Load Order & System Integrations

Load order in `apps/solitaire/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `../../js/loader.js`
6. `./assets/js/deck.js`
7. `./assets/js/game.js`
8. `./assets/js/storage.js`
9. `./assets/js/render.js`
10. `./assets/js/input.js`
11. `./assets/js/main.js`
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

- **Browser APIs**: BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/solitaire/getGameState (solitaireGetState)`
- `POST /api/v1/apps/solitaire/newGame (solitaireNewGame)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/solitaire/test/game.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
