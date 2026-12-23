# Pinball — Implementation Plan

A retro, canvas-based pinball app for `carn.si/apps/pinball/`. It takes its look and feel from Windows XP **3D Pinball: Space Cadet**. The player can switch between **three different tables**, and all three share one physics engine and one game-rules layer.

## 1. Goals and non-goals

**Goals**
- Old-school pinball: plunger launch, two flippers, bumpers, ramps, targets, tilt, 3 balls per game.
- Space Cadet look: a tall, angled table on the left, and a fixed side panel on the right. The side panel holds the title card, `BALL n`, player number, a segmented score readout, and a message ticker (e.g. "Hit Mission Targets To Select Mission").
- Three tables, each with its own theme, layout, missions, and high score.
- Fits the existing apps conventions: static, no build step, strict CSP, no network, no dependencies.

**Non-goals (v1)**
- True 3D rendering. The "3D" look is a pseudo-perspective 2D canvas.
- Multiplayer, online leaderboards, or copying Microsoft/Cinematronics art, audio, or table layout. All art and sound are original or procedurally generated.
- Multiple ball types. There is one steel ball (radius 10, mass 1.0, restitution 0.55).

## 2. The three tables

Each table is a data file (`tables/<id>.js`) that exports geometry, theme colours, rules, and missions. The engine never hard-codes a table.

| | **Cosmic Cadet** (default) | **Wild West Saloon** | **Haunted Manor** |
|---|---|---|---|
| Theme | Deep space, purple/navy, planet and nebula | Desert sunset, wood and brass, sheriff stars | Night, fog, purple/green glow, bats |
| Difficulty | Easy | Medium | Hard |
| Gravity (incline) | 6.5° | 7° | 7.5° |
| Layout focus | 3 pop bumpers, left ramp, right orbit, centre planet kicker | 2 pop bumpers, a saloon-door spinner, a 4-bank drop-target "shootout", a bank vault kicker | 4 small bumpers, a narrow upper loop, a crypt trapdoor that holds the ball, narrower flipper gap |
| Signature mechanic | Mission selection by hitting 3 targets | "Wanted" posters: hit all 4 targets, then the vault pays a jackpot | Lock-and-multiball: lock 2 balls in the crypt, then 3-ball multiball |
| Music/SFX palette | Synth bleeps | Plucky twang tones | Low drones and chimes |
| Ball save | 10s | 8s | 6s |

- **Selection UI:** a table selector on a title/attract screen and in the side panel: three buttons, each with a small canvas thumbnail. Changing the table restarts the game, so a confirm prompt is shown if a game is in progress.
- **Persistence:** the last table is saved in `localStorage` (`pinball.table`). High scores are per table (`pinball.high.cosmic|saloon|manor`).
- Keyboard: `1`/`2`/`3` selects a table on the attract screen.
- Tables are registered in `tables/index.js` as an ordered list, so adding a fourth table means adding one file and one list entry.

### Shared table elements (all tables)
Outer walls and a top arch, a right-side plunger lane with a one-way gate, 2 flippers with inlane/outlane guides, 2 slingshots, a drain, rollover lanes (completing them raises the bonus multiplier up to ×5), and a ball save.

### Table data format
```js
export default {
  id: 'cosmic', name: 'Cosmic Cadet', gravityDeg: 6.5,
  theme: { bg: [...], accent: '#...', rail: '#...', art: drawBackground },
  walls:   [{ type: 'line', x1, y1, x2, y2 } /* or 'arc' */],
  bumpers: [{ x, y, r, kick, score }],
  slings:  [...], targets: [...], rollovers: [...], kickers: [...], spinners: [...],
  flippers: { left: {...}, right: {...} },
  plunger: {...}, drain: {...},
  missions: [{ id, text, goal, reward }],
  rules(state, event) { /* table-specific scoring and mechanics */ }
};
```
Each table's special mechanic (Section 7) lives in its own `rules()` hook, so the shared engine stays table-agnostic.

## 3. File layout

Matches `apps/solitaire/`.

```
apps/pinball/
  index.html            # shell, CSP, canvas + side panel
  llms.txt              # app description for LLM crawlers
  sitemap.xml           # single <url> entry
  implementationplan.md # this file
  assets/
    favicon.svg
    styles.css          # layout, panel fonts, scaling
    js/
      config.js         # ball constants, timing, scoring defaults
      physics.js        # pure functions: integrate, collide (no DOM)
      render.js         # canvas drawing, perspective, sprites, cached background
      input.js          # keyboard, touch, gamepad (optional)
      audio.js          # WebAudio synthesized SFX, per-table palettes
      ui.js             # side panel, table selector, messages, segment score
      game.js           # state machine, scoring, missions, multiball
      main.js           # game loop and wiring
      tables/
        index.js        # ordered table registry
        cosmic.js
        saloon.js
        manor.js
  test/
    physics.test.js     # Node tests for pure physics, like solitaire/test/game.test.js
    tables.test.js      # validates every table's data
```

Constraints from the existing CSP (`default-src 'none'; script-src 'self'; img-src 'self' data:`):
- No inline scripts, no `eval`, no external assets other than Google Fonts.
- Audio is synthesized with WebAudio, so no media files are needed.
- Link `../../css/loader.css` and include the `app-back-link` (`< /`) like Solitaire.
- Use ES modules (`<script type="module" src="...">`), which `script-src 'self'` allows.

## 4. Layout and visual style

- Two-column layout like the reference screenshot:
  - **Left (about 60% of the width):** the table canvas. Logical size is 400×800 and it scales to fit the height. Perspective is drawn in-canvas (a vertical squeeze and taper) for the tilted look.
  - **Right:** a bordered panel with three stacked boxes, as in the screenshot:
    1. Title card with the table's name and art, and `BALL n` at the bottom right.
    2. Score row: player number `1` plus a 7-segment-style score (`VT323` font, which the hub already loads). It is zero-padded and glows.
    3. Message ticker box (3 lines of pixel text) for mission and status messages.
- Panel chrome is the same for all tables (bevelled grey frame). The **theme colours, title art, and table background change per table.**
- Table art is drawn procedurally on an offscreen canvas when the table loads: for Cosmic, a starfield, nebula gradients, and a planet; for Saloon, wood planks, wanted posters, and a sunset; for Manor, a fog gradient, a moon, and bat silhouettes. The result is cached, with the dynamic items (lights, bumpers, ball, flippers) drawn on top each frame.
- Responsive: below 700px wide, the panel moves under the table and touch zones appear.
- Respects `prefers-reduced-motion` (no screen shake or flashing lights).

## 5. Physics

Custom 2D engine, shared by all tables. All logic is in `physics.js` as pure functions so it can be tested in Node.

- **Fixed timestep:** 120 Hz simulation with an accumulator. Rendering is on `requestAnimationFrame`. Each step is split into up to 4 substeps based on ball speed, to prevent tunnelling.
- **Integration:** semi-implicit Euler, `v += g·dt` where `g` comes from the table's `gravityDeg`. Speed is capped.
- **Collisions:**
  - Ball vs. line segment (closest point, reflect about the normal, apply restitution, and add small tangential friction).
  - Ball vs. circle (bumpers and posts). Bumpers add an outward impulse of `kick`.
  - Ball vs. arc (a circle with an angular range).
  - Spinners and one-way gates are line segments with a flag or a rotation state.
- **Flippers:** a rotating segment with an angular velocity.
  - Rest angle −30°, active angle +30°, swing time about 80 ms.
  - On contact, the ball's velocity is `v_ball + ω × r` at the contact point, so the contact distance from the pivot matters.
  - The ball is pushed out of penetration.
- **Plunger:** holding Space charges the spring (0–100%) and releasing launches the ball.
- **Nudge:** an impulse on the ball. Three nudges in 5s trigger **TILT**, which disables the flippers until the ball drains.
- **Multiball (Manor):** the physics step takes an array of balls, so there is no single-ball assumption anywhere in the engine. Ball-to-ball collisions are not simulated, and balls pass through each other. This is a deliberate shortcut.

## 6. Game state machine

`ATTRACT (table select) → READY (plunger) → PLAYING → DRAIN → BONUS → (next ball | GAME_OVER)`

- 3 balls per game, with an extra ball at a table-defined score threshold.
- **Ball save:** a table-defined time after launch, in which a drained ball is returned.
- **Score** is an integer rendered with commas. `HIGH SCORE` is saved per table.
- **Pause:** `P` or `Esc`. The game auto-pauses on `visibilitychange`.
- The engine calls `table.rules(state, event)` for events such as `bumperHit`, `targetHit`, `rolloverComplete`, `kickerEnter`, and `drain`. The rules return score changes, light changes, and ticker messages.

## 7. Table missions and special mechanics

- **Cosmic Cadet:** hit all 3 mission targets to select a mission, shown in the ticker ("Hit Ramp 3 Times", "Light All Rollovers", "Clear Drop Targets"). Completing one pays a reward and clears the targets. The centre planet kicker holds the ball for 1s and awards 5,000.
- **Wild West Saloon:** hit the 4 "Wanted" targets to open the vault. The next ball into the vault kicker wins a jackpot, which starts at 10,000 and grows with every spinner spin. After a jackpot, the targets reset.
- **Haunted Manor:** the crypt trapdoor locks a ball (up to 2). On the third lock, a 3-ball multiball starts with a 30s ball save, with doubled bumper scores. Ending multiball (down to one ball) returns to normal play.

## 8. Controls

| Action | Keyboard | Touch |
|---|---|---|
| Left flipper | `Z` or `←` | Left half of the screen |
| Right flipper | `/` or `→` | Right half of the screen |
| Plunger | `Space` (hold, release) | Hold/release the plunger button |
| Nudge | `X` (left), `.` (right), `↑` (up) | Two-finger tap |
| Select table | `1` `2` `3` (attract screen) | Table selector buttons |
| Pause | `P` / `Esc` | Pause button |
| New game | `N` / `F2` | New Game button |
| Mute | `M` | Mute button |

Add `touch-action: none` on the canvas and handle `pointerdown`/`pointerup` per pointer ID, so both flippers can be held at once.

## 9. Audio

`audio.js` synthesizes all sounds with WebAudio (oscillators + noise bursts + envelopes): flipper clack, bumper "bong", slingshot, target hit, rollover blip, plunger thud, drain, and a mission jingle. Each table supplies a palette (waveform type, base pitch, and scale), so the same events sound different per table. It starts only after the first user gesture. The mute toggle is saved in `localStorage`, and the master gain defaults low.

## 10. Hub integration

Update these existing files so the app is discoverable. **This plan itself changes no code.** These edits happen during implementation.

1. [`apps/apps.js`](../apps.js):
   - Add `'pinball': 'Pinball'` to the display-name map.
   - Add a description to `APP_DESCRIPTIONS`: *"Old-school pinball with a Space Cadet-style layout, flippers, bumpers, missions, and three selectable tables."*
   - Add `'pinball': ['Application', 'Game']` to `APP_TAGS`.
   - Add `{ slug: 'pinball', entry: 'index.html', source: 'FALLBACK' }` to `OFFLINE_FALLBACK_APPS`.
   - Add a pixel-art icon `case 'pinball':` in the 16×16 SVG icon switch.
   - Add `apps/pinball/index.html`, `llms.txt`, and `sitemap.xml` to the file inventory list (near line 6583).
2. [`apps/llms.txt`](../llms.txt) and [`/llms.txt`](../../llms.txt): add a Pinball entry.
3. [`apps/sitemap.xml`](../sitemap.xml) and [`/sitemap.xml`](../../sitemap.xml): add the `https://carn.si/apps/pinball/sitemap.xml` entry.
4. Optional: add `apps/previews/pinball.svg` for the hub preview.

## 11. Implementation phases

| # | Phase | Output | Done when |
|---|---|---|---|
| 1 | Scaffold | `index.html`, `styles.css`, favicon, `llms.txt`, `sitemap.xml`, back link, loader CSS | Page loads under the CSP with no console errors |
| 2 | Physics core | `config.js`, `physics.js`, `test/physics.test.js` | Node tests pass: ball vs. wall, bumper, flipper, no tunnelling at max speed |
| 3 | Table format and Cosmic Cadet | `tables/index.js`, `tables/cosmic.js`, `render.js` | The table is drawn, and the ball falls and bounces off walls |
| 4 | Flippers and plunger | `input.js`, flipper physics | The ball can be launched and kept in play |
| 5 | Game rules | `game.js` states, scoring, balls, bonus, tilt, ball save | A full 3-ball game runs to GAME_OVER on Cosmic |
| 6 | Side panel and table selector | `ui.js`, ticker, segment score, thumbnails | Table switching works and the high scores are saved per table |
| 7 | Saloon table | `tables/saloon.js`, spinner, vault jackpot | A full game is playable on Saloon with no engine changes beyond the new element types |
| 8 | Manor table | `tables/manor.js`, trapdoor lock, multiball | Multiball starts and ends correctly |
| 9 | Audio and polish | `audio.js` palettes, lights, screen shake, pause, mute | SFX work with no gesture warnings |
| 10 | Mobile and a11y | Touch zones, ARIA live score, focus styles, reduced motion | Playable on a phone; the score is announced politely |
| 11 | Hub integration | Section 10 edits | The app shows in the hub with an icon and launches |

## 12. Testing and verification

- **Unit (Node):** `node apps/pinball/test/physics.test.js` covers reflection and energy loss, substep tunnelling at the speed cap, flipper impulse versus contact distance, and multiball with 3 balls.
- **Table validation (`tables.test.js`):** for every registered table, check that:
  - Required fields exist.
  - All coordinates fall inside the 400×800 field.
  - The plunger lane connects to the playfield.
  - Both flippers can reach the drain-side guides.
  - There is no wall overlap that could trap a ball.
- **Manual:** play a full game on each table. Check tilt, ball save, pause on tab blur, resizing, and switching tables mid-game.
- **Performance:** hold 60 fps on a mid-range laptop. The physics budget is under 2 ms per frame, with 3 balls on Manor included. Pre-render all static art.
- **Cross-browser:** Chrome, Safari, and Firefox, plus iOS Safari for touch and audio unlock.
- **CSP:** open the DevTools console and confirm there are no violations.

## 13. Risks and open questions

- **Flipper feel** is the hardest part and needs iteration. The tuning constants live in `config.js`.
- **Three tables is about 3× the content.** The riskiest part of the schedule is hand-tuning geometry. Mitigation: ship Cosmic first (phase 3–6), and treat Saloon and Manor as separable follow-ups. A table-preview debug mode (drawing collision geometry over the art) is worth building early.
- **Multiball without ball-to-ball collisions** may feel odd, but it avoids a lot of complexity.
- **Branding:** the Space Cadet name, art, and layout are Microsoft/Cinematronics property. This app uses original table names and art in the same style.
- **Open questions:** (1) Should the Saloon and Manor mechanics be as described, or simpler (just a different layout and theme)? (2) Is a title-screen table picker enough, or do you also want to switch tables from the side panel mid-game?
