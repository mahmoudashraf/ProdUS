# Repository review: implementation and qualification

**19 December 2026.** The opt-in repository path is implemented. Do not
mark the signed-in production journey verified. The paid qualification used
an isolated LoomAI binding, not the registered production Brain.

## What the owner approves

From the product's Scanners area, open reviews. The API checks ownership,
the authorized source connection and the configured repository identity.
The owner approves one commit and both performance and reliability checks.
The request includes the repository evidence ID, policy digest and full
commit. A file-only approval cannot be upgraded to repository access.
This is a targeted code review, not a scan of every line or a release verdict.

## Worker and manager contract

1. Use one binding, job, private session home and Codex thread per review.
   Never resume a job for a different repository or revision. The worker
   makes a shallow bare clone, validates HEAD against the approved commit
   before reading, then reads eligible tracked blobs without running code.
2. Each Codex CLI turn uses a restricted local provider relay. The model
   chooses an index page if needed, then selects ranges in two passes,
   including follow-up reads based on the first excerpts. At most four
   ranges of 60 lines, 12,000 bytes of selected code per check. Names and
   selected excerpts go to the model. No interactive shell or direct model
   access to Git credentials. Filtering is not a guarantee of secret removal.
3. The worker validates citations against lines actually read. It persists
   results and emits signed events. LoomAI sees structured observations and
   evidence references, not a copy of the source tree. The owner can read
   each check before the manager finishes.
4. Start once. After OVERVIEW and the first follow-up, steer the same job
   using its observed reference and current revision. Exact PERFORMANCE or
   RELIABILITY chooses the order. A non-enum steer advances the agreed
   order (performance first, then the unused topic), never a task parsed
   from prose. The previous check, event and command must match. No request
   text goes to the CLI. An explicit repeat never schedules a second check.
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
  Bare clones are removed after the final check or a failed turn; abandoned
  clones are swept after an hour. Expire CLI session homes separately.
- The worker ledger is pinned to one configured source scope. Reserve
  300,000 micro-USD per job before execution. A different source requires
  its own authorized provisioned scope; do not reset the ledger to switch
  products. Dynamic selection of arbitrary connected repos is not included.

## Isolated live results before follow-up fixes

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
