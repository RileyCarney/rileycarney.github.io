#!/usr/bin/env python3
"""PreInvocation turn-start recall and anti-loop nudge hook.

Behavior:
- AGY_HISTORY_OPT=0 -> immediately emits {}.
- invocationNum == 0:
    * Resets per-turn read cache & failure counters in scratch/.cot_guard_state.json
    * Matches lastUserInput against <history_dir>/.index.jsonl
    * Injects top 3 matching prior turns (<= 1500 bytes) via injectSteps
- invocationNum >= 10:
    * Debounced once per bucket (10, 18) per conversation/turn
    * Injects a single concise execution nudge
- All other invocations:
    * Fast-path {}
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

from ah_index import cot_sort_key, load_index
from ah_state import (
    as_str_list,
    emit_json,
    get_conv_guard_state,
    load_guard_state,
    log_hook_error,
    normalize_path,
    opt_enabled,
    read_stdin_payload,
    reset_conv_turn_state,
    resolve_history_dir,
    save_guard_state,
)

MAX_RECALL_BYTES = 1500
THRESHOLD_BUCKETS = (18, 10)  # checked descending
STOPWORDS = frozenset({
    "the", "and", "for", "with", "this", "that", "from", "have", "what", "when",
    "where", "how", "make", "need", "into", "over", "also", "then", "than", "your",
    "file", "files", "code", "fix", "add", "update", "change", "please", "look",
    "under", "only", "here", "there", "some", "more", "like", "just", "should",
    "would", "could", "will", "about", "after", "before", "does", "done",
})
TOKEN_RE = re.compile(r"[a-z0-9][a-z0-9._/-]{1,}")


def _tokenize(text: str) -> tuple[set[str], set[str]]:
    """Return (keywords, path_or_slug_tokens)."""
    norm = normalize_path(text).lower()
    raw_tokens = TOKEN_RE.findall(norm)
    keywords: set[str] = set()
    paths: set[str] = set()
    for tok in raw_tokens:
        tok = tok.strip(".,:;()[]{}'\"")
        if len(tok) < 3 or tok in STOPWORDS:
            continue
        if "/" in tok or tok.endswith((".js", ".css", ".html", ".json", ".md", ".py", ".svg", ".xml", ".txt")):
            paths.add(tok)
            for seg in tok.split("/"):
                if len(seg) >= 3 and seg not in STOPWORDS:
                    keywords.add(seg)
        else:
            keywords.add(tok)
    return keywords, paths


def _score_record(rec: dict[str, Any], keywords: set[str], paths: set[str], rank_idx: int, total: int) -> float:
    rec_files = [f.lower() for f in as_str_list(rec.get("files"))]
    rec_files_joined = " ".join(rec_files)
    rec_prompt = (rec.get("prompt") or "").lower()
    rec_outcome = (rec.get("outcome") or "").lower()

    score = 0.0
    for pt in paths:
        if any(pt in rf or rf.endswith(pt) for rf in rec_files):
            score += 3.0
        elif pt in rec_prompt:
            score += 2.0

    for kw in keywords:
        if kw in rec_files_joined:
            score += 3.0
        elif kw in rec_prompt:
            score += 1.0
        elif kw in rec_outcome:
            score += 0.5

    if score <= 0:
        return 0.0

    # Mild recency boost [0.0 .. 0.5]
    recency = (rank_idx / max(total - 1, 1)) * 0.5 if total > 1 else 0.0
    return score + recency


def _format_recall(matches: list[dict[str, Any]]) -> str:
    lines = ["Prior agy-history matches (skip rediscovery):"]
    for rec in matches:
        files = ", ".join(as_str_list(rec.get("files"))[:4]) or "none"
        prompt = (rec.get("prompt") or "")[:90]
        outcome = (rec.get("outcome") or "")[:110]
        errs = as_str_list(rec.get("errors"))
        tail = f" | err: {errs[0][:70]}" if errs else (f" | out: {outcome}" if outcome else "")
        lines.append(f"- {rec['file']}: \"{prompt}\" -> [{files}]{tail}")
    text = "\n".join(lines)
    encoded = text.encode("utf-8")
    if len(encoded) > MAX_RECALL_BYTES:
        text = encoded[: MAX_RECALL_BYTES - 1].decode("utf-8", errors="ignore").rstrip() + "…"
    return text


def handle_pre_invocation(payload: dict[str, Any], cli_dir: str | None = None) -> dict[str, Any]:
    if not opt_enabled():
        return {}

    inv_num = int(payload.get("invocationNum", 0) or 0)
    conv_id = str(payload.get("conversationId") or "default")
    artifact_dir = payload.get("artifactDirectoryPath")

    # Fast-path for normal mid-turn invocations
    if 0 < inv_num < 10:
        return {}

    if inv_num == 0:
        state = load_guard_state(artifact_dir)
        reset_conv_turn_state(state, conv_id)
        save_guard_state(artifact_dir, state)

        user_input = str(payload.get("lastUserInput") or "")
        keywords, paths = _tokenize(user_input)
        if not keywords and not paths:
            return {}

        hdir = resolve_history_dir(payload, cli_dir=cli_dir)
        records_map = load_index(hdir / ".index.jsonl")
        if not records_map:
            return {}

        keys = sorted(records_map.keys(), key=cot_sort_key)
        total = len(keys)
        scored: list[tuple[float, dict[str, Any]]] = []
        for idx, k in enumerate(keys):
            rec = records_map[k]
            sc = _score_record(rec, keywords, paths, idx, total)
            if sc > 0:
                scored.append((sc, rec))

        if not scored:
            return {}

        scored.sort(key=lambda item: item[0], reverse=True)
        top_matches = [item[1] for item in scored[:3]]
        return {
            "injectSteps": [
                {
                    "systemMessage": {
                        "systemMessage": _format_recall(top_matches),
                    }
                }
            ]
        }

    # inv_num >= 10: debounced anti-loop nudge
    state = load_guard_state(artifact_dir)
    entry = get_conv_guard_state(state, conv_id)
    nudged = set(entry.get("nudged_buckets") or [])

    for bucket in THRESHOLD_BUCKETS:
        if inv_num >= bucket:
            if bucket in nudged:
                return {}
            # Record bucket (and lower buckets so 18 doesn't later re-trigger 10)
            for b in THRESHOLD_BUCKETS:
                if b <= bucket:
                    nudged.add(b)
            entry["nudged_buckets"] = sorted(nudged)
            entry["updated_at"] = time.time()
            save_guard_state(artifact_dir, state)
            return {
                "injectSteps": [
                    {
                        "systemMessage": {
                            "systemMessage": (
                                f"Turn has reached {inv_num} model invocations. "
                                "Stop re-reading files already in context, batch remaining edits/checks, "
                                "and finalize concisely."
                            ),
                        }
                    }
                ]
            }

    return {}


def main() -> int:
    hdir: Path | None = None
    try:
        payload = read_stdin_payload()
        hdir = resolve_history_dir(payload)
        emit_json(handle_pre_invocation(payload))
    except Exception as exc:
        log_hook_error(hdir, exc, "ah_recall")
        emit_json({})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
