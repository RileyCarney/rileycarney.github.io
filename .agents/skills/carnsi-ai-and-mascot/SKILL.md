---
name: carnsi-ai-and-mascot
description: >-
  Maintain the carn.si AI API runtime, OpenAPI 3.1.0 master/sliced specs,
  llms.txt/llms-full.txt manifests, WebMCP tools, API key management, and the
  Ri mascot & memory subsystem (apps/system/ai/ and apps/system/mascot/).
  Use this skill when adding app AI adapters, updating OpenAPI specs, or editing
  Ri mascot animations, nuggets, or memory chat features.
---

# `carn.si` AI Runtime, Specs & Ri Mascot

## Owned Files

- **AI Runtime & Specs (`apps/system/ai/`)**:
  - `ai-bridge.js`, `hub-ai.js`, `app-adapters.js`, `api-keys.js`, `api-keys-ui.js`, `ai-ui.css`
  - `build-specs.js` — validates `/openapi.json` against `/apps/`, generates per-app `apps/<slug>/openapi.json` slices, and builds `/llms-full.txt`
  - `docs.html`, `docs.js` — OpenAPI Explorer
- **Root AI Discovery Files**: `openapi.json`, `.well-known/ai-manifest.json`, `llms.txt`, `llms-full.txt`, `apps/llms.txt`
- **Ri Mascot & Memory (`apps/system/mascot/`)**:
  - `ri-app-client.js`, `ri-bridge.js`, `ri-climb.js`, `ri-director.js`, `ri-dogs.js`, `ri-helper.js`, `ri-karaoke.js`, `ri-memory-chat.js`, `ri-memory.js`, `ri-nugget-chat.js`, `ri-nuggets.js`, `ri-render.js`, `ri-tutorial.js`, `ri.css`, `sprites.js`, `memory-data.js`, `memory-insights.js`, `llms.txt`

## Key Contracts

1. **Hub Dispatcher**: `window.CarnSiHubAI.listApps()`, `openApp(slug)`, `call(slug, action, params, { apiKey })`.
2. **WebMCP Naming**: Hub tools use `carnsi_hub_list_apps`, `carnsi_hub_open_app`, `carnsi_hub_call_app`; app tools use `carnsi_<slug>_<action>`.
3. **Design Explorers Slice**: `build-specs.js` groups `dashboard-design`, `website-design`, `general-design`, and `icon-design` under the shared `design-explorers` tag and `/api/v1/apps/{designApp}/` template path.
4. **Never Hand-Edit Slices**: Edit the master `/openapi.json` (and app `llms.txt`), then regenerate per-app `apps/<slug>/openapi.json` and `/llms-full.txt` via `node apps/system/ai/build-specs.js`.
5. **Ri Memory Encryption**: Respect auth/lock state before reading or persisting Ri memory data; do not re-introduce removed decryption prompts (see `33-COT.md`).

## Verification

```powershell
node apps/system/ai/build-specs.js
node --test apps/test/ai-api.test.js apps/test/ri-mascot.test.js apps/test/ri-memory.test.js
```
