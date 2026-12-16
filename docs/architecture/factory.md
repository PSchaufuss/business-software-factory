# Factory architecture

```mermaid
flowchart LR
  Owner["Owner"] <-->|"Issues, answers, approval and merge"| GH["GitHub<br/>Issues, pull requests and main"]
  GH <-->|"Polls and updates labels and comments"| N["n8n<br/>Local Docker"]
  N <-->|"Issue refinement and PR review"| AI["OpenAI API"]
  N <-->|"Local HTTP: start, resume and read results"| R["Python runner<br/>Windows host"]
  R <-->|"Runs agent and receives its result"| C["Codex CLI<br/>Issue branch and worktree"]
  R <-->|"Job status and attempts"| State[("SQLite")]
  R -->|"Checks changes, pushes branch and opens PR"| GH
  GH -.->|"Merged portal code"| App["Laravel / Livewire<br/>Client portal"]
  App <-->|"Reads and writes inquiries"| DB[("PostgreSQL")]
```

The owner approves the task in GitHub and decides whether to merge the pull request. n8n refines issues and starts or resumes approved jobs over authenticated local HTTP. The runner invokes Codex for one issue at a time, records attempts in SQLite, and runs its checks before pushing the branch and opening a pull request.

Collect Runner Results posts the agent's question to the issue and moves it to `Waiting for you`. PR to Your QA marks the issue for human review. Review Pull Request checks open factory pull requests every five minutes and posts an advisory comment on GitHub if the head commit lacks one. QA to Done updates the issue after the owner's merge.

The portal and PostgreSQL are the product case. The dashed arrow shows the source of the portal code after merge. The portal runs locally with Docker Compose.

## Ownership

| Component | Authoritative for | Not authoritative for |
| --- | --- | --- |
| GitHub | Factory tasks, labels, comments, branches, PRs | Product customer records |
| n8n | Workflow coordination, issue refinement, and advisory PR review | Approval, merge, product business rules, durable runner jobs |
| Runner | Job lifecycle, concurrency, timeouts, execution results | Human approval, product data |
| SQLite | Local runner status and attempt history | Issue approval or customer records |
| Laravel | Product rules and application API/UI | Factory issue state |
| PostgreSQL | Laravel product records | GitHub task state |

If Neo4j is added, it serves as derived memory rather than an approval source.

## State rules

`Ideas -> Refining -> Ready for approval -> Approved -> Building -> Your QA -> Done` is the successful path. Owner comments can return Ready for approval to Refining. In Basic B, a question moves Building to Waiting for you. The owner answers and sets Approved again to resume the job. A failure or 30-minute Codex timeout can move Building to Stuck. Exactly one state label should be present. Only the owner sets Approved or merges.

Basic A handles coding-agent questions in the manual agent session. Waiting for you and Stuck are Basic B states.

## Initial domain sketch

The product case may use `Company`, `Contact`, `Inquiry`, `Project`, `Requirement`, `RequirementAssessment`, `Clarification`, `IntegrationDependency`, `Estimate`, `DevelopmentTask`, `Approval`, `AIUsageRecord`, and `AuditEvent`. These are conceptual responsibilities, not a schema commitment. A requirement approval must refer to a specific requirement version; reassessment is needed after material changes.
