import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { CostBudget } from "../../lib/constructs/budget";

describe("CostBudget", () => {
	let template: Template;

	beforeAll(() => {
		const app = new cdk.App();
		const stack = new cdk.Stack(app, "TestStack");
		new CostBudget(stack, "CostBudget", { monthlyLimitUsd: 5 });
		template = Template.fromStack(stack);
	});

	test("creates a monthly cost budget with the given limit", () => {
		template.hasResourceProperties("AWS::Budgets::Budget", {
			Budget: Match.objectLike({
				BudgetType: "COST",
				TimeUnit: "MONTHLY",
				BudgetLimit: { Amount: 5, Unit: "USD" },
			}),
		});
	});

	test("notifies at actual 80% and forecast 100%", () => {
		template.hasResourceProperties("AWS::Budgets::Budget", {
			NotificationsWithSubscribers: Match.arrayWith([
				Match.objectLike({
					Notification: Match.objectLike({
						NotificationType: "ACTUAL",
						Threshold: 80,
					}),
				}),
				Match.objectLike({
					Notification: Match.objectLike({
						NotificationType: "FORECASTED",
						Threshold: 100,
					}),
				}),
			]),
		});
	});

	test("SNS topic enforces SSL for publishers", () => {
		template.hasResourceProperties("AWS::SNS::TopicPolicy", {
			PolicyDocument: Match.objectLike({
				Statement: Match.arrayWith([
					Match.objectLike({
						Effect: "Deny",
						Condition: { Bool: { "aws:SecureTransport": "false" } },
					}),
				]),
			}),
		});
	});

	test("topic policy lets AWS Budgets publish", () => {
		template.hasResourceProperties("AWS::SNS::TopicPolicy", {
			PolicyDocument: Match.objectLike({
				Statement: Match.arrayWith([
					Match.objectLike({
						Effect: "Allow",
						Principal: { Service: "budgets.amazonaws.com" },
						Action: "sns:Publish",
					}),
				]),
			}),
		});
	});
});
