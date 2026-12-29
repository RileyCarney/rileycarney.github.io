# Tutorial Implementation Plan — Nugget

## Application Summary

Nugget (`apps/nugget/`) displays every bite-sized knowledge "nugget" that the desktop mascot Ri can chat out, along with write-once tracking of whether and when each nugget was shown to the user. It includes progress tracking, status/category/search filters, expandable cards, media rendering, and `focusNugget` integration via `RiApp` and `CarnSiAI`.

## Mascot Presentation: Professor Ri

Whenever Nugget is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Immutable Nugget Catalog & Write-Once Tracking

#### Summary

`nugget.js` reads from `RCRiNuggets` (`apps/system/mascot/ri-nuggets.js`), which stores curated unique entries and write-once `seenAt` timestamps so Ri never repeats a nugget after showing it once.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and writes `seenAt: null -> timestamp (once)` on the blackboard: a write-once state transition prevents accidental resets or duplicate displays. Once marked seen, that record stays immutable!

```text
[Catalog Entry] -> isSeen(id)?
   |-- false -> eligible for next desktop chat -> markSeen(id, now)
   +-- true  -> locked timestamp (never repeats)
```

#### Software Company Infrastructure & Architecture Examples

- **Duolingo**: Tracks completed micro-lessons and first-seen concept timestamps per user so onboarding cards and tips do not replay redundantly.
- **Slack / Notion**: Persist one-time feature-tip dismissal flags with write-once semantics so users are never nagged by the same tooltip twice.
- **Stripe**: Uses idempotent state-transition logs where initial event timestamps are preserved immutably for audit consistency.

#### Interactive Target

- **Selector**: `#nugget-bar, header.nugget-header`
- **Anchor**: `50%, 16%`
- **Tour Spot**: `Immutable Nugget Catalog`

### Piece 2: Progress Bar, Status/Category/Search Filters

#### Summary

`index.html`, `nugget.css`, and `nugget.js` provide a live completion progress bar plus instant filtering across seen/unseen status, category chips, and full-text search over titles, summaries, and details.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk pointer on the filter funnel: composing independent predicates (status AND category AND search query) over a small in-memory array yields instant, predictable UI updates with zero server latency.

```text
[All Nuggets] -> filter(status) -> filter(category) -> filter(query)
                                                           |
                     [Progress Bar + Filtered Cards] <-----+
```

#### Software Company Infrastructure & Architecture Examples

- **Linear**: Combines multi-facet client-side filters (status, label, text search) over cached records for sub-millisecond list rendering.
- **Readwise / Pocket**: Display reading progress alongside tag and search filters so users review saved micro-notes effortlessly.
- **GitHub Issues**: Evaluates composable filter expressions across state, labels, and keywords to slice large lists deterministically.

#### Interactive Target

- **Selector**: `#nugget-category, #nugget-search, section.nugget-controls`
- **Anchor**: `46%, 26%`
- **Tour Spot**: `Progress & Category Filters`

### Piece 3: Expandable Card List & Embedded Media Helper

#### Summary

`nugget.js` and `nugget-media.js` render expandable knowledge cards safely using DOM creation (`textContent` / safe attributes) and coordinate lightweight visual media helpers without external network requests.

#### Professor Ri's Blackboard Lesson

Professor Ri draws a compact card expanding into full notes: progressive disclosure keeps dense knowledge libraries scannable — learners see crisp titles and timestamps first, then expand full details only when curious.

```text
[Collapsed Card: Title + Status + Timestamp]
   +-- click --> [Expanded Card: Summary + Detail + Media]
```

#### Software Company Infrastructure & Architecture Examples

- **Anki**: Uses progressive disclosure (front prompt -> revealed explanation/media) to support focused micro-learning without visual overload.
- **Wikipedia**: Layers concise lead summaries ahead of deep collapsible sections for rapid scanning on desktop and mobile.
- **Substack / Medium**: Cache structured micro-cards and lazy-render expandable detail bodies to preserve scroll performance.

#### Interactive Target

- **Selector**: `#nugget-list`
- **Anchor**: `52%, 64%`
- **Tour Spot**: `Expandable Nugget Cards`

### Piece 4: Live Updates, `RiApp` & Hub AI Actions

#### Summary

`nugget.js` listens for live mascot events to refresh timestamps automatically and registers the `focusNugget` `RiApp` action alongside `CarnSiAI` read actions (`listNuggets`, `focusNugget`).

#### Professor Ri's Blackboard Lesson

Professor Ri circles the event arrow linking desktop chat to the Nugget window: event-driven sync keeps open windows automatically current whenever Ri drops a new nugget on the desktop — zero manual refresh required!

```text
[Ri Shows Desktop Nugget] -> [Event Dispatch] -> [nugget.js Live Refresh]
[CarnSiAI: focusNugget]   ---------------------> [Scroll & Highlight Card]
```

#### Software Company Infrastructure & Architecture Examples

- **VS Code**: Synchronizes extension views with core state updates through typed event emitters so sidebars stay live across windows.
- **Discord**: Routes real-time read-state updates to badge counters and open message panes via event subscriptions.
- **Figma**: Exposes command hooks that focus and scroll directly to specific node IDs across open canvas panels.

#### Interactive Target

- **Selector**: `#nugget-search, #nugget-bar-fill`
- **Anchor**: `78%, 26%`
- **Tour Spot**: `Search & Live Sync Bar`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/nugget/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `nugget`.
- [x] Add optional highlights on the progress bar, category filter row, and expandable cards.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
