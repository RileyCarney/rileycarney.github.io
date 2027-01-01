---
name: carnsi-design-system
description: >-
  Master visual design system and theming guide for carn.si
  (rileycarney.github.io). Covers the --d-* CSS token contract in
  apps/system/theme-sync.js, custom pointer styles, the 4 design style
  explorers (dashboard, website, general, icon), desktop hub chrome
  (apps/apps.css), and accessibility/responsive rules. Use this skill when
  styling any app, creating themes, or modifying design explorers.
---

# `carn.si` Design System & Theme Architecture

`carn.si` uses a unified, zero-framework CSS custom-property design system synchronized live across the desktop/mobile hub and every embedded or standalone app iframe via `apps/system/theme-sync.js`.

## Core `--d-*` Token Contract (`apps/system/theme-sync.js`)

`theme-sync.js` observes `window.parent` via `MutationObserver` (and falls back to `carnsi_apps_custom_palette_v1` in `localStorage` when opened standalone) to mirror these 18 tokens onto `document.documentElement`:

| Token | Purpose | Typical Fallback |
| :--- | :--- | :--- |
| `--d-bg` | Page / viewport background | `#ffffff` or `#0d1117` |
| `--d-surface` | Primary card / panel / toolbar surface | `#ffffff` or `#161b22` |
| `--d-surface2` | Secondary / elevated / hover surface | `#f0f0f0` or `#1f2630` |
| `--d-text` | Primary body foreground text | `#111111` or `#e6edf3` |
| `--d-muted` | Secondary labels, captions, metadata | `#555555` or `#8b949e` |
| `--d-accent` | Primary interactive accent / active state | `#1f6feb` / theme accent |
| `--d-accent2` | Secondary accent / hover / badge highlight | theme secondary |
| `--d-accent-ink` | Auto-computed high-contrast ink on `--d-accent` | `#ffffff` or `#0a0a0a` |
| `--d-border` | Structural hairlines & input borders | `#808080` or `#30363d` |
| `--d-border-w` | Border stroke thickness (`1px` or `2px`) | `1px` |
| `--d-radius` | Corner rounding (`0px` sharp retro to `8px+`) | `0px` |
| `--d-shadow` | Elevation / hard retro offset shadow | `none` |
| `--d-font-head` | Display & heading font stack | `system-ui, sans-serif` |
| `--d-font-body` | UI & body copy font stack | `system-ui, sans-serif` |
| `--d-font-mono` | Code, data tables, hex/JSON, metrics | `ui-monospace, monospace` |
| `--d-cursor-default` | Custom theme cursor (default) | `auto` |
| `--d-cursor-pointer` | Custom theme cursor (interactive controls) | `pointer` |
| `--d-cursor-text` | Custom theme cursor (text inputs) | `text` |

### Styling Rules for Apps

1. **Consume `--d-*` with Safe Fallbacks**: Bind app-local aliases (e.g., `--bg: var(--d-bg, #0d1117)`) or use `var(--d-*, fallback)` directly so standalone mode looks intentional while hub themes propagate seamlessly.
2. **Use `--d-accent-ink` on Accent Buttons**: Never hardcode white or black text on `background: var(--d-accent)` buttons; `theme-sync.js` computes `--d-accent-ink` dynamically for WCAG readability.
3. **Dynamic Tinting**: Prefer `color-mix(in srgb, var(--d-accent) 14%, transparent)` over hardcoded `rgba(...)` overlays so tints adapt to both light and dark themes.
4. **Pointer & Effect Attributes**: Preserve `data-app-style`, `data-app-fx`, and `data-pointer-style` on `<html>`; do not override `cursor` with `!important` on interactive elements.
5. **Reduced Motion & Mobile**: Include `@media (prefers-reduced-motion: reduce)` for animations and responsive breakpoints (`<= 820px` / `<= 640px`) so every app works cleanly inside the mobile switcher (`apps/system/mobile/switcher.css`).

## The 4 Design Explorers & Shared Catalog

All 4 explorers share `apps/system/design-style-catalog.js` (`window.RCDesignStyleCatalog`) and `apps/system/pointer-styles.js`:

- `apps/dashboard-design/` — 100 dashboard design philosophies (including style 072 Windows 95 Classic) + per-style `SKILL.md` export.
- `apps/website-design/` — 100 website design philosophies across 14 layout archetypes + `SKILL.md` export.
- `apps/general-design/` — Multi-discipline design catalog (graphic, web/UI, product, architecture, interior, typography, fashion, motion, game, urban, service) + `SKILL.md` export.
- `apps/icon-design/` — 200 icon styles × 20 categories × 16 interactive SVG subjects + `SKILL.md` export.

## Verification

```powershell
node --test apps/test/design-styles-and-drives.test.js apps/test/pointer-styles.test.js apps/test/no-zoom.test.js apps/test/tooltips.test.js apps/test/mobile-switcher.test.js
```
