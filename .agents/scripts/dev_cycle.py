#!/usr/bin/env python3
"""Unified CLI for the carn.si application development cycle.

Subcommands:
  audit-html [paths...]         Check non-archived .html files for CSP, no-referrer, and SRI.
  test-app <slug|system|all|changed> [--repo-root .]
                                Run matching node --test suites for an app or subsystem.
  sync-specs [--dry-run] [--repo-root .]
                                Run apps/system/ai/build-specs.js & scripts/generate-site-manifest.js.
  cot-metrics [--history-dir .] [--last 50]
                                Report baseline vs recent CoT metrics from .index.jsonl.
  verify-hooks                  Run .agent/hooks/test_hooks.py unittest suite.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from collections import Counter
from pathlib import Path
from typing import Any

AGENT_DIR = Path(__file__).resolve().parent.parent
AH_DIR = AGENT_DIR / "hooks" / "agy-history"
DC_DIR = AGENT_DIR / "hooks" / "dev-cycle"
for _d in (AH_DIR, DC_DIR):
    if str(_d) not in sys.path:
        sys.path.insert(0, str(_d))

from ah_index import cot_sort_key, load_index
from ah_state import as_str_list, normalize_path
from dc_guard import audit_html_content

IGNORED_DIRS = frozenset({".git", "node_modules", ".Archive", ".agent", ".agents", ".cache"})


def _collect_html_files(targets: list[str]) -> list[Path]:
    found: list[Path] = []
    roots = [Path(t) for t in targets] if targets else [Path.cwd()]
    for root in roots:
        if root.is_file() and root.suffix.lower() == ".html":
            found.append(root)
        elif root.is_dir():
            for p in root.rglob("*.html"):
                if any(part in IGNORED_DIRS for part in p.parts):
                    continue
                found.append(p)
    return sorted(set(found))


def cmd_audit_html(args: argparse.Namespace) -> int:
    files = _collect_html_files(args.paths)
    if not files:
        print("No non-archived .html files found on disk (archive-only checkout?).")
        return 0
    violations = 0
    for fp in files:
        html = fp.read_text(encoding="utf-8", errors="replace")
        issues = audit_html_content(html)
        if issues:
            violations += 1
            print(f"FAIL {fp}: {'; '.join(issues)}")
    print(f"Audited {len(files)} HTML file(s): {violations} with violation(s).")
    return 1 if violations else 0


def _discover_test_files(repo_root: Path, target: str) -> list[Path]:
    all_tests = sorted(
        p for p in (repo_root / "apps").rglob("*.test.js")
        if ".Archive" not in p.parts
    )
    if target == "all":
        return all_tests
    if target == "system":
        return [p for p in all_tests if p.parent == repo_root / "apps" / "test"]
    if target == "changed":
        res = subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=str(repo_root),
            capture_output=True,
            text=True,
            check=False,
        )
        changed_slugs: set[str] = set()
        include_system = False
        for line in res.stdout.splitlines():
            if len(line) < 4:
                continue
            rel = normalize_path(line[3:].strip())
            if rel.startswith("apps/system/") or rel in {"apps/apps.js", "apps/app-loader.js", "apps/app-store.js", "sw.js"}:
                include_system = True
            elif rel.startswith("apps/"):
                parts = rel.split("/")
                if len(parts) >= 2:
                    changed_slugs.add(parts[1])
        selected: list[Path] = []
        for t in all_tests:
            rel = normalize_path(str(t.relative_to(repo_root)))
            if include_system and rel.startswith("apps/test/"):
                selected.append(t)
            elif any(rel.startswith(f"apps/{slug}/") for slug in changed_slugs):
                selected.append(t)
        return selected

    # Specific app slug
    return [
        p for p in all_tests
        if normalize_path(str(p.relative_to(repo_root))).startswith(f"apps/{target}/")
    ]


def cmd_test_app(args: argparse.Namespace) -> int:
    repo_root = Path(args.repo_root).resolve()
    if not (repo_root / "apps").is_dir():
        print(f"No apps/ directory found under {repo_root}. Run inside the full rileycarney.github.io checkout.")
        return 1
    tests = _discover_test_files(repo_root, args.target)
    if not tests:
        print(f"No *.test.js files matched target '{args.target}'.")
        return 0
    cmd = ["node", "--test", *[str(t) for t in tests]]
    print(f"Running {len(tests)} test file(s): node --test ...")
    res = subprocess.run(cmd, cwd=str(repo_root), check=False)
    return res.returncode


def cmd_sync_specs(args: argparse.Namespace) -> int:
    repo_root = Path(args.repo_root).resolve()
    scripts = [
        repo_root / "apps" / "system" / "ai" / "build-specs.js",
        repo_root / "scripts" / "generate-site-manifest.js",
    ]
    for sp in scripts:
        if not sp.is_file():
            print(f"Missing script: {sp}")
            return 1
        if args.dry_run:
            print(f"[dry-run] node {sp.relative_to(repo_root)}")
        else:
            print(f"Running node {sp.relative_to(repo_root)} ...")
            res = subprocess.run(["node", str(sp)], cwd=str(repo_root), check=False)
            if res.returncode != 0:
                return res.returncode
    return 0


def cmd_cot_metrics(args: argparse.Namespace) -> int:
    hdir = Path(args.history_dir).resolve()
    index_path = hdir / ".index.jsonl"
    if not index_path.is_file():
        print(f"Index not found at {index_path}. Run ah_index.py --backfill first.")
        return 1
    records_map = load_index(index_path)
    keys = sorted(records_map.keys(), key=cot_sort_key)
    records = [records_map[k] for k in keys]
    if not records:
        print("Index is empty.")
        return 1

    last_n = max(1, min(args.last, len(records)))
    recent = records[-last_n:]
    hotspots: Counter[str] = Counter()
    for r in records:
        for f in as_str_list(r.get("files")):
            hotspots[f] += 1

    def _stats(rows: list[dict[str, Any]]) -> tuple[float, float, float, int]:
        avg_inv = sum(r.get("invocations", 0) for r in rows) / len(rows)
        avg_kb = sum(r.get("size", 0) for r in rows) / len(rows) / 1024
        avg_th = sum(r.get("thinking_blocks", 0) for r in rows) / len(rows)
        max_inv = max(r.get("invocations", 0) for r in rows)
        return avg_inv, avg_kb, avg_th, max_inv

    all_inv, all_kb, all_th, all_max = _stats(records)
    rec_inv, rec_kb, rec_th, rec_max = _stats(recent)

    print(f"agy-history CoT Metrics ({len(records)} total indexed turns)")
    print("-" * 64)
    print(f"All turns   : avg {all_inv:.2f} inv (max {all_max}), avg {all_kb:.1f} KB, avg {all_th:.2f} thinking")
    print(f"Last {last_n:3d}    : avg {rec_inv:.2f} inv (max {rec_max}), avg {rec_kb:.1f} KB, avg {rec_th:.2f} thinking")
    print("Targets     : <= 5.00 inv/turn, <= 40.0 KB/turn, 0 duplicate reads/turn")
    print("\nTop 8 Hotspot Files (by turn appearances):")
    for fp, cnt in hotspots.most_common(8):
        print(f"  {cnt:4d} turns  {fp}")
    return 0


def cmd_verify_hooks(_args: argparse.Namespace) -> int:
    test_file = AGENT_DIR / "hooks" / "test_hooks.py"
    res = subprocess.run(
        [sys.executable, "-m", "unittest", "discover", "-s", str(test_file.parent), "-p", test_file.name, "-v"],
        check=False,
    )
    return res.returncode


def main() -> int:
    parser = argparse.ArgumentParser(description="carn.si development-cycle helper CLI.")
    sub = parser.add_subparsers(dest="command", required=True)

    p_audit = sub.add_parser("audit-html", help="Check non-archived .html files for CSP/referrer/SRI.")
    p_audit.add_argument("paths", nargs="*", help="Files or directories to scan (defaults to cwd).")
    p_audit.set_defaults(func=cmd_audit_html)

    p_test = sub.add_parser("test-app", help="Run node --test suites for an app, system, changed, or all.")
    p_test.add_argument("target", help="App slug, 'system', 'changed', or 'all'.")
    p_test.add_argument("--repo-root", default=".", help="Path to rileycarney.github.io checkout.")
    p_test.set_defaults(func=cmd_test_app)

    p_sync = sub.add_parser("sync-specs", help="Run OpenAPI/llms-full and site-manifest generators.")
    p_sync.add_argument("--repo-root", default=".", help="Path to rileycarney.github.io checkout.")
    p_sync.add_argument("--dry-run", action="store_true", help="Print commands without running.")
    p_sync.set_defaults(func=cmd_sync_specs)

    p_cot = sub.add_parser("cot-metrics", help="Report CoT metrics from .index.jsonl.")
    p_cot.add_argument("--history-dir", default=".", help="Path to agy-history directory.")
    p_cot.add_argument("--last", type=int, default=50, help="Window size for recent turns.")
    p_cot.set_defaults(func=cmd_cot_metrics)

    p_vh = sub.add_parser("verify-hooks", help="Run .agent/hooks/test_hooks.py.")
    p_vh.set_defaults(func=cmd_verify_hooks)

    args = parser.parse_args()
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
