# Tutorial Implementation Plan — Pinball

## Application Summary

Pinball (`apps/pinball/`) is a zero-dependency retro arcade HTML5 Canvas pinball game featuring a 120 Hz fixed-timestep custom 2D physics engine, three selectable tables (**Cosmic Cadet**, **Wild West Saloon**, **Haunted Manor**), procedural WebAudio synthesizers, bevelled Space Cadet-inspired side panel chrome, responsive keyboard/multi-touch input, and per-table `localStorage` high scores.

## Mascot Presentation: Professor Ri

Whenever Pinball is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Fixed-Timestep 120 Hz Physics & Anti-Tunnelling Substeps

#### Summary

`assets/js/physics.js` simulates gravity, wall reflections, rotating flippers, slingshots, bumpers, drop targets, one-way gates, rollovers, kickers, nudge, and tilt using a fixed 120 Hz accumulator with substep collision sweeps to prevent fast balls from passing through flippers.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws a ball flying toward a thin flipper: variable frame rates make physics unpredictable, and a fast ball can teleport straight through a thin paddle between frames! Fixed 120 Hz substeps keep collisions crisp and deterministic on both 60 Hz and 144 Hz monitors.

```text
[rAF dt] -> [Accumulator] -> while (acc >= 1/120s):
                               [Substep Move + Swept Collision + Impulse]
```

#### Software Company Infrastructure & Architecture Examples

- **Unity / Unreal Engine**: Separate fixed-timestep physics simulation loops from variable-rate rendering loops to prevent frame-rate-dependent glitches and tunnelling.
- **Box2D (used by Angry Birds, Limbo)**: Applies continuous collision detection (CCD) and fixed substepping for fast-moving rigid bodies against thin walls and paddles.
- **Valve (Source Engine)**: Runs deterministic fixed-tick simulation steps so gameplay timing stays identical across wildly different client hardware.

#### Interactive Target

- **Selector**: `#pinball-canvas`
- **Anchor**: `38%, 50%`
- **Tour Spot**: `120 Hz Physics Playfield`

### Piece 2: Data-Driven Multi-Table Architecture

#### Summary

`assets/js/tables/` defines three complete tables (**Cosmic Cadet**, **Wild West Saloon**, **Haunted Manor**) with distinct geometry, bumpers, missions, kickers, crypt locks, 3-ball multiball, and themes loaded uniformly by `game.js` and `render.js`.

#### Professor Ri's Blackboard Lesson

Professor Ri writes `1 Engine + 3 Table Specs` in chalk: defining rails, bumpers, missions, and palettes declaratively as data modules lets one physics and rendering engine power completely different games without duplicating simulation code!

```text
[tables/cosmic.js]  --+
[tables/saloon.js]  --+--> [game.js + physics.js + render.js] -> [Canvas]
[tables/manor.js]   --+
```

#### Software Company Infrastructure & Architecture Examples

- **Epic Games (Fortnite)**: Drives seasonal map mechanics, scoring rules, and visuals through data-driven asset definitions executed by one shared core runtime.
- **Nintendo**: Builds reusable physics/state cores parameterized by level-data tables to keep core collision invariants battle-tested across stages.
- **Roblox**: Separates the shared deterministic simulation engine from declarative place/geometry data loaded dynamically per experience.

#### Interactive Target

- **Selector**: `#table-selector, #attract-overlay, #btn-start`
- **Anchor**: `42%, 34%`
- **Tour Spot**: `Multi-Table Selector`

### Piece 3: Procedural WebAudio Synthesizer & Side Panel UI

#### Summary

`assets/js/audio.js`, `assets/js/render.js`, and `assets/js/ui.js` synthesize table-specific bumper pings, flipper clacks, and fanfare sounds directly via WebAudio oscillators/envelopes (zero external MP3s), paired with a glowing `VT323` score display and 3-line mission ticker.

#### Professor Ri's Blackboard Lesson

Professor Ri draws a sine/square envelope on the blackboard: synthesizing sound effects mathematically with the Web Audio API uses zero bandwidth, plays with sub-millisecond latency on every bumper hit, and lets each table swap palettes effortlessly.

```text
[Collision Event] -> [audio.js Oscillator + Gain Envelope] -> [AudioContext]
                  -> [ui.js Mission Ticker + Score Display]
```

#### Software Company Infrastructure & Architecture Examples

- **Supergiant Games / Indie Web Studios**: Use real-time parameter modulation and lightweight procedural synth cues so rapid impact sounds never clip or sound repetitive.
- **Discord / Slack**: Generate crisp low-latency UI notification tones programmatically across desktop and web clients.
- **Chrome Dino / Classic Arcade Emulators**: Rely on zero-asset WebAudio synthesis so offline games remain instant and tiny.

#### Interactive Target

- **Selector**: `#hud-ticker, #btn-mute, #panel-title-art`
- **Anchor**: `78%, 38%`
- **Tour Spot**: `WebAudio & Mission Ticker`

### Piece 4: Input Handling, State Persistence & Hub AI Actions

#### Summary

`assets/js/input.js`, `assets/js/config.js`, and `assets/js/main.js` unify keyboard and multi-touch flipper/plunger/nudge controls, honor `prefers-reduced-motion`, persist mute/table/high scores in `localStorage`, and expose `getState` / `selectTable` via `CarnSiAI`.

#### Professor Ri's Blackboard Lesson

Professor Ri taps the dual-input arrows on the chalkboard: mapping keyboard keys, touch zones, and AI commands onto a single normalized input state keeps game rules decoupled from whichever device the player uses.

```text
[Keyboard / Multi-Touch] -> [Normalized Input State] -> [game.js Step]
[localStorage]           <-> [High Scores, Table, Mute]
```

#### Software Company Infrastructure & Architecture Examples

- **Nintendo Switch / Steam Input**: Translate diverse physical inputs (touch, keyboard, controllers) into abstract action states before feeding game logic.
- **Google Stadia / Xbox Cloud Gaming**: Serialize high-level input frames and compact game state snapshots cleanly across control and persistence layers.
- **EA / Riot Games**: Store per-mode leaderboards and user preference flags separately from active real-time simulation loops.

#### Interactive Target

- **Selector**: `#btn-pause, #btn-new-game, #touch-controls`
- **Anchor**: `78%, 74%`
- **Tour Spot**: `Pause, Restart & Touch Pads`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/pinball/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `pinball`.
- [x] Add optional highlights on the table selector, flipper/plunger touch zones, and mission ticker.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
