# `.agent/` — `carn.si` Agent Skills, Hooks & Dev-Cycle Scripts

Built from all **552** `agy-history` chain-of-thought archives (`01-COT.md` → `552-COT.md`), `.state.json`, `.hook-errors.log`, `.git` history (`v9.9.16` / `v10.0.0`), and `IMPLEMENTATION_PLAN.md`.

## Directory Layout

```text
.agent/
├── README.md                          # This guide
├── hooks.json                         # Antigravity lifecycle hook config (strict camelCase protojson)
├── hooks/
│   ├── test_hooks.py                  # Unittest suite for all hooks & protojson schema validation
│   ├── agy-history/
│   │   ├── ah_state.py                # Shared path norm, stale-lock HistoryLock, guard state, atomic IO
│   │   ├── ah_index.py                # Incremental JSONL turn indexer (Stop hook + --backfill CLI)
│   │   ├── ah_digest.py               # Compact <= 1400B SessionStart digest builder & hook
│   │   ├── ah_recall.py               # PreInvocation recall (inv==0) + debounced 10/18 nudges
│   │   ├── ah_guard.py                # PreToolUse/PostToolUse read dedupe & repeat-error guard
│   │   └── agy_history.py             # Fast-path passive recorder + Stop dispatcher
│   └── dev-cycle/
│       └── dc_guard.py                # Force-push blocker, HTML CSP/referrer/SRI Stop audit
├── scripts/
│   ├── dev_cycle.py                   # Unified CLI: audit-html, test-app, sync-specs, cot-metrics, verify-hooks
│   └── summarize_agy_history.py       # Generates full 552-turn reference catalogs & git/hotspot report
└── skills/
    ├── agy-history-index/             # SKILL.md + references/{cot-catalog-*.md, hotspots-and-git-history.md}
    ├── carnsi-project-orchestrator/   # SKILL.md + references/subagent-profiles.md
    ├── carnsi-desktop-hub/            # Landing, start-up, portfolio, sw.js, /apps/ hub
    ├── carnsi-system-core/            # Auth/IAM, ML-KEM-512/Argon2id crypto, shell, browser/VM, drives
    ├── carnsi-ai-and-mascot/          # OpenAPI 3.1.0, WebMCP, Hub AI, API keys, Ri mascot/memory
    ├── carnsi-apps-security-data/     # 7 security, forensics, media & SQL workbench apps
    ├── carnsi-apps-productivity-travel/ # rc-travel, to-do-list, calendar, returns, typing, edu, nugget, testing
    ├── carnsi-apps-creative-games-design/ # 4 design explorers, paint, music-player, pinball, solitaire
    └── carnsi-release-and-qa/         # Full QA, manifests, CHANGELOG, safe vN.M.0 release workflow
```

## Installing Into the Full `rileycarney.github.io` Repo

Copy `.agent/` into `D:\Programming\rileycarney.github.io\.agent\` (or merge into `.agents/`). Antigravity automatically discovers `hooks.json` and `skills/*/SKILL.md` from `.agent/` or `.agents/` at the repo root. All hook commands run relative to `.agent/` (`py -3 hooks/...`).

> **Note:** In an archive-only checkout (`D:\Programming\RC-History\agy-history`), `ah_index.py`, `ah_digest.py`, `ah_recall.py`, `ah_guard.py`, `summarize_agy_history.py`, and `dev_cycle.py cot-metrics` work immediately. `audit-html`, `test-app`, and `sync-specs` expect the full `rileycarney.github.io` working tree with `apps/`.

## Kill Switches

- `AGY_HISTORY_OPT=0` — disables all CoT-reduction injections and guards (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`).
- `AGY_DEV_HOOKS=0` — disables `dc_guard.py` force-push/HTML Stop checks.
- Or set `"enabled": false` on `"agy-history-opt"` or `"carnsi-dev-cycle"` inside `.agent/hooks.json`.

## Common Commands

```powershell
# Run hook unit tests
py -3 .agent/scripts/dev_cycle.py verify-hooks

# View baseline vs recent CoT metrics
py -3 .agent/scripts/dev_cycle.py cot-metrics --history-dir . --last 50

# Rebuild 552-turn catalogs & hotspot/git report
py -3 .agent/scripts/summarize_agy_history.py --history-dir .

# In full rileycarney.github.io repo:
py -3 .agent/scripts/dev_cycle.py audit-html
py -3 .agent/scripts/dev_cycle.py test-app changed
py -3 .agent/scripts/dev_cycle.py sync-specs
```
