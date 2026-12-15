# Local coding runner (Basic B)

This is the first local worker for the factory. The published n8n dispatch workflow moves an owner-approved Issue to `Building`. The runner then starts one bounded Codex CLI coding job, records its outcome in local SQLite, and hands the result back through GitHub. It does not import or publish n8n workflows. It does not set `Approved` or merge PRs.

## Prerequisites

- Run from the repository root on a machine with Git, GitHub CLI (`gh`), Codex CLI, Python 3.13, Node.js, and Docker when a Laravel change needs its tests. The runner must be able to invoke these tools from its own environment; use the full Python executable path to start it if `python` is not on `PATH`.
- Sign in with `gh auth login` to an account that can read Issues and create branches and PRs in `PSchaufuss/business-software-factory`. Check with `gh auth status`.
- Sign in to Codex CLI with ChatGPT, then check `codex login status`. The runner rejects other login modes and removes `OPENAI_API_KEY` and `CODEX_API_KEY` from the Codex child process. A ChatGPT subscription has its own usage limits; this does not guarantee that every future CLI configuration has the same billing behavior.
- Use only synthetic Issues while evaluating this worker. Issue #17 describes this first runner; do not make it `Building` merely to test the runner itself.

The runner only reads `Building` Issues with exactly one factory state label and verifies that the repository owner created the Issue and previously applied `Approved`. It fails closed if multiple Issues are `Building`. The Issue title, body, and comments are passed as untrusted task data. A GitHub Issue cannot choose a local path, model, command, or repository.

## Local commands

```powershell
python factory/runner/runner.py status
python factory/runner/runner.py once
python factory/runner/runner.py serve --interval 30
python factory/runner/runner.py recover
```

`once` handles at most one eligible Issue. `serve` polls until stopped and holds a local single-worker lock. Keep it running in a local terminal for the first live trial; automatic startup is a separate setup step. `status` shows current jobs and the 50 newest local events. SQLite and worktrees are under ignored `.local/runner/` and `.runner-worktrees/`. Do not delete these directories while a job is active.

`serve` first checks GitHub on startup and repeats the check at the configured interval. n8n assigns the `Building` label, which makes the Issue eligible for the runner's next check.

### Optional HTTP handoff

Set `BSF_RUNNER_HTTP_TOKEN` to a random URL-safe token of 32–128 characters using local secret storage. Start `python factory/runner/runner.py serve-http` to listen on `127.0.0.1:8765`. Send an `Authorization: Bearer <token>` header with every request. Use the same token only in the intended local caller. The HTTP mode shares its worker lock and SQLite state with the polling mode.

| Request | Response |
| --- | --- |
| `POST /jobs/17` with no body | `202` when accepted. The worker checks that #17 is the only eligible Building Issue and verifies the owner checks before running Codex. |
| `GET /jobs/17` | `200` with running or stored job status, or `404` for an unknown job. Stored results include the attempt, branch and PR number when available. |
| `POST /jobs/17/resume/1` | Requests a resume of question attempt 1. The worker checks for the posted question, a later owner answer and fresh approval. Repeated requests for an already resumed attempt report the newer job. |
| `POST /jobs/17/retry/1` | Requests a new session after stuck attempt 1. The worker verifies that the owner applied Approved after the failure. |
| `GET /results` | `200` with up to 50 latest terminal jobs and a `truncated` indicator. Results include Issue, attempt, branch, status, timestamp, PR number when available, and question text for `question`. |
| Repeated POST for the same Issue | Reports the running or stored job without scheduling another attempt. |
| POST while another Issue is running | `409 worker_busy`. |
| Worker stops before recording a job | `409 job_not_started` for the latest rejected dispatch. Check GitHub eligibility or the runner setup before restarting the HTTP listener. |

In HTTP mode the runner saves questions for the n8n collector to post with a question marker and the `Waiting for you` label. After the question has been posted, the owner replies with a comment beginning `BSF answer:` and then reapplies `Approved`. After dispatch moves it to `Building`, the start workflow requests a resume for the recorded question attempt. The runner validates that both the question and reply came from the owner account and that approval follows the question and is no earlier than the answer. It reuses the saved Codex session and the same branch. The results endpoint can repeat the latest result on later reads. PR and failure writes still happen in the runner. Keep the listener bound to loopback.

On Windows, verify `codex --version` and `codex login status` in the same terminal that will run Python. If the desktop app is installed but the terminal cannot find the command, use the [standalone Codex CLI Windows installer](https://github.com/openai/codex#installing-and-running-codex-cli) and start a fresh terminal. A failed job stays `Stuck` until the owner addresses the cause and replaces `Stuck` with `Approved`. The start workflow then requests a new attempt on the same Issue branch. The original failure remains in local job events.

If the default Windows sandbox cannot launch shell commands, check whether [MXC is supported](https://learn.chatgpt.com/docs/windows/windows-sandbox#mxc-compatibility) in the intended worktree. On a host where the probe passes, run `python factory/runner/runner.py serve-http --windows-mxc`. The flag explicitly selects the MXC implementation for initial and resumed Codex jobs and keeps the `workspace-write` sandbox.

## Model choices

| Role | Model | Where to configure it |
| --- | --- | --- |
| Idea refinement and owner feedback | GPT-6 Luna | The existing n8n Responses API request uses `gpt-6-luna` for both workflows. It is an economical choice for a bounded task with structured output. |
| Coding | GPT-6.2 Sol | The runner passes `gpt-6.2-sol` to Codex CLI by default. It balances coding and testing ability against subscription usage. Use `--model gpt-6.2-astra` when you deliberately want to run a difficult task with a stronger model. |
| Manual security review | GPT-6.2 Astra, Light | Select Astra with Light reasoning in a fresh ChatGPT Work session. Move to Medium for a review that needs closer analysis. Record the model and reasoning effort you actually selected alongside the report. |

The local n8n workflow uses the API credential configured in n8n. Coding jobs use the signed-in Codex CLI. The manual review uses the ChatGPT Work session you select. Keep the model and diff fixed when comparing the effect of owner feedback. See [model selection](https://developers.openai.com/api/docs/guides/model-selection) and [ChatGPT Work and Codex availability](https://learn.chatgpt.com/docs/pricing#feature-availability).

Each Codex call has a 30-minute upper bound; setup, checks, and GitHub handoff add time. An interrupted `running` record blocks further jobs. Inspect the terminal and GitHub state before invoking `recover`; recovery marks the Issue `Stuck` and does not repeat the coding call. Only the owner decides whether to retry by setting `Approved` for n8n dispatch. The runner never assumes an AI response grants approval.

## Handoff and inspection

| Outcome | Local record | GitHub result | Owner action |
| --- | --- | --- | --- |
| Coding agent asks a question | `question` | Comment, `Waiting for you` | Reply with `BSF answer:`, then apply `Approved` yourself so dispatch can resume the job. |
| Coding job fails or times out | `stuck` | Generic comment, `Stuck` when GitHub is reachable | Inspect the local status and logs; decide whether to retry. |
| Coding job finishes | `done` | Non-draft PR from `issue-N` to `main` | Review PR and checks; existing n8n workflow moves the Issue to `Your QA`. Owner merges or sends feedback. |

The runner checks staged whitespace, scans newly added lines for a few common secret formats, runs workflow tests for `factory/` changes, runs runner unit tests for `factory/runner/` changes, and runs Laravel tests through Docker for `applications/client-portal/` changes. Docker tests install Composer packages in the ignored worktree and use the local root `.env` only for Compose configuration; the PHP tests use in-memory SQLite. These are limited automated checks. The owner still reviews the diff, functionality, security, and test evidence before merging. A GitHub or local command failure stops the job; the local record remains available even if a GitHub comment or label update fails.

Run the no-AI tests with:

```powershell
python -m unittest discover -s factory/runner -p 'test_*.py' -v
```

Role instructions are kept in [the coding prompt](agents/coder.md) and [the security prompt](agents/security.md). The coding runner loads its prompt when it prepares a job. For security, prepare a new packet after editing the prompt as described in the [manual review guide](SECURITY-REVIEW.md). Dependency and product roles, a dashboard, and vector and graph retrieval are later capabilities.

This first worker uses Codex CLI's local workspace sandbox and a role prompt. The CLI may still inherit access to local user files or credentials outside the worktree, depending on host sandbox support and CLI configuration. It is suitable for a supervised trial with synthetic tasks, not unattended work with real customer data. A stronger isolation boundary is required before that expansion.
