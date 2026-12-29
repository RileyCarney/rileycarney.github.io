#!/usr/bin/env python3
"""Unit tests for .agent/hooks/agy-history/ and .agent/hooks/dev-cycle/.

Validates:
- Strict camelCase protojson schema (no unknown keys) for every event type
- Path normalization (\\ vs /, repo root stripping)
- HistoryLock stale-lock reclamation
- ah_index parsing
- ah_digest size cap & SessionStart payload shape
- ah_recall invocationNum == 0 gating & debounced 10/18 threshold nudges
- ah_guard duplicate-read denial, edit invalidation, repeat failing cmd denial
- AGY_HISTORY_OPT=0 and AGY_DEV_HOOKS=0 kill switches
- dc_guard force-push block, force-with-lease allow, Stop HTML audit, continuationActive
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from typing import Any
from unittest import mock

HOOKS_DIR = Path(__file__).resolve().parent
AH_DIR = HOOKS_DIR / "agy-history"
DC_DIR = HOOKS_DIR / "dev-cycle"
for _d in (AH_DIR, DC_DIR):
    if str(_d) not in sys.path:
        sys.path.insert(0, str(_d))

import agy_history
import ah_digest
import ah_guard
import ah_index
import ah_recall
import ah_state
import dc_guard

ALLOWED_KEYS = {
    "SessionStart": {"injectSteps"},
    "PreInvocation": {"injectSteps", "terminationBehavior"},
    "PostInvocation": {"injectSteps", "terminationBehavior"},
    "PreToolUse": {"decision", "reason", "permissionOverrides", "overwrite"},
    "PostToolUse": {"overwriteResult"},
    "Stop": {"decision", "reason"},
}


def assert_strict_schema(event: str, out: dict[str, Any]) -> None:
    extra = set(out.keys()) - ALLOWED_KEYS[event]
    if extra:
        raise AssertionError(f"{event} emitted unknown top-level key(s): {sorted(extra)}")
    if "injectSteps" in out:
        for step in out["injectSteps"]:
            if "systemMessage" in step and not isinstance(step["systemMessage"], dict):
                raise AssertionError("systemMessage step must be an object, not a plain string")


class TestAgyHistoryHooks(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.hist = self.root / "agy-history"
        self.art = self.root / "artifacts"
        self.hist.mkdir()
        self.art.mkdir()

        # Write two sample COT files
        (self.hist / "1-COT.md").write_text(
            "#Prompt\n---\nFix apps/apps.js discovery bug\n---\n#Chain-of-thought\n---\n"
            "### Step 1 — Model Response (`gemini-helium-medium`)\n\n"
            "#### Thinking\nChecking apps.js\n\n"
            "**Tool Call:** `read_file`\n\n```json\n"
            '{"Path": "D:\\\\Programming\\\\rileycarney.github.io\\\\apps\\\\apps.js"}\n```\n\n'
            "### Step 2 — Model Response (`gemini-helium-medium`)\n\n"
            "**Tool Call:** `edit_file`\n\n```json\n"
            '{"Path": "D:\\\\Programming\\\\rileycarney.github.io\\\\apps\\\\apps.js"}\n```\n\n'
            "### Step 3 — Tool / Step Output\n\n```\nCommand exited with code 1\nError: boom\n```\n\n"
            "### Step 4 — Model Response (`gemini-helium-medium`)\n\nFixed discovery fallback.\n---\n",
            encoding="utf-8",
        )
        (self.hist / "2-COT.md").write_text(
            "#Prompt\n---\nUpdate rc-travel map labels\n---\n#Chain-of-thought\n---\n"
            "### Step 1 — Model Response (`gemini-4-neon-medium`)\n\n"
            "**Tool Call:** `read_file`\n\n```json\n"
            '{"Path": "D:/Programming/rileycarney.github.io/apps/rc-travel/index.html"}\n```\n\n'
            "### Step 2 — Model Response (`gemini-4-neon-medium`)\n\nUpdated labels.\n---\n",
            encoding="utf-8",
        )

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_normalize_path(self) -> None:
        self.assertEqual(
            ah_state.normalize_path(r"D:\Programming\rileycarney.github.io\apps\apps.js"),
            "apps/apps.js",
        )
        self.assertEqual(
            ah_state.normalize_path("file:///D:/Programming/rileycarney.github.io/apps/rc-travel/index.html"),
            "apps/rc-travel/index.html",
        )
        self.assertEqual(ah_state.normalize_path("./apps\\apps.css"), "apps/apps.css")

    def test_history_lock_reclaims_stale_lock(self) -> None:
        lock_path = self.hist / ".lock"
        lock_path.write_text("99999 0.0\n", encoding="ascii")
        old_ts = time.time() - 30.0
        os.utime(lock_path, (old_ts, old_ts))
        with ah_state.HistoryLock(self.hist, timeout=1.0, stale_after=5.0):
            self.assertTrue(lock_path.exists())
        self.assertFalse(lock_path.exists())

    def test_index_and_digest_and_session_start(self) -> None:
        count = ah_index.backfill_index(self.hist)
        self.assertEqual(count, 2)
        rows = [json.loads(ln) for ln in (self.hist / ".index.jsonl").read_text(encoding="utf-8").splitlines()]
        self.assertEqual(rows[0]["files"], ["apps/apps.js"])
        self.assertEqual(rows[0]["invocations"], 3)
        self.assertEqual(rows[0]["thinking_blocks"], 1)
        self.assertTrue(rows[0]["errors"])
        self.assertEqual(rows[1]["files"], ["apps/rc-travel/index.html"])

        digest = ah_digest.build_digest(self.hist)
        self.assertLessEqual(len(digest.encode("utf-8")), 1400)
        self.assertIn("apps/apps.js", digest)

        out = ah_digest.handle_session_start({"workspacePaths": [str(self.root)]})
        assert_strict_schema("SessionStart", out)
        self.assertIn("injectSteps", out)
        self.assertIn("systemMessage", out["injectSteps"][0]["systemMessage"])

        with mock.patch.dict(os.environ, {"AGY_HISTORY_OPT": "0"}):
            self.assertEqual(ah_digest.handle_session_start({"workspacePaths": [str(self.root)]}), {})

    def test_recall_gating_and_threshold_debounce(self) -> None:
        ah_index.backfill_index(self.hist)
        base: dict[str, Any] = {
            "conversationId": "conv-1",
            "workspacePaths": [str(self.root)],
            "artifactDirectoryPath": str(self.art),
            "lastUserInput": "Check apps/apps.js discovery",
        }
        # inv 0 -> injects recall
        r0 = ah_recall.handle_pre_invocation({**base, "invocationNum": 0})
        assert_strict_schema("PreInvocation", r0)
        self.assertIn("injectSteps", r0)
        self.assertIn("1-COT.md", r0["injectSteps"][0]["systemMessage"]["systemMessage"])

        # inv 1 -> fast-path {}
        self.assertEqual(ah_recall.handle_pre_invocation({**base, "invocationNum": 1}), {})

        # inv 10 -> injects nudge once
        r10 = ah_recall.handle_pre_invocation({**base, "invocationNum": 10})
        assert_strict_schema("PreInvocation", r10)
        self.assertIn("10 model invocations", r10["injectSteps"][0]["systemMessage"]["systemMessage"])

        # inv 11 -> debounced {}
        self.assertEqual(ah_recall.handle_pre_invocation({**base, "invocationNum": 11}), {})

        # inv 18 -> injects second bucket once
        r18 = ah_recall.handle_pre_invocation({**base, "invocationNum": 18})
        assert_strict_schema("PreInvocation", r18)
        self.assertIn("18 model invocations", r18["injectSteps"][0]["systemMessage"]["systemMessage"])

        # inv 19 -> debounced {}
        self.assertEqual(ah_recall.handle_pre_invocation({**base, "invocationNum": 19}), {})

        # kill switch
        with mock.patch.dict(os.environ, {"AGY_HISTORY_OPT": "0"}):
            self.assertEqual(ah_recall.handle_pre_invocation({**base, "invocationNum": 0}), {})

    def test_guard_dedupe_invalidation_and_cmd_failures(self) -> None:
        common: dict[str, Any] = {
            "conversationId": "conv-g",
            "workspacePaths": [str(self.root)],
            "artifactDirectoryPath": str(self.art),
        }
        read_call: dict[str, Any] = {"name": "read_file", "args": {"Path": r"D:\Programming\rileycarney.github.io\apps\apps.js", "StartLine": 1, "EndLine": 50}}
        # First read allowed
        out1 = ah_guard.handle_guard({**common, "hookEventName": "PreToolUse", "toolCall": read_call})
        assert_strict_schema("PreToolUse", out1)
        self.assertEqual(out1, {})

        # Exact duplicate denied (even with forward slashes!)
        read_call_fwd: dict[str, Any] = {"name": "read_file", "args": {"Path": "apps/apps.js", "StartLine": 1, "EndLine": 50}}
        out2 = ah_guard.handle_guard({**common, "hookEventName": "PreToolUse", "toolCall": read_call_fwd})
        assert_strict_schema("PreToolUse", out2)
        self.assertEqual(out2.get("decision"), "deny")

        # Never blocks edit_file
        edit_call: dict[str, Any] = {"name": "edit_file", "args": {"Path": "apps/apps.js"}}
        self.assertEqual(ah_guard.handle_guard({**common, "hookEventName": "PreToolUse", "toolCall": edit_call}), {})

        # PostToolUse edit invalidates read cache
        post_edit = ah_guard.handle_guard({**common, "hookEventName": "PostToolUse", "toolCall": edit_call})
        assert_strict_schema("PostToolUse", post_edit)
        self.assertEqual(ah_guard.handle_guard({**common, "hookEventName": "PreToolUse", "toolCall": read_call_fwd}), {})

        # Repeat failing command denied after 2 failures
        cmd_call: dict[str, Any] = {"name": "run_command", "args": {"CommandLine": "node --test apps/test/bg.test.js"}}
        ah_guard.handle_guard({**common, "hookEventName": "PostToolUse", "toolCall": cmd_call, "error": "exit status 1"})
        self.assertEqual(ah_guard.handle_guard({**common, "hookEventName": "PreToolUse", "toolCall": cmd_call}), {})
        ah_guard.handle_guard({**common, "hookEventName": "PostToolUse", "toolCall": cmd_call, "error": "exit status 1"})
        denied = ah_guard.handle_guard({**common, "hookEventName": "PreToolUse", "toolCall": cmd_call})
        assert_strict_schema("PreToolUse", denied)
        self.assertEqual(denied.get("decision"), "deny")

    def test_dev_cycle_guard(self) -> None:
        common: dict[str, Any] = {
            "conversationId": "conv-dc",
            "workspacePaths": [str(self.root)],
            "artifactDirectoryPath": str(self.art),
        }
        # Block raw force push
        fp: dict[str, Any] = {"name": "run_command", "args": {"CommandLine": "git push --force origin main"}}
        r_fp = dc_guard.handle_dev_cycle({**common, "hookEventName": "PreToolUse", "toolCall": fp})
        assert_strict_schema("PreToolUse", r_fp)
        self.assertEqual(r_fp.get("decision"), "deny")

        # Allow --force-with-lease
        fwl: dict[str, Any] = {"name": "run_command", "args": {"CommandLine": "git push --force-with-lease origin main"}}
        self.assertEqual(dc_guard.handle_dev_cycle({**common, "hookEventName": "PreToolUse", "toolCall": fwl}), {})

        # Stop checks modified HTML for CSP & no-referrer
        bad_html = self.root / "bad.html"
        bad_html.write_text('<html><head><script src="https://cdn.example.com/a.js"></script></head></html>', encoding="utf-8")
        dc_guard.handle_dev_cycle({**common, "hookEventName": "PostToolUse", "toolCall": {"name": "write_file", "args": {"Path": str(bad_html)}}})
        stop_out = dc_guard.handle_dev_cycle({**common, "hookEventName": "Stop", "continuationActive": False})
        assert_strict_schema("Stop", stop_out)
        self.assertEqual(stop_out.get("decision"), "continue")

        # continuationActive=true never loops
        dc_guard.handle_dev_cycle({**common, "hookEventName": "PostToolUse", "toolCall": {"name": "write_file", "args": {"Path": str(bad_html)}}})
        stop_cont = dc_guard.handle_dev_cycle({**common, "hookEventName": "Stop", "continuationActive": True})
        assert_strict_schema("Stop", stop_cont)
        self.assertEqual(stop_cont, {})

        # Kill switch
        with mock.patch.dict(os.environ, {"AGY_DEV_HOOKS": "0"}):
            self.assertEqual(dc_guard.handle_dev_cycle({**common, "hookEventName": "PreToolUse", "toolCall": fp}), {})

    def test_recorder_writes_cot_and_indexes(self) -> None:
        ws = self.root / "recorder-ws"
        ws.mkdir()
        transcript = ws / "transcript.jsonl"
        steps = [
            {
                "step_index": 1,
                "type": "USER_INPUT",
                "content": "<USER_REQUEST>\nTest prompt text\n</USER_REQUEST>",
            },
            {
                "step_index": 2,
                "type": "PLANNER_RESPONSE",
                "model": "test-model",
                "thinking": "Reasoning about the test.",
                "content": "Completed test response.",
            },
        ]
        transcript.write_text(
            "\n".join(json.dumps(s) for s in steps) + "\n",
            encoding="utf-8",
        )

        common: dict[str, Any] = {
            "conversationId": "conv-rec-1",
            "workspacePaths": [str(ws)],
            "transcriptPath": str(transcript),
        }
        agy_history.process_payload({**common, "hookEventName": "SessionStart"})
        gitignore = ws / ".gitignore"
        self.assertTrue(gitignore.is_file())
        self.assertIn("**/agy-history/**", gitignore.read_text(encoding="utf-8"))

        hist_dir = ws / "agy-history"
        state = json.loads((hist_dir / ".state.json").read_text(encoding="utf-8"))
        self.assertEqual(state.get("setupVersion"), 1)

        agy_history.process_payload({**common, "hookEventName": "Stop", "invocationNum": 0})
        state = json.loads((hist_dir / ".state.json").read_text(encoding="utf-8"))
        self.assertIn("conv-rec-1", state["conversations"])
        cot_file = hist_dir / "01-COT.md"
        self.assertEqual(state["conversations"]["conv-rec-1"]["file"], "01-COT.md")
        self.assertTrue(cot_file.is_file())
        cot_text = cot_file.read_text(encoding="utf-8")
        self.assertIn("#Prompt", cot_text)
        self.assertIn("Test prompt text", cot_text)
        self.assertIn("#Chain-of-thought", cot_text)
        self.assertIn("Reasoning about the test.", cot_text)
        self.assertIn("Completed test response.", cot_text)

        indexed = ah_index.index_for_conversation(hist_dir, "conv-rec-1")
        self.assertEqual(indexed, "01-COT.md")
        rows = [
            json.loads(ln)
            for ln in (hist_dir / ".index.jsonl").read_text(encoding="utf-8").splitlines()
            if ln.strip()
        ]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["file"], "01-COT.md")
        self.assertEqual(rows[0]["prompt"], "Test prompt text")


if __name__ == "__main__":
    unittest.main()
