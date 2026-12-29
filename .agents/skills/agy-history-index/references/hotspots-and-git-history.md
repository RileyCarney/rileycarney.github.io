# Hotspots, Runtime Diagnostics & Git History

## 1. Archive Summary

| Metric | Value |
| :--- | ---: |
| Total `*-COT.md` files | 552 (`01-COT.md` → `552-COT.md`) |
| Total raw archive size | 23.32 MB |
| Total model invocations | 3,562 (avg 6.45/turn) |
| Total `#### Thinking` blocks | 1,034 |
| Tracked conversations in `.state.json` | 121 |
| Tracked files in git `HEAD` | 656 |
| Standalone apps under `apps/` | 23 |
| Automated `*.test.js` files | 54 |
| Git commits on `HEAD` | 176 |

### Archive Growth by Turn Range

| Range | Turns | Avg Size (KB) | Avg Invocations | Avg Thinking |
| :--- | ---: | ---: | ---: | ---: |
| 001–100 | 100 | 18.9 | 3.70 | 0.50 |
| 101–200 | 100 | 13.6 | 4.11 | 1.15 |
| 201–300 | 100 | 41.9 | 6.81 | 2.85 |
| 301–400 | 100 | 64.5 | 7.90 | 2.12 |
| 401–500 | 100 | 57.4 | 8.65 | 2.37 |
| 501–552 | 52 | 81.7 | 8.56 | 2.60 |

## 2. Top 25 Hotspot Files (Reads)

| Reads | Edits | Writes | File |
| ---: | ---: | ---: | :--- |
| 484 | 55 | 0 | `apps/apps.js` |
| 324 | 53 | 0 | `apps/rc-travel/index.html` |
| 124 | 27 | 0 | `apps/apps.css` |
| 97 | 40 | 0 | `apps/index.html` |
| 50 | 13 | 0 | `apps/rc-typing/assets/styles.css` |
| 38 | 19 | 0 | `apps/to-do-list/assets/app.js` |
| 36 | 6 | 0 | `apps/dashboard-design/100_dashboard_designs.html` |
| 30 | 25 | 0 | `apps/rc-typing/index.html` |
| 28 | 76 | 0 | `portfolio/index.html` |
| 28 | 25 | 0 | `apps/to-do-list/index.html` |
| 28 | 6 | 0 | `apps/system/shell/shell.js` |
| 27 | 34 | 0 | `apps/to-do-list/assets/styles.css` |
| 27 | 5 | 0 | `apps/website-design/100_website_designs.html` |
| 26 | 6 | 0 | `js/landing.js` |
| 23 | 6 | 0 | `apps/general-design/general_designs.html` |
| 21 | 13 | 0 | `apps/rc-typing/assets/app.js` |
| 19 | 5 | 0 | `apps/ui-extras.js` |
| 16 | 4 | 0 | `apps/har-analyzer/app.js` |
| 16 | 21 | 0 | `portfolio/css/style.css` |
| 16 | 3 | 0 | `apps/system/browser/index.html` |
| 15 | 4 | 0 | `apps/har-analyzer/index.html` |
| 15 | 10 | 0 | `apps/har-analyzer/style.css` |
| 13 | 1 | 0 | `apps/icon-design/100_icon_designs.html` |
| 13 | 5 | 0 | `apps/system/app-manager/app-manager.js` |
| 11 | 7 | 0 | `js/loader.js` |

## 3. Top 25 Most Edited Files

| Edits | Reads | Writes | File |
| ---: | ---: | ---: | :--- |
| 76 | 28 | 0 | `portfolio/index.html` |
| 55 | 484 | 0 | `apps/apps.js` |
| 53 | 324 | 0 | `apps/rc-travel/index.html` |
| 40 | 97 | 0 | `apps/index.html` |
| 34 | 27 | 0 | `apps/to-do-list/assets/styles.css` |
| 27 | 124 | 0 | `apps/apps.css` |
| 25 | 30 | 0 | `apps/rc-typing/index.html` |
| 25 | 28 | 0 | `apps/to-do-list/index.html` |
| 21 | 16 | 0 | `portfolio/css/style.css` |
| 19 | 38 | 0 | `apps/to-do-list/assets/app.js` |
| 13 | 50 | 0 | `apps/rc-typing/assets/styles.css` |
| 13 | 21 | 0 | `apps/rc-typing/assets/app.js` |
| 10 | 15 | 0 | `apps/har-analyzer/style.css` |
| 9 | 5 | 0 | `portfolio/js/main.js` |
| 7 | 11 | 0 | `js/loader.js` |
| 7 | 7 | 1 | `apps/llms.txt` |
| 7 | 7 | 0 | `apps/system/auth/login-ui.js` |
| 6 | 26 | 0 | `js/landing.js` |
| 6 | 36 | 0 | `apps/dashboard-design/100_dashboard_designs.html` |
| 6 | 23 | 0 | `apps/general-design/general_designs.html` |
| 6 | 28 | 0 | `apps/system/shell/shell.js` |
| 6 | 8 | 0 | `apps/calendar/calendar.css` |
| 6 | 8 | 0 | `apps/calendar/calendar-day.js` |
| 5 | 27 | 0 | `apps/website-design/100_website_designs.html` |
| 5 | 8 | 0 | `apps/calendar/index.html` |

## 4. Top 30 Areas / Apps by Tool Touches

| Touches | Unique Files | Area |
| ---: | ---: | :--- |
| 539 | 1 | `apps/apps.js` |
| 392 | 6 | `apps/rc-travel` |
| 192 | 9 | `apps/to-do-list` |
| 166 | 7 | `apps/rc-typing` |
| 165 | 8 | `portfolio/` |
| 151 | 1 | `apps/apps.css` |
| 137 | 1 | `apps/index.html` |
| 133 | 17 | `apps/system` |
| 81 | 10 | `apps/har-analyzer` |
| 54 | 51 | `c:/` |
| 51 | 3 | `js/` |
| 51 | 4 | `apps/dashboard-design` |
| 45 | 4 | `apps/calendar` |
| 38 | 4 | `apps/website-design` |
| 35 | 4 | `apps/general-design` |
| 24 | 1 | `apps/ui-extras.js` |
| 20 | 4 | `apps/icon-design` |
| 20 | 10 | `apps/solitaire` |
| 18 | 2 | `css/` |
| 15 | 1 | `apps/llms.txt` |
| 13 | 1 | `index.html` |
| 10 | 1 | `apps/app-loader.js` |
| 9 | 1 | `llms.txt` |
| 9 | 2 | `apps/test` |
| 7 | 1 | `README.md` |
| 6 | 5 | `d:/` |
| 6 | 6 | `.agents/` |
| 5 | 1 | `apps/arrive.js` |
| 5 | 1 | `sitemap.xml` |
| 3 | 2 | `apps/.Archive` |

## 5. Tool & Model Distribution

### Tools

| Tool | Calls |
| :--- | ---: |
| `read_file` | 1,807 |
| `run_command` | 1,578 |
| `edit_file` | 862 |
| `update_steps` | 216 |
| `exit_plan_mode` | 164 |
| `write_file` | 123 |
| `manage_task` | 16 |
| `ask_question` | 5 |
| `generate_image` | 4 |
| `search_web` | 4 |
| `invoke_subagent` | 1 |
| `send_message` | 1 |

### Models (by recorded step headers)

| Model | Steps |
| :--- | ---: |
| `gemini-helium-medium` | 1,306 |
| `gemini-4-neon-medium` | 573 |
| `gemini-4-hydrogen-high` | 486 |
| `gemini-helium-high` | 482 |
| `gemini-4-hydrogen-medium` | 424 |
| `claude-sonnet-5-5-medium` | 165 |
| `claude-sonnet-5-5-low` | 119 |
| `gemini-4-hydrogen-tiered-high` | 7 |

## 6. `.hook-errors.log` Diagnostics

- **First recorded error:** `[2026-12-23T00:46:35.139110+00:00] Timed out waiting for lock D:\Programming\rileycarney.github.io\agy-history\.lock`
- **Root cause:** Legacy `HistoryLock` failed with `FileExistsError` / `TimeoutError` on an orphaned `.lock` file when a hook exited abruptly.
- **Fix implemented:** `.agent/hooks/agy-history/ah_state.py` `HistoryLock` now records `PID timestamp` and automatically reclaims locks older than 15 seconds.

## 7. Git History Snapshot

### Branches
```text
* v10.0.0
  remotes/origin/HEAD -> origin/main
  remotes/origin/main
  remotes/origin/v10.0.0
```

### Recent 25 Commits on `HEAD`

| SHA | Date | Subject |
| :--- | :--- | :--- |
| `5473934` | 2026-12-29 | v9.9.16 |
| `b58cd45` | 2026-12-29 | v9.9.15 |
| `c91163c` | 2026-12-29 | v9.9.14 |
| `744c167` | 2026-12-29 | v9.9.13 |
| `6ff69f8` | 2026-12-29 | v9.9.12 |
| `0bd079f` | 2026-12-29 | v9.9.11 |
| `ae1bdf3` | 2026-12-29 | v9.9.10 |
| `4f8a12b` | 2026-12-29 | v9.9.9 |
| `f716a04` | 2026-12-28 | v9.9.8 |
| `68bbd2c` | 2026-12-28 | v9.9.7 |
| `72ab2ef` | 2026-12-28 | v9.9.6 |
| `a9ac24b` | 2026-12-28 | v9.9.5 |
| `11bdd5d` | 2026-12-28 | v9.9.4 |
| `4a9930b` | 2026-12-28 | v9.9.3 |
| `937dc7d` | 2026-12-28 | v9.9.2 |
| `3d87121` | 2026-12-28 | v9.9.1 |
| `b12aa43` | 2026-12-28 | v9.9.0 |
| `f8018f2` | 2026-12-28 | v9.8.3 |
| `24c4d09` | 2026-12-28 | v9.8.2 |
| `b5007d8` | 2026-12-28 | v9.8.1 |
| `0487c9e` | 2026-12-28 | v9.8.0 |
| `f524e43` | 2026-12-28 | v9.7.4 |
| `39b124d` | 2026-12-28 | v9.7.3 |
| `c6f8892` | 2026-12-28 | v9.7.2 |
| `5d61c31` | 2026-12-28 | v9.7.1 |

### Standalone Apps in Git `HEAD`

`apps/agent-context-studio/`, `apps/amazon-returns/`, `apps/c2pa-verifier/`, `apps/calendar/`, `apps/dashboard-design/`, `apps/education/`, `apps/general-design/`, `apps/har-analyzer/`, `apps/icon-design/`, `apps/local-media-studio/`, `apps/local-sql-bench/`, `apps/music-player/`, `apps/nugget/`, `apps/paint/`, `apps/passkey-lab/`, `apps/password-manager/`, `apps/pinball/`, `apps/rc-travel/`, `apps/rc-typing/`, `apps/solitaire/`, `apps/testing/`, `apps/to-do-list/`, `apps/website-design/`

### Key `apps/` File Count Notes
- `apps/rc-travel/` contains 209 offline map files under `maps/` plus `index.html`, `app.js`, `llms.txt`, `openapi.json`, `sitemap.xml`, `tutorial.json`.
- `apps/system/` houses auth, crypto (ML-KEM-512 + Argon2id WASM + AES-256-GCM), shell, browser/VM, AI bridge/specs, Ri mascot, achievements, app-manager, and marketplace.
- `apps/.Archive/` is intentionally excluded from the desktop hub and security-policy scans.
