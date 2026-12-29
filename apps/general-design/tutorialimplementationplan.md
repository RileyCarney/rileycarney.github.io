# Tutorial Implementation Plan — General Design Catalog

## Application Summary

General Design Catalog (`apps/general-design/`) is a self-contained offline explorer of design styles and formats spanning graphic, web/UI, product, architecture, interior, typography, fashion, motion, game/illustration, landscape/urban, and experience/service design. It pairs each catalog entry with era context, visual descriptions, keyboard-driven navigation, and downloadable `SKILL.md` specifications.

## Mascot Presentation: Professor Ri

Whenever General Design Catalog is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Multi-Discipline Style Taxonomy

#### Summary

`index.html` and `app.js` organize design movements and formats with era metadata and concise descriptions grouped by discipline (graphic, web/UI, product, architecture, interior, typography, fashion, motion, game/illustration, landscape/urban, and experience/service).

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws a taxonomy tree on the blackboard: categorizing styles by discipline and historical era lets designers spot how Swiss typography, Bauhaus product design, and modern web grids share the same underlying lineage.

```text
[Catalog] -> [Discipline Bucket] -> [Style Card: Era + Traits + Rules]
```

#### Software Company Infrastructure & Architecture Examples

- **Adobe Fonts / Behance**: Organizes creative assets and typographic families with multi-faceted taxonomy tags (era, classification, discipline) for rapid cross-domain discovery.
- **Pinterest**: Uses structured visual-interest graphs and discipline taxonomies to connect inspirations across architecture, UI, fashion, and print.
- **Figma Community**: Classifies templates and design systems across UI kits, wireframes, and graphic assets with searchable metadata facets.

#### Interactive Target

- **Selector**: `#style-select, #btn-prev, #btn-next`
- **Anchor**: `36%, 12%`
- **Tour Spot**: `Multi-Discipline Selector`

### Piece 2: Picker, Randomizer, Undo Stack & Searchable Gallery

#### Summary

The explorer provides a live style picker, prev/next stepping, random selection, undo history, auto-fit scaling, searchable discipline-filtered gallery, and keyboard shortcuts (`arrows`, `R`, `Z`, `A`, `E`, `F`, `Esc`).

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk stick on the shortcut bar: exploration feels effortless when every navigation action pushes onto a lightweight history stack. Hit `R` for serendipity and `Z` to jump right back without losing your place.

```text
[Keyboard / Search / Random] -> [History Stack] -> [Active Style View]
                                                      |
                            [Gallery Grid Filter] <---+
```

#### Software Company Infrastructure & Architecture Examples

- **Raycast / Linear**: Pair single-key shortcuts with instant fuzzy filtering and deterministic history navigation to accelerate discovery across large catalogs.
- **Spotify**: Combines searchable genre galleries with shuffle/history stacks so users can roam freely and still step backward reliably.
- **VS Code**: Exposes a command palette and quick-open filter driven by in-memory indexes for zero-latency client-side browsing.

#### Interactive Target

- **Selector**: `#btn-random, #btn-undo, #btn-gallery`
- **Anchor**: `78%, 74%`
- **Tour Spot**: `Randomizer, Undo & Gallery`

### Piece 3: Visual Preview & Auto-Fit Framing

#### Summary

Each selected style renders into an adaptive preview stage with auto-fit geometry so varied formats — from poster proportions to architectural sheets and UI frames — remain legible inside desktop and mobile viewports.

#### Professor Ri's Blackboard Lesson

Professor Ri draws a nested rectangle on the blackboard: responsive showcase tools compute aspect-preserving scale factors dynamically so wide and tall formats stay balanced without clipping essential margins or typography.

```text
[Style Aspect & Viewport] -> [Auto-Fit Scale Transform] -> [Crisp Stage]
```

#### Software Company Infrastructure & Architecture Examples

- **Canva**: Computes viewport-relative zoom and auto-fit framing transforms across print, social, and presentation canvas aspect ratios.
- **Figma**: Fits arbitrarily sized frames cleanly into any display viewport with non-destructive transform matrices.
- **Miro**: Maintains crisp proportional scaling across infinite-canvas boards spanning diverse content sizes.

#### Interactive Target

- **Selector**: `#btn-fit, #chrome-palette`
- **Anchor**: `52%, 50%`
- **Tour Spot**: `Auto-Fit & Palette Preview`

### Piece 4: Per-Style `SKILL.md` & Bulk ZIP Export

#### Summary

Users can download an individual `SKILL.md` spec for any style or export a complete ZIP archive of all specs, while AI agents can call `listStyles`, `exportSkillMd`, and `selectStyle` via `CarnSiAI` / WebMCP.

#### Professor Ri's Blackboard Lesson

Professor Ri circles the ZIP icon in yellow chalk: packaging structured Markdown specs client-side turns a visual encyclopedia into a portable prompt library for teams and AI agents with zero server round-trips.

```text
[Selected Style] -> [SKILL.md Spec]   -> Single Download / AI API
[All Styles]     -> [In-Browser ZIP]  -> Offline Spec Bundle
```

#### Software Company Infrastructure & Architecture Examples

- **Anthropic**: Structures reusable domain guidance in modular Markdown skill packages that agents load on demand.
- **GitHub**: Generates on-the-fly archive bundles directly from repository trees so users can download full documentation sets in one click.
- **Notion**: Supports bulk Markdown/ZIP exports so curated knowledge catalogs remain portable and version-controllable.

#### Interactive Target

- **Selector**: `#btn-export-skill, #floating-console`
- **Anchor**: `84%, 84%`
- **Tour Spot**: `SKILL.md & Bulk ZIP Export`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/general-design/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `general-design`.
- [x] Add optional guided callouts for discipline filter chips, keyboard shortcuts, and bulk ZIP export.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
