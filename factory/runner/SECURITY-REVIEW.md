# Manual security review

The security agent reviews a supplied diff and writes an advisory report. Its role prompt is in [agents/security.md](agents/security.md). The coding agent has a separate prompt in [agents/coder.md](agents/coder.md). The owner decides whether to request changes or accept the result.

## Run the exam example

Run these commands from the repository root in PowerShell. Use Python 3.13 or the local Python executable from the runner setup.

1. Prepare a packet with the fictional inquiry export.

   ```powershell
   python factory/runner/security_review.py prepare exam-first --demo
   ```

2. Open `.local/security-reviews/exam-first/prompt.txt`. Start a fresh ChatGPT Work session, select **GPT-6.2 Astra**, and submit the whole file yourself. The preparation command works offline. If you select a different model, record the model you actually used. Use the same model in both runs to compare the effect of your feedback.
3. Inspect the response. Save the JSON object as `.local/security-reviews/exam-first/response.json` in UTF-8. Include only the object and remove code fences if present. Then render it.

   ```powershell
   python factory/runner/security_review.py record exam-first .local/security-reviews/exam-first/response.json --model gpt-6.2-astra
   ```

4. Open `.local/security-reviews/exam-first/report.md` in your editor's Markdown preview. Check whether it distinguishes signing in from having the owner role and whether it suggests enforcing the owner permission before reading the records. Check its evidence against the diff. The sample is synthetic and exists only as a diff.

## Correct a review and show the result

Suppose the first report overlooks the owner role or gives a vague recommendation. Create an owner note in `.local/security-reviews/exam-first/feedback.txt`. Write what was missing in the actual report. For example: “For exports of records, assess the permission of the signed-in user and state where the check should happen. If a separate guard could exist outside the diff, explain how that limits your conclusion.”

```powershell
python factory/runner/security_review.py prepare exam-second --demo --feedback .local/security-reviews/exam-first/feedback.txt
```

Run the new prompt in a fresh chat, save the new response in the second folder, and run `record` with that response. Compare the two reports. The change hash should match and the second report should show your note. Assess whether it produced a clearer and better supported result. If the first report already catches the issue, use feedback to improve a real limitation or recommendation. Each run has its own folder and the tool preserves existing reports.

To keep a rule for future reviews, edit the role's prompt file and repeat a known synthetic case before committing the change. The prompt hash identifies the prepared prompt text. A one-off note affects only the run in which you include it. A committed prompt change affects future packets. Neither step retrains the underlying model.

## Show the factory in the exam

| What to show | Owner action | Evidence |
| --- | --- | --- |
| Draft and approval | Create a synthetic Issue, review the draft, and set `Approved`. | Issue comments and labels in GitHub |
| Coding role | Show its prompt and run the local coding runner for the queued Issue when ready. | Job history, branch and PR |
| Independent security role | Show its prompt, prepare the example or a reviewed synthetic diff, and run the review manually. | The review packet and Markdown report |
| Owner correction | Add feedback, rerun with the same diff, and compare the findings. | Matching change hashes and separate reports |
| Owner QA | Review the PR and decide whether to merge it. | PR checks and the Issue's final state |

You can improve the coding role the same way: start with a concrete correction on the Issue or PR, then update its versioned prompt when the correction should apply to future jobs. Repeat the same synthetic case to check that the updated instructions help.

## Review a committed change later

`prepare NAME --base BASE` compares the supplied base with the committed `HEAD`. It excludes uncommitted changes. Inspect the generated packet before sending it to a model and use only synthetic data. Reports and feedback live in ignored `.local/security-reviews/`. Review the model's claims and remove sensitive content before sharing a report. Markdown rendering validates the response format and does not verify its findings.

The manual review sends nothing by itself and does not use a separate n8n workflow. Future runner integration can pass the same role prompt and review inputs to the model after coding.
