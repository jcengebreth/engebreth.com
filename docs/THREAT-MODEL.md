# Threat Model — engebreth.com

> Point-in-time threat model and OWASP-oriented security review of the site (2026-12-30).
> Reviewed: CDK infra, the visitor-counter Lambda + API, CloudFront/S3, DNS/DNSSEC, the CI
> deploy role, and CI/CD. Findings are ranked; accepted risks are recorded in
> [`adr/0002-security-baseline-and-accepted-risks.md`](adr/0002-security-baseline-and-accepted-risks.md).

## Scope and assets

A static Astro site on S3 + CloudFront, a serverless visitor counter (API Gateway → Lambda →
DynamoDB), Route53 + DNSSEC, ACM, and ImprovMX email forwarding. Deployed via GitHub Actions
(OIDC) with AWS CDK.

Assets worth protecting, in priority order:

1. **Domain / identity reputation** — impersonation (especially email in Jerad's name) is the
   highest-impact abuse.
2. **The AWS bill** — for a near-zero-cost site, cost is a security property.
3. **Site integrity and availability.**

No PII is collected or stored; the only stateful data is a non-sensitive visitor count.

## Trust boundaries and entry points

| # | Boundary | Exposure | Notes |
|---|----------|----------|-------|
| 1 | Internet → CloudFront → S3 | Public static content | Author-controlled; no user input is rendered |
| 2 | Internet → API Gateway → Lambda → DynamoDB | Public, unauthenticated | The only live compute and the only abuse surface |
| 3 | GitHub Actions → OIDC → IAM deploy role → CloudFormation | Highest privilege | Branch-scoped trust; broad permissions |
| 4 | DNS (Route53/DNSSEC) and email (ImprovMX) | Public | Identity / spoofing surface |

Because no user input reaches rendering or the database, classic web bugs (XSS, injection, SSRF,
auth bypass) are essentially absent. Risk concentrates at boundaries 2, 3, and 4.

## STRIDE summary

- **Spoofing:** email spoofing of `@engebreth.com` (no DMARC/DKIM) — real. DNS spoofing mitigated
  by DNSSEC.
- **Tampering:** site content tamper requires S3/CloudFront access → gated by the CI role (boundary 3).
- **Repudiation:** weak — no API Gateway / CloudFront access logs today.
- **Information disclosure:** low — no PII; Lambda errors return a generic 502, traces stay in CloudWatch.
- **Denial of service / cost:** counter write-amplification; stage-wide throttle is not per-client.
- **Elevation of privilege:** the CI role's `iam:*` + `cloudformation:*` is a privilege-escalation path.

## Findings (ranked)

### 1. CI deploy role has full account admin — OWASP A01/A05 — **critical**
The live deploy role (`github-actions-deploy`) is **not** managed by the stack. Per the former
`docs/setup.md` procedure it was created by hand with **`AdministratorAccess`** attached and a
trust condition of `repo:jcengebreth/engebreth.com:*` — i.e. *any* branch, tag, PR, or
environment in the repo can assume a full-admin role via GitHub OIDC. A compromise of the repo or
any workflow in it is a full AWS account takeover. The `GitHubOidc` CDK construct (scoped policy,
`:ref:refs/heads/main`) describes the intended state but was never wired into the stack.
**Fix (applied to docs; live role remediated by hand):** replace `AdministratorAccess` with the
least-privilege deploy policy in `docs/setup.md`, and tighten the trust `sub` to
`:ref:refs/heads/main`. Optionally go stricter: scope `route53:*` to the hosted-zone ARN and
`iam:*` to explicit verbs with a `PassRole` condition. Longer term, bring the role under IaC.

### 2. Visitor-counter cost / resource DoS — OWASP A04 / API4 (Unrestricted Resource Consumption)
Each GET is a billable DynamoDB write. API Gateway throttle (rate 10 / burst 20) is stage-wide,
not per-client, so one attacker both runs up cost and 429s real visitors. The `Origin` allowlist
is CORS enforcement, not an abuse control (Origin is client-supplied).
**Fix:** an AWS Budgets alarm (detective, cheapest); optionally a short cache TTL on the response
to cap write amplification; WAF rate-based rule if warranted.

### 3. Email identity spoofing — email authentication (deferred, deliberate)
The zone already publishes SPF (`~all`) and — created out-of-band, not under IaC — a DMARC record
`v=DMARC1; p=none; rua=mailto:jerad@engebreth.com` (monitoring + reporting). DKIM is a paid
ImprovMX SMTP feature, so it is not configured on the forwarding-only plan.
Because the domain sends mail via Gmail "send as" (not SPF-aligned to ImprovMX, no DKIM), SPF is
left at softfail `~all` and DMARC at `p=none` on purpose — hard-fail / quarantine would risk
legitimate outbound. **Path to real protection:** route outbound through an aligned, DKIM-signed
sender (ImprovMX SMTP, or a published Gmail DKIM key), then tighten SPF to `-all` and DMARC toward
`quarantine`. Bringing the existing DMARC record under IaC (adopt via `cdk import` or recreate) is
a separate follow-up; it is not managed here today to avoid a destructive DNS change and to keep
the reporting address out of the public repo.

### 4. Detection / logging gaps
No API Gateway access logging, no CloudFront access logs, no cdk-nag in CI.
**Fix:** enable API GW + CloudFront access logs; add cdk-nag (AwsSolutions) to the `quality` job.

### 5. Third-party Actions not SHA-pinned — OWASP A08 (supply chain)
`.github/workflows/workflow.yml` pins by mutable major tag. **Fix:** pin third-party actions
(`astral-sh/setup-uv`, `aws-actions/configure-aws-credentials`) by full commit SHA.

### Minor / informational
- CSP `style-src 'unsafe-inline'` (required by Astro/Shiki; low risk, no user input);
  `connect-src` wildcards `*.execute-api.us-east-1.amazonaws.com` — tighten to the specific API.
- `X-XSS-Protection` is deprecated (prefer `0` + rely on CSP); no `Permissions-Policy` header.
- Lambda has no `try/except` around `update_item` (reliability, not disclosure).
- Forward-looking: the blog renders only author Markdown at build time, so there is no stored-XSS
  surface today. Any future user input (comments, search, forms) makes sanitization + a tighter
  CSP mandatory.

## Already solid (do not regress)

OAC + private S3 + `enforceSSL` + SSE; strong `script-src 'self'`; HSTS 1y/includeSubdomains;
TLS1.2_2021 floor; DNSSEC with a RETAINed KMS KSK; OIDC with no long-lived keys and branch-scoped
trust; deploy gated to push-only; atomic counter with no injection surface and no PII/cookies;
pre-commit secret/key/credential scanning; Dependabot.

## Reusable practice (across projects)

1. A `docs/THREAT-MODEL.md` per repo (assets → boundaries → STRIDE → ranked findings).
2. cdk-nag in CI for every CDK repo.
3. A shared security-header baseline and least-privilege OIDC pattern.
4. Budget alarms on any pay-per-use resource.
5. SPF/DKIM/DMARC as a standard DNS module.
