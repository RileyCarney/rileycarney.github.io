#!/usr/bin/env python3
"""Incremental indexer for agy-history NN-COT.md files.

Produces <history_dir>/.index.jsonl with one compact JSON object per turn:
{
  "file": "550-COT.md",
  "mtime": 1766455555.0,
  "size": 12345,
  "prompt": "first 180 chars",
  "files": ["apps/apps.js", ...],
  "tools": {"read_file": 4, ...},
  "invocations": 6,
  "thinking_blocks": 2,
  "errors": ["..."],
  "outcome": "first 220 chars"
}

Usage:
  CLI backfill:  py -3 ah_index.py --backfill --history-dir <dir>
  CLI single:    py -3 ah_index.py --file 552-COT.md --history-dir <dir>
  Hook (Stop):   reads stdin JSON, indexes current conversation's COT file,
                 rebuilds .digest.md, emits {}.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from ah_state import (
    COT_FILE_RE,
    HistoryLock,
    as_dict,
    atomic_write_text,
    emit_json,
    load_json_file,
    log_hook_error,
    normalize_path,
    read_stdin_payload,
    resolve_history_dir,
)

PROMPT_RE = re.compile(r"#Prompt\s*\r?\n---\s*\r?\n(.*?)\r?\n---", re.DOTALL)
MODEL_STEP_RE = re.compile(r"^### Step\s+\d+\s+—\s+Model Response(?:\s+\(`([^`]+)`\))?", re.MULTILINE)
TOOL_CALL_RE = re.compile(r"\*\*Tool Call:\*\*\s*`([^`]+)`")
THINKING_RE = re.compile(r"^#### Thinking\b", re.MULTILINE)
PATH_ARG_RE = re.compile(r'"Path"\s*:\s*"((?:[^"\\]|\\.)*)"')
FILE_PATH_TOOLS = frozenset({"read_file", "edit_file", "write_file", "view_file"})
ERROR_LINE_RE = re.compile(
    r"(?:exit(?:ed with)? (?:code|status)\s+[1-9]\d*|Traceback \(most recent call last\)|AssertionError\b|ParserError\b|SyntaxError\b|TypeError\b|ReferenceError\b|TimeoutError\b|Error:\s+\S+)",
    re.IGNORECASE,
)


def _collapse_ws(text: str, max_len: int) -> str:
    collapsed = re.sub(r"\s+", " ", text).strip()
    if len(collapsed) <= max_len:
        return collapsed
    return collapsed[: max_len - 1].rstrip() + "…"


def cot_sort_key(filename: str) -> tuple[int, str]:
    m = COT_FILE_RE.match(filename)
    return (int(m.group(1)), filename) if m else (10**9, filename)


_cot_sort_key = cot_sort_key


def parse_cot_file(path: Path) -> dict[str, Any]:
    """Parse a single NN-COT.md file into a compact index record."""
    st = path.stat()
    text = path.read_text(encoding="utf-8", errors="replace")

    pm = PROMPT_RE.search(text)
    prompt = _collapse_ws(pm.group(1), 180) if pm else ""

    model_steps = list(MODEL_STEP_RE.finditer(text))
    invocations = len(model_steps)
    thinking_blocks = len(THINKING_RE.findall(text))

    tools: Counter[str] = Counter()
    touched_files: set[str] = set()
    tool_matches = list(TOOL_CALL_RE.finditer(text))
    for i, m in enumerate(tool_matches):
        tname = m.group(1).strip()
        if not tname or tname == "{name}":
            continue
        tools[tname] += 1
        if tname in FILE_PATH_TOOLS:
            end = tool_matches[i + 1].start() if i + 1 < len(tool_matches) else len(text)
            chunk = text[m.end() : min(m.end() + 1800, end)]
            pm2 = PATH_ARG_RE.search(chunk)
            if pm2:
                raw_p = pm2.group(1)
                try:
                    raw_p = json.loads(f'"{raw_p}"')
                except ValueError:
                    pass
                norm = normalize_path(raw_p)
                if norm:
                    touched_files.add(norm)

    # Extract up to 3 compact error snippets
    errors: list[str] = []
    seen_err: set[str] = set()
    for em in ERROR_LINE_RE.finditer(text):
        line_start = text.rfind("\n", 0, em.start()) + 1
        line_end = text.find("\n", em.end())
        if line_end == -1:
            line_end = len(text)
        snippet = _collapse_ws(text[line_start:line_end], 140)
        key = snippet.lower()[:80]
        if snippet and key not in seen_err:
            seen_err.add(key)
            errors.append(snippet)
            if len(errors) >= 3:
                break

    # Extract final non-tool model response text as outcome
    outcome = ""
    if model_steps:
        last_chunk = text[model_steps[-1].end() :]
        # Strip trailing separator lines
        cleaned = re.sub(r"\r?\n---\s*$", "", last_chunk).strip()
        # Drop #### Thinking block if present
        cleaned = re.sub(r"#### Thinking\b.*?(?=(\*\*Tool Call:\*\*|\n### |\Z))", "", cleaned, flags=re.DOTALL).strip()
        # Drop **Tool Call:** blocks
        cleaned = re.sub(r"\*\*Tool Call:\*\*.*?(?=\n\n[^`*]|\Z)", "", cleaned, flags=re.DOTALL).strip()
        # Strip stray response header labels
        cleaned = re.sub(r"^\*\*Response\*\*:?\s*", "", cleaned).strip()
        if cleaned and not cleaned.startswith("```json"):
            outcome = _collapse_ws(cleaned, 220)

    return {
        "file": path.name,
        "mtime": round(st.st_mtime, 3),
        "size": st.st_size,
        "prompt": prompt,
        "files": sorted(touched_files)[:25],
        "tools": dict(sorted(tools.items())),
        "invocations": invocations,
        "thinking_blocks": thinking_blocks,
        "errors": errors,
        "outcome": outcome,
    }


def load_index(index_path: Path) -> dict[str, dict[str, Any]]:
    records: dict[str, dict[str, Any]] = {}
    if not index_path.is_file():
        return records
    try:
        with open(index_path, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    rec = json.loads(line)
                    fn = rec.get("file")
                    if isinstance(fn, str):
                        records[fn] = rec
                except ValueError:
                    continue
    except OSError:
        return records
    return records


def write_index(index_path: Path, records: dict[str, dict[str, Any]]) -> None:
    lines = [
        json.dumps(records[k], ensure_ascii=False, separators=(",", ":"))
        for k in sorted(records.keys(), key=cot_sort_key)
    ]
    atomic_write_text(index_path, "\n".join(lines) + ("\n" if lines else ""))


def backfill_index(history_dir: Path, force: bool = False) -> int:
    """Index all *-COT.md files in history_dir. Returns total indexed records."""
    index_path = history_dir / ".index.jsonl"
    cot_files = sorted(
        (p for p in history_dir.iterdir() if p.is_file() and COT_FILE_RE.match(p.name)),
        key=lambda p: cot_sort_key(p.name),
    )
    with HistoryLock(history_dir):
        existing = {} if force else load_index(index_path)
        updated = False
        valid_names: set[str] = set()
        for cot_path in cot_files:
            valid_names.add(cot_path.name)
            st = cot_path.stat()
            prev = existing.get(cot_path.name)
            if not force and prev and abs(prev.get("mtime", -1) - round(st.st_mtime, 3)) < 0.01 and prev.get("size") == st.st_size:
                continue
            existing[cot_path.name] = parse_cot_file(cot_path)
            updated = True
        # Prune deleted files
        for stale in list(existing.keys()):
            if stale not in valid_names:
                del existing[stale]
                updated = True
        if updated or not index_path.is_file():
            write_index(index_path, existing)
        return len(existing)


def index_single_file(history_dir: Path, filename: str) -> dict[str, Any] | None:
    """Incrementally update a single NN-COT.md entry in .index.jsonl."""
    cot_path = history_dir / filename
    if not cot_path.is_file():
        return None
    index_path = history_dir / ".index.jsonl"
    with HistoryLock(history_dir):
        records = load_index(index_path)
        rec = parse_cot_file(cot_path)
        records[filename] = rec
        write_index(index_path, records)
        return rec


def index_for_conversation(history_dir: Path, conv_id: str | None) -> str | None:
    """Locate and index the COT file associated with conv_id (or newest COT file)."""
    state_path = history_dir / ".state.json"
    state = as_dict(load_json_file(state_path, default={}))
    filename: str | None = None
    if conv_id:
        convs = as_dict(state.get("conversations"))
        conv_entry = as_dict(convs.get(conv_id))
        raw_file = conv_entry.get("file")
        if isinstance(raw_file, str) and raw_file:
            filename = raw_file

    if not filename:
        cot_files = sorted(
            (p.name for p in history_dir.iterdir() if p.is_file() and COT_FILE_RE.match(p.name)),
            key=cot_sort_key,
        )
        if cot_files:
            filename = cot_files[-1]

    if filename and (history_dir / filename).is_file():
        index_single_file(history_dir, filename)
        return filename
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Incremental indexer for agy-history NN-COT.md files.")
    parser.add_argument("--backfill", action="store_true", help="Index all NN-COT.md files.")
    parser.add_argument("--force", action="store_true", help="Re-parse all files even if mtime/size match.")
    parser.add_argument("--file", dest="single_file", help="Index a single NN-COT.md file.")
    parser.add_argument("--history-dir", dest="history_dir", help="Explicit agy-history directory.")
    args = parser.parse_args()

    if args.backfill or args.single_file:
        hdir = resolve_history_dir(cli_dir=args.history_dir)
        if args.backfill:
            count = backfill_index(hdir, force=args.force)
            print(f"Indexed {count} COT files into {hdir / '.index.jsonl'}")
        elif args.single_file:
            rec = index_single_file(hdir, args.single_file)
            if rec is None:
                print(f"File not found: {hdir / args.single_file}", file=sys.stderr)
                return 1
            print(f"Indexed {rec['file']} ({rec['invocations']} inv, {rec['thinking_blocks']} thinking, {len(rec['files'])} files)")
        return 0

    # Hook mode (Stop)
    hdir: Path | None = None
    try:
        payload = read_stdin_payload()
        hdir = resolve_history_dir(payload, cli_dir=args.history_dir)
        if hdir.is_dir():
            index_for_conversation(hdir, payload.get("conversationId"))
            try:
                from ah_digest import build_digest
                build_digest(hdir)
            except Exception as exc:
                log_hook_error(hdir, exc, "ah_index->build_digest")
    except Exception as exc:
        log_hook_error(hdir, exc, "ah_index")
    emit_json({})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
