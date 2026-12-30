#!/usr/bin/env node
import "source-map-support/register";
import * as fs from "node:fs";
import * as cdk from "aws-cdk-lib";
import { AwsSolutionsChecks } from "cdk-nag";
import * as yaml from "js-yaml";
import { EngebrethWebsiteStack } from "../lib/stacks/engebreth-website-stack";
import type { AppConfig } from "../lib/types";

const app = new cdk.App();

// Automated infra security gate — flags IAM/logging/encryption misconfigurations at synth.
cdk.Aspects.of(app).add(new AwsSolutionsChecks({ verbose: true }));

const configName = (app.node.tryGetContext("config") as string) || "prod";
const config = yaml.load(
	fs.readFileSync(`config/${configName}.yaml`, "utf8"),
) as AppConfig;

const stage = config.metadata.stage;
const projectName = config.metadata.project_name;

cdk.Tags.of(app).add("project", projectName);
app.node.setContext("config", config);

new EngebrethWebsiteStack(app, `${stage}-${projectName}`, {
	env: {
		account: process.env.CDK_DEFAULT_ACCOUNT,
		region: process.env.CDK_DEFAULT_REGION,
	},
});

app.synth();
