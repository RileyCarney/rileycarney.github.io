---
name: carnsi-site-surfaces
description: >-
  Work on non-/apps/ public site surfaces in carn.si (rileycarney.github.io):
  root landing page (index.html, css/, js/), start-up boot screen (start-up/),
  portfolio/resume (portfolio/), security overview (security/), local server
  plugin page (server/), and offline service worker/cache (sw.js,
  site-manifest.json). Use this skill when editing root pages or site-wide
  offline export/restore scripts.
---

# `carn.si` Site Surfaces & Offline Infrastructure

## Surface Inventory

| Surface | Key Files | Responsibility |
| :--- | :--- | :--- |
| Root Landing | `index.html`, `css/{fonts,landing,loader,site-cache}.css`, `js/{landing,loader,site-cache,blank-site-export,site-db-restore}.js` | Primary entry landing page, loader overlay, site cache UI, and blank/full site export & DB restore helpers |
| Boot / Start-Up | `start-up/{index.html,start-up.css,start-up.js}` | OS-style boot sequence into the `/apps/` desktop hub |
| Portfolio | `portfolio/{index.html,css/{fonts,print,style}.css,js/main.js,assets/*.svg,llms.txt,sitemap.xml}` | Printable/copyable portfolio and resume page (`print.css` for clean PDF output) |
| Security Page | `security/{index.html,security-ri.js,style.css}` | Public security architecture & Ri-guided cryptography/CSP explainer |
| Server Page | `server/{index.html,app.js,style.css,llms.txt}` | Local server plugin documentation & status interface |
| Service Worker & Manifest | `sw.js`, `site-manifest.json`, `scripts/generate-site-manifest.js` | Offline caching and asset manifest generation |

## Invariants

1. **HTML Security Policy**: Every HTML page (`index.html`, `start-up/index.html`, `portfolio/index.html`, `security/index.html`, `server/index.html`) must carry CSP and `referrer=no-referrer` meta tags.
2. **Site Cache & Export Parity**: Changes to cached paths or root scripts must stay synchronized with `js/site-cache.js`, `js/blank-site-export.js`, `js/site-db-restore.js`, and `site-manifest.json`.
3. **Print Layout**: Keep `portfolio/css/print.css` cleanly formatted for browser Print-to-PDF without UI buttons or clipped sections.

## Verification

```powershell
node --test apps/test/site-cache.test.js apps/test/server-plugin.test.js apps/test/security-policy.test.js
node scripts/generate-site-manifest.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
