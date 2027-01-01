---
name: carnsi-app-to-do-list
description: >-
  Develop, style, and extend the To do app (apps/to-do-list/) in carn.si. Simple client-side scrollable to-do list with folder organization and optional password-protected encryption, hosted at `https://carn.si/apps/to-do-list/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `To do` (`apps/to-do-list/`)

To do (apps/to-do-list/) is a standalone, zero-backend scrollable task manager with nested folder organization, drag-and-drop sorting, .zip Markdown export, and optional post-quantum encryption (ML-KEM-512 + Argon2id (64 MiB, t=3, p=1) + AES-256-GCM) with automatic Vault v1/v2 → v3 migration.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/to-do-list/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/to-do-list/assets/styles.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/to-do-list/assets/app.js` | Primary application controller & DOM wiring |
| `apps/to-do-list/assets/engine.js` | Pure-JS domain engine, parser, or logic module |
| `apps/to-do-list/llms.txt` | AI-readable capability overview for agents |
| `apps/to-do-list/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/to-do-list/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/to-do-list/sitemap.xml` | App sitemap entry |
| `apps/to-do-list/tests/mlkem512.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Scrollable Task Engine & CRUD State**: assets/engine.js and assets/app.js manage task creation (+), completion toggling (right-aligned checkmarks), bulk/item deletion (trash icon), and clean state updates with zero external backend dependencies.
- **Hierarchical Folder Explorer & Drag-and-Drop**: The built-in File Explorer supports / (Root), nested folders, drag-and-drop task/folder organization, and path navigation so tasks scale cleanly from quick checklists to structured projects.
- **Optional Post-Quantum Encryption & Vault Migration**: assets/mlkem512.js and assets/crypto.js implement optional password-protected encryption combining NIST FIPS 203 ML-KEM-512, Argon2id (64 MiB, t=3, p=1), and AES-256-GCM, automatically migrating older Vault v1/v2 formats to v3.
- **Markdown .zip Export & Hub AI Action Gate**: Users can export tasks and nested folders as a .zip archive of Markdown files, while CarnSiAI / WebMCP exposes listTasks (read) and createTask (write, requires confirm: true), returning VAULT_LOCKED when encryption is active and locked.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: Flexbox; rendering surface: Inline `<svg>`.
- **Typography**: `var(--font-body)`, `var(--font-heading)`, `var(--font-mono)`, `var(--font-mono) !important`.
- **Responsive Breakpoints**: `(max-width: 1120px)`, `(max-width: 420px)`, `(max-width: 760px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#mobile-lock-actions`, `#todo-board-header`, `#active-folder-heading`, `#todo-board`, `#add-todo-form`, `#new-todo-input`, `#add-todo-btn`, `#toggle-folder-form-btn`, `#lock-vault-btn`, `#hotkeys-btn`, `#download-menu-wrap`, `#download-menu-btn`, `#download-menu`, `#trash-todos-btn`, `#todo-meta-row`, `#todo-counts`, `#todo-search-wrap`.

### Key CSS Custom Properties

- `--bg: var(--d-bg, #0a0a0a)`
- `--surface: var(--d-surface, #151515)`
- `--surface-hover: var(--d-surface2, #1d1d1d)`
- `--text: var(--d-text, #f5f5f5)`
- `--text-muted: var(--d-muted, #9e9e9e)`
- `--accent: var(--d-accent, #c251ec)`
- `--accent-2: var(--d-accent2, #7a31c4)`
- `--accent-ink: var(--d-accent-ink, #ffffff)`
- `--border: var(--d-border, #3a3a3a)`
- `--border-subtle: var(--d-surface2, #262626)`
- `--radius: var(--d-radius, 0px)`
- `--border-w: var(--d-border-w, 1px)`
- `--shadow: var(--d-shadow, none)`
- `--error: #e5484d`

## Script Load Order & System Integrations

Load order in `apps/to-do-list/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `../../js/loader.js`
6. `../system/crypto/rccrypto.js`
7. `../system/crypto/mlkem.js`
8. `../system/crypto/mlkem512.js`
9. `../system/crypto/argon2id-wasm.js`
10. `../system/crypto/argon2id.js`
11. `../system/crypto/vault-core.js`
12. `./assets/engine.js`
13. `./assets/app.js`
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
- `vault-core.js` / `mlkem` / `argon2id` (Post-quantum vault crypto)
- `dialog.js` (Themed modal dialogs)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/to-do-list/listTasks (todoListTasks)`
- `POST /api/v1/apps/to-do-list/createTask (todoCreateTask)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/to-do-list/tests/mlkem512.test.js apps/test/auth-encryption.test.js apps/test/argon2id.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
