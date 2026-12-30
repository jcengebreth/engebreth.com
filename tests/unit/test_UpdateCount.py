import os
import unittest

import boto3
from moto import mock_aws

import functions.visitor_counter.index as visitor_module
from functions.visitor_counter.index import handler

VALID_EVENT = {"headers": {"origin": "https://engebreth.com"}}
LOCALHOST_EVENT = {"headers": {"origin": "http://localhost:4321"}}


class TestVisitorCount(unittest.TestCase):
    def setUp(self):
        os.environ["TABLE_NAME"] = "test-visitor-count"
        os.environ["AWS_DEFAULT_REGION"] = "us-east-1"
        os.environ["AWS_ACCESS_KEY_ID"] = "testing"
        os.environ["AWS_SECRET_ACCESS_KEY"] = "testing"  # noqa: S105  # pragma: allowlist secret
        os.environ["AWS_SESSION_TOKEN"] = "testing"  # noqa: S105  # pragma: allowlist secret

        self.mock = mock_aws()
        self.mock.start()

        # Re-initialize module-level resource under the active mock
        visitor_module.dynamodb = boto3.resource("dynamodb", region_name="us-east-1")

        boto3.resource("dynamodb", region_name="us-east-1").create_table(
            TableName="test-visitor-count",
            KeySchema=[{"AttributeName": "site", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "site", "AttributeType": "S"}],
            BillingMode="PAY_PER_REQUEST",
        )

    def tearDown(self):
        self.mock.stop()
        for key in ("TABLE_NAME", "AWS_DEFAULT_REGION", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"):
            os.environ.pop(key, None)

    def test_handler_increments_count(self):
        result = handler(VALID_EVENT, {})

        self.assertEqual(result["statusCode"], 200)
        self.assertEqual(result["body"], "1")

    def test_handler_increments_on_subsequent_calls(self):
        handler(VALID_EVENT, {})
        result = handler(VALID_EVENT, {})

        self.assertEqual(result["body"], "2")

    def test_cors_allows_production_origin(self):
        result = handler(VALID_EVENT, {})

        self.assertEqual(result["headers"]["Access-Control-Allow-Origin"], "https://engebreth.com")

    def test_cors_allows_localhost(self):
        result = handler(LOCALHOST_EVENT, {})

        self.assertEqual(result["headers"]["Access-Control-Allow-Origin"], "http://localhost:4321")

    def test_rejects_unknown_origin(self):
        result = handler({"headers": {"origin": "https://evil.com"}}, {})

        self.assertEqual(result["statusCode"], 403)

    def test_rejects_missing_origin(self):
        result = handler({}, {})

        self.assertEqual(result["statusCode"], 403)

    def test_returns_503_on_dynamodb_error(self):
        # Drop the table so update_item raises; handler should degrade gracefully.
        boto3.client("dynamodb", region_name="us-east-1").delete_table(TableName="test-visitor-count")

        result = handler(VALID_EVENT, {})

        self.assertEqual(result["statusCode"], 503)
        self.assertEqual(result["headers"]["Access-Control-Allow-Origin"], "https://engebreth.com")


if __name__ == "__main__":
    unittest.main()
