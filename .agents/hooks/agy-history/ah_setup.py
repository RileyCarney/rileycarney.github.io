"""First-run setup and workspace verification for agy-history."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from ah_state import STATE_FILE_NAME, HistoryLock, atomic_write_text, load_state

HISTORY_DIR_NAME = "agy-history"
GITIGNORE_RULE = "**/agy-history/**"
SETUP_VERSION = 1


def workspace_root(payload: dict[str, Any]) -> Path | None:
    """Return the workspace root directory from a hook stdin payload."""
    paths = payload.get("workspacePaths")
    candidate = None
    if isinstance(paths, list) and paths and isinstance(paths[0], str) and paths[0].strip():
        candidate = paths[0].strip()
    elif isinstance(payload.get("cwd"), str) and payload["cwd"].strip():
        candidate = payload["cwd"].strip()

    if not candidate:
        return None

    root = Path(candidate)
    if not root.exists() or not root.is_dir():
        return None
    return root


def _raw_has_gitignore_rule(raw: str) -> bool:
    return any(line.strip() == GITIGNORE_RULE for line in raw.splitlines())


def _has_gitignore_rule(gitignore_path: Path) -> bool:
    if not gitignore_path.is_file():
        return False
    raw = gitignore_path.read_bytes().decode("utf-8", errors="replace")
    return _raw_has_gitignore_rule(raw)


def _ensure_gitignore_rule(gitignore_path: Path) -> None:
    if not gitignore_path.exists():
        atomic_write_text(gitignore_path, f"{GITIGNORE_RULE}\n", newline="")
        return

    raw = gitignore_path.read_bytes().decode("utf-8", errors="replace")
    if _raw_has_gitignore_rule(raw):
        return

    newline = "\r\n" if "\r\n" in raw else "\n"
    if raw and not raw.endswith(("\n", "\r")):
        raw += newline
    updated = f"{raw}{GITIGNORE_RULE}{newline}"
    atomic_write_text(gitignore_path, updated, newline="")


def ensure_setup(root: Path) -> Path:
    """Verify or initialize agy-history/ and .gitignore in *root*."""
    history_dir = root / HISTORY_DIR_NAME
    gitignore_path = root / ".gitignore"
    state_path = history_dir / STATE_FILE_NAME

    if state_path.is_file() and _has_gitignore_rule(gitignore_path):
        state = load_state(history_dir)
        if state.get("setupVersion") == SETUP_VERSION:
            return history_dir

    history_dir.mkdir(parents=True, exist_ok=True)
    with HistoryLock(history_dir):
        _ensure_gitignore_rule(gitignore_path)

        existing = load_state(history_dir)
        if existing.get("setupVersion") != SETUP_VERSION:
            conversations = existing.get("conversations")
            if not isinstance(conversations, dict):
                conversations = {}
            existing["setupVersion"] = SETUP_VERSION
            existing["setupAt"] = datetime.now(timezone.utc).isoformat()
            existing["conversations"] = conversations
            atomic_write_text(state_path, json.dumps(existing, indent=2) + "\n")

    return history_dir
