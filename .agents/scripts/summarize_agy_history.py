#!/usr/bin/env python3
"""Generate complete progressive-disclosure summary catalogs from agy-history & .git.

Reads:
- All NN-COT.md files in <history_dir>
- .state.json
- .hook-errors.log
- .git commit log & HEAD tree

Writes under <agent_dir>/skills/agy-history-index/references/:
- cot-catalog-001-200.md
- cot-catalog-201-400.md
- cot-catalog-401-552.md   (upper bound dynamically matches highest COT number)
- hotspots-and-git-history.md
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

AGENT_DIR = Path(__file__).resolve().parent.parent
AH_DIR = AGENT_DIR / "hooks" / "agy-history"
if str(AH_DIR) not in sys.path:
    sys.path.insert(0, str(AH_DIR))

from ah_index import cot_sort_key, parse_cot_file
from ah_state import COT_FILE_RE, as_dict, atomic_write_text, load_json_file, normalize_path

MODEL_RE = re.compile(r"^### Step\s+\d+\s+—\s+Model Response\s+\(`([^`]+)`\)", re.MULTILINE)
TOOL_CALL_RE = re.compile(r"\*\*Tool Call:\*\*\s*`([^`]+)`")
PATH_ARG_RE = re.compile(r'"Path"\s*:\s*"((?:[^"\\]|\\.)*)"')


def _git(repo_dir: Path, args: list[str]) -> str:
    try:
        res = subprocess.run(
            ["git", *args],
            cwd=str(repo_dir),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
        return res.stdout.strip() if res.returncode == 0 else ""
    except OSError:
        return ""


def _esc_md(text: str) -> str:
    return text.replace("|", "\\|").replace("\r", " ").replace("\n", " ").strip()


def _parse_detailed(cot_path: Path) -> dict[str, Any]:
    rec = parse_cot_file(cot_path)
    text = cot_path.read_text(encoding="utf-8", errors="replace")
    models = Counter(MODEL_RE.findall(text))

    read_files: list[str] = []
    edit_files: list[str] = []
    write_files: list[str] = []

    matches = list(TOOL_CALL_RE.finditer(text))
    for i, m in enumerate(matches):
        tname = m.group(1).strip()
        if tname not in {"read_file", "edit_file", "write_file", "view_file"}:
            continue
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        chunk = text[m.end() : min(m.end() + 1800, end)]
        pm = PATH_ARG_RE.search(chunk)
        if not pm:
            continue
        raw_p = pm.group(1)
        try:
            raw_p = json.loads(f'"{raw_p}"')
        except ValueError:
            pass
        norm = normalize_path(raw_p)
        if not norm:
            continue
        if tname in {"read_file", "view_file"}:
            read_files.append(norm)
        elif tname == "edit_file":
            edit_files.append(norm)
        elif tname == "write_file":
            write_files.append(norm)

    num_m = COT_FILE_RE.match(cot_path.name)
    rec["num"] = int(num_m.group(1)) if num_m else 0
    rec["models"] = dict(models)
    rec["read_files"] = read_files
    rec["edit_files"] = edit_files
    rec["write_files"] = write_files
    return rec


def _write_catalog_chunk(out_path: Path, title: str, entries: list[dict[str, Any]]) -> None:
    lines = [
        f"# {title}",
        "",
        f"Covers **{len(entries)}** turn archives (`{entries[0]['file']}` → `{entries[-1]['file']}`).",
        "",
        "| File | KB | Models | Inv | Think | Top Files Touched | Prompt Summary | Outcome / Error |",
        "| :--- | ---: | :--- | ---: | ---: | :--- | :--- | :--- |",
    ]
    for e in entries:
        kb = f"{e['size'] / 1024:.1f}"
        models = ", ".join(f"{m} ({c})" for m, c in sorted(e["models"].items(), key=lambda kv: -kv[1])[:2]) or "—"
        top_files = ", ".join(f"`{f}`" for f in e["files"][:3]) or "—"
        if len(e["files"]) > 3:
            top_files += f" (+{len(e['files']) - 3})"
        prompt = _esc_md(e["prompt"] or "_(empty prompt)_")[:110]
        if e["errors"]:
            note = "ERR: " + _esc_md(e["errors"][0])[:90]
        elif e["outcome"]:
            note = _esc_md(e["outcome"])[:95]
        else:
            note = "—"
        lines.append(
            f"| `{e['file']}` | {kb} | {_esc_md(models)} | {e['invocations']} | {e['thinking_blocks']} | "
            f"{top_files} | {prompt} | {note} |"
        )
    lines.append("")
    atomic_write_text(out_path, "\n".join(lines))


def _write_hotspots_and_git(
    out_path: Path,
    history_dir: Path,
    entries: list[dict[str, Any]],
) -> None:
    total_bytes = sum(e["size"] for e in entries)
    total_inv = sum(e["invocations"] for e in entries)
    total_think = sum(e["thinking_blocks"] for e in entries)

    read_counts: Counter[str] = Counter()
    edit_counts: Counter[str] = Counter()
    write_counts: Counter[str] = Counter()
    tool_counts: Counter[str] = Counter()
    model_counts: Counter[str] = Counter()
    area_counts: Counter[str] = Counter()
    area_files: dict[str, set[str]] = defaultdict(set)

    for e in entries:
        for t, c in e["tools"].items():
            tool_counts[t] += c
        for m, c in e["models"].items():
            model_counts[m] += c
        for f in e["read_files"]:
            read_counts[f] += 1
        for f in e["edit_files"]:
            edit_counts[f] += 1
        for f in e["write_files"]:
            write_counts[f] += 1
        for f in e["read_files"] + e["edit_files"] + e["write_files"]:
            if f.startswith("apps/"):
                segs = f.split("/")
                area = f"apps/{segs[1]}" if len(segs) >= 2 else "apps"
            elif "/" in f:
                area = f.split("/")[0] + "/"
            else:
                area = f
            area_counts[area] += 1
            area_files[area].add(f)

    # Era growth (buckets of 100)
    buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for e in entries:
        lo = ((e["num"] - 1) // 100) * 100 + 1
        hi = min(lo + 99, entries[-1]["num"])
        buckets[f"{lo:03d}–{hi:03d}"].append(e)

    # .state.json stats
    state = as_dict(load_json_file(history_dir / ".state.json", default={}))
    conv_count = len(as_dict(state.get("conversations")))

    # .hook-errors.log stats
    err_log = history_dir / ".hook-errors.log"
    err_text = err_log.read_text(encoding="utf-8", errors="replace").strip() if err_log.is_file() else ""
    err_first_line = err_text.splitlines()[0] if err_text else "None"

    # Git stats
    branch_list = _git(history_dir, ["branch", "-a"])
    commit_count = _git(history_dir, ["rev-list", "--count", "HEAD"]) or "0"
    recent_commits = _git(history_dir, ["log", "--format=%h | %ad | %s", "--date=short", "-n", "25"])
    head_tree_raw = _git(history_dir, ["ls-tree", "-r", "--name-only", "HEAD"])
    head_files = [ln for ln in head_tree_raw.splitlines() if ln.strip()]
    app_dirs = sorted({
        f.split("/")[1]
        for f in head_files
        if f.startswith("apps/") and len(f.split("/")) >= 3 and f.split("/")[1] not in {".Archive", "previews", "system", "test"}
    })
    test_files = [f for f in head_files if f.endswith(".test.js")]

    lines = [
        "# Hotspots, Runtime Diagnostics & Git History",
        "",
        "## 1. Archive Summary",
        "",
        "| Metric | Value |",
        "| :--- | ---: |",
        f"| Total `*-COT.md` files | {len(entries)} (`{entries[0]['file']}` → `{entries[-1]['file']}`) |",
        f"| Total raw archive size | {total_bytes / (1024 * 1024):.2f} MB |",
        f"| Total model invocations | {total_inv:,} (avg {total_inv / max(len(entries), 1):.2f}/turn) |",
        f"| Total `#### Thinking` blocks | {total_think:,} |",
        f"| Tracked conversations in `.state.json` | {conv_count} |",
        f"| Tracked files in git `HEAD` | {len(head_files)} |",
        f"| Standalone apps under `apps/` | {len(app_dirs)} |",
        f"| Automated `*.test.js` files | {len(test_files)} |",
        f"| Git commits on `HEAD` | {commit_count} |",
        "",
        "### Archive Growth by Turn Range",
        "",
        "| Range | Turns | Avg Size (KB) | Avg Invocations | Avg Thinking |",
        "| :--- | ---: | ---: | ---: | ---: |",
    ]
    for label, grp in sorted(buckets.items()):
        avg_kb = sum(x["size"] for x in grp) / len(grp) / 1024
        avg_inv = sum(x["invocations"] for x in grp) / len(grp)
        avg_th = sum(x["thinking_blocks"] for x in grp) / len(grp)
        lines.append(f"| {label} | {len(grp)} | {avg_kb:.1f} | {avg_inv:.2f} | {avg_th:.2f} |")

    lines.extend([
        "",
        "## 2. Top 25 Hotspot Files (Reads)",
        "",
        "| Reads | Edits | Writes | File |",
        "| ---: | ---: | ---: | :--- |",
    ])
    for fp, cnt in read_counts.most_common(25):
        lines.append(f"| {cnt} | {edit_counts[fp]} | {write_counts[fp]} | `{fp}` |")

    lines.extend([
        "",
        "## 3. Top 25 Most Edited Files",
        "",
        "| Edits | Reads | Writes | File |",
        "| ---: | ---: | ---: | :--- |",
    ])
    for fp, cnt in edit_counts.most_common(25):
        lines.append(f"| {cnt} | {read_counts[fp]} | {write_counts[fp]} | `{fp}` |")

    lines.extend([
        "",
        "## 4. Top 30 Areas / Apps by Tool Touches",
        "",
        "| Touches | Unique Files | Area |",
        "| ---: | ---: | :--- |",
    ])
    for area, cnt in area_counts.most_common(30):
        lines.append(f"| {cnt} | {len(area_files[area])} | `{area}` |")

    lines.extend([
        "",
        "## 5. Tool & Model Distribution",
        "",
        "### Tools",
        "",
        "| Tool | Calls |",
        "| :--- | ---: |",
    ])
    for t, c in tool_counts.most_common(20):
        lines.append(f"| `{t}` | {c:,} |")

    lines.extend([
        "",
        "### Models (by recorded step headers)",
        "",
        "| Model | Steps |",
        "| :--- | ---: |",
    ])
    for m, c in model_counts.most_common(20):
        lines.append(f"| `{m}` | {c:,} |")

    lines.extend([
        "",
        "## 6. `.hook-errors.log` Diagnostics",
        "",
        f"- **First recorded error:** `{_esc_md(err_first_line)}`",
        "- **Root cause:** Legacy `HistoryLock` failed with `FileExistsError` / `TimeoutError` on an orphaned `.lock` file when a hook exited abruptly.",
        "- **Fix implemented:** `.agent/hooks/agy-history/ah_state.py` `HistoryLock` now records `PID timestamp` and automatically reclaims locks older than 15 seconds.",
        "",
        "## 7. Git History Snapshot",
        "",
        "### Branches",
        "```text",
        branch_list or "(none)",
        "```",
        "",
        "### Recent 25 Commits on `HEAD`",
        "",
        "| SHA | Date | Subject |",
        "| :--- | :--- | :--- |",
    ])
    for row in recent_commits.splitlines():
        parts = row.split(" | ", 2)
        if len(parts) == 3:
            lines.append(f"| `{parts[0]}` | {parts[1]} | {_esc_md(parts[2])} |")

    lines.extend([
        "",
        "### Standalone Apps in Git `HEAD`",
        "",
        ", ".join(f"`apps/{a}/`" for a in app_dirs),
        "",
        "### Key `apps/` File Count Notes",
        "- `apps/rc-travel/` contains 209 offline map files under `maps/` plus `index.html`, `app.js`, `llms.txt`, `openapi.json`, `sitemap.xml`, `tutorial.json`.",
        "- `apps/system/` houses auth, crypto (ML-KEM-512 + Argon2id WASM + AES-256-GCM), shell, browser/VM, AI bridge/specs, Ri mascot, achievements, app-manager, and marketplace.",
        "- `apps/.Archive/` is intentionally excluded from the desktop hub and security-policy scans.",
        "",
    ])
    atomic_write_text(out_path, "\n".join(lines))


def generate_all(history_dir: Path, out_dir: Path) -> dict[str, int]:
    cot_files = sorted(
        (p for p in history_dir.iterdir() if p.is_file() and COT_FILE_RE.match(p.name)),
        key=lambda p: cot_sort_key(p.name),
    )
    entries = [_parse_detailed(p) for p in cot_files]
    if not entries:
        raise RuntimeError(f"No *-COT.md files found in {history_dir}")

    out_dir.mkdir(parents=True, exist_ok=True)
    max_num = entries[-1]["num"]

    chunk_defs = [
        (1, 200, "cot-catalog-001-200.md", "agy-history COT Catalog: Turns 001–200"),
        (201, 400, "cot-catalog-201-400.md", "agy-history COT Catalog: Turns 201–400"),
        (401, max(401, max_num), f"cot-catalog-401-{max_num}.md", f"agy-history COT Catalog: Turns 401–{max_num}"),
    ]

    counts: dict[str, int] = {}
    for lo, hi, fname, title in chunk_defs:
        chunk = [e for e in entries if lo <= e["num"] <= hi]
        if chunk:
            _write_catalog_chunk(out_dir / fname, title, chunk)
            counts[fname] = len(chunk)

    _write_hotspots_and_git(out_dir / "hotspots-and-git-history.md", history_dir, entries)
    counts["hotspots-and-git-history.md"] = len(entries)
    return counts


def main() -> int:
    parser = argparse.ArgumentParser(description="Summarize all agy-history COT files and git history.")
    parser.add_argument("--history-dir", default=".", help="Directory containing *-COT.md and .git.")
    parser.add_argument(
        "--out-dir",
        default=str(AGENT_DIR / "skills" / "agy-history-index" / "references"),
        help="Output directory for markdown reference catalogs.",
    )
    args = parser.parse_args()
    hdir = Path(args.history_dir).resolve()
    out_dir = Path(args.out_dir).resolve()
    counts = generate_all(hdir, out_dir)
    for fname, cnt in counts.items():
        print(f"Wrote {out_dir / fname} ({cnt} entries)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
