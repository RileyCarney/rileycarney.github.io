# carn.si Shell — Windows CMD Command Support: Implementation Plan

Goal: add every Windows `help` command that can be meaningfully implemented to the carn.si shell (`apps/system/shell/shell.js`). Planning only; no code has been changed.

## 1. Constraints (from `shell.js`)

- The shell is a **browser sandbox** with a **virtual, read-only file tree** of the site repo (`fsDirs`/`fsFiles` built from GitHub's tree API, with `FALLBACK_PATHS`). Paths are POSIX-style (`/apps/paint`). File contents are fetched lazily via `fetchFileText`.
- Commands are dispatched in the `switch (cmd)` in `runCommand`; help is the static `printHelp()` array; Tab-completion uses a hardcoded `commands` list in `handleAutocomplete`.
- Desktop features (apps, styles, VMs, shell manager) go through `requestParentAction` (postMessage to the parent desktop).
- Real OS access (disks, services, ACLs, boot, drivers, processes) is **impossible** from a browser. Those commands cannot do real work.

## 2. Classification

Every command in the Windows list falls into one of four tiers.

### Tier A — Already present (add Windows alias / argument parsing only)
| CMD | Existing | Work |
|---|---|---|
| CD / CHDIR | `cd` | Add `chdir`; `cd` with no args prints cwd (CMD behaviour) in "windows mode" or keep as-is (see §4); accept `cd /d` and `cd ..\\x` (backslashes). |
| CLS | `cls` | Already works; list in help. |
| ECHO | `echo` | Support `echo on/off`, `echo.` and `echo(`; `%VAR%` expansion (§3.3). |
| EXIT | `exit` | Add `/b [code]` tolerance. |
| HELP | `help` | `help <command>` detail pages (§3.5); CMD-style command table. |
| TYPE | `cat` | Add `type` alias (multiple files supported). |
| TREE | `tree` | Accept `/f` (show files), `/a` (ASCII). Default CMD tree shows dirs only; `-a` stays. |
| FIND | `find` (filename search) | **Conflict**, see §4. |
| FINDSTR | `grep` | Add `findstr` with `/i /n /s /r` flags. |
| MORE | — | Counted in Tier B. |

### Tier B — Fully implementable (virtual FS / pure JS)
| CMD | Behaviour |
|---|---|
| DIR | CMD-style listing: `Volume in drive C is carn.si`, date/time column, `<DIR>`, size, totals. Flags `/a /b /s /o /w`. Reuses `getDirEntries`. |
| MD / MKDIR | Create dir in an **in-memory overlay** (§3.1). |
| RD / RMDIR | Remove empty dir (or `/s` recursively) from overlay. Real repo files are protected; message `Access is denied.` |
| COPY | Copy file to overlay (content stored in memory). |
| XCOPY / ROBOCOPY | Same as COPY with dirs (`/s /e`); ROBOCOPY prints its summary table. |
| DEL / ERASE | Delete overlay files only; repo files → `Access is denied.` Support `/q /s /f`. |
| REN / RENAME | Rename overlay entries; repo files → `Access is denied.` |
| MOVE | Copy + delete within overlay; repo source → Access denied. |
| REPLACE | Replace overlay files from source; same restrictions. |
| COMP / FC | Diff two files via `fetchFileText`; FC supports `/n /i`, COMP prints mismatch offsets. |
| FIND (Windows) | Search a string in a file: `find "text" file` (`/i /n /c /v`). See §4. |
| SORT | Sort lines of a file (`/r`). Also stdin via pipe (§3.4). |
| MORE | Paginate file output (press Space/Enter via a prompt state; `-- More --`). |
| PRINT | Open browser print dialog with file text (`window.print()` on a temp popup), or send to a "Print" iframe action. |
| DATE / TIME | Print `The current date is: …` / `The current time is: …`; setting → `A required privilege is not held by the client.` |
| VER | `Microsoft Windows [Version 10.0.x]`-style banner customised: `carn.si Shell [Version 1.0]`. |
| VOL | `Volume in drive C is carn.si` / `Volume Serial Number is XXXX-XXXX` (derived hash of repo name). |
| LABEL | Change volume label in memory for the session. |
| TITLE | Set `document.title` and send `{action:'title'}` to the parent to rename the shell window. |
| COLOR | Map CMD hex pair (e.g. `0A`) to CSS variables on `#term-shell` (`--term-bg`, `--term-fg`); `color` alone resets. Requires small CSS hook in `shell.css`. |
| PROMPT | Format string tokens (`$P $G $D $T $U $$ $_`) driving `updatePrompt()`; default `user@carn.si:cwd$`. |
| PATH | Show/set an in-memory search path (used by §3.2 resolver for `.html` "executables"). |
| SET / SETLOCAL / ENDLOCAL | Environment map (§3.3); `set` lists, `set X=1`, `set X`, `set /p`, `set /a` (safe arithmetic parser, no `eval`). SETLOCAL/ENDLOCAL push/pop env snapshots (only meaningful in scripts). |
| REM | No-op. |
| PAUSE | Print `Press any key to continue . . .` and await next keypress. |
| SHIFT / GOTO / IF / FOR / CALL / BREAK / VERIFY | Batch-script features. See §3.6; implement only with a script runner. `BREAK` and `VERIFY` are trivial (`VERIFY` prints `VERIFY is off.`, `BREAK` prints nothing/`Break is off.`). |
| CHCP | Prints `Active code page: 65001`; setting accepts 437/850/1252/65001 cosmetically. |
| MODE | `mode con` prints console columns/lines (derived from the viewport); `mode con cols=N lines=M` is cosmetic. Other devices → `Invalid device name`. |
| DOSKEY | In-memory macros (`doskey ll=dir $*`), `/history` (alias of `history`), `/macros`, `/reinstall` (clear). |
| ASSOC / FTYPE | Show a simulated table built from `PREVIEWABLE_EXT_RE`/`CODE_EXT_RE` mapping extension → type → carn.si action (`code`/`preview`). Setting persists in-memory and affects `open`. |
| START | Alias to `preview`/`app open`: `start <path|app>` opens in the desktop. |
| CMD | Opens a new shell via `manager new` (`cmd /c <command>` runs one command; `/k` same). |
| SUBST | Virtual drive-letter ⇒ path map; resolver accepts `X:\\dir`. |
| PUSHD / POPD | Directory stack on top of `cwd`. |
| MKLINK | Creates an in-memory symlink/hardlink entry in the overlay (`/d`, `/h`, `/j`). |
| SYSTEMINFO | Report derived from browser: `navigator.userAgent`, `platform`, `hardwareConcurrency`, `deviceMemory`, language, timezone, screen size; host name `CARN.SI`. |
| TASKLIST / TASKKILL | Ask the parent desktop manager for open windows (apps, shells, VMs) → list with PID = window id; `taskkill /pid|/im [/f]` closes a window via new `task-cmd` action. |
| SHUTDOWN | `/l` or `/s` closes the shell/desktop (exit action), `/r` reloads the page, `/a` no-op, with `/t` timer support. Confirmation line printed. |
| CHKDSK | Simulated read-only report over the virtual tree (file count, directories, total bytes from `size`). |
| WMIC | Tiny read-only subset: `wmic os get caption,version`, `wmic cpu get name`, `wmic logicaldisk get name`, `wmic process list brief` (via TASKLIST data). Print deprecation-style notice optional. Unsupported aliases → `Alias not found.` |
| ATTRIB | Show attributes (`A`/`R`) per file: repo files `R`; overlay files editable via `+r -r +h -h +a -a`. |
| FSUTIL | Subset: `fsutil volume diskfree c:`, `fsutil file layout` not supported. Unsupported verbs → `Error: Invalid parameter.` |
| COMPACT | Report-only: `compact` prints each file as `<size> : <size> = 1.0 to 1` and "not compressed". |
| TIME / DATE | covered above. |

### Tier C — Simulated stubs (accepted, informative message, no real effect)
These require hardware/OS privileges. They print their real syntax summary on `/?` and otherwise a realistic refusal, so users learn the command exists without anything dangerous happening:

`BCDEDIT`, `CACLS`, `ICACLS`, `CHKNTFS`, `CONVERT`, `DISKPART`, `DRIVERQUERY`, `FORMAT`, `GPRESULT`, `OPENFILES`, `RECOVER`, `SC`, `SCHTASKS`

- Default response: `Access is denied.` / `Access denied — carn.si Shell runs in a browser sandbox and cannot modify <thing>.` with exit-code style hint.
- Where harmless, give **read-only simulated output**: `DRIVERQUERY` (list of virtual drivers: Display, Audio, Keyboard from `navigator`), `SC query` (lists desktop services: Shell, AppManager, Auth, StyleManager, VMHost mapped from the system modules), `SCHTASKS /query` (empty list: "INFO: There are no scheduled tasks"), `ICACLS`/`CACLS <file>` (shows `Everyone:(R)` for repo files, `guest:(F)` for overlay), `OPENFILES` (lists currently open Code Viewer/preview windows), `GPRESULT` ("INFO: The user does not have Group Policy"), `CHKNTFS` (`The type of the file system is NTFS (virtual). C: is not dirty.`), `CONVERT`/`FORMAT`/`RECOVER`/`DISKPART`/`BCDEDIT` (refusal with explanatory text).

## 3. Architecture changes

### 3.1 Virtual FS overlay
Add a writable layer so MD/COPY/DEL/etc. have effect:

```
const overlayDirs = new Set();            // created directories
const overlayFiles = new Map();           // absPath -> { content, size, attrs, mtime }
const overlayDeleted = new Set();         // (reserved; repo files stay protected)
```
- Update `isDir`, `isFile`, `getDirEntries`, `fetchFileText`, `cmdFind`, and `buildTreeIndex` to merge overlay entries (so `ls`, `dir`, `tree`, `cat` see them).
- Session-only (memory) by default. Optional: persist in `sessionStorage` under `carnsi_shell_overlay_v1` (size-capped to ~512 KB).
- Repo files are immutable; any mutation returns `Access is denied.` (mirrors Windows wording).

### 3.2 Path handling
- `resolvePath`: normalise `\\` → `/`, strip `C:` / `X:` prefixes (`C:\\apps` ⇒ `/apps`), support SUBST drives.
- Prompt: add optional CMD-style mode (`C:\\apps\\paint>`) controlled by `PROMPT`/new `mode windows|unix` toggle. Default stays `user@carn.si:/path$` so nothing existing changes.
- Case-insensitive matching for commands (already lowercased) and optionally for paths in Windows mode.

### 3.3 Environment variables
- `const env = new Map()` seeded with `USERNAME`, `COMPUTERNAME=CARN.SI`, `OS=carn.si`, `CD`, `DATE`, `TIME`, `RANDOM`, `PATH`, `PROMPT`, `ERRORLEVEL`, `USERPROFILE=\\`.
- `expandVars(line)` for `%NAME%` before tokenizing (and `%~dp0`-style only in scripts).

### 3.4 Pipes & redirection (needed for SORT, MORE, FIND, FINDSTR to be useful)
- Replace single-command parsing with a small pipeline parser: split on unquoted `|`, `&`, `&&`, `||`, and handle `>`, `>>`, `<` (to/from overlay files).
- Refactor commands to return output lines (via an `out(line)` sink instead of writing directly through `printLine`) so a pipe can feed the next command. Do this incrementally: new commands use the sink; legacy ones are wrapped by capturing DOM output between calls (same idea as `extractOutputLines`).
- Maintain `ERRORLEVEL` (0 ok, 1 fail) for `IF ERRORLEVEL` and `&&`/`||`.

### 3.5 Help system
- Replace the static `printHelp()` with a command registry:

```
const COMMANDS = {
  dir: { aliases: [], group: 'files', summary: 'Displays a list of files and subdirectories in a directory.', usage: '...', run: cmdDir },
  ...
};
```
- `help` → prints CMD-style table (`ASSOC  Displays or modifies file extension associations.`) for the Windows commands, followed by the existing carn.si sections (app, style, vm, manager, code, preview).
- `help <cmd>` and `<cmd> /?` → usage text from the registry.
- Registry also feeds `switch` dispatch (lookup replaces the giant `switch`), Tab-completion, and the "command not found" message (`'foo' is not recognized as an internal or external command, operable program or batch file.` when in Windows mode).
- Update the startup banner line at the bottom of `shell.js`.

### 3.6 Batch scripting (optional Phase 4)
`CALL`, `GOTO`, `IF`, `FOR`, `SHIFT`, `SETLOCAL`, `ENDLOCAL`, `REM`, `PAUSE` are only fully useful in `.bat`/`.cmd` files:
- Interpreter loop with a line pointer, label table, `%1..%9`, `%*`, `%%i` for loops.
- Can run overlay `.bat` files created with `echo ... > x.bat` (or `copy con`), and repo `.bat` if any.
- Inline (interactive) use: `IF` (string compare, `exist`, `defined`, `errorlevel`, `not`), `FOR %i IN (a b c) DO ...`, `FOR /L`, `FOR /F` (file lines) are supported; `GOTO`/`SHIFT` only inside scripts (otherwise `The system cannot find the batch label specified`).
- Safety limits: max 10,000 executed lines per script, `Ctrl+C` aborts.

### 3.7 Desktop (parent) integration
New/extended `carnsi-shell-action` handlers in the desktop manager (found via `apps/` desktop code that handles `app-cmd`/`manager-cmd`; **locate and verify the file before editing**):
- `task-cmd` (`list`, `kill`) for TASKLIST/TASKKILL/OPENFILES/WMIC process.
- `title` (TITLE), `sysinfo` (optional), `shutdown`.
- Keep the existing origin/`e.source` checks in the `message` listener unchanged.

## 4. Conflicts & decisions

| Issue | Decision |
|---|---|
| `find`: Windows = search text in a file; carn.si = find file by name | Make `find` argument-aware: if first arg is quoted/has `/i /n /c /v` flags or a file follows → Windows string search; with a single bare pattern → keep legacy filename search. Add `where`/`dir /s /b <pattern>` as filename search alternatives. Document in `help find`. |
| `cd` with no args | Keep current behaviour (go to `/`) in default mode; print cwd in Windows mode. |
| `open`, `edit`, `view` | Unchanged. |
| `date`/`time` setting | Always refused (no privilege). |
| `sort`, `more`, `type` stdin | Needs §3.4; until then require a file argument. |
| Prompt/path style | Default unchanged; add `mode windows` / `prompt $P$G` to switch. |
| Security | No `eval`/`Function`; `set /a` uses a handwritten parser; all file writes limited to overlay with size caps; no network except existing GitHub fetches; all output via `textContent` (no `innerHTML`). |

## 5. Phased rollout

1. **Phase 1 — Foundation:** command registry, `help`/`/?`, alias table, backslash/drive path handling, env vars + `%VAR%`, `ERRORLEVEL`, autocomplete from registry. Add trivial commands: `chdir, type, ver, vol, date, time, rem, break, verify, chcp, title, color, prompt, path, set, pause, label, mode, systeminfo, shutdown, start, cmd`.
2. **Phase 2 — Read-only file commands:** `dir`, `tree /f`, `findstr`, Windows `find`, `comp`, `fc`, `sort`, `more`, `attrib`, `assoc`, `ftype`, `compact`, `chkdsk`, `fsutil`, `print`.
3. **Phase 3 — Writable overlay:** `md/mkdir`, `rd/rmdir`, `copy`, `xcopy`, `robocopy`, `move`, `ren/rename`, `del/erase`, `replace`, `mklink`, `pushd/popd`, `subst`, `doskey`, redirection (`>`, `>>`).
4. **Phase 4 — Pipes & batch:** pipeline parser, `&`, `&&`, `||`, then `if/for/goto/call/shift/setlocal/endlocal` and `.bat` runner.
5. **Phase 5 — Desktop-integrated & stubs:** `tasklist/taskkill/openfiles/wmic`, Tier C commands (`sc, schtasks, driverquery, gpresult, icacls/cacls, chkntfs, convert, format, recover, diskpart, bcdedit`).
6. **Phase 6 — Polish:** CSS for `color`, README/`llms.txt` command list update, docs in `apps/system/auth/README.md` if shell is mentioned there.

## 6. Files to change

- `apps/system/shell/shell.js` — main work (registry, commands, overlay, parser). Consider splitting into `shell-fs.js`, `shell-commands.js`, `shell-batch.js` loaded from `index.html` (CSP `script-src 'self'` allows this; verify the CSP in `index.html`).
- `apps/system/shell/shell.css` — `--term-bg/--term-fg` variables for `color`; styles for `<DIR>` listings if needed.
- `apps/system/shell/index.html` — new script tags if split.
- Desktop manager code that handles `carnsi-shell-action` (to be located) — `task-cmd`, `title`, `shutdown`.
- `README.md` / `llms.txt` — mention new commands.
- Tests: add `apps/test/shell-commands.test.js` (follow existing `apps/test/*.test.js` style) covering path normalisation, `dir` formatting, overlay semantics, `set /a`, pipes, `find`/`findstr` flags, `Access is denied.` on repo mutation.

## 7. Command coverage matrix

| Command | Phase | Tier | | Command | Phase | Tier |
|---|---|---|---|---|---|---|
| ASSOC | 2 | B | | MD/MKDIR | 3 | B |
| ATTRIB | 2 | B | | MKLINK | 3 | B |
| BREAK | 1 | B | | MODE | 1 | B |
| BCDEDIT | 5 | C | | MORE | 2 | B |
| CACLS | 5 | C | | MOVE | 3 | B |
| CALL | 4 | B | | OPENFILES | 5 | C |
| CD/CHDIR | 1 | A | | PATH | 1 | B |
| CHCP | 1 | B | | PAUSE | 1 | B |
| CHKDSK | 2 | B | | POPD | 3 | B |
| CHKNTFS | 5 | C | | PRINT | 2 | B |
| CLS | 1 | A | | PROMPT | 1 | B |
| CMD | 1 | B | | PUSHD | 3 | B |
| COLOR | 1 | B | | RD/RMDIR | 3 | B |
| COMP | 2 | B | | RECOVER | 5 | C |
| COMPACT | 2 | B | | REM | 1 | B |
| CONVERT | 5 | C | | REN/RENAME | 3 | B |
| COPY | 3 | B | | REPLACE | 3 | B |
| DATE | 1 | B | | ROBOCOPY | 3 | B |
| DEL/ERASE | 3 | B | | SET | 1 | B |
| DIR | 2 | B | | SETLOCAL/ENDLOCAL | 4 | B |
| DISKPART | 5 | C | | SC | 5 | C |
| DOSKEY | 3 | B | | SCHTASKS | 5 | C |
| DRIVERQUERY | 5 | C | | SHIFT | 4 | B |
| ECHO | 1 | A | | SHUTDOWN | 1 | B |
| EXIT | 1 | A | | SORT | 2 | B |
| FC | 2 | B | | START | 1 | B |
| FIND | 2 | A/B | | SUBST | 3 | B |
| FINDSTR | 2 | A/B | | SYSTEMINFO | 1 | B |
| FOR | 4 | B | | TASKLIST/TASKKILL | 5 | B |
| FORMAT | 5 | C | | TIME | 1 | B |
| FSUTIL | 2 | B | | TITLE | 1 | B |
| FTYPE | 2 | B | | TREE | 2 | A |
| GOTO | 4 | B | | TYPE | 1 | A |
| GPRESULT | 5 | C | | VER | 1 | B |
| HELP | 1 | A | | VERIFY | 1 | B |
| ICACLS | 5 | C | | VOL | 1 | B |
| IF | 4 | B | | XCOPY | 3 | B |
| LABEL | 1 | B | | WMIC | 5 | B |

## 8. Verification plan

- Unit tests (above) run with the repo's existing Node test setup.
- Manual: open the shell at `/apps/`, run each command with `/?`, valid, and invalid args; confirm repo files are never mutable; confirm `Ctrl+C`, Tab-completion, `history`, `manager get` snapshot (`lastOutputSnapshot`) still work with new output paths.
- Regression: all existing commands (`ls, cd, cat, head, tail, grep, code, preview, app, style, vm, manager, uname, whoami`) behave identically in default mode.

## 9. Open questions

1. Should the default prompt/path style stay Unix-like, or switch to `C:\\>` Windows style?
2. Should overlay changes persist across sessions (`sessionStorage`/IndexedDB) or reset each time?
3. Is batch scripting (Phase 4) in scope, or should only interactive use be supported?
4. Is it acceptable that `find` becomes argument-sensitive (§4)?
