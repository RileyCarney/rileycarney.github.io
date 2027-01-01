---
name: carnsi-app-rc-typing
description: >-
  Develop, style, and extend the rc-typing app (apps/rc-typing/) in carn.si. Client-side typing practice app with performance tracking, encrypted vaults, and cryptographic certificates, hosted at `https://carn.si/apps/rc-typing/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `rc-typing` (`apps/rc-typing/`)

Typist (apps/rc-typing/) is a client-side typing practice application with real-time WPM and accuracy metrics across prose, code, and symbol-heavy passages, historical performance tracking, password-protected encrypted document vaults, and verifiable cryptographic .json completion/performance certificates. All processing, storage, and cryptography run locally with zero backend required.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/rc-typing/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/rc-typing/assets/styles.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/rc-typing/assets/app.js` | Primary application controller & DOM wiring |
| `apps/rc-typing/assets/corpus-code.js` | Bundled static dataset, scenarios, or templates |
| `apps/rc-typing/assets/corpus-conversational.js` | Bundled static dataset, scenarios, or templates |
| `apps/rc-typing/assets/corpus-formal.js` | Bundled static dataset, scenarios, or templates |
| `apps/rc-typing/assets/corpus-prose.js` | Bundled static dataset, scenarios, or templates |
| `apps/rc-typing/assets/corpus-reading.js` | Bundled static dataset, scenarios, or templates |
| `apps/rc-typing/assets/corpus-technical.js` | Bundled static dataset, scenarios, or templates |
| `apps/rc-typing/assets/crypto.js` | Pure-JS domain engine, parser, or logic module |
| `apps/rc-typing/assets/engine.js` | Pure-JS domain engine, parser, or logic module |
| `apps/rc-typing/llms.txt` | AI-readable capability overview for agents |
| `apps/rc-typing/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/rc-typing/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/rc-typing/sitemap.xml` | App sitemap entry |

## Architectural Pieces (from `tutorial.json`)

- **Keystroke Engine & WPM / Accuracy Telemetry**: index.html and assets/ run the real-time keystroke comparison loop across varied text categories (including code and symbols), tracking gross/net WPM, character-level accuracy, error streaks, and session timing locally.
- **Historical Results & Protected Persistence**: Session results and practice history persist locally through window.RCSecureStore, keeping personal stats isolated per signed-in user and honoring VAULT_LOCKED semantics when vault-only storage is locked.
- **Password-Protected Encrypted Document Vaults**: Typist lets users save and encrypt documents locally inside password-protected vaults using client-side browser cryptography so private drafts and practice texts remain unreadable without the passphrase.
- **Cryptographic .json Certificates & Verification**: Typist issues downloadable cryptographic .json completion/performance certificates and verifies them locally (also exposed via CarnSiAI read actions getStats and verifyCertificate), detecting even single-byte tampering.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, `color-mix()` dynamic tinting, `prefers-reduced-motion` support, Sticky headers/bars; rendering surface: Inline `<svg>`.
- **Typography**: `'Times New Roman', Times, serif`, `var(--font-hand)`, `var(--font-mono)`, `var(--font-pixel)`.
- **Responsive Breakpoints**: `(forced-colors: active)`, `(max-width: 1200px)`, `(max-width: 480px)`, `(max-width: 760px)`, `(prefers-reduced-motion: no-preference)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#pencil-stroke`, `#file-explorer-sidebar`, `#new-folder-input`, `#create-folder-btn`, `#export-files-zip-btn`, `#lock-vault-btn`, `#files-explorer-tree`, `#category-dropdown`, `#category-dropdown-btn`, `#category-dropdown-label`, `#category-dropdown-panel`, `#category-search-input`, `#category-dropdown-list`, `#category-dropdown-empty`, `#new-test-wrap`, `#new-passage-btn`, `#tab-test`.

### Key CSS Custom Properties

- `--bg-desk: var(--d-bg, #d6cdbc)`
- `--bg-primary: var(--d-surface, #fbf7ec)`
- `--bg-secondary: var(--d-surface2, rgba(244, 237, 221, 0.78))`
- `--bg-card: var(--d-surface, rgba(255, 253, 246, 0.74))`
- `--accent: var(--d-accent, #26221d)`
- `--accent-hover: var(--d-accent2, #14120f)`
- `--accent-ink: var(--d-accent-ink, #ffffff)`
- `--accent-rgb: 38, 34, 29`
- `--text-main: var(--d-text, #221f1a)`
- `--text-muted: var(--d-muted, #5c554b)`
- `--border: var(--d-border, #3c362e)`
- `--border-soft: color-mix(in srgb, var(--border) 34%, transparent)`
- `--rule-blue: color-mix(in srgb, var(--accent) 22%, transparent)`
- `--margin-red: rgba(208, 82, 92, 0.48)`

## Script Load Order & System Integrations

Load order in `apps/rc-typing/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `../../js/loader.js`
6. `./assets/corpus-prose.js`
7. `../system/crypto/argon2id-wasm.js`
8. `../system/crypto/argon2id.js`
9. `./assets/crypto.js`
10. `./assets/engine.js`
11. `./assets/app.js`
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

- **Browser APIs**: Web Workers, BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/rc-typing/getStats (typingGetStats)`
- `POST /api/v1/apps/rc-typing/verifyCertificate (typingVerifyCertificate)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/test/security-policy.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
