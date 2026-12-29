# Tutorial Implementation Plan — Solitaire

## Application Summary

Solitaire (`apps/solitaire/`) is a standalone, zero-dependency Klondike Solitaire game built with semantic HTML, CSS, and modular vanilla JavaScript. It models the 7 tableau piles, 4 foundations, stock, and waste with unified Pointer Events drag-and-drop, Draw 1/3 modes, auto-move, undo history, move/timer tracking, and `localStorage` persistence.

## Mascot Presentation: Professor Ri

Whenever Solitaire is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Pure Klondike Rules & Deck Engine

#### Summary

`assets/js/deck.js` and `assets/js/game.js` implement card creation, Fisher-Yates shuffling, Draw 1 / Draw 3 stock recycling, legal tableau/foundation move validation, win detection, and undo snapshots with zero DOM dependencies (verified by `test/game.test.js`).

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and writes `Pure State Machine` on the blackboard: isolating card rules from DOM elements means every legal move, waste recycle, and undo snapshot can be unit-tested in Node.js in milliseconds!

```text
[State Snapshot] + [Action: Move / Draw / Auto] -> [Validate Rule]
                                                        |
                        [New State + Push Undo] <-------+
```

#### Software Company Infrastructure & Architecture Examples

- **Chess.com / Lichess**: Isolate pure move-validation and board-state engines from web rendering so identical rules run in browsers, workers, and test suites.
- **Microsoft Solitaire Collection**: Separates deterministic deal/rule logic from UI skins so Draw 1, Draw 3, and Undo behave identically across platforms.
- **Redux / Meta (React Ecosystem)**: Popularized pure immutable state transitions with snapshot stacks to make undo/redo deterministic and bug-free.

#### Interactive Target

- **Selector**: `#board, #stock-pile, #waste-pile`
- **Anchor**: `24%, 26%`
- **Tour Spot**: `Klondike Board & Stock`

### Piece 2: Unified Pointer Events Drag-and-Drop

#### Summary

`assets/js/input.js` uses the W3C Pointer Events API (`pointerdown`, `pointermove`, `pointerup`) to unify mouse, touch, and pen interactions for single cards and face-up runs, plus tap/click and keyboard auto-move shortcuts.

#### Professor Ri's Blackboard Lesson

Professor Ri draws three arrows merging into one box: mouse, finger, and stylus all speak the same Pointer Events protocol! Handling one unified gesture pipeline eliminates duplicate touch-vs-mouse bugs across phones and desktops.

```text
[Mouse | Touch | Pen] -> [Pointer Events API] -> [Drag Run / Tap Auto-Move]
```

#### Software Company Infrastructure & Architecture Examples

- **Figma**: Uses unified Pointer Events pipelines so canvas panning, selection, and dragging behave consistently across trackpads, mice, and tablets.
- **Trello / Atlassian**: Pairs pointer drag-and-drop with keyboard-accessible move shortcuts for responsive card board interaction.
- **Google Maps**: Normalizes multi-device pointer streams into unified pan, zoom, and click gestures across desktop and mobile browsers.

#### Interactive Target

- **Selector**: `#board, #drag-layer`
- **Anchor**: `52%, 58%`
- **Tour Spot**: `Pointer Drag & Drop Layer`

### Piece 3: Responsive Card Layout & Renderer

#### Summary

`assets/js/render.js`, `assets/styles.css`, and `index.html` render crisp stacked cards, suit iconography, flip/move transitions, and responsive sizing down to 320px mobile viewports.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk stick beside the nested rectangles: laying out 7 tableau columns cleanly from 320px phones to 4K monitors relies on fluid CSS metrics and calculated vertical overlaps so long card runs never vanish off-screen.

```text
[Game State] -> [render.js] -> [Stock | Waste | 4 Foundations]
                            -> [7 Responsive Tableau Columns]
```

#### Software Company Infrastructure & Architecture Examples

- **Stripe Checkout / Linear**: Use fluid CSS custom properties and container-aware layouts to stay crisp from compact mobile widths to wide desktop monitors.
- **Apple Game Center / Arcade**: Scale interactive cards and touch targets proportionally while maintaining clear visual affordances for face-up vs face-down stacks.
- **Discord**: Drives lightweight responsive DOM/CSS animations while respecting OS reduced-motion preferences.

#### Interactive Target

- **Selector**: `#btn-settings, #btn-draw-1, #btn-draw-3`
- **Anchor**: `84%, 12%`
- **Tour Spot**: `Draw Mode & Layout Settings`

### Piece 4: Local Persistence & Hub AI Actions

#### Summary

`assets/js/storage.js` saves and restores active games, timers, move counters, and Draw 1/3 preferences in `localStorage`, while `assets/js/main.js` coordinates lifecycle events and `CarnSiAI` exposes `getGameState` and `newGame`.

#### Professor Ri's Blackboard Lesson

Professor Ri circles the save arrow on the chalkboard: serializing the compact JSON state after each move lets players close the tab mid-game and resume on the exact same card, timer, and undo stack later!

```text
[Move Committed] -> [storage.js JSON Save] -> [localStorage]
[App Launch]     -> [Validate & Restore]   -> [Resume Exact Game]
```

#### Software Company Infrastructure & Architecture Examples

- **Wordle / New York Times Games**: Persist compact JSON board snapshots in `localStorage` so daily games survive reloads cleanly without requiring user accounts.
- **Notion / Google Docs**: Maintain resilient local snapshot caches to preserve work immediately across refreshes and offline sessions.
- **Nintendo (Suspend Play)**: Captures full deterministic game state snapshots so sessions resume cleanly from the exact point paused.

#### Interactive Target

- **Selector**: `#btn-undo, #btn-new-game`
- **Anchor**: `64%, 12%`
- **Tour Spot**: `Undo & New Game Controls`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/solitaire/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `solitaire`.
- [x] Add optional highlights on Draw 1/3 toggle, Undo button, and Foundation auto-move targets.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
