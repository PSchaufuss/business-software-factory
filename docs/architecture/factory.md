# Factory architecture

```mermaid
flowchart LR
  Owner[Owner] -->|writes and approves| GH[(GitHub Issues and PRs)]
  GH <-->|polling, labels, comments| N[n8n]
  N -->|approved job| R[Python runner, Basic B]
  R -->|bounded invocation| C[Codex CLI]
  C -->|code changes| R
  R -->|branch push| GH
  N -->|result handling| GH
  GH -->|reviewed tasks| App[Laravel product case]
  App <--> DB[(PostgreSQL product data)]
```

## Ownership

| Component | Authoritative for | Not authoritative for |
| --- | --- | --- |
| GitHub | Exam tasks, labels, comments, branches, PRs | Product customer records |
| n8n | Workflow coordination and AI refinement execution | Approval, product business rules, durable runner jobs |
| Runner | Job lifecycle, concurrency, timeouts, execution results | Human approval, product data |
| Laravel | Product rules and application API/UI | Factory issue state |
| PostgreSQL | Laravel product records | GitHub task state |

No Neo4j or customer-facing AI is required for the initial exam loop. If added later, Neo4j is derived memory rather than an approval source.

## State rules

`Ideas -> Refining -> Ready for approval -> Approved -> Building -> Your QA -> Done` is the successful path. Owner comments can return Ready for approval to Refining. In Basic B, a question moves Building to Waiting for you, and an owner answer returns it to Approved. A failure or 30-minute timeout moves Building to Stuck; only the owner retries or closes it. A review comment may return Your QA to Approved. Exactly one state label should be present. Only the owner sets Approved or merges.

Basic A handles coding-agent questions in the manual agent session. Waiting for you and Stuck are Basic B states.

## Initial domain sketch

The product case may use `Company`, `Contact`, `Inquiry`, `Project`, `Requirement`, `RequirementAssessment`, `Clarification`, `IntegrationDependency`, `Estimate`, `DevelopmentTask`, `Approval`, `AIUsageRecord`, and `AuditEvent`. These are conceptual responsibilities, not a schema commitment. A requirement approval must refer to a specific requirement version; reassessment is needed after material changes.
