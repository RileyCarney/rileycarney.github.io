#!/usr/bin/env python3
"""Shared utilities for agy-history CoT-reduction hooks.

Stdlib only. Safe for Windows and POSIX. Provides:
- Path normalization (mixed separators, repo root stripping, drive casing)
- History directory resolution
- Kill-switch checking (AGY_HISTORY_OPT)
- Stale-lock-recovering HistoryLock
- Atomic JSON / text writes
- Guard state persistence under artifactDirectoryPath/scratch/
- Strict JSON stdout emission and error logging
"""

from __future__ import annotations

import json
import os
import re
import sys
import tempfile
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, cast

REPO_MARKER_RE = re.compile(r"rileycarney\.github\.io/(.+)$", re.IGNORECASE)
COT_FILE_RE = re.compile(r"^(\d+)-COT\.md$")
STATE_FILE_NAME = ".state.json"
LOCK_FILE_NAME = ".lock"
DRIVE_RE = re.compile(r"^([a-zA-Z]):/")
LARGE_HOTSPOT_FILES = frozenset({
    "apps/apps.js",
    "apps/rc-travel/index.html",
    "apps/apps.css",
    "apps/index.html",
})


def as_dict(value: Any) -> dict[str, Any]:
    return cast(dict[str, Any], value) if isinstance(value, dict) else {}


def as_str_list(value: Any) -> list[str]:
    return [str(item) for item in cast(list[Any], value)] if isinstance(value, list) else []


def opt_enabled() -> bool:
    """Return False when AGY_HISTORY_OPT is explicitly disabled."""
    val = os.environ.get("AGY_HISTORY_OPT", "1").strip().lower()
    return val not in {"0", "false", "off", "no"}


def normalize_path(raw: str | None) -> str:
    """Normalize Windows/POSIX paths and strip repo root prefix when present."""
    if not raw:
        return ""
    p = str(raw).strip().strip('"').strip("'")
    # Handle double-escaped JSON backslashes that leak into raw text
    while "\\\\" in p:
        p = p.replace("\\\\", "/")
    p = p.replace("\\", "/")
    # Collapse duplicate slashes (except file:// prefix if any)
    p = re.sub(r"^file:///+", "", p, flags=re.IGNORECASE)
    p = re.sub(r"/{2,}", "/", p)
    # Strip leading ./
    while p.startswith("./"):
        p = p[2:]
    m = REPO_MARKER_RE.search(p)
    if m:
        p = m.group(1)
    # Normalize Windows drive letter casing if still absolute
    dm = DRIVE_RE.match(p)
    if dm:
        p = dm.group(1).lower() + p[1:]
    return p


def _has_cot_files(directory: Path) -> bool:
    try:
        if not directory.is_dir():
            return False
        with os.scandir(directory) as it:
            for entry in it:
                if entry.is_file() and COT_FILE_RE.match(entry.name):
                    return True
    except OSError:
        return False
    return False


def resolve_history_dir(payload: dict[str, Any] | None = None, cli_dir: str | None = None) -> Path:
    """Resolve the agy-history directory across full-repo and archive-only layouts."""
    if cli_dir:
        return Path(cli_dir).resolve()

    candidates: list[Path] = []
    if payload:
        raw_ws = payload.get("workspacePaths")
        ws_paths: list[Any] = cast(list[Any], raw_ws) if isinstance(raw_ws, list) else []
        for ws in ws_paths:
            if isinstance(ws, (str, Path)) and ws:
                wp = Path(ws)
                candidates.append(wp / "agy-history")
                candidates.append(wp)
        cwd = payload.get("cwd")
        if cwd:
            cp = Path(cwd)
            candidates.append(cp / "agy-history")
            candidates.append(cp)

    env_cwd = Path.cwd()
    candidates.extend([env_cwd / "agy-history", env_cwd, env_cwd.parent / "agy-history", env_cwd.parent])

    for cand in candidates:
        if _has_cot_files(cand):
            return cand.resolve()

    for cand in candidates:
        if cand.name == "agy-history" and cand.is_dir():
            return cand.resolve()

    return (Path(cli_dir) if cli_dir else env_cwd).resolve()


def resolve_workspace_root(payload: dict[str, Any] | None = None, history_dir: Path | None = None) -> Path | None:
    """Best-effort workspace root (directory containing apps/ if checked out)."""
    if payload:
        raw_ws = payload.get("workspacePaths")
        ws_paths: list[Any] = cast(list[Any], raw_ws) if isinstance(raw_ws, list) else []
        for ws in ws_paths:
            if isinstance(ws, (str, Path)) and ws:
                p = Path(ws)
                if p.is_dir():
                    return p
        cwd = payload.get("cwd")
        if cwd and Path(cwd).is_dir():
            return Path(cwd)
    if history_dir:
        if (history_dir / "apps").is_dir():
            return history_dir
        if (history_dir.parent / "apps").is_dir():
            return history_dir.parent
    return None


class HistoryLock:
    """Exclusive file lock with automatic stale-lock reclamation."""

    def __init__(self, directory: Path, timeout: float = 5.0, stale_after: float = 15.0) -> None:
        self.directory = Path(directory)
        self.lock_path = self.directory / LOCK_FILE_NAME
        self.timeout = timeout
        self.stale_after = stale_after
        self._acquired = False

    def _try_reclaim_stale(self) -> bool:
        try:
            st = self.lock_path.stat()
            age = time.time() - st.st_mtime
            if age >= self.stale_after:
                self.lock_path.unlink(missing_ok=True)
                return True
        except OSError:
            return True
        return False

    def __enter__(self) -> "HistoryLock":
        self.directory.mkdir(parents=True, exist_ok=True)
        deadline = time.monotonic() + self.timeout
        while True:
            try:
                fd = os.open(str(self.lock_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                try:
                    info = f"{os.getpid()} {time.time():.3f}\n".encode("ascii", errors="ignore")
                    os.write(fd, info)
                finally:
                    os.close(fd)
                self._acquired = True
                return self
            except (FileExistsError, PermissionError):
                if self._try_reclaim_stale():
                    continue
                if time.monotonic() >= deadline:
                    raise TimeoutError(f"Timed out waiting for lock {self.lock_path}")
                time.sleep(0.05)

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if self._acquired:
            try:
                self.lock_path.unlink(missing_ok=True)
            except OSError:
                pass
            self._acquired = False


def atomic_write_text(path: Path, text: str, newline: str = "\n") -> None:
    """Atomically write UTF-8 text via temp file + os.replace."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline=newline) as fh:
            fh.write(text)
        for attempt in range(5):
            try:
                os.replace(tmp_name, path)
                break
            except PermissionError:
                if attempt == 4:
                    raise
                time.sleep(0.01)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def load_state(history_dir: Path) -> dict[str, Any]:
    """Load .state.json from *history_dir*, returning an empty structure if invalid."""
    state_path = history_dir / STATE_FILE_NAME
    if not state_path.is_file():
        return {"conversations": {}}
    try:
        raw_data = json.loads(state_path.read_text(encoding="utf-8"))
        if isinstance(raw_data, dict):
            data = cast(dict[str, Any], raw_data)
            if not isinstance(data.get("conversations"), dict):
                data["conversations"] = {}
            return data
    except (OSError, ValueError):
        pass
    return {"conversations": {}}


def save_state(history_dir: Path, state: dict[str, Any]) -> None:
    """Persist *state* atomically to .state.json."""
    state_path = history_dir / STATE_FILE_NAME
    atomic_write_text(state_path, json.dumps(state, indent=2) + "\n")


def next_cot_filename(history_dir: Path) -> str:
    """Return the next sequential NN-COT.md filename based on directory contents."""
    max_num = 0
    if history_dir.is_dir():
        for entry in history_dir.iterdir():
            if not entry.is_file():
                continue
            match = COT_FILE_RE.match(entry.name)
            if match:
                num = int(match.group(1))
                if num > max_num:
                    max_num = num
    return f"{max_num + 1:02d}-COT.md"


def atomic_write_json(path: Path, data: Any, indent: int | None = None) -> None:
    """Atomically write JSON to path."""
    text = json.dumps(data, ensure_ascii=False, indent=indent) + "\n"
    atomic_write_text(path, text)


def load_json_file(path: Path, default: Any = None) -> Any:
    """Load JSON file safely, returning default on missing or corrupt file."""
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return default


def _guard_state_path(artifact_dir: str | Path | None) -> Path | None:
    if not artifact_dir:
        return None
    p = Path(artifact_dir) / "scratch" / ".cot_guard_state.json"
    return p


def load_guard_state(artifact_dir: str | Path | None) -> dict[str, Any]:
    path = _guard_state_path(artifact_dir)
    if path is None:
        return {}
    data = load_json_file(path, default={})
    return as_dict(data)


def save_guard_state(artifact_dir: str | Path | None, state: dict[str, Any]) -> None:
    path = _guard_state_path(artifact_dir)
    if path is None:
        return
    try:
        atomic_write_json(path, state)
    except OSError:
        pass


def get_conv_guard_state(state: dict[str, Any], conv_id: str) -> dict[str, Any]:
    raw_entry = state.get(conv_id)
    entry: dict[str, Any]
    if isinstance(raw_entry, dict):
        entry = cast(dict[str, Any], raw_entry)
    else:
        entry = {}
        state[conv_id] = entry
    entry.setdefault("reads", {})
    entry.setdefault("cmd_failures", {})
    entry.setdefault("nudged_buckets", [])
    return entry


def _entry_updated_at(kv: tuple[str, Any]) -> float:
    val = kv[1]
    if isinstance(val, dict):
        ts = cast(dict[str, Any], val).get("updated_at", 0)
        if isinstance(ts, (int, float)):
            return float(ts)
    return 0.0


def reset_conv_turn_state(state: dict[str, Any], conv_id: str) -> dict[str, Any]:
    entry: dict[str, Any] = {
        "reads": {},
        "cmd_failures": {},
        "nudged_buckets": [],
        "updated_at": time.time(),
    }
    state[conv_id] = entry
    # Keep state file compact by retaining at most 40 recent conversations
    if len(state) > 40:
        ordered = sorted(
            state.items(),
            key=_entry_updated_at,
            reverse=True,
        )
        state.clear()
        state.update(ordered[:40])
    return entry


def read_stdin_payload() -> dict[str, Any]:
    """Read JSON hook payload from stdin safely."""
    try:
        raw = sys.stdin.read()
        if not raw or not raw.strip():
            return {}
        data = json.loads(raw)
        return as_dict(data)
    except Exception:
        return {}


def emit_json(obj: dict[str, Any]) -> None:
    """Emit compact JSON object on stdout and flush."""
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def log_hook_error(history_dir: Path | None, exc: BaseException, context: str = "") -> None:
    """Append error trace to .hook-errors.log without crashing."""
    try:
        target_dir = history_dir if history_dir and history_dir.is_dir() else Path.cwd()
        log_path = target_dir / ".hook-errors.log"
        ts = datetime.now(timezone.utc).isoformat()
        tb = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
        header = f"[{ts}] {context + ': ' if context else ''}{exc}\n"
        with open(log_path, "a", encoding="utf-8") as fh:
            fh.write(header + tb + "\n")
    except Exception:
        pass
