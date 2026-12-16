# n8n workflows

- [Task intake](task-intake) contains idea refinement, refinement after owner feedback, and Approved dispatch.
- [Runner](runner) contains the connection check, job start or resume, and result collection.
- [Review and completion](review-completion) contains PR to QA, AI PR review, and QA to Done.

Each folder keeps the n8n JSON imports with their generators and tests. Run commands below from the repository root.

## Idea refinement workflow

`task-intake/n8n-idea-refinement-workflow.json` is the reviewable n8n export for Issue #3. It is generated from
`task-intake/build-n8n-idea-refinement.mjs` and the owner-reviewed prompt and specification template
in `factory/prompts/` and `factory/templates/`. The export is inactive and contains no
credentials.

### Behavior

Every five minutes, the workflow lists up to 100 open Issues in this repository whose
only factory state is `Ideas`. It excludes pull requests, checks each candidate's
comments for a prior draft marker, and chooses the oldest candidate without one.
It changes that Issue to `Refining` and then asks
OpenAI `gpt-6-luna` for a JSON specification using the reviewed prompt and template.
The request uses low reasoning effort, at most 2,500 output tokens, and does not
store the response through the API. A validation step renders the fixed sections
as a draft comment. Only after the comment is posted does the workflow change the
state to `Ready for approval`.

The workflow never applies `Approved`, starts a coding agent, or merges. A failed
GitHub request, incomplete AI response, or invalid specification stops the n8n
execution. The Issue remains in `Ideas` if the failure occurred before the
`Refining` transition, or in `Refining` if it occurred afterward. Review the
failed execution and the Issue before manually resetting it to `Ideas` for a retry.
The hidden comment marker prevents duplicate drafts on a repeated poll. A previously
drafted Issue that was relabeled `Ideas` no longer blocks later candidates. If a
candidate has invalid input, the execution fails visibly before an AI call; the
owner must correct or relabel that Issue before later candidates can proceed.

### Before the owner imports it

1. Review the export, prompt, and template in the pull request. Only the owner
   imports the JSON into the existing local n8n instance. Do not activate it yet.
2. Create a GitHub credential in n8n with access only to this repository's Issues
   (read and write). Select it in every GitHub HTTP Request node.
3. Create an OpenAI project key for BSF and store it as an OpenAI credential in n8n.
   Select it in `Refine with OpenAI`. Never put keys in this repository or an Issue.
4. Confirm the OpenAI project permits `gpt-6-luna` and configure the desired spend
   limit in the OpenAI project or key settings.
5. Create one synthetic Issue labeled `Ideas` for a manual trial. Run the workflow
   once with `Manual test`, inspect the comment and state, then run it a second
   time to check that no duplicate comment appears. For queue handling, use two
   synthetic Ideas, one with an existing draft marker, and confirm the other is
   selected. Only activate the schedule after this trial and explicit authorization
   for paid calls.

If an older version is already imported, the updated JSON does not modify it.
Keep the existing workflow inactive, import the reviewed replacement as a separate
inactive workflow, select the existing GitHub and OpenAI credentials in its request
nodes, and run a manual trial. Activate only one copy after verification; archive
the older copy after the replacement is working.

The n8n instance must remain local. The workflow sends Issue text and selected
owner comments to OpenAI when executed with credentials. It processes one Issue
per run and rejects Issues longer than 12,000 characters or with more than 100
comments. The first 100 open Ideas are considered per poll; more require
pagination in a later version. Checking comments makes one GitHub API request
per candidate before the single OpenAI call. It is not designed for parallel
executions; keep a single active copy and the five-minute interval.
GitHub's label update API has no compare-and-swap protection, so the owner should
not edit an Issue's state while that Issue is actively being refined.

### Regenerate and test

From the repository root:

```powershell
node factory/workflows/task-intake/build-n8n-idea-refinement.mjs
node --test factory/workflows/task-intake/n8n-idea-refinement.test.mjs
```

These tests exercise the embedded Code nodes with synthetic data and check the
export structure. They do not prove that the imported nodes, credentials, or live
GitHub/OpenAI calls work. The separate factory GitHub Actions workflow regenerates
the export and runs these tests on relevant pull requests. Record live results
after the owner's manual import.

## Approved task dispatch (Issue #7)

`task-intake/n8n-approved-dispatch-workflow.json` is a separate, inactive export generated by
`task-intake/build-n8n-approved-dispatch.mjs`. It requires the existing GitHub credential, but
does not use OpenAI or any other paid AI service. It never starts a coding agent.

Every five minutes, it lists open `Approved` and `Building` Issues. If any Issue is
already `Building`, it stops. Otherwise, it selects the `Approved` Issue with the
earliest GitHub creation timestamp, breaking a tie with the issue number. It
excludes pull requests, re-reads the selected Issue, and requires exactly one
factory state label before proceeding. The state labels are `Ideas`, `Refining`,
`Ready for approval`, `Approved`, `Building`, `Waiting for you`, `Stuck`, `Your QA`,
and `Done`.

The workflow checks for a hidden handoff marker in the Issue comments and posts
one comment if absent. It re-reads the Issue before replacing `Approved` with
`Building`, preserving ordinary labels. A repeated poll does not add another
handoff comment. The comment says the task was *selected* for Building because
the label update happens afterward. If the label update fails, the comment remains
as a visible trace and the next poll can retry without duplicating it.

### Owner setup in local n8n

1. Review the export in the pull request. Import
   `factory/workflows/task-intake/n8n-approved-dispatch-workflow.json` into the existing local
   n8n instance at `http://localhost:5678`. Keep the imported workflow unpublished
   during setup.
2. In each GitHub HTTP Request node (`List Approved`, `List Building`,
   `Re-read Approved`, `List Handoff Comments`, `Post Handoff Comment`,
   `Re-read Before Building`, and `Set Building`), select the existing BSF GitHub
   credential. Its fine-grained token needs access to this repository with Issues
   **Read and write** and Metadata **Read-only**. The credential may be restricted
   to `api.github.com` in n8n's Allowed HTTP Request Domains setting. No new
   OpenAI credential or API key is needed.
3. Use synthetic Issues to test. First, keep one synthetic Issue labeled
   `Building` and another `Approved`; run `Manual test` and confirm neither
   changes. Then clear `Building` and run the test again; confirm the oldest
   `Approved` Issue becomes `Building`, retains its ordinary labels, and has one
   handoff comment. Run it again and confirm that no duplicate appears. Test two
   `Approved` Issues to confirm that only the oldest advances.
4. Inspect the n8n execution and GitHub labels/comments. Publish only after the
   manual trial. Keep exactly one published copy of this dispatch workflow.

The workflow only lists the first 100 Issues per state. It fails before dispatch
if either list reaches 100 entries; pagination is needed at that scale. It is not
designed for parallel executions. Keep the five-minute schedule and do not run a
manual test while a scheduled execution is active. GitHub label updates do not
offer compare-and-swap protection, so avoid editing the selected Issue during the
transition.

### Failure and recovery

Failed requests and invalid states appear in the n8n failed execution. After an
Issue has been selected, the workflow also attempts to post a generic failure
comment on that Issue. The comment contains no raw API error or secret. If GitHub
is unavailable, that attempt fails too; inspect the n8n execution. Open the
workflow's **Executions** tab, identify the failed node, and inspect the Issue's
current label and comments before retrying. If a handoff comment exists while the
Issue is still `Approved`, fix the request or credential problem and rerun; the
marker prevents another comment. If the Issue is already `Building`, do not reset
it merely to retry the workflow; the owner can start the coding agent manually.
If either list request fails before an Issue is selected, the failure appears
only in n8n because there is no affected Issue to comment on.

Regenerate and test from the repository root:

```powershell
node factory/workflows/task-intake/build-n8n-approved-dispatch.mjs
node --test factory/workflows/task-intake/n8n-approved-dispatch.test.mjs
```

These tests use synthetic API responses. The owner must verify the imported
workflow's credentials, nodes, and live behavior in local n8n.

## Owner feedback refinement (Issue #9)

`task-intake/n8n-feedback-refinement-workflow.json` is a separate, inactive export generated
by `task-intake/build-n8n-feedback-refinement.mjs`. It complements the existing Ideas
refinement workflow. Do not replace the published Ideas workflow with this file.

Every five minutes, it lists open Issues whose sole factory state is
`Ready for approval`, excluding pull requests. It reads their comments and looks
for owner comments after the latest AI draft. Draft and automation comments are
identified by hidden `bsf-` markers and ignored, even when the GitHub token makes
them appear under the owner's account. It chooses the oldest eligible Issue and
processes at most one revision per run. With no new owner feedback, it stops
before changing state or calling OpenAI.

Before changing state, it re-reads both the Issue and comments. It then moves the
Issue to `Refining`, sends only the Issue, latest draft, selected owner feedback,
and reviewed template to the same `gpt-6-luna` request used by the Ideas workflow,
validates the structured output, posts a revised draft with a stable feedback ID
marker, and returns the Issue to `Ready for approval`. It never sets `Approved`.
Any GitHub or AI failure stops the execution visibly in n8n. A failure after the
first state update may leave the Issue in `Refining`; the owner must inspect the
execution and Issue before resetting it for a retry.

### Owner setup in local n8n

1. Review the export in the pull request. After merge, manually import
   `factory/workflows/task-intake/n8n-feedback-refinement-workflow.json` into the existing
   local n8n at `http://localhost:5678`. Leave it unpublished during setup.
2. Select the existing BSF GitHub credential in every GitHub HTTP Request node:
   `List Ready Issues`, `List Candidate Comments`, `Re-read Ready`,
   `Re-read Comments`, `Re-read Before Refining`, `Set Refining`,
   `Re-read Before Draft`, `Post Revised Draft`, `Re-read Before Ready`, and
   `Set Ready for Approval`. It needs repository Issues **Read and write** and
   Metadata **Read-only**. Select the existing BSF OpenAI credential in
   `Refine with OpenAI`. No new key is required. The model is `gpt-6-luna`, with
   low reasoning effort, at most 2,500 output tokens, and `store: false`.
3. Use a synthetic Issue with an existing refinement draft and the sole state
   `Ready for approval`. Run `Manual test` without a new owner comment. The
   execution should stop at `Select Feedback` with no OpenAI call. Add one owner
   comment that asks for a small revision and run again. Inspect the new versioned
   draft and confirm that the Issue returns to `Ready for approval` without an
   `Approved` label. Run a third time and confirm there is no duplicate draft or
   new paid call. Close the synthetic Issue after recording the results.
4. Publish one copy only after the manual checks pass. Keep the existing Ideas
   refinement workflow published as a separate workflow.

The first 100 open Ready Issues and first 100 comments per candidate are checked.
If either limit is reached, the workflow fails rather than silently ignoring
newer data. It is not designed for parallel executions; do not run `Manual test`
while its schedule is processing. GitHub label updates have no compare-and-swap
protection, so avoid editing an Issue's state while it is being refined.

Regenerate and test from the repository root:

```powershell
node factory/workflows/task-intake/build-n8n-feedback-refinement.mjs
node --test factory/workflows/task-intake/n8n-feedback-refinement.test.mjs
```

These tests use synthetic data and do not prove that the imported nodes,
credentials, or live GitHub/OpenAI calls work. Record the owner's live test
results separately.

## Pull request QA and completion (Basic A)

`review-completion/n8n-pr-to-qa-workflow.json` and `review-completion/n8n-qa-to-done-workflow.json` are two separate,
inactive exports generated by `review-completion/build-n8n-pr-lifecycle.mjs`. They use GitHub only;
neither calls OpenAI nor starts a coding agent. They complete the observation side
of Basic A after the owner has started the coding agent manually.

`BSF - PR to Your QA` checks open `Building` Issues and open, non-draft PRs every
five minutes. A PR must originate in this repository from branch `issue-N`, target
`main`, and have a nonempty description. The oldest matching Issue is re-read,
the PR is re-read, and then the Issue moves to `Your QA`. Ordinary labels are
preserved. The workflow never merges the PR.

`BSF - QA to Done` checks open and closed `Your QA` Issues and all recent PRs.
It moves one Issue to `Done` if the owner closed the Issue, or if its matching
`issue-N` PR was closed or merged and no matching PR remains open. The Issue and,
when relevant, the closed PR are re-read before updating labels. An unmerged PR
closure is considered a dropped task; `Done` means the factory task ended, not
necessarily that code was merged. The workflow does not close an open Issue or
merge code. Both workflows require exactly one factory state label and fail
visibly in n8n when a selected Issue has conflicting states or an API request
fails.

### Owner setup and test

1. Review the two JSON exports in the pull request. After merge, import each
   JSON file as a separate workflow in local n8n. Keep both unpublished during
   setup. Select the existing BSF GitHub credential in every HTTP Request node.
   Its fine-grained token needs **Issues: Read and write**, **Pull requests:
   Read-only**, and the required **Metadata: Read-only** on this repository.
   The workflow does not need an OpenAI credential.
2. For `BSF - PR to Your QA`, use a synthetic open `Building` Issue and a
   non-draft PR from `issue-N` to `main` with a description. Run `Manual test`.
   Confirm the Issue becomes `Your QA`, its ordinary labels remain, and the PR
   remains open. Run again and confirm that no further Issue changes. A draft
   PR or a PR from a different branch should not be selected.
3. For `BSF - QA to Done`, close or merge the synthetic PR after owner review,
   then run `Manual test`. Confirm the Issue receives only `Done` as its factory
   state and that the workflow did not merge or close anything itself. Run again
   to check that no candidate remains. A closed synthetic `Your QA` Issue
   without a PR also exercises the explicit closure path.
4. Publish one copy of each only after the manual checks. Older closed Issues
   still labeled `Your QA` are eligible for reconciliation on the first run;
   inspect those Issues before publishing. Do not run manual tests while a
   scheduled execution is active.

The list endpoints inspect at most 100 records. A full page fails visibly rather
than silently dropping candidates; pagination is needed at that scale. Matching
uses the `issue-N` branch convention and repository identity. GitHub label
updates do not provide compare-and-swap protection, so avoid editing an Issue's
state during the transition. These workflows do not yet implement the Basic B
runner, coding-agent questions, timeout handling, or automated PR creation.

Regenerate and test from the repository root:

```powershell
node factory/workflows/review-completion/build-n8n-pr-lifecycle.mjs
node --test factory/workflows/review-completion/n8n-pr-lifecycle.test.mjs
```

The tests use synthetic API responses. Live behavior, imported credentials, and
the exact GitHub permissions require the owner's manual test in local n8n.

## AI pull request review

Import [review-completion/n8n-pr-review-workflow.json](review-completion/n8n-pr-review-workflow.json)
as **BSF - Review Pull Request**. Publish just one copy after checking the credentials.
The **Every 5 minutes** trigger looks for open, non-draft PRs from this repository's
`issue-N` branches into `main`, with 1 to 20 changed files. It reviews at most one
eligible head commit per execution. An existing comment for that PR and head commit
skips the model call. The workflow rechecks the PR and comments before posting, then
confirms the GitHub response in **Verify Review Comment**. If posting times out, check
the PR and let the next scheduled run determine whether another attempt is needed.
The scheduled path requires the factory repository to contain only synthetic review
data. It stops before posting if the list or comment history exceeds one GitHub API
page of 100 results.

1. Select the local **GitHub API** credential in each HTTP Request node. Use a fine-grained token restricted to `PSchaufuss/business-software-factory` with **Issues: Read-only**, **Pull requests: Read and write**, and **Metadata: Read-only**. The write node posts a conversation comment on a PR.
2. In **OpenAI Review Model**, choose your existing OpenAI API credential for this local n8n instance, for example **OpenAI BSF Factory (Local)**. The default is **GPT-6.1 Terra** with **Use Responses API** enabled and the provider's default reasoning effort. Keep the Responses API enabled for tool calling. Running the agent uses the selected OpenAI API account. Changing the account requires selecting a different credential in this node.
3. For a manual preview, check that the Issue, recent comments, PR description and diff contain only synthetic test material. In **Select PR**, set `prNumber` to the PR number and `confirmSynthetic` to `true`. Choose a PR from this repository's `issue-N` branch to `main` with 1 to 20 modified files. A previously merged test PR is accepted. Manual previews leave their result in n8n.
4. Click **Execute workflow** from **Manual test**. For a credential check without a model call, execute **Prepare Review Context** first and inspect the resulting packet. In a full run, inspect **PR Review Agent** for the tool call and open **Review Report → Output** for the advisory Markdown, Issue and PR numbers, head commit, and input limitations.

The prompt is in **PR Review Agent → Options → System Message**. The source copy is [review-completion/pr-review-prompt.md](review-completion/pr-review-prompt.md). The single **Call n8n Workflow Tool** returns a bounded snapshot of the Issue, its recent discussion, and the PR evidence. The agent can only read that snapshot. The owner still approves, reviews, and merges pull requests.

The tool's **Source** must be fixed to **Define Below**. The separate **Workflow JSON** field reads the JSON string prepared by **Prepare Review Context**.
## Runner connection check

Import [runner/n8n-runner-connection-workflow.json](runner/n8n-runner-connection-workflow.json) as a separate draft named **BSF - Check Runner Connection**. It has a manual trigger and makes one authenticated GET to the local runner at an unused Issue number. It needs no GitHub or model credential.

1. Start the runner with `python factory/runner/runner.py serve-http` and set `BSF_RUNNER_HTTP_TOKEN` as described in the [runner guide](../runner/README.md). From Docker, n8n uses `host.docker.internal:8765` to reach the Windows host. The runner listens on Windows loopback.
2. In **Read Runner Status**, select a dedicated **Header Auth** credential. Set the header name to `Authorization` and its value to `Bearer <runner token>`, using the same token as the runner. Store the value in the credential rather than in the node or an export.
3. Use **Execute workflow**. Open **Verify Runner Connection → Output**. The expected output is `runnerReachable: true`, `credentialAccepted: true`, and `statusCode: 404`. The 404 is expected because the probe uses an unused job ID. A 401 means the runner rejected the credential.

Keep the probe unpublished. A successful result establishes that the n8n HTTP Request node can reach the runner and authenticate. A separate supervised workflow will be needed to start a coding job and handle its result.

## Start a Building job (Basic B)

[runner/n8n-start-building-job-workflow.json](runner/n8n-start-building-job-workflow.json) is an inactive export. **BSF - Dispatch Approved** still sets `Building`. This companion workflow checks the repository every minute when published and sends a POST to the runner for a single owner-created Issue whose only factory state is `Building`. The runner independently checks the owner approval event and prevents duplicate starts. The workflow does not modify GitHub.

For the first supervised trial, import it unpublished. Select the repository GitHub credential in **List Building Issues** and the runner Header Auth credential in **Start Runner Job**. Start the runner in HTTP mode. With the queue empty, a manual test should stop at **Select Building Issue**. When the owner is ready for a live test, they approve one synthetic Issue and wait for dispatch to set `Building`. Use the manual trigger and inspect **Verify Runner Acknowledgment**. An accepted response means the runner received the request. It does not show that coding has completed. After a temporary connection error, check the existing job before rerunning. The runner reports an existing job without starting another attempt.

Use the same runner Header Auth credential in **Read Prior Runner Job** and **Start Runner Job**. A first job is started as before. If the runner reports a question attempt, the workflow requests resume of that exact attempt. After the owner replies with `BSF answer:` and applies `Approved` again, the existing dispatch can set `Building`. The runner independently checks the answer and the new approval before reusing the agent session. Keep the start workflow unpublished during the supervised trial.

Regenerate the export with `node factory/workflows/runner/build-n8n-start-building-job.mjs` and check it with `node --test factory/workflows/runner/n8n-start-building-job.test.mjs`.

## Collect runner results (Basic B)

[runner/n8n-collect-runner-results-workflow.json](runner/n8n-collect-runner-results-workflow.json) is a separate inactive export. **BSF - Collect Runner Results** reads `GET /results` with the same Header Auth credential as the connection check. It produces one item per terminal Issue with status `done`, `question` or `stuck`. Done includes a PR number and question includes the question text. For a question matching the sole owner-created `Building` Issue, n8n posts one marked question comment and moves the Issue to `Waiting for you`. It reuses a matching comment on re-execution and skips the old result after an owner answer. The runner still handles PRs and failures itself.

Replace the previous draft exports for both **Start Building Job** and **Collect Runner Results** before restarting the HTTP runner. Choose the runner credential in **Read Runner Results** and an owner-authenticated GitHub credential with Issue read/write access in the five GitHub nodes. Use **Manual test** and inspect **Collect Results**. An empty store returns no output items. For a question, inspect **Verify Waiting State** and the comment on the Issue. Keep the collector unpublished during the supervised trial. Run a single collector at a time to avoid overlapping GitHub writes.

Regenerate with `node factory/workflows/runner/build-n8n-collect-runner-results.mjs` and run the simulated cases with `node --test factory/workflows/runner/n8n-collect-runner-results.test.mjs`. No model call is needed for those tests.
