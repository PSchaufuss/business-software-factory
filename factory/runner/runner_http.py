"""Loopback HTTP trigger, resume and status for the runner."""

import hmac
import json
import re
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer


RESULT_LIMIT = 50


@contextmanager
def http_server(store, run, token, port):
    active_issue = None
    active_job = None

    class Handler(BaseHTTPRequestHandler):
        timeout = 5

        def log_message(self, format, *args):
            pass

        def send_json(self, status, payload):
            data = json.dumps(payload).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def dispatch(self, start):
            nonlocal active_issue, active_job
            supplied = self.headers.get("Authorization", "").encode("latin-1")
            if not hmac.compare_digest(supplied, f"Bearer {token}".encode("ascii")):
                self.send_json(401, {"error": "authorization_required"})
                return
            if not start and self.path == "/results":
                jobs = store.recent_results(RESULT_LIMIT + 1)
                results = []
                for job in jobs[:RESULT_LIMIT]:
                    result = {key: job[key] for key in
                              ("issue", "status", "attempt", "branch", "pr", "updated_at")}
                    if job["status"] == "question":
                        result["question"] = job["detail"]
                    results.append(result)
                self.send_json(200, {"results": results, "truncated": len(jobs) > RESULT_LIMIT})
                return
            path = r"/jobs/([1-9][0-9]{0,9})"
            if start:
                path += r"(?:/(resume|retry)/([1-9][0-9]{0,8}))?"
            match = re.fullmatch(path, self.path)
            if not match:
                self.send_json(404, {"error": "not_found"})
                return
            issue = int(match[1])
            action = match[2] if start else None
            previous_attempt = int(match[3]) if action else None
            if active_issue == issue and not active_job.done():
                self.send_json(202 if start else 200, {"issue": issue, "status": "running"})
                return
            job = store.get(issue)
            if job and (previous_attempt is None or job["attempt"] > previous_attempt):
                self.send_json(200, {
                    key: job[key] for key in ("issue", "status", "attempt", "branch", "pr")
                })
                return
            expected_status = {"resume": "question", "retry": "stuck"}.get(action)
            if expected_status and (
                    not job or job["status"] != expected_status or job["attempt"] != previous_attempt):
                self.send_json(409, {"issue": issue, "error": "job_attempt_mismatch"})
                return
            if active_issue == issue and previous_attempt is None:
                self.send_json(409, {"issue": issue, "error": "job_not_started"})
                return
            if not start:
                self.send_json(404, {"error": "not_found"})
                return
            if (active_job and not active_job.done()) or store.running():
                self.send_json(409, {"error": "worker_busy"})
                return
            active_issue = issue
            if action == "resume":
                active_job = executor.submit(run, issue, previous_attempt)
            elif action == "retry":
                active_job = executor.submit(run, issue, retry_attempt=previous_attempt)
            else:
                active_job = executor.submit(run, issue)
            self.send_json(202, {"issue": issue, "status": "accepted"})

        def do_GET(self):
            self.dispatch(start=False)

        def do_POST(self):
            self.dispatch(start=True)

    with ThreadPoolExecutor(max_workers=1) as executor:
        with HTTPServer(("127.0.0.1", port), Handler) as server:
            yield server
