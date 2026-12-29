# Implementation Plan: Scriptable Custom NPCs + "NPC Studio" No-Code Editor

Status: proposal · Target: next minor release · Owners: `apps/system/mascot/`, new `apps/npc-studio/`

## 1. Goals

1. Let users attach **custom JavaScript** to a custom NPC (`carnsi-npc-v1`) so it can animate, move, talk and **react to other apps and other NPCs**.
2. Ship **NPC Studio**, a **no-code visual editor app** that builds the same behaviours (animations *and* actions) by drawing sprites and wiring blocks/rules. It exports the existing JSON schema plus a generated script.
3. Keep every carn.si invariant: zero dependencies at runtime, strict CSP (`script-src 'self'`, no `eval`, no `innerHTML`), offline/service-worker friendly, auth/lock-aware.

Non-goals: network access from scripts, DOM access, reading Ri memory/nugget data, scripts that alter other apps' user data without an explicit capability.

## 2. Current State (from code review)

| Area | Fact |
|---|---|
| Engine | [ri-custom-npcs.js](apps/system/mascot/ri-custom-npcs.js): UMD, schema `carnsi-npc-v1` / `carnsi-npc-bundle-v1`, storage key `carnsi_custom_npcs_v1`, max 100 NPCs, ≤12 frames/anim. |
| Animations | Fixed allowlist: `idle, walk, hop, sleep, happy, float, bark`; frames are string grids using a ≤64-colour palette. |
| Behaviour | Only boolean `features` flags (roam, float, hop, followRi, followCursor, …) driven by `stepCustomNpc(actor, def, env, dt)`; actor state is `x,y,dir,moving,hopTimer,happyTimer,sleeping,bubbleText,…`. |
| Rendering | `ri-director.js` calls `stepAndDrawCustomNpcs()` each frame and reloads defs on the change event. |
| Cross-app | [ri-bridge.js](apps/system/mascot/ri-bridge.js) already exposes a frozen allowlisted API: `listApps/openApp/focusApp/...`, per-app **capabilities** (`registerCapabilities`, `hasCapability`, `sendToApp(slug, action, args)` with `write` flag, 4 s timeout) and [ri-app-client.js](apps/system/mascot/ri-app-client.js) for apps to declare them. |
| Editing | The **Sheet** app edits NPC rows/flags in bulk, no sprite or behaviour editor exists. |
| **Constraint** | App pages use `script-src 'self'`; `eval`/`new Function`/`blob:` scripts are blocked. A "write JS" feature therefore **cannot** just `eval` user code. |

## 3. Key Design Decision: How user JS is executed

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| A. `new Function`/`eval` on main page | trivial | violates CSP, full DOM/storage access, can freeze UI | ❌ |
| B. Sandboxed iframe with `unsafe-eval` CSP | real JS | weakens CSP surface, heavy postMessage per frame, hard to kill loops | fallback only |
| **C. Vendored ES5-subset interpreter running in a dedicated Web Worker (`'self'` file)** | no eval, no DOM/network by construction, **step-budget kills infinite loops**, deterministic, works under current CSP | slower than native; ES5 only (no arrow functions/`let`) | ✅ **chosen** |

Plan C details:

- New `apps/system/mascot/npc-script/interpreter.js` – small, auditable JS interpreter (ES5 + a pre-transform of `let/const/arrow/template strings` via a tiny tokenizer-level desugarer, phase 3). Option to vendor Neil Fraser's *JS-Interpreter* (Apache-2.0) after license review; otherwise write our own to keep "zero dependency".
- New `apps/system/mascot/npc-script/npc-script-worker.js` – hosts one interpreter instance **per scripted NPC** (isolated globals). Worker is a same-origin file so it passes CSP; Worker CSP inherits `script-src 'self'`.
- The worker **never touches the DOM**. The only globals are the NPC API (§5) implemented as native bridge functions that push *commands* into an outbox.
- Execution model: **event-driven + budgeted**. Each handler call gets a budget (default 20 000 interpreter steps, 8 ms wall). Over budget → handler aborted, error surfaced, 3 strikes → script auto-disabled for the session.

## 4. Data Model Changes (schema `carnsi-npc-v2`, backward compatible)

`validateNpcDefinition` keeps accepting `v1`; absent new fields are defaulted. New optional top-level fields:

```jsonc
{
  "schema": "carnsi-npc-v2",
  "animations": {                       // supersedes fixed allowlist
    "wave": { "fps": 8, "loop": false, "frames": [ [...grid...] ],
              "offsets": [ {"dx":0,"dy":0}, ... ], "sounds": [] }
  },
  "script": {
    "language": "js-es5",
    "source": "on('click', function(){ npc.play('wave'); });",
    "permissions": ["apps:read", "apps:write:calendar", "npcs:read", "npcs:message"],
    "enabled": true,
    "visual": { "graphVersion": 1, "nodes": [], "edges": [] }   // present only if made in NPC Studio
  },
  "variables": { "mood": "happy" }      // persisted per-NPC key/value (≤ 4 KB)
}
```

Limits (constants in `ri-custom-npcs.js`): `MAX_SCRIPT_BYTES = 32 KB`, `MAX_CUSTOM_ANIMS = 24`, `MAX_FRAMES_PER_ANIM = 12` (unchanged), `MAX_VARS_BYTES = 4096`, custom animation names `/^[a-z][a-z0-9_-]{0,23}$/`.

Rules: `FORBIDDEN_KEYS` check applies to all new keys; scripts are **imported disabled** and require the user to tick "Allow script" (import safety – malicious bundles can't auto-run). Permissions are shown in a consent dialog and stored in the def.

## 5. Scripting API (what users write)

Globals available inside the sandbox (all synchronous from the script's point of view; async results arrive as events):

```js
// --- Lifecycle / events ---------------------------------------------------
on('spawn',        function () {});
on('tick',         function (dt) {});               // throttled to 10 Hz by default
on('click',        function (x, y) {});
on('timer',        function (name) {});
on('ri:state',     function (s) {});                // Ri moved / started talking / sleeping
on('app:opened',   function (slug) {});             // window opened/closed/focused
on('app:closed',   function (slug) {});
on('app:event',    function (slug, name, data) {}); // apps emit via ri-app-client
on('npc:near',     function (otherId, dist) {});
on('npc:message',  function (fromId, topic, data) {});
on('time',         function (hh, mm) {});           // minute tick

// --- Self -----------------------------------------------------------------
npc.play(name, { loop: false, then: 'idle' });  npc.stop();
npc.moveTo(x, { speed: 40 });  npc.face('left'|'right'|'ri'|npcId);
npc.hop();  npc.sleep();  npc.wake();  npc.setScale(1.2);
npc.say(text, ms);                         // honours dialog length limits
npc.getState();                            // {x,y,dir,anim,...} (read-only copy)
npc.setFeature('roam', false);             // same keys as DEFAULT_FEATURES
npc.vars.get(k) / npc.vars.set(k, v);      // persisted
timer.after(ms, name); timer.every(ms, name); timer.clear(name);
random.int(a,b); random.pick(list); clock.now();   // seeded, bounded

// --- Other NPCs (perm: npcs:read / npcs:message) --------------------------
npcs.list();  npcs.get(id);  npcs.send(id, topic, data);  npcs.broadcast(topic, data);

// --- Apps (perm: apps:read / apps:write:<slug>) ---------------------------
apps.list();  apps.isOpen(slug);  apps.capabilities(slug);
apps.open(slug);  apps.focus(slug);                     // perm apps:control
apps.call(slug, action, args).then(cb)                  // goes through ri-bridge.sendToApp
```

Mappings to existing infrastructure (no new trust paths):

- `apps.*` → `RCRiBridge` (`listApps`, `openApp`, `focusApp`, `hasCapability`, `sendToApp`). `write:true` capabilities require the explicit `apps:write:<slug>` permission; read capabilities require `apps:read`.
- `on('app:*')` → emitted by the shell where windows are opened/closed in `apps/apps.js` through a new `RCRiBridge.onShellEvent(cb)` hook (frozen, listener-only).
- `app:event` → new optional `RiAppClient.emit(name, data)` that apps may call; payload JSON-sanitised, ≤2 KB, rate-limited 10/s.
- `npcs.*` → an in-memory message bus in the new `ri-npc-runtime.js`; messages are JSON-cloned, depth ≤4, ≤1 KB, 20 msgs/s per NPC, max hop count to prevent ping-pong storms.
- All scripts are **auth/lock-aware**: not started while the shell is locked; stopped on lock (same gate as Ri memory).

## 6. Runtime Architecture

```mermaid
flowchart LR
  subgraph Main["Main page (apps/index.html)"]
    D[ri-director.js frame loop]
    R[ri-npc-runtime.js<br/>host + permission gate + bus]
    B[RCRiBridge]
    N[ri-custom-npcs.js<br/>defs, step, draw]
  end
  subgraph W["Web Worker (npc-script-worker.js)"]
    I1[Interpreter: NPC A]
    I2[Interpreter: NPC B]
  end
  Apps[(Embedded apps<br/>ri-app-client.js)]
  D --> N
  D -->|events: tick/click/near| R
  R <-->|postMessage: events / commands| W
  R -->|validated commands| N
  R -->|allowlisted calls| B --> Apps
  Apps -->|app:event| B --> R
```

Command flow: worker emits `{npcId, cmd, args, seq}` → host validates against permissions, argument schema and rate limits → mutates actor (`actor.forced = {anim, until, moveTarget}`) or calls the bridge. `stepCustomNpc` gains an **override layer**: while a script has an active `play/moveTo`, autonomous roam/hop is suppressed for that NPC; when finished it returns control (`then` animation).

Files:

| File | Change |
|---|---|
| `apps/system/mascot/ri-custom-npcs.js` | schema v2 validation, custom animations, `script` field, override layer in `stepCustomNpc/pickFrame/drawCustomNpc` |
| `apps/system/mascot/ri-npc-runtime.js` *(new)* | worker host, permission gate, rate limiter, NPC bus, shell/app event fan-in, error log |
| `apps/system/mascot/npc-script/*` *(new)* | interpreter, worker entry, API shim, desugarer |
| `apps/system/mascot/ri-director.js` | call runtime hooks (`tick`, `click`, near-detection), no logic duplication |
| `apps/system/mascot/ri-bridge.js`, `ri-app-client.js` | `onShellEvent`, `emit` |
| `apps/apps.js` (+ `.min.js` rebuild), `site-manifest.json`, `apps/llms.txt`, `openapi.json` | register `npc-studio`, regenerate slices via `node apps/system/ai/build-specs.js` |
| `apps/sheet/*` | show script/permissions columns read-only, "Open in NPC Studio" action |

## 7. NPC Studio — No-Code Editor App (`apps/npc-studio/`)

Standard carn.si app layout: `index.html` (strict CSP), `app.js`, `studio-engine.js` (pure, testable UMD), `style.css`, `tutorial.json`, `llms.txt`, `openapi.json` slice. Requires auth like other apps; uses `ri-app-client.js` so Ri/AI can drive it.

### 7.1 Layout

```
┌ Toolbar: New · Open · Save · Import/Export JSON · Undo/Redo · ▶ Preview-on-desktop ┐
├ NPC list ┬──────── Canvas / Stage ────────┬ Inspector ───────────────────────────┤
│ (all     │ Sprite pixel editor OR         │ Properties of selected                │
│ custom   │ Live preview stage with Ri,    │ frame / block / trigger / feature     │
│ NPCs)    │ another NPC and fake app icons │                                       │
├──────────┴────────────────────────────────┴───────────────────────────────────────┤
│ Timeline (frames, fps, onion skin)   |   Behaviour tab: When → Do rules / blocks  │
└───────────────────────────────────────────────────────────────────────────────────┘
Tabs: Sprite · Animations · Behaviour · Test Console · Code (read-only generated JS)
```

### 7.2 Sprite & animation editor (no code)

- Pixel canvas (width/height 8–48 matching engine limits), tools: pencil, eraser, fill, line, rect, eyedropper, mirror-X, select/move, flip/rotate.
- Palette manager (≤64 entries, hex validation shared with the engine's `HEX_COLOR_RE`).
- Animation timeline: add/duplicate/reorder frames (≤12), per-animation `fps`, loop, onion-skinning, per-frame offset (`dx,dy`) for squash/stretch and "hop arcs", play/pause scrubber.
- Presets: built-in animation names plus custom names (`wave`, `dance`, `read`, …). "Import from built-in NPC" reuses `exportBuiltinNpc`.
- Output is string-grid frames, so it round-trips with the current engine (and Sheet).

### 7.3 Behaviour builder (no code)

Two complementary, interchangeable views, both compiling to the same `script.visual` graph and generated ES5:

1. **Rules view (default, beginner)** – sentence cards: **WHEN** *[trigger]* **IF** *[condition]* **THEN** *[actions…]*.
   - Triggers: clicked · app opened/closed/focused (dropdown from `RCRiBridge.listApps`) · app event · Ri near/talking/sleeping · another NPC near · NPC message · every N seconds · time of day · on spawn.
   - Conditions: variable compare, random chance %, app is open, NPC distance, time window.
   - Actions: play animation (then…), move to (left edge/right/Ri/other NPC/x%), face, hop, sleep/wake, say text, wait, set variable, send message to NPC, call app action (dropdown of declared capabilities with typed arg form), open/focus app, toggle feature flag.
2. **Blocks view (advanced)** – Scratch-like drag blocks over a node graph (`nodes/edges`), supporting loops, `repeat`, `wait`, branching, variables. Pure DOM + SVG (no libs, no innerHTML – `createElement`/`textContent` only).

Compiler (`studio-engine.js`): `compileGraph(graph) → { source, permissions }`
- deterministic output, stable ordering, comments mapping each block id (for error highlighting);
- **auto-derives the minimal permission list** from the blocks used and shows it in a consent summary;
- `decompile` only for graphs produced by Studio (stored in `script.visual`); hand-edited code detaches the graph ("code owns this NPC").

### 7.4 Test Console & preview

- Embedded stage runs the **same** runtime (`ri-npc-runtime.js` in a test host with a mock bridge) so behaviour matches production; fake apps with toggle buttons ("open Calendar", "Calendar event: reminder") and a second dummy NPC to trigger `npc:near`/`npc:message`.
- Event simulator panel, step-by-step log of commands, step-budget meter, error list with block/line links.
- "Preview on desktop" temporarily pushes the NPC with `enabled:true` marked *draft* (not persisted) via the existing change event.

### 7.5 Pro / "Code" tab (the custom-JS entry point)

Users who want raw JS get a plain `<textarea>`/line-numbered editor (no external editor lib) with: API autocomplete list, snippet gallery (greeter, app-reactor, NPC buddy-chat, day/night routine), lint using the interpreter's parser (syntax errors with line/col), permission editor, and "Run in test stage". Converting a visual NPC to code shows a warning that the graph will be detached.

### 7.6 Persistence, import/export, sharing

- Saves through `upsertCustomNpc` (`carnsi_custom_npcs_v1`); Studio drafts in `carnsi_npc_studio_drafts_v1` (autosave every 2 s, undo stack ≤100 entries in memory).
- Export: single NPC JSON, bundle JSON, and optional `.npcscript.js` (source only). Import always lands **script disabled + permission prompt**.
- AI/WebMCP capabilities (`carnsi_npc-studio_*`): `list_npcs`, `get_npc`, `create_npc`, `set_animation`, `set_script`, `run_test` (write actions flagged `write:true`).

## 8. Security & Safety Model

| Threat | Mitigation |
|---|---|
| Arbitrary code execution / XSS | No `eval`; interpreter in worker; no DOM/net/storage globals; all strings rendered with `textContent` / canvas. |
| Infinite loops / CPU abuse | Step + wall-time budget per handler, tick throttle, 3-strike disable, worker `terminate()` + restart. |
| Memory abuse | Source ≤32 KB, vars ≤4 KB, message/queue caps, interpreter heap-object cap. |
| Prototype pollution | Reuse `FORBIDDEN_KEYS`; frozen API objects; JSON-clone across boundary. |
| Malicious imports | Scripts imported disabled; explicit consent per permission; bundle import summary lists scripts. |
| Cross-app abuse | `apps:write:<slug>` per-app, only declared capabilities, `sendToApp` timeout, 5 writes/min/NPC rate limit, "NPC acted on behalf of…" activity log visible in NPC Settings. |
| Privacy | No access to Ri memory, nuggets, passwords, auth state; `app:event` payload only what apps choose to emit. |
| Message storms | per-NPC rate limit, TTL/hop count, global bus cap. |
| Locked shell | Runtime paused/terminated when locked; resumes after unlock. |
| Accessibility | `prefers-reduced-motion` → script `tick` throttled to 2 Hz, `moveTo` becomes teleport-fade; all Studio controls keyboard operable with ARIA labels. |

## 9. Phased Delivery

| Phase | Scope | Exit criteria |
|---|---|---|
| **0 – Spike (2–3 d)** | Interpreter-in-Worker proof: budget kill, CSP check on `apps/index.html`, perf of 10 NPCs @ 10 Hz | Documented go/no-go on Option C; fallback B decided |
| **1 – Schema v2 & animations (3 d)** | custom animations, `variables`, override layer, Sheet read-only columns | `ri-custom-npcs.test.js` extended; v1 files still import |
| **2 – Script runtime (5 d)** | worker host, events, self API, timers, vars, error log, consent UI in NPC Settings | sample scripts run; loop/crash tests pass |
| **3 – Cross-app & cross-NPC (4 d)** | bridge `onShellEvent`, `RiAppClient.emit`, NPC bus, permission gate, rate limits | e.g. NPC reacts to Calendar open and chats with another NPC |
| **4 – NPC Studio MVP (7 d)** | app shell, pixel editor, timeline, rules view, compile, test stage, save/export | create → animate → rule → desktop preview with zero code |
| **5 – Blocks view, Code tab, snippets (5 d)** | graph editor, lint, autocomplete, decompile guard | round-trip graph↔JS tests |
| **6 – Polish & release (3 d)** | tutorial.json, docs, a11y, openapi/llms/manifest regen, CHANGELOG, `vN.M.0` branch | all QA gates green |

## 10. Testing Strategy

New/extended Node tests (`node --test`):

- `apps/test/ri-custom-npcs.test.js` – v1 compat, v2 validation, limits, forbidden keys, custom anim names.
- `apps/test/npc-script-interpreter.test.js` – language subset, no access to `globalThis/process/require`, step-budget abort, memory cap.
- `apps/test/ri-npc-runtime.test.js` – permission gate matrix, rate limits, bus hop limits, lock pause, mock bridge `sendToApp`.
- `apps/test/npc-studio.test.js` – graph→JS compile determinism, permission derivation, pixel tools (fill/line/mirror), undo/redo, import/export round trip, sanitizers (no `innerHTML` use asserted by static scan).
- Extend existing HTML security-policy audit to include `apps/npc-studio/index.html`; `ai-api.test.js` for new slice; `site-cache.test.js` for service-worker precache of worker + interpreter files.
- Manual QA checklist: reduced motion, offline reload, 100 NPCs w/ 10 scripted, locked/unlocked cycle, mobile viewport.

Verification commands:

```powershell
node --test apps/test/ri-custom-npcs.test.js apps/test/ri-npc-runtime.test.js apps/test/npc-script-interpreter.test.js apps/test/npc-studio.test.js
node apps/system/ai/build-specs.js
node --test apps/test/ai-api.test.js apps/test/ri-mascot.test.js apps/test/site-cache.test.js
```

## 11. Risks & Open Questions

1. **ES5-only scripting** is limiting; the desugarer for `let/const/arrow/template` adds scope. *Decision needed*: ship ES5 first (recommended) or invest in ES2015 subset up front?
SHIP ES5 first.
2. **Interpreter provenance**: vendor JS-Interpreter (license/size ~ 120 KB) vs. in-house subset (more work, smaller). *Recommend* decision after Phase 0 spike.
In-house subset for interpreter provenance.
3. Performance on low-end devices with many scripted NPCs → mitigations: shared single worker, tick throttling, pause when tab hidden.
Yes.
4. Should scripts be allowed to **call `write` capabilities of apps** at all in v1 of the feature? *Recommend* ship read + `open/focus` first; gate write capabilities behind a per-app consent toggle.
Do the recommended.
5. Should NPCs run while Ri is disabled? (Currently custom NPC drawing is tied into Ri's director loop.) Proposed: yes, via `hasEnabledCustomNpcs()`, already supported.
Yes.
6. Sharing/marketplace of NPC packs – deferred; schema reserves `meta.author/license`.
Yes

## 12. Documentation & Release Checklist

- [ ] Update `apps/system/mascot/llms.txt`, new `apps/npc-studio/llms.txt`, master `openapi.json` → run `build-specs.js`.
- [ ] Add NPC Studio to `apps/apps.js` (name, description, categories, pixel icon, launcher) and rebuild `apps.min.js`; update `site-manifest.json`.
- [ ] Scripting reference page (API, permissions, examples) linked from NPC Settings and Studio.
- [ ] CHANGELOG entry + `agy-history` note per repo convention.
- [ ] Update skills docs (`carnsi-ai-and-mascot`, `carnsi-desktop-hub`) with the new owned files.
