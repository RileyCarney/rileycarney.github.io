# Implementation Plan: Third-Party Agent Connector (Antigravity, Claude Code, Codex)

Goal: from the carn.si website, a user connects **Antigravity (Gemini API key)**, **Claude Code (Anthropic API key)** and **Codex (OpenAI API key)**, chats with them, and gives them tools that act on data the browser already controls. Everything is gated by the existing **Organization Settings** (IAM) policy.

## Decisions (from review)

1. **Antigravity = Gemini API with an API key.** No local `agy` session.
2. **Org config lives in the Organization Settings window** (`apps/system/auth/iam-ui.js`, backed by `iam.js`, persisted via `secure-storage.js` / `RCSecureStore`, the encrypted IndexedDB `.db`). Policy is stored there, not in a new location.
3. **Browser-only.** No local companion, no localhost server. Tools are limited to data the browser controls: virtual `/data/` files, encrypted drives, the embedded shell, site apps (hub), and File System Access API grants the user picks. This removes the largest risk class (arbitrary host access).
4. **Groups can override the org AI policy** (see section 4).
5. **Members bring their own provider keys** (no shared admin key).
6. **Conversations are deleted only on user request** (no auto-retention), and **all conversations are logged**: per-profile logs the user can delete, plus a central admin-only log (section 4a).

## 0. Constraints and Invariants

- Static site, no backend. Calls go browser -> provider directly (CORS + key).
- Keys are secrets: encrypted at rest through `RCSecureStore` under the per-user namespace, readable only while the session is unlocked, never logged, never sent except to the chosen provider origin.
- Do not hand-edit OpenAPI slices: edit `/openapi.json` and app `llms.txt`, then run `node apps/system/ai/build-specs.js`.
- Preserve `window.CarnSiHubAI`, WebMCP naming (`carnsi_hub_*`, `carnsi_<slug>_<action>`), and existing `api-keys.js` (these are *inbound* carn.si keys; provider keys are separate).
- CSP: add only the three provider origins to `connect-src`; run the HTML security-policy audit.
- Service worker must not cache provider requests.

## 1. Providers (verify in a short spike before coding)

| Connector | Endpoint | Auth | Streaming |
|---|---|---|---|
| Antigravity | Gemini API `generativelanguage.googleapis.com` (`streamGenerateContent`, `alt=sse`) | `x-goog-api-key` | SSE |
| Claude Code | Anthropic Messages API `api.anthropic.com/v1/messages` | `x-api-key`, `anthropic-version`, `anthropic-dangerous-direct-browser-access: true` | SSE |
| Codex | OpenAI Responses API `api.openai.com/v1/responses` | `Authorization: Bearer` | SSE |

Use the Gemini docs MCP to confirm current model names, function-calling schema and SDK-free REST shapes. Model lists are fetched at runtime (`listModels`) rather than hard-coded.

Note: these are the model APIs behind the products. The connectors give the same chat + tool-calling loop in the browser, not the vendors' local CLI agents.

## 2. Architecture

```
apps/system/ai/connectors/
  connector-registry.js   // register/list/get adapters
  provider-base.js        // adapter interface + event normalization
  providers/gemini.js     // Antigravity
  providers/anthropic.js  // Claude Code
  providers/openai.js     // Codex
  key-vault.js            // encrypted per-provider keys (RCSecureStore)
  chat-session.js         // history, streaming, abort, token accounting, agent loop
  policy.js               // reads IAM policy; can(action, ctx)
  tool-host.js            // tool registry + permission broker
  tools/                  // fs-virtual.js, fs-picker.js, shell.js, hub.js
apps/ai-connect/          // chat UI, provider/key settings, tool grants
  index.html, ai-connect.js, ai-connect.css, llms.txt
```

Adapter interface:

```js
{ id, label, capabilities: { streaming, tools },
  validateKey(key), listModels(key),
  chatStream({ key, model, messages, tools, signal }) -> AsyncIterable<Event> }
// Event: text | tool_call | usage | done | error
```

Normalize `tool_use` (Anthropic), function calls (OpenAI), `functionCall` (Gemini) into one internal `tool_call` event and map tool results back per provider.

## 3. Phase 1 - Keys and Chat (MVP)

1. `key-vault.js`: add / test / rotate / delete key per provider; refuse when locked or when policy forbids the provider.
2. `ai-connect` app: provider picker, key dialog, model selector, conversation list, streaming chat, stop/retry, token usage. Render model output through the existing sanitizer; never raw `innerHTML`.
3. Conversations stored encrypted in IndexedDB via `RCSecureStore`; export and delete controls. Nothing is deleted automatically; deletion happens only when the user requests it (single conversation or all). Every conversation is also logged to the Log app (section 4a).
4. Register in the hub (`apps/apps.js`, app-store, icon); WebMCP `carnsi_ai_connect_send_message`, `carnsi_ai_connect_list_providers`; update master OpenAPI and run `build-specs.js`.

Exit: all three providers chat with streaming against mocked and real keys.

## 4. Phase 2 - Organization Settings Integration

Follow the existing IAM pattern (`PERMISSION_KEYS`, `GROUP_PERMISSION_KEYS`, `ROLE_DEFAULTS`, service-account app policies).

**New permission keys in `iam.js`** (add to `PERMISSION_KEYS`, `PERMISSION_LABELS`, `ROLE_DEFAULTS`; add to `GROUP_PERMISSION_KEYS` so group policies can grant them; migrate existing orgs by defaulting missing keys, as done for `exportSite`):

| Key | Label | admin | member | guest |
|---|---|---|---|---|
| `useAiConnectors` | AI Connectors | true | false | false |
| `aiTools` | AI Tool Access | true | false | false |

Default off for members so existing orgs gain no new capability silently.

**New org-level AI policy object** stored with the org record (alongside roles and groups):

```json
{
  "aiConnectors": {
    "allowedProviders": ["gemini", "anthropic", "openai"],
    "allowUserOwnedKeys": true,   // members bring their own keys
    "allowedTools": ["fs.virtual.read", "fs.virtual.write", "fs.picker.read", "shell.exec", "hub.call_app"],
    "requireApproval": "always | writes | never",
    "allowedApps": ["slugs..."]
  }
}
```

No `retentionDays`: conversations are never auto-deleted.

**Group overrides.** Groups already carry permissions (`GROUP_PERMISSION_KEYS`) and service-account app API policies. Add an optional `aiConnectors` object to each group record with the same shape as the org policy, every field optional. Resolution for a user (`resolveAiPolicy(orgId, user)`):

1. Start with the org policy.
2. Merge each group the user belongs to. A group field replaces the org value when present (lists such as `allowedProviders`/`allowedTools`/`allowedApps` are replaced, not unioned), so a group may **widen or narrow** the org policy, as requested.
3. Multiple groups: for list fields use the union of the groups that set them; for `requireApproval` use the strictest value (`always` > `writes` > `never`); for booleans, deny wins.
4. Role/permission gates (`useAiConnectors`, `aiTools`) still apply first; a group can grant them via `GROUP_PERMISSION_KEYS`.
5. Hard ceiling: nothing can enable a tool the code does not implement, and `manageOrg` is required to edit any AI policy (org or group). Guests and service accounts stay denied unless a group explicitly grants them.
6. Return the effective policy plus a `source` map (org vs. which group) so the UI and audit log can show why a decision was made.

**User narrowing.** A user's own settings may only narrow the resolved effective policy.

**API in `iam.js`:** `getAiPolicy(orgId)`, `setAiPolicy(orgId, actor, patch)` (requires `manageOrg`), `getGroupAiPolicy / setGroupAiPolicy(orgId, actor, groupId, patch)`, `resolveAiPolicy(orgId, user)`, `canUseAi(orgId, user, providerId)`, `canUseAiTool(orgId, user, toolId, ctx)`. All `can*` calls use the resolved effective policy.

**UI in `iam-ui.js`:** add an "AI Connectors" button to the Organization Settings toolbar (same style as the existing icon buttons, `aria-label` and tooltip), opening a modal modeled on `openServiceAccountsModal`: provider checkboxes, tool checkboxes, approval mode, app allowlist. The group editor gets an "AI Connectors override" section with an "Inherit from organization" toggle per field and an "Effective policy" preview.

**Enforcement:** `policy.js` calls the IAM API on every connector request and every tool call (default deny, evaluated live, not just at UI load). Policy is the resolved org+group effective policy; user settings may only narrow it. Policy changes abort running tool calls and hide disabled providers/tools. Guests and locked sessions are always denied. Service accounts: connectors disabled for them unless explicitly granted.

**Audit:** policy and tool decisions are written to the Log app (user, provider, tool, hash of arguments, decision, effective-policy source, time). Never log keys.

### 4a. Conversation Logging (profile logs + central admin log)

The Log app is the hub log in `apps/apps.js`: `addLog(message)` appends timestamped lines (capped at 200 in memory), persists to localStorage, and saves session `.log` files to the active logs directory via `RCVirtualFiles` (`getActiveLogsDir`, `flushLogToVirtualFiles`, `listSavedLogFiles`). Transcripts exceed that cap and are not line-oriented, so AI logging uses dedicated files written by `conversation-log.js`. Every conversation is written to **two** places:

1. **Profile log (per user, user-deletable).** `<profile logs dir>/ai-conversations/<conversationId>.log` via `RCVirtualFiles.putFile`, inside the user's own namespace (same per-profile encrypted storage as other profile data). Holds user messages, assistant replies, tool calls and results (large results truncated with a marker), timestamps, provider, model. Appended per turn (debounced like `scheduleLogPersist`). The owning user can view, search, export and **delete** any of their own transcripts or all of them. Deleting removes only the profile copy.
2. **Central log (organization-wide, admin-read-only).** A separate store in Files, e.g. `/data/system/ai-audit/<orgId>/<yyyy-mm>.log` (JSON lines: time, user, group(s), provider, model, conversationId, role, content, tool call/decision, effective-policy source). Rules:
   - Written by the connector runtime on every turn, independent of the profile log, so user deletion does not affect it.
   - **Readable only by administrators** (`manageOrg`). Enforced in the code path that serves the file (IAM check on every read/list), hidden from the normal Files view for non-admins, and encrypted at rest through the encrypted virtual-files layer under the org/device key.
   - **Not writable or deletable by regular users.** Append-only API from the connector; admins can export and, if desired, clear it explicitly (clearing is itself logged). A chained hash (each line includes the hash of the previous line) makes tampering detectable.
   - Users are told in the Connect.AI UI that conversations are logged centrally for the organization.
3. **Event lines in the hub log.** Short `addLog` entries (`AI session start/end`, `message sent` with counts only, `tool call`, `policy denial`, `conversation deleted`) so activity also appears in the live Log app. No message content.
4. **Log app UI.** Expose a small hook from `apps.js` (e.g. `window.CarnSiHubLog.append(line)`, `listAiConversationLogs()`). Add an "AI Conversations" section in the Log client (`log-client-section`):
   - Regular users: list/open/export/delete **their own profile** transcripts only.
   - Administrators: an additional "Organization AI Log" view of the central log with filters (user, provider, date), export, and no per-user delete. Admins do not see other users' profile logs, only the central log.
   - Log app "Clear" never touches AI transcripts or the central log.
5. **Access matrix.**

| Data | Owning user | Other members | Administrator |
|---|---|---|---|
| Profile transcript | read, export, delete | none | none (via central log only) |
| Central log | none | none | read, export, clear (logged) |
| Hub event lines | read | read (own profile log) | read |

7. **Retention and monthly archive.** The central log is kept indefinitely. At each month boundary the previous month's file is closed, zipped (`<orgId>-ai-audit-<yyyy-mm>.zip`, with a manifest containing the final chain hash and line count), stored in `/data/system/ai-audit/<orgId>/archive/`, and **exported to the admin** (browser download, using the existing Site Exporter/zip utilities) with a notification to org administrators. Details:
   - **Trigger:** the browser has no background scheduler, so the check runs on login/boot and on a timer while the hub is open, comparing the last archived month against the current month. A missed month is caught up on the next admin or user session (the archive itself is built by whoever's session detects it, since it only needs the encrypted central log, not admin credentials; the download/export step is queued for the admin).
   - **Notification:** an in-app notification to each administrator (`manageOrg`) plus a log event; shown at the next admin login if no admin is online. The notice states the month, entry count, and archive status (`ready to export` / `exported`), and stays until acknowledged.
   - **Pending export:** if no admin has downloaded the zip, it remains in `archive/` flagged `pendingExport`, and the notice repeats at each admin login. Archives are never auto-deleted; only an admin can remove one, and that is logged.
   - **Integrity:** the zip manifest ties into the hash chain so a month's archive can be verified; the first line of the next month references the previous month's final hash.
   - **Export format:** the zip is **encrypted by default** with an admin-set passphrase (via `apps/system/crypto/`); the passphrase is set once in the AI Connectors admin modal and is never stored in the central log. Admins may explicitly opt out to plain zip. If no passphrase is configured yet, archiving is deferred and the admin notice asks them to set one (the month's log stays intact meanwhile).
8. **Deletion alerts.** When a user deletes a profile transcript (single or all), a `transcript deleted` entry (user, conversation id(s), time, provider) is appended to the central log and an alert is sent to org administrators (in-app notification, deduped/batched per user per hour so "delete all" produces one alert). The central copy of the content remains.
9. **Never logged anywhere:** provider API keys. Central log only retains what the user actually sent/received.

## 5. Phase 3 - Browser Tools

Tool set (all browser-controlled):

| Tool | Source | Default |
|---|---|---|
| `fs.virtual.list/read/write` | `apps/system/virtual-files.js` (`/data/`) | read on, write needs approval |
| `fs.drive.*` | `encrypted-drives.js` (only mounted/unlocked drives) | off |
| `fs.picker.read/write` | File System Access API, user-picked directory handles | off, per-grant |
| `shell.exec` | embedded Bash/CMD in `apps/system/shell/` | off |
| `hub.list_apps/open_app/call_app` | `CarnSiHubAI` | on, limited by `allowedApps` |

Permission broker flow in `tool-host.js`:
1. Model emits `tool_call`.
2. `policy.canUseAiTool()`; denial returns a structured error to the model.
3. If approval is required, show an exact-action modal (arguments or diff) with allow once / allow for this session (scoped) / deny.
4. Execute with timeout and output-size cap; truncate and sanitize the result.
5. Audit entry.

Safety rules:
- Treat file contents and tool results as untrusted (prompt injection): label as data, never auto-approve follow-up calls based on them.
- Path normalization inside virtual FS; picker grants scoped to the chosen handle only.
- Show the user what content is leaving to the provider; allow redaction per file.
- Max tool-call depth per turn and a visible kill switch.
- Protected apps (`accessProtectedApps`) stay off-limits to tools unless the user already has that permission.

## 6. Phase 4 - Hardening and Release

- Threat review: XSS key theft, prompt injection through files, over-broad approvals, policy-bypass via stale cache.
- Rate-limit/backoff (429/5xx), offline handling, abort handling, mobile layout.
- Docs: in-app help, `llms-full.txt`, CHANGELOG, vN.M.0 release branch per `carnsi-release-and-qa`.

## 7. Testing

- `apps/test/ai-connectors.test.js`: per-provider adapter with mocked SSE (text, tool call, error, abort).
- `apps/test/ai-policy.test.js`: default deny, narrowing-only, role/group/service-account matrix, live revocation, migration of old org records.
- `apps/test/ai-key-vault.test.js`: encryption round trip, locked refusal, no plaintext in storage.
- `apps/test/ai-tools.test.js`: path traversal, approval flow, output truncation, injection-labeling.
- Manual E2E with real keys (not CI). Repo gates: `node apps/system/ai/build-specs.js`, full `node --test apps/test/`, HTML security-policy audit.

## 8. Milestones

| # | Deliverable | Est. |
|---|---|---|
| 0 | Provider spikes (CORS, SSE, tool schemas) | 1 d |
| 1 | Key vault, three adapters, chat app MVP | 1 wk |
| 2 | IAM permissions, AI policy, org settings modal, audit | 4-5 d |
| 3 | Browser tools and permission broker | 1 wk |
| 4 | Hardening, tests, docs, release | 3-4 d |

## 9. Remaining Questions

None open. Decisions: missed months catch up at the next login with one zip per missed month; monthly zips are encrypted by default.
