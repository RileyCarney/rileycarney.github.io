---
name: agy-history-index
description: >-
  Search and interpret the summarized 552-turn agy-history chain-of-thought archive,
  file hotspot tables, hook error diagnostics, and git history for carn.si
  (rileycarney.github.io). Use this skill before editing high-churn files, investigating
  recurring bugs, or checking prior agent decisions and CoT metrics.
---

# `agy-history` Archive Index & Diagnostics

Progressive-disclosure index covering all **552** `*-COT.md` turn archives (`01-COT.md` → `552-COT.md`), `.state.json`, `.hook-errors.log`, and `.git` history (`v9.9.16` / `v10.0.0`).

## Progressive Disclosure References

Only load the reference file you need to conserve context:

- [hotspots-and-git-history.md](./references/hotspots-and-git-history.md) — Top read/edited files, app touch counts, tool/model distribution, `.hook-errors.log` root cause, and recent git commits.
- [cot-catalog-001-200.md](./references/cot-catalog-001-200.md) — Summary table for turns `01-COT.md` through `200-COT.md`.
- [cot-catalog-201-400.md](./references/cot-catalog-201-400.md) — Summary table for turns `201-COT.md` through `400-COT.md`.
- [cot-catalog-401-552.md](./references/cot-catalog-401-552.md) — Summary table for turns `401-COT.md` through `552-COT.md`.

## Key Pitfalls Discovered Across 552 Turns

1. **Hotspot Re-Reads Drive Context Bloat**: `apps/apps.js` (484 reads), `apps/rc-travel/index.html` (324 reads), `apps/apps.css` (124 reads), and `apps/index.html` (97 reads) were repeatedly read unbounded. Always pass `StartLine`/`EndLine` or search first.
2. **Mixed Path Separators**: Prior turns mixed `\` and `/` paths, defeating naive caching. All hooks now normalize paths through `ah_state.normalize_path()`.
3. **Orphaned Lock Timeouts**: `.hook-errors.log` recorded `TimeoutError` waiting for `agy-history\.lock`. The updated `HistoryLock` in `.agent/hooks/agy-history/ah_state.py` stores `PID timestamp` and reclaims stale locks older than 15 seconds.
4. **BIOS / Loader Race & Stuck Loading Screens**: Several late turns (e.g., `277-COT.md`, `552-COT.md`) debugged `landing.js`/`loader.js` handoff and `file://` loading overlays. Check `js/loader.js` and `apps/index.html` together when touching boot flows.
5. **Security Policy Regressions**: Every non-archived HTML file must preserve CSP `<meta>`, `referrer="no-referrer"`, and SRI `integrity="sha..."` on external `<script>` tags.

## Commands

```powershell
# Refresh all 4 reference files after new COT archives are added
py -3 .agent/scripts/summarize_agy_history.py --history-dir .

# Incrementally update .index.jsonl and .digest.md
py -3 .agent/hooks/agy-history/ah_index.py --backfill --history-dir .
py -3 .agent/hooks/agy-history/ah_digest.py --build --history-dir .

# Measure baseline vs recent CoT metrics (invocations, KB, thinking blocks)
py -3 .agent/scripts/dev_cycle.py cot-metrics --history-dir . --last 50
```
