---
name: carnsi-app-site-exporter
description: >-
  Develop, style, and extend the Site Exporter app (apps/site-exporter/) in carn.si. 100% client-side custom, blank, full, and GitHub repository `.zip` archive exporter for `carn.si`, hosted at `https://carn.si/apps/site-exporter/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Site Exporter` (`apps/site-exporter/`)

Site Exporter (apps/site-exporter/) is a 100% client-side archive builder that replaces the inline cache export buttons in carn.si. It reads either cached Service Worker site versions or site-manifest.json fallback files, applies presets (Full Site + Data, Blank System Site, Minimal Hub, Custom), lets you toggle individual sections, apps, and files, optionally bundles a browser database snapshot (localStorage + IndexedDB auto-restore), strips Ri Mascot / NPC UI, selectively patches apps/apps.css themes, injects apps/blank-site-config.js, downloads GitHub repository archives, and saves/loads reusable JSON selection profiles.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/site-exporter/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/site-exporter/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/site-exporter/app.js` | Primary application controller & DOM wiring |
| `apps/site-exporter/exporter-engine.js` | Pure-JS domain engine, parser, or logic module |
| `apps/site-exporter/llms.txt` | AI-readable capability overview for agents |
| `apps/site-exporter/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/site-exporter/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |

## Architectural Pieces (from `tutorial.json`)

- **Source Version Picker & Export Presets**: app.js detects whether a Service Worker cache is active to pull any cached branch via EXPORT_SITE, or falls back seamlessly to site-manifest.json (including under file://). One-click presets (Full Site + Data, Blank System Site, Minimal Hub, Custom) configure options and file selections via exporter-engine.js.
- **Export Options, DB Snapshot & Selective Theme Patching**: Toggle whether localStorage/IndexedDB state is captured into site-db-snapshot.js for auto-restore, strip Ri Mascot/NPC assets and HTML elements, inject apps/blank-site-config.js with includedApps, and pick any subset of themes so blank-site-export.js strips unselected CSS blocks cleanly.
- **Per-Component & Per-File Customizer Tree**: categorizeSiteFiles() organizes every file into four collapsible sections (Site Core, Desktop Hub, System Subsystems, and Applications) with tri-state checkboxes, live file/byte counts, search filtering, and bulk helpers like Exclude >1 MB, Exclude Docs/Specs, Select Visible, and Collapse All.
- **Zero-Dependency ZIP Builder, Repo Archive & Export Profiles**: Exports pack selected buffers in-browser using RCSiteDbTransfer.buildZipParts (STORE + CRC-32) with custom filenames and progress tracking. Users can also download the matching GitHub repository .zip archive directly or serialize/reload their exact configuration as a portable JSON profile.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-fg`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: Semantic HTML DOM.
- **Typography**: `var(--se-font)`, `var(--se-font-head)`.
- **Responsive Breakpoints**: `(max-width: 680px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#se-stat-files`, `#se-stat-bytes`, `#se-version-select`, `#se-check-update-btn`, `#se-update-now-btn`, `#se-export-zip-btn`, `#se-export-repo-btn`, `#se-save-profile-btn`, `#se-load-profile-btn`, `#se-profile-file-input`, `#se-opt-db`, `#se-opt-npcs`, `#se-opt-config`, `#se-theme-list`, `#se-filename-input`, `#se-status-bar`, `#se-status-text`.

### Key CSS Custom Properties

- `--se-bg: var(--d-bg, #0d1117)`
- `--se-surface: var(--d-surface, #161b22)`
- `--se-surface2: var(--d-surface2, #1f2630)`
- `--se-text: var(--d-text, #e6edf3)`
- `--se-muted: var(--d-muted, #8b949e)`
- `--se-border: var(--d-border, #30363d)`
- `--se-accent: var(--d-accent, #2f81f7)`
- `--se-accent-fg: var(--d-accent-fg, #ffffff)`
- `--se-danger: #d1242f`
- `--se-ok: #2da44e`
- `--se-warn: #d29922`
- `--se-radius: var(--d-radius, 0px)`
- `--se-border-w: var(--d-border-w, 2px)`
- `--se-shadow: var(--d-shadow, none)`

## Script Load Order & System Integrations

Load order in `apps/site-exporter/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/auth/storage-bridge.js`
2. `../system/theme-sync.js?v=1`
3. `../system/no-zoom.js?v=1`
4. `../system/tooltips.js?v=1`
5. `../../js/site-db-restore.js`
6. `../../js/blank-site-export.js`
7. `exporter-engine.js`
8. `app.js`
9. `../../js/loader.js`
10. `../app-telemetry.js`
11. `../system/ai/api-keys.js?v=1`
12. `../system/ai/api-keys-ui.js?v=1`
13. `../system/ai/ai-bridge.js?v=1`
14. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: BroadcastChannel/postMessage
- **Storage Keys / Persistence**: In-memory or via `window.RCSecureStore` / `storage-bridge.js`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/site-exporter/getState (siteExporterGetState)`
- `POST /api/v1/apps/site-exporter/listCatalog (siteExporterListCatalog)`
- `POST /api/v1/apps/site-exporter/getRepoArchiveUrl (siteExporterGetRepoArchiveUrl)`
- `POST /api/v1/apps/site-exporter/exportProfile (siteExporterExportProfile)`
- `POST /api/v1/apps/site-exporter/applyPreset (siteExporterApplyPreset)`
- `POST /api/v1/apps/site-exporter/configureExport (siteExporterConfigureExport)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/test/site-exporter.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
