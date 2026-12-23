# Pinball — Implementation Plan

A retro, canvas-based pinball app for `carn.si/apps/pinball/`. It takes its look and feel from Windows XP **3D Pinball: Space Cadet**. The player can switch between **three pinballs**, each with different physics.

## 1. Goals and non-goals

**Goals**
- Old-school, single-table pinball: plunger launch, two flippers, bumpers, ramps, drop targets, tilt, 3 balls per game.
- Space Cadet look: a tall, angled, dark-space table on the left, and a fixed side panel on the right. The side panel holds the title card, `BALL n`, player number, a segmented score readout, and a message ticker (e.g. "Hit Mission Targets To Select Mission").
- Three selectable balls that visibly and physically differ.
- Fits the existing apps conventions: static, no build step, strict CSP, no network, no dependencies.

**Non-goals (v1)**
- True 3D rendering. The "3D" look is a pseudo-perspective 2D canvas.
- Multiplayer, online leaderboards, or copying Microsoft/Cinematronics art, audio, or table layout. All art and sound are original or procedurally generated.

## 2. The three pinballs

| Ball | Mass | Radius | Restitution | Gravity feel | Look | Trade-off |
|---|---|---|---|---|---|---|
| **Steel** (default) | 1.0 | 10 | 0.55 | Normal | Chrome gradient | Balanced |
| **Brass** | 1.6 | 11 | 0.40 | Heavy, falls fast, resists bumper kicks | Gold gradient | Stable, but hard to nudge; bumpers give a lower score multiplier |
| **Glass** | 0.6 | 9 | 0.75 | Floaty, very bouncy | Translucent blue with highlight | Chaotic and fast; bumpers give a 1.5× score |

- Selection UI: a "BALL" selector (three buttons with mini SVG previews) in the side panel. It can only change **between balls or on the title screen**, never mid-flight. The choice is saved in `localStorage` (`pinball.ball`).
- Keyboard: `1`/`2`/`3` selects a ball when allowed.
- Ball parameters live in one `BALLS` constant object in `assets/js/config.js`. The physics reads from it, so adding a fourth ball means adding one entry.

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
      config.js         # BALLS, table constants, scoring
      physics.js        # pure functions: integrate, collide (no DOM)
      table.js          # table geometry data + entity classes
      render.js         # canvas drawing, perspective, sprites
      input.js          # keyboard, touch, gamepad (optional)
      audio.js          # WebAudio synthesized SFX
      ui.js             # side panel, ball selector, messages, DMD-style score
      main.js           # game loop, state machine, wiring
  test/
    physics.test.js     # Node tests for pure physics, like solitaire/test/game.test.js
```

Constraints from the existing CSP (`default-src 'none'; script-src 'self'; img-src 'self' data:`):
- No inline scripts, no `eval`, no external assets other than Google Fonts.
- Audio is synthesized with WebAudio, so no media files are needed. If audio files are added later, add `media-src 'self'`.
- Link `../../css/loader.css` and include the `app-back-link` (`< /`) like Solitaire.

## 4. Layout and visual style

- Two-column layout like the reference screenshot:
  - **Left (about 60% of the width):** the table canvas. Logical size is 400×800 and it scales to fit the height. A CSS `perspective`/`rotateX` of about 12° (or a manual vertical squeeze in the renderer) gives the tilted, tapered look.
  - **Right:** a bordered panel with three stacked boxes, drawn like the screenshot:
    1. Title card, "Pinball Space Cadet"-style, with `BALL n` at the bottom right.
    2. Score row: player number `1` plus a 7-segment-style score. Use the `VT323` font (already loaded by the hub) or a CSS-drawn segment display. The score is zero-padded and glows blue/white.
    3. Message ticker box (3 lines of blue pixel text) for mission and status messages.
- Palette: deep navy and purple table, red/orange rail accents, yellow rollover lights, white/cyan highlights. Bevelled grey frame around the panel boxes.
- Table art is drawn procedurally on an offscreen canvas at load: starfield, nebula blobs (radial gradients), a central "planet" circle with a ring, and rails and guides as thick coloured strokes. The result is cached and blitted every frame, with dynamic items (lights, bumpers, ball, flippers) drawn on top.
- Responsive: below 700px wide, the panel moves under the table and touch zones appear (see Controls).
- Respects `prefers-reduced-motion` (no screen shake or flashing lights).

## 5. Table design

Original layout, inspired by Space Cadet's structure (not a copy):

- **Outer walls and top arch** (arc segments).
- **Plunger lane** on the right, with a one-way gate at the top.
- **Three pop bumpers** in the upper-middle (round, kick the ball radially, light up, +500).
- **Slingshots** (2) above the flippers (triangular kickers, +100).
- **Two flippers**, bottom-left and bottom-right, with inlane/outlane guides.
- **Left ramp** (a lane that, once entered, pays +2000 and advances a mission) and a **right orbit lane**.
- **Drop targets**: a bank of 3 "mission targets". Hitting all 3 selects the next mission and shows its message.
- **Rollover lanes** (3 at the top, 2 at the inlanes). Lighting all 3 gives a ×2 bonus multiplier (up to ×5).
- **Center "planet" kicker hole**: captures the ball for 1s, awards 5000, and relaunches it.
- **Drain** with a centre post.

Table geometry is stored as data in `table.js`: line segments, arcs, and circles, each with a type (`wall`, `bumper`, `sling`, `target`, `rollover`). The renderer and physics both read the same data.

## 6. Physics

Custom 2D engine, with no libraries. All logic is in `physics.js` as pure functions so it can be tested in Node.

- **Fixed timestep:** 120 Hz simulation with an accumulator. Rendering is on `requestAnimationFrame`. Each step may be split into a few substeps (max 4) based on ball speed, to prevent tunnelling.
- **Integration:** semi-implicit Euler. `v += g·dt`, where `g` is the table-tilt gravity (about 6.5° incline). `x += v·dt`. Speed is capped at a maximum.
- **Collisions:**
  - Ball vs. line segment (closest point, reflect about the normal, apply restitution, and add a small tangential friction).
  - Ball vs. circle (bumpers and posts). Bumpers add an outward impulse of `kick / ball.mass`.
  - Ball vs. arc (treated as a circle with an angular range).
- **Flippers:** a rotating segment with an angular velocity.
  - Rest angle −30°, active angle +30°, swing time about 80 ms.
  - On contact, the ball's velocity is `v_ball + ω × r` at the contact point, so flipper speed and contact distance from the pivot matter.
  - The ball is pushed out of penetration. Flippers cannot swing through a ball that is pinned against a wall.
- **Plunger:** holding Space charges the spring (0–100%) and releasing launches the ball with `v = power · maxLaunch / ball.mass^0.5`.
- **Nudge:** `Z`/`/` or the arrow keys shift the table (an impulse on the ball). Three nudges in 5s trigger **TILT**, which disables the flippers until the ball drains.
- Each ball type scales `mass`, `radius`, and `restitution`. Gravity is shared, but `mass` modifies the bumper and sling kick.

## 7. Game state machine

`ATTRACT → READY (plunger) → PLAYING → DRAIN → BONUS → (next ball | GAME_OVER)`

- 3 balls per game, with an extra ball for reaching a score threshold (e.g. 100,000).
- **Ball save:** during the first 10s after launch, a drained ball is returned.
- **Score** is stored as an integer and rendered with commas. `HIGH SCORE` is kept per ball type in `localStorage` (`pinball.high.steel|brass|glass`).
- **Missions (v1 has 3):** a message ticker shows the objective ("Hit Ramp 3 Times", "Light All Rollovers", "Clear Drop Targets") and a reward. Mission state lives in a small state object in `main.js`.
- **Pause:** `P` or `Esc`. The game auto-pauses on `visibilitychange`.

## 8. Controls

| Action | Keyboard | Touch |
|---|---|---|
| Left flipper | `Z` or `←` | Left half of the screen |
| Right flipper | `/` or `→` | Right half of the screen |
| Plunger | `Space` (hold, release) | Hold/release the plunger button |
| Nudge | `X` (left), `.` (right), `↑` (up) | Two-finger tap |
| Select ball | `1` `2` `3` | Ball selector buttons |
| Pause | `P` / `Esc` | Pause button |
| New game | `N` / `F2` | New Game button |

Add `touch-action: none` on the canvas and handle `pointerdown`/`pointerup` per pointer ID, so both flippers can be held at once.

## 9. Audio

`audio.js` synthesizes all sounds with WebAudio (oscillators + noise bursts + envelopes): flipper clack, bumper "bong", slingshot, target hit, rollover blip, plunger thud, drain, and a short mission jingle. It starts only after the first user gesture. There is a mute toggle (`M`) that is saved in `localStorage`. A master gain is set to a low default.

## 10. Hub integration

Update these existing files so the app is discoverable:

1. [`apps/apps.js`](../apps.js):
   - Add `'pinball': 'Pinball'` to the display-name map.
   - Add a description to `APP_DESCRIPTIONS`: *"Old-school pinball with a Space Cadet-style table, flippers, bumpers, missions, and three selectable balls."*
   - Add `'pinball': ['Application', 'Game']` to `APP_TAGS`.
   - Add `{ slug: 'pinball', entry: 'index.html', source: 'FALLBACK' }` to `OFFLINE_FALLBACK_APPS`.
   - Add a pixel-art icon `case 'pinball':` in the 16×16 SVG icon switch (a ball plus a flipper).
   - Add `apps/pinball/index.html`, `llms.txt`, and `sitemap.xml` to the file inventory list (near line 6583).
2. [`apps/llms.txt`](../llms.txt) and [`/llms.txt`](../../llms.txt): add a Pinball entry.
3. [`apps/sitemap.xml`](../sitemap.xml) and [`/sitemap.xml`](../../sitemap.xml): add the `https://carn.si/apps/pinball/sitemap.xml` entry.
4. Optional: add `apps/previews/pinball.svg` for the hub preview.

## 11. Implementation phases

| # | Phase | Output | Done when |
|---|---|---|---|
| 1 | Scaffold | `index.html`, `styles.css`, favicon, `llms.txt`, `sitemap.xml`, back link, loader CSS | Page loads under the CSP with no console errors |
| 2 | Physics core | `config.js`, `physics.js`, `test/physics.test.js` | Node tests pass: ball vs. wall, bumper, flipper, no tunnelling at max speed |
| 3 | Table and renderer | `table.js`, `render.js`, cached background | The table is drawn, and the ball falls and bounces off walls |
| 4 | Flippers and plunger | `input.js`, flipper physics | The ball can be launched and kept in play for a while |
| 5 | Game rules | `main.js` states, scoring, balls, bonus, tilt, ball save | A full 3-ball game runs to GAME_OVER |
| 6 | Side panel and ball selector | `ui.js`, ticker, segment score | The three balls can be selected, and each plays differently |
| 7 | Audio and polish | `audio.js`, lights, screen shake, pause, mute | SFX work, and no gesture warnings |
| 8 | Mobile and a11y | Touch zones, ARIA live score, focus styles, reduced motion | Playable on a phone; the score is announced politely |
| 9 | Hub integration | Section 10 edits | The app shows in the hub with an icon and launches |

## 12. Testing and verification

- **Unit (Node):** `node apps/pinball/test/physics.test.js`, covering:
  - Reflection and energy loss for each ball type.
  - Substep tunnelling at the speed cap.
  - Flipper impulse increases with the contact distance from the pivot.
  - Ball parameters (`BALLS`) produce a measurable difference (e.g. the glass ball rebounds higher than the brass ball).
- **Manual:** play a full game with each ball. Check tilt, ball save, pause on tab blur, and resizing.
- **Performance:** hold 60 fps on a mid-range laptop. The physics budget is under 2 ms per frame. Pre-render all static art.
- **Cross-browser:** Chrome, Safari, and Firefox, plus iOS Safari for touch and audio unlock.
- **CSP:** open the DevTools console and confirm there are no violations.

## 13. Risks and open questions

- **Flipper feel** is the hardest part and needs iteration. The tuning constants live in `config.js`.
- **Perspective look:** CSS `rotateX` blurs input mapping. Prefer rendering the perspective in-canvas, or do the inverse mapping if CSS is used.
- **Branding:** the Space Cadet name, art, and layout are Microsoft/Cinematronics property. This app uses an original title (e.g. "Pinball: Cosmic Cadet") and original art in the same style.
- **Open question:** by "three different pinballs", is it **three ball types** (as planned here) or **three tables**? If it is tables, Sections 2 and 5 would change to three table data files that share one engine.
