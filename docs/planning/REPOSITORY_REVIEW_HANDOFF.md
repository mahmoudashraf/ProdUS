# Repository review: implementation and qualification

**20 December 2026. Local candidate, not deployed.** Codex opens the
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
   conclusion is true. Do not generate read counts from citations. LoomAI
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

Still required before release: verify the Linux worker in its actual
isolation profile and the full signed-in owner journey with a fresh v2
approval. Do not grant the worker more host access if isolation fails.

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
