# Security model (initial)

The project is a local prototype using synthetic data. Production readiness and legal compliance have not been established.

## Trust boundaries

- Issue bodies, comments, webpages, model output, and generated code are untrusted.
- Only the owner applies `Approved`, imports reviewed workflow JSON, and merges pull requests.
- n8n credentials stay in its local persistent store; exported workflow JSON must contain no secrets.
- The first runner polls GitHub directly; it has no inbound n8n endpoint to authenticate. It allowlists the repository, rejects arbitrary commands and paths from Issue text, uses one job at a time, and records durable job IDs.
- GitHub credentials belong to the trusted runner. The first local Codex worker removes API-key environment variables and uses a workspace sandbox, but host-level isolation from personal files, saved GitHub credentials, and the Docker socket is not yet demonstrated. Keep the first trial supervised and synthetic; add a stronger boundary before unattended or customer-data use.
- Local n8n and runner endpoints must not be publicly exposed. Public intake and paid AI calls remain disabled until abuse and budget controls exist.

## Gates before automation

1. Confirm a working local coding-agent authentication method in the proposed isolation model.
2. Verify 30-minute timeout, safe cancellation, and durable result handling.
3. Independently run tests and inspect changed files before reporting success.
4. Flag edits to existing tests or CI configuration; never treat agent claims as test evidence.
5. Review secrets and personal information before making the repository public.
