# Setup Guide

> First-time local setup, CI/CD configuration, and deployment instructions.

## Prerequisites

- [mise](https://mise.jdx.dev/) for runtime management
- [uv](https://docs.astral.sh/uv/) for Python package management
- An AWS account with CLI access (SSO recommended)
- A GitHub account

## First-Time Setup

### 1. Install runtimes and dependencies

```bash
mise install
make install
```

This installs Python 3.14 and Node 24 as defined in `.tool-versions`, creates a `.venv`, and installs all Python and Node dependencies.

### 2. Bootstrap CDK (first time only)

```bash
npx cdk bootstrap --profile personal
```

### 3. Deploy

```bash
make deploy
```

Note the outputs:
- `ApiUrl` — the visitor counter API endpoint
- `DistributionDomainName` — the CloudFront domain

### 4. Update nameservers

If the hosted zone was recreated, update the nameservers at Route53 → Registered domains → your domain → Name servers. Get the new NS records from the hosted zone.

### 5. Configure the visitor counter URL

Copy `website/.env.example` to `website/.env` and set `PUBLIC_API_URL` to the `ApiUrl` output. Redeploy to pick it up.

## CI/CD Setup (GitHub Actions + OIDC)

After the first local deploy, set up OIDC so GitHub Actions can deploy automatically. This only needs to be done once per AWS account.

### 1. Create the OIDC identity provider

In the AWS Console: IAM → Identity providers → Add provider

- Provider type: OpenID Connect
- Provider URL: `https://token.actions.githubusercontent.com`
- Audience: `sts.amazonaws.com`

Or via CLI:

```bash
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com \
  --client-id-list sts.amazonaws.com \
  --thumbprint-list ffffffffffffffffffffffffffffffffffffffff \
  --profile personal
```

### 2. Create the deploy role

Create a file `github-oidc-trust-policy.json`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": "repo:jcengebreth/engebreth.com:ref:refs/heads/main"
        }
      }
    }
  ]
}
```

Replace `ACCOUNT_ID` with your AWS account ID, then create the role:

```bash
aws iam create-role \
  --role-name github-actions-deploy \
  --assume-role-policy-document file://github-oidc-trust-policy.json \
  --profile personal
```

Attach a **least-privilege** deploy policy (never `AdministratorAccess` — a CI role assumable
from GitHub should only be able to deploy this one stack). Create `github-actions-deploy-policy.json`
(replace `ACCOUNT_ID`; region is `us-east-1`, stack is `prod-engebreth-website`, bucket is
`engebreth.com`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CloudFormation",
      "Effect": "Allow",
      "Action": "cloudformation:*",
      "Resource": [
        "arn:aws:cloudformation:us-east-1:ACCOUNT_ID:stack/prod-engebreth-website/*",
        "arn:aws:cloudformation:us-east-1:ACCOUNT_ID:stack/CDKToolkit/*"
      ]
    },
    {
      "Sid": "S3BootstrapAndSite",
      "Effect": "Allow",
      "Action": "s3:*",
      "Resource": [
        "arn:aws:s3:::cdk-*",
        "arn:aws:s3:::cdk-*/*",
        "arn:aws:s3:::engebreth.com",
        "arn:aws:s3:::engebreth.com/*"
      ]
    },
    {
      "Sid": "StackServices",
      "Effect": "Allow",
      "Action": [
        "cloudfront:*",
        "lambda:*",
        "dynamodb:*",
        "apigateway:*",
        "route53:*",
        "acm:*",
        "logs:*",
        "budgets:*",
        "sns:*"
      ],
      "Resource": "*"
    },
    {
      "Sid": "IamForStackRoles",
      "Effect": "Allow",
      "Action": "iam:*",
      "Resource": [
        "arn:aws:iam::ACCOUNT_ID:role/prod-engebreth-website-*",
        "arn:aws:iam::ACCOUNT_ID:role/cdk-*"
      ]
    },
    {
      "Sid": "SsmBootstrap",
      "Effect": "Allow",
      "Action": ["ssm:GetParameter", "ssm:PutParameter", "ssm:DeleteParameter"],
      "Resource": "arn:aws:ssm:us-east-1:ACCOUNT_ID:parameter/cdk-bootstrap/*"
    },
    {
      "Sid": "StsAssumeCdkRoles",
      "Effect": "Allow",
      "Action": "sts:AssumeRole",
      "Resource": "arn:aws:iam::ACCOUNT_ID:role/cdk-*"
    }
  ]
}
```

```bash
aws iam put-role-policy \
  --role-name github-actions-deploy \
  --policy-name deploy \
  --policy-document file://github-actions-deploy-policy.json \
  --profile personal
```

> This policy mirrors the `GitHubOidc` CDK construct in `lib/constructs/github-oidc.ts`. The
> `route53:*`/`iam:*` entries can be tightened further (to the hosted-zone ARN and to explicit
> IAM verbs) if you want to go stricter; see `docs/THREAT-MODEL.md`.

Note the role ARN from the output.

### 3. Add the secret to GitHub

In your GitHub repo: Settings → Secrets and variables → Actions → New repository secret

- Name: `AWS_ROLE_ARN`
- Value: the role ARN from step 2 (e.g. `arn:aws:iam::123456789012:role/github-actions-deploy`)

### 4. Done

Pushes to `main` will now authenticate via OIDC and deploy automatically. The workflow runs lint, tests, builds the Astro site, then runs `cdk deploy`.

## Local Development

```bash
cd website && npm run dev    # Astro dev server at localhost:4321
make test                    # pytest
make lint                    # ruff check + format check
make format                  # auto-fix
make synth                   # synthesize CloudFormation template
make deploy                  # build + deploy
make destroy                 # tear down
```
