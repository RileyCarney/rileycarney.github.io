---
name: carnsi-app-music-player
description: >-
  Develop, style, and extend the Music Player — carn.si app (apps/music-player/) in carn.si. 100% client-side audio player and folder organizer backed by the shared virtual `/data/` IndexedDB drive (`carnsi_virtual_files_v1`), hosted at `https://carn.si/apps/music-player/`. Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Music Player — carn.si` (`apps/music-player/`)

Music Player (apps/music-player/) is a 100% client-side audio player and folder organizer backed by the shared virtual /data/ IndexedDB filesystem (carnsi_virtual_files_v1). It supports importing MP3, WAV, OGG, M4A, FLAC, AAC, Opus, and WebM files into /data/music/, respects system and org-admin lock rules, and exposes read/write actions via CarnSiAI.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/music-player/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/music-player/style.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/music-player/app.js` | Primary application controller & DOM wiring |
| `apps/music-player/llms.txt` | AI-readable capability overview for agents |
| `apps/music-player/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/music-player/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/music-player/sitemap.xml` | App sitemap entry |

## Architectural Pieces (from `tutorial.json`)

- **Shared Virtual /data/ IndexedDB Filesystem**: app.js connects to the hub's shared carnsi_virtual_files_v1 IndexedDB drive (apps/system/virtual-files.js) so imported songs live inside /data/music/ and remain inspectable across the OS shell and other hub apps.
- **Permission & Lock Enforcement Model**: Default system entries (/data, /data/music, /data/music-player.app, /data/README.txt) and repo files are permanently locked against deletion, overwrite, or unlocking, while org admins (manageOrg) can lock/unlock user-created files and folders inside /data/.
- **Audio Import, Decoding & Playback Pipeline**: index.html, style.css, and app.js ingest local audio files (MP3, WAV, OGG, M4A, FLAC, AAC, Opus, WebM), manage object URLs cleanly, and drive browser-native playback controls (play/pause, seek, track switching, and folder browsing).
- **Hub AI & Library Action Bridge**: Music Player exposes listLibrary (read-only) and createFolder (write) through CarnSiAI / WebMCP (apps/music-player/openapi.json), letting assistants browse folders or organize playlists safely under hub permission gates.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-accent2`, `--d-bg`, `--d-border`, `--d-border-w`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-shadow`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: Inline `<svg>`.
- **Typography**: `var(--mp-font-body)`, `var(--mp-font-mono)`.
- **Responsive Breakpoints**: `(max-width: 720px)`.
- **Key DOM Landmarks / IDs**: `#mp-path-badge`, `#mp-search-input`, `#mp-new-folder-btn`, `#mp-import-btn`, `#mp-file-input`, `#mp-sidebar-add-folder`, `#mp-folder-tree`, `#mp-admin-indicator`, `#mp-folder-lock-btn`, `#mp-folder-delete-btn`, `#mp-dropzone`, `#mp-current-title`, `#mp-current-meta`, `#mp-play-all-btn`, `#mp-refresh-btn`, `#mp-drop-banner`, `#mp-drop-target`, `#mp-track-list`.

### Key CSS Custom Properties

- `--mp-bg: var(--d-bg, #111318)`
- `--mp-surface: var(--d-surface, #1a1d24)`
- `--mp-surface2: var(--d-surface2, #232732)`
- `--mp-border: var(--d-border, #353b4a)`
- `--mp-text: var(--d-text, #f0f2f5)`
- `--mp-muted: var(--d-muted, #9aa3b2)`
- `--mp-accent: var(--d-accent, #3b82f6)`
- `--mp-accent2: var(--d-accent2, #10b981)`
- `--mp-accent-ink: var(--d-accent-ink, #ffffff)`
- `--mp-danger: #dc2626`
- `--mp-warn: #d97706`
- `--mp-radius: var(--d-radius, 2px)`
- `--mp-border-w: var(--d-border-w, 1px)`
- `--mp-shadow: var(--d-shadow, none)`

## Script Load Order & System Integrations

Load order in `apps/music-player/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/theme-sync.js?v=1`
2. `../system/no-zoom.js?v=1`
3. `../system/tooltips.js?v=1`
4. `../system/auth/storage-bridge.js`
5. `../system/virtual-files.js?v=1`
6. `../system/dialog.js?v=1`
7. `../system/ai/ai-bridge.js`
8. `../system/ai/app-adapters.js`
9. `app.js`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `virtual-files.js` (`/data/` IndexedDB virtual filesystem)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `dialog.js` (Themed modal dialogs)

- **Browser APIs**: BroadcastChannel/postMessage
- **Storage Keys / Persistence**: `carnsi_music_player_v1`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/music-player/listLibrary (musicPlayerListLibrary)`
- `POST /api/v1/apps/music-player/createFolder (musicPlayerCreateFolder)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/test/virtual-files.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
