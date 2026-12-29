"""Transcript parsing and prompt boundary extraction for agy-history."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, cast

USER_REQUEST_RE = re.compile(
    r"<USER_REQUEST>\s*(.*)\s*</USER_REQUEST>",
    re.DOTALL,
)
WRAPPER_BLOCK_RE = re.compile(
    r"<(?:ADDITIONAL_METADATA|USER_SETTINGS_CHANGE)>.*?</(?:ADDITIONAL_METADATA|USER_SETTINGS_CHANGE)>",
    re.DOTALL,
)


def is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    steps: list[dict[str, Any]] = []
    try:
        raw = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
            if isinstance(obj, dict):
                steps.append(cast(dict[str, Any], obj))
        except ValueError:
            continue
    return steps


def load_transcript_steps(transcript_path_str: str | None) -> list[dict[str, Any]]:
    """Load transcript steps, resolving truncated fields from transcript_full.jsonl."""
    if not transcript_path_str:
        return []

    path = Path(transcript_path_str)
    full_path = path.with_name("transcript_full.jsonl")

    if path.name == "transcript_full.jsonl":
        steps = _read_jsonl(path)
        if not steps:
            steps = _read_jsonl(path.with_name("transcript.jsonl"))
        return _sort_steps(steps)

    steps = _read_jsonl(path)
    if not steps:
        full_steps = _read_jsonl(full_path)
        return _sort_steps(full_steps) if full_steps else []

    needed_indices = {
        step["step_index"]
        for step in steps
        if is_int(step.get("step_index")) and step.get("truncated_fields")
    }
    if needed_indices:
        full_steps = _read_jsonl(full_path)
        by_index = {
            s["step_index"]: s
            for s in full_steps
            if is_int(s.get("step_index")) and s["step_index"] in needed_indices
        }
        if by_index:
            steps = [
                by_index[step["step_index"]]
                if is_int(step.get("step_index"))
                and step.get("truncated_fields")
                and step["step_index"] in by_index
                else step
                for step in steps
            ]

    return _sort_steps(steps)


def _sort_steps(steps: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(
        steps,
        key=lambda s: (
            s["step_index"] if is_int(s.get("step_index")) else float("inf")
        ),
    )


def strip_prompt_wrappers(raw_content: str) -> str:
    """Extract the clean user prompt from USER_INPUT content."""
    if not raw_content:
        return ""
    match = USER_REQUEST_RE.search(raw_content)
    if match:
        return match.group(1).strip()
    cleaned = WRAPPER_BLOCK_RE.sub("", raw_content)
    return cleaned.strip()


def find_latest_prompt(
    steps: list[dict[str, Any]],
    fallback_prompt: str = "",
) -> tuple[int | None, str]:
    """Return (step_index, prompt_text) for the latest USER_INPUT step."""
    latest_step: dict[str, Any] | None = None
    for step in steps:
        if step.get("type") != "USER_INPUT":
            continue
        if is_int(step.get("step_index")) or latest_step is None or not is_int(latest_step.get("step_index")):
            latest_step = step

    if latest_step is None:
        return None, fallback_prompt.strip()

    idx = latest_step.get("step_index")
    step_idx = idx if is_int(idx) else None
    raw = latest_step.get("content")
    prompt = strip_prompt_wrappers(raw if isinstance(raw, str) else "")
    if not prompt and fallback_prompt:
        prompt = fallback_prompt.strip()
    return step_idx, prompt


def extract_turn_steps(
    steps: list[dict[str, Any]],
    prompt_step: int | None,
) -> list[dict[str, Any]]:
    """Return all steps belonging to the turn starting at *prompt_step*."""
    if prompt_step is None:
        return [s for s in steps if s.get("type") != "USER_INPUT"]

    turn_steps: list[dict[str, Any]] = []
    for step in steps:
        idx = step.get("step_index")
        if not is_int(idx):
            continue
        if idx <= prompt_step:
            continue
        if step.get("type") == "USER_INPUT":
            break
        turn_steps.append(step)
    return turn_steps
