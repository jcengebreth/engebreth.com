import * as budgets from "aws-cdk-lib/aws-budgets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as sns from "aws-cdk-lib/aws-sns";
import { Construct } from "constructs";

export interface CostBudgetProps {
	/** Monthly cost ceiling in USD. Notifications fire at 80% actual and 100% forecast. */
	monthlyLimitUsd: number;
}

/**
 * A monthly AWS cost budget that publishes to an SNS topic. Subscribe an email to
 * `topic` out-of-band (keeps a personal email out of this public repo):
 *   aws sns subscribe --topic-arn <arn> --protocol email --notification-endpoint you@example.com
 */
export class CostBudget extends Construct {
	public readonly topic: sns.Topic;

	constructor(scope: Construct, id: string, props: CostBudgetProps) {
		super(scope, id);

		this.topic = new sns.Topic(this, "Topic", {
			displayName: "AWS cost alerts",
			enforceSSL: true,
		});

		// Allow AWS Budgets to publish notifications to the topic.
		this.topic.addToResourcePolicy(
			new iam.PolicyStatement({
				sid: "AllowBudgetsPublish",
				effect: iam.Effect.ALLOW,
				principals: [new iam.ServicePrincipal("budgets.amazonaws.com")],
				actions: ["sns:Publish"],
				resources: [this.topic.topicArn],
			}),
		);

		const snsSubscriber = [
			{ subscriptionType: "SNS", address: this.topic.topicArn },
		];

		new budgets.CfnBudget(this, "Budget", {
			budget: {
				budgetType: "COST",
				timeUnit: "MONTHLY",
				budgetLimit: { amount: props.monthlyLimitUsd, unit: "USD" },
			},
			notificationsWithSubscribers: [
				{
					notification: {
						notificationType: "ACTUAL",
						comparisonOperator: "GREATER_THAN",
						threshold: 80,
						thresholdType: "PERCENTAGE",
					},
					subscribers: snsSubscriber,
				},
				{
					notification: {
						notificationType: "FORECASTED",
						comparisonOperator: "GREATER_THAN",
						threshold: 100,
						thresholdType: "PERCENTAGE",
					},
					subscribers: snsSubscriber,
				},
			],
		});
	}
}
