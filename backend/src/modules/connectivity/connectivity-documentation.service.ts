import { Injectable } from '@nestjs/common';
import { ConnectivityStore } from './connectivity.store';
import { brandMarkdownLines, brandPdfHeaderOps } from '../../common/brand-pdf';
import {
  CONNECTIVITY_API_ENDPOINTS,
  CONNECTIVITY_COMPONENTS,
  CONNECTIVITY_HEADERS,
  CONNECTIVITY_PATHS,
  CONNECTIVITY_PROTOCOL_VERSION,
  CONNECTIVITY_SCOPES,
  SCREENER_SCOPES,
  STRATEGY_FACTORY_CONNECTIVITY_BOUNDARY,
  defaultConnections,
  getComponentDescriptor,
} from './connectivity.types';

function esc(value: string): string {
  return String(value || '').replace(/\|/g, '\\|');
}

/**
 * Generates live, implementation-accurate integration documentation (Markdown + minimal PDF)
 * for Strategy Factory components, engines, screeners and the Algo IQ connectivity contract.
 * It reads the actual catalog, endpoints and stored identities; it never lists hypothetical
 * endpoints as working APIs.
 */
@Injectable()
export class ConnectivityDocumentationService {
  constructor(private readonly store: ConnectivityStore) {}

  private publicBaseUrl(): string {
    return (process.env.PUBLIC_BASE_URL || process.env.STRATEGY_FACTORY_PUBLIC_URL || 'http://127.0.0.1:8031').replace(/\/+$/, '');
  }

  generateEngineMarkdown(engineId: string): string {
    const descriptor = getComponentDescriptor(engineId);
    if (!descriptor) return '# Algo IQ Connectivity Documentation\n\nThe requested engine is not registered in the Strategy Factory connectivity catalog.\n';
    const base = this.publicBaseUrl();
    const identity = this.store.identities.find((i) => i.identityId === descriptor.id);
    const keys = this.store.keys.filter((k) => k.identityId === descriptor.id).map((k) => ({
      keyId: k.keyId, label: k.label, scopes: k.scopes, expiresAtUtc: k.expiresAtUtc || null, useCount: k.useCount,
    }));
    const connections = this.store.connections.filter((c) => c.sourceEngineId === descriptor.id || c.destinationEngineId === descriptor.id);
    const verification = this.store.verifications[descriptor.id] || null;
    const lines: string[] = [];
    lines.push(...brandMarkdownLines());
    lines.push(`# ${descriptor.name} — Algo IQ Universal Connectivity & Security Guide`);
    lines.push('');
    lines.push(`**Component ID:** \`${descriptor.id}\`  `);
    lines.push(`**Kind:** ${descriptor.kind}  `);
    lines.push(`**Category:** ${descriptor.category}  `);
    lines.push(`**Direction:** ${descriptor.direction}  `);
    lines.push(`**Protocol:** ${descriptor.protocol}  `);
    lines.push(`**Protocol version:** ${CONNECTIVITY_PROTOCOL_VERSION}  `);
    lines.push(`**Strategy Factory base URL:** \`${base}\`  `);
    lines.push(`**Registered identity:** ${identity ? `active=${identity.active}, owner=${identity.ownerUserId}, client=${identity.clientId || '-'}` : 'not registered'}  `);
    lines.push(`**Authentication:** ${descriptor.docs.auth}  `);
    lines.push(`**Capabilities:** ${descriptor.capabilities.join(', ')}  `);
    lines.push(`**Dependencies:** ${descriptor.dependencies.length ? descriptor.dependencies.join(', ') : 'none'}  `);
    lines.push(`**Strategy Factory boundary:** No live trading · No positions · No trade imports · Vega = informational outputs only · DXCC = read-only engine information & live status · Execution belongs to Kuber Alpha  `);
    lines.push('');
    lines.push('## 1. Component introduction');
    lines.push('');
    lines.push(descriptor.description);
    lines.push('');
    lines.push('## 2. Connection architecture');
    lines.push('');
    lines.push(`- Supports **ONE_WAY**, **TWO_WAY** and **MULTI** connection modes; multiple simultaneous authorised connections are permitted.`);
    lines.push(`- Default endpoint: ${descriptor.defaultBaseUrl || 'configured by operator'}  `);
    lines.push(`- Current configured connections: ${connections.length ? connections.map((c) => `\`${c.connectionId}\` (${c.sourceEngineId} -> ${c.destinationEngineId}, ${c.direction}, ${c.status})`).join('; ') : 'none yet'}.`);
    lines.push(`- Verification evidence: ${verification ? `last verified ${verification.lastVerifiedAtUtc || '-'} (${verification.lastCode})` : 'no authenticated inbound handshake recorded yet'}.`);
    lines.push('');
    lines.push('## 3. Supported communication modes');
    lines.push('');
    lines.push('- **One-way:** authenticated event/signal/heartbeat submission in one direction.');
    lines.push('- **Two-way:** signed handshake, heartbeat acknowledgement and event exchange in both directions.');
    lines.push('- **Multi-engine:** one engine can hold N independent authenticated connections with independent credentials, scopes and heartbeat policies.');
    lines.push('- Non-REST transports (WebSocket/native) are supported through adapters while all control-plane authentication uses the signed handshake/heartbeat contract.');
    lines.push('');
    lines.push('## 4. Authentication and API key generation');
    lines.push('');
    lines.push('Every protected participant must have a registered identity and an independent API key. One global shared key is never used.');
    lines.push('');
    lines.push('1. In Strategy Factory open **Settings → API & Connectivity → API Keys** (or `/connectivity`).');
    lines.push(`2. Admin generates a key for identity \`${descriptor.id}\` via \`POST ${base}/api/connectivity/keys\` with \`{ "engineId": "${descriptor.id}", "label": "primary", "scopes": [...], "validityDays": 90 }\`.`);
    lines.push('3. The raw secret is returned **only once** in the create/rotate response. List APIs return a masked key ID, status, expiry, last-used and use count only.');
    lines.push('4. Secrets are sealed at rest with AES-256-GCM; raw credentials never appear in logs, URLs, audit details or unsigned payloads.');
    lines.push('5. Rotate with `POST /api/connectivity/keys/{keyId}/rotate` (optional grace window), revoke immediately with `POST .../revoke`, deactivate/reactivate with `POST .../disable` / `POST .../enable`, and verify with `POST .../test`.');
    lines.push(`6. Available scopes: ${[...SCREENER_SCOPES, CONNECTIVITY_SCOPES.ENGINE_HANDSHAKE, CONNECTIVITY_SCOPES.ENGINE_HEARTBEAT, CONNECTIVITY_SCOPES.ENGINE_EVENTS_WRITE, CONNECTIVITY_SCOPES.ENGINE_STATUS_READ].join(', ')}.`);
    lines.push(`7. Current keys for this component: ${keys.length ? keys.map((k) => `\`${k.keyId}\` (${k.label}, expires ${k.expiresAtUtc || 'never'}, uses ${k.useCount})`).join('; ') : 'none'}.`);
    lines.push('');
    lines.push('## 5. API key validity, expiry and revocation');
    lines.push('');
    lines.push('- Status lifecycle: `ACTIVE`, `GRACE`, `EXPIRED`, `REVOKED`, `DISABLED`. Only `ACTIVE` and `GRACE` authenticate.');
    lines.push('- Validation occurs on every handshake/heartbeat/event/alert/strategy request; expired or revoked keys are rejected fail-closed (`KEY_EXPIRED`, `KEY_REVOKED`, `KEY_DISABLED`).');
    lines.push('- Dashboard shows advance expiry warnings (`EXPIRES_SOON`) within 7 days; expired keys are counted separately.');
    lines.push('- Revocation is immediate for connectivity authentication. It never disables stop-loss, risk monitoring or kill-switch protection for running strategies.');
    lines.push('');
    lines.push('## 6. Screener Master API Key and strategy provenance');
    lines.push('');
    lines.push('A Screener uses **one Master API Key + N authorised strategies**. The key is bound to one `screenerId`, `ownerUserId` and `clientId`. Register strategies before publishing alerts. Alerts carry Screener ID, key ID, Strategy ID/name, owner, client, event ID, timestamp, signal, protocol version and signature; raw Master keys are never included in alert payloads.');
    lines.push('');
    lines.push(`- Register screener: \`POST ${base}/api/connectivity/screeners\` (admin) → returns first Master API key secret once.`);
    lines.push(`- Register N strategies: \`POST ${base}/api/connectivity/screeners/{screenerId}/strategies\` or signed \`POST ${base}${CONNECTIVITY_PATHS.SCREENER_STRATEGY}\`.`);
    lines.push(`- Publish signed alerts: \`POST ${base}${CONNECTIVITY_PATHS.SCREENER_ALERT}\` (headers X-AI-Screener-Id, X-AI-Key-Id, X-AI-Strategy-Id, X-AI-Timestamp, X-AI-Nonce, X-AI-Signature).`);
    lines.push('- Duplicate `eventId` per screener is idempotent and never creates duplicate strategy/event rows.');
    lines.push('- Screener-created strategies preserve provenance (`screenerId`, `parentKeyId`, `ownerUserId`, `clientId`, `provenanceHash`, `configHash`) in Strategy Factory and in the canonical definition sent to Kuber Alpha; authentication never auto-authorises live trading.');
    lines.push('');
    lines.push('## 7. Implemented API endpoints');
    lines.push('');
    lines.push('| Method | Path | Purpose | Auth |');
    lines.push('|---|---|---|---|');
    for (const endpoint of CONNECTIVITY_API_ENDPOINTS) {
      lines.push(`| ${endpoint.method} | \`${endpoint.path}\` | ${esc(endpoint.purpose)} | ${esc(endpoint.auth)} |`);
    }
    lines.push('');
    lines.push('### Handshake request/response');
    lines.push('');
    lines.push('`POST /api/connectivity/inbound/handshake` — headers: `X-AI-Engine-Id` (or `X-KA-Engine-Id`), `X-AI-Key-Id`, `X-AI-Timestamp`, `X-AI-Nonce`, `X-AI-Signature`. Body is any JSON (e.g. `{"type":"hello"}`). Canonical string:');
    lines.push('');
    lines.push('```text');
    lines.push('METHOD\\nPATH\\nsha256_hex(body)\\nengineId\\nkeyId\\ntimestamp\\nnonce');
    lines.push('```');
    lines.push('');
    lines.push('Response includes `verified`, `result`, `serverTimestamp`, `serverSignature` and headers `X-AI-Server-Timestamp`, `X-AI-Server-Signature` (also X-KA-* aliases). Response canonical: `RESPONSE\\nengineId\\nkeyId\\nserverTimestamp\\nrequestNonce`. Timestamp tolerance: 300 seconds; nonces are single-use (replay rejected 409).');
    lines.push('');
    lines.push('### Heartbeat protocol');
    lines.push('');
    lines.push(`\`POST ${base}${CONNECTIVITY_PATHS.HEARTBEAT}\` signed exactly like handshake (scope \`engine.heartbeat\`). Defaults: interval 5s, response timeout 3s, missed threshold 3, maximum retry attempts 10, alert repeat 60s. A TCP socket alone is never treated as healthy; only application-level signed heartbeat acknowledgement marks a connection ACTIVE.`);
    lines.push('');
    lines.push('## 8. Retry, automatic recovery and persistent alerts');
    lines.push('');
    lines.push('- On failure the connection records error/last success, reconnects with exponential backoff + jitter, revalidates credential, performs handshake, restores subscriptions and verifies heartbeat.');
    lines.push('- After configured retry exhaustion the connection becomes `FAILED`, a persistent popup/dashboard alert is raised and repeated every 60 seconds until recovery or authorised resolution. Acknowledging does not suppress monitoring.');
    lines.push('- Recovery resolves alerts, records recovery time, downtime and retry count, sends a recovery notification and marks ACTIVE only after verified application-level communication. Recovery is idempotent and never creates duplicate orders, signals or events; it restarts only the connection worker, not trading engines.');
    lines.push(`- Current connection heartbeat/timeout/retry defaults: ${JSON.stringify(defaultConnections()[0]?.heartbeat || {})}`);
    lines.push('');
    lines.push('## 9. Security requirements');
    lines.push('');
    lines.push('- TLS in production for all endpoints; encrypted secret storage (AES-256-GCM vault); role-based access (admin for mutations, analyst+ for read).');
    lines.push('- HMAC-SHA256 signed requests with timestamp tolerance and single-use nonce replay protection.');
    lines.push('- Least-privilege scopes; per-component/per-screener/per-strategy credentials; tenant owner/client isolation; failed auth monitoring and audit logging.');
    lines.push('- No unsigned payload identity is trusted: owner/client from signed identity context is compared to stored records; mismatches rejected 403.');
    lines.push('');
    lines.push('## 10. Integration examples');
    lines.push('');
    lines.push('### Python');
    lines.push('```python');
    lines.push('import hashlib, hmac, json, time, uuid, urllib.request');
    lines.push(`BASE = '${base}'`);
    lines.push(`ENGINE_ID = '${descriptor.id}'`);
    lines.push("KEY_ID = 'ak_...'");
    lines.push("SECRET = '...'  # server-side only");
    lines.push("path = '/api/connectivity/inbound/handshake'");
    lines.push("body = json.dumps({'type': 'hello'}).encode()");
    lines.push("ts = str(int(time.time())); nonce = uuid.uuid4().hex");
    lines.push("canonical = '\\n'.join(['POST', path, hashlib.sha256(body).hexdigest(), ENGINE_ID, KEY_ID, ts, nonce])");
    lines.push("sig = hmac.new(SECRET.encode(), canonical.encode(), hashlib.sha256).hexdigest()");
    lines.push("req = urllib.request.Request(BASE + path, data=body, method='POST', headers={'Content-Type':'application/json','X-AI-Engine-Id':ENGINE_ID,'X-AI-Key-Id':KEY_ID,'X-AI-Timestamp':ts,'X-AI-Nonce':nonce,'X-AI-Signature':sig})");
    lines.push("print(urllib.request.urlopen(req).read().decode())");
    lines.push('```');
    lines.push('');
    lines.push('### JavaScript');
    lines.push('```javascript');
    lines.push("import crypto from 'node:crypto';");
    lines.push(`const base = '${base}', engineId = '${descriptor.id}', keyId = 'ak_...', secret = process.env.SF_CONNECTIVITY_SECRET;`);
    lines.push("const path = '/api/connectivity/inbound/handshake', body = JSON.stringify({ type: 'hello' });");
    lines.push("const ts = String(Math.floor(Date.now()/1000)), nonce = crypto.randomBytes(16).toString('hex');");
    lines.push("const bodyHash = crypto.createHash('sha256').update(body).digest('hex');");
    lines.push("const canonical = ['POST', path, bodyHash, engineId, keyId, ts, nonce].join('\\n');");
    lines.push("const signature = crypto.createHmac('sha256', secret).update(canonical).digest('hex');");
    lines.push("const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-AI-Engine-Id': engineId, 'X-AI-Key-Id': keyId, 'X-AI-Timestamp': ts, 'X-AI-Nonce': nonce, 'X-AI-Signature': signature }, body });");
    lines.push('console.log(await res.json());');
    lines.push('```');
    lines.push('');
    lines.push('### C++ (libcurl / OpenSSL sketch)');
    lines.push('```cpp');
    lines.push(`// POST ${base}/api/connectivity/inbound/handshake`);
    lines.push('// bodyHash = sha256_hex(body); canonical = METHOD + "\\n" + PATH + "\\n" + bodyHash + "\\n" + engineId + "\\n" + keyId + "\\n" + timestamp + "\\n" + nonce');
    lines.push('// signature = hex(HMAC_SHA256(secret, canonical)); send X-AI-Engine-Id / X-AI-Key-Id / X-AI-Timestamp / X-AI-Nonce / X-AI-Signature');
    lines.push('```');
    lines.push('');
    lines.push('### Screener alert example');
    lines.push('```python');
    lines.push(`path = '${CONNECTIVITY_PATHS.SCREENER_ALERT}'`);
    lines.push("canonical = '\\n'.join(['POST', path, hashlib.sha256(body).hexdigest(), screener_id, key_id, strategy_id, ts, nonce])");
    lines.push('# send X-AI-Screener-Id / X-AI-Key-Id / X-AI-Strategy-Id / X-AI-Timestamp / X-AI-Nonce / X-AI-Signature');
    lines.push('```');
    lines.push('');
    lines.push('## 11. Integration with Kuber Alpha, DXCC and Vega boundary');
    lines.push('');
    for (const example of descriptor.docs.integrationExamples) lines.push(`- ${example}`);
    lines.push(`- Kuber Alpha protocol headers use X-KA-* aliases accepted by Strategy Factory; Strategy Factory outbound to Kuber Alpha calls \`/api/v1/connectivity/inbound/handshake\` and \`/heartbeat\` with engine id \`strategy_builder\` and a provisioned engine key.`);
    lines.push(`- DXCC outbound heartbeat uses \`/api/connectivity/validate|handshake|heartbeat\` with \`x-api-key\` and \`connectionId\`; DXCC read-only engine information & live status is fetched from \`GET ${base}/api/connectivity/dxcc/refresh\` -> DXCC \`GET /api/v1/engines/connectivity\` with DXCC read-only API key (scope connectivity:read, imported sealed via \`POST /api/connectivity/connections/conn-strategy-factory-dxcc/read-credential\`). When the consolidated v1 endpoint is not deployed (HTTP 404/405), Strategy Factory automatically falls back to DXCC legacy read-only endpoints using a sealed read-only username/password: \`POST /api/auth/login\` (session cookie kept in memory only) then \`GET /api/connectivity/connections\`, \`/api/connectivity/identities\` and \`/api/alerts?sourceType=connectivity&status=open&limit=200\`, labelled \`legacy-fallback\` (or \`legacy\` when legacy credentials are the only read credential).`);
    lines.push(`- DXCC is the single source of truth for engine information and live status (LIVE/DEGRADED/STALE/DISCONNECTED/UNAVAILABLE/NOT_CONFIGURED); Strategy Factory only reads and displays cached status honestly, never probes engines or changes DXCC.`);
    lines.push(`- Strategy Factory is an authoring/publication surface only: **no live trading, no positions, no trade imports**. Kuber Alpha owns execution, orders and operational positions. Vega is shared with Strategy Factory only for getting informed informational outputs (read-only); no order placement, no position import, no trade import and no execution handoff originates from Strategy Factory.`);
    lines.push(`- Strategy Factory -> Kuber Alpha canonical sync remains the only strategy publication path; connectivity authentication never places orders or activates a strategy.`);
    lines.push('');
    lines.push('## 12. Error codes');
    lines.push('');
    lines.push('`IDENTITY_NOT_FOUND`, `IDENTITY_INACTIVE`, `KEY_UNKNOWN`, `KEY_IDENTITY_MISMATCH`, `KEY_KEY_SCREENER_MISMATCH`, `KEY_REVOKED`, `KEY_EXPIRED`, `KEY_DISABLED`, `KEY_SECRET_UNAVAILABLE`, `SCOPE_MISSING`, `HANDSHAKE_TIMESTAMP_INVALID`, `HANDSHAKE_TIMESTAMP_EXPIRED`, `HANDSHAKE_NONCE_INVALID`, `HANDSHAKE_SIGNATURE_MISMATCH`, `HANDSHAKE_REPLAY`, `SIGNATURE_INVALID_FORMAT`, `SIGNATURE_TIMESTAMP_EXPIRED`, `SIGNATURE_NONCE_INVALID`, `SIGNATURE_MISMATCH`, `SIGNATURE_REPLAY`, `SCREENER_ID_REQUIRED`, `SCREENER_KEY_ID_REQUIRED`, `SCREENER_INACTIVE`, `STRATEGY_ID_REQUIRED`, `STRATEGY_NOT_AUTHORIZED`, `STRATEGY_SCREENER_MISMATCH`, `STRATEGY_NAME_MISMATCH`, `STRATEGY_HEADER_MISMATCH`, `STRATEGY_CONFIG_INVALID`, `STRATEGY_ALREADY_REGISTERED`, `EVENT_ID_REQUIRED`, `EVENT_ALREADY_PROCESSED`, `OWNER_MISMATCH`, `CLIENT_MISMATCH`, `CREDENTIAL_NOT_CONFIGURED`, `CREDENTIAL_EXPIRED`, `CREDENTIAL_DECRYPT_FAILED`, `ENDPOINT_NOT_CONFIGURED`, `CONNECTION_DISABLED`, `CONNECTION_NOT_FOUND`, `DXCC_READ_CREDENTIAL_NOT_CONFIGURED`, `DXCC_READ_CREDENTIAL_UNREADABLE`, `DXCC_AUTH_REJECTED`, `DXCC_V1_NOT_DEPLOYED`, `DXCC_DEMO_MODE_ACTIVE`, `DXCC_RATE_LIMITED`, `DXCC_UNREACHABLE`, `DXCC_API_ERROR`, `DXCC_CONNECTION_NOT_CONFIGURED`, `DXCC_CONNECTION_DISABLED`, `DXCC_ENGINE_NOT_FOUND`.');
    lines.push('');
    lines.push('## 13. Troubleshooting');
    lines.push('');
    for (const item of descriptor.docs.troubleshooting) lines.push(`- ${item}`);
    lines.push('- `KEY_READY_UNVERIFIED`: key exists but no fresh signed handshake/heartbeat has been received yet.');
    lines.push('- `CREDENTIAL_NOT_CONFIGURED`: import the provider credential or provision a Kuber Alpha engine key in connection settings, then Test Connection.');
    lines.push('- `420/202 HANDSHAKE_PENDING` (DXCC): acknowledge the handshake challenge; the monitor retries until application heartbeat becomes ACTIVE.');
    lines.push('- `KEY_EXPIRED/REVOKED/DISABLED`: rotate/create an active key or reactivate a disabled key; revocation for connectivity never turns off risk protection.');
    lines.push('');
    lines.push('## 14. Version history and protocol compatibility');
    lines.push('');
    lines.push(`- Connectivity protocol: \`${CONNECTIVITY_PROTOCOL_VERSION}\` (handshake/heartbeat/engine events/screener alerts).  `);
    lines.push('- Kuber Alpha compatibility: same canonical strings and header aliases (`X-KA-*`) accepted; engine id alias `strategy_builder` maps to Strategy Factory.  ');
    lines.push('- DXCC compatibility: DXCC Connectivity Framework connectionId/validate/handshake/heartbeat payloads and x-api-key credential plus read-only GET /api/v1/engines/connectivity consumption (engine information, live status, heartbeat/latency, alerts) with sealed read-only x-api-key scope connectivity:read.  ');
    lines.push('- Strategy Factory safety boundary: no live trading, no positions, no trade imports; Vega informational outputs only; execution belongs to Kuber Alpha.  ');
    lines.push(`- Generated at ${new Date().toISOString()} from live catalog/registry state.  `);
    lines.push('');
    return lines.join('\n');
  }

  generateScreenerMarkdown(screenerId: string): string {
    const screener = this.store.screeners.find((s) => s.screenerId.toLowerCase() === screenerId.trim().toLowerCase());
    if (!screener) return '# Screener Master API Connectivity\n\nScreener not found in the live identity registry.\n';
    const keys = this.store.screenerKeys.filter((k) => k.screenerId === screener.screenerId);
    const strategies = this.store.screenerStrategies.filter((s) => s.screenerId === screener.screenerId);
    const events = this.store.screenerEvents.filter((e) => e.screenerId === screener.screenerId);
    const base = this.publicBaseUrl();
    const lines: string[] = [];
    lines.push(...brandMarkdownLines());
    lines.push(`# Screener ${screener.screenerId} (${screener.name}) — Algo IQ Connectivity & Security Guide`);
    lines.push('');
    lines.push(`**Screener ID:** \`${screener.screenerId}\`  `);
    lines.push(`**Owner User ID:** \`${screener.ownerUserId}\`  `);
    lines.push(`**Client ID:** \`${screener.clientId}\`  `);
    lines.push(`**Active:** ${screener.active}  `);
    lines.push(`**Strategy Factory boundary:** authoring/publication only — no live trading, no positions, no trade imports; created strategies remain inactive until Kuber Alpha validation/governance/approval.  `);
    lines.push(`**Strategy Factory base URL:** \`${base}\`  `);
    lines.push(`**Registered strategies:** ${strategies.length} / Master API keys: ${keys.length} / Events received: ${events.length}  `);
    lines.push('');
    lines.push('## 1. Core rule: one Screener = one Master API Key + N authorised strategies');
    lines.push('');
    lines.push('A Screener Master API key is scoped to this Screener ID and its stored owner/client. The same key can authenticate N registered strategy IDs. Every alert must present an authorised Strategy ID belonging to this screener.');
    lines.push('');
    lines.push('## 2. Authentication');
    lines.push('');
    lines.push('Signed requests use headers `X-AI-Screener-Id` (X-KA-Screener-Id alias accepted), `X-AI-Key-Id`, `X-AI-Strategy-Id`, `X-AI-Timestamp`, `X-AI-Nonce`, `X-AI-Signature` (hex HMAC-SHA256). Canonical string:');
    lines.push('');
    lines.push('```text');
    lines.push('METHOD\\nPATH\\nsha256_hex(body)\\nscreenerId\\nkeyId\\nstrategyId\\ntimestamp\\nnonce');
    lines.push('```');
    lines.push('');
    lines.push('The raw Screener Master API key is never included in alert payloads or URLs. Timestamp tolerance is 300 seconds and nonces are single-use (replay rejected 409).');
    lines.push('');
    lines.push('## 3. Key lifecycle & expiry');
    lines.push('');
    lines.push(`- Keys are generated/rotated/revoked via \`${base}/api/connectivity/screeners/${screener.screenerId}/keys\` and shown once.`);
    lines.push('- Key statuses: ACTIVE, GRACE, EXPIRED, REVOKED, DISABLED. Only ACTIVE/GRACE authenticate.');
    lines.push(`- Current keys: ${keys.length ? keys.map((k) => `\`${k.keyId}\` (${k.label}, scopes ${k.scopes.join(',')}, expires ${k.expiresAtUtc || 'never'}, uses ${k.useCount})`).join('; ') : 'none'}.`);
    lines.push('- Revocation is immediate for screener authentication/publishing; running risk monitoring and stop-loss protection are unaffected.');
    lines.push('');
    lines.push('## 4. Register N strategies & strategy provenance');
    lines.push('');
    lines.push(`- Admin endpoint: \`POST ${base}/api/connectivity/screeners/${screener.screenerId}/strategies\` with \`{ "strategyName": "NIFTY_STRADDLE", "config": { ... } }\`.`);
    lines.push(`- Real-time signed endpoint: \`POST ${base}${CONNECTIVITY_PATHS.SCREENER_STRATEGY}\` (scope \`${CONNECTIVITY_SCOPES.SCREENER_STRATEGY_CREATE}\`).`);
    lines.push('- Each strategy receives a unique Strategy ID, provenance hash, config hash, source SCREENER, owner/client mapping and is registered inactive — normal validation, Master Risk Governance and approval are still required before live trading.');
    lines.push(`- Registered strategies: ${strategies.length ? strategies.map((s) => `\`${s.strategyId}\` (${s.strategyName}, events ${s.eventCount}, provenance ${s.provenanceHash.slice(0, 12)}…)`).join('; ') : 'none yet'}.`);
    lines.push('- Forwarding to Kuber Alpha preserves provenance in the canonical definition `source.provenance` and sync payload; Kuber Alpha must independently validate it.');
    lines.push('');
    lines.push('## 5. Publish signed alerts');
    lines.push('');
    lines.push(`\`POST ${base}${CONNECTIVITY_PATHS.SCREENER_ALERT}\` with body containing eventId, eventType, strategyId, strategyName, ownerUserId, clientId, eventTimestampUtc, protocolVersion, severity, message, signal.`);
    lines.push('Required scopes: `screener.alerts.publish`; strategy must belong to this screener; duplicate eventId is idempotent.');
    lines.push('');
    lines.push('### Example (Python)');
    lines.push('```python');
    lines.push('import hashlib, hmac, json, time, uuid, urllib.request');
    lines.push(`BASE='${base}'`);
    lines.push(`SCREENER_ID='${screener.screenerId}'; STRATEGY_ID='<registered strategy id>'`);
    lines.push("KEY_ID='sk_...'; SECRET='...'");
    lines.push(`path='${CONNECTIVITY_PATHS.SCREENER_ALERT}'`);
    lines.push("body=json.dumps({'eventId':uuid.uuid4().hex,'eventType':'SIGNAL','strategyId':STRATEGY_ID,'signal':{'price':25650}}).encode()");
    lines.push("ts=str(int(time.time())); nonce=uuid.uuid4().hex");
    lines.push("canonical='\\n'.join(['POST',path,hashlib.sha256(body).hexdigest(),SCREENER_ID,KEY_ID,STRATEGY_ID,ts,nonce])");
    lines.push("sig=hmac.new(SECRET.encode(),canonical.encode(),hashlib.sha256).hexdigest()");
    lines.push("req=urllib.request.Request(BASE+path,data=body,method='POST',headers={'Content-Type':'application/json','X-AI-Screener-Id':SCREENER_ID,'X-AI-Key-Id':KEY_ID,'X-AI-Strategy-Id':STRATEGY_ID,'X-AI-Timestamp':ts,'X-AI-Nonce':nonce,'X-AI-Signature':sig})");
    lines.push("print(urllib.request.urlopen(req).read().decode())");
    lines.push('```');
    lines.push('');
    lines.push('### Example (JavaScript)');
    lines.push('```javascript');
    lines.push("import crypto from 'node:crypto';");
    lines.push(`const base='${base}', screenerId='${screener.screenerId}', strategyId='<strategy id>', keyId='sk_...', secret=process.env.SCREENER_KEY_SECRET;`);
    lines.push(`const path='${CONNECTIVITY_PATHS.SCREENER_ALERT}', body=JSON.stringify({ eventId: crypto.randomUUID(), eventType:'SIGNAL', strategyId, signal:{ price: 25650 } });`);
    lines.push("const ts=String(Math.floor(Date.now()/1000)), nonce=crypto.randomBytes(16).toString('hex');");
    lines.push("const canonical=['POST',path,crypto.createHash('sha256').update(body).digest('hex'),screenerId,keyId,strategyId,ts,nonce].join('\\n');");
    lines.push("const signature=crypto.createHmac('sha256',secret).update(canonical).digest('hex');");
    lines.push("const res=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','X-AI-Screener-Id':screenerId,'X-AI-Key-Id':keyId,'X-AI-Strategy-Id':strategyId,'X-AI-Timestamp':ts,'X-AI-Nonce':nonce,'X-AI-Signature':signature},body});");
    lines.push('console.log(await res.json());');
    lines.push('```');
    lines.push('');
    lines.push('## 6. Heartbeat, retry and monitoring');
    lines.push('');
    lines.push('Screener connections are monitored by the central dashboard: key expiry warnings, authentication failures, events received, strategy counts and provenance status. Failed key/auth checks are audited; no unauthenticated alert can create strategies or signals.');
    lines.push('');
    lines.push('## 7. Error codes & troubleshooting');
    lines.push('');
    lines.push('- `SCREENER_ID_REQUIRED` / `SCREENER_KEY_ID_REQUIRED`: missing headers.');
    lines.push('- `KEY_UNKNOWN` / `KEY_KEY_SCREENER_MISMATCH` / `KEY_EXPIRED` / `KEY_REVOKED` / `KEY_DISABLED`: credential problem; create/rotate/reactivate an active key.');
    lines.push('- `SIGNATURE_MISMATCH`: canonical string/newline mismatch or wrong strategyId header.');
    lines.push('- `SIGNATURE_TIMESTAMP_EXPIRED` / `SIGNATURE_REPLAY`: clock skew >300s or reused nonce; sign a fresh request.');
    lines.push('- `STRATEGY_NOT_AUTHORIZED` / `STRATEGY_SCREENER_MISMATCH`: register the strategy under this screener first.');
    lines.push('- `OWNER_MISMATCH` / `CLIENT_MISMATCH`: payload owner/client differs from the signed screener identity.');
    lines.push('- `EVENT_ALREADY_PROCESSED`: duplicate eventId for strategy creation.');
    lines.push('');
    lines.push('## 8. Version history');
    lines.push('');
    lines.push(`- Protocol ${CONNECTIVITY_PROTOCOL_VERSION}; same canonical protocol and headers accepted by Kuber Alpha (X-KA-* aliases).`);
    lines.push(`- Generated at ${new Date().toISOString()} from live screener identity/registry state.`);
    lines.push('');
    return lines.join('\n');
  }

  generateOverviewMarkdown(): string {
    const lines = [...brandMarkdownLines(), '# Algo IQ Universal Engine Connectivity — Strategy Factory Documentation', ''];
    lines.push(`Generated at ${new Date().toISOString()} · Protocol ${CONNECTIVITY_PROTOCOL_VERSION} · Base URL ${this.publicBaseUrl()}`);
    lines.push('');
    lines.push('This document is generated from the live implemented catalog and registries. Every endpoint listed is implemented in Strategy Factory.');
    lines.push('');
    lines.push('## Strategy Factory safety boundary (Stage 2)');
    lines.push('');
    lines.push(`- **No live trading** (order placement/execution: \`${STRATEGY_FACTORY_CONNECTIVITY_BOUNDARY.liveTrading}\`) — Kuber Alpha owns execution.`);
    lines.push(`- **No positions** (Strategy Factory does not show/import operational positions) and **no trade imports**.`);
    lines.push(`- **DXCC** is consumed read-only for engine information and all live status via \`GET /api/v1/engines/connectivity\` (x-api-key scope connectivity:read); DXCC remains source of truth, Strategy Factory never probes engines or changes DXCC.`);
    lines.push(`- **Vega** is shared only for getting informed **informational outputs** (read-only); Strategy Factory never sends orders, imports positions/trades or activates live trading.`);
    lines.push('');
    const dxccSnapshot = this.store.dxccEngineConnectivity;
    lines.push('## DXCC engine information & live status snapshot');
    lines.push('');
    if (!dxccSnapshot) {
      lines.push('- No DXCC snapshot fetched yet. Configure the DXCC read-only API key and call `POST /api/connectivity/dxcc/refresh` (or open `/connectivity` → DXCC Engines).');
    } else {
      lines.push(`- Source: DXCC · API mode: ${dxccSnapshot.apiMode} · schema: ${dxccSnapshot.schemaVersion} · available=${dxccSnapshot.available} · stale=${dxccSnapshot.stale}`);
      lines.push(`- Generated: ${dxccSnapshot.generatedAtUtc} · last successful sync: ${dxccSnapshot.lastSuccessfulSyncUtc || '-'} · last error: ${dxccSnapshot.errorCode ? `${dxccSnapshot.errorCode}: ${dxccSnapshot.error}` : 'none'}`);
      lines.push(`- Engines: ${dxccSnapshot.summary.totalEngines} total · LIVE ${dxccSnapshot.summary.live} · DEGRADED ${dxccSnapshot.summary.degraded} · STALE ${dxccSnapshot.summary.stale} · DISCONNECTED ${dxccSnapshot.summary.disconnected} · UNAVAILABLE ${dxccSnapshot.summary.unavailable} · NOT_CONFIGURED ${dxccSnapshot.summary.notConfigured} · active alerts ${dxccSnapshot.summary.activeAlerts}`);
      for (const engine of dxccSnapshot.engines.slice(0, 50)) {
        lines.push(`  - \`${engine.engineId}\` (${engine.engineName}) → status **${engine.status}**, heartbeat age ${engine.heartbeatAgeSeconds ?? '-'}s, latency ${engine.averageLatencyMs ?? engine.connectionLatencyMs ?? '-'}ms, alerts ${engine.activeAlerts}, connections ${engine.connectionsTotal ?? engine.connections.length}`);
      }
    }
    lines.push('');
    for (const component of CONNECTIVITY_COMPONENTS) {
      lines.push(`- **${component.name}** (\`${component.id}\`): ${component.direction} · ${component.protocol} · auth ${component.docs.auth}`);
    }
    lines.push('');
    lines.push('## API endpoints');
    lines.push('');
    lines.push('| Method | Path | Purpose | Auth |');
    lines.push('|---|---|---|---|');
    for (const endpoint of CONNECTIVITY_API_ENDPOINTS) lines.push(`| ${endpoint.method} | \`${endpoint.path}\` | ${esc(endpoint.purpose)} | ${esc(endpoint.auth)} |`);
    lines.push('');
    lines.push('## Header aliases');
    lines.push('');
    for (const [key, value] of Object.entries(CONNECTIVITY_HEADERS)) lines.push(`- ${key}: \`${value}\``);
    lines.push('');
    return lines.join('\n');
  }

  /** Minimal self-contained PDF generator (no external dependency) for Markdown-derived documentation. */
  buildPdf(title: string, markdown: string): Buffer {
    const plainLines: string[] = [];
    const rawLines = markdown.split(/\r?\n/);
    for (const raw of rawLines) {
      const cleaned = raw
        .replace(/```[a-z]*/gi, '')
        .replace(/[`*_#]/g, '')
        .replace(/[^\x20-\x7E]/g, ' ')
        .replace(/\s+/g, ' ')
        .trimEnd();
      if (!cleaned) { plainLines.push(''); continue; }
      const max = 105;
      for (let i = 0; i < cleaned.length; i += max) plainLines.push(cleaned.slice(i, i + max));
      if (plainLines.length > 4000) { plainLines.push('... truncated ...'); break; }
    }
    const linesPerPage = 52;
    const pages: string[][] = [];
    for (let i = 0; i < plainLines.length; i += linesPerPage) pages.push(plainLines.slice(i, i + linesPerPage));
    if (pages.length === 0) pages.push([title]);
    const escapePdf = (text: string) => text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const objects: string[] = [];
    const addObject = (body: string) => { objects.push(body); return objects.length; };
    const fontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    const pageRefs: Array<{ pageId: number; contentId: number }> = [];
    // reserve pages tree id: built after pages; use helper to add page objects later.
    for (const pageLines of pages) {
      const streamLines = [
        brandPdfHeaderOps(40, 834, 20),
        ...pageLines.map((line, idx) => {
          const y = 790 - idx * 14;
          return `BT /F1 ${idx === 0 ? 11 : 9} Tf 40 ${y} Td (${escapePdf(line)}) Tj ET`;
        }),
      ].join('\n');
      const contentId = addObject(`<< /Length ${Buffer.byteLength(streamLines, 'latin1')} >>\nstream\n${streamLines}\nendstream`);
      pageRefs.push({ pageId: 0, contentId });
    }
    const pagesIds: number[] = [];
    for (const ref of pageRefs) {
      const pageId = addObject(`<< /Type /Page /Parent 0 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${ref.contentId} 0 R >>`);
      pagesIds.push(pageId);
    }
    const pagesTreeId = addObject(`<< /Type /Pages /Kids [${pagesIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pagesIds.length} >>`);
    const catalogId = addObject(`<< /Type /Catalog /Pages ${pagesTreeId} 0 R >>`);
    for (const id of pagesIds) {
      const idx = id - 1;
      objects[idx] = objects[idx].replace('/Parent 0 0 R', `/Parent ${pagesTreeId} 0 R`);
    }
    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];
    for (let i = 0; i < objects.length; i += 1) {
      offsets.push(Buffer.byteLength(pdf, 'latin1'));
      pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefOffset = Buffer.byteLength(pdf, 'latin1');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i += 1) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(pdf, 'latin1');
  }
}
