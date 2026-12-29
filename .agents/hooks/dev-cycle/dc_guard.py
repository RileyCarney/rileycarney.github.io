#!/usr/bin/env python3
"""Project application development-cycle guard hook for carn.si.

Enforces:
- PreToolUse (run_command):
    * Denies `git push --force` / `-f` unless `--force-with-lease` is used
      (aligned with scripts/rebuild-main-from-branches/SKILL.md).
    * Prompts (`decision: "ask"`) before `git reset --hard` targeting `main`.
- PostToolUse (edit_file, write_file):
    * Tracks modified file paths per conversation in scratch/.dev_cycle_state.json.
- Stop:
    * Respects continuationActive=true (never loops!).
    * Audits any modified non-archived .html files that exist on disk for
      Content-Security-Policy meta tag, referrer="no-referrer" meta tag, and
      SRI integrity="sha..." on external https:// <script> tags (mirroring
      apps/test/security-policy.test.js).

Kill switch: AGY_DEV_HOOKS=0. Strict camelCase protojson output only.
"""

from __future__ import annotations

import os
import re
import sys
import time
from pathlib import Path
from typing import Any, cast

AGY_HIST_DIR = Path(__file__).resolve().parent.parent / "agy-history"
if str(AGY_HIST_DIR) not in sys.path:
    sys.path.insert(0, str(AGY_HIST_DIR))

from ah_state import (
    atomic_write_json,
    emit_json,
    load_json_file,
    log_hook_error,
    normalize_path,
    read_stdin_payload,
    resolve_history_dir,
    resolve_workspace_root,
)

FORCE_PUSH_RE = re.compile(r"\bgit\s+push\b.*?(?:--force\b|(?<!\S)-f\b)", re.IGNORECASE)
FORCE_WITH_LEASE_RE = re.compile(r"--force-with-lease\b", re.IGNORECASE)
HARD_RESET_MAIN_RE = re.compile(r"\bgit\s+reset\s+--hard\b", re.IGNORECASE)
CSP_META_RE = re.compile(r'<meta\b[^>]*http-equiv\s*=\s*["\']Content-Security-Policy["\'][^>]*>', re.IGNORECASE)
REFERRER_RE = re.compile(
    r'<meta\b[^>]*name\s*=\s*["\']referrer["\'][^>]*content\s*=\s*["\']no-referrer["\'][^>]*>',
    re.IGNORECASE,
)
SCRIPT_TAG_RE = re.compile(r"<script\b([^>]*)>", re.IGNORECASE)
EXTERNAL_SRC_RE = re.compile(r'\bsrc\s*=\s*["\'](https?://[^"\']+)["\']', re.IGNORECASE)
SRI_RE = re.compile(r'\bintegrity\s*=\s*["\']sha(?:256|384|512)-[^"\']+["\']', re.IGNORECASE)


def dev_hooks_enabled() -> bool:
    val = os.environ.get("AGY_DEV_HOOKS", "1").strip().lower()
    return val not in {"0", "false", "off", "no"}


def _state_path(artifact_dir: str | Path | None) -> Path | None:
    if not artifact_dir:
        return None
    return Path(artifact_dir) / "scratch" / ".dev_cycle_state.json"


def _as_dict(value: Any) -> dict[str, Any]:
    return cast(dict[str, Any], value) if isinstance(value, dict) else {}


def _load_dc_state(artifact_dir: str | Path | None) -> dict[str, Any]:
    path = _state_path(artifact_dir)
    if path is None:
        return {}
    data = load_json_file(path, default={})
    return _as_dict(data)


def _save_dc_state(artifact_dir: str | Path | None, state: dict[str, Any]) -> None:
    path = _state_path(artifact_dir)
    if path is None:
        return
    try:
        atomic_write_json(path, state)
    except OSError:
        pass


def audit_html_content(html: str) -> list[str]:
    """Return list of security policy violations for a single HTML document."""
    issues: list[str] = []
    if not CSP_META_RE.search(html):
        issues.append("missing Content-Security-Policy <meta> tag")
    if not REFERRER_RE.search(html):
        issues.append('missing <meta name="referrer" content="no-referrer">')
    for m in SCRIPT_TAG_RE.finditer(html):
        attrs = m.group(1)
        src_m = EXTERNAL_SRC_RE.search(attrs)
        if src_m and not SRI_RE.search(attrs):
            issues.append(f"external <script> missing SRI integrity: {src_m.group(1)}")
    return issues


def _handle_pre_tool_use(payload: dict[str, Any]) -> dict[str, Any]:
    tool_call = _as_dict(payload.get("toolCall"))
    tname = str(tool_call.get("name") or "").lower()
    if tname != "run_command":
        return {}
    args = _as_dict(tool_call.get("args"))
    cmd = str(args.get("CommandLine") or "")
    if FORCE_PUSH_RE.search(cmd) and not FORCE_WITH_LEASE_RE.search(cmd):
        return {
            "decision": "deny",
            "reason": (
                "Blocked raw `git push --force` / `-f`. Use `git push --force-with-lease` "
                "and verify backup branch safety first (see scripts/rebuild-main-from-branches/SKILL.md)."
            ),
        }
    if HARD_RESET_MAIN_RE.search(cmd) and re.search(r"\b(?:origin/)?main\b", cmd):
        return {
            "decision": "ask",
            "reason": "Confirm `git reset --hard` involving `main` — ensure a backup branch exists first.",
        }
    return {}


def _handle_post_tool_use(payload: dict[str, Any]) -> dict[str, Any]:
    tool_call = _as_dict(payload.get("toolCall"))
    tname = str(tool_call.get("name") or "").lower()
    if tname not in {"edit_file", "write_file"}:
        return {}
    args = _as_dict(tool_call.get("args"))
    raw_path = str(args.get("Path") or "")
    if not raw_path:
        return {}
    conv_id = str(payload.get("conversationId") or "default")
    artifact_dir = payload.get("artifactDirectoryPath")
    state = _load_dc_state(artifact_dir)
    raw_entry = state.get(conv_id)
    entry: dict[str, Any]
    if isinstance(raw_entry, dict):
        entry = cast(dict[str, Any], raw_entry)
    else:
        entry = {"modified": [], "updated_at": time.time()}
        state[conv_id] = entry
    raw_modified = entry.get("modified")
    modified: list[str] = (
        [str(p) for p in cast(list[Any], raw_modified)]
        if isinstance(raw_modified, list)
        else []
    )
    if raw_path not in modified:
        modified.append(raw_path)
    entry["modified"] = modified
    entry["updated_at"] = time.time()
    _save_dc_state(artifact_dir, state)
    return {}


def _handle_stop(payload: dict[str, Any]) -> dict[str, Any]:
    conv_id = str(payload.get("conversationId") or "default")
    artifact_dir = payload.get("artifactDirectoryPath")
    state = _load_dc_state(artifact_dir)
    raw_entry = state.get(conv_id)

    # Never loop when Stop hook already requested continuation
    if payload.get("continuationActive"):
        if conv_id in state:
            state[conv_id] = {"modified": [], "updated_at": time.time()}
            _save_dc_state(artifact_dir, state)
        return {}

    if not isinstance(raw_entry, dict):
        return {}
    entry = cast(dict[str, Any], raw_entry)
    raw_modified = entry.get("modified")
    modified: list[str] = (
        [str(p) for p in cast(list[Any], raw_modified)]
        if isinstance(raw_modified, list)
        else []
    )
    # Always clear modified list so next turn starts fresh
    state[conv_id] = {"modified": [], "updated_at": time.time()}
    _save_dc_state(artifact_dir, state)

    if not modified:
        return {}

    ws_root = resolve_workspace_root(payload)
    findings: list[str] = []
    for raw_p in modified:
        norm = normalize_path(raw_p)
        if not norm.lower().endswith(".html"):
            continue
        if "/.archive/" in f"/{norm.lower()}/":
            continue
        cand = Path(raw_p)
        if not cand.is_file() and ws_root:
            cand = ws_root / norm
        if not cand.is_file():
            continue
        try:
            html = cand.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        issues = audit_html_content(html)
        if issues:
            findings.append(f"{norm}: {', '.join(issues)}")

    if findings:
        summary = "; ".join(findings[:5])
        return {
            "decision": "continue",
            "reason": (
                f"Security policy check failed on modified HTML file(s): {summary}. "
                "Fix before finishing (matches apps/test/security-policy.test.js)."
            ),
        }
    return {}


def handle_dev_cycle(payload: dict[str, Any]) -> dict[str, Any]:
    if not dev_hooks_enabled():
        return {}
    event = str(payload.get("hookEventName") or "")
    if event == "PreToolUse":
        return _handle_pre_tool_use(payload)
    if event == "PostToolUse":
        return _handle_post_tool_use(payload)
    if event == "Stop":
        return _handle_stop(payload)
    return {}


def main() -> int:
    hdir: Path | None = None
    try:
        payload = read_stdin_payload()
        hdir = resolve_history_dir(payload)
        emit_json(handle_dev_cycle(payload))
    except Exception as exc:
        log_hook_error(hdir, exc, "dc_guard")
        emit_json({})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
