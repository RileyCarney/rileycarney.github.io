---
name: carnsi-app-agent-context-studio
description: >-
  Develop, style, and extend the Agent Context Studio app (apps/agent-context-studio/) in carn.si. 100% client-side authoring, linting, prompt-injection scanning, WebMCP testing, and read-only repo-auditing workbench for `AGENTS.md`, `SKILL.md`, `llms.txt`, MCP JSON Schemas, and WebMCP... Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Agent Context Studio` (`apps/agent-context-studio/`)

Agent Context Studio (apps/agent-context-studio/) is a 100% client-side authoring, linting, prompt-injection scanning, WebMCP testing, and read-only repository-auditing workbench for AGENTS.md, SKILL.md, llms.txt, MCP JSON Schemas, and WebMCP declarations. Every module uses UMD exports with zero uploads, keeping drafts either in memory or inside window.RCSecureStore.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/agent-context-studio/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/agent-context-studio/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/agent-context-studio/app.js` | Primary application controller & DOM wiring |
| `apps/agent-context-studio/builtin-ai-adapter.js` | Adapter / bridge layer for AI or engine integration |
| `apps/agent-context-studio/exporters.js` | Import/export and file serialization module |
| `apps/agent-context-studio/frontmatter-parse.js` | Pure-JS domain engine, parser, or logic module |
| `apps/agent-context-studio/repo-scanner.js` | Pure-JS domain engine, parser, or logic module |
| `apps/agent-context-studio/schema-lint.js` | Pure-JS domain engine, parser, or logic module |
| `apps/agent-context-studio/templates.js` | Bundled static dataset, scenarios, or templates |
| `apps/agent-context-studio/token-estimate.js` | Pure-JS domain engine, parser, or logic module |
| `apps/agent-context-studio/webmcp-sim.js` | Pure-JS domain engine, parser, or logic module |
| `apps/agent-context-studio/llms.txt` | AI-readable capability overview for agents |
| `apps/agent-context-studio/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/agent-context-studio/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/agent-context-studio/sitemap.xml` | App sitemap entry |
| `apps/agent-context-studio/test/app-contract.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/agent-context-studio/test/builtin-ai.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/agent-context-studio/test/exporters.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/agent-context-studio/test/frontmatter.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/agent-context-studio/test/repo-scanner.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/agent-context-studio/test/schema-lint.test.js` | Node test suite / test fixture (`node --test`) |
| `apps/agent-context-studio/test/webmcp-sim.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Split-Pane Editor & YAML Frontmatter Parser**: index.html, app.js, and frontmatter-parse.js provide a split-pane editor with undo history, strict safe YAML frontmatter parsing/serialization, and safe DOM-only Markdown preview (textContent, never raw HTML).
- **Deterministic Schema Linter & Token-Budget Estimator**: schema-lint.js and token-estimate.js validate SKILL.md, AGENTS.md, llms.txt, and MCP/WebMCP JSON Schemas using ReDoS-guarded validators, offer one-click auto-fixes, and estimate token budgets by section.
- **Prompt-Injection & Hygiene Scanner**: The security pass inside schema-lint.js scans drafts for invisible zero-width or bidirectional Unicode characters, hidden HTML comment overrides, secret exfiltration language, unsafe URL schemes, and dangerous shell commands.
- **WebMCP Tool Playground & Mock Agent Simulator**: webmcp-sim.js and templates.js detect browser WebMCP capabilities, bridge live document.modelContext.registerTool calls, execute schema-validated mock agent invocations, and export imperative JS or declarative HTML snippets.
- **Read-Only Repo Auditor, Built-in AI & ZIP Exporter**: repo-scanner.js, builtin-ai-adapter.js, and exporters.js inspect local folders read-only (showDirectoryPicker with webkitdirectory/drag-drop fallback), optionally invoke Chrome Built-in AI with deterministic fallbacks, and build pure-JS STORE ZIP bundles.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: Inline `<svg>`.
- **Typography**: `var(--d-font-body, system-ui, sans-serif)`, `var(--d-font-head, inherit)`, `var(--d-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)`.
- **Responsive Breakpoints**: `(max-width: 820px)`.
- **Key DOM Landmarks / IDs**: `#storage-usage-text`, `#main-content`, `#alert-banner`, `#alert-banner-text`, `#alert-banner-close`, `#studio-heading`, `#tab-editor`, `#tab-webmcp`, `#tab-count-tools`, `#tab-repo`, `#studio-modal-backdrop`, `#studio-modal-window`, `#studio-modal-title`, `#btn-modal-close`, `#panel-editor`, `#draft-select`, `#btn-new-draft`, `#btn-rename-draft`.

## Script Load Order & System Integrations

Load order in `apps/agent-context-studio/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `frontmatter-parse.js`
6. `token-estimate.js`
7. `schema-lint.js`
8. `templates.js`
9. `webmcp-sim.js`
10. `repo-scanner.js`
11. `exporters.js`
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
- `dialog.js` (Themed modal dialogs)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: WebMCP/modelContext
- **Storage Keys / Persistence**: `rc_agent_studio_v1`

### OpenAPI / WebMCP Endpoints

- `POST /api/v1/apps/agent-context-studio/lintDocument (agentContextLintDocument)`
- `POST /api/v1/apps/agent-context-studio/simulateWebMcpTool (agentContextSimulateWebMcp)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/agent-context-studio/test/app-contract.test.js apps/agent-context-studio/test/builtin-ai.test.js apps/agent-context-studio/test/exporters.test.js apps/agent-context-studio/test/frontmatter.test.js apps/agent-context-studio/test/repo-scanner.test.js apps/agent-context-studio/test/schema-lint.test.js apps/agent-context-studio/test/webmcp-sim.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
