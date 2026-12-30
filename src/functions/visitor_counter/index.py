import json
import logging
import os
from decimal import Decimal

import boto3
from botocore.exceptions import ClientError

ALLOWED_ORIGINS = {
    "https://engebreth.com",
    "https://www.engebreth.com",
    "http://localhost:4321",
    "http://localhost:4322",
}

logger = logging.getLogger()
logger.setLevel(logging.INFO)

dynamodb = boto3.resource("dynamodb")


class DecimalEncoder(json.JSONEncoder):
    """Handle DynamoDB Decimal types in JSON serialization."""

    def default(self, o):
        if isinstance(o, Decimal):
            return int(o) if o % 1 == 0 else float(o)
        return super().default(o)


def handler(event, context):
    """Increment and return the visitor count."""
    headers = event.get("headers") or {}
    origin = headers.get("origin") or headers.get("Origin") or ""

    # CORS enforcement only — Origin is client-supplied and is not an auth/abuse
    # control. The endpoint is intentionally public; abuse is bounded by API
    # Gateway throttling + a billing alarm, not by this check.
    if origin not in ALLOWED_ORIGINS:
        return {"statusCode": 403, "body": "Forbidden"}

    cors_headers = {
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET,OPTIONS",
    }

    try:
        table = dynamodb.Table(os.environ["TABLE_NAME"])
        response = table.update_item(
            Key={"site": "engebreth.com"},
            UpdateExpression="ADD numbCount :inc",
            ExpressionAttributeValues={":inc": 1},
            ReturnValues="UPDATED_NEW",
        )
        count = int(response["Attributes"]["numbCount"])
    except ClientError:
        # Log the detail for CloudWatch; return a generic error to the client.
        logger.exception("Failed to update visitor count")
        return {
            "isBase64Encoded": False,
            "statusCode": 503,
            "body": json.dumps("Service unavailable"),
            "headers": cors_headers,
        }

    return {
        "isBase64Encoded": False,
        "statusCode": 200,
        "body": json.dumps(count),
        "headers": cors_headers,
    }
