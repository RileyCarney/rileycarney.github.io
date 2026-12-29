# Tutorial Implementation Plan — Music Player

## Application Summary

Music Player (`apps/music-player/`) is a 100% client-side audio player and folder organizer backed by the shared virtual `/data/` IndexedDB filesystem (`carnsi_virtual_files_v1`). It supports importing MP3, WAV, OGG, M4A, FLAC, AAC, Opus, and WebM files into `/data/music/`, respects system and org-admin lock rules, and exposes read/write actions via `CarnSiAI`.

## Mascot Presentation: Professor Ri

Whenever Music Player is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Shared Virtual `/data/` IndexedDB Filesystem

#### Summary

`app.js` connects to the hub's shared `carnsi_virtual_files_v1` IndexedDB drive (`apps/system/virtual-files.js`) so imported songs live inside `/data/music/` and remain inspectable across the OS shell and other hub apps.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws a folder tree on the blackboard: storing tracks in a shared virtual filesystem instead of a private app database means the Music Player, Shell, and file managers all operate on the exact same files.

```text
[/data/]
  |-- music-player.app (system locked)
  |-- README.txt       (system locked)
  +-- music/           (user folders & audio blobs)
```

#### Software Company Infrastructure & Architecture Examples

- **Apple (iOS / macOS File Provider)**: Exposes app-accessible folders through a unified virtual filesystem layer shared across Finder, Music, and third-party apps.
- **Google Drive / ChromeOS Files**: Mounts cloud and local directories into one canonical path namespace consumed identically by media players and terminal tools.
- **Dropbox**: Separates directory metadata trees from content blobs so folder moves and renames stay instantaneous without re-copying audio files.

#### Interactive Target

- **Selector**: `#mp-folder-tree, #mp-sidebar-add-folder`
- **Anchor**: `18%, 44%`
- **Tour Spot**: `Virtual /data/ Folder Tree`

### Piece 2: Permission & Lock Enforcement Model

#### Summary

Default system entries (`/data`, `/data/music`, `/data/music-player.app`, `/data/README.txt`) and repo files are permanently locked against deletion, overwrite, or unlocking, while org admins (`manageOrg`) can lock/unlock user-created files and folders inside `/data/`.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk pointer on the padlock icon: file-level immutability protects system integrity at the storage layer itself — enforcing lock rules in the shared filesystem means no app UI bug or rogue API call can accidentally delete core entries.

```text
[Delete / Move / Overwrite] -> [Check System Lock] -> Denied (if locked)
                            -> [Check Org Admin]   -> Allow / Deny
```

#### Software Company Infrastructure & Architecture Examples

- **Linux / Unix OS**: Uses immutable file flags and root-owned system directories (`/bin`, `/usr`) to separate protected OS artifacts from user media libraries.
- **AWS S3 (Object Lock)**: Enforces retention and immutability policies directly at the storage layer so neither client apps nor accidental scripts can delete locked objects.
- **Google Workspace Shared Drives**: Separates manager lock/organization permissions from viewer/contributor roles across shared team folders.

#### Interactive Target

- **Selector**: `#mp-folder-lock-btn, #mp-folder-delete-btn, #mp-new-folder-btn`
- **Anchor**: `24%, 18%`
- **Tour Spot**: `Lock & Permission Controls`

### Piece 3: Audio Import, Decoding & Playback Pipeline

#### Summary

`index.html`, `style.css`, and `app.js` ingest local audio files (MP3, WAV, OGG, M4A, FLAC, AAC, Opus, WebM), manage object URLs cleanly, and drive browser-native playback controls (play/pause, seek, track switching, and folder browsing).

#### Professor Ri's Blackboard Lesson

Professor Ri sketches a sound wave in chalk: browsers store audio blobs in IndexedDB and stream them through temporary `URL.createObjectURL(blob)` references. Revoking unused object URLs frees RAM promptly when switching playlists!

```text
[Local Audio File] -> [Store Blob in /data/music/]
[Select Track]     -> [createObjectURL] -> [<audio> Engine] -> [Playback UI]
```

#### Software Company Infrastructure & Architecture Examples

- **Spotify**: Decouples library metadata browsing from chunked audio streaming decoders so switching folders or queues stays instant.
- **Apple Music**: Manages cached local audio containers alongside playback queue state machines with gapless transitions and transport controls.
- **SoundCloud**: Streams browser-compatible audio containers progressively while keeping timeline scrubbing responsive without full re-downloads.

#### Interactive Target

- **Selector**: `#mp-import-btn, #mp-track-list, #mp-play-btn`
- **Anchor**: `62%, 52%`
- **Tour Spot**: `Import & Playback Deck`

### Piece 4: Hub AI & Library Action Bridge

#### Summary

Music Player exposes `listLibrary` (read-only) and `createFolder` (write) through `CarnSiAI` / WebMCP (`apps/music-player/openapi.json`), letting assistants browse folders or organize playlists safely under hub permission gates.

#### Professor Ri's Blackboard Lesson

Professor Ri circles the read vs write labels on the blackboard: splitting read-only discovery (`listLibrary`) from mutating operations (`createFolder`) follows least-privilege design so assistants can inspect libraries freely while writes stay governed.

```text
[CarnSiAI / WebMCP] -> listLibrary (read)   -> Folder & Track Tree
                    -> createFolder (write) -> /data/music/<name>
```

#### Software Company Infrastructure & Architecture Examples

- **Spotify Web API**: Uses scoped OAuth permissions separating playlist reads from playlist/folder mutations.
- **Sonos**: Exposes structured local/cloud playback and library query endpoints so voice assistants and controllers interoperate reliably.
- **Home Assistant**: Models media players as typed entities with explicit read state and validated write commands.

#### Interactive Target

- **Selector**: `#mp-search-input, #mp-seek-slider, #mp-now-title`
- **Anchor**: `56%, 86%`
- **Tour Spot**: `Search & Now Playing Bar`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/music-player/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `music-player`.
- [x] Add optional highlights on the `/data/music/` folder sidebar, import button, and playback bar.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
