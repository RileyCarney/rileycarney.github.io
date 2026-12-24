# Implementation Plan: "Ri" — Pixel Mascot & Helper

> This replaces the earlier Vault v4 plan in this file. It is still in git history (`git show HEAD:implementationplan.md`).
> Scope of this document: planning only. No code is written as part of it.

## 1. Goals

1. A pixel-art character named **Ri**: a **fixed-colour purple hexagon head** on a pixel body in a **tuxedo with a bowtie**.
2. **Desktop (`/apps/`), logged in or guest:** Ri appears at random intervals and **rock-climbs the background**, then leaves.
3. **Login / boot screen:** Ri plays idle and reactive animations.
4. **Helper:** the user can click Ri, ask for things, and Ri **operates the apps** in this project. **Calendar is the top priority**, then all the other apps.

Non-goals: no network calls or LLM (CSP is `connect-src 'self' github/ipify`; the helper is rule-based and offline), no new binary assets, no changes to the crypto/vault layer, and no reading of encrypted app data.

## 2. Decisions (from the user)

| Topic | Decision |
|---|---|
| Name | **Ri** |
| Guests | Ri climbs for guests as well as logged-in profiles |
| Colour | **Fixed** purple (not theme-driven) |
| App priority | **Calendar first**, then all other apps |

## 3. Current State (findings)

| Area | File | Relevance |
|---|---|---|
| Shell page | [apps/index.html](apps/index.html) | Desktop icons, `#desktop-windows-layer` (open app windows), CSP `script-src 'self' blob: data:`, `img-src 'self' blob: data:`. Scripts load `defer`. |
| Boot / login | [boot.js](apps/system/auth/boot.js), [login-ui.js](apps/system/auth/login-ui.js), [login.css](apps/system/auth/login.css) | `.rc-boot-overlay` (z-index 99990) with profile tiles; dismissible into guest mode. Desktop scripts load dynamically from `DESKTOP_SCRIPTS`. |
| Auth state | [session.js](apps/system/auth/session.js) | `RCSession.subscribe(fn)` and the `carnsi:auth-changed` window event (`detail.authenticated`). Used to switch between profile and guest behaviour. |
| Window manager | [apps.js](apps/apps.js) | `openAppWindow(slug, opts)`, `openAppManagerWindow()`, `openAppWindows` map, the `carnsi:open-calendar` event, and a `message` listener (~L13568) with `carnsi:*` message types. All internal to an IIFE, so no public API exists yet. |
| Background | [apps.css](apps/apps.css) `body::before` (~L47), `--d-bg-*` variables | Themes tint the background. Ri's colour is fixed, so it needs an outline to stay visible on every theme. |
| Persistence | `RCSecureStore` ([secure-storage.js](apps/system/auth/secure-storage.js)) | Per-profile storage for Ri's settings. The guest shim is used in guest mode. |
| Calendar | [apps/calendar/](apps/calendar) | `calendar-day.js`, `calendar-data.js`, `calendar-theme.js`; existing `carnsi:open-calendar` and `carnsi:calendar-set-date` (postMessage, apps.js ~L4661). |
| Apps | `amazon-returns`, `calendar`, `dashboard-design`, `general-design`, `har-analyzer`, `icon-design`, `paint`, `pinball`, `rc-travel`, `rc-typing`, `solitaire`, `to-do-list`, `website-design` | Each runs in an iframe window, with its own internals. |
| Tests | [apps/test/](apps/test) | Plain `node` test files; follow that style. |

To verify during implementation (not assumed): the z-index stack between `body::before`, `.desktop-icons`, `#desktop-windows-layer`, and the taskbar.

## 4. Design

### 4.1 Module layout

New folder `apps/system/mascot/`:

| File | Purpose |
|---|---|
| `sprites.js` | Pixel data as palette-indexed string rows. No images, so it is CSP-safe and small. |
| `ri-render.js` | Canvas renderer: draws a sprite frame at an integer scale (`image-rendering: pixelated`). |
| `ri-director.js` | State machine and animation timelines (login, climb, helper). |
| `ri-climb.js` | Route and hold generation for the climbing scene. |
| `ri-helper.js` | Speech bubble, command box, intent matching, action dispatch. |
| `ri-bridge.js` | Allowlisted shell API (see 4.5). |
| `ri-app-client.js` | Tiny script each app includes to declare and perform its Ri actions (see 4.6). |
| `ri.css` | Layer, bubble, and focus styles. |
| `llms.txt` | Folder doc, per the repo convention. |

The scripts load in `boot.js` (login scene) and `DESKTOP_SCRIPTS` (desktop scene). A single Ri instance is reused and told which *scene* is active.

### 4.2 Character art

- Sprite grid **24 × 32 px**, drawn at 3× on desktop and 2× on mobile (always an integer scale).
- **Fixed palette** (constants in `sprites.js`; no theme variables):
  - Head purple `#6b3fa0`, shade `#4f2d7a`, highlight `#8a5cc4`, 1 px outline `#2a1745`.
  - Suit `#15151c`, shirt `#f4f4f8`, bowtie `#c0392b`, gloves `#f4f4f8`, eyes `#ffffff`/`#15151c`.
  - Exact purple is tuned once against the real background in task 1, then frozen.
- The head is a flat-top hexagon (6 sides). Because the colour is fixed, the outline and shade pixels are what keep it readable on themes whose background is also purple.
- Frames (arrays of string rows):
  - `idle` (2, blink), `wave` (3), `bow` (3), `adjustBowtie` (3), `lookL/R/U/D` (head offset), `shake`, `nod`, `coverEyes`, `clap`, `yawn`.
  - Climb: `climbA`, `climbB` (alternating limbs), `hang`, `reach`, `slip` (2), `waveFromWall`, `victory`.
  - `peek` (half sprite for the login screen), `point` (used when pointing at an icon).
- A sprite test fails if any row has a different width or uses a key not in the palette.

### 4.3 Login / boot screen scene

Ri is rendered in the corner or above the profile card inside `.rc-boot-overlay`.

| Trigger | Animation |
|---|---|
| Overlay shown | Peeks in from the card edge, waves, then idles (blinks every 3–6 s, adjusts bowtie occasionally). |
| Pointer moves | Head turns toward the cursor, quantised to 8 directions. |
| Profile tile hover | Looks at that tile. |
| Password field focus | Covers eyes with hands. Reveals on blur. |
| Login failure | Shakes head and shows a short line ("That didn't match."). |
| Login success | Bows, then the overlay fades. |
| "Create profile" opened | Claps once. |
| Idle > 20 s | Leans on the card edge and yawns. |

`login-ui.js` emits a small set of events (`carnsi:login-field-focus`, `carnsi:login-failed`, `carnsi:login-success`, `carnsi:login-create`) with **no payload that contains credentials or field values**. Ri listens only for these.

### 4.4 Desktop scene: random rock climbing (profile and guest)

**Layer.** A fixed full-viewport `<canvas id="ri-layer">`, `aria-hidden="true"`, `pointer-events: none`, above `body::before` and **below** desktop icons and `#desktop-windows-layer`, so Ri never covers a window or intercepts a click. A separate small clickable element for Ri appears only when he is clickable (see 4.5).

**Scheduling.**
- Starts when the desktop is ready, **for both authenticated users and guests**, and stays running across `carnsi:auth-changed` (a login or logout does not restart the climb in progress, but the next climb uses the new settings).
- Waits a random 45–150 s, then runs a climb. Minimum 20 s cooldown after any event.
- Skipped when: `document.hidden`, the login overlay or a modal is open, the helper is open, the user is dragging or resizing a window, or the user is typing in a text field.
- Setting **"Show Ri"** (*Off / Occasional / Often*, default Occasional). For profiles it is stored in `RCSecureStore`. For guests it is held in memory for the session (consistent with the guest shim), so a guest's choice resets on reload.

**Climb scene.**
1. Pick the left or right edge area and a vertical route that avoids the central window area when windows are open.
2. Generate 8–14 **holds** (small pixel rocks in 2–3 fixed colours) at about 40–70 px spacing with random horizontal jitter. Holds fade in just ahead of Ri and fade out after.
3. Ri enters from the bottom or side edge, jumps to the first hold, then alternates `climbA`/`climbB` at about 3 holds per second.
4. Weighted random events: pause and wave to the user (20%), slip and recover (15%), look around (15%), reach the top and do a victory pose, then slide off the edge.
5. Duration about 12–25 s. A 30 s hard watchdog forces a clean exit.
6. If the viewport resizes mid-climb, the route is regenerated from Ri's current position.

**Motion.** Sprite frames step at 8–10 fps and position is interpolated per `requestAnimationFrame`. One loop is shared across scenes and is cancelled when Ri is idle or hidden.

### 4.5 Helper mode (shell level)

**Opening.** Clicking Ri (when visible), pressing `Alt+H`, or using a small "Ri" taskbar button. If Ri is mid-climb, he finishes the hold, drops to a corner, and opens the helper.

**UI.** A bubble with a greeting, suggestion chips (*Open app…*, *What can you do?*, *Tidy windows*, *Hide Ri*), and a text box. Text is inserted with `textContent`, never `innerHTML`. Controls are real `<button>`/`<input>` elements; messages go to an `aria-live="polite"` region.

**Intent matching (offline, deterministic).** A keyword/fuzzy matcher over an intent table. Each intent declares a handler, a parameter extractor, and whether it needs confirmation.

| User says | Intent | Action |
|---|---|---|
| "open paint" / "launch solitaire" | `openApp` | `bridge.openApp(slug)`, matched against the app catalog by slug, title and tags. |
| "what apps do you have" | `listApps` | Lists apps with chips to open each. |
| "what's on my calendar Friday" / "open calendar" | `calendar.*` | See 4.6 (top priority). |
| "open the manager" | `openManager` | `openAppManagerWindow()`. |
| "close paint" / "minimise …" | `windowOp` | Close, focus, minimise, maximise one window. |
| "close all windows" / "tidy up" | `windows` | Close or tile. Confirmation first. |
| "hide yourself" | `hide` | Sets *Show Ri* to Off. |
| Anything unmatched | `fallback` | "I can't do that yet. Try: …" plus chips. No guessing. |

**Bridge (`window.RCRiBridge`).** `apps.js` registers a small block at the end of its IIFE that hands over only what Ri needs: `listApps()`, `openApp(slug)`, `focusApp(slug)`, `closeApp(slug)`, `minimizeApp(slug)`, `maximizeApp(slug)`, `openManager()`, `openCalendar(date)`, `tileWindows()`, `sendToApp(slug, action, args)`.
- Frozen object with an allowlist; no `eval`, no generic DOM access.
- Slugs are validated against the discovered catalog.
- Destructive actions require a confirm chip.
- Ri acts **visibly**: before opening an app he walks to and points at its desktop icon (about 600 ms), then calls the bridge.

### 4.6 App interaction: Calendar first, then all apps

**Protocol.** Reuse the existing `postMessage` convention (`carnsi:*`, handled in the `message` listener in `apps.js`). New message types:
- `carnsi:ri-capabilities` (app → shell): the app announces its supported actions, each with a name, parameter schema, and a `write: true|false` flag.
- `carnsi:ri-action` (shell → app): `{ id, action, args }`.
- `carnsi:ri-result` (app → shell): `{ id, ok, data?, error? }`.

The shell accepts a message only if `e.source` is the iframe it opened for that slug and the origin check already used in `apps.js` passes (including its `file:`/opaque-origin handling). It validates the shape and ignores everything else. An app only receives actions it declared. Actions with `write: true` always show a confirm chip first.

**Shared client.** Each app adds a single `<script src>` for `ri-app-client.js` and registers its handlers, for example `RiApp.register({ 'calendar.goto': fn, ... })`. The client handles the handshake, validation, and replies. A new app needs about 10–30 lines to become controllable. (Each app's CSP must allow the script; verify per app.)

**Tier 1: Calendar (do first).** Builds on the existing `carnsi:open-calendar` and `carnsi:calendar-set-date` messages.

| Action | Example phrasing | Write? |
|---|---|---|
| `calendar.open` | "open the calendar" | no |
| `calendar.goto(date)` | "go to Friday", "show Jan 5" | no |
| `calendar.today` | "back to today" | no |
| `calendar.listEvents(date)` | "what's on tomorrow?" | no. Ri reads the day's events from `calendar-data.js` and reads them out in the bubble. |
| `calendar.addEvent(title, date, time?)` | "add dentist Tuesday 3pm" | **yes**, after confirm |
| `calendar.editEvent` / `deleteEvent` | "move dentist to Wednesday", "delete that" | **yes**, after confirm |
| `calendar.nextEvent` | "what's my next event?" | no |

A small natural-date parser (today, tomorrow, weekday names, "next week", "Jan 5", "5th") lives in `ri-helper.js` and is unit-tested. Ri echoes the parsed date back in the confirm chip before any write ("Add *dentist* on Tue Dec 29, 3:00 pm?"). If the parse is ambiguous, Ri asks instead of guessing. Calendar data is the user's own calendar store and is read only through the calendar's own handler, never directly by Ri.

**Tier 2: every other app.** Baseline for all apps (no app changes needed): open, focus, close, minimise, maximise, via the bridge. Then per-app handlers, in this order:

| App | Planned actions | Write? |
|---|---|---|
| `solitaire` | new game, draw-1/draw-3, undo, hint | no (game state is local and reversible) |
| `paint` | new canvas, select tool, set colour/size, undo, export PNG | new/undo/export confirm only if the canvas has unsaved work |
| `to-do-list` | add task (text confirmed), open folder, mark done | **yes**, confirm. No reading of vault contents or when locked. |
| `rc-typing` | start a test, open certificates | no |
| `rc-travel` | open a state/country map, search a place | no |
| `pinball` | start, choose table | no |
| `har-analyzer` | open file picker, run sanitise (user selects the file) | no. Ri never reads file contents. |
| `amazon-returns` | add item (confirm), filter by type, export JSON | add/export confirm |
| `dashboard-design`, `website-design`, `general-design`, `icon-design` | search/filter by name, open a style, copy/export `SKILL.md` | no |

Anything that touches encrypted or protected stores (To-do vault, typing vaults, profile data) is limited to **writes the user has just confirmed**; Ri has no read path to protected data and never stores what the user tells him.

### 4.7 Accessibility, motion, and performance

- `prefers-reduced-motion: reduce`: no climbing and no random appearances. Ri is a static pose when the helper is opened. The login scene is static poses plus the bubble.
- The canvas is `aria-hidden`. Every Ri action is also available through the normal UI.
- The loop pauses on `visibilitychange` hidden. When Ri is off-screen the loop isn't running.
- Mobile: 2× scale, climbing along the screen edge only, and the helper opens as a bottom sheet.
- The *Show Ri* setting is in the Manager and available via the helper.

### 4.8 Security

- No new network access; CSP is unchanged (no external images, scripts, or workers).
- No credentials in login events. Ri reads no field values, only focus/blur/result events.
- Bridge allowlist and slug validation. The `postMessage` handler validates `source`, origin, and message shape.
- Per-app capability declarations; writes need confirmation. Text typed to Ri is not logged or persisted.

## 5. Work Breakdown

| # | Task | Files | Depends on |
|---|---|---|---|
| 1 | Verify z-index stack; tune and freeze the fixed purple against the real background | ri.css, sprites.js | — |
| 2 | Pixel sprites + sprite validation test | sprites.js, `apps/test/ri-sprites.test.js` | 1 |
| 3 | Canvas renderer, shared rAF loop, reduced-motion gate | ri-render.js, ri.css | 2 |
| 4 | Director state machine and animation timelines | ri-director.js | 3 |
| 5 | Login scene + login events (no credentials in payloads) | login-ui.js, boot.js, ri-director.js | 4 |
| 6 | Climb routes + random scheduler (profile and guest) + *Show Ri* setting | ri-climb.js, ri-director.js, `apps/test/ri-scheduler.test.js` | 4 |
| 7 | Helper bubble UI, summon (click / `Alt+H` / taskbar), accessibility | ri-helper.js, ri.css, apps/index.html | 4 |
| 8 | Bridge: expose allowlisted functions from `apps.js` | apps.js, ri-bridge.js | 7 |
| 9 | Intent matcher, date parser, "walk to the icon" choreography, confirmations | ri-helper.js, `apps/test/ri-intents.test.js` | 7, 8 |
| 10 | Capability protocol + shared client; shell-side message handling | apps.js `message` handler, ri-app-client.js | 8 |
| 11 | **Calendar actions** (Tier 1) | apps/calendar/*, `apps/test/ri-calendar.test.js` | 9, 10 |
| 12 | Other apps' handlers (Tier 2), in table order | each app's folder | 10 |
| 13 | Docs: folder `llms.txt`, `apps/llms.txt`, README entry; Manager toggle | docs, app-manager.js | 6, 11 |

Tasks 2, 5 and 6 can run in parallel once task 4 lands. Milestones: **M1** = 1–5 (login scene), **M2** = 6 (climbing for everyone), **M3** = 7–9 (helper with shell actions), **M4** = 10–11 (Calendar), **M5** = 12 (remaining apps, shipped one app at a time).

## 6. Testing and Verification

Automated (`node`, same style as `apps/test/`):
- **Sprites:** equal row widths, only palette keys, every named animation has at least one frame.
- **Scheduler (fake clock):** runs for guests and profiles; no climb while hidden, helper open, a modal is open, or reduced motion is on; intervals fall within 45–150 s; the cooldown is respected; the watchdog always returns to `hidden`.
- **Route generator:** holds stay inside the viewport with spacing in bounds, across random seeds and viewport sizes (including very small).
- **Intents:** table-driven phrases → intent/params; unknown slugs are rejected; confirm-required intents never run unconfirmed.
- **Date parser:** today/tomorrow/weekdays/"next week"/month-day forms, and ambiguous input returns a question, not a guess.
- **Bridge and protocol:** the bridge is frozen; unknown methods are absent; messages from the wrong source/origin or with the wrong shape are ignored; undeclared actions are rejected.
- **Calendar:** goto/list/add/edit/delete round-trips against the calendar store, with confirm gating on writes.

Manual checklist:
- Guest and logged-in: Ri appears and climbs in both; login/logout doesn't leave a stuck or duplicate Ri.
- Ri is never above a window or icon and never swallows clicks, drags, or text selection.
- All themes: the fixed purple head stays readable (outline/shade).
- Reduced motion: no random appearances.
- Resize and a mobile viewport mid-climb.
- Helper: open each app by name, close-all with confirm, hide Ri, unknown request, and a full Calendar session (look up, add, edit, delete).
- `file://` and `http://` both load the scripts (no `fetch`, no external assets).
- Devtools shows no CSP violations, and no rAF activity while Ri is hidden.

## 7. Risks

| Risk | Mitigation |
|---|---|
| Fixed purple blends into purple themes | Outline plus shade/highlight pixels; check every theme in task 1. |
| Ri distracts or blocks work | Rare cadence, skip rules, layer below windows, easy off switch, honours reduced motion. |
| `apps.js` is ~16k lines in one IIFE | Add only a small bridge block; no refactors there. |
| `postMessage` abuse from app iframes | Source/origin checks, shape validation, per-app capability allowlist, confirmations for writes. |
| 13 apps to wire up | Shared `ri-app-client.js`, per-app delivery after Calendar, baseline window actions work with zero app changes. |
| Natural-date parsing mistakes cause a wrong calendar write | Echo the parsed date in the confirm chip; ask on ambiguity. |
| Intent matcher feels limited | Always fall back to chips of what Ri *can* do; the intent table is easy to extend. |
| Guest setting resets on reload | Accepted; guests have no persistent store by design. |

## 8. Open Questions

None blocking. Assumptions to confirm if you disagree:
1. The initial purple is `#6b3fa0` and will be tuned once against the live background, then fixed.
2. Guest *Show Ri* choices are not persisted between reloads.
3. Tier 2 apps ship one at a time after Calendar, in the order listed.
