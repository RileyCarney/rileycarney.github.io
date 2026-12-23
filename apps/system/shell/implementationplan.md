# carn.si Shell — Official Bash Built-in Commands: Implementation Plan

Goal: implement all official Bash built-in commands in the carn.si shell (`apps/system/shell/`) while preserving existing Unix, Windows CMD, Batch, and carn.si desktop commands. Planning only; no source code has been changed.

---

## 1. Current Baseline & Constraints

The previous Windows CMD + Batch plan (still in git history at commit `8d845be`) has already been implemented and split into UMD modules loaded by [index.html](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/index.html):

| File | Lines | Responsibility |
|---|---:|---|
| [shell-fs.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-fs.js) | 1,001 | Virtual read-only repo tree + 512 KB writable overlay persisted in `localStorage` (`carnsi_shell_overlay_v1`), symlinks (`overlayLinks`), `SUBST`, globs. |
| [shell-parser.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-parser.js) | 673 | `%VAR%` / `%0..%9` / `%%i` expansion, safe recursive-descent integer math (`evalArithmetic`), tokenizer, pipeline/redirection parser (`\|`, `&`, `&&`, `\|\|`, `>`, `>>`, `<`), prompt formatter. |
| [shell-batch.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-batch.js) | 972 | `.bat`/`.cmd` script runner, labels, `CALL`, `GOTO`, `IF`, `FOR`, `SETLOCAL`/`ENDLOCAL`, loop/line limits (`10,000`). |
| [shell-commands.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-commands.js) | 3,195 | Command registry (`registry` / `commandDefs`), `env` Map (uppercase CMD semantics), `state`, `executeStage` / `executeLine`, Unix + CMD + desktop + admin commands. |
| [shell.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell.js) | 680 | DOM terminal UI, `fetchFileText`, GitHub tree loader, `postMessage` bridge to [apps.js](file:///Users/rileycarney/rileycarney.github.io/apps/apps.js), `handleAutocomplete`, keyboard handling, `Ctrl+C` abort. |
| [shell.css](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell.css) | 146 | Terminal styling (`--term-bg`, `--term-fg`, line/entry classes). |
| [shell-commands.test.js](file:///Users/rileycarney/rileycarney.github.io/apps/test/shell-commands.test.js) | 437 | 13 passing Node tests (`node --test apps/test/shell-commands.test.js`). |

### Hard constraints
- **Browser sandbox:** No OS fork/exec, real PIDs, POSIX signals, TTY raw mode, filesystem chmod/chown, or process resource limits. Job/process/limit built-ins must operate on virtual shell state and/or the existing `task-cmd` desktop bridge.
- **CSP (`script-src 'self'`):** Strictly **no** JS `eval()` or `new Function()`. The Bash `eval` built-in must re-invoke the shell's own `executeLine()` parser/runtime.
- **XSS safety:** All output continues to flow through `textContent` (`printLine`), never `innerHTML`.
- **Immutable repo FS:** Repo files remain strictly read-only (`Permission denied` / `Access is denied.`). Writes stay inside the 512 KB overlay.
- **UMD compatibility:** All shell modules stay UMD so `node --test apps/test/shell-commands.test.js` runs directly without a bundler.
- **Desktop IPC unchanged:** Existing `e.source` and origin checks in [shell.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell.js) and [apps.js](file:///Users/rileycarney/rileycarney.github.io/apps/apps.js) remain untouched.
- **Backwards compatibility:** All 13 existing tests in [shell-commands.test.js](file:///Users/rileycarney/rileycarney.github.io/apps/test/shell-commands.test.js) must continue to pass (including `type work/note.txt`, `fc /i a.txt b.txt`, `fc /n a.txt b.txt`, `cd` with no args → `/`, `work\note.txt` paths, `help` containing `'Windows CMD'`, and `help find` containing `'does not search inside files'`).

---

## 2. Full Built-in Inventory & Classification

All 59 official Bash built-in names (57 built-ins + `.` and `[` aliases) grouped by category:

Status legend:
- **Extend** — already registered; add Bash flags/semantics.
- **Conflict** — already registered with Windows CMD behavior; requires disambiguation (§4).
- **New (Full)** — fully implementable in pure JS against the virtual FS / runtime.
- **New (Virtual)** — meaningfully simulated over async jobs, browser APIs, or the desktop bridge; sandbox limits enforced where applicable.

### 2.1 Navigation & Directories (5)
| Built-in | Status | Target Behavior & Notes | Phase |
|---|---|---|---|
| `cd` | Extend | Add `-L` (logical, default), `-P` (physical via `fs.resolvePath`), `cd -` (swap with `OLDPWD` and print new path), `CDPATH` lookup, update `PWD` & `OLDPWD`. Keep `cd` (no args) → `$HOME` (`/`), `cd /d`, and backslash path support. | 1 |
| `pwd` | Extend | Add `-L` (default logical path, honoring `PWD` when consistent) and `-P` (physical path via `fs.resolvePath` following `overlayLinks`). | 1 |
| `pushd` | Extend | Add `-n` (modify stack without `cd`), `+N` / `-N` rotation, no-arg swap of top 2 entries, and print space-separated stack (like Bash) after pushing. | 1 |
| `popd` | Extend | Add `-n` (drop entry without `cd`), `+N` / `-N` index removal, non-zero exit status + stderr message on empty stack, print remaining stack. | 1 |
| `dirs` | New (Full) | Print directory stack: `-c` (clear), `-l` (long paths), `-p` (one per line), `-v` (indexed lines), `+N` / `-N` (show single entry). Reuses `state.dirStack`. | 1 |

### 2.2 Variables & Environment (9)
| Built-in | Status | Target Behavior & Notes | Phase |
|---|---|---|---|
| `declare` | New (Full) | Declare variables with attributes: `-a` (indexed array), `-A` (assoc array), `-i` (integer — auto-eval arithmetic on assign), `-l` (lowercase), `-u` (uppercase), `-r` (readonly), `-x` (export), `-n` (nameref), `-f` / `-F` (list/print functions), `-p` (print declarations), `-g` (global inside function), `+<flag>` (remove attribute where allowed). | 2 |
| `typeset` | New (Full) | Exact synonym/alias of `declare`. | 2 |
| `local` | New (Full) | Same flags as `declare`, scoped to current function frame (`ctx.bashScope`). Errors with status `1` if used outside a function. | 2 |
| `export` | New (Full) | Mark variables exported to `env` / child scripts (`export VAR=val`, `export VAR`, `export -n VAR` unexport, `export -p` / bare `export` lists exports, `export -f` marks function exported). | 2 |
| `readonly` | New (Full) | Mark variables (`-a`, `-A`, `-f`, `-p`) immutable; subsequent assignment or `unset` fails with `readonly variable` and status `1`. | 2 |
| `unset` | New (Full) | Remove variables (`-v`, default), functions (`-f`), or array elements (`unset arr[idx]`). Respects `readonly` and `-n` nameref target (`-n` flag unsets the nameref itself). | 2 |
| `let` | New (Full) | Evaluate one or more arithmetic expressions using extended `Parser.evalArithmetic` (no JS `eval`). Exit status `1` if the last expression evaluates to `0`, `0` otherwise. | 2 |
| `set` | Conflict | Syntax-aware dispatch (§4): leading `-`, `+`, or `--` → Bash options (`-e` errexit, `-u` nounset, `-x` xtrace, `-f` noglob, `-C` noclobber, `-a` allexport, `-n` noexec, `-v` verbose, `-o [name]`, `+o`, `-- args...` sets positional params). `NAME=val`, `/a`, `/p` → existing CMD `set`. Bare `set` lists all shell vars & exports. | 2 |
| `shopt` | New (Full) | Toggle/query Bash shell options (`-s` set, `-u` unset, `-q` quiet, `-p` print reusable, `-o` delegates to `set -o`). Seed useful real flags: `nullglob`, `dotglob`, `nocaseglob`, `extglob`, `globstar`, `expand_aliases`, `nocasematch`, `cmdhist`, `histappend`, `failglob`, `checkwinsize`. | 2 |

### 2.3 Input & Output (5)
| Built-in | Status | Target Behavior & Notes | Phase |
|---|---|---|---|
| `echo` | Conflict | Add `-n` (no trailing newline), `-e` (interpret `\a \b \c \e \f \n \r \t \v \\ \0NNN \xHH`), `-E` (disable escapes, default). Preserve CMD `echo on`/`off` and `echo.` / `echo(` when no `-n/-e/-E` flag is given (§4). | 1 |
| `printf` | New (Full) | Pure-JS formatter supporting `-v var` (assign instead of print), format reuse across extra args, `%s %b %q %d %i %u %o %x %X %f %e %g %c %%`, width/precision/flags (`- + 0 space #`), and backslash escapes. Rejects unsafe/infinite widths (cap output length). | 3 |
| `read` | New (Full) | Read from `ctx.stdin` (pipe/`<<<`/`<`) or `promptInteractiveFn`: `-r` (raw backslash), `-p prompt`, `-n nchars` / `-N nchars`, `-d delim`, `-t timeout`, `-a array`, `-s` (silent mask in UI prompt if supported), `-u fd` (fd `0` only), `IFS` splitting, default target `REPLY`. | 3 |
| `mapfile` | New (Full) | Read lines from stdin (`ctx.stdin` or interactive) into indexed array (default `MAPFILE`): `-d delim`, `-t` (strip trailing delim), `-n count`, `-O origin`, `-s skip`, `-C callback`, `-c quantum`. | 3 |
| `readarray` | New (Full) | Exact synonym/alias of `mapfile`. | 3 |

### 2.4 Scripting & Flow Control (12 built-ins, 14 names)
| Built-in | Status | Target Behavior & Notes | Phase |
|---|---|---|---|
| `source` | New (Full) | Read and execute file in the **current** shell scope (preserving variables, cwd, functions, aliases, traps), passing optional positional args (`$1..$N`). Searches `cwd` and `PATH` (when no `/`). Respects `return`. | 4 |
| `.` | New (Full) | Exact synonym/alias of `source`. | 4 |
| `eval` | New (Full) | Join arguments with single spaces and execute via `executeLine()` (never JS `eval()`). Preserves exit status, scope, and variables. Guard against unbounded recursion (`MAX_EVAL_DEPTH = 32`). | 4 |
| `exec` | New (Virtual) | `exec [-a name] cmd [args]` runs command with optional `argv[0]` override (replacing current script execution in a script, or returning command status interactively); `exec >file` / `>>file` sets persistent shell stdout redirection. No OS process replacement. | 4 |
| `exit` | Extend | Trigger `EXIT` trap handler(s) if set, set `$?`/`ERRORLEVEL`, exit script (or close desktop shell window when top-level and not `/b`). Keep `/b` CMD compatibility. | 4 |
| `return` | New (Full) | Return `[n]` from a Bash function or `source`d script (defaults to `$?`). Fires `RETURN` trap if active. Errors with status `1` if called at top level. | 4 |
| `break` | Conflict | Inside Bash loops (`for`/`while`/`until`/`select`): break out of `n` enclosing loop levels (default `1`). Outside loops: print CMD `BREAK is off.` (or Bash error in Bash script mode — see §4). | 4 |
| `continue` | New (Full) | Skip remainder of current iteration and jump to next iteration of `n`-th enclosing loop (default `1`). Errors outside a loop. | 4 |
| `shift` | Extend | Extend existing CMD `shift [/0../8]` to shift Bash positional parameters (`$1..$N`, `$@`, `$#`) by `n` (default `1`) when `ctx.bashArgs` is active; returns `1` if `n > $#`. | 4 |
| `test` | New (Full) | POSIX conditional expression evaluator: file tests (`-e -f -d -L -h -r -w -x -s -nt -ot -ef` backed by `fs` + virtual perms), string tests (`-z -n = == != < >`), integer tests (`-eq -ne -lt -le -gt -ge`), unary `!`, binary `-a`/`-o`, parens `(...)`, option check `-o opt`, var check `-v var`, `-R nameref`. | 3 |
| `[` | New (Full) | Alias of `test` requiring closing `]` as final argument (missing `]` → exit status `2`). | 3 |
| `getopts` | New (Full) | Parse short options from args or positional params (`getopts optstring name [arg...]`) using `OPTIND`, `OPTARG`, `OPTERR`. Supports leading `:` (silent error mode), option args (`x:`), `--` terminator, clustered flags (`-ab`), returns `1` when exhausted. | 4 |
| `trap` | New (Full) | Register/list/reset handlers for `EXIT` (`0`), `ERR`, `RETURN`, `DEBUG`, `INT`/`SIGINT` (`2`, wired to `Ctrl+C`), `TERM`/`SIGTERM` (`15`, wired to `kill`). Supports `trap -p [sig]`, `trap -l`, `trap '' SIG` (ignore), `trap - SIG` (reset). | 4 |
| `wait` | New (Virtual) | Wait for background job(s) (`%1`, PID, or all running jobs) to settle using Promises; supports `-n` (first to finish) and `-f` (wait for termination). Returns waited job's exit code (or `127` for unknown PID). | 5 |

### 2.5 Job & Process Control (9)
| Built-in | Status | Target Behavior & Notes | Phase |
|---|---|---|---|
| `jobs` | New (Virtual) | List active/stopped/done background jobs in the shell's virtual job table: `-l` (include PID), `-p` (PIDs only), `-r` (running only), `-s` (stopped only), `%n` filter. Uses `+` (current) / `-` (previous) markers. | 5 |
| `bg` | New (Virtual) | Resume a suspended/stopped virtual job (`%1`, `%+`, default current) in the background, marking state `Running` and resolving its pause gate. | 5 |
| `fg` | New (Virtual) | Attach foreground output/abort (`Ctrl+C`) to a running or stopped virtual job until it completes, resuming if stopped. Returns the job's exit status. | 5 |
| `disown` | New (Virtual) | Remove job(s) from the virtual job table (`-a` all, `-h` mark no-HUP, `-r` running only) so `jobs`/`wait`/exit ignore them. | 5 |
| `kill` | New (Virtual) | `-l [sigspec]` lists standard signal names/numbers. `kill [-s sig \| -SIG \| -N] pid \| %job`: targets shell virtual jobs first (firing `trap` / abort / pause-gate for `STOP`/`CONT`), then falls back to `requestParentAction({ action: 'task-cmd', subcmd: 'kill', args: ['/pid', pid] })` for desktop window PIDs. | 5 |
| `suspend` | New (Virtual) | Browser sandbox cannot SIGSTOP a parent OS shell. Print `suspend: cannot suspend: no job control / browser sandbox` with status `1` (accept `-f` flag cleanly). | 5 |
| `ulimit` | New (Virtual) | Display/set virtual resource limits (`-a` all, `-H`/`-S`, `-f` overlay file size KB, `-n` open handles, `-s` call stack depth, `-u` max jobs, `-t` script line budget, `-v` overlay capacity KB). Enforces `-f`, `-s`, `-u`, `-t` directly in runtime! | 5 |
| `umask` | New (Full) | Display/set file creation mask (default `0022`, persisted in overlay metadata optional). Supports octal (`0027`), `-S` symbolic output (`u=rwx,g=rx,o=rx`), and `-p` reusable form. Affects simulated permissions reported by `test -r/-w/-x` for newly created overlay files. | 5 |
| `times` | New (Virtual) | Print cumulative shell user/system CPU time and child script time using `performance.now()` (with `Date.now()` fallback in Node) in POSIX `XmY.ZZZs` format. | 5 |

### 2.6 Shell Configuration & Help (17)
| Built-in | Status | Target Behavior & Notes | Phase |
|---|---|---|---|
| `alias` | New (Full) | Define/list Bash aliases (`alias ll='ls -al'`, `alias name`, `alias -p`). Expanded on first command word (and recursively for trailing-space aliases, with cycle guard) when `expand_aliases` is enabled. Separate from CMD `doskey` (or coexisting cleanly). | 1 |
| `unalias` | New (Full) | Remove named alias(es), or `-a` to clear all Bash aliases. Returns `1` if alias does not exist. | 1 |
| `bind` | New (Virtual) | Readline keybinding configuration wired into `shell.js` `keydown` handler: `-l` (list readline functions), `-p`/`-P` (print bindings), `-q fn`, `-s` (bind key sequence to macro text), `-r keyseq` (remove binding). Pre-seed `C-l` (clear), `C-c` (interrupt), `C-u` (kill line), `C-w` (kill word), `C-a`/`C-e` (start/end of line). | 6 |
| `builtin` | New (Full) | Execute a shell built-in directly, bypassing aliases, Bash functions, and `PATH` scripts (`builtin echo hi`). Errors if not a registered built-in. | 4 |
| `caller` | New (Full) | Print `<line> <func> <file>` for active call frame `[expr]` from the shared `callStack` (functions, `source`, `eval`). Returns `1` if no frame exists at that depth. | 4 |
| `command` | New (Full) | Run command bypassing aliases and functions (`-p` restricts to default `PATH`); `-v` prints single-word resolution; `-V` prints verbose description (reuses `type` lookup logic). | 4 |
| `compgen` | New (Full) | Generate completion matches to stdout: `-W wordlist`, `-f` (files), `-d` (dirs), `-b` (builtins), `-a` (aliases), `-A function\|variable\|command\|builtin\|alias\|file\|directory\|keyword\|signal\|job\|shopt\|setopt`, `-P prefix`, `-S suffix`, `-X filterpat`, `-- word`. | 6 |
| `complete` | New (Full) | Register programmable completion specs per command (`-W`, `-f`, `-d`, `-b`, `-a`, `-A`, `-F func`, `-o opt`, `-p`, `-r`, `-D` default). Wired directly into `handleAutocomplete()` in [shell.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell.js). | 6 |
| `compopt` | New (Full) | Modify completion options (`nospace`, `filenames`, `dirnames`, `default`, `plusdirs`, `nosort`) for the active completion spec or named command (`-o`, `+o`). | 6 |
| `enable` | New (Full) | Enable/disable shell built-ins (`-n` disable, `-a` list all, `-p` print, `-s` special builtins). Disabled built-ins are skipped in `executeStage` so functions/`PATH` scripts can shadow them. Prevents disabling `enable`? (Warn or allow re-enabling via `builtin enable`? In Bash `enable -n enable` requires restarting; keep a safe note or allow `builtin`). | 6 |
| `fc` | Conflict | Existing CMD `fc [/n] [/c] [/i] <file1> <file2>` compares files (§4). Bash `fc [-e ename] [-lnr] [first] [last]` lists/re-runs history; `fc -s [old=new] [cmd]` re-executes matching history entry with optional substitution. | 6 |
| `hash` | New (Full) | Cache resolved script/executable paths in a `Map` (`path`, `hits`): bare `hash` prints `hits  command` table; `hash -r` clears table; `hash -d name` removes entry; `hash -t name` prints cached path; `hash -l` prints reusable format; `hash name` populates cache. | 6 |
| `help` | Extend | Add Bash flags `-d` (short description), `-m` (manpage-style synopsis), `-s` (usage synopsis only), pattern matching (`help "d*"`), and a `Bash built-in commands:` section. Keep existing `Windows CMD` header and `help find` text intact. | 1 |
| `history` | Extend | Add Bash flags: `history N` (last N entries), `-c` (clear), `-d offset` (delete entry, supports negative offset), `-s arg...` (append without executing), `-p arg...` (print expanded), `-r`/`-w`/`-a`/`-n [file]` (read/write/append overlay file, default `$HISTFILE` = `~/.bash_history`). Respect `HISTSIZE`. | 1 |
| `logout` | Extend | Currently an alias on `exit`. Keep closing the shell window when top-level; add optional `-l` / `state.isLoginShell` check (default `true` for interactive shell sessions so existing UX doesn't regress). | 4 |
| `type` | Conflict | Existing CMD `type <file>` prints file contents (§4). Bash `type [-aftpP] name...` reports whether each name is an alias, keyword, function, built-in, or file in `PATH`. | 1 |
| `:` | New (Full) | Null command: expands arguments (for side effects like `${x:=1}`), does nothing, returns exit status `0`. Must match exact token `:` without interfering with `::` CMD comments or batch labels. | 1 |

### 2.7 Companion Reserved Words (Supporting Grammar)
The prompt notes these are shell reserved words rather than built-in commands:
`if`, `then`, `else`, `fi`, `for`, `while`, `until`, `case`, `esac`, `select`, `function`, `time`, `[[`, `!`

- **Full Bash parser rewrite is out of scope** for this plan.
- **Minimal companion support** is included in Phase 4 inside `shell-bash.js` (when executing `.sh` scripts or multi-line interactive input) so flow-control built-ins (`return`, `local`, `break`, `continue`, `caller`, `getopts`, `trap`) actually work end-to-end:
  - `function name() { ... }` / `name() { ... }` definitions
  - `while` / `until` / `for x in ...; do ... done` (with `ctx.loopState` for `break` / `continue`)
  - `if ... then ... elif ... else ... fi` and `case ... in ... esac` (using `test` / `[[` evaluator)
  - `!` pipeline negation (invert exit status)
  - `time` prefix (report `real`/`user`/`sys` elapsed ms)
  - `[[ ... ]]` (reuse `test` evaluator with regex `=~` and glob `==`)

---

## 3. Architecture Changes

### 3.1 New UMD module: `apps/system/shell/shell-bash.js`
[shell-commands.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-commands.js) is already 3,195 lines. Rather than doubling it, put all Bash built-ins, scope/variable helpers, job manager, completion engine, and `.sh` script runner in a new module matching the existing `shell-fs.js` / `shell-parser.js` / `shell-batch.js` pattern:

- Loaded in [index.html](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/index.html) right after `shell-batch.js` and before `shell-commands.js`.
- Added to `FALLBACK_PATHS` in [shell.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell.js).
- Exposes `CarnsiShellBash.createBashState()`, `CarnsiShellBash.registerBashCommands(runtimeApi, deps)`, `CarnsiShellBash.runBashScript(lines, scriptArgs, runtime, ctx)`, `CarnsiShellBash.expandPosixVars(...)`, and `CarnsiShellBash.evalTest(...)`.

### 3.2 Unified Variable & Scope Model
- Keep `env` (`Map`, uppercase keys) for Windows CMD / `%VAR%` compatibility.
- Add `bashVars` (`Map`, case-sensitive keys) storing descriptor objects:
  `{ value: string | string[] | Map, exported: bool, readonly: bool, integer: bool, lowercase: bool, uppercase: bool, nameref: bool, arrayType: null | 'indexed' | 'assoc', trace: bool }`.
- Keep `export` synced to `env` (so `export FOO=bar` makes `%FOO%` and `$FOO` both work, and `set BAR=baz` is visible to `$BAR`).
- Function / `source` scopes push/pop a `localVars` frame (`Map`) and a `positionalArgs` frame (`{ args, file, line, funcName }`) onto `bash.callStack`.
- Dynamic special variables resolved on read:
  - `$?` (`state.errorLevel`), `$#`, `$@`, `$*`, `$0`, `$1..$9`, `${10}`
  - `$$` (fixed shell PID, e.g. `1000`), `$!` (last background job PID), `$-` (active `set` flags string)
  - `$PWD`, `$OLDPWD`, `$HOME` (`/`), `$USER` (`state.user`), `$HOSTNAME` (`carn.si`), `$IFS` (`' \t\n'`), `$PATH`, `$RANDOM`, `$LINENO`, `$SECONDS`, `$SHLVL`, `$BASH_VERSION` (`5.2.0(1)-carn.si`), `$REPLY`, `$MAPFILE`, `$DIRSTACK`, `$FUNCNAME`, `$OPTIND`, `$OPTARG`, `$OPTERR`, `$HISTFILE` (`~/.bash_history`), `$HISTSIZE` (`500`).

### 3.3 Parser upgrades in [shell-parser.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-parser.js)
1. **Quote-aware variable expansion:** Move variable expansion to respect single quotes `'...'` (literal — no `$VAR` or `%VAR%` expansion) vs double quotes `"..."` vs unquoted text, while preserving `work\note.txt` Windows paths (§4).
2. **POSIX parameter expansion (`expandPosixVars`):**
   - `$VAR`, `${VAR}`, `${VAR:-def}`, `${VAR:=def}`, `${VAR:+alt}`, `${VAR:?msg}`, `${#VAR}`, `${VAR#pat}`, `${VAR##pat}`, `${VAR%pat}`, `${VAR%%pat}`, `${VAR/pat/rep}`, `${VAR//pat/rep}`, `${VAR:off:len}`, `${VAR^}`, `${VAR^^}`, `${VAR,}`, `${VAR,,}`.
   - Arrays: `${arr[i]}`, `${arr[@]}`, `${arr[*]}`, `${#arr[@]}`, `${!arr[@]}`.
   - Arithmetic expansion: `$((expr))` delegating to extended `evalArithmetic`.
   - Command substitution: `$(cmd)` and backticks `` `cmd` `` (async pre-pass capturing output via `executeLine` with trailing newline stripped; recursion-guarded).
3. **Extended arithmetic (`evalArithmetic`):** Add `++`, `--`, `**`, ternary `?:`, comparisons (`< <= > >= == !=`), and logical `&& ||` while keeping zero JS `eval`/`Function`.
4. **Trailing `&` background detection:** In `parseCommandLine`, detect a trailing unquoted `&` at end of a clause (with nothing after it) and mark `clause.background = true` instead of silently dropping it. Binary `a & b` remains sequential chaining.
5. **Here-strings (`<<<`) & fd redirections (`2>&1`, `>/dev/null`):** Add `herestring` support in `parseRedirections` (feeds `read`, `mapfile`, `readarray`, `grep`, etc.) and handle `/dev/null` sink + basic `2>&1` / `2>/dev/null`.
6. **Exact `:` vs `::` handling:** Leave `::` as CMD comment; ensure bare `:` token dispatches to the null command.

### 3.4 Runtime & Dispatch hooks in [shell-commands.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-commands.js)
Update `executeStage` / `executeLine` dispatch order to match Bash:
1. Check `set -n` (noexec) — parse only.
2. Check `set -x` (xtrace) — emit `+ <expanded command>` to `stderr`.
3. Expand Bash aliases (if `shopt expand_aliases` and not bypassed by `command`/`builtin` or `\cmd`).
4. Check `command` / `builtin` bypass flags.
5. Look up Bash function table (unless bypassed).
6. Look up built-in `registry` (skipping names in `bash.disabledBuiltins` unless invoked via `builtin`).
7. Look up `commandHash` cache → `findExecutableInPath()` (extended to recognize `.sh` and `#!/bin/bash` / `#!/usr/bin/env bash` shebangs, alongside `.bat`/`.cmd`).
8. Enforce `set -e` (errexit), `set -o pipefail` (last non-zero stage status), `set -C` (noclobber on `>` unless `>|`), `trap ERR`, `trap DEBUG`, and `ulimit -t`/`-s`/`-u`/`-f`.

### 3.5 Virtual Job Table & Desktop Bridge
- Maintained inside `shell-bash.js`:
  `jobs: Map<jobId, { id, pid, command, status: 'Running'|'Stopped'|'Done', exitCode, promise, abortController, resumeResolve, noHup, outputBuffer }>`.
- Trailing `&` starts `executeLine` asynchronously without awaiting, assigns monotonically increasing `jobId` (1, 2, …) and virtual `pid` (starting at `2000`), records `$!`, and prints `[1] 2000`.
- When a job finishes, `jobs` shows `Done` on the next prompt/command and cleans up.
- `kill` checks `%job` and virtual `pid` table first; if not found and numeric PID, calls the existing `requestParentAction({ action: 'task-cmd', subcmd: 'kill', args: ['/pid', pid] })` in [apps.js](file:///Users/rileycarney/rileycarney.github.io/apps/apps.js). **Zero changes to `apps/apps.js` are required.**

### 3.6 UI Hooks in [shell.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell.js)
- **`handleAutocomplete()`:** Consult registered `complete` specs for the active command (`-W`, `-f`, `-d`, `-b`, `-a`, `-A`, `-F`), falling back to existing command/subcmd/path completion when no spec is registered.
- **`keydown` listener:** Check `bind` custom keybindings (e.g., `C-u`, `C-w`, `C-a`, `C-e`, custom macros); trigger `runtime.fireTrap('INT')` on `Ctrl+C` before aborting.
- **Startup banner:** Keep existing version line and optionally mention Bash built-ins (`Unix + Windows CMD + Batch + Bash`).
- **History file integration:** On `history -w` / `-r` / `-a`, reuse `fs.writeFile` and `readTextFromPath`.
- **`FALLBACK_PATHS`:** Add `'apps/system/shell/shell-bash.js'`.

### 3.7 Small Additions in [shell-fs.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-fs.js)
- Optional `mode` field on overlay files (computed as `0666 & ~umask` on create, defaulting to `0644` when `umask` is `0022`). Repo files report `0444`.
- `getMaxFileBytes()` / `ulimit -f` hook checked before `writeFile`.
- `isLink(absPath)` helper returning `overlayLinks.has(absPath)` for `test -L` / `test -h`.

---

## 4. Conflicts & Decisions

Every collision with the existing carn.si shell is resolved explicitly so existing tests and CMD workflows do not break:

| # | Conflict | Existing Behavior | Bash Behavior | Resolution |
|---|---|---|---|---|
| 1 | `type` | CMD `type <file>` prints file contents (tested in `shell-commands.test.js`: `type work/note.txt`). | `type [-aftpP] name...` describes command kind. | **Argument-aware:** If any `-a/-f/-t/-p/-P` flag is present, OR the arg resolves to a known alias/function/builtin/keyword (and is not an existing file path), run Bash `type`. If the arg is an existing file path with no Bash flags, keep CMD `type <file>`. Add `shopt -s bash_mode` (or `type --builtin`) to force Bash semantics unconditionally. |
| 2 | `fc` | CMD `fc [/n] [/c] [/i] <f1> <f2>` diffs files (tested: `fc /i a.txt b.txt`, `fc /n a.txt b.txt`). | `fc [-e] [-lnr] [first] [last]` / `fc -s` edits/re-runs history. | **Argument-aware:** If any `/n`, `/c`, `/i`, `/b`, `/l`, `/u` slash flag is present, OR 2 args are both existing files, run CMD file compare. Otherwise (no args, `-l`, `-n`, `-r`, `-s`, `-e`, or numeric history offsets), run Bash `fc`. |
| 3 | `set` | CMD `set VAR=val`, `set /a expr`, `set /p var=prompt`. | `set [-euxfCanv] [-o opt] [-- args...]`. | **Syntax-aware:** Leading `-`, `+`, or `--` → Bash `set`. Leading `/a`, `/p`, or `NAME=val` → CMD `set`. Bare `set` → list variables (env + shell vars). |
| 4 | `break` | CMD stub printing `BREAK is off.`. | `break [n]` exits enclosing loop(s). | **Context-aware:** Inside a Bash loop (`ctx.loopState`) → exit `n` loop levels. Inside a `.sh` script outside a loop → Bash error (status `1`). Interactively outside a loop → keep `BREAK is off.`. |
| 5 | `echo` | CMD `echo on/off`, `echo.`, `echo(`. | `echo [-n] [-e] [-E] args...`. | Check leading `-n`, `-e`, `-E` flags (combined like `-ne` allowed). Only treat bare `on`/`off` as CMD toggle when no Bash flags are passed; preserve `echo.` and `echo(`. |
| 6 | `shift` | CMD `shift [/0../8]` on `ctx.batchState`. | `shift [n]` on positional params `$1..$N`. | Dispatch on `ctx.bashArgs` if present (and no `/0../8` flag), otherwise delegate to existing `ctx.batchState.shift()`. |
| 7 | `:` vs `::` | `::` is alias of `rem`; `:` lines are labels in `.bat`. | `:` is the null command returning `0`. | Register `:` as its own command; check exact token match (`cmdLower === ':'`). Keep `::` comment handling and `.bat` label parsing unchanged (`.bat` labels only apply inside `Batch.runBatchScript`). |
| 8 | `cd` / `pwd` / `pushd` / `popd` | `cd` (no args) → `/`; `cd /d X:\`; `pushd` prints nothing. | `-L`/`-P`, `cd -`, `OLDPWD`, `pushd`/`popd` print stack & swap on no args. | Keep `cd` (no args) → `/` (matches `$HOME=/`) and `/d`. Add `-L`/`-P`/`-`/`CDPATH`. Print stack on `pushd`/`popd` (existing tests only assert `cwd`, not empty stdout). |
| 9 | `logout` | Alias of `exit` (closes shell window). | Errors if not a login shell. | Keep `logout` closing top-level shell window by default (`state.isLoginShell = true`), while honoring `state.isLoginShell = false` inside nested subshells/`source`d non-login contexts. |
| 10 | `\` vs Windows paths | Tests use `work\note.txt` and `cd /d X:\`. | POSIX `\` escapes next character outside quotes. | Keep `\` literal when followed by path characters in Windows-style paths (e.g., `X:\...`, or when `\` precedes a path segment matching an existing/parent path). Apply POSIX escaping for `\"`, `\$`, `` \` ``, `\\`, `\ ` (escaped space), and inside `echo -e` / `printf` / `read` (without `-r`). |
| 11 | Trailing `&` vs `a & b` | `a & b` is CMD sequential chaining. | `cmd &` runs in background job table. | Only mark `clause.background = true` when `&` is the **final** non-whitespace token of a clause; `a & b` stays sequential chaining. |
| 12 | `kill` vs `taskkill` | `taskkill /pid` closes desktop windows via `apps.js`. | `kill [-s sig] pid \| %job \| -l`. | `kill` handles `%job` and virtual shell PIDs locally, then proxies numeric desktop PIDs to existing `task-cmd` `kill`. No `apps.js` changes needed. |
| 13 | `$VAR` vs `%VAR%` | `%VAR%` expanded everywhere by `shell-parser.js`. | `$VAR`, `${VAR}`, `$((...))`, `$(...)`. | Run both expanders (respecting single-quote suppression). Existing `%VAR%` tests stay green; `$VAR` uses `bashVars` with fallback to `env`. |
| 14 | `eval` security | CSP forbids JS `eval`/`Function`. | Executes concatenated string as shell command. | Re-invoke `executeLine()`, never JS `eval()`. Cap recursion depth at 32. |
| 15 | `help` output | Tests assert `help` includes `'Windows CMD'` and `help find` includes `'does not search inside files'`. | `help [-dms] [pattern]`. | Add a `Bash built-in commands:` section without removing existing sections or altering `find`'s summary string. |

---

## 5. Phased Rollout

1. **Phase 1 — Foundation, Navigation, Aliases & Help**
   - Create `apps/system/shell/shell-bash.js` (UMD) and wire into [index.html](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/index.html) and `FALLBACK_PATHS` in [shell.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell.js).
   - Add `shell-fs.js` helper `isLink(absPath)`.
   - Built-ins: `cd` (`-L/-P/-`/`CDPATH`/`OLDPWD`), `pwd` (`-L/-P`), `pushd` (`-n/+N/-N`/swap), `popd` (`-n/+N/-N`), `dirs`, `:` (null), `alias`, `unalias`, `type` (conflict-aware), `echo` (`-n/-e/-E`), `history` (`-c/-d/-s/-p/-r/-w/-a/-n`/`N`), `help` (`-d/-m/-s`).

2. **Phase 2 — Variables, Environment & Options**
   - Add quote-aware `expandPosixVars`, extended `evalArithmetic` (`++`, `--`, `**`, `?:`, comparisons, `&&`, `||`) in [shell-parser.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-parser.js).
   - Unified `bashVars` ↔ `env` syncing and scope stack in `shell-bash.js`.
   - Built-ins: `declare`, `typeset`, `local`, `export`, `readonly`, `unset`, `let`, `set` (conflict-aware, `-e/-u/-x/-f/-C/-a/-n/-v/-o/--`), `shopt`.

3. **Phase 3 — I/O & Test Expressions**
   - Add `<<<` here-string and `/dev/null` sink support in [shell-parser.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-parser.js) / [shell-commands.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-commands.js).
   - Built-ins: `printf` (including `-v`), `read` (`-r/-p/-n/-d/-t/-a/-s`/`IFS`), `mapfile`, `readarray`, `test`, `[`.

4. **Phase 4 — Scripting, Flow Control & Traps**
   - Add minimal `.sh` script runner & shebang detection in `shell-bash.js` (`function`/`name()`, `while`/`until`/`for`, `if`/`elif`/`else`/`fi`, `case`/`esac`, `!`, `time`, `[[`), plus `$(cmd)` command substitution with recursion limit.
   - Built-ins: `source`, `.`, `eval`, `exec`, `exit` (`EXIT` trap), `return`, `break` (conflict-aware), `continue`, `shift` (Bash + CMD), `getopts`, `trap`, `builtin`, `command`, `caller`, `logout`.

5. **Phase 5 — Job & Process Control**
   - Add trailing `&` background flag in [shell-parser.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-parser.js) and async virtual job table in `shell-bash.js`.
   - Add `mode` / `ulimit -f` hooks in [shell-fs.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-fs.js).
   - Built-ins: `jobs`, `bg`, `fg`, `disown`, `kill` (virtual jobs + `task-cmd` bridge), `wait`, `suspend` (sandbox refusal), `ulimit`, `umask`, `times`.

6. **Phase 6 — Configuration, Completion & Polish**
   - Wire `complete` / `compgen` / `compopt` into `handleAutocomplete()`, `bind` into `keydown`, and `trap INT` into `Ctrl+C` in [shell.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell.js).
   - Built-ins: `bind`, `compgen`, `complete`, `compopt`, `enable`, `fc` (conflict-aware), `hash`.
   - Update `README.md` / `llms.txt` if shell command lists are documented there, and finalize tests.

---

## 6. Files to Create / Modify

| File | Change |
|---|---|
| `apps/system/shell/shell-bash.js` *(new)* | UMD module containing Bash state, `bashVars`, scope/call stack, virtual job table, completion registry, `.sh` runner, and all 59 built-in names. |
| [apps/system/shell/index.html](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/index.html) | Add `<script src="./shell-bash.js" defer></script>` before `shell-commands.js`. |
| [apps/system/shell/shell-parser.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-parser.js) | Single/double-quote expansion, `expandPosixVars`, extended `evalArithmetic`, trailing `&`, `<<<` here-string, `2>&1` / `/dev/null` redirection. |
| [apps/system/shell/shell-fs.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-fs.js) | Add `isLink(absPath)`, optional `mode` metadata for `umask`, and `ulimit -f` max file write check. |
| [apps/system/shell/shell-commands.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell-commands.js) | Wire `CarnsiShellBash` into `createShellRuntime`, extend dispatch (`set -x/-n/-e/-o pipefail`, aliases, functions, `disabledBuiltins`, `commandHash`, `.sh` execution), integrate conflict-aware handlers (`type`, `fc`, `set`, `break`, `echo`, `shift`, `cd`, `pwd`, `pushd`, `popd`, `history`, `help`, `exit`/`logout`). |
| [apps/system/shell/shell.js](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/shell.js) | Add `shell-bash.js` to `FALLBACK_PATHS`, wire `complete`/`compgen` into `handleAutocomplete()`, `bind` into `keydown`, `trap INT` into `Ctrl+C`, optional banner update. |
| `apps/test/shell-bash.test.js` *(new)* | Unit tests covering all 6 Bash built-in categories, conflict resolution, security guards, and virtual job control. |
| [apps/apps.js](file:///Users/rileycarney/rileycarney.github.io/apps/apps.js) | **No changes required** (reuses existing `task-cmd` `list`/`kill` bridge). |

---

## 7. Verification Plan

1. **Regression suite:** Run `node --test apps/test/shell-commands.test.js` after every phase — all 13 existing tests must remain green.
2. **New Bash suite (`apps/test/shell-bash.test.js`):** Run `node --test apps/test/shell-bash.test.js` covering:
   - Navigation: `cd -`, `cd -L/-P`, `OLDPWD`, `pwd -L/-P`, `pushd`/`popd` (`-n`, `+N`, `-N`, empty stack), `dirs -c/-p/-v`.
   - Variables: `declare`/`typeset` (`-i -l -u -r -x -a -A -n -p`), `local` scoping & top-level error, `export` ↔ `env` sync, `readonly` write/unset refusal, `unset`, `let` status semantics, `set -e/-u/-x/-o pipefail/--`, `shopt`.
   - I/O & tests: `echo -n/-e/-E` vs `echo on/off`, `printf` formatting & `-v`, `read -r/-p/-a/-d/-n` with `<<<` and pipe, `mapfile`/`readarray -t/-n/-O/-s`, `test`/`[` file/string/int/logic ops & missing `]`.
   - Flow control: `source`/`.`, `eval` (no JS eval; verifies shell side effects & recursion cap), `exec`, `exit`/`return`/`break`/`continue`/`shift`, `getopts` (including silent mode), `trap` (`EXIT`, `ERR`, `RETURN`, `INT`), `caller`, `builtin`, `command -v/-V`.
   - Jobs & process: trailing `&`, `jobs`, `bg`, `fg`, `disown`, `wait`, `kill` (virtual job + mocked `task-cmd` PID + `-l`), `suspend` refusal, `ulimit` enforcement, `umask`, `times`.
   - Config & conflicts: `alias`/`unalias` (with cycle guard), `bind`, `compgen`/`complete`/`compopt`, `enable -n`, `hash -r/-d/-t`, `history -c/-d/-s/-r/-w/-a`, `:` vs `::`, `type` (CMD file vs Bash builtin), `fc` (CMD diff vs Bash history).
   - Security: verify `eval`, `$(...)`, and `source` never invoke JS `eval`/`Function` and respect repo immutability & overlay quota.
3. **Manual browser checks:** Open the shell at `/apps/`, test Tab completion with `complete -W`, test `Ctrl+C` firing `trap INT` and aborting a background/long loop, test `bind`, test `history -w/-r` persistence across reloads, and verify `manager get` snapshot (`lastOutputSnapshot`) still captures output cleanly.

---

## 8. Open Questions

1. **Bash vs CMD conflict default:** Should `type` and `fc` stay argument-aware (preserving CMD `type file` and `fc file1 file2` tests) or switch via a toggle like `shopt -s bash_mode`?
2. **Reserved words scope:** Should Phase 4 include the minimal `.sh` control-flow runner (`if`/`for`/`while`/`until`/`case`/`function`/`[[`), or strictly built-in commands only?
3. **History persistence:** Should `history` persist automatically to `~/.bash_history` in the overlay (respecting `histappend` and the 512 KB cap), or only when `history -w` / `-a` is called?
4. **`logout` behavior:** Should `logout` always close the shell window (current alias), or error with `not login shell` unless started as a login shell?
5. **Existing `implementationplan.md`:** This document replaces the completed Windows CMD plan in [implementationplan.md](file:///Users/rileycarney/rileycarney.github.io/apps/system/shell/implementationplan.md) (preserved in git commit `8d845be`). Let me know if you prefer keeping both as separate files (e.g., `bash-implementationplan.md`).
