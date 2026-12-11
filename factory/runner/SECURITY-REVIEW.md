# Manual security review

The security agent reviews a supplied diff and writes an advisory report. Its role prompt is in [agents/security.md](agents/security.md). The coding agent has a separate prompt in [agents/coder.md](agents/coder.md). The owner decides whether to request changes or accept the result.

## Run the synthetic example

Run these commands from the repository root in PowerShell. Use Python 3.13 or the local Python executable from the runner setup.

1. Prepare a packet with the fictional inquiry export.

   ```powershell
   python factory/runner/security_review.py prepare review-first --demo
   ```

2. Open `.local/security-reviews/review-first/prompt.txt`. In a fresh ChatGPT Work session, open the model and reasoning control at the bottom of the composer. If it shows a Power slider, open **Advanced**. Select **GPT-6.2 Astra** with **Light** reasoning (`low`) and submit the whole file yourself. Use Medium (`medium`) when you decide the review needs more reasoning. Keep the same model and reasoning effort in both runs when comparing the effect of feedback. The preparation command works offline. See the [model picker guide](https://learn.chatgpt.com/docs/models).
3. Inspect the response. Save the JSON object as `.local/security-reviews/review-first/response.json` in UTF-8. Include only the object and remove code fences if present. Then render it.

   ```powershell
   python factory/runner/security_review.py record review-first .local/security-reviews/review-first/response.json --model gpt-6.2-astra --effort low
   ```

4. Open `.local/security-reviews/review-first/report.md` in your editor's Markdown preview. Check whether it distinguishes signing in from having the owner role and whether it suggests enforcing the owner permission before reading the records. Check its evidence against the diff. The sample is synthetic and exists only as a diff.

## Apply owner feedback

Suppose the first report overlooks the owner role or gives a vague recommendation. Create an owner note in `.local/security-reviews/review-first/feedback.txt`. Write what was missing in the actual report. For example: “For exports of records, assess the permission of the signed-in user and state where the check should happen. If a separate guard could exist outside the diff, explain how that limits your conclusion.”

```powershell
python factory/runner/security_review.py prepare review-second --demo --feedback .local/security-reviews/review-first/feedback.txt
```

Run the new prompt in a fresh chat, save the new response in the second folder, and run `record` with that response. Compare the two reports. The change hash should match and the second report should show your note. Assess whether it produced a clearer and better supported result. If the first report already catches the issue, use feedback to improve a real limitation or recommendation. Each run has its own folder and the tool preserves existing reports.

To keep a rule for future reviews, edit the role's prompt file and repeat a known synthetic case before committing the change. The prompt hash identifies the prepared prompt text. A one-off note affects only the run in which you include it. A committed prompt change affects future packets. Neither step retrains the underlying model.

## Review a committed change later

`prepare NAME --base BASE` compares the supplied base with the committed `HEAD`. It excludes uncommitted changes. Inspect the generated packet before sending it to a model and use only synthetic data. Reports and feedback live in ignored `.local/security-reviews/`. Review the model's claims and remove sensitive content before sharing a report. Markdown rendering validates the response format and does not verify its findings.

The manual review sends nothing by itself and does not use a separate n8n workflow. Future runner integration can pass the same role prompt and review inputs to the model after coding.
