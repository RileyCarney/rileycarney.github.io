---
name: carnsi-app-ai-connect
description: >-
  Develop, style, and extend the Connect.AI — carn.si app (apps/ai-connect/) in carn.si. Client-side Connect.AI — carn.si application under apps/ai-connect/. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Connect.AI — carn.si` (`apps/ai-connect/`)

Client-side web application under `apps/ai-connect/`.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/ai-connect/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/ai-connect/ai-connect.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/ai-connect/ai-connect.js` | Primary application controller & DOM wiring |
| `apps/ai-connect/llms.txt` | AI-readable capability overview for agents |
| `apps/ai-connect/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |

## Core Capabilities

- Encrypted per-provider API key storage (`RCSecureStore`)
- Live Organization Settings (IAM) & group policy override enforcement
- Dual conversation logging (per-profile user-deletable log + central admin-only hash-chained org log with monthly encrypted zip archives)
- Browser-only tools: virtual `/data/` filesystem, unlocked encrypted drives, File System Access API picker grants, embedded shell, and hub app calls via `CarnSiHubAI`

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: Flexbox, `color-mix()` dynamic tinting; rendering surface: Inline `<svg>`.
- **Typography**: `var(--d-font-body)`, `var(--d-font-head)`, `var(--d-font-mono)`.
- **Responsive Breakpoints**: `(max-width: 720px)`.
- **Key DOM Landmarks / IDs**: `#aic-app`, `#aic-provider-select`, `#aic-model-select`, `#aic-new-conv-btn`, `#aic-export-conv-btn`, `#aic-delete-all-btn`, `#aic-refresh-models-btn`, `#aic-keys-btn`, `#aic-or-settings-btn`, `#aic-gh-settings-btn`, `#aic-prefs-btn`, `#aic-kill-btn`, `#aic-audit-banner`, `#aic-conv-list`, `#aic-messages`, `#aic-status-text`, `#aic-usage-btn`, `#aic-composer`.

### Key CSS Custom Properties

- `--d-bg: #ffffff`
- `--d-surface: #ffffff`
- `--d-surface2: #f0f0f0`
- `--d-text: #000000`
- `--d-muted: #555555`
- `--d-accent: #0000ee`
- `--d-accent-ink: #ffffff`
- `--d-accent2: #800080`
- `--d-border: #808080`
- `--d-border-w: 1px`
- `--d-font-head: 'EB Garamond', 'Georgia', serif`
- `--d-font-body: 'EB Garamond', 'Georgia', serif`
- `--d-font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Conso`
- `--d-radius: 0px`

## Script Load Order & System Integrations

Load order in `apps/ai-connect/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js`
4. `../system/tooltips.js`
5. `../system/crypto/rccrypto.js`
6. `../system/ai/connectors/provider-base.js`
7. `../system/ai/connectors/providers/gemini.js`
8. `../system/ai/connectors/providers/anthropic.js`
9. `../system/ai/connectors/providers/openai.js`
10. `../system/ai/connectors/providers/openrouter.js`
11. `../system/ai/connectors/providers/github-copilot.js`
12. `../system/ai/connectors/connector-registry.js`
13. `../system/ai/connectors/policy.js`
14. `../system/ai/connectors/key-vault.js`
15. `../system/ai/connectors/conversation-log.js`
16. `../system/ai/connectors/tools/fs-virtual.js`
17. `../system/ai/connectors/tools/fs-drive.js`
18. `../system/ai/connectors/tools/fs-picker.js`
19. `../system/ai/connectors/tools/shell.js`
20. `../system/ai/connectors/tools/hub.js`
21. `../system/ai/connectors/tools/github.js`
22. `../system/ai/connectors/tool-host.js`
23. `../system/ai/connectors/chat-session.js`
24. `../system/ai/ai-bridge.js`
25. `../system/ai/app-adapters.js`
26. `ai-connect.js`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)

- **Browser APIs**: WebMCP/modelContext
- **Storage Keys / Persistence**: `carnsi_ai_connect_list_providers`, `carnsi_ai_connect_send_message`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/ai-connect/list_providers (aiConnectListProviders)`
- `POST /api/v1/apps/ai-connect/send_message (aiConnectSendMessage)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/test/ai-connectors.test.js apps/test/ai-key-vault.test.js apps/test/ai-policy.test.js apps/test/ai-tools.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
