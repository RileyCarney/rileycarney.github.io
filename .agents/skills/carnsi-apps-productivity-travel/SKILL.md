---
name: carnsi-apps-productivity-travel
description: >-
  Develop and test the productivity, travel, learning, and assessment apps under
  apps/: rc-travel, to-do-list, calendar, amazon-returns, rc-typing, education,
  nugget, and testing. Use this skill when editing travel maps, encrypted to-do
  folders, calendar sync, IndexedDB return tracking, typing certs, or playbooks.
---

# `carn.si` Productivity, Travel & Learning Apps

## App Inventory

| App | Key Files & Notes | Tests |
| :--- | :--- | :--- |
| `apps/rc-travel/` | `index.html` (**HOTSPOT: 324 reads**), `app.js`, **`maps/` (209 offline map files)** | HTML audit only |
| `apps/to-do-list/` | `index.html`, `assets/{app.js,engine.js,styles.css,favicon.svg}` (ML-KEM-512 encrypted folders) | `tests/mlkem512.test.js` (+ FIPS 203 vectors) |
| `apps/calendar/` | `index.html`, `calendar-data.js`, `calendar-day.js`, `calendar.css` (shared events + Travel Planner sync) | `test/calendar.test.js` |
| `apps/amazon-returns/` | `index.html`, `assets/{app.js,db.js,io.js,styles.css,favicon.svg}` (IndexedDB + JSON merge import) | `tests/amazon-returns.test.js` |
| `apps/rc-typing/` | `index.html`, `assets/{app.js,corpus.js,crypto.js,engine.js,styles.css,favicon.svg}` (Ed25519 `.json` certs & vaults) | HTML audit only |
| `apps/education/` | `index.html`, `curriculum-data.js`, `education-app.js`, `education-engine.js`, `education.css` | `test/education.test.js` |
| `apps/nugget/` | `index.html`, `nugget.js`, `nugget-media.js`, `nugget.css` | HTML audit only |
| `apps/testing/` | `index.html`, `testing-app.js`, `testing-engine.js`, `testing.css`, `tests-data*.js` | `test/testing.test.js` |

## Hotspot & Safety Rules

1. **`apps/rc-travel/index.html`**: Second most-read file in the repo (324 reads). Always pass `StartLine`/`EndLine` and avoid scanning the 209 files in `apps/rc-travel/maps/` unless specifically modifying a map dataset.
2. **`apps/amazon-returns/`**: Keep QR codes **completely unmodified** so physical scanners read them reliably. Default JSON import mode is Merge.
3. **`apps/to-do-list/`**: Note the directory is `tests/` (plural), not `test/`. Always verify FIPS 203 vectors via `tests/mlkem512.test.js` when editing encryption logic.
4. **`apps/calendar/`**: Keep event schema synchronized with `apps/ui-extras.js` taskbar calendar popup and `rc-travel`.
5. **`apps/rc-typing/`**: Historical edits heavily tuned button layout, dark theme styling, and removed redundant app-info blocks (`21-COT.md`, `35-COT.md`, `39-COT.md`). Keep `assets/crypto.js` verifiable certificate output intact.

## Verification

```powershell
node --test apps/calendar/test/calendar.test.js apps/amazon-returns/tests/amazon-returns.test.js apps/education/test/education.test.js apps/testing/test/testing.test.js apps/to-do-list/tests/mlkem512.test.js
py -3 .agent/scripts/dev_cycle.py audit-html apps/rc-travel apps/rc-typing apps/nugget
```
