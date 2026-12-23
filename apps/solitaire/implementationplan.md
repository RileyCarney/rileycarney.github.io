# Solitaire — Implementation Plan

A client-side Klondike Solitaire game at `/apps/solitaire/`. Drag cards with mouse, touch, or pen; draw from the stock; one responsive UI for desktop and mobile. No backend, no dependencies.

## 1. Goals & Non-Goals

**Goals**
- Classic Klondike: 7 tableau piles, 4 foundations, stock, waste.
- Drag and drop of single cards and runs of face-up cards (Pointer Events, so mouse, touch and pen share one code path).
- Draw 1 or Draw 3 modes; click/tap the stock to draw, and to recycle the waste when the stock is empty.
- Tap or double-tap a card to auto-move it to a foundation or a valid pile (a fallback for imprecise dragging).
- Undo, new game, move counter, timer, win detection with a simple celebration.
- Responsive layout from ~320px phones to wide desktops; touch-friendly.
- Save game state and settings to `localStorage` so a refresh resumes the game.

**Non-Goals (v1)**
- Other variants (Spider, FreeCell), online play, accounts, leaderboards.
- Sound, custom card-back store, and complex animations.
- Guaranteed-winnable deals (v1 uses random shuffles).

## 2. Site Conventions

Verified from `apps/to-do-list` and `apps/paint`:
- Folder layout: `index.html`, `assets/styles.css`, `assets/app.js` (+ modules), `assets/favicon.svg`, `llms.txt`, `sitemap.xml`, `test/`.
- Strict CSP, no inline scripts or styles: `default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'`. Card faces are drawn with CSS and text/SVG, so no external images are needed.
- Include `../../css/loader.css` and a `<a href="../" class="app-back-link">&lt; /</a>` back link.
- Register the app. In `apps/apps.js`, add the slug to the title map (~line 32), description map (~45), category map (~58), the fallback app list (~74), and the cached-files list (~6077). Add a `<li>` to `apps/index.html` (~870), and add `apps/sitemap.xml` and root `sitemap.xml` entries. Re-check the exact locations before editing.
- Dark theme default, with the same fonts as the other apps (Inter, JetBrains Mono).

## 3. File Layout

```
apps/solitaire/
  index.html
  llms.txt
  sitemap.xml
  implementationplan.md
  assets/
    styles.css
    favicon.svg
    js/
      main.js        # bootstrap, wiring, settings
      game.js        # pure rules/state (no DOM)
      deck.js        # deck, shuffle (crypto.getRandomValues)
      render.js      # state -> DOM
      input.js       # pointer drag, tap, double-tap
      storage.js     # localStorage save/load
  test/
    game.test.html   # simple in-browser rule tests (or node script)
```

Keeping `game.js` free of DOM code makes it unit-testable.

## 4. Game Model (`game.js`)

```js
Card   = { id, suit: 'S'|'H'|'D'|'C', rank: 1..13, faceUp: bool }
State  = {
  stock: Card[], waste: Card[],
  foundations: Card[][4],   // one per suit, built A→K
  tableau: Card[][7],       // piles 1..7 cards, top card face-up
  drawCount: 1 | 3,
  moves: number, startedAt: number, history: Snapshot[]
}
```

**Deal**: shuffle 52 cards (Fisher-Yates with `crypto.getRandomValues`). Tableau pile *i* (0-based) gets *i+1* cards with only the last face-up. The other 24 go to the stock.

**Rules (pure functions returning a new state, or `null` if illegal)**
- `canMoveToTableau(card, pile)`: an empty pile accepts only a King. Otherwise the card must be the opposite color and one rank lower than the pile's top card.
- `canMoveToFoundation(card, foundation)`: same suit, and rank is the foundation top + 1 (Ace on empty). Only single cards (the top of a pile or the waste) can move.
- `isMovableRun(pile, index)`: the sequence from `index` to the end is face-up and alternating-color descending.
- `draw()`: move `drawCount` cards from stock to waste, flipping them face-up. If the stock is empty, recycle the waste back to the stock (reversed, face-down).
- After any tableau move, auto-flip the new top card if it is face-down.
- `isWon()`: all 4 foundations have 13 cards.
- `findAutoMove(card)`: try the foundation first, then the first valid tableau pile.
- `undo()`: pop a snapshot from `history`. Snapshots are cheap: only card ids per pile plus the face-up flags, capped at ~200.

## 5. UI & Layout

**Markup**: a top bar (back link, New Game, Undo, Draw 1/3 toggle, moves, timer). Below it a board with a top row (stock, waste, spacer, 4 foundations) and a tableau row of 7 columns.

**Responsive strategy**
- Cards sized with CSS custom properties from a single variable: `--card-w: min(11.5vw, 96px)` and `--card-h: calc(var(--card-w) * 1.4)`. Seven columns plus gaps always fit the viewport width.
- Tableau overlap uses CSS variables: face-down cards offset by `calc(var(--card-h) * 0.12)` and face-up by `calc(var(--card-h) * 0.28)`. JS shrinks the offsets if a pile would overflow the viewport height, so long piles stay on screen on small phones.
- `dvh` units and `env(safe-area-inset-*)` handle mobile browser chrome and notches. The layout is portrait-first and works in landscape.
- `touch-action: none` on cards, plus `user-select: none` and `-webkit-touch-callout: none`, to stop page scrolling and text selection while dragging. The rest of the page scrolls normally.
- Minimum tap targets of 44px for the toolbar buttons.
- Respect `prefers-reduced-motion`. Provide a high-contrast card look: red/black suits plus suit symbols, never color alone.

**Card rendering**: a `<div class="card" data-id>` showing the rank and suit glyph in the corners and a large suit in the center, all text/CSS. The back is a CSS pattern. The cards are `<button>`-like elements with `role` and `aria-label` such as "Queen of hearts, face up".

## 6. Interaction (`input.js`)

Use Pointer Events with `setPointerCapture`, which works for mouse, touch and pen.

1. `pointerdown` on a face-up card: record the origin, the card id and the run (the card and every card below it in the pile). Do not start a drag yet.
2. `pointermove` beyond a ~6px threshold starts a drag. Lift the run into a fixed-position `drag-layer` element and follow the pointer with `transform: translate3d`, using `requestAnimationFrame`.
3. During the drag, hit-test the drop targets with `document.elementsFromPoint`, or by comparing the dragged card's rectangle against pile rectangles and picking the largest overlap. Highlight valid targets only.
4. `pointerup`: if the target is valid, apply the move; otherwise animate the run back to its origin. `pointercancel` always returns the run.
5. A tap (no drag past the threshold) or a double-click triggers `findAutoMove`. If there is no valid move, give a small shake.
6. Clicking or tapping the stock calls `draw()`. When it is empty, tapping the placeholder recycles the waste.
7. Keyboard support (basics): Tab focuses cards, Enter/Space auto-moves, `U` undoes, `N` starts a new game, `D` draws.

State is the single source of truth. After each action, `render()` reconciles the DOM, keyed by card id. Animations are limited to CSS transitions.

## 7. Persistence & Settings (`storage.js`)
- Save `State` (minus `history` beyond the last N entries) and settings (`drawCount`) as JSON under a namespaced key, e.g. `solitaire:v1`, after each move. Validate the shape on load, and discard it if it is corrupt or the version differs.
- Optionally track the best time and fewest moves per draw mode.
- Make no network calls.

## 8. Win Flow
- On `isWon()`: stop the timer, show a modal with time and moves and a "New Game" button, and run a lightweight cascade (CSS) animation. An optional "auto-complete" button appears when all cards are face-up and the stock is empty, and moves the remaining cards to the foundations.

## 9. Implementation Phases

| # | Phase | Output |
|---|-------|--------|
| 1 | Scaffold | Folder, `index.html` with CSP, base CSS, favicon, back link, theme |
| 2 | Game logic | `deck.js`, `game.js` with deal/rules/draw/undo, plus unit tests |
| 3 | Rendering | Static board from state, responsive sizing verified at 320/375/768/1280px |
| 4 | Drag and drop | Pointer-event drag, drop highlighting, snap-back, run moves |
| 5 | Draw & tap actions | Stock draw (1/3), recycle, tap/double-tap auto-move |
| 6 | Game features | Undo, new game, timer/moves, win modal, persistence |
| 7 | Polish & a11y | Keyboard, ARIA labels, reduced motion, safe-area insets |
| 8 | Integration | Register in `apps/apps.js`, `apps/index.html`, sitemaps, `llms.txt` |
| 9 | QA | Test matrix (below), fixes |

## 10. Testing

**Unit tests (rules)**: the deal has 28 tableau cards plus 24 stock cards, the top cards are face-up, and there are no duplicates. Cover tableau and foundation legality (including Kings on empty piles and Aces on empty foundations), run validation, draw 1/3 with partial stocks, waste recycling, auto-flip, undo restoring state exactly, and win detection.

**Manual / browser matrix**
- Desktop: Chrome, Firefox, Safari, Edge with the mouse.
- Mobile: iOS Safari and Android Chrome with touch. Check that page scroll and pull-to-refresh are not triggered by drags, that rotation re-layouts correctly, and that the layout works at 320px width.
- Drag a run of several cards, drop on an invalid target (snaps back), release outside the board, and cancel via an interrupted touch.
- Refresh mid-game to confirm resume. Check the CSP produces no console violations. Run a Lighthouse accessibility pass.

## 11. Risks & Mitigations
- **Touch scroll conflicts**: set `touch-action: none` on cards only, and use pointer capture.
- **Tall piles on small screens**: dynamic offset compression (section 5).
- **Misdrops on small cards**: use largest-overlap hit testing, and the tap-to-auto-move fallback.
- **Stale saved state after updates**: versioned storage key, validate on load.
- **Unwinnable deals**: accepted for v1. A later option is a solver-checked "winnable" deal.

## 12. Definition of Done
- A full game can be played and won on desktop and a phone, using only drag and tap.
- Draw 1/3, recycle, undo and new game work, and state survives a reload.
- The layout has no horizontal scroll from 320px up, and the CSP shows no violations.
- The app is listed in the apps index and sitemaps, and the rule tests pass.
