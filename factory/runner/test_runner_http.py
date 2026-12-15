import http.client
import json
import threading
import unittest
from unittest.mock import Mock

from runner_http import http_server


class RunnerHttpTests(unittest.TestCase):
    def test_resume_endpoint_uses_expected_attempt_and_deduplicates(self):
        token = "fake_test_token_without_real_credentials"
        records = {17: {"issue": 17, "status": "question", "attempt": 1,
                        "branch": "issue-17", "pr": None},
                   18: {"issue": 18, "status": "stuck", "attempt": 1,
                        "branch": "issue-18", "pr": None}}
        store = Mock(get=records.get, running=lambda: [])

        def finish(issue, attempt=None, *, retry_attempt=None):
            attempt = attempt if retry_attempt is None else retry_attempt
            records[issue] = dict(records[issue], status="done", attempt=attempt + 1, pr=42)

        run = Mock(side_effect=finish)

        def post(server, path):
            conn = http.client.HTTPConnection(*server.server_address, timeout=5)
            try:
                conn.request("POST", path, headers={"Authorization": f"Bearer {token}"})
                response = conn.getresponse()
                return response.status, json.loads(response.read())
            finally:
                conn.close()

        with http_server(store, run, token, 0) as server:
            worker = threading.Thread(target=server.serve_forever)
            worker.start()
            try:
                self.assertEqual(post(server, "/jobs/17")[1]["status"], "question")
                self.assertEqual(post(server, "/jobs/17/resume/2")[0], 409)
                self.assertEqual(post(server, "/jobs/17/resume/1")[0], 202)
            finally:
                server.shutdown()
                worker.join()
        with http_server(store, run, token, 0) as server:
            worker = threading.Thread(target=server.serve_forever)
            worker.start()
            try:
                self.assertEqual(post(server, "/jobs/17/resume/1")[1]["pr"], 42)
                self.assertEqual(post(server, "/jobs/18/resume/1")[0], 409)
                self.assertEqual(post(server, "/jobs/18/retry/1")[0], 202)
            finally:
                server.shutdown()
                worker.join()
        self.assertEqual(records[18]["attempt"], 2)
        self.assertEqual(run.call_args_list[0].args, (17, 1))
        self.assertEqual(run.call_args_list[1].kwargs, {"retry_attempt": 1})

    def test_collect_results_is_authenticated_bounded_and_read_only(self):
        token = "fake_test_token_without_real_credentials"
        fixture = {"issue": 17, "status": "question", "attempt": 1, "branch": "issue-17",
                   "pr": None, "updated_at": "2026-12-15T12:00:00Z",
                   "detail": "Which fictional bakery page?", "thread_id": "private-session"}
        done = dict(fixture, issue=18, status="done", branch="issue-18", pr=39)
        stuck = dict(fixture, issue=19, status="stuck", branch="issue-19")
        store = Mock(recent_results=Mock(return_value=[fixture, done, stuck]))
        run = Mock()
        with http_server(store, run, token, 0) as server:
            worker = threading.Thread(target=server.serve_forever)
            worker.start()
            conn = http.client.HTTPConnection(*server.server_address, timeout=5)

            def request(method="GET", authenticated=True):
                headers = {"Authorization": f"Bearer {token}"} if authenticated else {}
                conn.request(method, "/results", headers=headers)
                response = conn.getresponse()
                return response.status, json.loads(response.read())

            try:
                self.assertEqual(request(authenticated=False)[0], 401)
                self.assertEqual(request(method="POST")[0], 404)
                status, body = request()
                self.assertEqual(status, 200)
                self.assertFalse(body["truncated"])
                self.assertEqual(body["results"][0]["question"], fixture["detail"])
                self.assertEqual(body["results"][1]["pr"], 39)
                self.assertEqual(body["results"][2]["status"], "stuck")
                for result in body["results"]:
                    self.assertNotIn("thread_id", result)
                    self.assertNotIn("detail", result)
                store.recent_results.return_value = [fixture] * 51
                status, body = request()
                self.assertEqual(status, 200)
                self.assertTrue(body["truncated"])
                self.assertEqual(len(body["results"]), 50)
                store.recent_results.assert_called_with(51)
                run.assert_not_called()
            finally:
                conn.close()
                server.shutdown()
                worker.join()

    def test_start_returns_before_worker_finishes_and_deduplicates(self):
        token = "fake_test_token_without_real_credentials"
        started = threading.Event()
        finish = threading.Event()
        jobs = {}
        store = Mock(get=jobs.get, running=lambda: [])

        def finish_job(issue):
            started.set()
            if not finish.wait(5):
                raise TimeoutError("Test did not release the fake worker")
            jobs[issue] = {"issue": issue, "status": "done", "attempt": 1,
                           "branch": f"issue-{issue}", "pr": 42}

        run = Mock(side_effect=finish_job)
        with http_server(store, run, token, 0) as server:
            worker = threading.Thread(target=server.serve_forever)
            worker.start()
            conn = http.client.HTTPConnection(*server.server_address, timeout=5)

            def request(method, issue, authenticated=True):
                headers = {"Authorization": f"Bearer {token}"} if authenticated else {}
                conn.request(method, f"/jobs/{issue}", headers=headers)
                response = conn.getresponse()
                return response.status, json.loads(response.read())

            try:
                self.assertEqual(request("POST", 17, False)[0], 401)
                self.assertEqual(request("POST", 17), (202, {"issue": 17, "status": "accepted"}))
                self.assertTrue(started.wait(5))
                self.assertEqual(request("GET", 17)[1]["status"], "running")
                self.assertEqual(request("POST", 17)[1]["status"], "running")
                self.assertEqual(request("POST", 18)[0], 409)
            finally:
                finish.set()
                conn.close()
                server.shutdown()
                worker.join()
        run.assert_called_once_with(17)

        with http_server(store, run, token, 0) as server:
            worker = threading.Thread(target=server.serve_forever)
            worker.start()
            conn = http.client.HTTPConnection(*server.server_address, timeout=5)
            try:
                self.assertEqual(request("GET", 17)[1]["pr"], 42)
                self.assertEqual(request("POST", 17)[1]["status"], "done")
                run.assert_called_once_with(17)
            finally:
                conn.close()
                server.shutdown()
                worker.join()
