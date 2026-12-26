# Repository review: implementation and qualification

**20 December 2026. Temporary one.com worker verified; hosted release pending.** Codex opens the
approved checkout directly for repository reviews. The older hosted and
isolated results below predate this change; they are not release evidence
for the native path. Saved findings and fixed-file reviews are separate.

## What the owner approves

From the product's Scanners area, open reviews. The API checks ownership,
the authorized source connection and the configured repository identity.
The owner approves one commit and both performance and reliability checks.
The request includes the repository evidence ID, policy digest and full
commit. The owner must explicitly approve native checkout access
(`approveNativeCheckout`) for `repository-native-checkout-v2`. Neither an
earlier ranged-read grant nor a file-only approval gives this access.
Tracked files, including configuration and file names, may go to OpenAI
as command output. Remove sensitive material before approving the commit.
This is a targeted code review, not a scan of every line or a release verdict.

## Worker and manager contract

1. Use one binding, job, private session home and Codex thread per review.
   Never resume a job for a different repository or revision. The worker
   checks the approved commit and prepares an isolated, read-only working
   tree. All tracked files are in scope, including tests, docs, dotfiles
   and extensionless files. Symlinks are inert text; submodules are not
   fetched. No Git credentials, history or other jobs in the checkout.
2. The native Codex thread starts in that tree. Codex decides how to search,
   inspect and connect files with its own commands. There is no ProdUS
   repository tool, file selection, excerpt budget or per-read approval.
   Recheck the checkout and thread binding on resume. Reject unsupported
   permissions rather than falling back to broader host access.
   The separate model connection holds the provider key and accounts for
   usage. It does not serve files or select context. Topic deadlines,
   cancellation and job spend limits still apply.
3. Validate the final references against the pinned checkout before saving
   structured observations and delivering signed events. These checks show
   that the cited files and lines exist, not that a line was read or that a
   conclusion is true. One blank or missing line can trigger a single correction
   in the same CLI thread under the original deadline, reservation and grant.
   Invalid paths, sensitive content and invalid contracts are not retried.
   Do not generate read counts from citations. LoomAI
   receives observations and references, not a copy of the source tree.
4. Start once. After OVERVIEW and the first follow-up, steer the same job
   using its observed reference and current revision. Exact PERFORMANCE or
   RELIABILITY chooses the order. A non-enum steer advances the agreed
   order (performance first, then the unused topic), never a task parsed
   from prose. The previous check, event and command must match. Give Codex
   the approved phase brief, not file selections. An explicit repeat never
   schedules a second check.
5. For repository jobs the third result is the text of the **completed**
   event, not a separate fourth event. Include it along with both earlier
   observations in the assessment. Status from sequence 4 should show
   completed, job revision 3, watermark 3, no replay and the approved
   reference as coverage. Do not poll after reconciliation. Do not apply
   repository event numbering to the fixed-file path.
6. Save supported proposals with path and line, then complete. Completion
   requires three distinct received checks and matching coverage. A partial
   manager outcome stays partial, even when all three checks are visible.
   If a final response stops a running worker, ProdUS records a signed
   cancellation in the same transaction; repeated delivery is idempotent.

## Deployment requirements

- Use the same tested revision for Studio, review API and the separate
  Git-enabled `repository-worker` target of `backend/Dockerfile.review`.
  Keep the registered file-only worker, approvals and spending records separate.
- Provision v2 on both the review API and worker after previous jobs close.
  Keep the saved source identity and ledger history. Approve the changed
  scope explicitly; do not rewrite prior approvals. Roll back API, worker
  and owner form together. Do not replay a v2 job under the old policy.
- Verify the Linux image can start the pinned CLI with its named read-only
  profile and isolated command execution as the worker user. Check direct
  reads, denied writes and blocked sibling access before enabling starts.
  No privileged container, network-enabled shell or relaxed fallback.
- In addition to the existing signed review binding, set matching
  `produs.review` properties on the API and worker: `pilot-id`,
  `binding-id`, `application-subject`, `source-owner-id`, `source-product-id`,
  `repository.source-id`, `repository.provider` (GITHUB or GITLAB),
  `repository.name` (namespace/repository), `repository.branch` and
  `repository.revision` (40 lowercase hex characters). Leave `codex-snapshot`,
  `source-scan-id` and the synthetic scan settings unset. The pin must be
  the branch tip when cloning. A changed tip requires fresh approval.
- Run the worker without an HTTP port, owner endpoints, event delivery,
  regular scanner or scheduler. Only the worker gets the existing model key
  mount and optional read-only `repository-token-file`. Use a private,
  quota-limited, expiring volume at `/review/sessions` for UID 10001.
  Remove the private clone, checkout and CLI home together after the final
  check or failed turn. Abandoned jobs are eligible for cleanup after an hour.
- The worker ledger is pinned to one configured source scope. Reserve
  300,000 micro-USD per job before execution. A different source requires
  its own authorized provisioned scope; do not reset the ledger to switch
  products. Dynamic selection of arbitrary connected repos is not included.

## Worker preflight

Every native repository worker must prove command isolation once at startup,
before updating the source heartbeat or claiming jobs. Installation of Git
and the CLI alone does not prove this. The check creates a temporary
writable tree and an adjacent file in the private session root. It requires
the native read-only profile to read the marker, deny a neighbouring read
and deny a write. It does not call a provider or clone a repository.
This startup check is specific to native source workers.

To check a candidate before connecting any service, compile the two
standalone classes from the same revision and run with the final worker
image and its intended unprivileged OS policy. From `backend/`:

```sh
mkdir -p target/worker-probe
javac --release 21 -d target/worker-probe \
  src/main/java/com/produs/review/RepositoryIsolation.java \
  src/test/java/com/produs/review/RepositoryWorkerSmoke.java
docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges \
  --read-only --user 10001:10001 --pids-limit 64 --memory 256m \
  --tmpfs /tmp:rw,nosuid,size=16m,mode=1777 \
  --tmpfs /review/sessions:rw,nosuid,size=32m,mode=0700,uid=10001,gid=10001 \
  -v "$PWD/target/worker-probe:/probe:ro" --entrypoint java \
  "${REPOSITORY_WORKER_IMAGE:?use a reviewed local image}" \
  -Xmx36m -cp /probe com.produs.review.RepositoryWorkerSmoke
```

Require exit 0 and the PASS line. Failure means the host or image is not
qualified. Keep starts paused, including during the previous worker's
heartbeat expiry. Do not use privileged containers or disable the host's
protections. The one.com staging Docker policy refused namespace creation
with Codex 0.179.0 in a credential-free test. No live worker was replaced.

## Native qualification (local, 20 December)

Four independent jobs used the real Codex CLI and a live model with the
[synthetic orders fixture](../../AI-Skills/evaluations/cross-file-review.md).
Each job resumed its own thread through all three phases and left no job
files. With and without optional methods, the unbounded fetch and unstable
retry key were both found on the first snapshot. Neither defect was
reported on the corrected snapshot. Objective order varied between jobs;
these runs check feasibility, not the comparative value of the methods.

## Native qualification on one.com (20 December)

A dedicated VM or nested container is not required. This shared server
does require an OS boundary: the checkout is not trusted with the worker's
secrets or other customers' files. Ubuntu 26.04's packaged bubblewrap
(0.11.1-1ubuntu0.3) and enforced AppArmor policy supported Codex 0.179.0
in a transient unprivileged service. No profile, capability, SSH or kernel
exceptions. Native commands read the checkout directly. The server denied
an adjacent file read and a write. The original Docker policy still refuses
nested namespaces; do **not** use privileged mode to bypass that.

### Smaller standalone worker

Only the separate review worker can opt into `PRODUS_MINIMAL_REVIEW_WORKER=true`.
Use the same packaged application and private worker configuration. The
regular API and existing workers do not change by default. The minimal
bootstrap starts the review poller, role and checkout checks, JDBC and
transactions. It does not scan the application, serve HTTP, deliver callbacks,
run Liquibase, start Hibernate or load the normal scanner. Run migrations on
the matching API first. Never combine the worker's credentials with the API's.

Use `server.port=-1`, `spring.main.web-application-type=none`, disable
Liquibase and both scanner flags as for a private worker, and set the
Hikari maximum pool size to 2 and minimum idle to 0. Start with one JVM
processor and serial GC. Do not use the startup probe's heap or memory
ceiling for a repository job. Measure the complete unit including Git,
Codex, checkout, working memory and file cache before admission.

Remote demos host, 20 December: the probe below passed in a temporary
network-isolated unit. Peak charged memory reached the 192 MiB hard limit.
This is a startup and isolation result, not a full-session measurement.
There was no provider call, customer repository, production database,
hosted owner session or registered staging manager in this probe.

### Repeat the synthetic worker test

Use an operator-owned, private disk-backed bundle. Check host capacity
before copying it; do not unpack a JRE or CLI into memory-backed /tmp.
Avoid concurrent release operations. Use only trusted binaries and classes,
never a customer checkout as the bundle. The launcher requires the existing
operator's systemd service permissions, Git, flock and the distro's
unprivileged bubblewrap. Do not grant deployment privileges to the worker.

- At the bundle root place the verified Linux binaries `codex`, `rg`,
  `openjdk/bin/java` (with the full Java 21 runtime) and the probe classes
  above in `smoke/`. Run `bash backend/tools/native-review-linux.sh probe "$BUNDLE"`.
  Require the PASS line. The test does not need a model or external network.
- For `worker-probe` also include the packaged `app.jar`, the compiled
  `ReviewWorkerBootstrapSmoke` in `smoke/com/produs/review/`, and
  `src/test/resources/review-worker-offline-marker.txt` at the bundle root.
  Run `bash backend/tools/native-review-linux.sh worker-probe "$BUNDLE"`.
  Require all three PASS lines and exit zero. It uses a disposable in-memory
  database, a non-secret marker, and no external network. Both probes
  require 1,696,608 KiB available before launch; the synthetic session
  still needs 1,807,200 KiB. Each preserves the same 1,500,000 KiB reserve.
- For the opt-in session add `pilot/orders.bundle` with only the synthetic
  orders fixture on main, the compiled review classes, method resources and
  test-only StagingWorker classes under `pilot/`, and dependencies in
  `pilot/lib/`. Use the same revision as the local test. The operator
  launches `bash backend/tools/native-review-linux.sh session "$BUNDLE"`
  over an authenticated private connection, with no public port.
- From backend set `PRODUS_STAGING_SESSION` to a trusted executable outside
  the checkout, then run
  `mvn -Dtest=ReviewIntegrationTest#stagingNativeOwnerJourney test`.
  The executable must implement StagingReviewSession's JSON-lines protocol:
  hello checks the fixture SHA, brief supplies approved objectives, review
  passes the task and source ID to StagingWorker, summary receives the
  three events, report verifies the saved and reopened responses. Only the
  operator talks to the provider (model/count messages); no API key goes
  to the test server. Never log requests, model history or authorization.
- From frontend with Playwright, Chromium and esbuild available, pass only
  the synthetic `{final,reopened}` report pair to
  `node scripts/review-report.cjs < "$REPORT"`. Set `JOURNEY_CHROMIUM` if
  using an installed browser. This offline replay makes no real submissions.
  Remove the temporary bundle and check the unit has exited.

The split test ran real Linux Codex and a live model for overview,
performance and reliability on one thread. It identified excess reads at
reports.ts:4 and changing retry keys at dispatch.ts:6. A local Spring test
with simulated identity verification, origin and manager transport checked
owner approval, grant and event handling, rejected cross-owner access,
one debit and saved/reopened results. Browser replay passed at 1440 and
390 pixels. This is **not** hosted sign-in or a registered manager release.
Keep real starts paused until the deployed worker, signed-in staging owner,
GitHub connection, registered manager, private callbacks, cancellation and
cleanup pass together under the intended service policy.

## Historical results (previous implementation)

At `4af8026`, the real CLI and live model were exercised with two synthetic
Git origins via local file transport, a test Spring receiver, real LoomAI
runtime, signed delivery and isolated manager. No customer code, hosted
Git authentication, browser login or production deployment was used.

| Test | Result | Worker model estimate | Manager metered estimate |
| --- | --- | ---: | ---: |
| Orders, TypeScript, `d82aa13371be` | Overview stored. Manager connection failed; cancelled. | $0.00262125 | $0.00464100 |
| Invoices, Python, `70fa68a5f4ea` | One thread, two steers, three checks, four events stored. One proposal. Manager stopped without final coverage. | $0.00996375 | $0.02781000 |
| Approved replacement, same orders commit | Overview stored. First steer returned MCP_TOOL_REPORTED_ERROR; partial, worker cancelled. | $0.00253125 | $0.00784125 |

All three starts had distinct threads. Both orders overviews found the
unbounded fetch before pagination at src/orders.ts:3. Invoices correctly
identified timeout exhaustion returning success at src/billing.py:8.
The suggestion that a non-sent result necessarily drops an invoice at
src/main.py:4 was not established. Citations are checked; conclusions
still need review. Repeated titles at the same location are grouped in
the UI with their original details available.

Worker: $0.90 reserved, 15 successful calls, 10,621 input and 1,589 output
tokens (~$0.01511625). Manager: 14 metered responses (~$0.04029225) plus
one ambiguous transport attempt held at $0.318432. The isolated manager
ledger accounted for $0.35872425, including the hold. Reservations are
not invoices. Both orders jobs stopped locally but LoomAI still showed
two unconfirmed stops at shutdown. All temporary receivers, containers,
credentials and clones were removed. No more test starts were used.

## Checks after the fixes

- Local Java 21 review suite with `PRODUS_TEST_CODEX_BIN` set: 53 passed,
  zero skipped. Without this variable the CLI integration tests are skipped.
  Frontend: 19 tests and type checking passed.
- Separate offline compatibility test using LoomAI's WorkerSession and
  WorkerRuntime with scripted decisions, simulated provider replies and
  real Git and CLI: both repositories completed. The third result reached
  the manager, status reconciled once, and the proposal and final assessment
  reached the owner API. This does not verify autonomous model decisions.
- The tool error did not identify its exact rejected argument. The invoice
  stop did not identify the exact ordering fault. The changes address
  reproducible handoff risks; a paid rerun has not confirmed those fixes.
- Before enabling production, test the signed-in owner journey with an
  approved hosted Git connection, a fresh pinned scope and authorized
  budget. Require one start, two distinct steers, a single thread per
  job, three visible checks, final coverage, relevant supported proposals
  on seeded issues, and confirmed cancellation with no pending work. Never
  substitute a worker completion for a successful LoomAI assessment.
