"""Antigravity CLI lifecycle hook entry point for agy-history."""

from __future__ import annotations

import json
import os
import sys
import traceback
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, cast

_SCRIPT_DIR = str(Path(__file__).resolve().parent)
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)

from ah_render import render_cot_markdown  # noqa: E402
from ah_setup import HISTORY_DIR_NAME, ensure_setup, workspace_root  # noqa: E402
from ah_state import (  # noqa: E402
    HistoryLock,
    atomic_write_text,
    load_state,
    next_cot_filename,
    save_state,
)
from ah_transcript import (  # noqa: E402
    extract_turn_steps,
    find_latest_prompt,
    is_int,
    load_transcript_steps,
)

ERROR_LOG_NAME = ".hook-errors.log"


def _log_error(history_dir: Path | None, exc: BaseException) -> None:
    if history_dir is None:
        return
    try:
        history_dir.mkdir(parents=True, exist_ok=True)
        log_path = history_dir / ERROR_LOG_NAME
        stamp = datetime.now(timezone.utc).isoformat()
        tb = traceback.format_exc()
        with log_path.open("a", encoding="utf-8") as handle:
            handle.write(f"[{stamp}] {exc}\n{tb}\n")
    except OSError:
        pass


def _is_redact_enabled(state: dict[str, Any], cli_redact: bool) -> bool:
    if cli_redact or bool(state.get("redact")):
        return True
    env_val = os.environ.get("AGY_HISTORY_REDACT", "")
    return env_val.strip().lower() in {"1", "true", "yes", "on"}


def _sync_cot_entry(
    payload: dict[str, Any],
    history_dir: Path,
    *,
    cli_redact: bool,
) -> None:
    transcript_path = payload.get("transcriptPath")
    last_user_input = payload.get("lastUserInput")
    fallback_prompt = last_user_input if isinstance(last_user_input, str) else ""

    steps = load_transcript_steps(transcript_path if isinstance(transcript_path, str) else None)
    prompt_step, prompt_text = find_latest_prompt(steps, fallback_prompt=fallback_prompt)

    conv_id = payload.get("conversationId")
    conv_key = conv_id if isinstance(conv_id, str) and conv_id else "default"
    invocation_num = payload.get("invocationNum")

    with HistoryLock(history_dir):
        state = load_state(history_dir)
        conversations_raw = state.get("conversations")
        conversations: dict[str, Any] = (
            cast(dict[str, Any], conversations_raw)
            if isinstance(conversations_raw, dict)
            else {}
        )
        state["conversations"] = conversations
        conv_raw = conversations.get(conv_key)
        conv: dict[str, Any] = (
            cast(dict[str, Any], conv_raw)
            if isinstance(conv_raw, dict)
            else {}
        )

        existing_file = conv.get("file")
        file_exists = (
            isinstance(existing_file, str)
            and bool(existing_file)
            and (history_dir / existing_file).is_file()
        )

        is_new_prompt = False
        prev_step = conv.get("lastPromptStep")
        if not file_exists:
            is_new_prompt = True
        elif prompt_step is not None and prev_step is not None:
            if prev_step != prompt_step:
                is_new_prompt = True
        else:
            prev_inv = conv.get("lastInvocationNum")
            if (
                is_int(invocation_num)
                and is_int(prev_inv)
                and invocation_num < prev_inv
            ):
                is_new_prompt = True
            elif (
                prompt_text
                and conv.get("promptText")
                and conv.get("promptText") != prompt_text
            ):
                is_new_prompt = True

        if is_new_prompt or not isinstance(existing_file, str) or not existing_file:
            filename = next_cot_filename(history_dir)
            conv = {
                "file": filename,
                "lastPromptStep": prompt_step,
                "promptText": prompt_text,
            }
        else:
            filename = existing_file
            if conv.get("lastPromptStep") is None and prompt_step is not None:
                conv["lastPromptStep"] = prompt_step
            if prompt_text:
                conv["promptText"] = prompt_text

        if is_int(invocation_num):
            conv["lastInvocationNum"] = invocation_num

        conversations[conv_key] = conv
        save_state(history_dir, state)

        effective_prompt_step_raw = conv.get("lastPromptStep")
        effective_prompt_step = (
            effective_prompt_step_raw
            if is_int(effective_prompt_step_raw)
            else None
        )
        effective_prompt_raw = conv.get("promptText")
        effective_prompt = (
            effective_prompt_raw
            if isinstance(effective_prompt_raw, str) and effective_prompt_raw
            else prompt_text
        )
        turn_steps = extract_turn_steps(steps, effective_prompt_step)
        rendered = render_cot_markdown(
            effective_prompt,
            turn_steps,
            redact=_is_redact_enabled(state, cli_redact),
        )
        atomic_write_text(history_dir / filename, rendered)


def process_payload(payload: dict[str, Any], *, cli_redact: bool = False) -> None:
    """Handle one parsed hook event payload."""
    root = workspace_root(payload)
    if root is None:
        return

    history_dir = root / HISTORY_DIR_NAME
    try:
        history_dir = ensure_setup(root)
        event = payload.get("hookEventName")
        if event == "SessionStart":
            return
        if event in {"PreInvocation", "PostInvocation", "Stop"}:
            _sync_cot_entry(payload, history_dir, cli_redact=cli_redact)
    except Exception as exc:
        _log_error(history_dir, exc)


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    cli_redact = "--redact" in args
    try:
        raw = sys.stdin.read()
        if raw.strip():
            payload = json.loads(raw)
            if isinstance(payload, dict):
                process_payload(cast(dict[str, Any], payload), cli_redact=cli_redact)
    except Exception:
        pass

    sys.stdout.write("{}\n")
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
