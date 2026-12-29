#!/usr/bin/env python3
"""Compact SessionStart digest builder & hook for agy-history.

Generates <history_dir>/.digest.md capped strictly at <= 1400 bytes (~350 tokens).
In hook mode (SessionStart), injects .digest.md via strict protojson injectSteps.
"""

from __future__ import annotations

import argparse
import sys
from collections import Counter
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from ah_index import cot_sort_key, load_index
from ah_state import (
    as_str_list,
    atomic_write_text,
    emit_json,
    log_hook_error,
    opt_enabled,
    read_stdin_payload,
    resolve_history_dir,
    resolve_workspace_root,
)

MAX_DIGEST_BYTES = 1400
MAX_INJECT_BYTES = 1500


def _count_lines_if_exists(workspace_root: Path | None, rel_path: str) -> int | None:
    if workspace_root is None:
        return None
    full = workspace_root / rel_path
    try:
        if full.is_file() and full.stat().st_size <= 2_000_000:
            with open(full, "rb") as fh:
                return sum(1 for _ in fh)
    except OSError:
        return None
    return None


def _truncate_utf8(text: str, max_bytes: int) -> str:
    encoded = text.encode("utf-8")
    if len(encoded) <= max_bytes:
        return text
    suffix = "\n…(truncated)"
    budget = max_bytes - len(suffix.encode("utf-8"))
    trimmed = encoded[:budget].decode("utf-8", errors="ignore")
    # Cut cleanly on last newline when possible
    nl = trimmed.rfind("\n")
    if nl > budget // 2:
        trimmed = trimmed[:nl]
    return trimmed.rstrip() + suffix


def build_digest(history_dir: Path, workspace_root: Path | None = None) -> str:
    """Build and write <history_dir>/.digest.md capped at MAX_DIGEST_BYTES."""
    records_map = load_index(history_dir / ".index.jsonl")
    if not records_map:
        return ""

    keys = sorted(records_map.keys(), key=cot_sort_key)
    records = [records_map[k] for k in keys]

    if workspace_root is None:
        workspace_root = resolve_workspace_root(history_dir=history_dir)

    hotspot_counts: Counter[str] = Counter()
    for rec in records:
        for f in as_str_list(rec.get("files")):
            hotspot_counts[f] += 1

    lines: list[str] = [
        f"# carn.si Project Digest ({len(records)} turns indexed)",
        "Hotspots (use targeted `StartLine`/`EndLine` reads):",
    ]
    for fp, cnt in hotspot_counts.most_common(10):
        lc = _count_lines_if_exists(workspace_root, fp)
        lc_str = f", {lc}L" if lc is not None else ""
        lines.append(f"- `{fp}` ({cnt}t{lc_str})")

    lines.append("Recent turns:")
    for rec in records[-5:]:
        prompt = (rec.get("prompt") or "")[:68]
        files = as_str_list(rec.get("files"))
        f_hint = ", ".join(files[:2]) if files else "no-files"
        lines.append(f"- {rec['file']}: {prompt} [{f_hint}]")

    lines.append(
        "Tip: Batch independent tool calls, check `.agent/skills/` for domain skills, "
        "and avoid re-reading `apps/apps.js`, `apps/rc-travel/index.html`, `apps/apps.css`, or `apps/index.html` unbounded."
    )

    digest = _truncate_utf8("\n".join(lines) + "\n", MAX_DIGEST_BYTES)
    atomic_write_text(history_dir / ".digest.md", digest)
    return digest


def handle_session_start(payload: dict[str, Any], cli_dir: str | None = None) -> dict[str, Any]:
    if not opt_enabled():
        return {}
    hdir = resolve_history_dir(payload, cli_dir=cli_dir)
    digest_path = hdir / ".digest.md"
    if not digest_path.is_file():
        return {}
    text = digest_path.read_text(encoding="utf-8", errors="replace").strip()
    if not text:
        return {}
    text = _truncate_utf8(text, MAX_INJECT_BYTES)
    return {
        "injectSteps": [
            {
                "systemMessage": {
                    "systemMessage": text,
                }
            }
        ]
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Build or inject compact agy-history SessionStart digest.")
    parser.add_argument("--build", action="store_true", help="Rebuild .digest.md from .index.jsonl.")
    parser.add_argument("--history-dir", dest="history_dir", help="Explicit agy-history directory.")
    args = parser.parse_args()

    if args.build:
        hdir = resolve_history_dir(cli_dir=args.history_dir)
        digest = build_digest(hdir)
        size = len(digest.encode("utf-8"))
        print(f"Wrote {hdir / '.digest.md'} ({size} bytes)")
        return 0

    hdir: Path | None = None
    try:
        payload = read_stdin_payload()
        hdir = resolve_history_dir(payload, cli_dir=args.history_dir)
        emit_json(handle_session_start(payload, cli_dir=args.history_dir))
    except Exception as exc:
        log_hook_error(hdir, exc, "ah_digest")
        emit_json({})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
