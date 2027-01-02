# Route A — Redacted Local-Mock Request/Response Samples

**Date:** 01 Jan 2027
**Branch:** `feature/route-a-alignment`

> **Important:** These samples come from local mocks/tests and contract definitions only. Secrets, nonces, HMAC signatures, real strategy IDs and operator identities are redacted or replaced with clearly synthetic fixtures. They are **not** live PAPER evidence and no external endpoint was called.

---

## 1. Service-auth scheme (shared by S6 push, Route A signals, status and return callback)

Canonical string:

```text
METHOD
PATH
sha256_hex(rawBody)
timestamp
nonce
signature = hex(HMAC_SHA256(secret, canonical))
```

Headers:
```http
X-Service-Id: strategy-factory        # outbound SF → Main Kuber Alpha (S6 / Route A)
                                       # inbound callback requires: kuber-alpha
X-Service-Timestamp: 1767326400       # unix seconds within tolerance (default 300 s)
X-Service-Nonce: <redacted-single-use-nonce>
X-Service-Signature: <redacted-64-hex-hmac>
```

## 2. S6 canonical push (local mock contract)

### Request — `POST /api/v2/strategy-factory/strategies`

```http
POST /api/v2/strategy-factory/strategies
Content-Type: application/json
X-Service-Id: strategy-factory
X-Service-Timestamp: <redacted-timestamp>
X-Service-Nonce: <redacted-nonce>
X-Service-Signature: <redacted-hmac>
```

```json
{
  "externalStrategyId": "SF-STRAT-11111111-2222-4333-8444-555555555555",
  "name": "Master Iron Condor (sample)",
  "version": "1.0.0",
  "ownerSubLogin": "K01-01",
  "originModule": "STRATEGY_FACTORY",
  "approvalStatus": "APPROVED",
  "approvalEvidenceRef": "release-approval:<sample-id>",
  "canonicalDefinition": {
    "schemaVersion": "1.0",
    "name": "Master Iron Condor (sample)",
    "family": "IRON_CONDOR",
    "legs": [{ "id": "leg-1", "action": "SELL", "optionType": "CE", "strikeSelection": { "method": "DELTA", "value": 0.2 } }],
    "riskPolicy": { "stopLoss": { "enabled": true, "maxLossAmount": 5000 }, "adjustment": { "enabled": true, "maxAdjustmentCount": 2 } }
  },
  "definitionSha256": "<64-hex-sha256-of-canonicalDefinition>",
  "effectiveFromUtc": "2027-01-02T04:00:00.000Z",
  "notes": "Local mock sample (PAPER contract test)"
}
```

### Response — accepted ACK (local mock)

```json
{
  "success": true,
  "externalStrategyId": "SF-STRAT-11111111-2222-4333-8444-555555555555",
  "canonicalStrategyId": "STR-000001-K01-01",
  "configVersion": 1,
  "status": "REGISTERED_INACTIVE",
  "approvalStatus": "APPROVED",
  "idempotentReplay": false,
  "reasonCode": null,
  "reasons": []
}
```

Other matrix outcomes exercised in `route-a-canonical-push.spec.ts`: `ACK PENDING`, `ACK REJECTED` (`EXTERNAL_VERSION_CONFLICT`, `SOURCE_MISMATCH`, `SOURCE_NOT_FOUND`), permanent 401/403/409/422, retryable 429/5xx, `PUT /api/v2/strategy-factory/strategies/{externalStrategyId}` for updates, `GET .../status?ownerSubLogin=K01-01` signed with query excluded from the signature path.

## 3. Route A signal request (local mock contract)

### Request — `POST /api/v2/route-a/signals`

```http
POST /api/v2/route-a/signals
Content-Type: application/json
Idempotency-Key: <stable-signal-idempotency-key>
X-Correlation-Id: 11111111-2222-4333-8444-555555555555
X-Service-Id: strategy-factory
X-Service-Timestamp: <redacted-timestamp>
X-Service-Nonce: <redacted-nonce>
X-Service-Signature: <redacted-hmac>
```

```json
{
  "schemaVersion": "1.0",
  "signalId": "SF-SIG-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  "idempotencyKey": "<stable-key-from-signalId>",
  "correlationId": "11111111-2222-4333-8444-555555555555",
  "externalStrategyId": "SF-STRAT-11111111-2222-4333-8444-555555555555",
  "canonicalStrategyId": "STR-000001-K01-01",
  "externalStrategyVersion": "1.0.0",
  "configVersion": 1,
  "ownerSubLogin": "K01-01",
  "sourceId": "SRC-SAMPLE-1",
  "sourceType": "AALAP_CALL",
  "generatedAtUtc": "2027-01-02T04:00:00.000Z",
  "signal": {
    "signalType": "ENTRY",
    "side": "BUY",
    "exchange": "NSE",
    "segment": "FO",
    "symbol": "NIFTY",
    "token": "000000",
    "quantity": 65,
    "orderType": "LIMIT",
    "product": "NRML",
    "validity": "DAY",
    "price": 125.5
  },
  "strategyContext": {
    "strategyName": "Master Iron Condor (sample)",
    "signalReason": "Local mock contract sample",
    "ruleReference": "paper-test-source"
  }
}
```

### Response matrix (local mock)

| Case | HTTP | Example body | SF outbox result |
|---|---|---|---|
| Accepted | 202 | `{"status":"ACCEPTED","routeARequestId":"ra-sample-1","idempotentReplay":false}` | `ACCEPTED`, stores `routeARequestId` |
| Pending | 202 | `{"status":"PENDING","routeARequestId":"ra-sample-2"}` | `PENDING_MAIN` |
| Idempotent replay | 200 | `{"status":"ACCEPTED","idempotentReplay":true,"routeARequestId":"ra-sample-1"}` | accepted replay, same key |
| Invalid/business reject | 400/422 | `{"error":{"code":"SIGNAL_REJECTED_RULEBOOK","message":"<redacted>"}}` | `REJECTED` (permanent, no retry) |
| Auth/ownership | 401/403 | `{"error":{"code":"AUTH_FAILED","message":"<redacted>"}}` | `REJECTED` (permanent) |
| Conflict | 409 | `{"error":{"code":"IDEMPOTENCY_CONFLICT","message":"<redacted>"}}` | `REJECTED` (permanent) |
| Rate limited | 429 | `{"error":{"code":"RATE_LIMITED"}}` | `FAILED` retryable backoff |
| Unknown/timeout/503 | 503/timeout | no usable ACK | `UNKNOWN` → signed `GET status` query; never a new key/direct fallback |

### Status query — `GET /api/v2/route-a/signals/{signalId}/status`

```json
{
  "found": true,
  "signalId": "SF-SIG-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  "status": "ACCEPTED",
  "routeARequestId": "ra-sample-1",
  "reasonCode": null,
  "reasonMessage": null
}
```

Reconciliation rule: accepted/pending local rows + remote `SIGNAL_NOT_FOUND` (HTTP 404 or `found:false` or `error.code=SIGNAL_NOT_FOUND`) → mismatch flagged without changing local status; other remote statuses update row and mismatch is reported if changed from a non-unknown prior status.

### Local PAPER test source (`POST /api/route-a/test-source/events`, admin/trader, labelled)

```json
{
  "strategyId": "<approved+mapped strategy id>",
  "signalReason": "Local mock contract sample",
  "signal": {
    "signalType": "ENTRY",
    "side": "BUY",
    "exchange": "NSE",
    "segment": "FO",
    "symbol": "NIFTY",
    "token": "000000",
    "quantity": 65,
    "orderType": "MARKET",
    "product": "NRML",
    "validity": "DAY"
  }
}
```

Stored producer result is labelled `testOnly: true` / `ruleReference: PAPER_TEST_SOURCE` and requires a non-empty PAPER allowlist. It is not a real connector.

## 4. Route A signal outbox row after apply (redacted)

```json
{
  "signalId": "SF-SIG-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  "status": "ACCEPTED",
  "mainStatus": "ACCEPTED",
  "routeARequestId": "ra-sample-1",
  "lastReturnSequence": 3,
  "latestReturnStatus": "OPEN",
  "filledQuantity": 65,
  "averagePrice": 120.5,
  "returnFeedback": {
    "eventId": "evt-matrix-POSITION-3",
    "eventType": "POSITION",
    "sequence": 3,
    "status": "OPEN",
    "position": { "netQty": 65, "averagePrice": 120.5 }
  }
}
```

## 5. Signed return callback (inbound, local signed simulator)

### Request — `POST /api/integration/kuber-alpha/route-a/return-events`

```http
POST /api/integration/kuber-alpha/route-a/return-events
Content-Type: application/json
X-Service-Id: kuber-alpha
X-Service-Timestamp: <redacted-timestamp>
X-Service-Nonce: <redacted-single-use-nonce>
X-Service-Signature: <redacted-hmac-over-exact-raw-body>
```

```json
{
  "schemaVersion": "1.0",
  "eventId": "evt-sample-0001",
  "eventType": "SIGNAL_ACCEPTED",
  "sequence": 1,
  "occurredAtUtc": "2027-01-02T04:00:05.000Z",
  "correlationId": "11111111-2222-4333-8444-555555555555",
  "signalId": "SF-SIG-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  "routeARequestId": "ra-sample-1",
  "externalStrategyId": "SF-STRAT-11111111-2222-4333-8444-555555555555",
  "canonicalStrategyId": "STR-000001-K01-01",
  "ownerSubLogin": "K01-01",
  "sourceId": "SRC-SAMPLE-1",
  "status": "ACCEPTED"
}
```

### Response acks (local)

```json
{ "accepted": true, "applied": true, "duplicate": false, "processingStatus": "APPLIED", "eventId": "evt-sample-0001", "signalId": "SF-SIG-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", "outboxId": "<outbox-id>", "eventType": "SIGNAL_ACCEPTED", "sequence": 1 }
```

```json
{ "accepted": true, "applied": false, "duplicate": true, "processingStatus": "APPLIED", "eventId": "evt-sample-0001", "signalId": "SF-SIG-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", "eventType": "SIGNAL_ACCEPTED", "sequence": 1 }
```

```json
{ "accepted": true, "applied": false, "duplicate": false, "processingStatus": "DEAD_LETTER", "eventId": "evt-unknown-1", "signalId": "SF-SIG-missing", "eventType": "SIGNAL_ACCEPTED", "sequence": 1, "rejectionReason": "ROUTE_A_RETURN_SIGNAL_NOT_FOUND" }
```

Feedback matrix (read-only; no execution state changes):
- `SIGNAL_ACCEPTED` → outbox `ACCEPTED` + `acceptedAt` + `routeARequestId`, feedback saved.
- `SIGNAL_REJECTED` → outbox `REJECTED` + reason code/message, feedback saved.
- `ORDER_ACKNOWLEDGED` / `ORDER_PARTIALLY_FILLED` / `ORDER_FILLED` / `ORDER_REJECTED` / `ORDER_CANCELLED` / `ORDER_MODIFIED` / `TRADE` / `POSITION` → outbox intake status unchanged; `latestReturnStatus`, `lastReturnSequence`, `returnFeedback`, optional `filledQuantity`/`averagePrice` updated only.
- Duplicate `eventId` → duplicate ack, no reapply; stale sequence → `STALE`; sequence gap → `GAP`; unknown signal/mismatch → `DEAD_LETTER`; invalid signature/replay/expired → 401 without storing; raw-body bytes must match exactly.

## 6. Source intake sample (local mock)

Signed provider webhook `POST /api/external-sources/{sourceId}/webhook` (SHARED_SECRET `X-Webhook-Secret` for Aalap profile or HMAC `<timestamp>.<rawBody>`):

```json
{
  "StrategyCode": "IVS",
  "Unique_S_ID": "AALAP-SAMPLE-1",
  "Calltype": "BUY",
  "WebHookTradeLeg": [
    {
      "LegID": "LEG-1",
      "SCP": "CE",
      "Strike": 25600,
      "Expiry": "2027-01-07",
      "Quantity": 1,
      "Lot": 65,
      "Exchange": "NFO",
      "Symbol": "NIFTY",
      "Token": "000000"
    }
  ]
}
```

Stored `RouteASourceEvent` sample (sanitized; secret-like keys removed):

```json
{
  "sourceId": "SRC-SAMPLE-1",
  "provider": "AALAP",
  "sourceType": "AALAP_CALL",
  "eventKey": "AALAP-SAMPLE-1",
  "externalStrategyId": "IVS",
  "direction": "ENTRY",
  "status": "HELD",
  "reasonCode": "ROUTE_A_SOURCE_MAPPING_NOT_FOUND",
  "payload": { "StrategyCode": "IVS", "Unique_S_ID": "AALAP-SAMPLE-1" }
}
```

## 7. Mapping & correlation examples (redacted/synthetic)

```json
{
  "strategyId": "<sf-strategy-uuid>",
  "externalStrategyId": "SF-STRAT-11111111-2222-4333-8444-555555555555",
  "ownerSubLogin": "K01-01",
  "sourceId": "SRC-SAMPLE-1",
  "canonicalStrategyId": "STR-000001-K01-01",
  "configVersion": 1,
  "kuberStrategyStatus": "REGISTERED_INACTIVE",
  "lastApprovalStatus": "APPROVED",
  "approvalEvidenceRef": "release-approval:<sample-id>"
}
```

Correlation chain (synthetic):
- `sourceId=SRC-SAMPLE-1`, `eventKey=AALAP-SAMPLE-1` → `RouteASourceEvent` → `RouteASignalOutbox.signalId=SF-SIG-...` / `correlationId=<uuid>` → Main Route A `routeARequestId=ra-sample-1` → return events `correlationId=<uuid>` / `signalId=SF-SIG-...` / `clientOrderId=CO-MATRIX-1` → outbox `returnFeedback`.

Error catalogue examples (local tests): `ROUTE_A_*_DISABLED` (503), `ROUTE_A_RETURN_CALLBACK_DISABLED` (503), `ROUTE_A_RECONCILIATION_DISABLED` (503), `ROUTE_A_RETURN_SIGNAL_NOT_FOUND`, `ROUTE_A_RETURN_SIGNAL_MISMATCH:<fields>`, `ROUTE_A_RETURN_STALE_SEQUENCE:last=N`, `ROUTE_A_RETURN_SEQUENCE_GAP:expected=N`, `NONCE_REPLAY`, `SIGNATURE_INVALID`, `TIMESTAMP_INVALID`, `AUTH_FAILED`, `ROUTE_A_SOURCE_MAPPING_NOT_FOUND`, `ROUTE_A_SOURCE_MAPPING_INACTIVE`, `ROUTE_A_SOURCE_BASE_STRATEGY_MISSING`, `ROUTE_A_SOURCE_TEMPLATE_RISK_INVALID`, `ROUTE_A_SOURCE_EXECUTION_FIELDS_MISSING`, `ROUTE_A_SOURCE_STRATEGY_NOT_ALLOWLISTED`, `ROUTE_A_SOURCE_BINDING_DISABLED` / `ROUTE_A_SOURCE_DISABLED` / `ROUTE_A_SOURCE_PAYLOAD_INVALID` / `ROUTE_A_SOURCE_SIGNAL_BLOCKED` (source held reasons), and eligibility codes including `ROUTE_A_APPROVAL_REQUIRED`, `ROUTE_A_MAPPING_REQUIRED`, `ROUTE_A_OWNER_MAPPING_REQUIRED`, `ROUTE_A_OWNER_MISMATCH`, `ROUTE_A_CANONICAL_MAPPING_REQUIRED`, `ROUTE_A_EXTERNAL_STRATEGY_MISMATCH`, `ROUTE_A_CANONICAL_STRATEGY_MISMATCH`, `ROUTE_A_CONFIG_VERSION_REQUIRED`, `ROUTE_A_VERSION_MISMATCH`, `ROUTE_A_SOURCE_REQUIRED`, `ROUTE_A_SOURCE_MAPPING_REQUIRED`, `ROUTE_A_SOURCE_MISMATCH`, `ROUTE_A_SOURCE_NOT_ACTIVE`, `ROUTE_A_STRATEGY_NOT_ALLOWLISTED`.
