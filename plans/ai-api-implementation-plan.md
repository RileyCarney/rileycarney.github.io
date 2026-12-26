# Implementation Plan: AI-Ready App Metadata, Client API Bridge, API Key Interfaces & OpenAPI 3.1.0 Docs for `carn.si`

## 1. Goals & Architectural Constraints

`carn.si` (`rileycarney.github.io`) is a **100% static, client-side GitHub Pages site** (semantic HTML, CSS, vanilla JS IIFE/UMD, zero runtime dependencies, zero backend). Making it effortless for AI agents (crawlers, tool-calling LLMs, MCP clients, and in-browser / WebMCP agents) to discover and operate every app requires respecting the repository's existing invariants:

- **Strict CSP on every HTML file**: Enforced by [security-policy.test.js](file:///Users/rileycarney/rileycarney.github.io/apps/test/security-policy.test.js) — no inline executable `<script>`, no external scripts without SRI, no `allow-popups` in `AppLoader.SANDBOX_ATTR`.
- **Storage & Auth Classification**: Enforced by [inventory.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/auth/inventory.js) and [protected-apps.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/auth/protected-apps.js). Protected apps must never bypass `RCSecureStore` or user vault passphrases.
- **Reuse Existing Bridges**: Build on top of [ri-bridge.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/mascot/ri-bridge.js), [ri-app-client.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/mascot/ri-app-client.js), and the WebMCP feature-detection pattern in [webmcp-sim.js](file:///Users/rileycarney/rileycarney.github.io/apps/agent-context-studio/webmcp-sim.js).
- **Logged-in API Key Management**: When signed in via `RCSession`, users can generate, inspect, copy, revoke, and delete scoped API keys directly inside both the Hub Manager (`API Keys` tab) and each app's `"AI / API"` drawer. Plaintext secrets are shown only once; only SHA-256 hashes are persisted in encrypted `RCSecureStore` (`carnsi_ai_api_keys_v1`).

---

## 2. Three-Layer Architecture

### Layer A — Static AI Discovery & Information (Every App + Site Root)
1. **Standardized `llms.txt` in all 19 apps**:
   - Create the missing `apps/calendar/llms.txt`.
   - Upgrade all 18 existing `apps/<slug>/llms.txt` files (plus root [llms.txt](file:///Users/rileycarney/rileycarney.github.io/llms.txt) and [apps/llms.txt](file:///Users/rileycarney/rileycarney.github.io/apps/llms.txt)) to include a uniform `## AI API & Capabilities`, `## Deep-Link Parameters`, `## Auth & Privacy`, and `## OpenAPI` section.
   - Generate a concatenated `/llms-full.txt` at the repo root so single-fetch LLM agents can ingest the entire site in one request.
2. **HTML Head Metadata in every `index.html`**:
   - Backfill missing `<meta name="description">` and `<meta name="app-tags">` (currently absent in `calendar`, `dashboard-design`, `general-design`, `rc-travel`, `rc-typing`, and several others).
   - Add machine-discovery `<link>` tags to all 19 apps, [index.html](file:///Users/rileycarney/rileycarney.github.io/index.html), and [apps/index.html](file:///Users/rileycarney/rileycarney.github.io/apps/index.html):
     ```html
     <link rel="alternate" type="text/plain" href="llms.txt" title="LLM Context" />
     <link rel="describedby" type="application/openapi+json" href="/openapi.json" title="OpenAPI 3.1 Specification" />
     ```
   - Add `<script type="application/ld+json">` (`WebApplication` schema) in each app's `<head>` (non-executable MIME type; compatible with `script-src 'self'`).
3. **Static OpenAPI 3.1.0 & AI Manifest Files**:
   - `/openapi.json` — Master OpenAPI 3.1.0 document covering the Hub, API Key management, + all 19 apps.
   - `/apps/<slug>/openapi.json` — Per-app sliced OpenAPI 3.1.0 document (generated from `/openapi.json` by `apps/system/ai/build-specs.js` so they never drift).
   - `/.well-known/ai-manifest.json` — Compact index pointing to `/llms.txt`, `/llms-full.txt`, `/openapi.json`, and all 19 app capabilities.

### Layer B — Unified Client-Side API Runtime & API Key Interfaces (`apps/system/ai/`)
Zero-dependency UMD modules under `apps/system/ai/`:

1. **`apps/system/ai/api-keys.js`** (`window.CarnSiApiKeys`):
   - Encrypted per-user storage under `carnsi_ai_api_keys_v1` (registered in `protected-apps.js` under slug `'ai'`).
   - Key format: `carnsi_live_<43-char-base64url>` (32 cryptographically random bytes).
   - Persists only metadata + SHA-256 hex digest (`id`, `label`, `prefix`, `hash`, `scopes`, `permissions`, `createdAt`, `lastUsedAt`, `revokedAt`).
   - Operations: `isLoggedIn()`, `getCurrentUser()`, `createKey({ label, scopes, permissions })`, `listKeys()`, `revokeKey(id)`, `deleteKey(id)`, `verifyKey(rawKey, { slug, readOnly })`, `buildUsageSnippet({ rawKey, slug, origin })`.

2. **`apps/system/ai/api-keys-ui.js` + `apps/system/ai/ai-ui.css`** (`window.CarnSiApiKeysUI`):
   - Strictly CSP-safe DOM rendering (`document.createElement` + `textContent` only; zero `innerHTML`).
   - `renderPanel(container, opts)`: renders inside Hub Manager's `API Keys` tab and inside in-app drawers. Shows sign-in notice when logged out; full create/reveal-once/copy/revoke/delete interface when logged in. Subscribes to `carnsi:auth-changed`.
   - `mountFloatingTrigger({ slug, title })`: unobtrusive bottom-right `"AI / API"` button + modal drawer inside any app, displaying registered actions, links to `llms.txt` / `openapi.json`, and the scoped API key panel.

3. **`apps/system/ai/ai-bridge.js`** (`window.CarnSiAI`):
   - `registerApp({ slug, title, version, protected, ephemeral, actions })`
   - `describe()`, `listActions()`, `getOpenAPIUrl()`, `openApiKeyUI()`
   - `call(action, params, opts)` — validates `params` against JSON Schema, verifies optional `opts.apiKey`, enforces `AUTH_REQUIRED` and `CONFIRMATION_REQUIRED`, executes handler, returns standard envelope:
     ```json
     { "ok": true, "app": "calendar", "action": "listEvents", "data": {}, "meta": { "durationMs": 4, "transport": "client-bridge" } }
     ```
     or on error:
     ```json
     { "ok": false, "app": "calendar", "action": "createEvent", "error": { "code": "AUTH_REQUIRED", "message": "Sign in to access protected app data." } }
     ```
   - Automatically registers WebMCP tools (`carnsi_<slug>_<action>`) when `document.modelContext.registerTool` or `navigator.modelContext.registerTool` exists.
   - Automatically relays actions into `window.RiApp.register(...)`.
   - Handles same-origin `postMessage` RPC (`carnsi:ai-call` → `carnsi:ai-result`).
   - Parses safe read-only URL query parameters on load (never executes mutating actions from URLs).

4. **`apps/system/ai/hub-ai.js`** (`window.CarnSiHubAI`, loaded by [apps/index.html](file:///Users/rileycarney/rileycarney.github.io/apps/index.html)):
   - `registerShell(impl)`, `handleAppReady(slug, info)`, `handleAppResult(msg)`, `listApps()`, `openApp(slug)`, `closeApp(slug)`, `focusApp(slug)`, `call(slug, action, params, opts)` (auto-opens app if needed, waits up to 4 s for `carnsi:ai-ready`), `getOpenAPI()`.
   - Registers hub-level WebMCP tools (`carnsi_hub_list_apps`, `carnsi_hub_open_app`, `carnsi_hub_call_app`).

5. **`apps/system/ai/build-specs.js`**:
   - Zero-dependency Node script that validates `/openapi.json`, slices per-app `apps/<slug>/openapi.json` files, and generates `/llms-full.txt`.

6. **`apps/system/ai/docs.html`** (Phase 3):
   - Zero-CDN, CSP-compliant viewer rendering `/openapi.json` with "Try in Browser" buttons that invoke `window.CarnSiHubAI.call(...)` directly.

### Layer C — Security, Auth & Privacy Guardrails
- **Auth enforcement**: Protected apps (`to-do-list`, `calendar`, `rc-typing`, `rc-travel`, `amazon-returns`, `paint`, `agent-context-studio`, `local-sql-bench`) check `RCSession` / `RCSecureStore` before returning user data; return `401 AUTH_REQUIRED` when signed out/locked.
- **API Key enforcement**: API key generation, listing, revocation, and deletion strictly require an authenticated session (`RCSession.isAuthenticated()`). Keys are scoped (`*` or specific app slugs) and permissioned (`read` default, optional `write`), stored only as SHA-256 hashes inside encrypted user storage.
- **Vault isolation**: `to-do-list` and `rc-typing` vaults return `423 VAULT_LOCKED` unless the user has explicitly unlocked them in the UI. Passphrases are never accepted or returned via AI APIs.
- **Write confirmation**: Any mutating action (`readOnly: false`) requires `{ confirm: true }` or interactive confirmation when triggered via WebMCP/external bridge.
- **Ephemeral guarantees**: `c2pa-verifier`, `passkey-lab`, `har-analyzer`, and `local-media-studio` never persist inputs; `ai-bridge.js` never logs payloads to `localStorage` or `console`.

---

## 3. Per-App API Surface (All 19 Apps + Hub + Auth)

| App Slug | Auth | Read Actions | Write / Interactive Actions |
|---|---|---|---|
| **auth** (API Keys) | Protected | `listKeys` | `createKey`, `revokeKey`, `deleteKey` |
| **hub** (`/apps/`) | Public | `listApps`, `getAppInfo`, `getOpenAPI` | `openApp`, `closeApp`, `focusApp`, `callApp` |
| **agent-context-studio** | Protected | `getWorkspace`, `lintDocument`, `scanInjection`, `estimateTokens`, `listTemplates` | `loadTemplate`, `simulateWebMcpTool`, `exportBundle` |
| **amazon-returns** | Protected | `listReturns`, `getReturn`, `exportJson` | `addReturn`, `updateReturnStatus`, `importJson` |
| **c2pa-verifier** | Public (ephemeral) | `getCapabilities`, `getLastReport`, `inspectPayload` | `sanitizeMedia`, `exportReport`, `clearSession` |
| **calendar** | Protected | `listEvents`, `nextEvent`, `getCurrentDate` | `gotoDate`, `gotoToday`, `createEvent`, `deleteEvent` |
| **dashboard-design** | Public | `listStyles`, `getStyle`, `exportSkillMd` | `selectStyle` |
| **general-design** | Public | `listStyles`, `getStyle`, `exportSkillMd` | `selectStyle` |
| **har-analyzer** | Public (ephemeral) | `getSummary`, `getIssues`, `getRedactionRules` | `analyzeHar`, `sanitizeHar`, `exportSummary`, `clearSession` |
| **icon-design** | Public | `listStyles`, `listSubjects`, `getStyle`, `exportSkillMd`, `exportSvg` | `selectStyle`, `selectSubject` |
| **local-media-studio** | Public (ephemeral) | `probeCapabilities`, `getTimelineState` | `setTrimRange`, `addRedactionRegion`, `clearScratch` |
| **local-sql-bench** | Protected | `listTables`, `describeTable`, `profileColumn`, `listSnippets` | `ingestData`, `runQuery`, `exportResults`, `saveSnippet` |
| **nugget** | Public | `listNuggets`, `getNugget`, `getStats` | `focusNugget`, `markSeen` |
| **paint** | Protected | `getCanvasInfo`, `listLayers`, `exportImage` | `createCanvas`, `addLayer`, `drawShape`, `clearCanvas` |
| **passkey-lab** | Public (ephemeral) | `decodeJwt`, `verifyJwt`, `decodeSaml`, `decodeWebAuthn` | `clearSession` |
| **pinball** | Public | `getState`, `listTables`, `getHighScores` | `selectTable`, `startGame`, `pauseGame` |
| **rc-travel** | Protected | `listPlaces`, `listTrips`, `getMapLayers`, `exportJson` | `addPlace`, `updatePlace` |
| **rc-typing** | Protected | `listCorpus`, `getStats`, `getHistory`, `verifyCertificate` | `startSession`, `selectPassage` |
| **solitaire** | Public | `getGameState`, `getStats`, `getValidMoves` | `newGame`, `setDrawMode`, `undoMove`, `autoMove` |
| **to-do-list** | Protected | `listFolders`, `listTasks`, `exportMarkdown` | `createTask`, `toggleTask`, `deleteTask`, `createFolder` |
| **website-design** | Public | `listStyles`, `listArchetypes`, `getStyle`, `exportSkillMd` | `selectStyle` |

---

## 4. OpenAPI 3.1.0 Specification

> **Transport Note**: Static `GET` paths under `/llms.txt`, `/llms-full.txt`, `/openapi.json`, `/.well-known/ai-manifest.json`, and `/apps/{slug}/llms.txt` are served directly over HTTPS by GitHub Pages. Paths under `/api/v1/...` model the **client-side RPC & WebMCP contract** (`x-transport: "client-bridge"`), invoked in-browser via `window.CarnSiAI.call(action, params, { apiKey })`, `window.CarnSiHubAI.call(slug, action, params, { apiKey })`, `postMessage({ type: "carnsi:ai-call", ... })`, or WebMCP (`carnsi_<slug>_<action>`).

```yaml
openapi: 3.1.0
info:
  title: carn.si AI & Client-Side Applications API
  version: 1.0.0
  summary: Machine-readable discovery, scoped API key management, and client-side tool/RPC API for carn.si and all 19 browser applications.
  description: |
    Unified OpenAPI 3.1.0 specification for carn.si (Riley Carney's static GitHub Pages site).
    - **Static Discovery Endpoints** (`GET /llms.txt`, `GET /openapi.json`, `GET /apps/{slug}/llms.txt`) are served over HTTPS.
    - **Client-Side App Actions** (`/api/v1/apps/{slug}/{action}`) execute 100% locally in the browser via
      `window.CarnSiAI.call(action, params, opts)`, `window.CarnSiHubAI.call(slug, action, params, opts)`, same-origin
      `postMessage`, or WebMCP (`document.modelContext.registerTool` / `navigator.modelContext.registerTool`).
    - **API Keys** (`/api/v1/auth/api-keys`) let logged-in users create scoped, revocable bearer keys (`carnsi_live_...`) stored as SHA-256 hashes inside encrypted `RCSecureStore`.
    - Protected apps enforce `RCSecureStore` authentication and never expose locked vault passphrases.
  contact:
    name: Riley Carney
    url: https://carn.si/portfolio/
  license:
    name: Repository License
    url: https://github.com/RileyCarney/rileycarney.github.io/blob/main/LICENSE

servers:
  - url: https://carn.si
    description: Production static site (GitHub Pages) + in-browser client bridge

tags:
  - name: Discovery
    description: Static HTTPS endpoints for LLM context, manifests, and OpenAPI specs.
  - name: Auth
    description: Logged-in user API key creation, listing, revocation, and deletion.
  - name: Hub
    description: APPS.EXE desktop hub window management and cross-app RPC dispatch.
  - name: agent-context-studio
    description: Authoring, linting, prompt-injection scanning, token budgeting, and WebMCP simulator.
  - name: amazon-returns
    description: Local IndexedDB Amazon return item and order tracker.
  - name: c2pa-verifier
    description: Ephemeral client-side C2PA Content Credentials verifier and metadata sanitizer.
  - name: calendar
    description: Client-side calendar with shared event storage and Travel Planner integration.
  - name: design-explorers
    description: Dashboard Design (100), Website Design (100), General Design, and Icon Design (200) SKILL.md explorers.
  - name: har-analyzer
    description: Ephemeral HTTP Archive (.har) analyzer, issue detector, and redactor.
  - name: local-media-studio
    description: Ephemeral WebCodecs/WebGPU media trimmer, PII redactor, and converter.
  - name: local-sql-bench
    description: Zero-upload pure-JS SQL analytics and data profiling workbench.
  - name: nugget
    description: Bite-sized CS/engineering knowledge nuggets and wiki reader.
  - name: paint
    description: Layered client-side paint and image editor.
  - name: passkey-lab
    description: Ephemeral WebAuthn/Passkey, JWT/JWK, and SAML/OIDC debugger.
  - name: pinball
    description: Retro 3-table pinball game.
  - name: rc-travel
    description: Offline US, Canada, and Mexico travel planner with bundled maps.
  - name: rc-typing
    description: Typing practice app with WPM history, encrypted vaults, and signed certificates.
  - name: solitaire
    description: Classic Klondike Solitaire (Draw 1/3, undo, auto-move).
  - name: to-do-list
    description: Folder-organized to-do list with optional post-quantum ML-KEM-512 vault encryption.

paths:
  /llms.txt:
    get:
      tags: [Discovery]
      operationId: getRootLlmsTxt
      summary: Get site-wide LLM overview
      responses:
        "200":
          description: Markdown LLM context for carn.si
          content:
            text/plain:
              schema: { type: string }

  /llms-full.txt:
    get:
      tags: [Discovery]
      operationId: getFullLlmsTxt
      summary: Get concatenated LLM context for the entire site and all apps
      responses:
        "200":
          description: Full concatenated Markdown LLM context
          content:
            text/plain:
              schema: { type: string }

  /openapi.json:
    get:
      tags: [Discovery]
      operationId: getOpenApiSpec
      summary: Get master OpenAPI 3.1.0 specification
      responses:
        "200":
          description: OpenAPI 3.1.0 JSON document
          content:
            application/openapi+json:
              schema: { type: object }

  /.well-known/ai-manifest.json:
    get:
      tags: [Discovery]
      operationId: getAiManifest
      summary: Get compact AI discovery manifest indexing specs and apps
      responses:
        "200":
          description: AI discovery manifest JSON
          content:
            application/json:
              schema: { type: object }

  /apps/{slug}/llms.txt:
    get:
      tags: [Discovery]
      operationId: getAppLlmsTxt
      summary: Get LLM context and API guide for a specific app
      parameters:
        - name: slug
          in: path
          required: true
          schema: { $ref: "#/components/schemas/AppSlug" }
      responses:
        "200":
          description: App-specific Markdown LLM context
          content:
            text/plain:
              schema: { type: string }

  /apps/{slug}/openapi.json:
    get:
      tags: [Discovery]
      operationId: getAppOpenApiSpec
      summary: Get sliced OpenAPI 3.1.0 specification for a single app
      parameters:
        - name: slug
          in: path
          required: true
          schema: { $ref: "#/components/schemas/AppSlug" }
      responses:
        "200":
          description: App-scoped OpenAPI 3.1.0 JSON document
          content:
            application/openapi+json:
              schema: { type: object }

  /api/v1/auth/api-keys:
    get:
      tags: [Auth]
      operationId: listApiKeys
      summary: List API key metadata records for the signed-in user (never exposes hashes or secrets)
      x-transport: client-bridge
      x-requires-auth: true
      x-read-only: true
      responses:
        "200":
          description: List of API key records
          content:
            application/json:
              schema:
                allOf:
                  - $ref: "#/components/schemas/ApiEnvelope"
                  - type: object
                    properties:
                      data:
                        type: array
                        items: { $ref: "#/components/schemas/ApiKeyRecord" }
        "401":
          $ref: "#/components/responses/AuthRequired"
    post:
      tags: [Auth]
      operationId: createApiKey
      summary: Generate a new scoped API key for the signed-in user (plaintext secret returned once)
      x-transport: client-bridge
      x-requires-auth: true
      x-read-only: false
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [label]
              properties:
                label: { type: string, minLength: 1, maxLength: 80 }
                scopes:
                  type: array
                  items: { type: string }
                  default: ["*"]
                permissions:
                  type: array
                  items: { type: string, enum: [read, write] }
                  default: [read]
      responses:
        "201":
          description: Created key metadata and one-time rawKey
          content:
            application/json:
              schema:
                allOf:
                  - $ref: "#/components/schemas/ApiEnvelope"
                  - type: object
                    properties:
                      data:
                        type: object
                        required: [record, rawKey]
                        properties:
                          record: { $ref: "#/components/schemas/ApiKeyRecord" }
                          rawKey: { type: string }
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/auth/api-keys/{keyId}/revoke:
    post:
      tags: [Auth]
      operationId: revokeApiKey
      summary: Revoke an API key by ID
      x-transport: client-bridge
      x-requires-auth: true
      x-read-only: false
      parameters:
        - name: keyId
          in: path
          required: true
          schema: { type: string }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/auth/api-keys/{keyId}:
    delete:
      tags: [Auth]
      operationId: deleteApiKey
      summary: Permanently delete an API key record by ID
      x-transport: client-bridge
      x-requires-auth: true
      x-read-only: false
      parameters:
        - name: keyId
          in: path
          required: true
          schema: { type: string }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/hub/apps:
    get:
      tags: [Hub]
      operationId: hubListApps
      summary: List all discovered and installed apps
      x-transport: client-bridge
      x-webmcp-tool: carnsi_hub_list_apps
      x-read-only: true
      responses:
        "200":
          description: App catalog
          content:
            application/json:
              schema:
                allOf:
                  - $ref: "#/components/schemas/ApiEnvelope"
                  - type: object
                    properties:
                      data:
                        type: array
                        items: { $ref: "#/components/schemas/AppMetadata" }

  /api/v1/hub/apps/{slug}/open:
    post:
      tags: [Hub]
      operationId: hubOpenApp
      summary: Open or focus an app window inside APPS.EXE
      x-transport: client-bridge
      x-webmcp-tool: carnsi_hub_open_app
      x-read-only: false
      security:
        - {}
        - CarnSiApiKey: []
      parameters:
        - name: slug
          in: path
          required: true
          schema: { $ref: "#/components/schemas/AppSlug" }
      requestBody:
        required: false
        content:
          application/json:
            schema:
              type: object
              properties:
                query: { type: object, additionalProperties: { type: string } }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/hub/apps/{slug}/call:
    post:
      tags: [Hub]
      operationId: hubCallApp
      summary: Dispatch an action to an app via the Hub postMessage bridge
      x-transport: client-bridge
      x-webmcp-tool: carnsi_hub_call_app
      x-read-only: false
      security:
        - {}
        - CarnSiApiKey: []
      parameters:
        - name: slug
          in: path
          required: true
          schema: { $ref: "#/components/schemas/AppSlug" }
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [action]
              properties:
                action: { type: string }
                params: { type: object, additionalProperties: true }
                apiKey: { type: string }
                autoOpen: { type: boolean, default: true }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"
        "408":
          $ref: "#/components/responses/BridgeTimeout"

  /api/v1/apps/agent-context-studio/lintDocument:
    post:
      tags: [agent-context-studio]
      operationId: agentContextLintDocument
      summary: Lint AGENTS.md, SKILL.md, llms.txt, or MCP JSON Schema and scan for prompt injection
      x-transport: client-bridge
      x-webmcp-tool: carnsi_agent_context_studio_lint_document
      x-read-only: true
      security: [{}, { CarnSiApiKey: [] }]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [kind, content]
              properties:
                kind: { type: string, enum: [agents-md, skill-md, llms-txt, mcp-schema] }
                content: { type: string }
                includeTokenEstimate: { type: boolean, default: true }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/agent-context-studio/simulateWebMcpTool:
    post:
      tags: [agent-context-studio]
      operationId: agentContextSimulateWebMcp
      summary: Validate and simulate a WebMCP tool call against a schema
      x-transport: client-bridge
      x-webmcp-tool: carnsi_agent_context_studio_simulate_webmcp
      x-read-only: true
      security: [{}, { CarnSiApiKey: [] }]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [toolName, inputSchema, args]
              properties:
                toolName: { type: string }
                preset: { type: string, enum: [search-docs, todo-list, status-check, calculator, custom] }
                inputSchema: { type: object }
                args: { type: object }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/amazon-returns/listReturns:
    get:
      tags: [amazon-returns]
      operationId: amazonReturnsList
      summary: List tracked Amazon return items (excludes raw QR image blobs by default)
      x-transport: client-bridge
      x-webmcp-tool: carnsi_amazon_returns_list_returns
      x-requires-auth: true
      x-read-only: true
      security: [{ CarnSiApiKey: [] }]
      parameters:
        - name: status
          in: query
          schema: { type: string, enum: [pending, dropped-off, refunded, all], default: all }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/apps/amazon-returns/addReturn:
    post:
      tags: [amazon-returns]
      operationId: amazonReturnsAdd
      summary: Add a new Amazon return item
      x-transport: client-bridge
      x-webmcp-tool: carnsi_amazon_returns_add_return
      x-requires-auth: true
      x-read-only: false
      security: [{ CarnSiApiKey: [] }]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [title, returnType]
              properties:
                title: { type: string }
                orderId: { type: string }
                returnType: { type: string }
                labelRequired: { type: boolean, default: false }
                dueDate: { type: string, format: date }
                notes: { type: string }
                confirm: { type: boolean }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/apps/c2pa-verifier/inspectPayload:
    post:
      tags: [c2pa-verifier]
      operationId: c2paInspectPayload
      summary: Verify C2PA JUMBF/COSE manifests and extract EXIF/XMP/GPS metadata from a base64 media payload
      x-transport: client-bridge
      x-webmcp-tool: carnsi_c2pa_verifier_inspect_payload
      x-read-only: true
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [filename, mimeType, base64Data]
              properties:
                filename: { type: string }
                mimeType: { type: string, enum: [image/jpeg, image/png, image/webp, video/mp4, video/quicktime] }
                base64Data: { type: string, format: byte }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/c2pa-verifier/sanitizeMedia:
    post:
      tags: [c2pa-verifier]
      operationId: c2paSanitizeMedia
      summary: Losslessly strip EXIF/XMP/GPS/C2PA metadata segments from a media file
      x-transport: client-bridge
      x-webmcp-tool: carnsi_c2pa_verifier_sanitize_media
      x-read-only: false
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [filename, mimeType, base64Data]
              properties:
                filename: { type: string }
                mimeType: { type: string }
                base64Data: { type: string, format: byte }
                stripC2pa: { type: boolean, default: true }
                stripExif: { type: boolean, default: true }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/calendar/listEvents:
    get:
      tags: [calendar]
      operationId: calendarListEvents
      summary: List calendar events for a specific date or range
      x-transport: client-bridge
      x-webmcp-tool: carnsi_calendar_list_events
      x-ri-action: calendar.listEvents
      x-requires-auth: true
      x-read-only: true
      security: [{ CarnSiApiKey: [] }]
      parameters:
        - name: date
          in: query
          schema: { type: string, format: date }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/apps/calendar/createEvent:
    post:
      tags: [calendar]
      operationId: calendarCreateEvent
      summary: Create a calendar event
      x-transport: client-bridge
      x-webmcp-tool: carnsi_calendar_create_event
      x-requires-auth: true
      x-read-only: false
      security: [{ CarnSiApiKey: [] }]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [date, title]
              properties:
                date: { type: string, format: date }
                title: { type: string }
                startTime: { type: string }
                endTime: { type: string }
                allDay: { type: boolean, default: false }
                location: { type: string }
                confirm: { type: boolean }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/apps/calendar/gotoDate:
    post:
      tags: [calendar]
      operationId: calendarGotoDate
      summary: Navigate the Calendar UI to a specific date
      x-transport: client-bridge
      x-webmcp-tool: carnsi_calendar_goto_date
      x-ri-action: calendar.goto
      x-read-only: true
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [date]
              properties:
                date: { type: string, format: date }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/{designApp}/listStyles:
    get:
      tags: [design-explorers]
      operationId: designListStyles
      summary: List available design styles/philosophies with IDs, categories, and tags
      x-transport: client-bridge
      x-webmcp-tool: carnsi_design_list_styles
      x-read-only: true
      parameters:
        - name: designApp
          in: path
          required: true
          schema:
            type: string
            enum: [dashboard-design, website-design, general-design, icon-design]
        - name: category
          in: query
          schema: { type: string }
        - name: query
          in: query
          schema: { type: string }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/{designApp}/exportSkillMd:
    get:
      tags: [design-explorers]
      operationId: designExportSkillMd
      summary: Export the complete SKILL.md specification for a design style so an AI agent can reproduce it
      x-transport: client-bridge
      x-webmcp-tool: carnsi_design_export_skill_md
      x-read-only: true
      parameters:
        - name: designApp
          in: path
          required: true
          schema:
            type: string
            enum: [dashboard-design, website-design, general-design, icon-design]
        - name: styleId
          in: query
          required: true
          schema: { type: string }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/{designApp}/selectStyle:
    post:
      tags: [design-explorers]
      operationId: designSelectStyle
      summary: Switch the live preview in the explorer to a specific style (and optional subject for icon-design)
      x-transport: client-bridge
      x-webmcp-tool: carnsi_design_select_style
      x-read-only: true
      parameters:
        - name: designApp
          in: path
          required: true
          schema:
            type: string
            enum: [dashboard-design, website-design, general-design, icon-design]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [styleId]
              properties:
                styleId: { type: string }
                subject: { type: string }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/har-analyzer/analyzeHar:
    post:
      tags: [har-analyzer]
      operationId: harAnalyze
      summary: Parse a .har JSON payload and return status distributions, slow requests, top hosts, and detected issues
      x-transport: client-bridge
      x-webmcp-tool: carnsi_har_analyzer_analyze_har
      x-read-only: true
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [har]
              properties:
                har: { type: object }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/har-analyzer/sanitizeHar:
    post:
      tags: [har-analyzer]
      operationId: harSanitize
      summary: Redact tokens, cookies, Authorization headers, and PII from a .har payload
      x-transport: client-bridge
      x-webmcp-tool: carnsi_har_analyzer_sanitize_har
      x-read-only: true
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [har]
              properties:
                har: { type: object }
                rules:
                  type: object
                  properties:
                    redactCookies: { type: boolean, default: true }
                    redactAuthHeaders: { type: boolean, default: true }
                    redactQueryTokens: { type: boolean, default: true }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/local-media-studio/probeCapabilities:
    get:
      tags: [local-media-studio]
      operationId: mediaProbeCapabilities
      summary: Report browser support for WebCodecs, WebGPU, Canvas 2D fallback, and OPFS
      x-transport: client-bridge
      x-webmcp-tool: carnsi_local_media_studio_probe_capabilities
      x-read-only: true
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/local-media-studio/addRedactionRegion:
    post:
      tags: [local-media-studio]
      operationId: mediaAddRedactionRegion
      summary: Add a timed PII redaction box (solid-black, pixelate, or blur) to the active media timeline
      x-transport: client-bridge
      x-webmcp-tool: carnsi_local_media_studio_add_redaction_region
      x-read-only: false
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [x, y, width, height, startSec, endSec, mode]
              properties:
                x: { type: number, minimum: 0, maximum: 1 }
                y: { type: number, minimum: 0, maximum: 1 }
                width: { type: number, minimum: 0, maximum: 1 }
                height: { type: number, minimum: 0, maximum: 1 }
                startSec: { type: number, minimum: 0 }
                endSec: { type: number, minimum: 0 }
                mode: { type: string, enum: [solid-black, pixelate, blur] }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/local-sql-bench/listTables:
    get:
      tags: [local-sql-bench]
      operationId: sqlBenchListTables
      summary: List loaded in-memory/OPFS tables with row counts and column schemas
      x-transport: client-bridge
      x-webmcp-tool: carnsi_local_sql_bench_list_tables
      x-requires-auth: true
      x-read-only: true
      security: [{ CarnSiApiKey: [] }]
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/apps/local-sql-bench/runQuery:
    post:
      tags: [local-sql-bench]
      operationId: sqlBenchRunQuery
      summary: Execute a read-only SQL query in the pure-JS SQL Worker and return rows + profiling metrics
      x-transport: client-bridge
      x-webmcp-tool: carnsi_local_sql_bench_run_query
      x-requires-auth: true
      x-read-only: true
      security: [{ CarnSiApiKey: [] }]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [sql]
              properties:
                sql: { type: string }
                maxRows: { type: integer, minimum: 1, maximum: 5000, default: 200 }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/apps/nugget/listNuggets:
    get:
      tags: [nugget]
      operationId: nuggetList
      summary: List CS/engineering knowledge nuggets with optional category/search filter
      x-transport: client-bridge
      x-webmcp-tool: carnsi_nugget_list_nuggets
      x-read-only: true
      parameters:
        - name: category
          in: query
          schema: { type: string }
        - name: query
          in: query
          schema: { type: string }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/nugget/focusNugget:
    post:
      tags: [nugget]
      operationId: nuggetFocus
      summary: Scroll to and expand a specific nugget by ID
      x-transport: client-bridge
      x-webmcp-tool: carnsi_nugget_focus_nugget
      x-ri-action: focusNugget
      x-read-only: true
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [id]
              properties:
                id: { type: string }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/paint/getCanvasInfo:
    get:
      tags: [paint]
      operationId: paintGetCanvasInfo
      summary: Get active canvas dimensions, layer list, and active tool metadata
      x-transport: client-bridge
      x-webmcp-tool: carnsi_paint_get_canvas_info
      x-requires-auth: true
      x-read-only: true
      security: [{ CarnSiApiKey: [] }]
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/apps/paint/exportImage:
    post:
      tags: [paint]
      operationId: paintExportImage
      summary: Export the composited canvas as a data URL (PNG, JPEG, or WebP)
      x-transport: client-bridge
      x-webmcp-tool: carnsi_paint_export_image
      x-requires-auth: true
      x-read-only: true
      security: [{ CarnSiApiKey: [] }]
      requestBody:
        required: false
        content:
          application/json:
            schema:
              type: object
              properties:
                format: { type: string, enum: [image/png, image/jpeg, image/webp], default: image/png }
                quality: { type: number, minimum: 0.1, maximum: 1.0, default: 0.92 }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/passkey-lab/decodeJwt:
    post:
      tags: [passkey-lab]
      operationId: passkeyDecodeJwt
      summary: Decode a JWT, run security lints (alg:none, key confusion), and optionally verify against a JWK
      x-transport: client-bridge
      x-webmcp-tool: carnsi_passkey_lab_decode_jwt
      x-read-only: true
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [token]
              properties:
                token: { type: string }
                jwk: { type: object }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/passkey-lab/decodeSaml:
    post:
      tags: [passkey-lab]
      operationId: passkeyDecodeSaml
      summary: Safely decode a SAML XML assertion or HTTP-Redirect DEFLATE payload
      x-transport: client-bridge
      x-webmcp-tool: carnsi_passkey_lab_decode_saml
      x-read-only: true
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [payload]
              properties:
                payload: { type: string }
                binding: { type: string, enum: [auto, xml, http-post, http-redirect], default: auto }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/pinball/getState:
    get:
      tags: [pinball]
      operationId: pinballGetState
      summary: Get current table, score, ball count, mission status, and local high scores
      x-transport: client-bridge
      x-webmcp-tool: carnsi_pinball_get_state
      x-read-only: true
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/pinball/selectTable:
    post:
      tags: [pinball]
      operationId: pinballSelectTable
      summary: Switch between Cosmic Cadet, Wild West Saloon, and Haunted Manor tables
      x-transport: client-bridge
      x-webmcp-tool: carnsi_pinball_select_table
      x-read-only: false
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [table]
              properties:
                table: { type: string, enum: [cosmic, saloon, manor] }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/rc-travel/listPlaces:
    get:
      tags: [rc-travel]
      operationId: travelListPlaces
      summary: List visited and planned travel places across US, Canada, and Mexico
      x-transport: client-bridge
      x-webmcp-tool: carnsi_rc_travel_list_places
      x-requires-auth: true
      x-read-only: true
      security: [{ CarnSiApiKey: [] }]
      parameters:
        - name: status
          in: query
          schema: { type: string, enum: [visited, planned, all], default: all }
        - name: country
          in: query
          schema: { type: string, enum: [US, CA, MX] }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/apps/rc-travel/addPlace:
    post:
      tags: [rc-travel]
      operationId: travelAddPlace
      summary: Add a visited or planned place to the Travel Planner
      x-transport: client-bridge
      x-webmcp-tool: carnsi_rc_travel_add_place
      x-requires-auth: true
      x-read-only: false
      security: [{ CarnSiApiKey: [] }]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [name, country, status]
              properties:
                name: { type: string }
                country: { type: string, enum: [US, CA, MX] }
                region: { type: string }
                status: { type: string, enum: [visited, planned] }
                date: { type: string, format: date }
                confirm: { type: boolean }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"

  /api/v1/apps/rc-typing/getStats:
    get:
      tags: [rc-typing]
      operationId: typingGetStats
      summary: Get WPM history, accuracy trends, and certificate count (returns 423 if vault-only and locked)
      x-transport: client-bridge
      x-webmcp-tool: carnsi_rc_typing_get_stats
      x-requires-auth: true
      x-read-only: true
      security: [{ CarnSiApiKey: [] }]
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"
        "423":
          $ref: "#/components/responses/VaultLocked"

  /api/v1/apps/rc-typing/verifyCertificate:
    post:
      tags: [rc-typing]
      operationId: typingVerifyCertificate
      summary: Cryptographically verify a rc-typing .json certificate
      x-transport: client-bridge
      x-webmcp-tool: carnsi_rc_typing_verify_certificate
      x-read-only: true
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [certificate]
              properties:
                certificate: { type: object }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/solitaire/getGameState:
    get:
      tags: [solitaire]
      operationId: solitaireGetState
      summary: Return current Klondike board state (stock, waste, foundations, tableau, score, draw mode)
      x-transport: client-bridge
      x-webmcp-tool: carnsi_solitaire_get_game_state
      x-read-only: true
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/solitaire/newGame:
    post:
      tags: [solitaire]
      operationId: solitaireNewGame
      summary: Deal a new Klondike Solitaire game
      x-transport: client-bridge
      x-webmcp-tool: carnsi_solitaire_new_game
      x-read-only: false
      requestBody:
        required: false
        content:
          application/json:
            schema:
              type: object
              properties:
                drawCount: { type: integer, enum: [1, 3], default: 1 }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"

  /api/v1/apps/to-do-list/listTasks:
    get:
      tags: [to-do-list]
      operationId: todoListTasks
      summary: List tasks and folders (returns 423 if encrypted vault is locked)
      x-transport: client-bridge
      x-webmcp-tool: carnsi_to_do_list_list_tasks
      x-requires-auth: true
      x-read-only: true
      security: [{ CarnSiApiKey: [] }]
      parameters:
        - name: folderId
          in: query
          schema: { type: string }
        - name: includeCompleted
          in: query
          schema: { type: boolean, default: true }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"
        "423":
          $ref: "#/components/responses/VaultLocked"

  /api/v1/apps/to-do-list/createTask:
    post:
      tags: [to-do-list]
      operationId: todoCreateTask
      summary: Create a new task in a folder
      x-transport: client-bridge
      x-webmcp-tool: carnsi_to_do_list_create_task
      x-requires-auth: true
      x-read-only: false
      security: [{ CarnSiApiKey: [] }]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [title]
              properties:
                title: { type: string, minLength: 1 }
                folderId: { type: string, default: "/" }
                confirm: { type: boolean }
      responses:
        "200":
          $ref: "#/components/responses/GenericSuccess"
        "401":
          $ref: "#/components/responses/AuthRequired"
        "423":
          $ref: "#/components/responses/VaultLocked"

components:
  securitySchemes:
    CarnSiApiKey:
      type: http
      scheme: bearer
      bearerFormat: carnsi_live_<base64url>
      description: |
        User-generated scoped API key created while signed in (via Manager -> API Keys or an app's AI / API drawer).
        Stored exclusively as a SHA-256 hash inside encrypted RCSecureStore.

  schemas:
    AppSlug:
      type: string
      enum:
        - agent-context-studio
        - amazon-returns
        - c2pa-verifier
        - calendar
        - dashboard-design
        - general-design
        - har-analyzer
        - icon-design
        - local-media-studio
        - local-sql-bench
        - nugget
        - paint
        - passkey-lab
        - pinball
        - rc-travel
        - rc-typing
        - solitaire
        - to-do-list
        - website-design

    ApiKeyRecord:
      type: object
      required: [id, label, prefix, scopes, permissions, createdAt]
      properties:
        id: { type: string }
        label: { type: string }
        prefix: { type: string }
        scopes:
          type: array
          items: { type: string }
        permissions:
          type: array
          items: { type: string, enum: [read, write] }
        createdAt: { type: string, format: date-time }
        lastUsedAt: { type: ["string", "null"], format: date-time }
        revokedAt: { type: ["string", "null"], format: date-time }

    AppMetadata:
      type: object
      required: [slug, title, url, protected, ephemeral, llmsTxtUrl, openApiUrl]
      properties:
        slug: { $ref: "#/components/schemas/AppSlug" }
        title: { type: string }
        description: { type: string }
        tags:
          type: array
          items: { type: string }
        url: { type: string, format: uri }
        llmsTxtUrl: { type: string, format: uri }
        openApiUrl: { type: string, format: uri }
        protected: { type: boolean }
        ephemeral: { type: boolean }
        isOpen: { type: boolean }

    ApiEnvelope:
      type: object
      required: [ok]
      properties:
        ok: { type: boolean }
        app: { type: string }
        action: { type: string }
        data: {}
        error:
          type: object
          properties:
            code:
              type: string
              enum:
                - INVALID_PARAMS
                - AUTH_REQUIRED
                - INVALID_API_KEY
                - FORBIDDEN_SCOPE
                - VAULT_LOCKED
                - CONFIRMATION_REQUIRED
                - NOT_FOUND
                - TIMEOUT
                - INTERNAL_ERROR
            message: { type: string }
        meta:
          type: object
          properties:
            durationMs: { type: number }
            transport: { type: string, enum: [client-bridge, webmcp, postmessage, url-intent] }

  responses:
    GenericSuccess:
      description: Action completed successfully
      content:
        application/json:
          schema: { $ref: "#/components/schemas/ApiEnvelope" }
    AuthRequired:
      description: User profile is signed out or locked (RCSecureStore)
      content:
        application/json:
          schema: { $ref: "#/components/schemas/ApiEnvelope" }
    VaultLocked:
      description: App-level passphrase vault is locked; user must unlock it in the UI
      content:
        application/json:
          schema: { $ref: "#/components/schemas/ApiEnvelope" }
    BridgeTimeout:
      description: App iframe did not respond within 4000 ms
      content:
        application/json:
          schema: { $ref: "#/components/schemas/ApiEnvelope" }
```

---

## 5. Phased Execution Roadmap

### Phase 1 — Core Runtime, Logged-In API Keys & OpenAPI Source of Truth
1. Register `'ai'` in `PROTECTED_APP_SLUGS` and `'carnsi_ai_api_keys_v1'` in `PROTECTED_LOCALSTORAGE_KEYS` inside [protected-apps.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/auth/protected-apps.js).
2. Create `apps/system/ai/api-keys.js`, `apps/system/ai/api-keys-ui.js`, and `apps/system/ai/ai-ui.css` so logged-in users can generate, copy, revoke, and delete scoped API keys from both the Hub Manager (`API Keys` tab) and any app's `"AI / API"` drawer.
3. Create `apps/system/ai/ai-bridge.js` (`window.CarnSiAI`) and `apps/system/ai/hub-ai.js` (`window.CarnSiHubAI`).
4. Wire Hub Manager, [apps/index.html](file:///Users/rileycarney/rileycarney.github.io/apps/index.html), and [apps/apps.js](file:///Users/rileycarney/rileycarney.github.io/apps/apps.js); fix `window.RiApp.registerAction` → `window.RiApp.register` in [apps/agent-context-studio/app.js](file:///Users/rileycarney/rileycarney.github.io/apps/agent-context-studio/app.js).
5. Publish `/openapi.json`, `/.well-known/ai-manifest.json`, and `apps/system/ai/build-specs.js`, then generate `/llms-full.txt` and all 19 `apps/<slug>/openapi.json` files.

### Phase 2 — Per-App Metadata & `llms.txt` Standardization (All 19 Apps)
1. Create `apps/calendar/llms.txt`.
2. Update all 18 existing `apps/<slug>/llms.txt` files + [llms.txt](file:///Users/rileycarney/rileycarney.github.io/llms.txt) + [apps/llms.txt](file:///Users/rileycarney/rileycarney.github.io/apps/llms.txt) with standardized `## AI API & Capabilities`, `## Deep-Link Parameters`, and `## OpenAPI` sections.
3. Update all 19 `apps/<slug>/index.html` files (plus root [index.html](file:///Users/rileycarney/rileycarney.github.io/index.html)) to include `<meta name="description">`, `<meta name="app-tags">`, `<link rel="alternate" type="text/plain" href="llms.txt">`, `<link rel="describedby" type="application/openapi+json" href="openapi.json">`, and `<script type="application/ld+json">`.

### Phase 3 — Per-App API Adapter Wiring (Grouped by Risk)
1. **Batch 1 — Public Read-Heavy / Design Explorers**: `dashboard-design`, `website-design`, `general-design`, `icon-design`, `nugget`, `pinball`, `solitaire`.
2. **Batch 2 — Public Ephemeral Utilities**: `har-analyzer`, `c2pa-verifier`, `passkey-lab`, `local-media-studio`.
3. **Batch 3 — Protected Apps**: `calendar`, `to-do-list`, `amazon-returns`, `rc-travel`, `rc-typing`, `paint`, `agent-context-studio`, `local-sql-bench` (each enforcing `AUTH_REQUIRED` / `VAULT_LOCKED` / `CONFIRMATION_REQUIRED`).
4. Add static CSP-safe OpenAPI explorer at `apps/system/ai/docs.html` (linked from `/apps/`).

### Phase 4 — Automated Verification & Contract Tests
1. Add `apps/test/ai-api.test.js` using `node:test`.
2. Run:
   ```bash
   node --test apps/test/*.test.js
   node --test apps/agent-context-studio/test/*.test.js
   node apps/system/auth/inventory.js
   ```
