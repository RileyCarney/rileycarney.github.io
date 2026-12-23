# Security & Bug Audit Report (`carn.si` / `rileycarney.github.io`)

**Date:** 2026-12-23
**Method:** `/ponytail:ponytail-audit` across the entire repository, followed by minimal surgical fixes and full verification.
**Baseline → Final:** `6a01bbc` → `870f217` (39 files changed, `+471 / -334` lines).

## What This Repo Does & Assumed Load

Static personal site (`carn.si`) hosted on GitHub Pages with no backend server: a Hilbert-curve landing page (`/`), BIOS boot screen (`/start-up/`), CV (`/portfolio/`), and a retro desktop app hub (`/apps/`) hosting standalone client-side tools, games, a virtual shell, an x86 WASM VM, and per-user client-side encrypted storage (`ML-KEM-512` + `Argon2id` + `AES-256-GCM`).

**Assumed load:** Single user per browser session (with optional multi-profile switching on a shared browser), untrusted third-party `.zip` apps installed locally, files up to 250 MB HAR / 50 MB `.profile` / 10 MB images, and occasional developer runs of the Python map-generation scripts.

---

## Verification Summary

| Check | Before Audit | After Fixes |
|---|---|---|
| Storage inventory (`node apps/system/auth/inventory.js`) | **FAIL** (5 unclassified apps) | **PASS** (all apps classified) |
| Node unit tests (`node --test $(find . -name '*.test.js' \| sort)`) | 92 pass, **1 fail**, 1 skipped | **93 pass, 0 fail**, 1 skipped* |
| Targeted security regression assertions | — | **ALL_SECURITY_REGRESSION_CHECKS_PASSED** |
| Python syntax check (`py_compile apps/rc-travel/maps/scripts/*.py`) | — | **PASS** |
| Inline `<script>` syntax check (4 modified HTML files) | — | **PASS** |

*\*Skipped test: `NIST ACVP ML-KEM-512 keyGen & encapDecap FIPS 203 vectors` (external NIST ACVP vector files are not present on disk).*

---

## Fixed Findings

### Must Fix (Security, Auth Bypass, Secret Leakage, Data Loss)

1. **Dead WebSocket message scrubbing in HAR sanitizer** (`apps/har-analyzer/sanitize.js`)
   - **Problem:** The `else` branch for `entry._webSocketMessages` called `scrubBodyText(msg.data, '')` and checked `wsRes.count > 0`, but `scrubBodyText` returns `{ text, modified }` (`undefined > 0` is always `false`). Secrets in WebSocket payloads leaked verbatim when `redactRequestBodies` was unchecked.
   - **Fix:** Gated wholesale redaction on `dropResponseBodies || dropRequestBodies`, passed full `record` arguments to `scrubBodyText`, and checked `wsRes.modified`.

2. **URL userinfo credentials leaked in HAR sanitizer** (`apps/har-analyzer/sanitize.js`)
   - **Problem:** `scrubUrl()` never stripped `scheme://user:pass@host`. Passwords against `localhost` or IPv4 hosts leaked verbatim; TLD hosts leaked usernames and corrupted hostnames via the email regex.
   - **Fix:** Strip `userinfo` (`^([a-z][a-z0-9+.-]*:\/\/)([^/?#@]+)@`) and replace with `[REDACTED:auth]` before running pattern scrubbing.

3. **Base64 HAR bodies with empty `mimeType` skipped redaction** (`apps/har-analyzer/sanitize.js`)
   - **Problem:** When `request.postData.mimeType` or `response.content.mimeType` was missing, `TEXT_MIME_RE.test('')` returned `false`, leaving base64-encoded JSON/text secrets untouched even when a `Content-Type` header was present.
   - **Fix:** Fall back to the `Content-Type` header on both request and response before testing `TEXT_MIME_RE`.

4. **Debounce race could export stale unsanitized HAR** (`apps/har-analyzer/app.js`)
   - **Problem:** Typing in custom redaction inputs debounced `computeSanitizePreview()` by 200 ms without invalidating `state.sanitizeResult`. Clicking Download or Inspect inside that window exported the stale HAR without the new rule.
   - **Fix:** Clear `state.sanitizeResult = null` synchronously in the `input` listener before scheduling the timer.

5. **App Manager and shell `app`/`vm` commands bypassed protected-app auth** (`apps/apps.js`)
   - **Problem:** `openAppManagerWindow()`, `openMobileAppManagerOverlay()`, `openAppInNewWindow()`, shell `app uninstall`, and `vm` commands did not enforce `promptAuthThen` / `isAppAuthRequired`.
   - **Fix:** Wrapped `openAppManagerWindow`, `openMobileAppManagerOverlay`, and `openAppInNewWindow` with `promptAuthThen`, and gated mutating/listing `vm` subcommands and `app uninstall` with `isAppAuthRequired`.

6. **Cross-profile state bleed & incomplete lock/logout cleanup** (`apps/apps.js`)
   - **Problem:** Switching User A → logout → User B merged User A's in-memory `appStats`, `state.appUses`, `activityDb`, and hidden sets into User B and persisted them into User B's encrypted store. Logout did not close protected external popup windows, unmount protected mounted apps, destroy the mobile App Manager overlay, or reset custom app titles.
   - **Fix:** Added `clearProfileStateMaps()` (bumping `appStatsEpoch` / `activityDbEpoch` and clearing all maps/sets) on auth change; closed protected external windows, unmounted protected `state.mountedSlug`, called `closeMobileAppManagerOverlay()`, and reset titles to `app.defaultTitle` when unauthenticated or missing.

7. **Unclassified persistent storage & missing encrypted key** (`apps/system/auth/protected-apps.js`, `apps/system/auth/inventory.js`, `apps/amazon-returns/index.html`, `apps/paint/index.html`)
   - **Problem:** `inventory.js` failed on 5 unclassified apps (`amazon-returns`, `paint`, `pinball`, `solitaire`, `shell`), and `carnsi_hidden_desktop_icons_v1` was missing from `PROTECTED_LOCALSTORAGE_KEYS` (leaking unencrypted across profiles).
   - **Fix:** Added `carnsi_hidden_desktop_icons_v1` to `PROTECTED_LOCALSTORAGE_KEYS`. Classified `amazon-returns` (DB `amazon-returns`) and `paint` (DB `rc-paint-autosave`) as protected and loaded `../system/auth/storage-bridge.js` in both HTML entry points. Classified benign/public-storage apps (`pinball`, `solitaire`, `shell`) in `PUBLIC_APP_SLUGS` and updated `inventory.js` to report them as `public-audited`.

8. **`.profile` import `userId` namespace injection & `secure-storage.js` hardening** (`apps/system/auth/profiles.js`, `apps/system/auth/secure-storage.js`)
   - **Problem:** `importProfileBundle()` accepted arbitrary `srcProfile.userId` strings (e.g., containing `:`), risking namespace delimiter collision inside `u:<userId>:ls:<key>`. `changePassword()` assumed `reg.profiles[key]` still existed after async KDF. `secure-storage.js` `decodeValueAfterDecryption()` and `setDotPath()` did not block unsafe prototype keys, and `writeEncryptedUserData()` did not restrict imported keys/DBs to managed names or validate store/index schema fields.
   - **Fix:** Strictly validated `srcProfile.userId` against `/^[0-9a-f]{16}$/i`, guarded `reg.profiles[key]` in `changePassword()`, skipped `__proto__`/`constructor`/`prototype` in `decodeValueAfterDecryption()` and `setDotPath()`, and gated `writeEncryptedUserData()` on `isManagedStorageKey()` / `isManagedDbName()` with integer version and non-empty string schema name checks.

9. **Missing `e.origin` checks on `postMessage` handlers** (`apps/app-telemetry.js`, `apps/apps.js`, `apps/ui-extras.js`, `apps/system/auth/boot.js`)
   - **Problem:** `carnsi:external-close` and `carnsi:external-telemetry` checked `e.source` without checking `e.origin` on non-opaque origins; `boot.js` and `ui-extras.js` posted `carnsi:close-embedded-app` to `'*'`.
   - **Fix:** Added `e.origin === window.location.origin` checks on non-opaque origins and replaced wildcard `targetOrigin` with `window.location.origin` on non-opaque origins.

10. **Bounded `rewriteJsImports` regex & hardened sandboxed app CSP** (`apps/app-loader.js`)
    - **Problem:** `rewriteJsImports()` used `[\s\S]*?`, which could rewrite unrelated strings across statements or backtrack quadratically on large JS files. `DEFAULT_SANDBOX_CSP` omitted `frame-src`, `base-uri`, and `form-action`. The regex HTML fallback did not strip author CSP `<meta>` tags. All HTML files shared a shim hardcoded to `'index.html'`.
    - **Fix:** Bounded the import/export regex to single statements without crossing quotes/braces/semicolons; appended `frame-src 'none'; base-uri 'none'; form-action 'none';` to `DEFAULT_SANDBOX_CSP`; stripped existing CSP `<meta>` tags in the regex fallback; generated per-file shims with each HTML file's actual path.

11. **Duplicate numeric `id` crash & unbounded image dataURL import** (`apps/amazon-returns/assets/db.js`, `apps/amazon-returns/assets/io.js`)
    - **Problem:** `importReplace()` did not deduplicate numeric `id`s (causing `ConstraintError` aborts); `validatePayload()` did not enforce the 10 MB image cap on `imageDataUrl` (tab crash/OOM risk).
    - **Fix:** Deduplicated explicit IDs via `seenIds` and inserted explicit-ID items before auto-incremented items. Enforced `MAX_IMAGE_BYTES` (base64-adjusted) inside `isValidDataUrl()`.

12. **Partial-write rollback gap when disabling To-Do encryption** (`apps/to-do-list/assets/engine.js`)
    - **Problem:** `disableEncryption()` and `disableEncryptionAsync()` wrote plaintext `DATA`, deleted `VAULT`, and updated `SETTINGS` without rollback on storage quota error.
    - **Fix:** Snapshotted previous `DATA`, `VAULT`, and `SETTINGS` and restored them in `catch` before rethrowing, clearing in-memory keys only after commit succeeds.

13. **Path traversal guard in map generator** (`apps/rc-travel/maps/scripts/generate_pixel_maps.py`)
    - **Problem:** External GeoJSON `postal` / `iso_3166_2` properties were interpolated directly into PNG filenames without `safe_slug()` or a containment check.
    - **Fix:** Wrapped region IDs/folder names in `safe_slug()` and asserted `dest_png.is_relative_to(out_dir.resolve())`.

14. **Floating selection data loss, broken history cap, stale autosave, and pinch-zoom corruption** (`apps/paint/app.js`)
    - **Problem:** Locking a layer during a floating selection discarded lifted pixels because `commitFloating()` cleared `state.floating` before checking `layer.locked`. `pushSnapshotCommand()` omitted `* 4` (RGBA), used `beforeSnap` dims for `afterSnap`, and capped reported bytes at 40 MB. `markDirty(false)` never cancelled a pending 2.5 s autosave timer. Two-finger pinch discarded `activeStroke` without restoring `beforeCanvas`.
    - **Fix:** Called `commitFloating()` inside `onToggleLock`, moved `state.floating = null` after the lock check, computed true RGBA bytes without the 40 MB cap, cancelled `state.autosaveTimer` when `markDirty(false)`, and restored `st.beforeCanvas` on pinch cancel.

---

### Should Fix (Hardening, Edge-Case Bugs, Privacy, Hygiene)

15. **Missing auth/signature headers in HAR sanitizer** (`apps/har-analyzer/sanitize.js`)
    - Added `www-authenticate`, `proxy-authenticate`, `x-amz-signature`, `x-github-signature*`, `x-hub-signature*`, `stripe-signature`, `x-webhook-signature`, `x-signature*`, and `sec-websocket-key`.

16. **Blocked SVG uploads/imports in `amazon-returns`** (`apps/amazon-returns/assets/io.js`)
    - Rejected `.svg`/`.svgz`, `image/svg+xml`, and `data:image/svg+xml` in `validateImageFile()` and `isValidDataUrl()`; replaced `Math.random()` UID fallback with `crypto.getRandomValues()`.

17. **`amazon-returns` DB resilience & validation** (`apps/amazon-returns/assets/db.js`)
    - Cleared cached `dbPromise = null` on open failure/unavailability; verified `reassignToId` exists in `deleteReturnType()`.

18. **ZIP install hardening & cleanup** (`apps/app-store.js`)
    - Attached `.catch(() => {})` on `writePromise` during streaming decompression; rejected duplicate/case-colliding ZIP paths; ran `put()` requests inside the cursor completion callback rather than a separate microtask; simplified redundant symlink condition.

19. **Privacy: deferred third-party IP lookup** (`apps/apps.js`)
    - Removed unconditional `fetchClientIp()` call on desktop hub boot (already triggered on demand when toggling IP reveal).

20. **Missing CSP & `Referrer-Policy` on Pixel Maps + dead YouTube fetch** (`apps/rc-travel/maps/index.html`, `apps/rc-travel/index.html`)
    - Added strict CSP and `no-referrer` meta tags to `maps/index.html`. Removed `ytThumbFromUrl()` (which attempted blocked external requests to `img.youtube.com` violating the offline promise and CSP).

21. **Bounded HTTP downloads in all 5 Python map scripts** (`apps/rc-travel/maps/scripts/*.py`)
    - Replaced unbounded `resp.read()` with a 50 MB read cap across `generate_pixel_maps.py`, `generate_pnw_ultra.py`, `generate_street_maps.py`, `generate_vancouver_full.py`, and `vision_road_pixelizer.py`.

22. **Error handling & metadata accuracy in vaults** (`apps/to-do-list/assets/engine.js`, `apps/rc-typing/assets/engine.js`)
    - Wrapped legacy v1 `decryptText` in `try/catch` to throw `'Incorrect password.'` in `disableEncryptionAsync()` and `changePasswordAsync()`. Zeroed `newKey` in `rc-typing` if upgrade fails and derived `getFiles()` algorithm label from `getDataVaultStatus().kdf`.

23. **Calendar date rollover, prototype collision, & malformed stop guard** (`apps/calendar/calendar-day.js`, `apps/calendar/calendar-data.js`)
    - Added round-trip `parseValidDate()` for `?date=` and `carnsi:calendar-set-date`; allowlisted `ev.kind` CSS classes; switched `byDate()` map to `Object.create(null)`; guarded null/nameless `day.stops` entries.

24. **`ui-extras.js` guards** (`apps/ui-extras.js`)
    - Guarded `e.target && e.target.closest`, prevented overlapping exit timers with `exiting` flag, allowlisted `ev.kind`, and added `noreferrer` to `window.open`.

25. **Path traversal & `printText()` bug in Shell** (`apps/system/shell/shell-fs.js`, `apps/system/shell/shell.js`, `apps/apps.js`)
    - Validated the last path segment (`fileName === '.' || '..'`) in `buildTreeIndex()`, validated leading `'/'` in `loadOverlay()`, updated `sanitizeSitePath()` to decode `%`-encoding and reject encoded `..`/control chars, and fixed `printText()` where `noopener` caused `window.open()` to return `null` (now clears `win.opener = null` after opening).

26. **Duplicate ZIP entry in `general-design`, physics & storage edge cases, paint filename & key guard**
    - `apps/general-design/index.html`: Prefixed exported ZIP folder names with `slugify(p.code)` so the two `"Bohemian"` presets no longer collide at `bohemian/SKILL.md`.
    - `apps/pinball/assets/js/physics.js`: Added per-tick `hitTargets` Set guard for drop targets and moved `tickCooldownMap(b.kickerCooldowns, dt)` inside `if (!b.captured)`.
    - `apps/solitaire/assets/js/storage.js`: Added `Number.isFinite(snap.moves)` check when loading saved history.
    - `apps/paint/app.js`, `apps/paint/file-io.js`: Guarded `(e.key || '').toLowerCase()` and sanitized `/` and `\` in export base filenames.

27. **Auto-open `?app=` only on initial boot** (`apps/apps.js`)
    - Added `didInitialAutoOpen` flag so manual Refresh / `Ctrl+R` no longer re-opens a closed `?app=<slug>` window.

---

### Nice to Have / Lean Cleanups Applied

- **Deleted dead worker:** Removed unused `apps/system/crypto/pbkdf2-worker.js` (-44 lines; superseded by `kdf-worker.js`).
- **Removed duplicate CSS:** Deleted duplicate `.cli-help-panel` CSS block in `apps/system/browser/index.html` (-88 lines).
- **Removed dead code:** Dropped unused `twoFingerNudgeArmed` in `apps/pinball/assets/js/input.js` and redundant `isLeft` ternary in `apps/pinball/assets/js/render.js`.
- **Portfolio cleanup:** Cleared overlapping copy-flash timer and replaced `innerHTML` regex with `textContent` in `portfolio/js/main.js`.

---

## Remaining Notes & Accepted Tradeoffs (Not Changed)

- **External CDN scripts without SRI / floating `@master` BIOS URLs** (`apps/system/browser/index.html`): `v86`, `xterm`, `addon-fit`, `seabios.bin`, and `vgabios.bin` are loaded from jsDelivr without Subresource Integrity hashes, and BIOS URLs reference `@master`. Not modified offline because pinned hashes/commits must be verified against upstream artifacts before updating to avoid breaking VM boot.
- **Standalone single-file HTML CSP `'unsafe-inline'`** (`dashboard-design`, `general-design`, `icon-design`, `website-design`, `rc-travel`, `rc-travel/maps`): Required for self-contained offline single-file execution; no untrusted input reaches DOM/script sinks today.
- **Client-side self-signed Ed25519 keys in `localStorage`** (`apps/rc-typing/assets/engine.js`): Inherent to zero-backend browser signing; already routed through `RCSecureStore` when signed in inside `/apps/`.
- **HAR sanitizer main-thread clone memory** (`apps/har-analyzer/sanitize.js`): `MAX_FILE_BYTES = 250 MB` can cause heavy memory pressure during repeated `JSON.stringify`/`JSON.parse` cloning; consider `structuredClone` or a large-file warning if processing >50 MB captures regularly.
- **Minor non-security lean items left untouched:** Unused `mountApp()` in `apps/apps.js`, unused `deleteSlugFilesInTx` check only left for `uninstallInstalledApp`, stale references in `portfolio/llms.txt`, and `rc-travel` `dupTrip()` ID regeneration / `icsFold()` UTF-8 byte folding / idle globe `rAF` loop.
- **Unchecked:** Static binary image/ISO assets (`*.png`, `*.jpg`, `*.gif`, `linux.iso`), stylesheets (`*.css`) except duplicate `.cli-help-panel`, `implementationplan.md` docs, and live browser UI/audio/VM testing.
