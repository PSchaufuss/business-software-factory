# ADR 0001: Ownership of factory and product state

Status: Proposed, pending owner review. Date: 2026-12-04.

## Context

The factory uses GitHub Issues, n8n workflows, and a runner in one repository. The client portal also needs its own business data. Mirroring task state into multiple authoritative stores would create inconsistent approval and retry behavior.

## Decision

GitHub Issues and labels are authoritative for factory task state. Only the owner sets `Approved`. n8n polls and coordinates transitions. The runner persists execution state and results. Laravel and PostgreSQL own product data. Later memory stores are derived and rebuildable.

## Consequences

Every workflow must check current GitHub state before side effects and make repeated polling safe. Runner job IDs must prevent duplicate starts. The application cannot infer human approval from an AI output or a copied database field. GitHub availability limits factory progress but does not corrupt product data.
