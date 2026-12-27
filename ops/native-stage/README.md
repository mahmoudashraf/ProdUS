# Isolated native ProdUS review on remote staging

Deployment inputs only. **Do not start this stack on the currently reported
demos capacity.** No services are installed or enabled by these files.
Build and exercise on approved remote infrastructure only, including browser
tests on demos. Never connect to the public demo, use its DNS, authentication,
keys, registry releases, accounts, Compose project, data or proxy configuration.
Combine the layout with the lean bootstrap from `c019ad0` or a reviewed
successor. Do not use the production release workflow for staging.

## Before copying a bundle or starting ANY service

One coordinator must hold an **exclusive, host-wide deployment lock** shared
with other launches (including demos, supervisor, build and test operators).
Do not start units in parallel. If a competing launch cannot be excluded,
stop. On **each** proposed host:

1. Check host health, memory pressure, CPU, disk space and inode headroom.
   Require healthy existing workloads and enough disk for the unpacked roots,
   staging database, logs, repository, checkout, job state and rollback.
   No memory-backed bundles, no builds alongside the live application.
2. Record a single reservation against **all simultaneous peak costs**, before
   starting even the first service, proxy, tunnel, database or browser.
   Require MemAvailable in KiB >= 1,500,000 + 1024 x (sum of new limits in MiB
   + still-unconsumed peaks for existing workloads + overhead). Include Auth,
   PostgreSQL, private transport, egress, browser, staging manager if colocated,
   startup overlap and page cache. Count each limit once. Unknown peaks,
   ongoing pressure, or an unbounded component mean no admission.
3. Studio 256 + receiver 512 + source 512 + gateway 48 = 1,328 MiB in
   these units alone. **2,859,872 KiB** needed with reserve even before
   dependencies. Last reported 1,786,412 KiB leaves only ~280 MiB over
   reserve. The isolated 192 MiB startup probe reached its cap. It was
   neither a real review nor a sizing result. Do not lower limits to fit.
   Split onto approved staging capacity or wait. No implicit demo stops.
4. Keep the reservation through shutdown and recovery. Start serially;
   recheck the remaining reservation, actual peak usage, OOM counters and
   neighbors after every phase and before the browser run. The small
   `headroom.sh` guard only checks a single JVM or Studio at startup. It is
   **not** admission control. If headroom falls, close admission, reconcile
   work and stop only this staging deployment. Never borrow the reserve.

## Private placement

Use separate, pre-provisioned network namespaces (unit startup fails without
them). Use distinct unprivileged host accounts matching the units. No Docker
socket, host network, blanket NAT, inbound public ports or production routes.
All ports below are namespace-local. A component on another staging host
needs a dedicated authenticated, encrypted private forward, not a wildcard
listener. Keep the browser outside both namespaces.

- `produs-stage-owner`: Studio 13000, Spring receiver 18080, dedicated
  Supabase-compatible Auth 18999, PostgreSQL 15432, standalone nginx
  listening only on loopback. The remote test browser may reach **only**
  `https://owner.produs-stage.test:18443/login` through its private forward.
  The staging manager may reach **only** `https://receiver.produs-stage.test:18444`
  through its own forward. Map these names privately at their consumers.
  The API must resolve the owner name to its own gateway. Supply trusted
  matching certificates to the gateway and trust the staging CA on browser,
  manager and API (including Java trust). Never turn off TLS checks.
- Allow the API out only to the staging manager runtime HTTPS origin,
  its private Auth/gateway, staging DB and GitHub public metadata. The
  registered review connection uses GET `/loomai/tool-allowlist`, POST
  `/mcp` and signed POSTs to `/api/loomai/worker-runs/v1/bindings/{id}/authorize`
  and `.../{id}/events`. Preserve host + port, path, headers and bytes.
  Use the registered staging binding ID. The API signs return events to
  `/api/worker-runs/v1/bindings/{id}/events` on the staging runtime.
- `produs-stage-source`: different private DB forward on 15432 to the
  same fresh staging database. Permit only that forward, scoped HTTPS
  to api.openai.com for the worker JVM and a private GitHub TLS CONNECT
  proxy at `github-egress:3144` (existing `ops/review/github-egress.cjs`
  in a separate egress-only namespace). Allow required DNS only. No API,
  manager or Auth access. Git clones the approved public fixture at the
  pinned revision. Codex reads the checkout directly with networking off.
  Neither the proxy nor LoomAI selects files. No repository broker.

## Remote bundle and identities

- From a clean approved combined revision run `bash ops/native-stage/build-studio.sh`
  on a remote build machine. It builds a private local image, not a push.
  Export its final root filesystem without starting it. Build the Java 21
  executable from the same source with the repository-root AI-Skills tree
  present. Record revision, artifact hashes and platform. Confirm the boot
  jar includes ReviewWorkerBootstrap and the expected methods. The generic
  CI Studio points at the public demo; it is not usable for this test.
- Under a new, disk-backed `/srv/produs-native-stage` use independent minimal
  roots `studio`, `receiver`, `source`. No production snapshots. Put
  `headroom.sh` in each root's `/opt/produs`; include sh, awk, runtime
  libraries, private name resolution and CA roots. Java roots need Java 21
  at /usr/bin/java, app.jar, common.properties and the role's properties
  under /opt/produs. The source root also needs Git, rg, distribution
  bwrap and its supported OS policy, verified Codex 0.179.0 at
  /usr/local/bin/codex, /usr/bin/test and bounded disk-backed
  /review/sessions (0700, source user only). Create the empty
  /opt/produs/lean-worker.ready marker only after inspecting the artifact.
  Require RepositoryWorkerSmoke with the identical root, CLI, uid and
  protections before admitting jobs. Verify readable checkout, denied
  sibling access and writes, and no network or secrets for native commands.
  No privileged fallback. Do not use the synthetic launcher as a service.
- The independent gateway needs nginx, its config at
  /etc/produs-native-stage/gateway.conf and stage-only tls/{owner,receiver}.{crt,key}
  readable only by its service as appropriate. Its credentials and paths
  are distinct from the Java roots. Use isolated systemd units as supplied;
  do not enable at boot. Do not inherit deployment environment overrides.
- Pre-create a fresh PostgreSQL database `produs_native_stage`. Migrate
  through V059 (including both V057 changesets) from the matching Liquibase master as a separate migration
  role, not either runtime. Keep the receiver's application permissions
  separate from `produs_stage_source` (source job claiming, approved
  source lookup, worker accounting, events and heartbeat only). No owner
  account, journey, token or allowance management privileges for the
  worker. Use [the allowance guide](../../docs/REVIEW_ALLOWANCE.md).
  No copying existing records. No public signup: enroll fresh synthetic
  owner and denial-test identities privately. Use a separate Auth database
  and issuer `https://owner.produs-stage.test:18443/auth/v1`, password
  and refresh grants only, confirmed email and matching sub. The gateway
  strips /auth/v1 for GoTrue. The browser key `produs-stage-browser` is a
  public client label, not an admin key. Require authenticated /user token
  validation; no mock login. Check /api/users/me and provision a single
  isolated product for that PRODUCT_OWNER. The gateway does not offer
  onboarding, scan scheduling or GitHub App setup.

## Operator inputs and admission

Use new private operator files outside the checkout, owned by root, not
shared environment files. Under /etc/produs-native-stage, `receiver.properties`
and `source.properties` are **credential inputs**, not the checked-in
runtime settings. systemd supplies only the matching one as stage.properties.
Keep these input names distinct from /opt/produs/receiver.properties.
Use only the following keys, no arbitrary Spring overrides:

- Both: stage.pilot, stage.binding, stage.subject, stage.deployment, stage.tenant,
  stage.customer, stage.connection, stage.release-id, stage.binding-revision and
  stage.specialist-id must match the staging registration. Use the exact published
  EXTERNAL profile ID (not a display name, binding or versioned assertion scope).
  Use a lowercase hyphen-separated ID up to 48 characters and a positive integer
  binding revision. The release and binding revision are local admission pins. Read them back
  together before opening starts. The profile must be authorized for SOURCE.
  The owner approves exact ordered Studio selections. No provider credentials
  or assertion keys are shared. Use different stage.db-password values for
  produs_stage_receiver and produs_stage_source.
- Receiver only: stage.runtime-origin (registered staging HTTPS origin,
  no trailing slash or path), stage.issuer,
  stage.audience, stage.runtime-key-id, stage.worker-key-id and five
  independent high-entropy values: stage.backend-key, stage.assertion-key,
  stage.mcp-key, stage.runtime-secret, stage.worker-secret. Confirm against
  the staging registration and private callback allowlist. No production
  identifier or signing material. Keep regular MCP disabled.
- Source only: a separately provisioned `provider.key` readable by the
  source service only, bound read-only as /run/secrets/produs_review_openai_key.
  No GitHub login or deployment credentials. Do not log credentials,
  command text, raw responses, model history, cookies or checkout contents.

### Specialist cutover (010.88, isolated staging only)

Do not point this stack at the demos receiver or the shared production Runtime.
Hold starts until the Platform and ProdUS owners confirm a matching release and
a private non-production route. Test both directions with simulated approvals
first. The checked-in staging services are SOURCE-only; testing EVIDENCE on
stage requires a separate authorized evidence worker, not a checkout grant.

1. Confirm the Runtime pins this release and the configured specialist, application
   and connection. POST /api/worker-runs/v1/runs accepts only specialistId,
   reviewGrantRef, snapshotRef, objective. Verify worker:start, the selected
   specialist:workflow-<id>@1, the proposal and four MCP actions. No broad
   manager permission. Expect 202, not a completed report.
2. The private callback is https://receiver.produs-stage.test:18444/api/loomai/worker-runs/v1/bindings/<binding>/authorize.
   Check signed version 2 with exactly version, bindingId, specialistId,
   applicationSubject, reviewGrantRef and snapshotRef. Check the response has only
   authorized, specialistId, reviewGrantRef, snapshotRef, evidenceScope and
   expiresAt (epoch ms). Reject unsigned, old, mixed, mismatched and replayed
   requests. Signed events and MCP commands retain their existing envelopes.
3. Verify the fresh, isolated budget heartbeat agrees with the receiver. Never
   overwrite a mismatched lock or repurpose a prior grant. Stop on drift. Drain
   commands, deliveries and reservations before reverting the matched release
   and workers. Preserve the audit trail, reports and all prior usage.

Start only after whole-host clearance. With starts off, verify closed
registration, owner login, denied cross-owner access, real manager registration,
signed callbacks and rejection of unsigned traffic. Check private worker
role and scope. For one explicitly funded synthetic run provision a new
pilot budget and owner allowance, plus separate manager capacity, without
reset or reuse. Confirm a matching source heartbeat (<30 seconds). Only
then allow the operator to append `--produs.review.starts-enabled=true`
to the **receiver only** via a temporary unit override. No enabled default.
Open /products/{id}?tab=findings&view=review, connect the approved public
GitHub fixture and approve `repository-native-checkout-v2` for that exact
SHA. Verify one job/thread, overview then both selected topics, signed
manager proposal and final receipt, reopened results and a single debit.
Do not retry ambiguous requests. Check cancellation separately only with
independent authorization. Remove the override, reconcile jobs, verify
checkout cleanup and preserve receipts. Stop and remove only staging units,
private forwards and disposable roots per the agreed retention policy.

## Optional private Engage test (010.88, not activated)

The private chat route is **off by default**. It is a separate test from the
direct worker start above. Neither the owner nor a script should start the same
review through both paths. Never use the public demo or a production Brain.

1. Recheck the placement, host-wide capacity and release gates above, including
   the browser and channel. Qualify the matched signed Runtime and Console
   candidate (local paired reference: TheBaseRepo 7e506a2c8). Require its
   private specialist-chat profile, assignment/team/worker readiness, conversation
   database, eligible INTERNAL and EXTERNAL specialist profiles, and no changes
   to other releases. Register the exact private receiver and callback. Confirm
   the separately approved manager and worker allowances before opening starts.
2. Give the receiver only the required SELECT/INSERT/UPDATE/DELETE permissions
   on the three V059 engage_* tables. Do not grant them to the worker.
   The receiver must already have access to review_grants, review_events and
   review_pilot_calls for admission and reconciliation. No session keys, repository
   text or prompts in access logs. Pin a reviewed local widget asset by digest and
   mount it read-only at /etc/produs-native-stage/engage/max-mode-widget.iife.js
   for the private gateway, without a remote script fallback.
3. Only after a separate GO, allow the following extra receiver-only settings
   in the private operator file. Do not enable them in common.properties:
   - produs.engage.enabled=true and produs.engage.origin=https://owner.produs-stage.test:18443
   - produs.engage.installation-id and produs.engage.assignment-revision:
     the exact installation strings, not a client-supplied login
   - produs.engage.owner-id, produs.engage.product-id, produs.engage.source-id:
     the pre-enrolled staging PRODUCT_OWNER, their isolated product and that
     product's authorized GitHub source UUID (not its evidence UUID)
   - produs.engage.revision: approved 40-character lowercase commit SHA
   - Public GitHub only by default. For one explicitly approved private source,
     also pin produs.engage.private-repository-id to its numeric GitHub repository
     ID (not the installation ID). Require the same owner's product GitHub App
     link and the shared read-only worker grant mount used by direct review.
     No personal tokens, cached-only approvals or fallback to a public checkout.
     Changing visibility or this pin requires a new session.
   - produs.engage.manager-scopes: exact comma-separated compiled default profile
     requiredScopes. Stop on unsupported scopes. Do not grant authoring or direct
     worker authority. Chat scopes and the per-message assignment are added by
     the receiver. Staging release and binding identifiers come from stage.*.
4. Log in with staging Auth. The verified JWT must carry session_id and exp.
   Open /engage. A bearer-authenticated POST /api/engage/session establishes a
   Secure, HttpOnly, SameSite=Strict cookie, at most 30 minutes and never past
   the verified token expiry. POST /api/engage/bootstrap serves the private
   adapter configuration to the same origin. The separate installer must use
   the same session, origin, installation and assignment. Never pass the owner
   bearer token to the widget. Require the returned CSRF header for all subsequent
   calls. Check wrong users, missing CSRF, foreign origins and logout fail closed.
5. Internal question: explicitly send without approval. Verify the signed empty
   assignment, manager-reviewed result and no new repository grant or worker
   reservation. For a separately approved external test, request access and open
   /engage/review/{conversationId}. Verify exact question, repository, SHA,
   specialist, selected order, service descriptions and quote. Decline and
   expiry must not start work. Approval lasts ten minutes at most; it is not Send.
   Only the original message and opaque approval handle in the same login can
   consume it. Private approvals also bind the current GitHub link and require
   the private repository disclosure and findings retention. Only Send renews
   read access to that single repository. If renewal fails, request a new approval;
   no worker budget is reserved. Disconnect or relink must block further resumes
   without blocking cancellation. Confirm no grant, snapshot, private objective, assertion or credential
   reaches browser chat, ordinary owner reports, screenshots or client storage.
6. After Send verify one parent, its separate child run, ordered receipts,
   same-key replay and unchanged owner identity and assignment scope on poll
   and control. Reload restores the active parent. Only a terminal COMPLETE answer
   reviewed by the manager is displayed. A terminal control clears the active
   parent; late reads use the last safe result. The receiver retains pinned
   reauthorization for child cleanup. A claimed but unstarted child, pending
   delivery, uncertain model attempt or unconfirmed stop must not release the slot
   early. A confirmed unused grant or fully settled child may free the slot, never
   refund the reservation or synthesize completion. A timeout with pending_key
   requires operator reconciliation of the original key, grants and signed
   Runtime state. Never clear the key, retry a model call or mint another grant.
7. Close starts and reconcile the parent, child, notifications and usage before
   removing this temporary setup. Preserve audit receipts. Purge private questions,
   safe results and test session records under the approved retention policy.

### Reproducible offline checks

- In backend, run `mvn -o -Dtest='EngageRuntimeTest,ReviewRuntimeClientTest,ReviewAllowanceTest,ReviewArchiveTest,ReviewIntegrationTest#engage*' test`.
  For paired local verification only, set PRODUS_ENGAGE_FIXTURES to a new
  private temporary directory. EngageRuntimeTest writes engage.json once using
  only its synthetic key. Verify both signed messages with Runtime before the
  assertion expires, including changed query, release, key and approval denial.
  Do not copy this file to staging or commit it.
- In frontend, run `npm test -- --runInBand EngageSession.test.tsx EngageApproval.test.tsx RepositoryReview.test.tsx`
  and `node_modules/.bin/tsc --noEmit --incremental false`. A simulated transport
  or rendered approval screen is not proof of a live worker, answer or charge.
  Verify that switching back to chat after approval preserves the pending
  message for the same login, while a different login closes the widget.
