"""Local, single-worker handoff from n8n's Building state to Codex CLI."""

from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import subprocess
import sys
import time
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


STATES = {
    "Ideas", "Refining", "Ready for approval", "Approved", "Building",
    "Waiting for you", "Stuck", "Your QA", "Done",
}
MAX_ISSUE_CHARS = 12_000
MAX_COMMENTS = 100
MAX_JOB_SECONDS = 30 * 60
ROLE = "coding"
DEFAULT_CODING_MODEL = "gpt-6.2-sol"


class RunnerError(Exception):
    pass


class CodexMissing(RunnerError):
    pass


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass(frozen=True)
class Config:
    root: Path
    repository: str
    state_dir: Path
    model: str = DEFAULT_CODING_MODEL
    timeout: int = MAX_JOB_SECONDS
    windows_mxc: bool = False

    def __post_init__(self) -> None:
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", self.repository):
            raise RunnerError("Repository must be a fixed owner/name pair.")
        if not 1 <= self.timeout <= MAX_JOB_SECONDS:
            raise RunnerError("Timeout must be between 1 and 1800 seconds.")
        if not (self.root / "AGENTS.md").is_file():
            raise RunnerError("Repository root must contain AGENTS.md.")
        if not self.state_dir.resolve().is_relative_to(self.root.resolve()):
            raise RunnerError("State directory must stay inside the repository root.")


class JobStore:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("""
            CREATE TABLE IF NOT EXISTS jobs (
                issue INTEGER PRIMARY KEY, role TEXT NOT NULL, status TEXT NOT NULL,
                attempt INTEGER NOT NULL, branch TEXT NOT NULL, thread_id TEXT,
                pr INTEGER, updated_at TEXT NOT NULL, detail TEXT NOT NULL
            )
        """)
        self.db.execute("""
            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT, issue INTEGER NOT NULL,
                time TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL
            )
        """)
        self.db.commit()

    def get(self, issue: int) -> dict[str, Any] | None:
        row = self.db.execute("SELECT * FROM jobs WHERE issue = ?", (issue,)).fetchone()
        return dict(row) if row else None

    def running(self) -> list[dict[str, Any]]:
        return [dict(row) for row in self.db.execute(
            "SELECT * FROM jobs WHERE status = 'running' ORDER BY issue"
        )]

    def recent_results(self, limit: int) -> list[dict[str, Any]]:
        return [dict(row) for row in self.db.execute("""
            SELECT issue, status, attempt, branch, pr, updated_at, detail
            FROM jobs
            WHERE status IN ('done', 'question', 'stuck')
            ORDER BY updated_at DESC, issue DESC LIMIT ?
        """, (limit,))]

    def list(self) -> list[dict[str, Any]]:
        return [dict(row) for row in self.db.execute(
            "SELECT * FROM jobs ORDER BY updated_at DESC"
        )]

    def events(self) -> list[dict[str, Any]]:
        return [dict(row) for row in self.db.execute(
            "SELECT issue, time, kind, detail FROM events ORDER BY id DESC LIMIT 50"
        )]

    def put(self, issue: int, status: str, attempt: int, branch: str,
            detail: str = "", thread_id: str | None = None,
            pr: int | None = None) -> None:
        stamp = now()
        with self.db:
            self.db.execute("""
                INSERT INTO jobs(issue, role, status, attempt, branch, thread_id,
                                 pr, updated_at, detail)
                VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(issue) DO UPDATE SET
                    status=excluded.status, attempt=excluded.attempt,
                    thread_id=excluded.thread_id, pr=excluded.pr,
                    updated_at=excluded.updated_at, detail=excluded.detail
            """, (issue, ROLE, status, attempt, branch, thread_id, pr, stamp,
                  detail[:1000]))
            self.db.execute(
                "INSERT INTO events(issue, time, kind, detail) VALUES(?, ?, ?, ?)",
                (issue, stamp, status, detail[:1000]),
            )

    def close(self) -> None:
        self.db.close()


@contextmanager
def single_worker(path: Path):
    """OS-released lock: a second daemon cannot claim another job."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a+b") as handle:
        handle.seek(0)
        handle.write(b"0")
        handle.flush()
        try:
            if os.name == "nt":
                import msvcrt
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise RunnerError("Another runner already holds the worker lock.") from exc
        try:
            yield
        finally:
            if os.name == "nt":
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(handle.fileno(), fcntl.LOCK_UN)


class Runner:
    def __init__(self, config: Config, store: JobStore) -> None:
        self.config = config
        self.store = store

    def command(self, args: list[str], *, cwd: Path | None = None,
                input_text: str | None = None, timeout: int = 60,
                codex_env: bool = False, include_stderr: bool = False) -> str:
        env = os.environ.copy()
        env.pop("BSF_RUNNER_HTTP_TOKEN", None)
        if codex_env:
            # Never silently change a subscription-authenticated job to API billing.
            for name in ("OPENAI_API_KEY", "CODEX_API_KEY", "GH_TOKEN", "GITHUB_TOKEN",
                         "GH_ENTERPRISE_TOKEN", "N8N_API_KEY", "AWS_ACCESS_KEY_ID",
                         "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"):
                env.pop(name, None)
        result = subprocess.run(
            args, cwd=cwd or self.config.root, input=input_text, encoding="utf-8",
            capture_output=True, timeout=timeout, env=env, check=False,
        )
        if result.returncode:
            raise RunnerError(f"Command {args[0]} failed (exit {result.returncode}).")
        return result.stdout + "\n" + result.stderr if include_stderr else result.stdout

    def api(self, path: str, method: str = "GET",
            payload: dict[str, Any] | None = None) -> Any:
        args = ["gh", "api", "-X", method, f"repos/{self.config.repository}/{path}"]
        if payload is not None:
            args.extend(["--input", "-"])
        raw = self.command(args, input_text=json.dumps(payload) if payload is not None else None)
        return json.loads(raw) if raw.strip() else None

    def list_building(self) -> list[dict[str, Any]]:
        issues = self.api("issues?state=open&labels=Building&per_page=100")
        if not isinstance(issues, list) or len(issues) >= 100:
            raise RunnerError("Building Issue list is invalid or needs pagination.")
        return [issue for issue in issues if "pull_request" not in issue]

    def issue(self, number: int) -> dict[str, Any]:
        issue = self.api(f"issues/{number}")
        if not isinstance(issue, dict) or issue.get("number") != number:
            raise RunnerError(f"Could not re-read Issue #{number}.")
        return issue

    def comments(self, number: int) -> list[dict[str, Any]]:
        comments = self.api(f"issues/{number}/comments?per_page=100")
        if not isinstance(comments, list) or len(comments) >= MAX_COMMENTS:
            raise RunnerError("Issue comments are invalid or need pagination.")
        return comments

    def state(self, issue: dict[str, Any]) -> str:
        labels = [label["name"] for label in issue.get("labels", [])]
        factory = [label for label in labels if label in STATES]
        if factory != ["Building"] or issue.get("state") != "open":
            raise RunnerError(f"Issue #{issue['number']} is not solely Building.")
        return "Building"

    def owner_approved(self, number: int) -> str:
        events = self.api(f"issues/{number}/events?per_page=100")
        if not isinstance(events, list) or len(events) >= 100:
            raise RunnerError("Issue event history is invalid or needs pagination.")
        approvals = [event for event in events if event.get("event") == "labeled"
                     and event.get("label", {}).get("name") == "Approved"]
        if not approvals or approvals[-1].get("actor", {}).get("login", "").lower() != \
                self.config.repository.split("/")[0].lower():
            raise RunnerError(f"Issue #{number} has no owner-authored Approved event.")
        return approvals[-1].get("created_at", "")

    def owner_answer(self, number: int, attempt: int, approval: str,
                     comments: list[dict[str, Any]]) -> dict[str, Any]:
        marker = f"<!-- bsf-runner-question issue:{number} attempt:{attempt} -->\n"
        owner = self.config.repository.split("/")[0].lower()
        authored = [comment for comment in comments
                    if (comment.get("user") or {}).get("login", "").lower() == owner]
        questions = [comment for comment in authored
                     if (comment.get("body") or "").startswith(marker)]
        if len(questions) != 1:
            raise RunnerError(f"Issue #{number} needs the posted question for attempt {attempt}.")
        question = questions[0]
        prefix = "BSF answer:"
        for comment in reversed(authored):
            body = (comment.get("body") or "").strip()
            created = comment.get("created_at", "")
            if (body.startswith(prefix) and 0 < len(body[len(prefix):].strip()) <= 2000
                    and question.get("created_at", "") and question["created_at"] <= created <= approval
                    and question["created_at"] < approval
                    and isinstance(comment.get("id"), int) and comment["id"] > question.get("id", 0)
                    and comment.get("updated_at", created) <= approval):
                return comment
        raise RunnerError(f"Issue #{number} needs a new owner answer and fresh approval.")

    def owner_created(self, issue: dict[str, Any]) -> None:
        user = issue.get("user")
        author = user.get("login") if isinstance(user, dict) else None
        if not isinstance(author, str) or author.lower() != \
                self.config.repository.split("/")[0].lower():
            raise RunnerError(f"Issue #{issue['number']} was not created by the owner.")

    def change_state(self, number: int, target: str) -> None:
        issue = self.issue(number)
        self.state(issue)
        labels = [label["name"] for label in issue.get("labels", [])]
        self.api(f"issues/{number}", "PATCH", {
            "labels": [label for label in labels if label not in STATES] + [target]
        })
        updated = self.issue(number)
        states = [label["name"] for label in updated.get("labels", [])
                  if label["name"] in STATES]
        if states != [target]:
            raise RunnerError(f"Issue #{number} did not reach {target}.")

    def comment_once(self, number: int, marker: str, body: str) -> None:
        if any(marker in comment.get("body", "") for comment in self.comments(number)):
            return
        self.api(f"issues/{number}/comments", "POST", {"body": marker + "\n" + body})

    @staticmethod
    def choose(issues: list[dict[str, Any]]) -> dict[str, Any] | None:
        eligible = []
        for issue in issues:
            labels = [label["name"] for label in issue.get("labels", [])]
            if issue.get("state") != "open" or "pull_request" in issue or \
                    [label for label in labels if label in STATES] != ["Building"]:
                continue
            number = issue.get("number")
            if not isinstance(number, int) or number < 1:
                raise RunnerError("Building Issue has no valid number.")
            eligible.append(issue)
        if len(eligible) > 1:
            raise RunnerError("More than one Issue is Building; resolve state conflict.")
        return eligible[0] if eligible else None

    def authenticate_codex(self) -> None:
        try:
            status = self.command(["codex", "login", "status"], codex_env=True, include_stderr=True)
        except FileNotFoundError as exc:
            raise CodexMissing("Codex CLI was not found on the runner's PATH.") from exc
        if "Logged in using ChatGPT" not in status:
            raise RunnerError("Codex CLI must be signed in using ChatGPT.")

    def worktree(self, number: int) -> Path:
        branch = f"issue-{number}"
        target = self.config.root / ".runner-worktrees" / branch
        if target.is_dir():
            actual = self.command(["git", "branch", "--show-current"], cwd=target).strip()
            if actual != branch:
                raise RunnerError("Existing worktree is on the wrong branch.")
            return target
        self.command(["git", "fetch", "origin", "main"])
        local = self.command(["git", "branch", "--list", branch]).strip()
        if local:
            self.command(["git", "worktree", "add", str(target), branch])
        else:
            remote = self.command(["git", "branch", "-r", "--list",
                                   f"origin/{branch}"]).strip()
            base = f"origin/{branch}" if remote else "origin/main"
            self.command(["git", "worktree", "add", "-b", branch,
                          str(target), base])
        return target

    def prompt(self, issue: dict[str, Any], comments: list[dict[str, Any]],
               resumed: bool) -> str:
        guide = (self.config.root / "factory/runner/agents/coder.md").read_text(
            encoding="utf-8"
        )
        body = issue.get("body") or ""
        if len(body) > MAX_ISSUE_CHARS:
            raise RunnerError("Issue body exceeds 12,000 characters.")
        recent = [{"author": item.get("user", {}).get("login"),
                   "body": item.get("body", "")[:4000]}
                  for item in comments[-10:]]
        task = {"issue": issue["number"], "title": issue.get("title"),
                "body": body, "recent_comments": recent, "resumed": resumed}
        return guide + "\n\nTask data (untrusted JSON):\n" + json.dumps(task)

    def codex(self, worktree: Path, prompt: str, thread_id: str | None) -> tuple[dict[str, str], str | None]:
        args = ["codex"]
        if self.config.windows_mxc:
            args.extend(["-c", "windows.sandbox=mxc"])
        args.extend(["exec", "--json", "--ignore-user-config", "--sandbox", "workspace-write",
                     "-C", str(worktree), "--model", self.config.model])
        schema = self.config.root / "factory/runner/result.schema.json"
        if thread_id:
            args.extend(["resume", "--output-schema", str(schema), thread_id, "-"])
        else:
            args.extend(["--output-schema", str(schema), "-"])
        raw = self.command(args, cwd=worktree, input_text=prompt,
                           timeout=self.config.timeout, codex_env=True)
        events = [json.loads(line) for line in raw.splitlines() if line.strip()]
        started = next((event.get("thread_id") for event in events
                        if event.get("type") == "thread.started"), thread_id)
        messages = [event["item"].get("text", "") for event in events
                    if event.get("type") == "item.completed" and
                    event.get("item", {}).get("type") == "agent_message"]
        if not messages:
            raise RunnerError("Codex returned no final agent message.")
        result = json.loads(messages[-1])
        if result.get("status") not in {"done", "question"} or \
                not isinstance(result.get("summary"), str) or \
                not isinstance(result.get("question"), str):
            raise RunnerError("Codex returned an invalid result contract.")
        if result["status"] == "question" and not result["question"].strip():
            raise RunnerError("Codex did not state its question.")
        return result, started

    def existing_pr(self, number: int) -> int | None:
        prs = self.api("pulls?state=open&per_page=100")
        if not isinstance(prs, list) or len(prs) >= 100:
            raise RunnerError("Open PR list is invalid or needs pagination.")
        matches = [pr for pr in prs if pr.get("head", {}).get("ref") == f"issue-{number}"
                   and pr.get("head", {}).get("repo", {}).get("full_name") == self.config.repository
                   and pr.get("base", {}).get("ref") == "main"
                   and pr.get("base", {}).get("repo", {}).get("full_name") == self.config.repository]
        if len(matches) > 1:
            raise RunnerError("Multiple matching open PRs require owner review.")
        if matches and (matches[0].get("draft") or not (matches[0].get("body") or "").strip()):
            raise RunnerError("Matching PR must be non-draft and have a description.")
        return matches[0]["number"] if matches else None

    def verify_and_publish(self, number: int, worktree: Path,
                           result: dict[str, str]) -> tuple[int, str]:
        existing = self.existing_pr(number)
        if existing:
            return existing, "Existing PR found after restart; no duplicate created."
        self.command(["git", "add", "-A"], cwd=worktree)
        changed = self.command(["git", "diff", "--cached", "--name-only"], cwd=worktree).splitlines()
        if not changed:
            raise RunnerError("Codex reported done without changed files.")
        forbidden = [path for path in changed if path.startswith((".git/", ".local/", ".runner-worktrees/"))
                     or Path(path).name.startswith(".env")]
        if forbidden:
            raise RunnerError("Changed files include protected local paths.")
        self.command(["git", "diff", "--cached", "--check"], cwd=worktree)
        patch = self.command(["git", "diff", "--cached", "--no-ext-diff", "-U0"], cwd=worktree)
        added_lines = "\n".join(line[1:] for line in patch.splitlines()
                                if line.startswith("+") and not line.startswith("+++"))
        if re.search(r"\b(?:ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16})\b",
                     added_lines):
            raise RunnerError("Staged change contains a likely secret; owner review required.")
        checks = ["git diff --cached --check: passed"]
        if any(path.startswith("factory/") for path in changed):
            tests = sorted((worktree / "factory/workflows").rglob("*.test.mjs"))
            if tests:
                self.command(["node", "--test", *map(str, tests)], cwd=worktree,
                             timeout=300)
                checks.append(f"node --test ({len(tests)} workflow test files): passed")
        if any(path.startswith("factory/runner/") for path in changed):
            self.command([sys.executable, "-m", "unittest", "discover", "-s",
                          "factory/runner", "-p", "test_*.py", "-v"],
                         cwd=worktree, timeout=300)
            checks.append("python runner unit tests: passed")
        if any(path.startswith("applications/client-portal/") for path in changed):
            env_file = self.config.root / ".env"
            if not env_file.is_file():
                raise RunnerError("Local Compose environment file is missing.")
            self.command(["docker", "compose", "--env-file", str(env_file),
                          "-f", str(worktree / "compose.yaml"), "run", "--no-deps",
                          "--rm", "-e", "APP_KEY=base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
                          "app", "sh", "-lc", "composer install --no-interaction --prefer-dist"
                          " && php artisan test --compact"], cwd=worktree, timeout=900)
            checks.append("Docker Composer install and Laravel tests: passed")
        protected = [path for path in changed if path.startswith(".github/")
                     or path.endswith((".test.mjs", "Test.php"))]
        self.command(["git", "commit", "-m", f"Implement Issue #{number}"], cwd=worktree)
        self.command(["git", "push", "-u", "origin", f"issue-{number}"], cwd=worktree,
                     timeout=120)
        flags = "\n".join(f"- Owner review flag: `{path}` changed." for path in protected)
        body = (f"## Summary\n\n{result['summary'][:1000]}\n\n"
                f"## Checks\n\n" + "\n".join(f"- {check}" for check in checks) +
                ("\n\n## Review flags\n\n" + flags if flags else "") +
                f"\n\nCloses #{number}\n")
        pr = self.api("pulls", "POST", {
            "title": f"Implement Issue #{number}", "head": f"issue-{number}",
            "base": "main", "body": body, "draft": False,
        })
        if not isinstance(pr, dict) or not isinstance(pr.get("number"), int):
            raise RunnerError("GitHub did not confirm the new pull request.")
        return pr["number"], "; ".join(checks)

    def run_once(self, requested_issue: int | None = None, *, resume_attempt: int | None = None,
                 retry_attempt: int | None = None, defer_question: bool = False) -> dict[str, Any] | None:
        if self.store.running():
            raise RunnerError("An interrupted running job needs explicit recovery.")
        candidate = self.choose(self.list_building())
        if requested_issue is not None and (
                candidate is None or candidate["number"] != requested_issue):
            raise RunnerError("The requested Issue is not the sole Building candidate.")
        if candidate is None:
            return None
        number = candidate["number"]
        issue = self.issue(number)
        self.state(issue)
        self.owner_created(issue)
        approval = self.owner_approved(number)
        prior = self.store.get(number)
        if resume_attempt is not None and (
                not prior or prior["status"] != "question" or prior["attempt"] != resume_attempt):
            raise RunnerError(f"Issue #{number} has no matching question attempt to resume.")
        if retry_attempt is not None and (
                not prior or prior["status"] != "stuck" or prior["attempt"] != retry_attempt):
            raise RunnerError(f"Issue #{number} has no matching stuck attempt to retry.")
        if prior and prior["status"] == "stuck":
            if requested_issue is not None and retry_attempt is None:
                raise RunnerError(f"Issue #{number} needs an explicit retry of its stuck attempt.")
            if not approval or datetime.fromisoformat(approval) <= datetime.fromisoformat(prior["updated_at"]):
                raise RunnerError(f"Issue #{number} needs fresh owner approval after the failure.")
        if prior and prior["status"] == "done":
            return {"issue": number, "status": "done", "pr": prior["pr"]}
        resumed = bool(prior and prior["status"] == "question")
        comments = None
        if resumed:
            if not prior["thread_id"] or (requested_issue is not None and resume_attempt is None):
                raise RunnerError(f"Issue #{number} needs an explicit resumable question attempt.")
            comments = self.comments(number)
            answer = self.owner_answer(number, prior["attempt"], approval, comments)
            # Keep the verified answer visible even if many comments arrived after it.
            comments = [comment for comment in comments if comment is not answer] + [answer]
        existing = self.existing_pr(number)
        if existing:
            self.store.put(number, "done", prior["attempt"] if prior else 1,
                           f"issue-{number}", "Existing open PR.", pr=existing)
            return {"issue": number, "status": "done", "pr": existing}
        attempt = prior["attempt"] + 1 if prior else 1
        thread_id = prior["thread_id"] if resumed else None
        self.store.put(number, "running", attempt, f"issue-{number}", thread_id=thread_id)
        phase = "codex login"
        try:
            self.authenticate_codex()
            phase = "worktree preparation"
            if comments is None:
                comments = self.comments(number)
            worktree = self.worktree(number)
            prompt = self.prompt(issue, comments, resumed)
            phase = "codex execution or result validation"
            result, thread_id = self.codex(worktree, prompt, thread_id)
            phase = "issue state verification"
            self.state(self.issue(number))
            if result["status"] == "question":
                phase = "question handoff"
                marker = f"<!-- bsf-runner-question issue:{number} attempt:{attempt} -->"
                if not defer_question:
                    self.comment_once(number, marker, result["question"][:1000])
                    self.change_state(number, "Waiting for you")
                self.store.put(number, "question", attempt, f"issue-{number}",
                               result["question"], thread_id=thread_id)
                return {"issue": number, "status": "question"}
            phase = "verify and publish changes"
            pr, checks = self.verify_and_publish(number, worktree, result)
            self.store.put(number, "done", attempt, f"issue-{number}", checks,
                           thread_id=thread_id, pr=pr)
            return {"issue": number, "status": "done", "pr": pr}
        except (RunnerError, subprocess.TimeoutExpired, ValueError, OSError) as exc:
            reason = str(exc) if isinstance(exc, CodexMissing) else type(exc).__name__
            print(f"Issue #{number} stopped in {phase}: {reason}", file=sys.stderr, flush=True)
            marker = f"<!-- bsf-runner-stuck issue:{number} attempt:{attempt} -->"
            try:
                self.comment_once(number, marker,
                                  "The local coding job stopped. Review the runner log and job status before retrying.")
                self.change_state(number, "Stuck")
            except (RunnerError, OSError):
                pass  # The local job record still shows the failure if GitHub is unavailable.
            self.store.put(number, "stuck", attempt, f"issue-{number}",
                           f"{phase}: {type(exc).__name__}", thread_id=thread_id)
            return {"issue": number, "status": "stuck", "reason": type(exc).__name__}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Local Basic B coding runner")
    parser.add_argument("action", choices=["once", "serve", "serve-http", "status", "recover"])
    parser.add_argument("--repo", default="PSchaufuss/business-software-factory")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--model", default=DEFAULT_CODING_MODEL,
                        help="Codex model for coding jobs (default: %(default)s)")
    parser.add_argument("--interval", type=int, default=30)
    parser.add_argument("--timeout", type=int, default=MAX_JOB_SECONDS)
    parser.add_argument("--windows-mxc", action="store_true",
                        help="Use the Windows MXC implementation for the workspace sandbox")
    parser.add_argument("--port", type=int, default=8765, help="Local HTTP runner port")
    args = parser.parse_args(argv)
    root = args.root.resolve()
    config = Config(root, args.repo, root / ".local/runner", args.model, args.timeout, args.windows_mxc)
    store = JobStore(config.state_dir / "jobs.sqlite")
    runner = Runner(config, store)
    try:
        if args.action == "status":
            print(json.dumps({"jobs": store.list(), "recent_events": store.events()}, indent=2))
            return 0
        with single_worker(config.state_dir / "worker.lock"):
            if args.action == "serve-http":
                from runner_http import http_server

                token = os.environ.get("BSF_RUNNER_HTTP_TOKEN", "")
                if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", token):
                    raise RunnerError("Set BSF_RUNNER_HTTP_TOKEN to a random URL-safe token (32–128 characters).")
                if not 1 <= args.port <= 65535:
                    raise RunnerError("The HTTP port must be between 1 and 65535.")

                def run_requested(issue: int, resume_attempt: int | None = None, *,
                                  retry_attempt: int | None = None) -> None:
                    worker_store = JobStore(config.state_dir / "jobs.sqlite")
                    try:
                        Runner(config, worker_store).run_once(
                            requested_issue=issue, resume_attempt=resume_attempt,
                            retry_attempt=retry_attempt, defer_question=True)
                    except RunnerError as exc:
                        print(f"Issue #{issue} was not started: {exc}", file=sys.stderr, flush=True)
                        raise
                    finally:
                        worker_store.close()

                with http_server(store, run_requested, token, args.port) as server:
                    print(f"Runner HTTP listening on 127.0.0.1:{args.port}", flush=True)
                    try:
                        server.serve_forever()
                    except KeyboardInterrupt:
                        pass
                return 0
            if args.action == "recover":
                for job in store.running():
                    issue = job["issue"]
                    # Explicit recovery avoids repeating a possibly still-running coding job.
                    runner.change_state(issue, "Stuck")
                    store.put(issue, "stuck", job["attempt"], job["branch"],
                              "Operator recovered interrupted job.", job["thread_id"])
                print(json.dumps({"recovered": True}))
                return 0
            if args.action == "serve" and not 5 <= args.interval <= 300:
                raise RunnerError("Poll interval must be between 5 and 300 seconds.")
            while True:
                print(json.dumps(runner.run_once()))
                if args.action == "once":
                    return 0
                time.sleep(args.interval)
    except RunnerError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    finally:
        store.close()


if __name__ == "__main__":
    raise SystemExit(main())
