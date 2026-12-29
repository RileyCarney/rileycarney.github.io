# Tutorial Implementation Plan — Dashboard Design Explorer

## Application Summary

Dashboard Design Explorer (`apps/dashboard-design/`) is a self-contained client-side explorer of 100 distinct dashboard visual design philosophies rendered over one unified dataset (a fictional cryogenic photonic interconnect project). Each style ships with a downloadable `SKILL.md` specification so both humans and AI agents can reproduce the aesthetic consistently.

## Mascot Presentation: Professor Ri

Whenever Dashboard Design Explorer is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Unified Benchmark Dataset

#### Summary

`index.html` and `app.js` hold a single structured sample dataset (cryogenic photonic interconnect metrics, status series, and table rows) so switching between all 100 styles isolates visual design differences from data differences.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws an equals sign on the blackboard: controlled comparison requires holding the data constant while varying only the visual grammar. One dataset lets you immediately judge density, contrast, and scan speed across 100 styles.

```text
[1 Unified Dataset] --+--> [Theme #01: Swiss Grid]
                      +--> [Theme #42: Brutalist Mono]
                      +--> [Theme #99: Editorial Slate]
```

#### Software Company Infrastructure & Architecture Examples

- **Stripe**: Evaluates dashboard typography, table density, and chart legibility against realistic fixed financial datasets during design-system reviews.
- **Datadog**: Uses canonical telemetry fixture payloads in Storybook and visual regression suites so layout changes across dashboard widgets are compared apples-to-apples.
- **Grafana**: Separates dashboard JSON data queries from panel visualization plugins so identical time-series data can render as gauges, tables, or heatmaps.

#### Interactive Target

- **Selector**: `#explorer-chrome, #floating-console`
- **Anchor**: `50%, 54%`
- **Tour Spot**: `Benchmark Dashboard View`

### Piece 2: Tokenized Theme & Style Registry

#### Summary

The style catalog inside `index.html` / `app.js` maps each of the 100 dashboard design philosophies to structured CSS custom properties (surfaces, borders, accents, typography, spacing, and radii) applied dynamically at runtime.

#### Professor Ri's Blackboard Lesson

Professor Ri writes `CSS Variables = Design API` in yellow chalk: decoupling semantic tokens (`--bg`, `--surface`, `--accent`, `--border`) from component markup lets one DOM skeleton transform into 100 distinct visual systems instantly.

```text
[Style Definition] -> [Apply Semantic CSS Tokens] -> [Instant Restyle]
                                                      (zero DOM rebuild)
```

#### Software Company Infrastructure & Architecture Examples

- **GitHub (Primer)**: Encodes light, dark, high-contrast, and colorblind modes using semantic CSS design tokens so every component adapts without custom overrides.
- **Linear**: Drives sharp monochrome chrome and custom accent themes dynamically via root CSS variables updated in-place for zero-flicker switching.
- **Figma**: Uses Variables and token collections to map primitive palettes to semantic surface/text roles across multi-brand product surfaces.

#### Interactive Target

- **Selector**: `#chrome-palette, #style-select`
- **Anchor**: `64%, 12%`
- **Tour Spot**: `Theme & Palette Controls`

### Piece 3: Interactive Picker, Gallery & Keyboard Navigation

#### Summary

The explorer UI provides prev/next cycling, random discovery, undo history, searchable gallery browsing, and keyboard shortcuts so users can rapidly compare candidate dashboard aesthetics.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk pointer on the navigation loop: exploring 100 options needs low-friction state transitions — a style cursor, undo stack, and filterable gallery index turn passive scrolling into fast comparative research.

```text
[Arrow Keys / Random / Filter] -> [Style History Stack] -> [Active Style ID]
                                                                 |
                                       [Gallery & Preview] <-----+
```

#### Software Company Infrastructure & Architecture Examples

- **Vercel (Geist)**: Provides searchable component and template galleries with instant live switching and keyboard navigation for rapid prototyping.
- **Storybook**: Tracks active story state, filter queries, and theme toolbar toggles centrally so designers can flip through dozens of states effortlessly.
- **Tailwind UI / shadcn**: Lets developers preview curated layout blocks with quick keyboard switching and side-by-side light/dark comparisons.

#### Interactive Target

- **Selector**: `#btn-prev, #btn-next, #btn-gallery, #btn-random`
- **Anchor**: `28%, 12%`
- **Tour Spot**: `Style Picker & Gallery`

### Piece 4: Agent-Ready `SKILL.md` Exporter & Hub AI Actions

#### Summary

`index.html` / `app.js` generates a structured `SKILL.md` specification per dashboard style and exposes `listStyles`, `exportSkillMd`, and `selectStyle` actions through `CarnSiAI` / WebMCP so AI coding agents can fetch exact design rules deterministically.

#### Professor Ri's Blackboard Lesson

Professor Ri circles the `SKILL.md` arrow on the blackboard: screenshots lose exact hex codes, spacing scales, and layout rules. Exporting machine-readable design contracts lets AI agents reproduce a chosen aesthetic reliably across real projects.

```text
[Selected Style #N] -> [SKILL.md Generator] -> Download / Copy Spec
                    -> [CarnSiAI Bridge]    -> listStyles / exportSkillMd
```

#### Software Company Infrastructure & Architecture Examples

- **Anthropic**: Popularized structured Markdown instruction files (`SKILL.md` / `CLAUDE.md`) so agents follow explicit design and engineering conventions rather than guessing.
- **Shopify (Polaris)**: Publishes machine-readable component guidelines and token metadata so internal tools and AI assistants generate compliant merchant UI.
- **Material Design (Google)**: Exposes structured design-token JSON specs alongside human documentation to automate cross-platform theme generation.

#### Interactive Target

- **Selector**: `#btn-export-skill, #floating-console`
- **Anchor**: `84%, 76%`
- **Tour Spot**: `SKILL.md Export Console`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/dashboard-design/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `dashboard-design`.
- [x] Add optional highlights for the style picker, unified metric grid, and `SKILL.md` download button.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
