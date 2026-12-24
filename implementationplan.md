# Implementation Plan: "Memory" NPC

An interactive pixel-art NPC named **Memory**. She **roams** the desktop with Ri and the dogs, interacts with both, and now and then sits at a pixel computer doing "data work". She can read the user's data across the whole app suite, **including vault data**, and analyze it on request.

- **Look:** red dress, black hair, desi cultural styling.
- **Constraints:** no image assets (CSP-safe), vanilla JS in the existing IIFE/UMD style, no new dependencies, **no network calls**.
- **Analysis is local and rule-based.** There is no LLM and no server. Memory computes stats, trends and plain-language summaries from the data with deterministic code.

## 1. Existing code this builds on

| Area | File | What we reuse |
|---|---|---|
| Sprite format | `apps/system/mascot/sprites.js` | Palette-indexed string grids. Ri uses 24×32 frames and every row must use only palette keys. |
| Companion module pattern | `apps/system/mascot/ri-dogs.js` | Own palette and frames, `createState/step/draw` API, exported as `window.RCRiDogs` and `module.exports` for tests. |
| Canvas layer and loop | `ri-director.js` (`#ri-layer`, `desktopCtx`, `drawDogs()` at ~L828) | Draw Memory in the same loop. |
| Clickable hitbox | `ri-director.js` (`#ri-hitbox`), `ri.css` | Pattern for a transparent `<button>` synced to a sprite's bounding box. |
| Speech bubble | `ri-nugget-chat.js`, `ri.css` | Bubble positioning, clamping, auto-dismiss, close button. |
| App ↔ shell data bridge | `ri-app-client.js` (`RiApp.register`), `ri-bridge.js` (`registerCapabilities`, `sendToApp`, 4 s timeout, `write` flag), `apps.js` ~L14034 and ~L16474 | Per-app read actions, as `calendar-day.js` and `nugget.js` already do. |
| Encrypted storage | `system/auth/secure-storage.js` (`RCSecureStore`), `protected-apps.js` | The single source of truth for which keys and IndexedDB names hold user data. |
| Dogs | `ri-dogs.js` (`step(state, ri, dt, opts)`, `triggerBark`, play/fetch sessions, `getDogY`) | Extend with an NPC target (§5). |
| Tests | `apps/test/ri-mascot.test.js`, `apps/system/auth/inventory.js` | `node:test` sprite checks, and the storage audit that must stay green. |

## 2. Data inventory (what "all the data" means)

Sources come from `protected-apps.js`. Each source gets one small **adapter** (§4) that returns a normalized, read-only snapshot.

| Source | Where it lives | Adapter reads |
|---|---|---|
| Calendar | `localStorage` `rc_calendar_events_v1` | Events: date, time, title, location, all-day. |
| To-Do | `rctodo_v1_data`, `rctodo_v1_settings`, `rctodo_v1_vault` | Tasks, completion, folders, **including vault tasks** (see §3, rule 3). |
| Typist | `rctyping_v1_*` (`_data`, `_certificates`, `_registry_log`, `_data_vault`) | Sessions, WPM and accuracy over time, certificates, **including vault sessions**. |
| Travel | `rc_travel_v1`, IndexedDB `rc_travel_locations_v1` | Visited and planned places, by country and state. |
| Amazon Returns | IndexedDB `amazon-returns` | Items, return type, order group, status and dates. **QR and image blobs are never read.** |
| Desktop hub | `carnsi_apps_stats_v1`, `carnsi_apps_activity_v1`, IndexedDB `carnsi_apps_usage_db` | App usage counts and activity over time. |
| Nuggets | `ri-nuggets.js` seen state | Seen and unseen counts by category. |
| Paint | IndexedDB `rc-paint-autosave` | Metadata (exists, size, dimensions, last saved). Pixels are not analyzed because the analysis is text and numbers. |
| Everything else | Every other key in `PROTECTED_LOCALSTORAGE_KEYS` and `PROTECTED_IDB_NAMES` (hub settings, file trees, VM disks, installed apps, custom palettes, …) | A generic **catch-all adapter**: counts, sizes, last-modified and structure. It means no stored data is invisible to her. New keys added to the registry are picked up automatically. |
| Public apps | Pinball, Solitaire, HAR Analyzer | Local scores or stats only if they exist. Otherwise they are skipped. |

> [!NOTE]
> The exact value shapes of these keys are not documented. **Step 1 of the work (§9) is a discovery pass.** For each source, read the app's code, write down the schema, and capture it as a fixture in the adapter tests. Do not guess the schemas.

## 3. Privacy and security rules

These are requirements, not options. Memory reads the most sensitive data in the system.

1. **Consent per source.** The first time she is asked to look at data, a checklist appears (Calendar, To-Do, Typist, Travel, Returns, Usage, …), all **off by default**. The user toggles each source. The choices are stored in `rc_memory_prefs_v1`.
2. **Sign-in required for protected sources.** If no profile is signed in (guest mode), only in-memory guest data is available. If the session is locked, Memory says so and offers the existing login prompt. She never bypasses `RCSecureStore`.
3. **Vault data: only through an unlocked app.** The To-Do and Typist vaults are encrypted with the user's own passphrase, which the shell never sees. Memory does **not** collect, cache, brute-force or bypass that passphrase, and she does not read the vault ciphertext. Instead:
   - When the user has unlocked the vault inside the app, that app's `memory.snapshot` action (a `write: false` `RiApp` capability) returns the decrypted data **in memory** to Memory over the existing bridge. This is the app handing over data its owner already unlocked.
   - When the vault is locked or the app is closed, she says "Your To-Do vault is locked. Unlock it in To-Do and ask me again." and offers an **Open To-Do** button. Her analysis of that source then covers only the non-vault data.
   - Vault sources have a **separate consent toggle** ("Include vault contents"), off by default, with a one-line warning. Vault-derived text is never written to disk, never kept after the TTL (rule 5), and never used in idle chatter or in the "computer" animation.
   - Adapters read other data through `RCSecureStore`. They never touch raw `u:<id>:` ciphertext keys and never read other profiles.
4. **Read-only.** Every capability is registered with `write: false`. Memory cannot edit, delete, create or export anything. Acting on advice (e.g. "open Calendar to Friday") goes through the existing `RCRiBridge.openApp/openCalendar`.
5. **No raw-data persistence.** Snapshots live only in memory, with a short TTL (about 60 s). They are dropped on logout, lock, idle timeout and `pagehide` (the same events that zero `session.js`). Only the prefs key and the "met" flag are persisted.
6. **No network.** The CSP already blocks it (`connect-src` falls back to `default-src 'self'`). Do not add any `fetch` or external script.
7. **Safe rendering.** All data-derived text is set with `textContent`. Never use `innerHTML`.
8. **Register the new key.** Add `rc_memory_prefs_v1` and `rc_memory_met` to `PROTECTED_LOCALSTORAGE_KEYS` in `protected-apps.js`, then run `inventory.js` so the audit stays green.
9. **Sensitive-by-default wording.** Return amounts, task titles and locations are shown only when the user explicitly asks about that source. Idle chatter never quotes personal data.

## 4. Data and analysis layer

### `apps/system/mascot/memory-data.js` (adapters)

Exports `window.RCMemoryData` and `module.exports`:

```
SOURCES                      -> [{ id, label, protected, adapter }]
getEnabled(prefs)            -> ids the user allowed
collect(ids, deps)           -> Promise<{ [id]: { ok, locked?, error?, data } }>
```

- Each adapter has the signature `read(deps) -> Promise<NormalizedData>`. `deps` is injected (`{ storage, idb, bridge, now }`), so tests pass fakes and the module needs no globals.
- Prefer shell-side reads through `RCSecureStore` for localStorage and IndexedDB sources, because they work even when the app's window is closed. Use `RCRiBridge.sendToApp(slug, 'memory.snapshot')` only when the data exists only inside an open app. Each adapter has a 4 s timeout, matching the bridge.
- A failed adapter returns `{ ok: false, error }`. One bad source never breaks the others.
- Add a small `memory.snapshot` read action (`write: false`) in apps that already hold their own parsed data (Calendar, To-Do, Typist, Travel, Returns). It mirrors the existing `calendar.listEvents` pattern in `calendar-day.js`.

### `apps/system/mascot/memory-insights.js` (analysis, pure functions)

Exports `window.RCMemoryInsights` and `module.exports`. Every function takes the normalized data plus `now`, and returns `{ headline, facts: [...], suggestion? }`:

| Insight | Source(s) | Example output |
|---|---|---|
| `agenda` | Calendar | "3 events today, next is Dentist at 14:00. Friday is your busiest day this week." |
| `tasks` | To-Do | "12 open tasks, 4 completed this week. 2 look stale (older than 30 days)." |
| `typing` | Typist | "Average 68 WPM over the last 10 sessions, up 5 from the previous 10. Accuracy is steady at 96%." |
| `travel` | Travel | "14 places visited across 6 states. Nothing planned yet." |
| `returns` | Amazon Returns | "5 items awaiting return. The oldest was added 11 days ago." |
| `usage` | Desktop hub | "Most used this month: Calendar, Typist. Solitaire is unused." |
| `nuggets` | Nuggets | "You've seen 18 of 40 nuggets. Science has the most unseen." |
| `overview` | All enabled | Combines the headlines into a short daily briefing, ordered by urgency (today's events, then overdue tasks, then returns). |
| `crossLinks` | Multiple | Joins sources, e.g. "Your Friday trip overlaps 2 calendar events" or "Typing practice dropped in weeks with more than 6 meetings". Only reported when the data supports it. |

Rules for the insight code:
- Deterministic, with no randomness and no time reads except the injected `now`.
- Say "not enough data" instead of inventing a trend. Use minimum sample sizes (e.g. at least 5 typing sessions before reporting a trend).
- Plain English only. Numbers are rounded sensibly.
- A **question router** maps user phrasing to insights with keyword and intent matching. Reuse the deterministic matcher in `ri-helper.js` (`RCRiHelper` natural-date parser and intent matcher) and extend it rather than writing a second parser. Unknown questions get a menu of what she *can* answer.

## 5. Character and sprite

Memory is a 24×32 sprite, the same size as Ri.

**Palette** (fixed, not theme-tracked, like Ri):

| Key | Hex | Use |
|---|---|---|
| `.` | transparent | |
| `o` | `#1a0d0d` | outline |
| `k` | `#0d0b10` | black hair |
| `l` | `#2e2a3a` | hair sheen |
| `s` | `#b9805a` | warm brown skin |
| `t` | `#9a6544` | skin shade |
| `r` | `#c4161c` | red dress |
| `e` | `#8f0f14` | dress shade and folds |
| `f` | `#e8332f` | dress highlight and dupatta |
| `y` | `#e0a82e` | gold (border trim, jhumka earrings, bangles) |
| `b` | `#c0392b` | bindi |
| `w` | `#f4f4f8` | eye whites |

**Visual details:** long black hair in one braid over a shoulder with a center part. A floor-length red lehenga-style dress with a flared hem and gold border trim. A sheer red dupatta over one shoulder. A small bindi, gold jhumkas and one or two gold bangles. Keep it respectful and warm, drawn from common festive wear, and avoid caricature.

**Frames** (`MEMORY_FRAMES`, built from shared `HEAD_*` rows 0-12 and `BODY_*` rows 13-31 via `buildFrame`, as in `sprites.js`):

| Animation | Frames | Used for |
|---|---|---|
| `idle` | 2 | Breathing and dupatta sway. |
| `blink` | 1 | Random blinks. |
| `talk` | 2 | While the bubble is open. |
| `wave` | 2 | First greeting. |
| `think` | 2 | While adapters are collecting data (a "…" shows above her). |
| `pet` | 1 | A happy pose when a dog comes over to her (see §7). |
| `present` | 1 | Holds out a hand while showing an insight card. |
| `walk` | 4 | Roaming. Two-step skirt and braid sway, mirrored for left/right. |
| `sit_down` / `stand_up` | 2 each | Transition to and from the workstation. |
| `type` | 4 | Seated at the computer, alternating hand positions and glancing at the screen. |
| `read` | 2 | Seated, head tilted at the screen, with a tiny scroll. |
| `chat` | 2 | Standing and talking to Ri or a dog during roam interactions (uses the `talk` mouth frames). |

**Workstation prop** (`COMPUTER_FRAMES`, a separate small sprite, about 16×16, with its own palette entries for the desk, a chair and a dark monitor with a blue screen). The screen has 3-4 animated states, drawn from tiny pixel patterns only: scrolling lines of "data", a growing bar chart, a ticking line graph and a pie wedge. Keep the screen content **generic and decorative**. It never shows real user data, so it is safe to leave on screen and in screenshots.

Honour `prefers-reduced-motion`: she does not roam. She stays on `idle[0]`, and the workstation animation is a single static frame. Dog and Ri interactions are suppressed.

## 6. UI

### `apps/system/mascot/ri-memory.js` (sprite, state, draw)

```
PALETTE, WIDTH, HEIGHT, ANIMATIONS
createState(rng)            -> { x, y, mode, anim, frame, t, targetX, talking, thinking, facingLeft, visible, desk }
step(state, ctx, dt, rng)   -> roam state machine + animation timers
                               ctx = { floorY, vw, scale, ri: {x, w, active, climbing, chatting}, dogs: [{x, w, action}], busy }
draw(ctx2d, state, scale)   -> integer-scaled pixel draw (reuse the fillRect approach from ri-dogs.js), plus the workstation
getBounds(state, scale)     -> { left, top, width, height } for hitbox sync (follows her as she moves)
setTalking / setThinking / setPetted / interrupt
```

**Roam state machine** (`state.mode`), driven by an injected `rng` so tests are deterministic:

| Mode | Behaviour | Leaves when |
|---|---|---|
| `idle` | Stands, blinks, sways. | Random timer of 4-10 s, then picks a next mode. |
| `walk` | Walks to `targetX` along the floor line at a slower pace than Ri. Stays inside `[margin, vw - margin]` and clear of the taskbar. | Arrives, or is interrupted. |
| `visitRi` | Walks to a spot about one sprite-width from Ri, then plays `chat` and a small bubble exchange (§7). | Exchange finishes. |
| `visitDog` | Walks to a dog, plays a `pet`. | Dog leaves or 4 s pass. |
| `toDesk` | Walks to the workstation, then `sit_down`. | Seated. |
| `work` | At the workstation, loops `type` and `read` with random screen states for 8-25 s. | Timer ends, then `stand_up` and `idle`. |
| `talk` | Bubble open. She **stops, faces the user** and uses `talk`/`think`. Roaming is paused. | Bubble closes (plus a short cooldown). |

- **Random data work:** about every 30-90 s of roaming she has a chance to choose `toDesk`. She sets the workstation up beside her (the prop fades in on `sit_down` and out after `stand_up`, so it never occupies space permanently). If the user clicks her while she works, she stands up, then talks.
- She never roams while the login screen is open, Ri is off, or reduced motion is on.
- The hitbox follows `getBounds()` each frame. While she walks, the hitbox is still clickable, and a click puts her in `talk` mode and stops her.

### `apps/system/mascot/ri-memory-chat.js` (dialogue and analysis panel)

Exports `window.RCRiMemoryChat` with `open(anchor)`, `hide()`, `isOpen()`.

- A bubble like `ri-nugget-chat.js`, with a `role="dialog"` container and `aria-label="Memory"`. It closes on `Esc` or X.
- **Main menu:** buttons for *Daily briefing*, *My calendar*, *My tasks*, *Typing progress*, *Travel*, *Returns*, *App usage*, *Ask…*, and *Choose what Memory can see*.
- **Ask…** is a text input that goes through the question router in §4.
- Results render as a compact card: a headline, a bullet list of facts and optionally one suggestion with an **Open <app>** button. The button calls `RCRiBridge.openApp` or `openCalendar`.
- If a source is off, locked or empty, the card says so and offers the fix (enable, sign in, or "nothing to analyze yet").
- Shows the `think` animation and a "Looking through your <source>…" line while adapters run.
- Persist only `rc_memory_met` (full greeting once, then short lines) and `rc_memory_prefs_v1`.

## 7. Dogs and Ri interact with Memory

### Dogs

Modify `ri-dogs.js` so the dogs treat Memory as a second point of interest alongside Ri. Because she now roams, the director passes her **live** position each frame in a new optional `npc` field of the `ri` context:

```js
npc: { active, x, floorY, w, h, mode, talking, thinking, atDesk }   // x is the center, in CSS px
```

Dogs re-read `npc.x` every step and re-target if she moves more than about one dog-width from where they were heading.

New behaviours (all optional, all skipped when `npc.active` is false, so existing behaviour and tests are unchanged):

| Trigger | Dog behaviour |
|---|---|
| Idle for a while (random, ~10-20 s) | A dog trots over, sniffs near her feet, then sits and wags (reuses the `sniff`, `sit` and `idle` frames). |
| Memory's bubble opens (`talking`) | One dog sits beside her and wags. The other keeps its normal Ri behaviour. |
| Memory is `thinking` | Dogs tilt toward her and stay put, with no zoomies. |
| Fetch session | A dog sometimes drops the toy at Memory's feet instead of Ri's, and she plays the `pet` frame. |
| She is at the desk (`atDesk`) | A dog lies or sits beside the chair and watches. Occasionally it nudges her, and she looks down (`read` frame) and pets it. |
| She walks past a dog | The dog sometimes falls in and follows her for a few seconds, then wanders off. |
| Ri is climbing | Dogs keep barking up at Ri. This takes priority over Memory so the existing behaviour does not regress. Memory also stops and looks up at Ri. |

Implementation notes:
- Add `dog.npcState` (`null | 'approach' | 'sniff' | 'sit'`) and a cooldown timer to `makeDog`, and extend `step()` with a small `stepNpc(dog, npc, dt, rng)`. Reuse `pickFloorTarget` for the target X and `triggerBark` for the short happy bark.
- Make the stand-off distance depend on `dog.size` so the big dog does not overlap her sprite. Stop 1 dog-width from her.
- The `rng` parameter is already injected, so tests can drive it deterministically.
- Dogs never block her hitbox. They are drawn behind her, in the same canvas pass. Dog follow and approach logic must not push a dog beyond the screen edges or across Ri's own fetch/play session. Ri's sessions keep priority.
- Dogs and Memory both consult the same `npc`/`dogs` snapshot each frame, so neither needs a direct reference to the other. This keeps the modules independent and testable.
- Memory reacts back: when a dog arrives, she plays `pet` for about 1 s. `ri-memory.js` exposes `setPetted(state, durationMs)` for this, and the director calls it when `dogsMod` reports a dog in the `sit` state within her bounds. Add `dogs.getNpcVisit(state)` for this.

### Ri

Ri's code lives in `ri-director.js`. Add a small `memoryEncounter` controller there. It runs when the two are within a threshold distance and neither is climbing, dragged or mid-fetch, with a long cooldown (about 45-90 s):

| Encounter | What happens |
|---|---|
| Wave | Ri plays `wave` (existing `BODY_WAVE_*`), Memory plays `wave`. Both face each other. |
| Mini chat | Ri and Memory exchange 2-3 short lines in small speech bubbles reusing the `ri-nugget-chat.js` bubble style (e.g. Ri: "Beep boop. Any new data?" Memory: "Always. Come see the chart!"). Lines come from a small table in `ri-memory-chat.js`. **They never include user data.** |
| Show-and-tell | Ri walks over to her workstation while she works. She plays `present`, and the screen shows a generic chart. |
| Climb audience | When Ri starts a climb, Memory stops, faces the wall and plays a short clap using Ri's `clap` body pose idea. If a dog is barking, she looks at the dog. |
| Dragged / tossed | If the user tosses Ri near her, she plays a brief `surprised` face (reuse `HEAD_SURPRISED` ideas) and then returns to `idle`. |

Rules: Ri's existing state machine keeps full priority (login cameos, climbs, drags, fetch). The encounter only *requests* a pause through a `canInteract()` check, so no current behaviour changes. Ri's existing right-click helper menu is untouched. Add Memory shortcuts to it only if it is cheap (e.g. "Talk to Memory").

## 8. Edits to existing files

### `apps/index.html`
Add before `ri-director.js` (the director reads the globals at load, as it does for `RCRiDogs`):

```html
<script src="system/mascot/memory-data.js?v=1" defer></script>
<script src="system/mascot/memory-insights.js?v=1" defer></script>
<script src="system/mascot/ri-memory.js?v=1" defer></script>
<script src="system/mascot/ri-memory-chat.js?v=1" defer></script>
```
Bump the `ri-dogs.js`, `ri-director.js` and `ri.css` version query strings.

### `apps/system/mascot/ri-director.js`
1. Near L20, add `memoryMod`/`memoryState`.
2. In `ensureDesktopLayer()`, add `#ri-memory-hitbox` (a focusable `<button>`, `aria-label="Talk to Memory"`). A click, or Enter or Space, calls `RCRiMemoryChat.open`. There is no drag or ragdoll.
3. In the draw tick (next to `drawDogs`), step and draw Memory (passing Ri and dog positions), and sync her hitbox with `getBounds()` every frame. Pass the live `npc` into the dogs' `step` context and call `setPetted` on a dog visit. Call the new `memoryEncounter` controller (§7).
4. Start her at about `vw * 0.78` on the floor line. Roaming keeps her clear of the taskbar and, where possible, of desktop icons. Reserve a workstation spot near the bottom right and re-pick it on window resize.
5. Hide her and her hitbox when Ri is off or on the login screen. She follows the single *Show Ri* setting.
6. Close her bubble and clear snapshots on logout, lock and idle (hook the same events `session.js` uses).

### `apps/system/mascot/ri-dogs.js`
The `npc` context and the behaviours in §7.

### `apps/system/mascot/ri-bridge.js` / `apps.js`
Expose a read-only `getUserSources()` on the shell bridge if the adapters need it. Do not widen the allowlist beyond the existing `openApp` and `openCalendar` calls.

### App `memory.snapshot` actions
Calendar, To-Do, Typist, Travel and Returns, each a few lines using `RiApp.register` with `write: false`. Skip any app whose data the shell can already read directly.

### `apps/system/auth/protected-apps.js`
Add the two new keys (§3, rule 8).

### `apps/system/mascot/ri.css`
`.ri-memory-hitbox` (pointer cursor, `:focus-visible` outline), `.ri-memory-bubble`, and card styles (`.ri-memory-card`, `.ri-memory-facts`). Style through classes only because of the CSP.

### Docs
Update `apps/system/mascot/llms.txt`, `apps/system/auth/README.md` (a short "Memory reads these sources" note, because it touches the threat model) and the `llms.txt` files of apps that gain a `memory.snapshot` action.

## 9. Order of work

1. **Discovery.** Document the schema of each source in §2 and save a fixture for each under `apps/test/fixtures/memory/`.
2. **Sprite first.** Draw the palette and `idle` frames in `ri-memory.js`, add the sprite tests and review the pixel art before anything else.
3. **Remaining animations** (`walk`, `type`, `read`, `sit_down`/`stand_up`, `chat`, workstation prop), the roam state machine, `step`/`draw` and their tests.
4. **Director wiring** (placement, roaming context, hitbox following her, CSS), with no dialogue yet.
5. **Adapters** (`memory-data.js`, including the catch-all adapter and the vault handoff via the unlocked app), then **insights** (`memory-insights.js`), with fixture-based tests.
6. **Chat panel** (`ri-memory-chat.js`) with consent (including the separate vault toggle), the menu, the question router and result cards.
7. **Dogs ↔ Memory and Ri ↔ Memory** (§7) with tests.
8. **Docs, `protected-apps.js` keys, script tags**, and the full verification below.

## 10. Tests

Add to `apps/test/` using `node:test`.

| Test | Checks |
|---|---|
| Sprite validity | Every frame is `HEIGHT` rows × `WIDTH` columns and uses only `PALETTE` keys. |
| Colour guard | The palette has red (`r`) and black (`k`), and `idle[0]` uses both. |
| State and step | Many ticks never throw, `frame` stays in range, `getBounds()` is positive. Reduced motion stays on frame 0. |
| Adapters | Each adapter handles a normal fixture, empty data, malformed JSON, a locked store, and a timeout, and returns `ok:false` instead of throwing. |
| Vault safety | Memory never reads vault ciphertext keys and never asks for or stores a passphrase (assert on spies). Vault data is returned only by a fake unlocked-app `memory.snapshot`. A locked vault gives the "locked" result and no vault data. Vault text never reaches idle chatter, the workstation screen or storage. |
| Catch-all adapter | Every key in `PROTECTED_LOCALSTORAGE_KEYS` and `PROTECTED_IDB_NAMES` is covered by some adapter. A new key added to the registry is picked up with no code change. |
| Roam | With a seeded `rng`: she stays inside the screen bounds, leaves `idle` for `walk`, reaches `toDesk`, plays `type`/`read`, then returns to `idle`. A click during `work` stands her up and enters `talk`. Reduced motion never leaves `idle[0]`. |
| Ri encounter | `canInteract()` is false while Ri is climbing, dragged, in a fetch or on the login screen, and the cooldown is respected. Existing Ri tests are unchanged. |
| Read-only | No adapter calls `setItem`, `removeItem` or any `write: true` action. |
| Consent | With a source off, `collect` never calls its adapter. |
| TTL and wipe | Snapshots expire and are cleared on the lock/logout event. |
| Insights | Fixed fixtures and a fixed `now` give exact expected headlines. Fewer rows than the minimum sample gives "not enough data". |
| Router | Sample phrasings map to the right insight, and unknown input gives the menu. |
| Dogs ↔ NPC | With a seeded `rng` and `npc.active`, a dog reaches her, sniffs, then sits. With `npc.active=false`, output is identical to the current behaviour. When Ri is climbing, the dogs still bark at Ri. |
| Storage audit | `inventory.js` still passes with the new keys. |

Run `node --test apps/test/` plus the existing app test folders.

## 11. Manual verification

1. Serve the site (`python3 -m http.server`), open `/apps/` and sign in with a test profile that has data.
2. Memory appears beside Ri and the dogs. Her red dress, black hair, bindi, jewellery and dupatta are crisp at 1×, 2× and 3× scale.
3. Click her, or tab to her and press Enter. The consent checklist appears with everything off. Enable Calendar, then ask for the briefing and confirm it matches the Calendar app.
4. Repeat for each source. Locked sources and empty sources show the right message.
5. Sign out, then confirm her bubble closes and a fresh question does not return old data. Check guest mode as well.
6. Watch for a few minutes. Memory roams, waves and chats with Ri, visits and pets the dogs, and now and then sits at her computer. The dogs lie by her chair, and a dog sometimes follows her. While Ri climbs she watches and the dogs still bark at Ri. Her screen only ever shows generic charts.
7. Click her while she is walking and while she is working. Both stop her and open the bubble.
8. Lock the To-Do vault, then ask about tasks: she says it is locked and offers *Open To-Do*. Unlock it in the app, ask again, and the vault tasks are included. Close or lock it and confirm the data is gone after the TTL.
9. Confirm no console errors or CSP violations, and no network requests in the Network panel while she analyzes.
10. Turn Ri off. Memory, her hitbox, her workstation and her bubble all disappear.

## 12. Decisions and open questions

| Question | Default in this plan |
|---|---|
| Analysis engine | **Local rule-based code** (decided). |
| Which sources first? | All in §2, built in the order Calendar, To-Do, Typist, Travel, Returns, Usage, Nuggets. Each is independent. |
| Vault data (To-Do vault, Typist vault) | **Included, but only when the app is unlocked.** The vaults are encrypted with the user's own passphrase. Memory never collects or bypasses it. The unlocked app hands its data to her over the read-only bridge, with a separate consent toggle. When locked she asks the user to unlock it in the app. See §3, rule 3. |
| Paint and image data | Metadata only, because the analysis is text and numbers. |
| Consent | Per source, off by default, changeable any time. |
| Does she roam? | **Yes.** She roams, visits Ri and the dogs, and sometimes works at a computer prop (§5, §6). |
| Dialogue wording | Placeholder greeting and prompts. Needs your input on tone. |
