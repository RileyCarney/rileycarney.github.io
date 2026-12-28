# Implementation Plan — Browser-Local AI Model & App-Agent System (`apps/index.html`)

> **Status:** Draft for review — no application code has been modified yet.  
> **Target Hub:** `apps/index.html` (`APPS.EXE`)  
> **Runtime Model:** 100% client-side in the user's browser (zero backend), plus an **optional, opt-in `file://` / localhost Ollama server connector**.

---

## 1. Executive Summary

This plan adds a **local AI model manager** (curated download + local file import) and an **in-browser app-accessing AI agent** directly inside `apps/index.html` (`APPS.EXE`). Users will be able to:

1. Download curated browser-friendly quantized LLMs directly into persistent local browser storage (OPFS) or import local model files (`.gguf`, `.onnx`, or MLC folders) completely offline.
2. Run inference locally via WebGPU, single-threaded WebAssembly (CPU fallback), Chrome Built-in AI (`LanguageModel`), or an **optional local Ollama server connector** (`http://127.0.0.1:11434` / `http://localhost:11434`)—especially useful when opening `apps/index.html` over `file://` or running larger local models.
3. Let the active model discover, inspect, and interact with installed `carn.si` applications through the existing client-side RPC bridge, with strict auth, org-policy, and write-confirmation guardrails.

### Existing Foundation Reused

| Existing File | Global / Role | How It Is Reused |
| :--- | :--- | :--- |
| `apps/system/ai/hub-ai.js` | `window.CarnSiHubAI` | Dispatches `carnsi:ai-call` / `carnsi:ai-result` over `postMessage`, manages `autoOpen` + `waitForReady()`, enforces auth/confirm/API-key checks, and exposes `/openapi.json`. |
| `apps/system/ai/ai-bridge.js` | `window.CarnSiAI` | Validates JSON Schema parameters, enforces `readOnly`, `requiresAuth`, `requiresConfirmation`, and `RCIAM.isAppApiAllowed(...)` org policy. |
| `apps/system/ai/app-adapters.js` | `window.CarnSiAppAdapters` | Already registers structured actions for all **23 apps** (`agent-context-studio`, `amazon-returns`, `c2pa-verifier`, `calendar`, `dashboard-design`, `education`, `general-design`, `har-analyzer`, `icon-design`, `local-media-studio`, `local-sql-bench`, `music-player`, `nugget`, `paint`, `passkey-lab`, `password-manager`, `pinball`, `rc-travel`, `rc-typing`, `solitaire`, `testing`, `to-do-list`, `website-design`). |
| `apps/system/ai/api-keys-ui.js` & `apps/system/marketplace/marketplace.js` | Retro DOM UI conventions | Strict `document.createElement` + `textContent` (zero `innerHTML`) using existing `--d-*` theme variables. |
| `apps/agent-context-studio/builtin-ai-adapter.js` | Chrome Built-in AI adapter | Established probing pattern for `LanguageModel.availability()` / `create()` / `destroy()`. |
| `apps/test/security-policy.test.js` | Repo security regression suite | Enforces CSP `<meta>`, SRI on external `<script>` tags, `no-referrer`, and no `allow-popups` on `AppLoader.SANDBOX_ATTR`. |
| `sw.js` | Service Worker offline cache | Already excludes `implementationplan.md` in `EXCLUDED_EXACT`; will be updated to exclude vendored WASM runtimes and bypass external model / localhost Ollama fetches. |

---

## 2. System Architecture

```text
┌───────────────────────────────────────────────────────────────────────────┐
│  APPS.EXE Desktop Window (apps/index.html — "Local AI" System App)        │
│  ┌──────────────────────┐ ┌──────────────────────┐ ┌────────────────────┐ │
│  │ Chat & App Agent Tab │ │ Model Manager Tab    │ │ Optional Ollama    │ │
│  │ • Streaming chat     │ │ • Curated catalog DL │ │   Connector Panel  │ │
│  │ • Tool-call cards    │ │ • Local file import  │ │ • Opt-in toggle    │ │
│  │ • Write confirm UI   │ │   (.gguf/.onnx/MLC)  │ │ • Test / Tags /    │ │
│  │ • Per-app scopes     │ │ • OPFS quota & SHA   │ │   Pull / CORS help │ │
│  └──────────┬───────────┘ └──────────┬───────────┘ └─────────┬──────────┘ │
└─────────────┼────────────────────────┼───────────────────────┼────────────┘
              │                        │                       │
┌─────────────▼────────────────────────▼───────────────────────▼────────────┐
│  Core Local AI Runtime (apps/system/ai/local-*.js — UMD, zero-build)      │
│  • local-model-catalog.js    Curated models + hardware tier metadata      │
│  • local-model-store.js      OPFS weights + IndexedDB manifest + SHA-256  │
│  • local-ai-runtime.js       Hardware probe + backend router + lifecycle  │
│  • local-ollama-connector.js Optional loopback Ollama HTTP/NDJSON client  │
│  • local-ai-agent.js         Context-budgeted tool loop & safety gates    │
└───┬───────────────────────────────────────────┬───────────────────────────┘
    │                                           │
    ▼                                           ▼
┌─────────────────────────────────────────┐  ┌──────────────────────────────┐
│  Execution Backends (4 Tiers)           │  │  Existing Hub & App Bridge   │
│  1. WebGPU Worker (local-ai-worker.js)  │  │  • CarnSiHubAI (hub-ai.js)   │
│     Vendored ONNX Runtime / WebLLM      │  │  • CarnSiAI (ai-bridge.js)   │
│  2. WASM CPU Worker (local-ai-worker.js)│  │  • 23 App Adapters           │
│     Single-threaded wllama (llama.cpp)  │  │  • RCSession + RCIAM policy  │
│  3. Chrome Built-in AI (LanguageModel)  │  │  • Write confirm gate        │
│     Zero-download browser API           │  └──────────────────────────────┘
│  4. Optional Local Ollama Server        │
│     http://127.0.0.1:11434 (opt-in)     │
└─────────────────────────────────────────┘
```

### Backend Selection Strategy

1. **Tier 1 — WebGPU (Default on capable browsers):** Fast GPU-accelerated quantized inference via vendored **Transformers.js v3 / ONNX Runtime Web** (for `.onnx`) and/or **WebLLM (MLC)**. WebGPU does **not** require `SharedArrayBuffer`.
2. **Tier 2 — Single-Threaded WASM CPU Fallback (Universal + `.gguf` Import):** Vendored **wllama** (`llama.cpp` compiled to WebAssembly) so users can import local `.gguf` files (from Ollama, LM Studio, or Hugging Face) and run on browsers without WebGPU. Defaults to single-threaded WASM because GitHub Pages does not allow custom COOP/COEP headers for `SharedArrayBuffer`.
3. **Tier 3 — Chrome Built-in AI (Zero Download):** Uses `LanguageModel` when supported and available in the browser, reusing the pattern from `apps/agent-context-studio/builtin-ai-adapter.js`.
4. **Tier 4 — Optional Local Ollama Server Connector (`ollama-local`):** Opt-in connector to a user-managed Ollama daemon on loopback (`127.0.0.1` / `localhost` / `[::1]`), providing full GPU/CPU native speed and seamless fallback when `file://` restricts OPFS.

---

## 3. Optional `file://` & Local Ollama Server Connector Specification

**Module:** `apps/system/ai/local-ollama-connector.js` (`window.CarnSiOllamaConnector`, UMD)

### Design Principles

- **Strictly Opt-In:** Disabled by default. Makes **zero** HTTP requests to `localhost` / `127.0.0.1` until the user explicitly enables the connector or clicks **Test Connection**.
- **Loopback Security Guard:** Only permits `http://127.0.0.1:<port>`, `http://localhost:<port>`, or `http://[::1]:<port>` by default (configurable port, default `11434`). Rejects arbitrary external URLs unless a user explicitly acknowledges a warning banner for a custom LAN endpoint.
- **Unified Safety Gates:** Tool calls emitted by Ollama route through the exact same `CarnSiLocalAgent` → `CarnSiHubAI` pipeline, enforcing per-app permissions, `RCIAM` org policies, `RCSession` authentication, and interactive write-action approval prompts.

### Public API

| Method | Ollama Endpoint | Purpose |
| :--- | :--- | :--- |
| `validateBaseUrl(url, { allowLan })` | *(local)* | Normalizes URL and enforces loopback-only guard by default. |
| `checkHealth(baseUrl, { signal })` | `GET /api/version` | Probes daemon reachability, returns version, and classifies CORS vs. offline failures. |
| `listModels(baseUrl, { signal })` | `GET /api/tags` | Lists locally installed Ollama models (name, size, parameter size, quantization, modified date). |
| `showModel(baseUrl, name, { signal })` | `POST /api/show` | Reads model template, capabilities (e.g., `tools`), and context length. |
| `pullModel(baseUrl, name, { onProgress, signal })` | `POST /api/pull` | Streams NDJSON download progress so users can pull Ollama models directly inside the UI. |
| `chat(baseUrl, req, { onToken, signal })` | `POST /api/chat` | Streams NDJSON tokens, extracts native `message.tool_calls` (with JSON-fallback parser for models without native tool calling), and supports `AbortController` cancellation. |
| `getCorsHelpCommands()` | *(local)* | Returns copyable OS-specific `OLLAMA_ORIGINS` setup snippets. |

### `file://` Compatibility & CORS Handling

- When `apps/index.html` is opened directly via `file:///D:/Programming/rileycarney.github.io/apps/index.html`, `window.location.origin` is `'null'` (opaque origin). Because the page is not served over `https://`, browsers do **not** apply HTTPS mixed-content blocking to `http://127.0.0.1:11434`.
- Under `file://`, some browsers restrict **OPFS** (`navigator.storage.getDirectory()`). The Ollama connector serves as an ideal high-performance local backend in that scenario without needing to store GB-sized weights inside browser storage.
- Because Ollama rejects `Origin: null` (from `file://`) and `https://carn.si` by default unless `OLLAMA_ORIGINS` is configured, the connector distinguishes likely CORS/origin blocks from connection-refused errors and surfaces copyable commands in the UI:
  - **Windows PowerShell:**
    ```powershell
    $env:OLLAMA_ORIGINS="*"; ollama serve
    ```
  - **macOS:**
    ```bash
    launchctl setenv OLLAMA_ORIGINS "*"
    ```
    *(then restart the Ollama app)*
  - **Linux:**
    ```bash
    OLLAMA_ORIGINS="*" ollama serve
    ```
  *(UI copy will also note users can restrict `*` to `null,https://carn.si` for tighter origin scoping.)*

---

## 4. Storage, Security, CSP & Service Worker Plan

### Storage Architecture

- **Primary (OPFS):** `navigator.storage.getDirectory()` stores model weights under `models/<modelId>/<filename>`. Streams download chunks directly to disk without holding full files in JS heap memory. Web Workers read OPFS natively with zero main-thread copy.
- **Metadata (IndexedDB):** `carnsi-local-ai-models-v1` stores compact records (model ID, display name, format, total size bytes, SHA-256 digest, quantization, backend, source URL or local import flag, `supportsTools`, `contextLength`, `lastUsedAt`).
- **Fallback (IndexedDB blobs):** When OPFS is unavailable (e.g., certain `file://` contexts, older browsers, or private browsing), allow chunked IndexedDB storage for small models (<500 MB) with a clear UI warning—or recommend the optional Ollama connector / Chrome Built-in AI.
- **Profile Isolation:** Large model weights are device-local and are **never** serialized into encrypted `RCSecureStore` profile exports. Only lightweight preferences (active backend/model ID, Ollama enabled flag & loopback URL, system prompt, allowed app slugs) are stored in `RCSecureStore` / `localStorage`.

### Content Security Policy (CSP) Updates in `apps/index.html`

Current CSP in `apps/index.html` (lines 6–8):

```text
default-src 'self';
script-src 'self' 'wasm-unsafe-eval' blob:;
style-src 'self' blob: data: 'unsafe-inline' https://fonts.googleapis.com;
font-src https://fonts.gstatic.com;
img-src 'self' blob: data:;
connect-src 'self' https://api.github.com https://api.ipify.org https://api64.ipify.org;
frame-src 'self' blob:;
object-src 'none';
base-uri 'self';
form-action 'none';
```

Planned additions (keeping `apps/test/security-policy.test.js` 100% green):

- Add `worker-src 'self' blob:;` to allow dedicated inference Web Workers.
- Extend `connect-src` with:
  - Curated model registries: `https://huggingface.co https://*.hf.co https://cdn-lfs.huggingface.co https://cdn-lfs-us-1.huggingface.co`
  - Optional loopback Ollama: `http://127.0.0.1:* http://localhost:*`
- Keep **all JS and WASM runtimes self-hosted** under `apps/system/ai/vendor/` with zero unverified external `<script>` tags (preserves SRI checks in `apps/test/security-policy.test.js`).
- Zero `innerHTML` in all new UI code (strict `document.createElement` + `textContent`).

### Service Worker (`sw.js`) Updates

- Add `apps/system/ai/vendor/` to excluded prefixes/paths so multi-MB `.wasm` runtimes are not eagerly precached into `carnsi-site-*` caches (loaded on demand instead).
- Ensure fetch interception explicitly passes through:
  - External model weight downloads (`huggingface.co`, `*.hf.co`, `cdn-lfs*.huggingface.co`).
  - Loopback Ollama API requests (`127.0.0.1`, `localhost`, `[::1]`).

---

## 5. File & Module Layout

### New Files

```text
apps/system/ai/
├── local-model-catalog.js     # Curated registry of browser-friendly models + hardware tier tags
├── local-model-store.js       # OPFS streaming writer/reader + IndexedDB metadata + SHA-256 + quota checks
├── local-ai-runtime.js        # Hardware capability probe + backend router + Worker lifecycle manager
├── local-ai-worker.js         # Dedicated Web Worker for WebGPU / ONNX / WASM inference & streaming
├── local-ollama-connector.js  # Opt-in loopback Ollama client (health, tags, show, pull, chat, CORS help)
├── local-ai-agent.js          # Context-budgeted tool loop wired to CarnSiHubAI + safety/confirm gates
├── local-ai-ui.js             # Retro desktop UI (Chat/Agent, Model Manager, Optional Ollama panel)
├── local-ai-ui.css            # Retro 90s styles using existing --d-* CSS variables
└── vendor/                    # Version-pinned, self-hosted inference runtimes (.js + .wasm) + README manifest

apps/test/
└── local-ai.test.js           # Node unit tests (mock OPFS, IDB, Worker, fetch/NDJSON, CarnSiHubAI)
```

### Files to Modify

| File | Planned Change |
| :--- | :--- |
| `apps/index.html` | Update CSP (`worker-src`, `connect-src`), add `#desktop-icon-local-ai` shortcut, link `local-ai-ui.css`, and load or hook `local-ai-*.js` scripts. |
| `apps/apps.js` | Add `{ slug: 'local-ai', title: 'Local AI', tags: ['AI', 'Management'], iconId: 'desktop-icon-local-ai', isSystemApp: true }` to `SYSTEM_MANAGEMENT_APPS`, wire `openSystemAppFromMenu`, and implement `openLocalAiWindow()`. |
| `apps/system/auth/boot.js` | Register lightweight `local-ai-*.js` scripts in `DESKTOP_SCRIPTS` (or lazy-load heavy runtime/worker scripts on first window open). |
| `apps/system/ai/hub-ai.js` | Add `getToolCatalog()` merging Hub tools, live `_readyApps` actions, and cached `/openapi.json` schemas so closed apps are discoverable. |
| `sw.js` | Exclude `apps/system/ai/vendor/` from eager precaching and bypass SW caching for external model hosts and loopback Ollama requests. |

---

## 6. Phased Implementation Plan

### Phase 1: Storage, Model Catalog & Hardware Capability Probe
1. Create `apps/system/ai/local-model-catalog.js` (`window.CarnSiLocalCatalog`):
   - Curated models across tiers:
     - *Ultra-Light (WASM CPU or low-VRAM WebGPU, ~300–500 MB):* e.g., `SmolLM2-360M-Instruct`, `Qwen2.5-0.5B-Instruct` (Q4).
     - *Balanced (WebGPU 4+ GB VRAM, ~1–2 GB):* e.g., `Qwen2.5-1.5B-Instruct`, `Llama-3.2-1B-Instruct` (Q4).
     - *Capable (WebGPU 6+ GB VRAM, ~2–3 GB):* e.g., `Qwen2.5-3B-Instruct`, `Phi-3.5-mini-instruct` (Q4).
     - *Zero-Download:* Chrome Built-in AI (`LanguageModel`) virtual entry.
     - *Local Server:* Placeholder discovery group populated dynamically when the optional Ollama connector is enabled.
   - Schema per entry: `id`, `name`, `family`, `format` (`gguf` | `onnx` | `mlc` | `builtin`), `files[]` (`url`, `sizeBytes`, `sha256`), `minRamGb`, `requiresWebGpu`, `contextLength`, `supportsTools`, `license`.
2. Create `apps/system/ai/local-model-store.js` (`window.CarnSiLocalModelStore`):
   - `getStorageEstimate()` using `navigator.storage.estimate()` + `navigator.storage.persist()` request before large downloads.
   - `downloadModel(catalogEntry, { onProgress, signal })`: streaming `ReadableStream` download into OPFS (`models/<modelId>/<filename>`), SHA-256 verification, `AbortController` cancel, and partial-file cleanup.
   - `importLocalFiles(fileList, { name, format, onProgress })`: drag-and-drop / file picker / folder picker (`webkitdirectory`) for `.gguf`, `.onnx` (+ companion `.onnx_data`, `tokenizer.json`, `config.json`), validating magic bytes (e.g., `GGUF` header `0x47 0x47 0x55 0x46`) and JSON validity before storing in OPFS (or IndexedDB fallback).
   - CRUD: `listModels()`, `getModel(id)`, `openModelFile(id, filename)`, `verifyModelIntegrity(id)`, `deleteModel(id)`.

### Phase 2: In-Browser Inference Worker & Multi-Backend Runtime
1. Vendor minimal, version-pinned runtimes under `apps/system/ai/vendor/` with a `README.md` recording exact upstream versions and SHA-256 checksums:
   - `wllama` (`llama.cpp` single-threaded WASM) for `.gguf` files.
   - `onnxruntime-web` / `transformers.js` (or `@mlc-ai/web-llm`) for WebGPU-accelerated models.
2. Create `apps/system/ai/local-ai-worker.js`:
   - Dedicated Web Worker speaking structured `postMessage`: `init`, `generate`, `abort`, `unload`.
   - Reads model weights directly from OPFS inside the worker thread to avoid copying multi-hundred-MB buffers across threads.
   - Streams `token` events and emits final `done` metrics (tokens generated, elapsed ms, tokens/sec).
3. Create `apps/system/ai/local-ai-runtime.js` (`window.CarnSiLocalAI`):
   - `probeCapabilities()` checks `navigator.gpu` (adapter info & `maxBufferSize`), `navigator.deviceMemory`, `WebAssembly`, `navigator.storage.getDirectory`, and Chrome `LanguageModel`.
   - Manages single active model lifecycle (`loadModel`, `unloadModel`, `getStatus`, `chat`).
   - Routes `builtin` to `LanguageModel`, `gguf`/`onnx`/`mlc` to `local-ai-worker.js`, and `ollama-local` to `local-ollama-connector.js`.
   - Handles WebGPU `device.lost` events cleanly with an unload/recovery state.

### Phase 3: Optional `file://` & Local Ollama Server Connector
1. Create `apps/system/ai/local-ollama-connector.js` (`window.CarnSiOllamaConnector`) implementing the full API specified in Section 3.
2. Default disabled; persisted preference stores only `{ enabled: false, baseUrl: 'http://127.0.0.1:11434', allowLan: false, selectedModel: '' }`.
3. Detect `file://` / `Origin: null` and CORS failures cleanly, returning actionable OS-specific `OLLAMA_ORIGINS` instructions.
4. Implement NDJSON stream parsing with partial-line buffering so chunk boundaries never corrupt JSON objects or tool-call arguments.

### Phase 4: Hub & App Tool-Calling Agent
1. Extend `apps/system/ai/hub-ai.js` with `getToolCatalog()`:
   - Merges Hub tools (`listApps`, `openApp`, `focusApp`, `closeApp`), live `_readyApps` actions, and cached `/openapi.json` schemas (with graceful handling when `/openapi.json` cannot be fetched over `file://`, falling back to `_readyApps` + built-in adapter metadata).
2. Create `apps/system/ai/local-ai-agent.js` (`window.CarnSiLocalAgent`):
   - **Context-Budget Aware Tool Selection:** Always exposes lightweight discovery tools (`hub_list_apps`, `hub_inspect_app_tools`, `hub_open_app`), plus full schemas only for **currently open apps** and apps explicitly mentioned/pinned (e.g., `@calendar`, `@to-do-list`).
   - **Dual Tool-Call Parsing:** Uses native `tool_calls` (from Ollama / supported WebGPU templates) and falls back to strict JSON `{"tool": "...", "args": {...}}` extraction for smaller local `.gguf` models.
   - **Safety & Confirmation Gate:**
     - Read-only actions (`readOnly: true`) run automatically when permitted by user app scopes and `RCIAM` org policy.
     - Mutating actions (`readOnly: false` or `requiresConfirmation: true`) pause the loop and invoke an approval callback presenting target app, action name, and JSON parameters. Only on explicit user approval does the agent call `CarnSiHubAI.call(..., { confirm: true, transport: 'local-ai' })`.
     - Protected apps check `RCSession.isAuthenticated()` and return a structured sign-in prompt if signed out.
   - **Guards:** Configurable max-step limit (default `6` tool iterations per turn) and `AbortController` stop support.

### Phase 5: Retro Desktop UI & Shell Integration
1. Create `apps/system/ai/local-ai-ui.js` and `apps/system/ai/local-ai-ui.css` using strict DOM builders (`createElement` + `textContent`) and `--d-*` CSS theme variables:
   - **Tab 1 — Chat & App Agent:** Active backend/model bar (Load/Unload, tokens/sec, memory/status badge), app scope picker (`All installed`, `Open apps only`, `Custom checklist`), streaming transcript, collapsible **Tool Call cards**, inline **Approve / Deny** confirmation cards for write actions, `@app-slug` quick-insert, and Stop button.
   - **Tab 2 — Models (Download & Import):** Hardware readiness banner (WebGPU, RAM estimate, OPFS quota), Installed Models table (`Load`, `Verify SHA-256`, `Delete`), Curated Download Catalog with compatibility badges and cancelable progress bars, Drag-and-Drop / Picker Import (`.gguf`, `.onnx`, or folder), and optional Hugging Face URL input restricted to allowlisted hosts.
   - **Tab 3 — Ollama Connector (Optional):** Opt-in enable toggle, loopback Base URL field (default `http://127.0.0.1:11434`), **Test Connection** button, live status & version readout, copyable OS-specific `OLLAMA_ORIGINS` troubleshooting commands, installed Ollama model list, and a **Pull Model** input with streaming progress.
2. Wire into `apps/index.html`, `apps/apps.js`, `apps/system/auth/boot.js`, and `sw.js` as listed in Section 5.
3. Optional follow-on hook: expose `window.CarnSiLocalAI` so individual apps (e.g., `agent-context-studio`, `nugget`) can request local completions via the Hub bridge.

---

## 7. Verification & Testing Plan

### Automated Tests (`node --test`)

Create `apps/test/local-ai.test.js` covering:
- **`local-model-catalog.js`:** Entry schema validity and hardware-tier compatibility filtering.
- **`local-model-store.js`:** Mock OPFS + IndexedDB tests for streaming downloads, cancel/partial-file cleanup, `.gguf` magic-byte header validation, SHA-256 mismatch rejection, IndexedDB fallback path, and deletion.
- **`local-ollama-connector.js`:**
  - Disabled-by-default behavior (zero network calls when disabled).
  - Loopback URL validation (allows `127.0.0.1`, `localhost`, `[::1]`; blocks arbitrary remote hosts unless `allowLan: true`).
  - NDJSON streaming parser across arbitrary chunk splits (`pull` progress + `chat` tokens + native `tool_calls`).
  - CORS / `file://` opaque-origin error classification and `OLLAMA_ORIGINS` help snippet generation.
- **`local-ai-agent.js`:**
  - Read-only tool calls execute via mock `CarnSiHubAI` and feed results back to the model.
  - Mutating tool calls pause and require explicit approval before passing `confirm: true`.
  - Uninstalled apps, signed-out protected apps, and `RCIAM`-blocked apps return structured errors without crashing.
  - Max-step loop termination and abort handling.

### Existing Regression Suites

```bash
node --test apps/test/security-policy.test.js apps/test/ai-api.test.js apps/test/site-cache.test.js
```

### Manual Browser Verification Checklist

1. **HTTPS / Local Server Mode (WebGPU):** Open `apps/index.html` → launch **Local AI** → verify Hardware Probe reports GPU/RAM/OPFS accurately.
2. **Download & Integrity:** Start a small curated model download → test **Cancel** mid-stream (verify no orphan OPFS bytes) → complete download → run **Verify SHA-256**.
3. **Offline Import:** Import a local `.gguf` file → reload page → verify OPFS persistence → load and chat with zero network requests.
4. **`file://` + Ollama Connector Mode:** Open `file:///D:/Programming/rileycarney.github.io/apps/index.html` → open **Ollama Connector** tab → test error guidance without `OLLAMA_ORIGINS`, then start Ollama with `OLLAMA_ORIGINS="*"` → verify **Test Connection**, model list, pull progress, and streaming chat.
5. **App-Agent End-to-End:** Ask *"What's my next calendar event?"* (verify `calendar.nextEvent` runs via `CarnSiHubAI`) and *"Add a to-do item to buy milk"* (verify the Approve/Deny confirmation card appears and only mutates `to-do-list` after clicking **Approve**).

---

## 8. Key Pitfalls & Mitigations

| Pitfall | Mitigation |
| :--- | :--- |
| **Browser tab OOM / WebGPU `device.lost`** | Probe `navigator.deviceMemory` and WebGPU `maxBufferSize` before loading; warn on oversized models; handle `device.lost` with a clean unload/recovery banner. |
| **No `SharedArrayBuffer` on GitHub Pages** | Use WebGPU as primary backend (no COOP/COEP needed) and single-threaded WASM as universal CPU fallback. |
| **`file://` OPFS restrictions & Ollama CORS** | Detect missing OPFS cleanly (IndexedDB fallback for small models) and provide the opt-in Ollama connector with OS-specific `OLLAMA_ORIGINS` setup snippets. |
| **Service Worker (`sw.js`) cache bloat** | Bypass SW cache for external model hosts and loopback Ollama requests; exclude `apps/system/ai/vendor/` from eager site-cache precaching. |
| **Small-model tool-call hallucinations** | Keep active tool schemas minimal (discovery + open/pinned apps), validate all args against `CarnSiAI` JSON Schemas, and feed validation errors back for self-correction. |
| **Storage quota eviction** | Call `navigator.storage.persist()` before downloading and show live OPFS usage vs. quota in the Model Manager tab. |
| **Accidental writes by an autonomous agent** | Require interactive user approval for every `readOnly: false` / `requiresConfirmation: true` action, enforce `RCIAM` org policies, and cap iterations per turn. |
