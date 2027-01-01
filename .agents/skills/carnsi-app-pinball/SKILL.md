---
name: carnsi-app-pinball
description: >-
  Develop, style, and extend the Pinball app (apps/pinball/) in carn.si. Retro arcade pinball with a Space Cadet-style angled table, side panel, missions, synthesized audio, and three selectable tables, hosted at `https://carn.si/apps/pinball/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Pinball` (`apps/pinball/`)

Pinball (apps/pinball/) is a zero-dependency retro arcade HTML5 Canvas pinball game featuring a 120 Hz fixed-timestep custom 2D physics engine, three selectable tables (Cosmic Cadet, Wild West Saloon, Haunted Manor), procedural WebAudio synthesizers, bevelled Space Cadet-inspired side panel chrome, responsive keyboard/multi-touch input, and per-table localStorage high scores.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/pinball/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/pinball/assets/styles.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/pinball/assets/js/audio.js` | Pure-JS domain engine, parser, or logic module |
| `apps/pinball/assets/js/config.js` | Pure-JS domain engine, parser, or logic module |
| `apps/pinball/assets/js/game.js` | Pure-JS domain engine, parser, or logic module |
| `apps/pinball/assets/js/input.js` | Rendering, canvas, input, or interactive UI module |
| `apps/pinball/assets/js/main.js` | Primary application controller & DOM wiring |
| `apps/pinball/assets/js/physics.js` | Pure-JS domain engine, parser, or logic module |
| `apps/pinball/assets/js/render.js` | Rendering, canvas, input, or interactive UI module |
| `apps/pinball/assets/js/tables/cosmic.js` | Pinball table definition & geometry |
| `apps/pinball/assets/js/tables/index.js` | Pinball table definition & geometry |
| `apps/pinball/assets/js/tables/manor.js` | Pinball table definition & geometry |
| `apps/pinball/assets/js/tables/saloon.js` | Pinball table definition & geometry |
| `apps/pinball/assets/js/ui.js` | Rendering, canvas, input, or interactive UI module |
| `apps/pinball/llms.txt` | AI-readable capability overview for agents |
| `apps/pinball/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/pinball/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/pinball/sitemap.xml` | App sitemap entry |
| `apps/pinball/test/physics.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/pinball/test/tables.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Fixed-Timestep 120 Hz Physics & Anti-Tunnelling Substeps**: assets/js/physics.js simulates gravity, wall reflections, rotating flippers, slingshots, bumpers, drop targets, one-way gates, rollovers, kickers, nudge, and tilt using a fixed 120 Hz accumulator with substep collision sweeps to prevent fast balls from passing through flippers.
- **Data-Driven Multi-Table Architecture**: assets/js/tables/ defines three complete tables (Cosmic Cadet, Wild West Saloon, Haunted Manor) with distinct geometry, bumpers, missions, kickers, crypt locks, 3-ball multiball, and themes loaded uniformly by game.js and render.js.
- **Procedural WebAudio Synthesizer & Side Panel UI**: assets/js/audio.js, assets/js/render.js, and assets/js/ui.js synthesize table-specific bumper pings, flipper clacks, and fanfare sounds directly via WebAudio oscillators/envelopes (zero external MP3s), paired with a glowing VT323 score display and 3-line mission ticker.
- **Input Handling, State Persistence & Hub AI Actions**: assets/js/input.js, assets/js/config.js, and assets/js/main.js unify keyboard and multi-touch flipper/plunger/nudge controls, honor prefers-reduced-motion, persist mute/table/high scores in localStorage, and expose getState / selectTable via CarnSiAI.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, `color-mix()` dynamic tinting, `prefers-reduced-motion` support; rendering surface: HTML5 `<canvas>`.
- **Typography**: `'JetBrains Mono', monospace`, `'VT323', monospace`, `var(--d-font-body, 'Space Grotesk', system-ui, -apple-system, sans-serif)`, `var(--d-font-head, var(--d-font-body, 'Space Grotesk', sans-serif))`.
- **Responsive Breakpoints**: `(hover: none)`, `(max-width: 700px)`, `(prefers-reduced-motion: reduce)`.
- **Key DOM Landmarks / IDs**: `#bar-table-name`, `#btn-mute`, `#btn-pause`, `#btn-new-game`, `#pinball-canvas`, `#attract-overlay`, `#attract-heading`, `#table-selector`, `#btn-start`, `#pause-overlay`, `#pause-heading`, `#btn-resume`, `#btn-pause-title`, `#gameover-overlay`, `#gameover-table-label`, `#gameover-heading`, `#gameover-score`, `#gameover-high`.

### Key CSS Custom Properties

- `--bg-cabinet: var(--d-bg, #050509)`
- `--bg-top: var(--d-surface, #10121e)`
- `--panel-bevel-hi: color-mix(in srgb, var(--d-border, #b5b7be) 85%, #ffffff 15%`
- `--panel-bevel-mid: var(--d-border, #737680)`
- `--panel-bevel-lo: color-mix(in srgb, var(--d-border, #2e3038) 65%, var(--d-bg,`
- `--panel-screen: #05060c`
- `--dmd-blue: #9cb4ff`
- `--dmd-glow: rgba(108, 138, 255, 0.55)`
- `--dmd-accent: #ffdf73`
- `--dmd-danger: #ff6b6b`
- `--dmd-good: #6dff9b`
- `--text-main: var(--d-text, #eef0f7)`
- `--text-dim: var(--d-muted, #9aa0b4)`
- `--accent: var(--d-accent, #7f8dff)`

## Script Load Order & System Integrations

Load order in `apps/pinball/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `../../js/loader.js`
6. `./assets/js/main.js`
7. `../app-telemetry.js`
8. `../system/ai/api-keys.js?v=1`
9. `../system/ai/api-keys-ui.js?v=1`
10. `../system/ai/ai-bridge.js?v=1`
11. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: WebAudio, Canvas2D, BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/pinball/getState (pinballGetState)`
- `POST /api/v1/apps/pinball/selectTable (pinballSelectTable)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/pinball/test/physics.test.js apps/pinball/test/tables.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
