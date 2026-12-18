import os

# boto3 resources are created at module import time (e.g. the visitor counter
# Lambda's module-level dynamodb resource), before any test's setUp runs. Set a
# default region so test collection does not fail in environments without
# ambient AWS config, such as CI. The Lambda runtime provides AWS_REGION itself.
os.environ.setdefault("AWS_DEFAULT_REGION", "us-east-1")
