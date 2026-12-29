#!/usr/bin/env python3
"""PreToolUse / PostToolUse guard hook for agy-history CoT reduction.

Guards:
- PreToolUse (read_file):
    * Denies exact duplicate (normalized_path, StartLine, EndLine) reads within
      the same turn when no intervening edit_file/write_file touched the path.
    * Denies repeat unbounded reads on known hotspots or files > 400 lines.
- PreToolUse (run_command):
    * Denies the exact same command after it has already failed twice in the turn.
- PostToolUse (edit_file, write_file):
    * Invalidates cached reads for the edited normalized path.
- PostToolUse (run_command):
    * Tracks failure count per normalized command (resets on success).

Never blocks edit_file, write_file, or manage_task. Always exits 0 with strict
camelCase protojson. Kill switch: AGY_HISTORY_OPT=0.
"""

from __future__ import annotations

import re
import sys
import time
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from ah_state import (
    LARGE_HOTSPOT_FILES,
    as_dict,
    emit_json,
    get_conv_guard_state,
    load_guard_state,
    log_hook_error,
    normalize_path,
    opt_enabled,
    read_stdin_payload,
    resolve_history_dir,
    resolve_workspace_root,
    save_guard_state,
)

LARGE_LINE_THRESHOLD = 400


def _norm_cmd(cmd: str | None) -> str:
    return re.sub(r"\s+", " ", str(cmd or "")).strip()


def _read_key(norm_path: str, start_line: Any, end_line: Any) -> str:
    s = "" if start_line is None else str(start_line)
    e = "" if end_line is None else str(end_line)
    return f"{norm_path}|{s}|{e}"


def _file_line_count(raw_path: str, workspace_root: Path | None, norm_path: str) -> int | None:
    candidates: list[Path] = []
    if raw_path:
        candidates.append(Path(raw_path))
    if workspace_root and norm_path:
        candidates.append(workspace_root / norm_path)
    for cand in candidates:
        try:
            if cand.is_file() and cand.stat().st_size <= 5_000_000:
                with open(cand, "rb") as fh:
                    return sum(1 for _ in fh)
        except OSError:
            continue
    return None


def _handle_pre_tool_use(payload: dict[str, Any]) -> dict[str, Any]:
    tool_call = as_dict(payload.get("toolCall"))
    tname = str(tool_call.get("name") or "").lower()
    args = as_dict(tool_call.get("args"))

    if tname in {"edit_file", "write_file", "manage_task"}:
        return {}

    conv_id = str(payload.get("conversationId") or "default")
    artifact_dir = payload.get("artifactDirectoryPath")
    state = load_guard_state(artifact_dir)
    entry = get_conv_guard_state(state, conv_id)

    if tname == "read_file":
        raw_path = str(args.get("Path") or "")
        norm_p = normalize_path(raw_path)
        if not norm_p:
            return {}
        start_line = args.get("StartLine")
        end_line = args.get("EndLine")
        key = _read_key(norm_p, start_line, end_line)
        reads: dict[str, Any] = entry["reads"]

        if key in reads:
            return {
                "decision": "deny",
                "reason": (
                    "Already read this exact range earlier in this turn without intervening edits. "
                    "Reuse the content in context instead of re-reading."
                ),
            }

        is_unbounded = start_line is None and end_line is None
        if is_unbounded:
            ws_root = resolve_workspace_root(payload)
            lc = _file_line_count(raw_path, ws_root, norm_p)
            is_large = (norm_p.lower() in LARGE_HOTSPOT_FILES) or (lc is not None and lc > LARGE_LINE_THRESHOLD)
            if is_large and reads.get(f"unbounded:{norm_p}"):
                lc_label = f"{lc} lines" if lc is not None else "hotspot"
                return {
                    "decision": "deny",
                    "reason": (
                        f"Unbounded repeat read of large file ({lc_label}). "
                        "Pass StartLine and EndLine or search with Select-String/rg."
                    ),
                }
            if is_large:
                reads[f"unbounded:{norm_p}"] = True

        reads[key] = True
        entry["updated_at"] = time.time()
        save_guard_state(artifact_dir, state)
        return {}

    if tname == "run_command":
        cmd = _norm_cmd(str(args.get("CommandLine") or ""))
        if not cmd:
            return {}
        failures = entry["cmd_failures"]
        if int(failures.get(cmd, 0) or 0) >= 2:
            return {
                "decision": "deny",
                "reason": (
                    "This exact command failed twice in this turn. "
                    "Inspect the error and modify the command or approach before retrying."
                ),
            }
        return {}

    return {}


def _handle_post_tool_use(payload: dict[str, Any]) -> dict[str, Any]:
    tool_call = as_dict(payload.get("toolCall"))
    tname = str(tool_call.get("name") or "").lower()
    args = as_dict(tool_call.get("args"))

    conv_id = str(payload.get("conversationId") or "default")
    artifact_dir = payload.get("artifactDirectoryPath")
    state = load_guard_state(artifact_dir)
    entry = get_conv_guard_state(state, conv_id)
    changed = False

    if tname in {"edit_file", "write_file"}:
        norm_p = normalize_path(str(args.get("Path") or ""))
        if norm_p:
            reads: dict[str, Any] = entry["reads"]
            prefix = f"{norm_p}|"
            unbounded_tag = f"unbounded:{norm_p}"
            to_drop = [k for k in reads if k.startswith(prefix) or k == unbounded_tag]
            for k in to_drop:
                del reads[k]
                changed = True
    elif tname == "run_command":
        cmd = _norm_cmd(str(args.get("CommandLine") or ""))
        if cmd:
            failures: dict[str, int] = entry["cmd_failures"]
            err = payload.get("error")
            if err:
                failures[cmd] = int(failures.get(cmd, 0) or 0) + 1
                changed = True
            elif cmd in failures:
                del failures[cmd]
                changed = True

    if changed:
        entry["updated_at"] = time.time()
        save_guard_state(artifact_dir, state)
    return {}


def handle_guard(payload: dict[str, Any]) -> dict[str, Any]:
    if not opt_enabled():
        return {}
    event = str(payload.get("hookEventName") or "")
    if event == "PreToolUse":
        return _handle_pre_tool_use(payload)
    if event == "PostToolUse":
        return _handle_post_tool_use(payload)
    return {}


def main() -> int:
    hdir: Path | None = None
    try:
        payload = read_stdin_payload()
        hdir = resolve_history_dir(payload)
        emit_json(handle_guard(payload))
    except Exception as exc:
        log_hook_error(hdir, exc, "ah_guard")
        emit_json({})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
