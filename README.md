# engebreth.com

Personal portfolio website built with Astro and deployed to AWS using CDK.

## Architecture

- **Frontend**: Astro static site → S3 + CloudFront
- **Backend**: Lambda (Python 3.14) + DynamoDB (on-demand) + API Gateway
- **DNS**: Route53 + ACM
- **Email**: ImprovMX email forwarding
- **CI/CD**: GitHub Actions with OIDC authentication
- **IaC**: AWS CDK (TypeScript)

## Project Structure

```
├── bin/
│   └── engebreth.ts        # CDK app entrypoint
├── lib/
│   ├── stacks/             # CDK stacks
│   └── constructs/         # CDK constructs
├── src/
│   └── functions/          # Lambda functions (Python)
│       └── visitor_counter/
├── website/                # Astro frontend
│   ├── src/
│   │   ├── layouts/
│   │   └── pages/
│   └── public/
├── test/                   # CDK/TypeScript tests (Jest)
├── tests/                  # Python tests (pytest)
└── config/                 # Environment config YAML files
```

## Quick Start

```bash
make install        # install Python + Node dependencies
make test           # run tests
make lint           # ruff check + format check
make deploy         # build website + cdk deploy
```

For local website development: `cd website && npm run dev`

## Detailed Setup

See [docs/setup.md](docs/setup.md) for first-time setup, CI/CD configuration, and deployment instructions.

## Documentation

<!-- DOCS-INDEX:START -->
| Doc | Summary |
|-----|---------|
| [THREAT-MODEL.md](docs/THREAT-MODEL.md) | Point-in-time threat model and OWASP-oriented security review of the site (2026-12-30). |
| [setup.md](docs/setup.md) | First-time local setup, CI/CD configuration, and deployment instructions. |
<!-- DOCS-INDEX:END -->

Design decisions are recorded as ADRs in [docs/adr/](docs/adr/) (MADR, index-only).

## Tooling

- Python 3.14 / Node 24 (managed via `.tool-versions`)
- Linting/Formatting: ruff
- Pre-commit: ruff, bandit, detect-secrets
- Package management: uv (`uv sync --extra dev`)
- Environment: mise (`.tool-versions` + `.mise.toml`)
