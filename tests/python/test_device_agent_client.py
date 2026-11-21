"""Client contract tests through an injected transport plus one local HTTP server round trip."""

import json
import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.device_agent.client import (  # noqa: E402
    AgentClient,
    Conflict,
    Forbidden,
    InvalidRequest,
    ProtocolError,
    RateLimited,
    TooLarge,
    Transient,
    Unauthorized,
)
from backend.device_agent.protocol import API, LIMITS, PROTOCOL_VERSION  # noqa: E402
from tests.python.agent_fixtures import FakeMachineAPI  # noqa: E402

ORIGIN = "https://agent.example"


class RecordingTransport:
    """Queue of (status, payload, headers, delay-exception) responses; records requests."""

    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def __call__(self, method, url, headers, body, timeout):
        self.calls.append(
            {
                "method": method,
                "url": url,
                "headers": dict(headers),
                "body": body,
                "timeout": timeout,
            }
        )
        status, payload, response_headers, *rest = self.responses.pop(0)
        if rest and rest[0] is not None:
            raise rest[0]
        if payload is None:
            return status, response_headers, b""
        return status, response_headers, json.dumps(payload).encode("utf-8")


def paired_client() -> AgentClient:
    client = AgentClient(ORIGIN)
    client.set_token("access-token-value")
    return client


class PairingWireTests(unittest.TestCase):
    def test_start_pairing_parses_the_contract_and_sends_no_auth(self):
        transport = RecordingTransport(
            [
                (
                    200,
                    {
                        "code": "12345678",
                        "pollingSecret": "poll-secret",
                        "expiresAt": "2026-11-20T00:00:00.000Z",
                        "expiresInSeconds": 600,
                        "verificationPath": "/join/device",
                    },
                    {},
                )
            ]
        )
        client = AgentClient(ORIGIN, request=transport)
        started = client.start_pairing("Office PC")
        self.assertEqual(started.code, "12345678")
        self.assertEqual(started.polling_secret, "poll-secret")
        self.assertEqual(started.verification_path, "/join/device")
        call = transport.calls[0]
        self.assertEqual(call["method"], "POST")
        self.assertEqual(call["url"], ORIGIN + API["pairing_start"])
        self.assertNotIn("authorization", {key.lower() for key in call["headers"]})
        self.assertNotIn("poll-secret", call["url"])
        self.assertIn("application/json", call["headers"]["Content-Type"])
        self.assertEqual(json.loads(call["body"])["label"], "Office PC")

    def test_pairing_start_rejects_malformed_success_bodies(self):
        for payload in (
            {"pollingSecret": "x", "expiresInSeconds": 600, "verificationPath": "/j"},
            {
                "code": "1234",
                "pollingSecret": "x",
                "expiresInSeconds": 600,
                "verificationPath": "/j",
            },
            {
                "code": "12345678",
                "pollingSecret": "x",
                "expiresInSeconds": 0,
                "verificationPath": "/j",
            },
        ):
            transport = RecordingTransport([(200, payload, {})])
            client = AgentClient(ORIGIN, request=transport)
            with self.assertRaises(ProtocolError):
                client.start_pairing("Office PC")

    def test_pairing_token_exchange_returns_the_device_credential(self):
        transport = RecordingTransport(
            [
                (
                    200,
                    {
                        "deviceId": "device-1",
                        "credential": "credential-value",
                        "credentialExpiresAt": "2026-12-20T00:00:00.000Z",
                        "expiresInSeconds": 2592000,
                        "protocolVersion": PROTOCOL_VERSION,
                    },
                    {},
                )
            ]
        )
        client = AgentClient(ORIGIN, request=transport)
        credential = client.exchange_pairing("poll-secret")
        self.assertEqual(credential.device_id, "device-1")
        self.assertEqual(credential.protocol_version, PROTOCOL_VERSION)
        body = json.loads(transport.calls[0]["body"])
        self.assertEqual(body, {"pollingSecret": "poll-secret"})
        self.assertNotIn("poll-secret", transport.calls[0]["url"])

    def test_token_exchange_sends_no_bearer_and_sets_token_separately(self):
        transport = RecordingTransport(
            [
                (
                    200,
                    {
                        "token": "opaque-token",
                        "expiresAt": "2026-11-20T00:10:00.000Z",
                        "expiresInSeconds": 600,
                    },
                    {},
                )
            ]
        )
        client = AgentClient(ORIGIN, request=transport)
        token = client.exchange_token("device-1", "device-credential")
        self.assertEqual(token.token, "opaque-token")
        self.assertIsNone(client.token)
        client.set_token(token.token)
        self.assertEqual(client.token, "opaque-token")
        body = json.loads(transport.calls[0]["body"])
        self.assertEqual(body, {"deviceId": "device-1", "credential": "device-credential"})

    def test_protocol_version_mismatch_is_rejected(self):
        transport = RecordingTransport(
            [
                (
                    200,
                    {
                        "deviceId": "device-1",
                        "credential": "credential-value",
                        "credentialExpiresAt": None,
                        "expiresInSeconds": 600,
                        "protocolVersion": 99,
                    },
                    {},
                )
            ]
        )
        client = AgentClient(ORIGIN, request=transport)
        with self.assertRaises(ProtocolError):
            client.exchange_pairing("poll-secret")


class AuthenticatedRequestTests(unittest.TestCase):
    def test_bearer_header_is_attached_and_never_in_the_url(self):
        transport = RecordingTransport(
            [(200, {"ok": True, "at": 1, "paused": False, "protocolVersion": 1}, {})]
        )
        client = paired_client()
        client._request = transport  # noqa: SLF001 - injected transport under test
        result = client.heartbeat("1.0.0", {"sources": ["tiktok"]})
        self.assertFalse(result.paused)
        call = transport.calls[0]
        self.assertEqual(call["headers"]["Authorization"], "Bearer access-token-value")
        self.assertNotIn("access-token-value", call["url"])
        self.assertEqual(json.loads(call["body"])["capabilities"], {"sources": ["tiktok"]})

    def test_missing_token_fails_closed_without_a_request(self):
        transport = RecordingTransport([])
        client = AgentClient(ORIGIN, request=transport)
        with self.assertRaises(Unauthorized):
            client.heartbeat("1.0.0")
        self.assertEqual(transport.calls, [])

    def test_error_statuses_map_to_typed_exceptions(self):
        cases = [
            (401, "invalid_token", Unauthorized, "invalid_token"),
            (403, "revoked_device", Forbidden, "revoked_device"),
            (409, "attempt_conflict", Conflict, "attempt_conflict"),
            (413, "payload_too_large", TooLarge, "payload_too_large"),
            (422, "invalid_item", InvalidRequest, "invalid_item"),
        ]
        for status, error, expected, expected_code in cases:
            transport = RecordingTransport([(status, {"error": error}, {})])
            client = paired_client()
            client._request = transport  # noqa: SLF001
            with self.assertRaises(expected) as caught:
                client.claim()
            self.assertEqual(caught.exception.status, status)
            self.assertEqual(caught.exception.code, expected_code)

    def test_429_reads_retry_after(self):
        transport = RecordingTransport([(429, {"error": "rate_limited"}, {"Retry-After": "7"})])
        client = paired_client()
        client._request = transport  # noqa: SLF001
        with self.assertRaises(RateLimited) as caught:
            client.claim()
        self.assertEqual(caught.exception.retry_after, 7.0)

    def test_5xx_and_network_failures_are_transient(self):
        transport = RecordingTransport([(503, {"error": "unavailable"}, {})])
        client = paired_client()
        client._request = transport  # noqa: SLF001
        with self.assertRaises(Transient):
            client.claim()
        transport = RecordingTransport([(200, {}, {}, TimeoutError("timed out"))])
        client = paired_client()
        client._request = transport  # noqa: SLF001
        with self.assertRaises(Transient):
            client.claim()

    def test_malformed_and_unexpected_success_bodies_are_protocol_errors(self):
        cases = [
            (200, None, {}, "not-json-text"),
            (200, [1, 2, 3], {}, None),
            (418, {"error": "teapot"}, {}, None),
        ]
        for status, payload, headers, raw in cases:
            transport = RecordingTransport([(status, payload, headers)])
            client = paired_client()
            client._request = transport  # noqa: SLF001
            if raw is not None:
                transport.responses = [(status, None, headers)]
                # The helper returns b"" for a None payload; patch the call to return raw text.
                original = transport.__call__

                def returning_raw(method, url, hdrs, body, timeout, _original=original):
                    _original(method, url, hdrs, body, timeout)
                    return status, headers, raw.encode()

                client._request = returning_raw
            with self.assertRaises(ProtocolError):
                client.claim()

    def test_client_does_not_retry_a_401(self):
        transport = RecordingTransport([(401, {"error": "invalid_token"}, {})])
        client = paired_client()
        client._request = transport  # noqa: SLF001
        with self.assertRaises(Unauthorized):
            client.claim()
        self.assertEqual(len(transport.calls), 1)

    def test_exception_text_never_contains_the_token(self):
        transport = RecordingTransport([(401, {"error": "invalid_token"}, {})])
        client = paired_client()
        client._request = transport  # noqa: SLF001
        try:
            client.claim()
        except Unauthorized as exc:
            self.assertNotIn("access-token-value", str(exc))
        else:
            self.fail("expected Unauthorized")


class ClaimContractTests(unittest.TestCase):
    def test_204_means_no_work(self):
        transport = RecordingTransport([(204, None, {})])
        client = paired_client()
        client._request = transport  # noqa: SLF001
        self.assertIsNone(client.claim())

    def test_claim_envelope_is_parsed(self):
        envelope = {
            "job": {
                "jobId": 7,
                "attemptId": "attempt-7",
                "protocolVersion": PROTOCOL_VERSION,
                "leaseUntil": "2026-11-20T00:02:00.000Z",
                "source": "tiktok",
                "keyword": "keyword",
                "mode": "public",
                "maxAgeDays": 0,
                "maxRecords": LIMITS["max_records"],
                "deadlineSeconds": LIMITS["collection_deadline_seconds"],
            }
        }
        transport = RecordingTransport([(200, envelope, {})])
        client = paired_client()
        client._request = transport  # noqa: SLF001
        job = client.claim()
        self.assertEqual(job.job_id, 7)
        self.assertEqual(job.source, "tiktok")
        self.assertEqual(job.max_records, LIMITS["max_records"])

    def test_claim_violating_protocol_limits_is_rejected(self):
        base = {
            "jobId": 7,
            "attemptId": "attempt-7",
            "protocolVersion": PROTOCOL_VERSION,
            "leaseUntil": "2026-11-20T00:02:00.000Z",
            "source": "tiktok",
            "keyword": "keyword",
            "mode": "public",
            "maxAgeDays": 0,
            "maxRecords": LIMITS["max_records"],
            "deadlineSeconds": LIMITS["collection_deadline_seconds"],
        }
        bad_jobs = [
            dict(base, maxRecords=LIMITS["max_records"] + 1),
            dict(base, source="youtube"),
            dict(base, deadlineSeconds=LIMITS["collection_deadline_seconds"] + 1),
            dict(base, protocolVersion=99),
            dict(base, jobId=True),
            dict(base, attemptId=""),
        ]
        for bad in bad_jobs:
            transport = RecordingTransport([(200, {"job": bad}, {})])
            client = paired_client()
            client._request = transport  # noqa: SLF001
            with self.assertRaises(ProtocolError):
                client.claim()

    def test_renew_cancel_and_completion_results(self):
        transport = RecordingTransport(
            [
                (200, {"leaseUntil": "2026-11-20T00:03:00.000Z", "cancelRequested": True}, {}),
                (200, {"receiptId": "receipt-1", "inserted": 2, "replay": False}, {}),
            ]
        )
        client = paired_client()
        client._request = transport  # noqa: SLF001
        renewal = client.renew(7, "attempt-7", 2)
        self.assertTrue(renewal.cancel_requested)
        self.assertEqual(json.loads(transport.calls[0]["body"])["progress"], 2)
        result = client.complete(
            7,
            "attempt-7",
            "receipt-1",
            [
                {"url": "https://www.tiktok.com/@a/video/1", "title": "One"},
                {"url": "https://www.tiktok.com/@a/video/2", "title": "Two"},
            ],
        )
        self.assertEqual(result.inserted, 2)
        self.assertFalse(result.replay)
        body = json.loads(transport.calls[1]["body"])
        self.assertEqual(
            set(body),
            {"jobId", "attemptId", "receiptId", "items"},
        )

    def test_cancel_ack_posts_the_fenced_attempt(self):
        transport = RecordingTransport([(200, {"ok": True}, {})])
        client = paired_client()
        client._request = transport  # noqa: SLF001
        client.cancel_ack(7, "attempt-7")
        body = json.loads(transport.calls[0]["body"])
        self.assertEqual(set(body), {"jobId", "attemptId"})
        self.assertEqual(body["jobId"], 7)
        self.assertEqual(body["attemptId"], "attempt-7")

    def test_completion_normalizes_optional_fields_and_drops_invalid_ones(self):
        transport = RecordingTransport(
            [(200, {"receiptId": "receipt-1", "inserted": 1, "replay": False}, {})]
        )
        client = paired_client()
        client._request = transport  # noqa: SLF001
        client.complete(
            7,
            "attempt-7",
            "receipt-1",
            [
                {
                    "url": "https://www.facebook.com/ads/library/?id=123",
                    "title": "Advertiser: copy",
                    "body": "copy",
                    "author": "Advertiser",
                    "score": 0,
                    "views": "not-a-number",
                    "metric": "none",
                    "published": "not-a-date",
                }
            ],
        )
        item = json.loads(transport.calls[0]["body"])["items"][0]
        self.assertEqual(item["body"], "copy")
        self.assertEqual(item["author"], "Advertiser")
        self.assertNotIn("views", item)
        self.assertNotIn("metric", item)
        self.assertNotIn("published", item)

    def test_completion_rejects_too_many_items_locally(self):
        client = paired_client()
        with self.assertRaises(TooLarge):
            client.complete(
                7,
                "attempt-7",
                "receipt-1",
                [{"url": f"https://www.tiktok.com/@a/video/{index}"} for index in range(101)],
            )


class LocalHttpServerTests(unittest.TestCase):
    """One real socket round trip through the default urllib transport, against the fixture."""

    @classmethod
    def setUpClass(cls):
        api = FakeMachineAPI()
        cls.api = api

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):  # noqa: N802 - http.server API
                length = int(self.headers.get("Content-Length", "0"))
                body = self.rfile.read(length)
                status, headers, payload = api.request(
                    "POST", "http://127.0.0.1" + self.path, dict(self.headers), body
                )
                self.send_response(status)
                for name, value in headers.items():
                    self.send_header(name, value)
                self.end_headers()
                if payload:
                    self.wfile.write(payload)

            def log_message(self, format, *args):  # noqa: A002 - silence test server logs
                return

        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.origin = f"http://127.0.0.1:{cls.server.server_address[1]}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)

    def test_pair_token_claim_complete_over_http(self):
        from backend.device_agent.pairing import pair_device
        from backend.device_agent.state import MemoryCredentialStore

        api = self.api
        client = AgentClient(self.origin)
        store = MemoryCredentialStore()

        def approve(prompt) -> None:
            api.approve_pairing(prompt.code, workspace="ws-1", user="user-1")

        pair_device(client, "HTTP PC", store, on_code=approve, sleep=lambda seconds: None)
        credential = store.load()
        self.assertIsNotNone(credential)
        token = client.exchange_token(credential.device_id, credential.credential)
        client.set_token(token.token)
        api.queue_job(source="tiktok", keyword="http")
        job = client.claim()
        self.assertEqual(job.source, "tiktok")
        result = client.complete(
            job.job_id,
            job.attempt_id,
            "http-receipt-1",
            [
                {"url": "https://www.tiktok.com/@a/video/1", "title": "HTTP"},
                {
                    "url": "https://www.tiktok.com/@a/video/2",
                    "title": "Two",
                    "body": "body",
                    "author": "author",
                    "score": 5,
                    "views": 10,
                    "metric": "views",
                    "published": "2026-11-20T00:00:00+00:00",
                },
            ],
        )
        self.assertEqual(result.inserted, 2)
        self.assertFalse(result.replay)
        self.assertEqual(api.job_status(job.job_id), "done")
        # A lost response is safe to replay with the identical receipt and payload.
        replay = client.complete(
            job.job_id,
            job.attempt_id,
            "http-receipt-1",
            [
                {"url": "https://www.tiktok.com/@a/video/1", "title": "HTTP"},
                {
                    "url": "https://www.tiktok.com/@a/video/2",
                    "title": "Two",
                    "body": "body",
                    "author": "author",
                    "score": 5,
                    "views": 10,
                    "metric": "views",
                    "published": "2026-11-20T00:00:00+00:00",
                },
            ],
        )
        self.assertTrue(replay.replay)
        self.assertEqual(replay.inserted, result.inserted)


if __name__ == "__main__":
    unittest.main()
