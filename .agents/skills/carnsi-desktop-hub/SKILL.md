---
name: carnsi-desktop-hub
description: >-
  Develop, debug, and verify the carn.si landing page, start-up sequence,
  portfolio CV, service-worker cache, and /apps/ desktop hub (apps/apps.js,
  apps/apps.css, apps/index.html, apps/app-loader.js, apps/app-store.js).
  Use this skill when working on root navigation, app discovery, loading screens,
  taskbar/desktop UI, offline caching, or portfolio styling.
---

# `carn.si` Desktop Hub, Landing & Portfolio

## Owned Files

- **Landing & Boot**: `index.html`, `css/landing.css`, `css/loader.css`, `js/landing.js`, `js/loader.js`, `start-up/{index.html,start-up.css,start-up.js}`
- **Site Cache & Restore**: `sw.js`, `css/site-cache.css`, `js/site-cache.js`, `js/site-db-restore.js`, `js/blank-site-export.js`, `site-manifest.json`
- **Portfolio / CV**: `portfolio/index.html`, `portfolio/css/{style.css,print.css}`, `portfolio/js/main.js`, `portfolio/assets/*.svg`
- **Desktop Hub**: `apps/index.html`, `apps/apps.js`, `apps/apps.css`, `apps/app-loader.js`, `apps/app-store.js`, `apps/app-telemetry.js`, `apps/ui-extras.js`, `apps/bg.js`, `apps/bg.css`, `apps/previews/*.svg`

## Hotspot Warnings

`agy-history` recorded massive repeated reads on these files:
- `apps/apps.js` (**484 reads**)
- `apps/apps.css` (**124 reads**)
- `apps/index.html` (**97 reads**)

Always search with `Select-String`/`rg` first and pass explicit `StartLine`/`EndLine` to `read_file`.

## Critical Invariants

1. **App Discovery**: `apps/apps.js` discovers apps via the GitHub Git Trees API with a same-origin fallback and excludes `apps/.Archive/`.
2. **Iframe Sandbox**: `AppLoader.SANDBOX_ATTR` in `apps/app-loader.js` must **never** contain `allow-popups` (tested by `apps/test/security-policy.test.js`).
3. **`file://` Compatibility**: Loading overlays (`js/loader.js`, `apps/index.html`) must cleanly dismiss even under `file://` without hanging forever (historical regression in `552-COT.md`).
4. **BIOS / Start-up Flow**: Landing → `start-up/` handoff passes timestamp state via `js/landing.js` (`277-COT.md`). Test both direct navigation and entry from `/`.
5. **Service Worker Cache**: Changes to `shouldCacheRepoPath` or cached paths in `sw.js` require regenerating `site-manifest.json` via `node scripts/generate-site-manifest.js`.
6. **Portfolio Print Safety**: Keep `portfolio/css/print.css` aligned when editing `portfolio/index.html` (most edited file in `agy-history`, 75 edits).

## Verification

```powershell
node --test apps/test/app-store.test.js apps/test/bg.test.js apps/test/site-cache.test.js apps/test/security-policy.test.js
py -3 .agent/scripts/dev_cycle.py audit-html index.html apps/index.html portfolio/index.html start-up/index.html
```
