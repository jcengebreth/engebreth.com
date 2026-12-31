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

		// SPF stays softfail (~all): the domain sends mail via Gmail "send as", so a
		// hard fail (-all) could hurt outbound deliverability depending on return-path.
		// Tightening SPF and bringing DMARC under IaC are a deliberate email-auth pass
		// (a DMARC record — v=DMARC1; p=none; rua — already exists out-of-band).
		new route53.TxtRecord(this, "EmailSpf", {
			zone: this.hostedZone,
			values: ["v=spf1 include:spf.improvmx.com ~all"],
		});
	}
}
