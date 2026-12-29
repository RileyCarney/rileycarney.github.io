# Tutorial Implementation Plan — To do

## Application Summary

To do (`apps/to-do-list/`) is a standalone, zero-backend scrollable task manager with nested folder organization, drag-and-drop sorting, `.zip` Markdown export, and optional post-quantum encryption (`ML-KEM-512 + Argon2id (64 MiB, t=3, p=1) + AES-256-GCM`) with automatic Vault v1/v2 → v3 migration.

## Mascot Presentation: Professor Ri

Whenever To do is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Scrollable Task Engine & CRUD State

#### Summary

`assets/engine.js` and `assets/app.js` manage task creation (`+`), completion toggling (right-aligned checkmarks), bulk/item deletion (trash icon), and clean state updates with zero external backend dependencies.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws a minimal task record on the blackboard: keeping task state inside a tiny, well-typed engine (`id`, `text`, `done`, `folderId`) makes list filtering, toggling, and undo/sync fast and reliable.

```text
[Task Action: + / Toggle / Delete] -> [engine.js State Mutation] -> [Re-render List]
```

#### Software Company Infrastructure & Architecture Examples

- **Todoist / Things**: Use compact local task objects indexed by stable IDs and folder/project references so rapid check-offs remain instant even offline.
- **Linear**: Applies optimistic local state mutations so adding or completing items updates the UI with zero perceived lag.
- **Apple Reminders**: Separates list metadata from task item records to make reordering and bulk cleanup fast and safe.

#### Interactive Target

- **Selector**: `#add-todo-form, #todo-list-scroll`
- **Anchor**: `50%, 34%`
- **Tour Spot**: `Task Quick-Add & List`

### Piece 2: Hierarchical Folder Explorer & Drag-and-Drop

#### Summary

The built-in File Explorer supports `/ (Root)`, nested folders, drag-and-drop task/folder organization, and path navigation so tasks scale cleanly from quick checklists to structured projects.

#### Professor Ri's Blackboard Lesson

Professor Ri sketches a tree with parent pointers: representing folders with `parentId` links lets you nest projects arbitrarily deep and move an entire subtree in O(1) time simply by updating one pointer!

```text
[/ (Root)]
  |-- Work/      (parentId: root)
  |     +-- Q4/  (parentId: work)
  +-- Personal/  (parentId: root)
```

#### Software Company Infrastructure & Architecture Examples

- **Google Drive / Dropbox**: Model folder hierarchies as metadata trees where moving a folder updates parent edges without rewriting child file payloads.
- **Notion / Obsidian**: Pair nested sidebar trees with drag-and-drop reparenting to organize notes and checklists effortlessly.
- **VS Code Explorer**: Tracks tree expansion state and drag-drop targets cleanly over flat ID-indexed node maps.

#### Interactive Target

- **Selector**: `#toggle-folder-form-btn, #todo-board`
- **Anchor**: `26%, 54%`
- **Tour Spot**: `Nested Folder Explorer`

### Piece 3: Optional Post-Quantum Encryption & Vault Migration

#### Summary

`assets/mlkem512.js` and `assets/crypto.js` implement optional password-protected encryption combining NIST FIPS 203 `ML-KEM-512`, `Argon2id` (`64 MiB, t=3, p=1`), and `AES-256-GCM`, automatically migrating older Vault v1/v2 formats to v3.

#### Professor Ri's Blackboard Lesson

Professor Ri writes `v1/v2 -> v3` on the chalkboard: security algorithms evolve! Building automatic schema-versioned vault migration lets older encrypted task lists upgrade seamlessly to post-quantum ML-KEM-512 + Argon2id without locking users out of legacy data.

```text
[Password + Salt] -> [Argon2id 64MiB] --+
                                         +-> [AES-256-GCM] -> Encrypted Tasks
[ML-KEM-512] ---------------------------+   (auto-migrates v1/v2 -> v3)
```

#### Software Company Infrastructure & Architecture Examples

- **1Password / Bitwarden**: Use versioned vault envelope headers (`v1/v2/v3`) to transparently upgrade KDF parameters and ciphers on unlock.
- **Signal / Cloudflare**: Layer post-quantum ML-KEM key encapsulation alongside battle-tested classical symmetric encryption.
- **KeePass**: Supports progressive KDF algorithm upgrades (AES-KDF -> Argon2id) while maintaining backward read compatibility.

#### Interactive Target

- **Selector**: `#lock-vault-btn, #hotkeys-btn, #todo-counts`
- **Anchor**: `76%, 16%`
- **Tour Spot**: `Encryption & Vault Lock`

### Piece 4: Markdown `.zip` Export & Hub AI Action Gate

#### Summary

Users can export tasks and nested folders as a `.zip` archive of Markdown files, while `CarnSiAI` / WebMCP exposes `listTasks` (read) and `createTask` (write, requires `confirm: true`), returning `VAULT_LOCKED` when encryption is active and locked.

#### Professor Ri's Blackboard Lesson

Professor Ri circles the `.zip` archive and `VAULT_LOCKED` badge: exporting plain Markdown preserves long-term data ownership, while fail-closed `VAULT_LOCKED` responses guarantee AI agents never bypass user encryption!

```text
[Folder Tree] -> [Markdown Generator] -> [In-Browser .zip Export]
[CarnSiAI]    -> Locked? VAULT_LOCKED | Unlocked: listTasks / createTask(confirm)
```

#### Software Company Infrastructure & Architecture Examples

- **Obsidian / Logseq**: Store and export tasks in portable human-readable Markdown directories so users are never locked into a proprietary format.
- **Notion**: Supports hierarchical Markdown + ZIP exports preserving folder structure across workspaces.
- **Apple Siri / Shortcuts**: Enforce device-lock checks (`VAULT_LOCKED`) before allowing automated assistants to read or mutate private reminders.

#### Interactive Target

- **Selector**: `#download-menu-btn, #todo-search-input`
- **Anchor**: `84%, 24%`
- **Tour Spot**: `Markdown ZIP Export & Search`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/to-do-list/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `to-do-list`.
- [x] Add optional highlights on the quick-add `+` bar, nested folder explorer, and encryption toggle.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
