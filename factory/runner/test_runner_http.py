import http.client
import json
import threading
import unittest
from unittest.mock import Mock

from runner_http import http_server


class RunnerHttpTests(unittest.TestCase):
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
