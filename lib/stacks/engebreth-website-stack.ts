import * as cdk from "aws-cdk-lib";
import { NagSuppressions } from "cdk-nag";
import type { Construct } from "constructs";
import { VisitorCounterApi } from "../constructs/api";
import { CostBudget } from "../constructs/budget";
import { DnsConstruct } from "../constructs/dns";
import { StaticSite } from "../constructs/site";
import type { AppConfig } from "../types";

export class EngebrethWebsiteStack extends cdk.Stack {
	constructor(scope: Construct, id: string, props?: cdk.StackProps) {
		super(scope, id, props);

		const config = this.node.tryGetContext("config") as AppConfig;
		const domainName = config.dns.fqdn;

		const dns = new DnsConstruct(this, "Dns", { domainName });

		const api = new VisitorCounterApi(this, "Api");

		const site = new StaticSite(this, "Site", {
			domainName,
			hostedZone: dns.hostedZone,
			certificate: dns.certificate,
			// Scope CSP connect-src to this API's specific execute-api host.
			apiConnectSrc: `https://${api.api.restApiId}.execute-api.${this.region}.amazonaws.com`,
		});

		const budget = new CostBudget(this, "CostBudget", { monthlyLimitUsd: 5 });

		new cdk.CfnOutput(this, "ApiUrl", { value: api.api.url });
		new cdk.CfnOutput(this, "DistributionDomainName", {
			value: site.distribution.distributionDomainName,
		});
		new cdk.CfnOutput(this, "CostAlertTopicArn", {
			value: budget.topic.topicArn,
			description:
				"Subscribe your email: aws sns subscribe --topic-arn <this> --protocol email --notification-endpoint you@example.com",
		});

		// cdk-nag: deliberately accepted risks, each with evidence. See docs/THREAT-MODEL.md
		// and docs/adr/0002-security-baseline-and-accepted-risks.md.
		NagSuppressions.addStackSuppressions(this, [
			{
				id: "AwsSolutions-APIG2",
				reason:
					"The GET endpoint takes no request body or query/path parameters; there is no input to validate.",
			},
			{
				id: "AwsSolutions-APIG4",
				reason:
					"The visitor counter is intentionally public and unauthenticated (ADR 0002); it increments a non-sensitive count. Abuse is bounded by API Gateway throttling and a cost-budget alarm.",
			},
			{
				id: "AwsSolutions-COG4",
				reason:
					"Public, unauthenticated visitor counter by design (ADR 0002); a Cognito user-pool authorizer is not applicable.",
			},
			{
				id: "AwsSolutions-APIG3",
				reason:
					"No WAF by deliberate cost choice for a personal site (ADR 0002); throttling and the cost-budget alarm are the compensating controls.",
			},
			{
				id: "AwsSolutions-CFR2",
				reason:
					"No WAF by deliberate cost choice for a personal static site (ADR 0002); the origin is a private OAC S3 bucket with no server-side input.",
			},
			{
				id: "AwsSolutions-CFR1",
				reason:
					"A public portfolio is intentionally globally accessible; geo restriction is not applicable.",
			},
			{
				id: "AwsSolutions-DDB3",
				reason:
					"The table holds a single non-sensitive counter item and is RemovalPolicy.DESTROY by design; point-in-time recovery is not warranted.",
			},
			{
				id: "AwsSolutions-L1",
				reason:
					"The function uses python3.14, the latest Python runtime; cdk-nag's known-latest list lags. Remaining matches are CDK-managed custom-resource runtimes not under our control.",
			},
			{
				id: "AwsSolutions-S1",
				reason:
					"The content bucket is reachable only via CloudFront OAC and viewer requests are captured by CloudFront access logs; the log bucket does not log to itself.",
			},
			{
				id: "AwsSolutions-IAM4",
				reason:
					"AWS-recommended, scoped service-role managed policies for the API Gateway CloudWatch Logs role and the Lambda basic-execution (CloudWatch Logs) role.",
				appliesTo: [
					"Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AmazonAPIGatewayPushToCloudWatchLogs",
					"Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole",
				],
			},
			{
				id: "AwsSolutions-IAM5",
				reason:
					"Wildcards are in CDK-managed custom-resource roles (S3 BucketDeployment and bucket auto-delete) scoped to the specific source/destination buckets; CloudFront CreateInvalidation requires Resource::* per the construct.",
				appliesTo: [
					"Action::s3:Abort*",
					"Action::s3:DeleteObject*",
					"Action::s3:GetBucket*",
					"Action::s3:GetObject*",
					"Action::s3:List*",
					"Resource::*",
					"Resource::<SiteSiteBucket7CA177D5.Arn>/*",
					"Resource::<SiteLogBucketE6C72FF0.Arn>/*",
					// Account id resolves to a token locally (agnostic env) but a literal
					// at deploy time (concrete env); match both with a regex.
					{
						regex:
							"/^Resource::arn:<AWS::Partition>:s3:::cdk-hnb659fds-assets-.*-us-east-1\\/\\*$/g",
					},
				],
			},
		]);
	}
}
