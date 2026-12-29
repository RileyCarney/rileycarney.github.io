---
name: carnsi-apps-creative-games-design
description: >-
  Develop and test the 4 AI design style explorers (dashboard-design,
  website-design, general-design, icon-design), Paint, Music Player, Pinball,
  and Solitaire under apps/. Use this skill when adding design philosophies,
  editing SKILL.md style exports, canvas/audio tools, or game physics/tables.
---

# `carn.si` Creative, Games & Design Explorers

## App Inventory

| App | Key Files & Notes | Tests |
| :--- | :--- | :--- |
| `apps/dashboard-design/` | `index.html`, `app.js`, `llms.txt`, `openapi.json`, `sitemap.xml`, `tutorial.json` (100 dashboard styles + `SKILL.md` export) | Design catalog tests |
| `apps/website-design/` | `index.html`, `app.js`, `llms.txt`, `openapi.json`, `sitemap.xml`, `tutorial.json` (100 website styles + `SKILL.md` export) | Design catalog tests |
| `apps/general-design/` | `index.html`, `app.js`, `llms.txt`, `openapi.json`, `sitemap.xml`, `tutorial.json` (multi-discipline styles + `SKILL.md` export) | Design catalog tests |
| `apps/icon-design/` | `index.html`, `app.js`, `llms.txt`, `openapi.json`, `sitemap.xml`, `tutorial.json` (200 icon styles × 20 categories × 16 subjects) | Design catalog tests |
| `apps/paint/` | `index.html`, `app.js`, `canvas-engine.js`, `file-io.js`, `history.js`, `tools.js`, `ui.js`, `style.css` (`.paint.json` save/load) | `test/paint.test.js` |
| `apps/music-player/` | `index.html`, `app.js`, `style.css`, `llms.txt`, `openapi.json`, `sitemap.xml`, `tutorial.json` (added in `v9.0.0`) | HTML audit only |
| `apps/pinball/` | `index.html`, `assets/js/{audio,config,game,input,main,physics,render,ui}.js`, `assets/js/tables/{cosmic,index,manor,saloon}.js` | `test/physics.test.js`, `test/tables.test.js` |
| `apps/solitaire/` | `index.html`, `assets/js/{deck,game,input,main,render,storage}.js`, `assets/styles.css` | `test/game.test.js` |

## Shared Design Catalog Note

All 4 design explorers integrate with `apps/system/design-style-catalog.js` and share the `design-explorers` OpenAPI tag in `apps/system/ai/build-specs.js`. Historically, design HTML files were large single-file explorers (`100_dashboard_designs.html`, etc.) refactored into `index.html` + `app.js` — always check current filenames on disk before editing.

## Invariants

1. **Per-Style `SKILL.md` Export**: Every design explorer must produce valid YAML-frontmattered `SKILL.md` exports for AI agents.
2. **Hub Tagging**: Keep `skill.md` tag metadata aligned with `apps/apps.js` (`52-COT.md`).
3. **Pinball Physics**: Deterministically test collision/table bounds with `physics.test.js` and `tables.test.js`.
4. **Solitaire Storage**: Preserve undo history and Draw 1 / Draw 3 state transitions cleanly.

## Verification

```powershell
node --test apps/paint/test/paint.test.js apps/pinball/test/physics.test.js apps/pinball/test/tables.test.js apps/solitaire/test/game.test.js apps/test/design-styles-and-drives.test.js
```
