# ProdUS scanner evidence review v1 (010.82)

Disabled by default. On 18 December 2026 the isolated one.com pilot ran the Spring
receiver and transport tests (12 passed, no skips) with synthetic scanner evidence,
H2, MockMvc and a delivery double. This is not a networked end-to-end release or
an active binding. This is a **review of selected scanner evidence**, not a new scan or
a language-driven coding agent. No process launch, source checkout, URL, provider credential,
model call, publication or product/workspace write is part of a review.

## Configuration and authority

Use one private service connection per binding. API and isolated scanner-worker processes
share the ProdUS database and exact `produs.review.binding-id` and
`produs.review.application-subject`. The latter is the approved Runtime caller's service
subject, not the browser user ID. Apply Liquibase V035 on the API before enabling either role.

- Scanner worker: existing `app.scanner.scheduler-enabled` and `app.scanner.worker-enabled`,
  plus `produs.review.worker-enabled=true`. The scheduler calls the review adapter separately
  from hosted scanning. Default `produs.review.poll-ms=2000`. Do not expose a public worker or
  copy ingress keys to it. The API must not run the private worker.
- API: `produs.review.enabled=true`, `produs.review.delivery-enabled=true`,
  a fixed HTTPS origin without a path (`produs.review.runtime-origin`), and a dedicated
  `produs.review.mcp-key`. Require auth on the normal catalog as well. The review key exposes
  **only** four tools via `X-MCP-API-KEY`; ordinary credentials never select the review catalog.
- Set `produs.review.runtime-key-id` and `produs.review.runtime-secret` for Runtime -> ProdUS
  (the binding's delivery key). Set `produs.review.worker-key-id` and
  `produs.review.worker-secret` for ProdUS -> Runtime (worker key).
  Inject independent high-entropy secrets of at least 32 characters, distinct from MCP
  credentials. Keys are bound to this issuer, audience and binding only. Require TLS at the
  ingress, preserve the raw paths, disable proxy buffering for SSE, and restrict service routes.
- Enable `produs.review.starts-enabled` only after verifying the worker, published binding and
  delivery destination. A worker heartbeat within 30 seconds is required for admission.
  Set it false to drain. Leave existing credentials, application subject, binding, API,
  scanner and delivery enabled until reconciled. Never reuse a binding ID for another target.

## Owner grant

The authenticated owner posts to `/api/scanner/review-grants`:

```json
{"productId":"<uuid>","scanId":"<uuid>","evidenceIds":["<uuid>"],"approveReadOnlyReview":true}
```

The API verifies current product and authorized source ownership, completed scan and tool,
and 1-32 distinct evidence items joined to matching normalized findings. Hidden or foreign
items reject the entire selection. Only structured scanner metadata is fingerprinted and
released through opaque references; no artifact, URL, source, log, title or finding prose.
Response: `{bindingId,reviewGrantRef,snapshotRef,evidenceScope,expiresAt}`. Expiry is epoch
milliseconds, one hour after approval. Only one delegation can bind to a grant.

The trusted backend supplies the refs to Runtime's private `POST /api/worker-runs/v1/runs`
with `bindingRef`, `objective`, its own service credentials and a stable Idempotency-Key.
This companion does not submit a run on approval or provide Runtime credentials to browsers.
Do not reuse the older production-target connection labelled as staging. For retirement,
an authorized service with the separate `worker:drain` scope closes Runtime admissions
on the current release with `POST /api/worker-runs/v1/releases/{releaseId}/drain`.
Keep callbacks, authorization and command reconciliation operating while outstanding
work drains. This cannot be undone by restarting the same release.

Owner `GET /api/scanner/review-grants/{ref}?after=0` returns up to 32 output entries with
local integer positions, plus per-sequence delivery state and attempt counts. Use the last
position for the next page. `DELETE` on the same
resource revokes access and fences work. Revocation is not an acknowledgment of remote shutdown.

## Signed service requests

HMAC-SHA256 with raw UTF-8 secret, base64url without padding. Input, no trailing newline:

```text
POST
<raw path>
<decimal epoch seconds>
<nonce>
<lowercase hex SHA256 of exact body bytes>
```

Headers: `X-LoomAI-Key-Id`, `X-LoomAI-Timestamp`, `X-LoomAI-Nonce` (16-128 base64url characters),
`X-LoomAI-Signature`. Five minutes skew. Replay protection is shared across both inbound
paths, independent of event time and semantic deduplication. No query strings. 32 KiB request
limit. On retry use the same body, fresh timestamp/signature and new nonce.

Runtime -> ProdUS, under `/api/loomai/worker-runs/v1/bindings/{bindingId}`:

- `POST /authorize`: `{version:1,reviewGrantRef,snapshotRef,bindingId,applicationSubject}`.
  Response 200 `{authorized:true,reviewGrantRef,snapshotRef,evidenceScope,expiresAt}`.
  Recheck on admission, resume and before each dispatch. No cached affirmative decisions.
- `POST /events`: `{version:1,runId,reviewGrantRef,snapshotRef,cursor,type}` plus fields below.
  Returns 202 `{cursor,disposition}` after commit. Cursor is opaque text. Same content is
  idempotent. Conflicts, skipped revisions, incomplete final reconciliation or attempts to
  reopen a terminal review return 409. Replay missing revisions in order with fresh signatures.
  Invalid signature/replay: 401. Invalid scope: 403. Invalid shape: 400. Too large: 413.
  Storage failure is not acceptance. Outputs are untrusted suggestions, never product actions.

| type | fields |
| --- | --- |
| progress | optional status, progress, total, message, summary |
| proposal | proposalId, revision from 1, status (provisional then revised, withdrawn or rejected), evidenceRefs, summary |
| final | status (completed, partial, failed, expired or cancelled), summary, coverage (refs), gaps, proposals list of {id,revision} |

ProdUS -> Runtime: `POST /api/worker-runs/v1/bindings/{bindingId}/events`. Body:
`{version:1,runId,delegationId,reviewGrantRef,snapshotRef,jobId,eventId,sequence,type,observedAt,data:{text,evidenceRefs}}`.
The current worker emits observation, completed and cancelled events, sequence from 1.
Receipt 202 `{eventId,receiptId,disposition,contiguousThrough}`. A persistent outbox retries
I/O failures, 408, 429 and 5xx with jitter and Retry-After up to eight attempts before
deadline. Reconcile gaps via status. Grant data and linked receipts are retained for a day
after expiry before periodic cleanup; expiry/revocation stops access immediately.

## Review MCP connection

`POST /mcp`, JSON-RPC 2.0 `tools/call`. Common `params.arguments`:
`{version:1,runId,delegationId,commandId,reviewGrantRef,snapshotRef,deadline}`.
Deadline is a fixed ISO-8601 instant not later than grant expiry. IDs and scope are
host-controlled, never prompt arguments. Map the same command ID to write idempotency.
Discover closed schemas through `tools/list`.

| tool | inputs | status |
| --- | --- | --- |
| produs.review.start | instruction, evidenceScope (approved refs or [snapshotRef]) | accepted |
| produs.review.steer | jobId, instruction, evidenceRefs, expectedJobRevision | applied, stale, rejected |
| produs.review.status | optional jobId, lookupCommandId, fromSequence inclusive | running, completed, failed, expired, cancelled, unknown |
| produs.review.cancel | reason, optional jobId | cancelled, already_terminal |

`result.structuredContent` is directly `{version,runId,delegationId,commandId,jobId,jobRevision,status}`.
Status adds jobState, receipts, eventWatermark, coverage, events and replayAvailable; unknown
does not identify a job. MCP errors use `isError:true`. Reconcile by delegation before any
retry. Identical writes return the original receipt; changed content conflicts. No new start
for a lost receipt. Only status is READ. Other actions require published approval limited to
this review. Instructions/reasons are opaque bounded text, not interpreted as selectors.

The private worker reports an inventory then accepts up to eight steering commands requesting
severity, confidence and redaction details for specific references. An idle window of up to 60 seconds
after a step allows steering before completion; pending requests take priority. The grant
and absolute deadline never extend. Completion means inventory and requested details only,
not proof that the product is ready. No source-level reasoning is performed here.

Optional `produs.review.progress-enabled=true` supports a flushed in-call notification on
review calls with explicit `Accept: application/json, text/event-stream`, negotiated
`MCP-Protocol-Version` 2025-06-18 or 2025-11-25 and `params._meta.progressToken`. No job,
authority or evidence is derived from that token. Otherwise use the ordinary JSON response.
Local transport checks do not prove propagation through the gateway, Platform or observer feed.
