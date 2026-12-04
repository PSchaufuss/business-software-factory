# Security model (initial)

The project is a local prototype using synthetic data. Production readiness and legal compliance have not been established.

## Trust boundaries

- Issue bodies, comments, webpages, model output, and generated code are untrusted.
- Only the owner applies `Approved`, imports reviewed workflow JSON, and merges pull requests.
- n8n credentials stay in its local persistent store; exported workflow JSON must contain no secrets.
- The runner must authenticate n8n requests, allowlist the repository, reject arbitrary commands and paths, use one job at a time, and record idempotent job IDs.
- GitHub credentials belong to the trusted runner, not to an isolated coding agent. Do not mount personal files, SSH keys, Docker socket, or unrelated repositories into the agent environment.
- Local n8n and runner endpoints must not be publicly exposed. Public intake and paid AI calls remain disabled until abuse and budget controls exist.

## Gates before automation

1. Confirm a working local coding-agent authentication method in the proposed isolation model.
2. Verify 30-minute timeout, safe cancellation, and durable result handling.
3. Independently run tests and inspect changed files before reporting success.
4. Flag edits to existing tests or CI configuration; never treat agent claims as test evidence.
5. Review secrets and personal information before making the repository public.
