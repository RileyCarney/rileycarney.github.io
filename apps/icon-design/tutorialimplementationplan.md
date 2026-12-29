# Tutorial Implementation Plan — Icon Design Styles Explorer

## Application Summary

Icon Design Styles Explorer (`apps/icon-design/`) is a self-contained single-file explorer of 200 distinct icon design styles across 20 categories and 16 interactive vector subjects (Camera, Rocket, Leaf, Shield, Terminal, and more). Every style applies live multi-layer SVG treatments across optical size scales, Desktop and Mobile app contexts, a real-time 7-token palette editor, standalone `.svg` download, and `SKILL.md` export.

## Mascot Presentation: Professor Ri

Whenever Icon Design Styles Explorer is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: 200-Style × 16-Subject Compositional Matrix

#### Summary

`index.html` and `app.js` decouple 200 visual treatments (20 categories × 10 styles: flat, hairline, glassmorphism, claymorphism, pixel art, halftone, neon glow, blueprint, and more) from 16 geometric vector subjects so every combination renders live without storing 3,200 static SVGs.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and writes `200 × 16 = 3,200` on the blackboard: multiplying styles by base geometry procedurally keeps the app tiny while letting designers audition any treatment on any metaphor instantly.

```text
[16 Base SVG Subjects] x [200 Style Treatments] -> Live Multi-Layer SVG
```

#### Software Company Infrastructure & Architecture Examples

- **Apple (SF Symbols)**: Separates base vector icon glyphs from rendering modes (Monochrome, Hierarchical, Palette, Multicolor) so thousands of icons scale uniformly.
- **Google (Material Symbols)**: Uses parametric variable-font/vector axes (fill, weight, grade, optical size) over single canonical glyph outlines.
- **Stripe**: Composes brand illustrations and iconography by applying standardized surface/stroke treatments over shared geometric primitives.

#### Interactive Target

- **Selector**: `#style-select, #btn-prev, #btn-next`
- **Anchor**: `34%, 12%`
- **Tour Spot**: `Style & Subject Matrix`

### Piece 2: Optical Size Scale & Wireframe Inspector

#### Summary

The preview stage displays each icon simultaneously at 64px, 48px, 32px, 24px, and 16px alongside a wireframe comparison view so designers can catch detail collapse or muddy contrast at small taskbar and mobile sizes.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk pointer beside the shrinking boxes: an ornate icon that looks dazzling at 64px can blur into noise at 16px. Testing optical sizes side-by-side reveals which strokes and details survive pixel snapping.

```text
[Hero SVG] -> [64px | 48px | 32px | 24px | 16px] + [Wireframe Overlay]
```

#### Software Company Infrastructure & Architecture Examples

- **Apple Human Interface Guidelines**: Tests app icons across 16px menu-bar, 32px Spotlight, and high-res store scales with explicit optical simplification rules.
- **GitHub (Octicons)**: Ships dedicated 16px and 24px optical masters because stroke weight and negative space behave differently at small pixel grids.
- **Microsoft (Fluent System Icons)**: Audits icons against pixel grids and wireframe geometry to preserve silhouette clarity from 12px badges to 48px tiles.

#### Interactive Target

- **Selector**: `#btn-fit, #btn-undo, #btn-random`
- **Anchor**: `52%, 44%`
- **Tour Spot**: `Optical Scale & Wireframe`

### Piece 3: Desktop & Mobile Context Showcases + 7-Token Palette Editor

#### Summary

Live showcase frames place icons inside Desktop App (`1280px`) and Mobile App (`390px`) contexts with a `Both | Desktop | Mobile` toggle, wired to a 7-token color palette editor that updates CSS variables and re-renders active SVGs in real time.

#### Professor Ri's Blackboard Lesson

Professor Ri circles the palette tokens on the blackboard: icons never live on a blank canvas! Previewing them inside real dock, window, and homescreen chrome while tweaking semantic color tokens immediately exposes contrast bugs.

```text
[7 Palette Tokens] -> [CSS Custom Properties] -> [Desktop 1280px + Mobile 390px]
```

#### Software Company Infrastructure & Architecture Examples

- **Figma**: Uses live variable-bound component previews inside device frames so designers verify contrast on both light and dark OS shells immediately.
- **Android (Adaptive Icons)**: Validates foreground/background icon layers inside themed launcher masks and dynamic Material You color palettes.
- **Linear**: Audits toolbar and sidebar icons directly inside dark/light chrome contexts using shared token palettes.

#### Interactive Target

- **Selector**: `#chrome-palette, #floating-console`
- **Anchor**: `76%, 68%`
- **Tour Spot**: `7-Token Palette & Showcases`

### Piece 4: Standalone SVG, `SKILL.md` & 200-Spec ZIP Export

#### Summary

Users can download standalone `.svg` files, copy or export per-style `SKILL.md` specifications, or download `200-icon-designs-skills.zip`, while AI agents can call `listStyles`, `exportSkillMd`, and `selectStyle` via `CarnSiAI`.

#### Professor Ri's Blackboard Lesson

Professor Ri underlines the export pipeline: clean vector output plus machine-readable `SKILL.md` recipes lets both developers and AI agents carry an icon treatment straight into production repos without losing filter or stroke settings.

```text
[Active Style + Subject] -> [.svg Download]
                         -> [SKILL.md / 200-Style ZIP]
                         -> [CarnSiAI Bridge]
```

#### Software Company Infrastructure & Architecture Examples

- **Lucide / Heroicons**: Export minimal clean SVG markup paired with structured metadata registries for automated build-time bundling.
- **Anthropic**: Uses concise Markdown specification files so AI agents generate consistent SVG icons matching a project's visual grammar.
- **Shopify (Polaris)**: Publishes icon specs and SVG assets as versioned packages consumed by both web apps and code-generation tools.

#### Interactive Target

- **Selector**: `#btn-export-skill, #btn-gallery`
- **Anchor**: `84%, 82%`
- **Tour Spot**: `SVG, SKILL.md & ZIP Export`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/icon-design/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `icon-design`.
- [x] Add optional highlights for the 16-subject switcher, optical scale row, and 7-token palette editor.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
