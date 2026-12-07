# Idea refinement workflow

`n8n-idea-refinement-workflow.json` is the reviewable n8n export for Issue #3. It is generated from
`build-n8n-idea-refinement.mjs` and the owner-reviewed prompt and specification template
in `factory/prompts/` and `factory/templates/`. The export is inactive and contains no
credentials.

## Behavior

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

## Before the owner imports it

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

## Regenerate and test

From the repository root:

```powershell
node factory/workflows/build-n8n-idea-refinement.mjs
node --test factory/workflows/n8n-idea-refinement.test.mjs
```

These tests exercise the embedded Code nodes with synthetic data and check the
export structure. They do not prove that the imported nodes, credentials, or live
GitHub/OpenAI calls work. The separate factory GitHub Actions workflow regenerates
the export and runs these tests on relevant pull requests. Record live results
after the owner's manual import.
