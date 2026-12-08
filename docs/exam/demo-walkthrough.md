# Basic A factory demonstration

Use one synthetic GitHub Issue, for example `#N: Document an inquiry from Northstar Bakery`. The bakery and its inquiry are fictional. Show the Issue's labels and comments alongside the execution history in local n8n. Run each workflow manually for the demonstration; the five-minute schedules can perform the same checks when published.

1. **BSF - Refine Ideas:** The owner creates the Issue with the sole factory state `Ideas`. The workflow reads it, asks OpenAI to draft a task specification, posts the draft and questions as a comment, and moves the Issue to `Ready for approval`.
2. **BSF - Refine Owner Feedback:** The owner comments with a requested clarification. The workflow reads the new feedback, posts a revised draft, and returns the Issue to `Ready for approval`. The owner reviews that version and is the only person who applies `Approved`.
3. **BSF - Dispatch Approved:** With no other Issue in `Building`, the workflow selects the oldest approved Issue, posts a handoff comment, and moves it to `Building`. The owner starts a coding agent manually with the Issue and latest comments. The agent works on branch `issue-N` from current `main`, checks its change, and opens a non-draft PR to `main` with a summary and actual test results. Questions are resolved in the manual agent session rather than guessed.
4. **BSF - PR to Your QA:** The workflow finds the open PR from `issue-N` to `main` and moves the Issue to `Your QA`. The owner reviews the PR and tests the result. Only the owner decides whether to merge it.
5. **BSF - QA to Done:** After the owner merges or closes the PR, the workflow moves the Issue to `Done`. It does not merge or close the PR itself.

For each step, show the matching n8n execution and the resulting GitHub label, comment, or PR. A successful execution that finds no eligible Issue makes no transition. This is the current Basic A flow: coding-agent handoff is manual. The Basic B runner and customer-facing AI agents are not operating in this demonstration.
