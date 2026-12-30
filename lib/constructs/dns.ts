import * as cdk from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as iam from "aws-cdk-lib/aws-iam";
import * as kms from "aws-cdk-lib/aws-kms";
import * as route53 from "aws-cdk-lib/aws-route53";
import { Construct } from "constructs";

export interface DnsConstructProps {
	domainName: string;
}

export class DnsConstruct extends Construct {
	public readonly hostedZone: route53.HostedZone;
	public readonly certificate: acm.Certificate;

	constructor(scope: Construct, id: string, props: DnsConstructProps) {
		super(scope, id);

		const { domainName } = props;

		this.hostedZone = new route53.HostedZone(this, "HostedZone", {
			zoneName: domainName,
		});

		const dnssecKey = new kms.Key(this, "DnssecKey", {
			keySpec: kms.KeySpec.ECC_NIST_P256,
			keyUsage: kms.KeyUsage.SIGN_VERIFY,
			removalPolicy: cdk.RemovalPolicy.RETAIN,
		});

		// Route53 requires specific permissions to use the KMS key for DNSSEC
		dnssecKey.addToResourcePolicy(
			new iam.PolicyStatement({
				sid: "AllowRoute53DnssecService",
				effect: iam.Effect.ALLOW,
				principals: [new iam.ServicePrincipal("dnssec-route53.amazonaws.com")],
				actions: ["kms:DescribeKey", "kms:GetPublicKey", "kms:Sign"],
				resources: ["*"],
			}),
		);

		dnssecKey.addToResourcePolicy(
			new iam.PolicyStatement({
				sid: "AllowRoute53DnssecCreateGrant",
				effect: iam.Effect.ALLOW,
				principals: [new iam.ServicePrincipal("dnssec-route53.amazonaws.com")],
				actions: ["kms:CreateGrant"],
				resources: ["*"],
				conditions: {
					Bool: { "kms:GrantIsForAWSResource": true },
				},
			}),
		);

		const ksk = new route53.CfnKeySigningKey(this, "Ksk", {
			hostedZoneId: this.hostedZone.hostedZoneId,
			keyManagementServiceArn: dnssecKey.keyArn,
			name: "EngebrethKsk",
			status: "ACTIVE",
		});

		const dnssec = new route53.CfnDNSSEC(this, "Dnssec", {
			hostedZoneId: this.hostedZone.hostedZoneId,
		});
		dnssec.addDependency(ksk);

		this.certificate = new acm.Certificate(this, "Certificate", {
			domainName,
			validation: acm.CertificateValidation.fromDns(this.hostedZone),
			subjectAlternativeNames: [`*.${domainName}`],
		});

		new route53.MxRecord(this, "EmailMx", {
			zone: this.hostedZone,
			values: [
				{ hostName: "mx1.improvmx.com", priority: 10 },
				{ hostName: "mx2.improvmx.com", priority: 20 },
			],
		});

		new route53.TxtRecord(this, "EmailSpf", {
			zone: this.hostedZone,
			// -all (hard fail): only ImprovMX may send as this domain. Safe for a
			// forwarding-only setup; forwarded inbound mail is not sent as the domain.
			values: ["v=spf1 include:spf.improvmx.com -all"],
		});

		// DMARC at p=none (monitor only): the domain sends mail via Gmail "send as",
		// which is not SPF-aligned to ImprovMX and has no DKIM, so quarantine/reject
		// would spam-file legitimate outbound. Path to p=quarantine: send through an
		// aligned provider (ImprovMX SMTP + its DKIM, or Gmail with a published DKIM
		// key) so DMARC can pass, then tighten. Add `rua=mailto:<address>` for reports.
		new route53.TxtRecord(this, "EmailDmarc", {
			zone: this.hostedZone,
			recordName: `_dmarc.${domainName}`,
			values: ["v=DMARC1; p=none"],
		});
	}
}
