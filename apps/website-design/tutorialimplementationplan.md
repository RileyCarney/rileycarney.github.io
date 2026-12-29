# Tutorial Implementation Plan — Website Design Explorer

## Application Summary

Website Design Explorer (`apps/website-design/`) is a self-contained single-file explorer showcasing 100 distinct website visual design styles across 14 structural layout archetypes, rendered over one unified sample brand dataset. Each style includes a downloadable `SKILL.md` specification so both developers and AI agents can reproduce the chosen aesthetic and layout accurately.

## Mascot Presentation: Professor Ri

Whenever Website Design Explorer is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: 100 Visual Styles × 14 Layout Archetypes

#### Summary

`index.html` and `app.js` separate visual surface styling (100 distinct philosophies covering palette, typography, borders, shadows, and texture) from structural layout archetypes (14 page geometries: split hero, editorial column, bento grid, docs sidebar, and more) over one unified brand site dataset.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws two orthogonal axes on the blackboard: **Layout** defines *where* sections sit (structure), while **Style** defines *how* they look (surface). Keeping them orthogonal lets one sample website demonstrate 100 distinct web design languages cleanly!

```text
[Unified Brand Content] x [14 Layout Archetypes] x [100 Visual Styles]
                                  |
                      [Live Rendered Website]
```

#### Software Company Infrastructure & Architecture Examples

- **Shopify (Online Store 2.0)**: Separates store catalog data from swappable JSON section layouts and theme CSS tokens so merchants restyle storefronts safely.
- **Webflow / Framer**: Combine reusable structural layout blocks with global style variables so entire sites switch typography and palettes effortlessly.
- **Squarespace**: Applies distinct design themes over standardized content collections (hero, features, pricing, footer) for consistent responsive rendering.

#### Interactive Target

- **Selector**: `#style-select, #explorer-chrome`
- **Anchor**: `36%, 12%`
- **Tour Spot**: `100 Styles x 14 Archetypes`

### Piece 2: Live Semantic CSS Token Engine

#### Summary

Selecting a style updates semantic CSS custom properties dynamically on the preview root — changing backgrounds, inks, accents, borders, radii, font pairings, and motion characteristics instantaneously without reloading iframes or rebuilding data.

#### Professor Ri's Blackboard Lesson

Professor Ri underlines `Semantic Tokens` in yellow chalk: naming variables by *role* (`--bg`, `--surface`, `--ink`, `--accent`) rather than raw hue (`--blue-500`) allows brutalist monochrome, pastel editorial, and dark cyber aesthetics to share identical HTML markup!

```text
[Style Entry #N] -> [Set :root / Stage CSS Variables] -> [Instant Restyle]
```

#### Software Company Infrastructure & Architecture Examples

- **GitHub (Primer)**: Runs multi-theme UI surfaces off semantic CSS variables to deliver crisp dark, light, and high-contrast variants with zero DOM duplication.
- **Vercel / Linear**: Drive editorial marketing pages and product shells from compact token scales (spacing, type, ink, hairline border).
- **Tailwind CSS v4**: Compiles `@theme` design tokens straight into CSS custom properties for instant runtime theming.

#### Interactive Target

- **Selector**: `#chrome-palette, #btn-fit`
- **Anchor**: `64%, 12%`
- **Tour Spot**: `Live CSS Token Controls`

### Piece 3: Gallery, Comparison Controls & Offline Execution

#### Summary

The explorer runs completely offline/client-side with zero external backend, offering rapid style browsing, prev/next/random navigation, searchable filtering, and responsive preview chrome.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk pointer beside the search bar: when comparing 100 full website designs, speed is everything. Zero network fetches per switch lets designers audition dozens of aesthetics in seconds and immediately spot readability or hierarchy strengths.

```text
[Search / Filter / Prev / Next / Random] -> [Zero-Fetch Local Switch]
                                                    |
                         [Responsive Site Stage] <--+
```

#### Software Company Infrastructure & Architecture Examples

- **Storybook**: Enables rapid offline browsing across design states with toolbar switches and instant zero-latency search.
- **Stripe Press / Stripe Docs**: Prototype layout and typography variants inside fast static builds so reviewers compare real text flow directly in-browser.
- **CodePen / StackBlitz**: Showcase interactive HTML/CSS variations immediately on the client without backend compilation queues.

#### Interactive Target

- **Selector**: `#btn-prev, #btn-next, #btn-gallery, #btn-random`
- **Anchor**: `76%, 68%`
- **Tour Spot**: `Gallery & Compare Controls`

### Piece 4: Agent-Ready `SKILL.md` & Hub AI Actions

#### Summary

Each of the 100 website designs exports a structured `SKILL.md` specification capturing its palette tokens, typography pairings, spacing rhythm, and layout archetype, and exposes `listStyles`, `exportSkillMd`, and `selectStyle` via `CarnSiAI` / WebMCP.

#### Professor Ri's Blackboard Lesson

Professor Ri circles `SKILL.md` on the chalkboard: handing an AI coding agent a precise design contract — exact fonts, contrast roles, radii, and layout archetype — produces dramatically better websites than vague adjectives like "make it look modern"!

```text
[Style #N + Archetype] -> [SKILL.md Generator] -> Human Download
                       -> [CarnSiAI Bridge]    -> listStyles / exportSkillMd
```

#### Software Company Infrastructure & Architecture Examples

- **Anthropic**: Standardizes structured Markdown instruction packs (`SKILL.md`) so coding agents adhere reliably to concrete design systems.
- **v0 (Vercel)**: Grounds UI code generation in explicit design tokens and layout primitives rather than unguided styling.
- **Figma (MCP / Code Connect)**: Maps visual design frames and token specs directly into machine-readable context for AI implementation workflows.

#### Interactive Target

- **Selector**: `#btn-export-skill, #floating-console`
- **Anchor**: `84%, 82%`
- **Tour Spot**: `SKILL.md Export Console`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/website-design/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `website-design`.
- [x] Add optional highlights on the layout archetype badge, style picker, and `SKILL.md` export control.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
