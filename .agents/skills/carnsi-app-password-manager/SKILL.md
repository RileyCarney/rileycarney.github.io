---
name: carnsi-app-password-manager
description: >-
  Develop, style, and extend the Password Manager app (apps/password-manager/) in carn.si. Client-side encrypted password manager with notes and groups, hosted at `https://carn.si/apps/password-manager/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Password Manager` (`apps/password-manager/`)

Password Manager (apps/password-manager/) is a zero-backend encrypted vault storing passwords, notes, and groups locally using the repository's shared Vault v4 cryptography (ML-KEM-768 + Argon2id (128 MiB, t=3, p=1, 32-byte salt) + HKDF-SHA256 + AES-256-GCM). Under strict connect-src 'none', plaintext secrets never touch disk or storage — only ciphertext envelopes are persisted, and unwrapped key material is zeroed on lock, pagehide, and unload.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/password-manager/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/password-manager/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/password-manager/app.js` | Primary application controller & DOM wiring |
| `apps/password-manager/engine.js` | Pure-JS domain engine, parser, or logic module |
| `apps/password-manager/llms.txt` | AI-readable capability overview for agents |
| `apps/password-manager/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/password-manager/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/password-manager/sitemap.xml` | App sitemap entry |
| `apps/password-manager/test/password-manager.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Hybrid Post-Quantum Vault v4 Key Schedule**: engine.js wraps RCVaultCore v4 (apps/system/crypto/vault-core.js), combining a memory-hard Argon2id KDF (128 MiB, t=3, p=1, 32-byte salt) with post-quantum ML-KEM-768, HKDF-SHA256 key derivation, and AES-256-GCM authenticated encryption.
- **Ciphertext-Only Storage & Memory Zeroing Lifecycle**: engine.js and app.js persist only ciphertext envelopes (rcpw_v1_vault and rcpw_v1_data), bridge per-user encryption via storage-bridge.js when signed in, and zero unwrapped key buffers in memory on lock, pagehide, and unload.
- **CSPRNG Generator, Groups & Instant Search**: app.js implements a crypto.getRandomValues CSPRNG password generator, masked credential display with show/hide and clipboard copy, group CRUD (deleting a group moves items safely to Ungrouped), and instant case-insensitive client-side search across decrypted entries.
- **Redacted AI Metadata Boundary**: Password Manager enforces protected: true in CarnSiAI / WebMCP (apps/password-manager/openapi.json), exposing only metadata-safe read actions (getVaultStatus, listGroups, listEntries) that never expose plaintext passwords or notes to AI agents.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: Semantic HTML DOM.
- **Typography**: `var(--d-font-body, system-ui, sans-serif)`, `var(--d-font-head, inherit)`, `var(--d-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)`.
- **Responsive Breakpoints**: `(max-width: 820px)`.
- **Key DOM Landmarks / IDs**: `#vault-status-badge`, `#btn-export-backup`, `#btn-import-backup`, `#input-import-backup`, `#btn-new-entry`, `#btn-lock-vault`, `#main-content`, `#alert-banner`, `#alert-banner-text`, `#alert-banner-close`, `#vault-gate`, `#gate-title`, `#gate-subtitle`, `#vault-create-form`, `#create-passphrase`, `#create-passphrase-confirm`, `#btn-create-submit`, `#vault-unlock-form`.

## Script Load Order & System Integrations

Load order in `apps/password-manager/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/theme-sync.js?v=1`
2. `../system/no-zoom.js?v=1`
3. `../system/tooltips.js?v=1`
4. `../system/auth/storage-bridge.js`
5. `../system/crypto/rccrypto.js`
6. `../system/crypto/mlkem.js`
7. `../system/crypto/mlkem512.js`
8. `../system/crypto/argon2id-wasm.js`
9. `../system/crypto/argon2id.js`
10. `../system/crypto/vault-core.js`
11. `engine.js`
12. `app.js`
13. `../app-telemetry.js`
14. `../system/ai/api-keys.js?v=1`
15. `../system/ai/api-keys-ui.js?v=1`
16. `../system/ai/ai-bridge.js?v=1`
17. `../system/ai/app-adapters.js?v=1`
18. `../system/dialog.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `vault-core.js` / `mlkem` / `argon2id` (Post-quantum vault crypto)
- `dialog.js` (Themed modal dialogs)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Standard DOM / Browser APIs
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/password-manager/getVaultStatus (passwordManagerGetVaultStatus)`
- `GET /api/v1/apps/password-manager/listGroups (passwordManagerListGroups)`
- `GET /api/v1/apps/password-manager/listEntries (passwordManagerListEntries)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/password-manager/test/password-manager.test.js apps/test/auth-encryption.test.js apps/test/argon2id.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
