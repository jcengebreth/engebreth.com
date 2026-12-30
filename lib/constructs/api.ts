import { RemovalPolicy } from "aws-cdk-lib";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import { Construct } from "constructs";

export class VisitorCounterApi extends Construct {
	public readonly api: apigateway.RestApi;

	constructor(scope: Construct, id: string) {
		super(scope, id);

		const table = new dynamodb.Table(this, "Table", {
			partitionKey: { name: "site", type: dynamodb.AttributeType.STRING },
			billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
			removalPolicy: RemovalPolicy.DESTROY,
		});

		const fn = new lambda.Function(this, "Function", {
			runtime: lambda.Runtime.PYTHON_3_14,
			handler: "index.handler",
			code: lambda.Code.fromAsset("src/functions/visitor_counter"),
			environment: { TABLE_NAME: table.tableName },
		});

		table.grantReadWriteData(fn);

		// Access logs — who called the API and how (forensics / abuse visibility).
		const accessLogs = new logs.LogGroup(this, "AccessLogs", {
			retention: logs.RetentionDays.ONE_MONTH,
			removalPolicy: RemovalPolicy.DESTROY,
		});

		this.api = new apigateway.RestApi(this, "Api", {
			restApiName: "Visitor Counter API",
			// Creates the account-level role API Gateway needs to write to CloudWatch.
			cloudWatchRole: true,
			deployOptions: {
				throttlingRateLimit: 10,
				throttlingBurstLimit: 20,
				accessLogDestination: new apigateway.LogGroupLogDestination(accessLogs),
				accessLogFormat: apigateway.AccessLogFormat.jsonWithStandardFields({
					caller: false,
					httpMethod: true,
					ip: true,
					protocol: true,
					requestTime: true,
					resourcePath: true,
					responseLength: true,
					status: true,
					user: false,
				}),
				loggingLevel: apigateway.MethodLoggingLevel.INFO,
			},
			defaultCorsPreflightOptions: {
				allowOrigins: [
					"https://engebreth.com",
					"https://www.engebreth.com",
					"http://localhost:4321",
					"http://localhost:4322",
				],
				allowMethods: ["GET", "OPTIONS"],
			},
		});

		this.api.root.addMethod("GET", new apigateway.LambdaIntegration(fn));
	}
}
