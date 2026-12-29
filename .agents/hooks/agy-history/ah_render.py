"""Markdown rendering and optional redaction for NN-COT.md files."""

from __future__ import annotations

import json
import re
from typing import Any, cast

_SECRET_PATTERNS = [
    re.compile(r"(AIza[0-9A-Za-z\-_]{35})"),
    re.compile(r"(sk-[A-Za-z0-9\-_]{20,})"),
    re.compile(r"(gh[pousr]_[A-Za-z0-9]{20,})"),
    re.compile(r"(Bearer\s+[A-Za-z0-9\-._~+/]+=*)"),
    re.compile(
        r"((?:api[_-]?key|secret|token|password)[\"']?\s*[=:]\s*)(\"[^\"]{8,}\"|'[^']{8,}'|[^\s\"']{8,})",
        re.IGNORECASE,
    ),
]


def redact_secrets(text: str) -> str:
    """Mask common token/credential shapes when redaction is enabled."""
    result = text
    for pat in _SECRET_PATTERNS[:-1]:
        result = pat.sub("[REDACTED]", result)
    result = _SECRET_PATTERNS[-1].sub(r"\1[REDACTED]", result)
    return result


def _fenced_block(text: str, lang: str = "") -> str:
    """Wrap *text* in a Markdown code fence safely even if *text* contains backticks."""
    longest_run = 2
    for match in re.finditer(r"`+", text):
        longest_run = max(longest_run, len(match.group(0)))
    fence = "`" * (longest_run + 1)
    return f"{fence}{lang}\n{text}\n{fence}"


def _render_planner_response(step: dict[str, Any]) -> list[str]:
    parts: list[str] = []
    idx = step.get("step_index", "?")
    model = step.get("model")
    header = f"### Step {idx} — Model Response"
    if isinstance(model, str) and model:
        header += f" (`{model}`)"
    parts.append(header)

    thinking = step.get("thinking")
    if isinstance(thinking, str) and thinking.strip():
        parts.append("#### Thinking\n\n" + thinking.strip())

    tool_calls = step.get("tool_calls")
    if isinstance(tool_calls, list) and tool_calls:
        tc_lines: list[str] = []
        for raw_call in cast(list[Any], tool_calls):
            if not isinstance(raw_call, dict):
                continue
            call = cast(dict[str, Any], raw_call)
            name = call.get("name", "unknown_tool")
            args = call.get("args", {})
            try:
                args_str = json.dumps(args, indent=2, ensure_ascii=False)
            except (TypeError, ValueError):
                args_str = str(args)
            tc_lines.append(f"**Tool Call:** `{name}`\n\n{_fenced_block(args_str, 'json')}")
        if tc_lines:
            parts.append("\n\n".join(tc_lines))

    content = step.get("content")
    if isinstance(content, str) and content.strip():
        parts.append("#### Response\n\n" + content.strip())

    error = step.get("error")
    if isinstance(error, str) and error.strip():
        parts.append(f"> **Error:** {error.strip()}")
    elif error is not None and not isinstance(error, str):
        try:
            err_str = json.dumps(error, ensure_ascii=False)
        except (TypeError, ValueError):
            err_str = str(error)
        if err_str.strip():
            parts.append(f"> **Error:** {err_str.strip()}")

    if len(parts) == 1:
        status = step.get("status", "")
        parts.append(f"_Status: {status}_" if status else "_Empty planner step_")

    return ["\n\n".join(parts)]


def _render_step(step: dict[str, Any]) -> list[str]:
    step_type = step.get("type", "UNKNOWN")
    idx = step.get("step_index", "?")

    if step_type == "PLANNER_RESPONSE":
        return _render_planner_response(step)

    if step_type == "ERROR_MESSAGE":
        err = step.get("error") or step.get("content") or "Unknown error"
        lines = [f"> {line}" for line in str(err).strip().splitlines()]
        return [f"### Step {idx} — System Error\n\n" + "\n".join(lines)]

    content = step.get("content")
    if step_type == "GENERIC":
        body = str(content).strip() if content is not None else ""
        if not body:
            return []
        return [f"### Step {idx} — Tool / Step Output\n\n{_fenced_block(body)}"]

    body = str(content).strip() if content is not None else ""
    if body:
        return [f"### Step {idx} — {step_type}\n\n{_fenced_block(body)}"]
    return [f"### Step {idx} — {step_type}"]


def render_cot_markdown(
    prompt: str,
    turn_steps: list[dict[str, Any]],
    *,
    redact: bool = False,
) -> str:
    """Render the complete NN-COT.md document."""
    prompt_text = prompt.strip() if prompt and prompt.strip() else "_No prompt text available._"

    rendered_sections: list[str] = []
    for step in turn_steps:
        rendered_sections.extend(_render_step(step))

    if rendered_sections:
        cot_text = "\n\n".join(rendered_sections)
    else:
        cot_text = "_No chain-of-thought steps recorded yet._"

    if redact:
        prompt_text = redact_secrets(prompt_text)
        cot_text = redact_secrets(cot_text)

    return (
        "#Prompt\n"
        "---\n"
        f"{prompt_text}\n"
        "---\n"
        "#Chain-of-thought\n"
        "---\n"
        f"{cot_text}\n"
        "---\n"
    )
