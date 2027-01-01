---
name: carnsi-app-npc-studio
description: >-
  Develop, style, and extend the NPC Studio app (apps/npc-studio/) in carn.si. NPC Studio is a client-side, no-code visual editor for Custom NPCs on carn.si. Built in apps/npc-studio/app.js and studio-engine.js with zero innerHTML and zero eval, it combines a 24x24 pixel... Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `NPC Studio` (`apps/npc-studio/`)

NPC Studio is a client-side, no-code visual editor for Custom NPCs on carn.si. Built in apps/npc-studio/app.js and studio-engine.js with zero innerHTML and zero eval, it combines a 24x24 pixel sprite editor, multi-frame animation timeline with onion skinning and per-frame offsets, a Rules/Blocks behaviour compiler with minimal derived permissions, a sandboxed ES5 Test Console driven by RCRiNpcRuntime, and a raw ES5 script editor with live linting and IndexedDB/draft persistence.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/npc-studio/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/npc-studio/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/npc-studio/app.js` | Primary application controller & DOM wiring |
| `apps/npc-studio/studio-engine.js` | Pure-JS domain engine, parser, or logic module |
| `apps/npc-studio/llms.txt` | AI-readable capability overview for agents |
| `apps/npc-studio/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/npc-studio/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |

## Architectural Pieces (from `tutorial.json`)

- **Custom NPC Roster & Creation Toolbar**: The left sidebar lists every saved custom NPC so you can switch between companions, create a blank NPC with New, import existing JSON definitions, preview directly on the desktop, export JSON or standalone .js scripts, and save changes back to your browser storage.
- **Pixel Sprite Canvas, Tools & Mirroring**: The pixel canvas renders the active animation frame on a crisp integer-scaled grid. Draw with Pencil, Eraser, Fill, Line, Rect, or Eyedropper, toggle Mirror X for symmetrical characters, and flip or shift the entire frame cleanly without blurring pixels.
- **Indexed Color Palette & Swatches**: Every NPC sprite uses a compact indexed palette mapping single character keys (like 'b' or 'r') to hex colors. Clicking a swatch selects the active brush color, and the color picker adds new unique palette entries directly into the sprite definition.
- **Frame Animations, Onion Skin & Offsets**: Switch to the Animations tab to organize custom-named sequences like idle, wave, or dance. Adjust playback FPS (1–24), toggle looping and onion skinning, reorder or duplicate frames in the strip, and nudge per-frame dx/dy offsets for bouncy motion.
- **No-Code Rules, Blocks & Derived Permissions**: Build reactive NPC behaviours using WHEN / IF / THEN rules or switch to Blocks View to read them visually. The compiler automatically derives the minimal permission set (like apps:read or npcs:message) needed for your rules and generates deterministic ES5 code.
- **Sandboxed Test Console & Step Budget**: The Test Console runs your NPC inside the isolated RCRiNpcRuntime stage with simulated clicks, Calendar open/close/reminder events, buddy messages, and clock ticks. Live command logs, error output, and a 20,000-step budget confirm your script finishes safely.
- **Generated & Custom ES5 Script Editor**: The Code tab displays the exact ES5 JavaScript compiled from your rules. Detach with Edit Raw JS to hand-write custom logic, insert ready-made snippets, check explicit script permission flags, and watch real-time syntax linting from the zero-dependency interpreter.
- **NPC Properties Inspector & Behavior Flags**: The right-hand Inspector controls the selected NPC's identity and desktop presence: Name, unique ID, Role, Description, sprite grid dimensions with Resize Sprite, display Scale, an Enabled toggle, and individual behavior feature flags.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (Uses `--d-*` tokens via `theme-sync.js`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: HTML5 `<canvas>`.
- **Typography**: `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`, `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`.
- **Responsive Breakpoints**: `(max-width: 900px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#ns-new-btn`, `#ns-import-json-btn`, `#ns-import-json-input`, `#ns-undo-btn`, `#ns-redo-btn`, `#ns-preview-desktop-btn`, `#ns-export-json-btn`, `#ns-export-js-btn`, `#ns-save-btn`, `#ns-status`, `#ns-delete-npc-btn`, `#ns-npc-list`, `#ns-tab-sprite`, `#ns-tab-animations`, `#ns-tab-behaviour`, `#ns-tab-test`, `#ns-tab-code`.

### Key CSS Custom Properties

- `--ns-bg: var(--bg, #0d1117)`
- `--ns-surface: var(--surface, #161b22)`
- `--ns-surface2: var(--surface2, #21262d)`
- `--ns-border: var(--border, #30363d)`
- `--ns-text: var(--text, #e6edf3)`
- `--ns-muted: var(--muted, #8b949e)`
- `--ns-accent: var(--accent, #58a6ff)`
- `--ns-danger: #f85149`
- `--ns-ok: #3fb950`

## Script Load Order & System Integrations

Load order in `apps/npc-studio/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `../system/mascot/ri-custom-npcs.js?v=2`
6. `../system/mascot/npc-script/interpreter.js?v=1`
7. `../system/mascot/npc-script/npc-script-worker.js?v=1`
8. `../system/mascot/ri-npc-runtime.js?v=1`
9. `../system/mascot/ri-app-client.js?v=2`
10. `../system/ai/ai-bridge.js`
11. `../system/ai/app-adapters.js`
12. `studio-engine.js`
13. `app.js`
14. `../../js/loader.js`
15. `../app-telemetry.js`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `ri-app-client.js` (Ri Mascot bridge)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Canvas2D, BroadcastChannel/postMessage
- **Storage Keys / Persistence**: `carnsi_npc_studio_drafts_v1`, `npc_broadcast`, `npc_near`, `npc_send`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/npc-studio/list_npcs (npcStudioListNpcs)`
- `GET /api/v1/apps/npc-studio/get_npc (npcStudioGetNpc)`
- `POST /api/v1/apps/npc-studio/create_npc (npcStudioCreateNpc)`
- `POST /api/v1/apps/npc-studio/set_animation (npcStudioSetAnimation)`
- `POST /api/v1/apps/npc-studio/set_script (npcStudioSetScript)`
- `POST /api/v1/apps/npc-studio/run_test (npcStudioRunTest)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/test/npc-studio.test.js apps/test/npc-script-interpreter.test.js apps/test/ri-custom-npcs.test.js apps/test/ri-npc-runtime.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
