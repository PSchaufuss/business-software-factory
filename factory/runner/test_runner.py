import json
import sys
import tempfile
import unittest
from dataclasses import replace
from datetime import datetime, timedelta
from pathlib import Path
from subprocess import CompletedProcess, TimeoutExpired
from unittest.mock import patch

from runner import Config, JobStore, Runner, RunnerError


def issue(number=17, state="open", label="Building"):
    return {
        "number": number, "state": state, "title": "Synthetic documentation task",
        "body": "Document a fictional bakery example.",
        "created_at": "2026-12-08T00:00:00Z", "labels": [{"name": label}],
        "user": {"login": "owner"},
    }


class FakeRunner(Runner):
    def __init__(self, config, store):
        super().__init__(config, store)
        self.record = issue()
        self.messages = []
        self.agent_result = {"status": "done", "summary": "Added the example.", "question": ""}
        self.raise_agent = None
        self.publish_count = 0
        self.existing = None

    def list_building(self):
        return [self.record] if self.record["labels"][0]["name"] == "Building" else []

    def issue(self, number):
        return self.record

    def comments(self, number):
        return self.messages

    def comment_once(self, number, marker, body):
        if not any(marker in message["body"] for message in self.messages):
            self.messages.append({"body": marker + "\n" + body, "user": {"login": "owner"},
                                  "id": 1, "created_at": "2026-12-15T12:00:00Z"})

    def change_state(self, number, target):
        self.state(self.record)
        self.record["labels"] = [{"name": target}]

    def authenticate_codex(self):
        pass

    def owner_approved(self, number):
        return "2026-12-15T12:02:00Z"

    def worktree(self, number):
        return self.config.root

    def codex(self, worktree, prompt, thread_id):
        if self.raise_agent:
            raise self.raise_agent
        return self.agent_result, "test-thread"

    def existing_pr(self, number):
        return self.existing

    def verify_and_publish(self, number, worktree, result):
        self.publish_count += 1
        return 18, "git diff --cached --check: passed"


class RunnerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "AGENTS.md").write_text("# Synthetic repository\n", encoding="utf-8")
        agent = self.root / "factory/runner/agents/coder.md"
        agent.parent.mkdir(parents=True)
        agent.write_text("# Synthetic coding agent\n", encoding="utf-8")
        self.config = Config(self.root, "owner/repo", self.root / ".local/runner", timeout=60)
        self.store = JobStore(self.config.state_dir / "jobs.sqlite")
        self.runner = FakeRunner(self.config, self.store)

    def tearDown(self):
        self.store.close()
        self.tmp.cleanup()

    def test_done_is_durable_and_not_repeated(self):
        result = self.runner.run_once()
        self.assertEqual(result, {"issue": 17, "status": "done", "pr": 18})
        self.assertEqual(self.store.get(17)["status"], "done")
        self.runner.run_once()
        self.assertEqual(self.runner.publish_count, 1)

    def test_question_frees_building_slot_and_can_resume(self):
        self.runner.agent_result = {"status": "question", "summary": "Need a choice.",
                                    "question": "Which fictional bakery page?"}
        self.assertEqual(self.runner.run_once()["status"], "question")
        self.assertEqual(self.runner.record["labels"][0]["name"], "Waiting for you")
        self.assertEqual(len(self.runner.messages), 1)
        self.assertEqual(self.runner.run_once(), None)
        self.runner.record["labels"] = [{"name": "Building"}]
        with self.assertRaisesRegex(RunnerError, "owner answer"):
            self.runner.run_once()
        self.runner.messages.append({"id": 2, "user": {"login": "owner"},
                                     "created_at": "2026-12-15T12:01:00Z",
                                     "body": "BSF answer: the bread page."})
        self.runner.agent_result = {"status": "done", "summary": "Added page.", "question": ""}
        self.assertEqual(self.runner.run_once()["status"], "done")
        self.assertEqual(self.store.get(17)["attempt"], 2)

    def test_http_question_is_deferred_and_resumes_with_verified_owner_answer(self):
        self.runner.agent_result = {"status": "question", "summary": "",
                                    "question": "Which fictional bakery page?"}
        self.assertEqual(self.runner.run_once(17, defer_question=True)["status"], "question")
        self.assertEqual(self.runner.record["labels"][0]["name"], "Building")
        self.assertEqual(self.runner.messages, [])
        self.runner.comment_once(17, "<!-- bsf-runner-question issue:17 attempt:1 -->", "Which page?")
        answer = {"id": 2, "user": {"login": "visitor"}, "created_at": "2026-12-15T12:01:00Z",
                  "body": "BSF answer: the bread page."}
        self.runner.messages.append(answer)
        with self.assertRaisesRegex(RunnerError, "owner answer"):
            self.runner.run_once(17, resume_attempt=1, defer_question=True)
        answer["user"]["login"] = "owner"
        self.runner.owner_approved = lambda number: "2026-12-15T11:59:00Z"
        with self.assertRaisesRegex(RunnerError, "fresh approval"):
            self.runner.run_once(17, resume_attempt=1, defer_question=True)
        self.runner.owner_approved = lambda number: "2026-12-15T12:02:00Z"

        def finish(worktree, prompt, thread_id):
            self.assertEqual(thread_id, "test-thread")
            self.assertIn("BSF answer: the bread page.", prompt)
            return {"status": "done", "summary": "Added page.", "question": ""}, thread_id

        self.runner.codex = finish
        self.assertEqual(self.runner.run_once(17, resume_attempt=1, defer_question=True)["status"], "done")
        self.assertEqual(self.store.get(17)["branch"], "issue-17")
        self.assertEqual(self.store.get(17)["attempt"], 2)

    def test_failure_is_stuck_without_raw_error_comment(self):
        self.runner.raise_agent = RunnerError("synthetic secret-shaped internal detail")
        result = self.runner.run_once()
        self.assertEqual(result["status"], "stuck")
        self.assertEqual(self.runner.record["labels"][0]["name"], "Stuck")
        self.assertNotIn("secret-shaped", self.runner.messages[0]["body"])
        self.assertEqual(self.store.get(17)["detail"], "codex execution or result validation: RunnerError")

    def test_timeout_marks_stuck(self):
        self.runner.raise_agent = TimeoutExpired(["codex", "exec"], 60)
        self.assertEqual(self.runner.run_once()["status"], "stuck")
        self.assertEqual(self.store.get(17)["status"], "stuck")
        self.assertEqual(self.runner.record["labels"][0]["name"], "Stuck")

    def test_codex_login_can_report_chatgpt_on_stderr(self):
        with patch("runner.subprocess.run", return_value=CompletedProcess(
                ["codex"], 0, stdout="", stderr="Logged in using ChatGPT\n")):
            Runner.authenticate_codex(self.runner)
            self.assertEqual(self.runner.command(["codex", "exec"]), "")

    def test_command_preserves_danish_utf8_in_and_out(self):
        message = "Hvilken sætning foretrækker du? Vi følger op på din henvendelse."
        child = ("import sys; message = sys.stdin.buffer.read().decode('utf-8'); "
                 "sys.stdout.buffer.write(message.encode('utf-8'))")
        self.assertEqual(self.runner.command([sys.executable, "-c", child], input_text=message),
                         message)

    def test_stuck_retry_requires_new_approval_and_starts_a_new_session(self):
        self.store.put(17, "stuck", 1, "issue-17", "Missing CLI", thread_id="interrupted")
        failed_at = datetime.fromisoformat(self.store.get(17)["updated_at"])
        self.runner.owner_approved = lambda number: failed_at.isoformat()
        with self.assertRaisesRegex(RunnerError, "fresh owner approval"):
            self.runner.run_once(17, retry_attempt=1)
        self.assertEqual(self.store.get(17)["attempt"], 1)
        self.runner.owner_approved = lambda number: (failed_at + timedelta(seconds=1)).isoformat()

        def finish(worktree, prompt, thread_id):
            self.assertIsNone(thread_id)
            return self.runner.agent_result, "retry-session"

        self.runner.codex = finish
        self.assertEqual(self.runner.run_once(17, retry_attempt=1)["status"], "done")
        self.assertEqual(self.store.get(17)["attempt"], 2)
        self.assertEqual(self.store.get(17)["branch"], "issue-17")
        self.assertEqual([event["kind"] for event in self.store.events()], ["done", "running", "stuck"])

    def test_recent_results_only_returns_latest_terminal_state_per_issue(self):
        self.store.put(17, "done", 1, "issue-17", pr=32)
        self.store.put(18, "question", 1, "issue-18", "Which fictional bakery page?")
        self.store.put(19, "question", 1, "issue-19", "An earlier question.")
        self.store.put(19, "running", 2, "issue-19", thread_id="fake-session")
        self.store.put(20, "stuck", 1, "issue-20", "TimeoutExpired")
        by_issue = {job["issue"]: job for job in self.store.recent_results(50)}
        self.assertEqual(set(by_issue), {17, 18, 20})
        self.assertEqual(by_issue[17]["pr"], 32)
        self.assertEqual(by_issue[18]["detail"], "Which fictional bakery page?")
        self.assertEqual(by_issue[20]["status"], "stuck")
        self.assertEqual(len(self.store.recent_results(1)), 1)

    def test_changed_state_during_agent_run_prevents_publication(self):
        def codex(worktree, prompt, thread_id):
            self.runner.record["labels"] = [{"name": "Approved"}]
            return self.runner.agent_result, "test-thread"
        self.runner.codex = codex
        self.assertEqual(self.runner.run_once()["status"], "stuck")
        self.assertEqual(self.runner.publish_count, 0)

    def test_interrupted_job_requires_recovery(self):
        self.store.put(17, "running", 1, "issue-17")
        with self.assertRaisesRegex(RunnerError, "explicit recovery"):
            self.runner.run_once()

    def test_existing_pr_prevents_duplicate_agent_run(self):
        self.runner.existing = 18
        self.assertEqual(self.runner.run_once(), {"issue": 17, "status": "done", "pr": 18})
        self.assertEqual(self.runner.publish_count, 0)

    def test_conflicting_building_issues_fail_closed(self):
        with self.assertRaisesRegex(RunnerError, "More than one"):
            Runner.choose([issue(17), issue(18)])
        self.assertIsNone(Runner.choose([issue(label="Approved")]))

    def test_explicit_dispatch_cannot_start_a_different_building_issue(self):
        with self.assertRaisesRegex(RunnerError, "requested Issue"):
            self.runner.run_once(requested_issue=18)
        self.assertIsNone(self.store.get(17))
        self.assertEqual(self.runner.run_once(requested_issue=17)["status"], "done")

    def test_rejects_state_outside_repository_and_long_timeout(self):
        with self.assertRaises(RunnerError):
            Config(self.root, "owner/repo", self.root.parent, timeout=60)
        with self.assertRaises(RunnerError):
            Config(self.root, "owner/repo", self.root / "state", timeout=1801)

    def test_owner_approval_event_is_required(self):
        events = [{"event": "labeled", "label": {"name": "Approved"},
                   "actor": {"login": "owner"}}]
        self.runner.api = lambda path, method="GET", payload=None: events
        Runner.owner_approved(self.runner, 17)
        events[0]["actor"]["login"] = "someone-else"
        with self.assertRaisesRegex(RunnerError, "owner-authored"):
            Runner.owner_approved(self.runner, 17)

    def test_owner_created_issue_is_required_before_coding(self):
        self.runner.record["user"]["login"] = "someone-else"
        with self.assertRaisesRegex(RunnerError, "created by the owner"):
            self.runner.run_once()
        self.assertIsNone(self.store.get(17))
        self.assertEqual(self.runner.publish_count, 0)
        self.runner.record["user"]["login"] = "OWNER"
        self.assertEqual(self.runner.run_once()["status"], "done")

    def test_missing_issue_author_is_rejected(self):
        self.runner.record["user"] = None
        with self.assertRaisesRegex(RunnerError, "created by the owner"):
            self.runner.run_once()

    def test_matching_pr_requires_description_and_non_draft(self):
        pr = {"number": 18, "head": {"ref": "issue-17", "repo": {"full_name": "owner/repo"}},
              "base": {"ref": "main", "repo": {"full_name": "owner/repo"}},
              "draft": True, "body": "Summary"}
        self.runner.api = lambda path, method="GET", payload=None: [pr]
        with self.assertRaisesRegex(RunnerError, "non-draft"):
            Runner.existing_pr(self.runner, 17)
        pr["draft"] = False
        self.assertEqual(Runner.existing_pr(self.runner, 17), 18)
        pr["body"] = ""
        with self.assertRaisesRegex(RunnerError, "description"):
            Runner.existing_pr(self.runner, 17)

    def test_codex_contract_and_subscription_environment_flag(self):
        calls = []
        def fake_command(args, **kwargs):
            calls.append((args, kwargs))
            return (json.dumps({"type": "thread.started", "thread_id": "thread-17"}) + "\n" +
                    json.dumps({"type": "item.completed", "item": {
                        "type": "agent_message", "text": json.dumps({
                            "status": "question", "summary": "", "question": "Which page?"})}}))
        self.runner.command = fake_command
        result, thread_id = Runner.codex(self.runner, self.root, "synthetic", None)
        self.assertEqual(result["status"], "question")
        self.assertEqual(thread_id, "thread-17")
        self.assertTrue(calls[0][1]["codex_env"])
        self.assertIn("--output-schema", calls[0][0])
        self.assertEqual(calls[0][0][calls[0][0].index("--model") + 1], "gpt-6.2-sol")
        self.assertNotIn("windows.sandbox=mxc", calls[0][0])
        self.runner.config = replace(self.config, windows_mxc=True)
        Runner.codex(self.runner, self.root, "synthetic", None)
        Runner.codex(self.runner, self.root, "synthetic answer", "thread-17")
        for args, kwargs in calls[1:]:
            self.assertEqual(args[:4], ["codex", "-c", "windows.sandbox=mxc", "exec"])
            self.assertEqual(args[args.index("--sandbox") + 1], "workspace-write")
            self.assertTrue(kwargs["codex_env"])
        self.assertEqual(calls[2][0][-5:], ["resume", "--output-schema",
            str(self.root / "factory/runner/result.schema.json"), "thread-17", "-"])

    def test_sqlite_job_history_survives_reopen(self):
        self.store.put(17, "question", 1, "issue-17", "Which page?", "thread-17")
        path = self.config.state_dir / "jobs.sqlite"
        second = JobStore(path)
        try:
            self.assertEqual(second.get(17)["thread_id"], "thread-17")
            self.assertEqual(second.get(17)["status"], "question")
            self.assertEqual(second.events()[0]["kind"], "question")
        finally:
            second.close()


if __name__ == "__main__":
    unittest.main()
