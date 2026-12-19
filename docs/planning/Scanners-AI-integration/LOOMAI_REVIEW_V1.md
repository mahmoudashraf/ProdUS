# ProdUS scanner evidence review v1 (010.82)

**Demos release:** Follow the [private pilot handoff](PRODUS_OPENAI_EVIDENCE_PILOT.md)
for the new opt-in AI worker. It supersedes the worker, consent and host instructions
below for that pilot only. The remaining sections describe the default metadata adapter,
the common LoomAI contract and the initial release candidate.

Disabled by default. On 18 December 2026 the isolated one.com pilot ran the Spring
receiver and transport tests (12 passed, no skips) with synthetic scanner evidence,
H2, MockMvc and a delivery double. This is not a networked end-to-end release or
an active binding. This is a **review of selected scanner evidence**, not a new scan or
a language-driven coding agent. No process launch, source checkout, URL, provider credential,
direct model call, publication or product/workspace write is part of the ProdUS worker.
In the default configuration only the delegated LoomAI Brain performs inference.
See the [release handoff](#release-handoff-19-december-2026).

## Configuration and authority

Use one private service connection per binding. API and isolated scanner-worker processes
share the ProdUS database and exact `produs.review.binding-id` and
`produs.review.application-subject`. The latter is the approved Runtime caller's service
subject, not the browser user ID. Apply Liquibase through V036 on the API before enabling either role.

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

## Owner experience and API

The new flow is **Product Details > Scanners > AI evidence review**. It is hidden unless
the backend is configured and the signed-in user owns the product. Start is a separate
explicit decision for one selection, never a side effect of scanning or opening the page.
The browser uses only the normal ProdUS session. The backend rechecks ownership, scope,
expiry and the immutable evidence snapshot on every review operation.

| Authenticated ProdUS request | Behavior |
| --- | --- |
| `GET /api/scanner/reviews?productId=<uuid>` | Eligible evidence grouped by scan in the UI, availability and recent unexpired owner requests. No implicit start. |
| `POST /api/scanner/reviews` | Grant payload below plus a fresh UUID `requestId`. Persist approval, then submit to Runtime outside the DB transaction. Return 202 and the report. |
| `GET /api/scanner/reviews/{ref}` | Saved progress, current question, suggestions and coverage, plus Runtime status while active. An offline snapshot or stop request is not a final result. |
| `POST /api/scanner/reviews/{ref}/input` | `expectedRevision`, `inputRequestId`, `answer` (1-4096 characters). Only the answer is additional owner input to the Brain. |
| `POST /api/scanner/reviews/{ref}/cancel` | `expectedRevision`. Distinguish request acceptance from confirmed remote termination. |
| `POST /api/scanner/reviews/{ref}/recover` | If start was not confirmed, retry that approval. Otherwise replay Runtime events from the beginning in cursor order (up to 8 pages of 32) through the same validators as signed delivery. |

Changing the selection clears consent. Keep the same request ID across retries. One
owner/request ID maps to one grant; changed scope conflicts. Runtime gets a stable
`start:<grantRef>` idempotency key, not a fresh one per attempt. Inputs and cancellations
use deterministic keys bound to run, operation and revision (and question for input).
After an uncertain response reopen the saved review instead of creating a new one.
Active views poll ProdUS every five seconds, backing off on delayed final or offline status.
Only the latest suggestion revision is shown; final coverage and gaps remain distinct from
step progress. No review changes scanner findings or the launch verdict.

## Standalone owner grant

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

This older endpoint **only issues a grant**. It cannot be upgraded to a start via recovery.
Use the new owner API above for an actual review. The trusted backend supplies the refs to
Runtime's private `POST /api/worker-runs/v1/runs` with `bindingRef`, a fixed `objective`,
its own service credentials and a stable Idempotency-Key.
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

## Release handoff: 19 December 2026

**Code:** `mahmoudashraf/ProdUS`, commit `96b35574757cc78a907504783917eb837f7bb3e5`
on `0ace52f`. Local candidate only. No push, deployment, staging traffic, paid calls or
production writes in this pass. Review the entire delta from the public base before publishing.
Use a clean checkout of the reviewed revision, never a local working directory or auth files.

**Host gate:** No running production Studio/API host was verified. The one.com receiver
test is not an app deployment. Example domains, CORS defaults and staging routes are not
production targets. Confirm the approved app and API origins with the release owner or
provision an isolated pilot with its own HTTPS ingress, database, auth and binding.
Do not repoint staging or the existing chat deployment.

| Role | Build context / file | Pilot configuration |
| --- | --- | --- |
| API and MCP receiver | `backend/`, `Dockerfile`, 8080 | Production profile, dedicated PostgreSQL, Liquibase through V036, real auth, mock auth off. Restrict CORS to the pilot UI. Scanner worker and review worker off. |
| Private worker | `backend/`, `Dockerfile.scanner` | Same revision and pilot DB after migrations, scheduler and worker flags above. No public port or ingress. No additional scan requests, repository or provider credentials. |
| Owner UI | `frontend/`, `Dockerfile`, 3000 | Build with `NEXT_PUBLIC_API_URL=https://<pilot-api>/api`, pilot public Supabase settings and mock auth off. Never put service keys in public variables. |

**Registration and credentials:** Obtain fresh, dedicated secrets through the approved
secret store. Keep all IDs and credentials environment-specific. No Platform-wide signing
key, user token, OpenAI key or second inference path belongs in ProdUS.

1. On the API, set `produs.mcp.require-auth=true`. Register `POST https://<pilot-api>/mcp`
   (no `/api` prefix) with the dedicated `X-MCP-API-KEY`. Confirm `tools/list` returns
   exactly the four review tools above. Pin their schemas and actual connection ID.
   Restrict access to the gateway. Register the two signed callbacks and outbound event
   route above with independent directional secrets. Keep proxy buffering off.
2. Set API-only properties under `produs.review.`: `backend-api-key`, `assertion-signing-key`,
   `issuer`, `audience`, `customer-id`, `tenant-id`, `deployment-id`, `connection-id` and
   `specialist` alongside the existing binding settings. Use a dedicated private Runtime
   trust boundary. If a deployment-scoped assertion key cannot be provisioned, stop here:
   the current client signs locally and does not support a Platform token broker.
3. Register application subject `produs-backend` (or the exact published subject).
   Auth: `X-AIFABRIC-RUNTIME-API-KEY` and `X-AIFABRIC-RUNTIME-AUTHORIZATION: Bearer rpa1.…`,
   mode `PRIVATE_RUNTIME_BACKEND_MEDIATED`, subject and caller types `TRUSTED_BACKEND`,
   no browser session ID. Match issuer, audience, customer, tenant and deployment exactly.
4. Start (900 s assertion): `worker:start`, `specialist:<published-name>@<version>`
   (pilot: `specialist:workflow-manager@1`), `action:worker_record_proposal` and the four
   published MCP action scopes. Each is `action:mcp_` plus the first 24 lowercase hex
   characters of SHA-256 over UTF-8 `connectionId + "\n" + fullToolName`. Compare against
   the published profile before enabling. Read/replay, input and cancel get **only**
   `worker:read`, `worker:input` or `worker:cancel` respectively (90 s). Never grant drain
   or admin permissions to the owner backend.
5. Check worker heartbeat, callback reachability, binding pins, Runtime readiness and
   approved shared budget. Enable `produs.review.owner-enabled` and opt into
   `produs.review.progress-enabled` for the pilot. Turn on `starts-enabled` last.

**Synthetic acceptance, pending release authorization:** Seed an isolated product with
one test owner and a second unrelated account. Use an authorized source, a completed scan
and completed tool, two linked finding/evidence pairs with different severities and eligible
redaction states, and one ineligible control. No customer data or actual scan is needed.
Use the fixture relationships in `ReviewIntegrationTest`. With starts off, verify no
admission. Then exercise one scoped approval, repeat the same request, and prove a single
grant and Runtime run. Verify cross-owner denial, no Runtime credentials in the browser,
an input reply, missing-event replay after reconnect, latest revision, final coverage and
unchanged product data. Test cancellation separately within the approved budget.

**MCP progress gate:** Hold a synthetic tool response open beyond an owner poll interval.
Record token-matched progress at the gateway, a `dispatching` event in the same Runtime
run and the visible step on the authorized owner page **before** releasing the response.
Require one correlated result, no wrong-token update and no fabricated percentage without
a total. Then prove later worker observations resume that same run after the call ends.
These are separate gates. Stop new admissions before teardown and reconcile any unconfirmed
remote stop before retiring the binding.

**Local verification:** 17 backend review tests (Java 21, offline Maven, H2/MockMvc and
transport doubles), 9 configured Jest tests including 7 owner-review tests, TypeScript
and ESLint on the new non-test review sources passed. Chromium exercised the isolated
selection, approval, partial report and return flow with synthetic responses at 360 and
1280 px. These checks do not qualify production PostgreSQL, authentication, real Brain
inference, ingress or end-to-end MCP progress.
