---
status: accepted
date: 2026-12-30
decision-makers: Jerad
---

# 0002. Security baseline and deliberately accepted risks

## Context and Problem Statement

A threat-model / OWASP review of the site (see [`docs/THREAT-MODEL.md`](../THREAT-MODEL.md))
identified the real risk concentration: the blast radius of the CI deploy role, cost/resource
abuse of the public visitor counter, and email identity spoofing — not the website code, which
renders no user input. Some findings warrant fixes; others are risks we knowingly accept for a
near-zero-cost personal site, and that acceptance should be recorded so it is not mistaken for an
oversight later.

## Considered Options

- Harden the high-value items (least-privilege CI role, logging, email auth, supply-chain pins,
  budget alarm, cdk-nag) and explicitly accept the rest
- Full defense-in-depth (WAF, per-client API auth, multi-account isolation)
- Leave as-is

## Decision Outcome

Chosen option: "Harden the high-value items and record the accepted risks", because it closes the
findings with meaningful blast radius or reputational impact while staying within the project's
cost and complexity constraints.

**Fixed / to fix:** least-privilege deploy-role policy (applied to the live, out-of-band role);
cdk-nag in CI; SHA-pinned Actions; API Gateway + CloudFront access logging; a lambda error guard;
an AWS Budgets alarm; tightened security headers. Email auth is deferred (see accepted risks).

### Consequences

- Good: CI compromise, counter abuse, and email spoofing are materially harder / observable.
- Good: automated infra-misconfig gate (cdk-nag) catches regressions.
- Bad: a few moving parts added to a deliberately minimal project.

### Deliberately accepted risks

- **The visitor counter is public and unauthenticated by design.** The `Origin` allowlist is CORS
  enforcement, not an abuse control (Origin is client-supplied). Abuse is bounded by API Gateway
  throttling + a budget alarm, not prevented. Accepted: the data is a non-sensitive counter.
- **No WAF.** Cost choice; throttling + budget alarm are the compensating controls.
- **`style-src 'unsafe-inline'`** in the CSP, required by Astro's inlined CSS and Shiki highlight
  styles. Low risk: the site renders no user input, and `script-src` stays `'self'`.
- **Email auth stays soft (SPF `~all`, DMARC `p=none`), and DMARC is not IaC-managed.** The
  domain sends mail via Gmail "send as", which is not SPF-aligned to ImprovMX and has no DKIM, so
  hard-fail / quarantine would spam-file legitimate outbound. A DMARC record with reporting
  already exists out-of-band; adopting it into IaC would put the reporting email in a public repo
  and require a destructive DNS change. Accepted until outbound is routed through an aligned,
  DKIM-signed sender; then tighten SPF and DMARC and bring the record under IaC.
- **Single AWS account, single region.** Acceptable blast radius for a personal site.

## More Information

Related: [[0001-record-architecture-decisions]], [`docs/THREAT-MODEL.md`](../THREAT-MODEL.md).

**Revert-if:** the site starts accepting user input (comments, forms, search) or handling any PII
— at which point input sanitization, a tighter CSP, and per-client API controls move from
"accepted risk" to "required", and this ADR should be superseded.
