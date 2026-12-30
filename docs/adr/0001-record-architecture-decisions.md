---
status: accepted
date: 2026-12-30
decision-makers: Jerad
---

# 0001. Record architecture decisions using MADR

## Context and Problem Statement

The project makes non-obvious engineering and security decisions (cost trade-offs, infra
choices, deliberately accepted risks) whose rationale is invisible in the code. Without a record,
the "why" is lost and past decisions get silently re-litigated or accidentally reversed.

## Considered Options

- Lightweight MADR records in `docs/adr/`, index-only, no third-party tooling
- A third-party ADR tool (`adr-tools`, `log4brains`)
- No formal record (rely on git history and memory)

## Decision Outcome

Chosen option: "Lightweight MADR in `docs/adr/`", because it matches the pattern used across the
other projects (homelab, engineering-handbook), stays in-repo next to the code, and needs no
external dependency that could go stale.

### Consequences

- Good: the rationale for contested calls is durable, greppable, and reviewed with the code.
- Good: consistent structure across all repos.
- Bad: a small discipline cost — remember to write one when a non-obvious decision is made.

## More Information

MADR format: https://adr.github.io/madr/. One decision per file; never edit an accepted ADR to
reverse it — supersede it. Cross-project standards live in
`~/projects/engineering-handbook/decisions/`; only project-specific decisions go here.

**Revert-if:** the overhead of maintaining ADRs consistently outweighs their value, or a better
in-repo decision-record convention is adopted project-wide.
