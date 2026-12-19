# ProdUS code and evidence reviews

Operator contract for V039. One owner UI, one API, one LoomAI manager (Brain),
one four-tool binding, one budget and two private worker processes. This replaces
the synthetic-only setup for new reviews. The older release-document exercise is
a regression test; do not provision its IDs on this release.

## Owner flow

Sign in as the product owner. Product Details > Go to scanners > AI review >
Open reviews. For the product with an approved export there are two choices:

- **Review code**: check the repository, exact revision and file paths. Choose
  files and authorize the review. The first turn checks the selected code for
  performance and reliability. LoomAI chooses which to investigate first and
  the relevant files, then requests the other check in the same conversation.
  A result can have zero issues. Each reported issue has a file and line,
  impact, reasoning, confidence, priority, proposed fix, suggested service
  and a way to check the fix. These are suggestions, not published findings.
- **Review saved findings**: choose existing findings from one completed scan.
  This prioritizes evidence; it never reads code or starts a scan. OpenAI gets
  only type, confidence, severity, status and redaction category. ProdUS maps
  the priority back to the saved finding. On receiving the inventory, LoomAI
  should request missing details before waiting or publishing advice. This
  option also works for products without a code export.

Recent reviews reopen the same approval. The screen shows results before the
final assessment, including when a manager fails to finish. Recover updates
replays the authenticated timeline, not inference. Cancel requests a remote
stop. Withdrawing approval denies further access and is not confirmation of
remote cancellation. Never interpret missing results as a clean bill of health.

## Authorization and source provenance

Only an operator can provision the export: trusted, verified local Git clone,
pinned full commit, approved product owner UUID, product UUID and SHA-256 of
the exact manifest. Do not take the clone, revision or digest from a manager
instruction or a name entered by a product owner. Check Git origin and commit
independently; a digest validates bytes, not who supplied them. No credentials,
working tree, repo instructions or other files go into the image.

Controlled noncustomer fixture (run at the ProdUS root with Node 20):

```sh
export INPUT="$(mktemp -d)/input"
node backend/tools/export-review-source.mjs "$INPUT" 1166767953986c21fb002ea7f824000d3db57dcd \
  backend/src/main/java/com/produs/notifications/NotificationService.java \
  backend/src/main/java/com/produs/notifications/PlatformNotificationRepository.java
```

Expected repository `mahmoudashraf/ProdUS`, 2 files, 5755 bytes; manifest SHA-256
`c9b4c0aca2aa8dc3cace6961c614f08480043571a544515861ca86878f84d42e`.
The revision is local; do not push it for this test. Separately check consent
for the exact files and model before externally processing anything. The
exporter reads committed regular blobs, not uncommitted changes. Only supported
UTF-8 source extensions, at most 8 files / 32 KiB total. A highly escaped or
long transcript can exceed the 96 KiB model request limit; fail, never truncate.
The scan source, branch label or a matching repository name is not proof of
the reviewed commit. No automatic whole-repository traversal or execution.

With no `source-scan-id`, source grants have a null scan ID. This is the right
mode for an independent operator export, including when the product only has
an earlier CI upload. Never fabricate a scan. If explicitly linking an existing
scan, also pin the scan UUID on API and source worker: it must be a completed
uncancelled scan of this product with an authorized GitHub/GitLab source owned
by this owner and matching the manifest repository. That relationship is an
additional eligibility check, not proof the scan ran at this revision.

## Build and deploy

Build frontend and API at the same release as the workers, with real auth and
mock auth off. Use the [binding setup and authentication contract](LOOMAI_REVIEW_V1.md#release-handoff-19-december-2026)
for the API, not its earlier database version, worker image or synthetic seed.
Keep the same published deployment, identity, specialist and connection for
both modes. Use the frontend's public Supabase settings and fixed
`NEXT_PUBLIC_API_URL=https://<api-host>/api`; no worker keys in frontend or API.

BuildKit (repository root, Linux x86-64). Supply a reviewed native executable
named `codex` as the only file in CLI_DIR. For the 0.179.0 release it comes from
`@openai/codex@0.179.0-linux-x64`, member
`package/vendor/x86_64-unknown-linux-musl/bin/codex`. Independently verify
the package and binary. Never pass a personal Codex home, login or token.

```sh
export PIN=edfc602904a8b44824d8741ee1c38574ba880734157e17181de72aa56deac316
docker buildx build --load --target private-worker -t review-evidence:local -f backend/Dockerfile.review backend
docker buildx build --load --target source-worker -t review-code:local \
  --build-context cli="$CLI_DIR" --build-arg CODEX_SHA256="$PIN" -f backend/Dockerfile.review backend
```

Alternatively, build the Spring Boot jar with `mvn -B -DskipTests package` in
backend using JDK 21 after tests. Place only the verified release jar, named
`app.jar`, in JAR_DIR. Add `--build-context artifact="$JAR_DIR"` to each Docker
build to bypass the in-image Maven download. This is the locally tested route.

All roles use the same persistent PostgreSQL database and matching
`produs.review.binding-id`, `application-subject`, `pilot-id` (existing budget ID).
The table uses exact Spring property suffixes under `produs.review.` unless
otherwise specified. Unset both synthetic properties everywhere. Do not share
the API's owner authentication, MCP, signing or Runtime keys with workers.

| Setting | API | Evidence worker | Code worker |
| --- | --- | --- | --- |
| server.port / spring.liquibase.enabled | 8080 / true | -1 / false | -1 / false |
| enabled, owner-enabled, delivery-enabled, progress-enabled | true | false | false |
| starts-enabled | last, after preflight | false | false |
| worker-enabled, openai-enabled | false | true | true |
| owner-evidence-enabled | true | true | false |
| source-owner-id, source-product-id, codex-snapshot | pinned | absent | same pins |
| source-scan-id | optional | absent | identical to API |
| /review/input (read only) | manifest.json only | absent | manifest + blobs |
| /review/sessions | absent | absent | private persistent writable volume |

For this isolated deployment set both `app.scanner.scheduler-enabled` and
`app.scanner.worker-enabled` false. Use separate least-privileged DB roles.
Private worker images run as UID:GID 10001:10001, no ingress, no Docker socket,
no provider key in process arguments. Each uses its own scoped managed secret
mounted read-only at `/run/secrets/produs_review_openai_key`. Permit only DB,
required DNS/HTTPS to OpenAI and local loopback. No unrelated schedulers or
wire logging. Ensure file ownership allows reads; use 0700 for the sessions
directory. One code worker per session volume, same volume across restarts.
Only the private source worker needs the code blobs; its CLI has a one-use
local relay token. Protect the persisted transcripts as source data and
remove them after all jobs drain. The database purger removes expired grants
and scrubs finding text 24 hours after expiry; it does not clean CLI storage.

## Migration without resetting spend

1. Disable new starts. Drain or cancel work and reconcile delivery. Stop old
   workers and old API writers. Back up PostgreSQL. Apply Liquibase through
   V039 once. This does not grant code access to previous jobs, reclassify any
   legacy row, or reset any reservations.
2. For a fresh approved DB only, provision the single allowance once per the
   [budget contract](PRODUS_OPENAI_EVIDENCE_PILOT.md). For an existing ledger,
   keep the singleton, binding, pilot ID, reservations, calls and ceiling. To
   rotate from synthetic-only to the approved combined scope, the DB operator
   can run the following with independently reviewed parameters. Stop if any
   work remains, any identifier differs or the update returns other than
   exactly one unchanged balance. Roll back on mismatch; otherwise commit.

```sql
BEGIN;
SELECT * FROM review_pilot_budget WHERE singleton=1 FOR UPDATE;
UPDATE review_pilot_budget
SET scope_hash=NULL, last_seen=0
WHERE singleton=1 AND binding_id=:binding AND pilot_id=:budget_id
  AND scope_hash=:old_synthetic_hash AND source_scope_hash IS NULL
  AND reserved_micros=:expected_spent AND ceiling_micros=:approved_cap
  AND NOT EXISTS (SELECT 1 FROM review_grants
    WHERE NOT revoked AND job_state IN ('pending','running') AND expires_at>:now_ms)
  AND NOT EXISTS (SELECT 1 FROM review_events WHERE due_at IS NOT NULL)
RETURNING binding_id,pilot_id,reserved_micros,ceiling_micros;
-- COMMIT only after checking; otherwise ROLLBACK.
```

3. Start only the new workers. Check independent non-null pins and recent
   epoch-ms heartbeats (`scope_hash/last_seen`, `source_scope_hash/source_last_seen`).
   Serve the new API/UI with starts off, verify the one Brain and both signed
   directions, then enable starts. Keep the previous workers stopped. For
   rollback disable starts, drain, and reconcile before any reviewed scope
   change. Do not erase history to bypass the budget check.
4. Worker limit for this test is at most 1,000,000 micros inside the shared
   10,000,000 micros, not extra. Confirm current pricing and manager allowance
   independently. A source start atomically reserves 300,000 micros once
   (three calls); evidence reserves 25,000 per attempt. Reservations are
   conservative limits, not invoices. No automatic retry or refund on ambiguous
   results. Stop if the remaining approved budget cannot cover the intended run.

## Request and result contract

- Authenticated owner `GET /api/scanner/reviews?productId=<uuid>` returns choices,
  authorized source manifest (no bodies), per-mode availability and recent jobs.
  `POST /api/scanner/reviews` takes productId, unique requestId, scanId,
  evidenceIds and approveReadOnlyReview=true. Evidence adds approveOwnerEvidence=true
  and actual evidence IDs from one eligible scan. Code instead supplies selected
  manifest IDs, approvedSourceRevision, approvedCodexSnapshot and the returned
  sourceScanId as scanId (null for exports). No mixed consent. Reuse requestId
  only for the same selection. The server issues an expiring one-job grant.
- Report: GET that path plus `/{ref}`. POST `/{ref}/input`, `/{ref}/cancel`
  or `/{ref}/recover` for a question, stop or replay. Revoke via
  `DELETE /api/scanner/review-grants/{ref}`. No grant issuance by the manager.
- Keep `produs.review.start|steer|status|cancel` and both authenticated callbacks
  unchanged. Start with the full approved scope. The first observation maps
  numbered files in order to opaque evidenceRefs. Manager chooses PERFORMANCE
  or RELIABILITY (exact instruction, relevant observed references, current job
  revision). Wait for its observation, then request the other topic. No other
  topics, commands, files or arbitrary model prompts. Budget at least two
  steers, final status reconciliation and proposal revisions. Allow time for
  three calls (up to 65 seconds each) and delivery. With a 600-second deadline
  the source worker allows up to 180 seconds per steer, bounded to reserve
  70 seconds per remaining call and 30 seconds for final reconciliation. After
  the third result completion is due on the next poll. Evidence still uses 60 seconds.
  Source observation JSON in data.text includes remainingTopics and the last
  accepted/applied receipt status and jobRevision when the 4096-character
  envelope allows. These are hints, never new permissions. Scope and command
  receipts from Runtime remain authoritative.
- When a decision is due, the signed observation's **data object**, outside
  model text, has `decisionRequired: true` and `respondingToCommandId` matching
  the accepted start or applied steer. This applies to the owner evidence
  inventory if no steer is pending, and to the source overview and first
  focused check. The second focused check must leave both PERFORMANCE and
  RELIABILITY covered. Other events omit both fields. A replay preserves the
  original event and receipt identity; it does not request another decision
  if that command has already been answered. Neither field enters the CLI
  history or grants additional calls, time or access.
- Each turn resumes the stored thread UUID with validated history. The CLI
  receives numbered code, not a shell or unrestricted checkout. The relay
  sends a tool-free Responses request (gpt-5.4-mini for source; gpt-4o-mini
  directly for metadata). One durable observation per completed turn, not
  token streaming. The manager can publish and revise proposals while work
  continues. A file/line check does not verify the model's judgment.
- A successful source completion needs all three checks. A missing turn,
  stale grant, changed evidence or unconfirmed provider call cannot yield a
  successful verdict. A previously stored identical final can be replayed.
  Runtime has no trusted original completion time in a new callback: an unseen
  completed final after the deadline is rejected, including on recovery.

## Verification

Run `PRODUS_TEST_CODEX_BIN="$(command -v codex)" mvn '-Dtest=Review*Test,SupabaseJwtAuthenticationFilterTest' test`
with JDK 21 in backend. Optional local Framework bridge: compile
`backend/tools/loomai-proof/SourceManagerProof.java` with matching Framework
worker sources and Runtime test classpath. Supply those classes first on
`PRODUS_TEST_FRAMEWORK_CP` and set `PRODUS_TEST_FRAMEWORK_AGENT` to the matching
Byte Buddy agent. This checks real session orchestration with scripted decisions,
not hosted inference. In frontend run Jest in band, type-check and lint the review folder.

For the isolated Linux test, use a temporary directory containing the extracted
BOOT-INF/classes and BOOT-INF/lib from the release jar and compile
`backend/tools/loomai-proof/LinuxSessionProof.java` into it with those classes and
libraries. Mount it read-only as /proof, mount the controlled export read-only
as /review/input, and use an empty writable /review/sessions owned by the worker.
Run the source image with `--network none --entrypoint java` and arguments
`-cp '/proof:/proof/BOOT-INF/classes:/proof/BOOT-INF/lib/*' com.produs.review.LinuxSessionProof`.
Expect the same thread fingerprint three times. No provider secret required.

For hosted acceptance, the designated release owner must record the deployed
image digests, manager version, starting balance, one real sign-in and separate
owner approvals. Observe one source grant/job/thread, three received calls
with nonzero usage and distinct phases, ordered observations before completion,
matching Runtime receipts, interim UI, proposal revisions and a final matching
coverage. Reopen and recover without additional calls. Verify evidence-only
review has no source IDs or CLI turns, and that mode switching clears consent.
Check cancellation independently within budget. Record unresolved or partial
results as such. Do not log code, credentials or personal identifiers.
