# Implementation Plan: "Memory" NPC

An interactive pixel-art NPC named **Memory**. She stands on the desktop next to Ri. Clicking her opens a dialogue bubble.

- **Look:** red dress, black hair, desi cultural styling.
- **Constraints:** no image assets (CSP-safe), vanilla JS in the existing IIFE/UMD style, and no new dependencies.

## 1. Existing code this builds on

| Area | File | What we reuse |
|---|---|---|
| Sprite format | `apps/system/mascot/sprites.js` | Palette-indexed string grids. Ri uses 24×32 frames and every row must use only palette keys. |
| Companion module pattern | `apps/system/mascot/ri-dogs.js` | Own palette and frames, `createState/step/draw` API, exported as `window.RCRiDogs` and `module.exports` for tests. |
| Canvas layer and loop | `ri-director.js` (`#ri-layer`, `desktopCtx`, scale, floor Y) | Draw Memory in the same loop that draws the dogs (around lines 573 and 831-842). |
| Clickable hitbox | `ri-director.js` (`#ri-hitbox`), `ri.css` (`.ri-hitbox`) | Pattern for a transparent `<button>` synced to a sprite's bounding box. |
| Speech bubble | `ri-nugget-chat.js`, `ri.css` | Bubble positioning, clamping, auto-dismiss and close button. Memory's bubble follows the same pattern. |
| Script loading | `apps/index.html` (lines ~951-958) | Versioned `defer` script tags. Load order matters. |
| Tests | `apps/test/ri-mascot.test.js` | `node:test` sprite validation. Memory gets the same checks. |

## 2. Character design

Memory is a 24×32 sprite, the same size as Ri so the two share a scale.

**Palette** (new, fixed, not theme-tracked, as with Ri):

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
| `f` | `#e8332f` | dress highlight |
| `y` | `#e0a82e` | gold (border trim, jhumka earrings, bangles) |
| `b` | `#c0392b` | bindi |
| `w` | `#f4f4f8` | eye whites |

**Visual details:**
- **Hair:** long black hair in a single braid over one shoulder, with a center part.
- **Dress:** floor-length red lehenga-style dress with a flared hem, a gold border trim at the hem and neckline, and a sheer dupatta (a lighter red `f` drape) over one shoulder.
- **Accessories:** a small red bindi, gold jhumka earrings and 1-2 gold bangles. At 24×32 these are only a few pixels each, so they must stay readable.
- **Tone:** respectful and warm, drawn from common traditional festive wear. Avoid caricature. Do not use a nose ring, a turban or other exaggerated markers.

**Frames** (`MEMORY_FRAMES`):

| Animation | Frames | Notes |
|---|---|---|
| `idle` | 2 | Breathing and a dupatta sway. |
| `blink` | 1 | Eyes closed. |
| `talk` | 2 | Mouth open and closed, played while the bubble is open. |
| `wave` | 2 | Played on the first greeting. |
| `walk` | 2 | Optional, only if roaming is enabled (see §7). |

Build frames from a shared `HEAD_*` (rows 0-12) and `BODY_*` (rows 13-31) split, as `sprites.js` does with `buildFrame`. This keeps the head variants cheap and the grids consistent.

## 3. New files

### `apps/system/mascot/ri-memory.js` (core)

Exports `window.RCRiMemory` and `module.exports` (for tests):

```
PALETTE, WIDTH, HEIGHT, ANIMATIONS
createState()                      -> { x, y, anim, frame, t, talking, facingLeft, visible }
step(state, ctx, dt)               -> advances animation and blink timers; ctx = { floorY, vw, scale, riX }
draw(ctx2d, state, scale)          -> paints the current frame with integer scaling
getBounds(state, scale)            -> { left, top, width, height } for hitbox sync
setTalking(state, bool)
```

- Reuse the `fillRect` per-pixel drawing approach from `ri-render.js` or `ri-dogs.js` rather than writing a new renderer.
- Honour `prefers-reduced-motion`: show only the static `idle[0]` frame, with no blink or sway.

### `apps/system/mascot/ri-memory-chat.js` (dialogue UI)

Exports `window.RCRiMemoryChat` with `open(anchorEl)`, `hide()` and `isOpen()`.

- A bubble built from `ri-nugget-chat.js`. It is positioned above her hitbox, clamped to the viewport, closes on `Esc` or the X button, and has an auto-dismiss timer.
- The bubble uses a `role="dialog"` container with an `aria-label` of "Memory".
- **All text is set with `textContent`, never `innerHTML`.**
- Dialogue is a small data table, kept at the top of the file:

```js
var LINES = {
  greet:  ["Namaste! I'm Memory. I keep track of things so you don't have to."],
  idle:   ["Want to hear something I remember?", "Chai break?"],
  topics: [
    { id: 'who',  label: 'Who are you?',   text: "I'm Memory. Ri is my friend. I like to remember the little things." },
    { id: 'ri',   label: 'Tell me about Ri', text: "Ri is the purple hexagon. Very polite, very good at climbing." },
    { id: 'tip',  label: 'Share a tip',    text: "…" }
  ],
  bye:    ["Phir milenge!"]
};
```

- Interaction: click opens the greeting plus 2-3 topic buttons. Choosing a topic shows its text, then "Back" and "Bye" buttons. "Bye" closes the bubble.
- A small amount of Hindi/Urdu flavour (Namaste, Phir milenge) is fine. Keep lines short, and write them in plain English with transliterated words so no special fonts are needed.
- **Persistence:** store `rc-memory-met` (a boolean) through the existing storage helper so the full greeting plays once and later visits use `idle` lines. Check how `ri-nuggets.js` persists its seen state and follow it. Do not call `localStorage` directly if a bridge exists.

## 4. Edits to existing files

### `apps/index.html`
Add before `ri-director.js`, so the director can read `root.RCRiMemory` at load time (this matches how `dogsMod` is read at `ri-director.js:20`):

```html
<script src="system/mascot/ri-memory.js?v=1" defer></script>
<script src="system/mascot/ri-memory-chat.js?v=1" defer></script>
```
Bump the `ri-director.js` and `ri.css` version query strings too.

### `apps/system/mascot/ri-director.js`
1. Near line 20, add `var memoryMod = root.RCRiMemory; var memoryState = memoryMod ? memoryMod.createState() : null;`.
2. In `ensureDesktopLayer()`, create a second hitbox button, `#ri-memory-hitbox`, next to `#ri-hitbox`.
   - A **left click** opens `RCRiMemoryChat` (unlike Ri, whose left click does nothing).
   - **Keyboard:** the button is focusable and Enter or Space also triggers the click. Give it `aria-label="Talk to Memory"`.
   - **No drag and no ragdoll** handlers.
3. In the main draw tick (around lines 831-842, next to `dogsMod.step/draw`), call `memoryMod.step(...)` and `memoryMod.draw(...)`. Then sync the hitbox with `getBounds()`.
4. **Placement:** stand Memory at the floor line, offset to the side of Ri's roam area (e.g. `x = vw * 0.78`). Do not let her overlap the taskbar or desktop icons.
5. **Hide rules:** hide her and her hitbox whenever Ri is hidden, in `currentMode === 'off'`, or on the login screen. This reuses the same *Show Ri* flag so the user has one setting.
6. Do not draw her while the dogs "fetch" or climb sequences run. Her layer should simply sit idle behind them.

### `apps/system/mascot/ri.css`
Add `.ri-memory-hitbox` (copy `.ri-hitbox` but with `cursor: pointer` and no drag styling), `.ri-memory-bubble` (copy `.ri-nugget-*` bubble rules), and a visible `:focus-visible` outline.

### Docs
- `apps/system/mascot/llms.txt`: add `ri-memory.js` and `ri-memory-chat.js` to the Files list and update the one-line description.
- Mention the NPC in `README.md` only if it already lists the mascot's features.

## 5. Tests (`apps/test/ri-mascot.test.js`)

Add to the existing file, using `node:test`:

1. **Sprite validity:** every frame is `HEIGHT` rows × `WIDTH` columns and only uses `PALETTE` keys. This is the same loop as the Ri test.
2. **Palette check:** it contains a red (`r`) and a black (`k`) entry, and the first sprite frame uses both. This guards against the "red dress, black hair" requirement being broken by accident.
3. **State and step:** `createState()` then `step()` for many ticks never throws, `frame` stays in range and `getBounds()` returns positive integers.
4. **Reduced motion:** with the flag set, the animation stays on frame 0.
5. **Dialogue data:** every topic has a non-empty `id`, `label` and `text`, and ids are unique.

Run with `node --test apps/test/ri-mascot.test.js`.

## 6. Verification

1. Run the tests above and fix any failures.
2. Serve the site (`python3 -m http.server`), open `/apps/`, log in or continue as guest, and confirm:
   - Memory appears next to Ri with a red dress, black hair, bindi, gold jewellery and a dupatta, and her sprite is crisp at 1×, 2× and 3× scale.
   - Clicking her opens the bubble, topics work, and `Esc` or X closes it.
   - Tab to her hitbox and press Enter to open it.
   - Windows and desktop icons still sit above her, and the taskbar is not covered.
   - Turning Ri off hides Memory and her hitbox.
   - The first visit shows the full greeting and later visits show the short one.
   - The console shows no CSP violations. This is why no inline styles or scripts are allowed, so set styles through CSS classes or `element.style` as `ri-nugget-chat.js` does.
3. Take a screenshot to check that the sprite reads clearly.

## 7. Decisions and open questions

| Question | Default in this plan |
|---|---|
| Does Memory roam, or stand still? | **Stand still.** It is simpler and keeps the hitbox stable. Walking is a later add-on (`walk` frames). |
| Where does she appear? | Desktop only, not the login screen. |
| What does she say? | Short static dialogue. The real topics and tips need your input. |
| Should she be tied to an app (e.g. Nugget or Calendar)? | **No.** The name "Memory" suggests she could recall nuggets or calendar items later, but that needs the `RiApp` bridge and is out of scope here. |
| Setting to toggle her separately from Ri? | **No.** She follows the *Show Ri* setting. |

## 8. Order of work

1. Draw the palette and the `idle` frames in `ri-memory.js`, then add the sprite tests. Review the pixel art first, since it is the riskiest part.
2. Add the remaining animations, `step`/`draw`, and their tests.
3. Wire up the director, the hitbox and the CSS (placement only, no dialogue yet).
4. Add `ri-memory-chat.js` with the dialogue and persistence.
5. Update `index.html` script tags, `llms.txt` and the docs, then run the manual verification.
