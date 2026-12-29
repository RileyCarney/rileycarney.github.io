# Implementation Plan: Make carn.si Load and Run Faster

Status: **COMPLETED (all 10 items implemented and verified).**

## Completed Summary (Measured Before vs. After)

| # | Item | Result |
|---|---|---|
| 1 | Prebuilt `apps/apps-index.json` | Generated 25-app index (**9.3 KB**) via `scripts/generate-site-manifest.js`; `apps/apps.js` reads it first on load instead of probing ~25 full HTML pages with `no-cache`. |
| 2 | Preload `/apps/` boot scripts | Added 9 `<link rel="preload" as="script">` tags in `apps/index.html` matching `boot.js`. |
| 3 | `rc-travel` maps to WebP | Converted **195** map PNGs to WebP (**23.87 MB → 11.47 MB**, **-52.0%** / **-12.4 MB**), updated 88 paths in `apps/rc-travel/app.js`, 192 paths in `apps/rc-travel/maps/data/*.json`, and 194 paths in `apps/rc-travel/maps/maps.js` (**0** broken refs, **0** leftover PNGs). |
| 4 | Lazy-load large hub scripts | Removed `ri-tutorial.js` (159.4 KB) and `iam-ui.js` (162.0 KB) from `apps/index.html` (**-321.4 KB** initial parse/download); loaded on demand via `window.__carnsiLoadScript` in `ri-director.js` and `apps/apps.js`. |
| 5 | Minify `apps/apps.js` | Built `apps/apps.min.js` via `esbuild` (**785.5 KB → 411.0 KB**, **-47.7%**) and updated `apps/system/auth/boot.js` to load `apps.min.js?v=5`. |
| 6 | Split `rc-typing` corpus | Split `corpus.js` (**638 KB**) into 6 category files under `apps/rc-typing/assets/corpus-*.js`; initial load uses only `corpus-prose.js` (**56.3 KB**, **-91.2%**) and lazy-loads other categories on demand. |
| 7 | Self-host fonts | Downloaded & deduplicated 8 `woff2` files under `assets/fonts/` (**204.6 KB** total; **77.9 KB** on `/`), created `css/fonts.css` & `portfolio/css/fonts.css`, added font preloads, and tightened CSP to `style-src 'self'; font-src 'self';` in `index.html` and `portfolio/index.html`. |
| 8 | Opt-in GitHub API discovery | `apps/apps.js` skips `discoverFromGitHub()` on normal load when `apps/apps-index.json` succeeds; runs it only on explicit refresh (`bypassCache`) or fallback. |
| 9 | Pause hidden stats timer | Replaced always-on 1s `setInterval` in `apps/apps.js` with a managed **10s** interval paused when `document.visibilityState === 'hidden'`. |
| 10 | Optimize images | Re-encoded `profile.jpg` (**145 KB → 17.5 KB**) + `profile.webp` (**11.5 KB**), and `LogoReduced.jpg` (**45 KB → 8.8 KB**) + `LogoReduced.webp` (**7.5 KB**); updated `index.html` and `portfolio/index.html` (`<picture>` + `decoding="async"`). |

Also bumped `SHELL_CACHE_NAME` in `sw.js` to `carnsi-shell-v2` and regenerated `site-manifest.json` + `apps/apps-index.json`.

## Verification Results
- `node --check`: **10/10** edited JS files passed.
- `py -3 .agents/scripts/dev_cycle.py audit-html`: **33 HTML files audited, 0 violations**.
- `sw.js` `shouldCacheRepoPath` / `getMimeType`: all new asset types (`.json`, `.min.js`, `.woff2`, `.webp`, `.css`) return `CACHE` with correct MIME types.
- `py -3 .agents/scripts/dev_cycle.py test-app all`: **478/481 passed** on initial run; fixed the 1 regression we introduced in `apps/test/ri-mascot.test.js` (now **62/62 passing**), leaving **479/481 passing**. The 2 remaining failures are pre-existing in `apps/test/ai-api.test.js` (missing `sheet` entry in OpenAPI / AI manifest, untouched by this task).

---

## What this repo does

`carn.si` is a static site on GitHub Pages. It has a landing page (a Hilbert-curve animation), a portfolio, and `/apps/`: a desktop-style hub with about 25 client-side apps plus a "system" layer (login, crypto, a mascot, a shell, an app manager). There is no backend and no build step. Files ship exactly as written.

**Load I assumed:** one visitor per browser tab, often on a phone or a slow connection, first visit on a cold cache. GitHub Pages serves static files with a short cache (about 10 minutes) and I cannot change its headers.

## Where the time goes today (measured from files)

| Path | What happens | Cost |
|---|---|---|
| `/apps/` first load | About 45 `<script defer>` tags in `apps/index.html`, then `boot.js` loads 9 more scripts **one after another** | Roughly 3 MB of JS, in a waterfall |
| `/apps/` app list | Fetches `index.html` of **every app** (about 25) with `cache: 'no-cache'`, plus `app.json`, plus the GitHub API, plus a link crawl | 25+ requests and 1-2 MB before the list is complete |
| `rc-travel` | 209 map PNGs, 24.7 MB in total, about 500 KB each | Large downloads, slow on mobile |
| `rc-typing` | `corpus.js` (638 KB) loaded up front | Blocks the typing page |
| `/` landing | Render-blocking Google Fonts CSS from another domain | Delays first paint |

---

## Must fix (biggest real wins)

### 1. App list probes every app's full HTML on every load (`apps/apps.js:L837-930`, `L1063`)
- **What this is:** To show the app grid, the hub downloads each app's whole `index.html` (and `app.json`) just to read its title, description, size and latency.
- **Problem:** About 25 requests start at once and all use `no-cache`, so each one re-checks with the server even when the file is cached. The grid waits for the slowest. Some pages are large (`rc-travel`, `to-do-list`, and so on).
- **Fix:** Extend the existing manifest script (`scripts/`, which already writes `site-manifest.json`) to also write `apps/apps-index.json` with title, description, tags and byte size per app. The hub reads that one small file first and renders at once. The live probe then runs in the background, only to refresh latency. Drop `cache: 'no-cache'` for the probe, because the service worker already revalidates.
- **If we skip it:** The hub stays slow to fill in, and gets worse with every app added.

### 2. Script waterfall on `/apps/` (`apps/index.html`, `apps/system/auth/boot.js:L17-35`)
- **What this is:** `boot.js` appends 9 scripts one by one and waits for each (`loadScript`), including `apps.js` at 780 KB.
- **Problem:** Each script waits for the one before it to download and run, so the network sits idle between them. Total time is the sum of the files, not the slowest one.
- **Fix:** Add `<link rel="preload" as="script">` for those 9 files in `apps/index.html`, so they download in parallel. Keep the sequential execution that boot relies on. About 8 lines, no behaviour change.
- **If we skip it:** The hub stays blocked on a chain of downloads on slow connections.

### 3. `rc-travel` map images are 24.7 MB (`apps/rc-travel/maps/**`)
- **What this is:** 209 PNG map tiles (about 500 KB each for `pnw/`). `app.js` builds `new Image()` objects (L571, L1104).
- **Problem:** PNG is the wrong format for aerial photos. A visit to the travel app, or "download site for offline", pulls tens of MB.
- **Fix:** One-time script converts the maps to WebP (usually 70-85% smaller), updates the paths in `app.js`, and keeps the PNGs out of the tree. Check that `Image` loading is on demand (per city), not all at once.
- **If we skip it:** The travel app stays the heaviest page by far, and offline download stays huge.

## Should fix

### 4. Huge files only needed sometimes load on every hub start (`apps/system/*`)
- **What this is:** `iam-ui.js` 162 KB, `ri-tutorial.js` 159 KB, `ri-director.js` 154 KB, `shell-bash.js` 142 KB, `shell-commands.js` 118 KB, `app-adapters.js` 89 KB, `ri-dogs.js` 50 KB, and more. Most are in the head `<script defer>` list.
- **Problem:** Login UI settings, the tutorial, the mascot director, and the AI adapters are used only after a click or after login. They still delay the first usable screen.
- **Fix:** Move the tutorial, shell, adapters, dogs and nugget-chat scripts to load on first use, with the same `loadScript()` helper that `boot.js` already has. Start with `ri-tutorial.js` and the shell files: they are the largest and the least often used. Needs a small test pass because other files may call them directly.
- **If we skip it:** About 600 KB of JS parses and runs before the user sees anything useful.

### 5. `apps.js` is one 780 KB, 20k-line unminified file
- **What this is:** The whole hub UI in a single file, served as written.
- **Problem:** Large parse and transfer time, and the browser re-downloads all of it when one line changes (`?v=4` is bumped by hand).
- **Fix:** Add a tiny optional minify step (`npx esbuild apps/apps.js --minify`) to the release script, writing `apps.min.js`. That alone cuts roughly 50% before gzip. Do not rewrite or split the file now.
- **If we skip it:** Slow first parse on phones.

### 6. `rc-typing` corpus loaded before the app can start (`apps/rc-typing/index.html:L375`)
- **What this is:** 638 KB of passages in one script, read into `window.RC_TYPING_CORPUS`.
- **Problem:** The page needs only the category the user picks.
- **Fix:** Split into `corpus-prose.js`, `corpus-code.js`, `corpus-symbols.js` and load the selected one. Or minify first (cheap, about 15% gain) and defer the rest. Pick one.
- **If we skip it:** Typing app starts a little slower. Low risk if left.

### 7. Third-party fonts block first paint on `/` (`index.html:L~10-14`)
- **What this is:** `fonts.googleapis.com` CSS in the head for Inter and JetBrains Mono.
- **Problem:** A stylesheet from another domain blocks rendering. If it is slow, the landing animation waits. It also leaks visitor IPs to Google.
- **Fix:** Self-host two `woff2` files under `assets/fonts/`, add `<link rel="preload" as="font" crossorigin>` for the one used above the fold, keep `font-display: swap`.
- **If we skip it:** First paint depends on a third party.

## Nice to have

### 8. GitHub API call on every hub load (`apps/apps.js:L679-690`)
- **What this is:** Discovery asks the public GitHub API for the whole repo tree.
- **Problem:** The unauthenticated limit is 60 requests an hour per IP, so shared networks hit 403 (the code already handles it). The result duplicates the manifest from finding 1.
- **Fix:** After finding 1 lands, make this call opt-in (only when the user presses refresh). Net deletion of code.
- **If we skip it:** One extra slow request per load, plus occasional rate-limit logs.

### 9. 1-second timer always running in the hub (`apps/apps.js:L2286`)
- **What this is:** `setInterval(flushActiveAppTime, 1000)` for app-time statistics.
- **Problem:** Wakes the page every second even when the tab is hidden, which costs battery.
- **Fix:** Start it only while `document.visibilityState === 'visible'`, or flush every 10 s. The `visibilitychange` handler already flushes on hide.
- **If we skip it:** Small battery cost.

### 10. Images without sizes (`assets/profile.jpg` 145 KB, `LogoReduced.jpg` 45 KB)
- **What this is:** Portfolio and landing images served at full size.
- **Problem:** Likely larger than displayed.
- **Fix:** Re-encode `profile.jpg` as WebP at 2x display size, add `width`/`height` and `loading="lazy"` for below-the-fold images. Expect about 100 KB saved.
- **If we skip it:** Minor.

---

## Suggested order and verification

1. Do 2, 8 (partly), 9 first: tiny, safe, no behaviour change.
2. Then 1 (manifest), then 3 (maps), then 5 (minify), then 4, 6, 7, 10.
3. After each step: run the existing unit tests under `apps/test/`, and compare the Chrome DevTools Network tab (total KB, time to the app grid) before and after on "Slow 4G" with cache disabled.
4. Bump the cache version in `sw.js` (`carnsi-shell-v1`) and the `?v=` numbers when files change, so users do not get stale copies.

**Verdict:** Fix 1 and 2 first (one manifest file and one preload list), then 3 (24.7 MB of maps) for the biggest saving.

**Lean:** about -60 lines, 0 dependencies possible (finding 8 only). Finding 5 adds one dev-time tool, not a runtime dependency.

**Not checked:** I did not read the app logic in `apps/system/shell/*`, `ri-director.js`, or the 20k lines of `apps/apps.js` beyond the discovery and timer code. I did not run a browser trace, so sizes above come from file sizes on disk, not measured transfer. I did not read `portfolio/index.html` or most individual apps' code. The `.Archive` folder (585 KB) is excluded from the hub already.
