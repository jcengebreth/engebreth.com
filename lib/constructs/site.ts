import { Duration, RemovalPolicy } from "aws-cdk-lib";
import type * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as route53Targets from "aws-cdk-lib/aws-route53-targets";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import { Construct } from "constructs";

export interface StaticSiteProps {
	domainName: string;
	hostedZone: route53.IHostedZone;
	certificate: acm.ICertificate;
	/** Origin the page may XHR to (the visitor-counter API), for CSP connect-src. */
	apiConnectSrc: string;
}

export class StaticSite extends Construct {
	public readonly distribution: cloudfront.Distribution;

	constructor(scope: Construct, id: string, props: StaticSiteProps) {
		super(scope, id);

		const { domainName, hostedZone, certificate, apiConnectSrc } = props;

		// Scripts are self-hosted (bundled by Astro); the visitor-counter API is
		// on API Gateway. style-src allows inline for Astro's inlined critical CSS.
		const contentSecurityPolicy = [
			"default-src 'self'",
			"script-src 'self'",
			"style-src 'self' 'unsafe-inline'",
			"img-src 'self' data:",
			"font-src 'self'",
			`connect-src 'self' ${apiConnectSrc}`,
			"object-src 'none'",
			"base-uri 'self'",
			"frame-ancestors 'none'",
			"form-action 'self'",
			"upgrade-insecure-requests",
		].join("; ");

		const securityHeadersBehavior: cloudfront.ResponseSecurityHeadersBehavior =
			{
				strictTransportSecurity: {
					accessControlMaxAge: Duration.days(365),
					includeSubdomains: true,
					override: true,
				},
				contentTypeOptions: { override: true },
				frameOptions: {
					frameOption: cloudfront.HeadersFrameOption.DENY,
					override: true,
				},
				// X-XSS-Protection: 0 — the header is deprecated and can introduce
				// bugs in legacy browsers; CSP is the real XSS control here.
				xssProtection: { protection: false, override: true },
				referrerPolicy: {
					referrerPolicy:
						cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
					override: true,
				},
				contentSecurityPolicy: {
					contentSecurityPolicy,
					override: true,
				},
			};

		// Deny access to powerful browser features the static site never uses.
		const permissionsPolicy =
			"camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()";

		const securityHeadersPolicy = new cloudfront.ResponseHeadersPolicy(
			this,
			"SecurityHeaders",
			{
				securityHeadersBehavior,
				customHeadersBehavior: {
					customHeaders: [
						{
							header: "Permissions-Policy",
							value: permissionsPolicy,
							override: true,
						},
					],
				},
			},
		);

		// Same security headers, plus X-Robots-Tag: noindex. Used for the resume
		// and resume.pdf so they stay reachable by link but out of search results.
		const noIndexHeadersPolicy = new cloudfront.ResponseHeadersPolicy(
			this,
			"SecurityHeadersNoIndex",
			{
				securityHeadersBehavior,
				customHeadersBehavior: {
					customHeaders: [
						{ header: "X-Robots-Tag", value: "noindex", override: true },
						{
							header: "Permissions-Policy",
							value: permissionsPolicy,
							override: true,
						},
					],
				},
			},
		);

		const bucket = new s3.Bucket(this, "SiteBucket", {
			bucketName: domainName,
			enforceSSL: true,
			encryption: s3.BucketEncryption.S3_MANAGED,
			blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
			removalPolicy: RemovalPolicy.DESTROY,
			autoDeleteObjects: true,
		});

		// CloudFront access logs — all viewer requests, for forensics / abuse review.
		// BUCKET_OWNER_PREFERRED keeps ACLs on, which CloudFront legacy logging needs;
		// S3-managed (not KMS) encryption is required for CloudFront log delivery.
		const logBucket = new s3.Bucket(this, "LogBucket", {
			enforceSSL: true,
			encryption: s3.BucketEncryption.S3_MANAGED,
			objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_PREFERRED,
			blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
			lifecycleRules: [{ expiration: Duration.days(90) }],
			removalPolicy: RemovalPolicy.DESTROY,
			autoDeleteObjects: true,
		});

		const urlRewriteFn = new cloudfront.Function(this, "UrlRewriteFunction", {
			code: cloudfront.FunctionCode.fromInline(`
        function handler(event) {
          var request = event.request;
          var uri = request.uri;
          if (uri.endsWith('/')) {
            request.uri += 'index.html';
          } else if (!uri.includes('.')) {
            request.uri += '/index.html';
          }
          return request;
        }
      `),
			runtime: cloudfront.FunctionRuntime.JS_2_0,
		});

		const s3Origin = origins.S3BucketOrigin.withOriginAccessControl(bucket);

		this.distribution = new cloudfront.Distribution(this, "Distribution", {
			defaultRootObject: "index.html",
			minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
			priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
			enableLogging: true,
			logBucket,
			logFilePrefix: "cloudfront/",
			defaultBehavior: {
				origin: s3Origin,
				viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
				allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
				cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
				responseHeadersPolicy: securityHeadersPolicy,
				functionAssociations: [
					{
						function: urlRewriteFn,
						eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
					},
				],
			},
			additionalBehaviors: {
				// PDF can't carry a robots meta tag, so send X-Robots-Tag via header.
				"/resume.pdf": {
					origin: s3Origin,
					viewerProtocolPolicy:
						cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
					allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
					cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
					responseHeadersPolicy: noIndexHeadersPolicy,
				},
			},
			domainNames: [domainName, `www.${domainName}`],
			certificate,
			errorResponses: [
				{
					httpStatus: 404,
					responseHttpStatus: 404,
					responsePagePath: "/404.html",
				},
				{
					httpStatus: 403,
					responseHttpStatus: 404,
					responsePagePath: "/404.html",
				},
			],
		});

		new s3deploy.BucketDeployment(this, "DeployWithInvalidation", {
			sources: [s3deploy.Source.asset("website/dist")],
			destinationBucket: bucket,
			distribution: this.distribution,
			distributionPaths: ["/*"],
		});

		new route53.ARecord(this, "ApexRecord", {
			target: route53.RecordTarget.fromAlias(
				new route53Targets.CloudFrontTarget(this.distribution),
			),
			zone: hostedZone,
			recordName: domainName,
		});

		new route53.ARecord(this, "WwwRecord", {
			target: route53.RecordTarget.fromAlias(
				new route53Targets.CloudFrontTarget(this.distribution),
			),
			zone: hostedZone,
			recordName: `www.${domainName}`,
		});
	}
}
