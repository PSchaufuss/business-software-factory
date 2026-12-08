# Exam requirements checklist

Source: [official final project, version 2, 25 November 2026](https://vogelsang.github.io/AI-Agenter-E2026-public/projects/factory-project.html). Checked on 4 December 2026. A checked box requires observable evidence, not merely a design.

For a synthetic Basic A demonstration, see the [factory walkthrough](demo-walkthrough.md).

## Basic A

- [x] One repository contains the factory foundation and a separate product case folder.
- [x] GitHub Issues have the required state labels (no workflow uses them yet).
- [ ] n8n polls for new Ideas and refines them with a user-designed AI prompt and fixed specification template.
- [ ] Refinement is posted as an issue comment; owner feedback can trigger another refinement.
- [ ] Only the owner moves a task to Approved.
- [ ] n8n moves an Approved task to Building; owner manually starts the coding agent on `issue-N`.
- [ ] The agent asks the owner in its session rather than guessing.
- [ ] A pull request contains a work summary and available test results; n8n moves it to Your QA.
- [ ] n8n detects merge or closure and moves the issue to Done; nothing merges without owner review.

## Basic B

- [ ] A custom runner starts one owner-authored Approved issue at a time and responds to n8n promptly.
- [ ] The runner starts the coding agent programmatically on `issue-N`, retains job status, and enforces 30 minutes.
- [ ] The runner returns `done`, `question`, or `stuck`; n8n polls for results and opens a PR when appropriate.
- [ ] Questions appear on issues; an owner answer permits a controlled resume.
- [ ] Failures and timeouts become Stuck; only the owner retries or drops the issue.

## Advanced tier

- [ ] Runner independently verifies a code change and real test results, and flags changes to existing tests or `.github/`.
- [ ] Coding agent is isolated; runner retains GitHub credentials and handles pushes. Verify model authentication compatibility before claiming this.
- [ ] Optional extensions, if chosen, are justified and evaluated individually.

## Submission and evaluation

- [ ] Working factory, version-controlled n8n workflows, and custom runner.
- [ ] Architecture diagram, owner-designed specification template, and owner-designed AI refinement prompt.
- [ ] At least five real factory tasks with corresponding Issues and pull requests.
- [ ] Observations of successes, questions, failures, retries, human intervention, and time are recorded without fabrication.
- [ ] Report of no more than five pages covers architecture, coding agent/model and cost, template, prompt and example output, implementation, evaluation, permissions, limitations, and future work.
- [ ] Repository checked for sensitive content and made public for submission through WISEflow.
- [ ] Oral demonstration shows the architecture, workflows, prompt, task flow, and human control.

The official page gives a mid-December submission window but not a precise due date. Confirm it in WISEflow.
