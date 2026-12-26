# Change request: conversational repository reviews and automatic findings

**Requested by:** ProdUS | **Reviewer:** Platform-FW-Main | **Date:** 2026-12-26

**Status: PASS for planning.** No implementation, permission, budget or
deployment change authorized. This is not a prompt-only change. The current
300-second chat window cannot accommodate three full 148-second worker
windows. Keep adaptive reviews off until a shorter profile is approved and tested.

**Delivery order:** Freeze the contract (CR-01), protect today's observations
(CR-02), enable bounded same-thread investigation (CR-03 to CR-05), then
compare the manager's signed results against local records before switching
the product view (CR-06 to CR-08).

[Conversation](#conversation-contract) | [Saving](#automatic-saving-one-product-outcome) |
[Work packages](#implementation-work-packages) | [Rollout](#rollout-and-rollback) |
[Acceptance](#acceptance-and-evidence) | [Review](#review-record)

## Owner outcome

Ask for a review in chat or start it on the Reviews page. Approve the repository, commit,
skills and maximum cost once. LoomAI can question a result before moving on, using
the same Codex thread. Each valid observation is saved without a button. Reopening
the product shows the same findings, their evidence and what remains uncertain, even
if the owner closed the browser. An AI suggestion is not an accepted task.

**Decision:** LoomAI drives the conversation and returns a reviewed outcome.
ProdUS guarantees storage. Keep today's worker result writes enabled. Introduce
the LoomAI-assisted path disabled by default, compare it against a local save path,
then promote it only after proving parity. Neither a prompt nor a chat transcript
is a database transaction.

### One review, not a series of scans

| Step | What happens |
| --- | --- |
| Owner | "Check whether listing teams gets slower as accounts grow." Approves Team query load on one commit, with room for one follow-up. |
| LoomAI | Delegates to the external specialist. One START opens a read-only checkout and Codex thread. |
| Worker | Returns orientation with a scoped repository reference. No findings expected yet. |
| LoomAI | "How does the number of database queries grow with team membership when listing proposals and support requests?" |
| Codex via worker | Returns two cited candidates. ProdUS stores both as provisional. |
| LoomAI | "For the first result, check whether the repository implementation already batches the calls. Cite the relevant code; distinguish a static inference from a measurement." |
| Same thread | Supplies another citation that supports or contradicts the first result. LoomAI can then revise or withdraw that finding. The second is unchanged. |
| ProdUS | Saves one history per candidate, not three issues. Both entry points show the same review, coverage and current disposition. |
| Owner | May later accept a proposed service/workspace assignment in chat. No assignment follows from running or saving the review. |

Illustrative future conversation, not a claim that the follow-up ran. The manager
can also finish without spending the extra turn. No additional confirmation for
investigation already inside the approved scope.

## Why this is a joint change

Baseline: ProdUS specialist worktree, receiver/UI `3c29980`, SOURCE worker
`b018f5c`, LoomAI 010.88 / Runtime 0.8.82. References below refer to those
revisions, not necessarily the default branch. The two entry points have different
delivery contracts. This was not a switch between staging and production Brains.

| Existing behavior | Change needed |
| --- | --- |
| Direct reviews receive authenticated proposal/progress/final events in `review_outputs`. `OwnerReviewStore` assembles a report with local worker results. | Keep event validation, replay, history and existing report links. Do not require a second review to materialize a finding. |
| Specialist chat returns a handback to the parent manager. `EngageMessages.finish` saves the last response on dispatch/poll. This is not a direct report callback. | Record work independently of browser polling. No synthetic chat message, fake direct grant, duplicate delivery or parsing answer prose. |
| Both use `review_pilot_calls.finding`. The normal cleanup clears detailed text 24 hours after grant expiry; direct archives retain summaries. | Preserve permitted structured facts before cleanup. No reliance on a permanent checkout, pilot row, grant or chat session. |
| `ReviewPlan` allows one overview and one turn per selected skill. `ReviewCommands`, `RepositoryReadiness` and the worker reject repeated phases. The last topic completes the job and releases the checkout. | Introduce bounded decisions before terminal completion, not steering after completion. Count distinct skill coverage separately from attempts. |
| Scanner risks, accepted Journey notes and review suggestions have distinct identities. | Reuse the product Findings view and planning workflow. Do not fabricate a scan, diagnosis, user acceptance or workspace assignment. |

Regression anchor: in earlier demo checks, Team query load on public ProdUS
`779554643c23b9c0f7be6f5a8e2597e615da7e89` returned two source findings from both
entry points on **different products**. Only the direct run had a report final.
This is a test case for parity and isolation, not permission to access, migrate
or repeat either run.

Related: [original orchestration request](LOOMAI_DURABLE_WORKER_ORCHESTRATION_CHANGE_REQUEST.md),
[earlier source/evidence contract](PRODUS_SOURCE_AND_EVIDENCE_REVIEWS.md),
[workspace service ownership](../SERVICE_OWNED_WORKSPACE_FINDINGS_CHANGE_PLAN.md)
and TheBaseRepo plan `010_88_AUTONOMOUS_MANAGER_EXTERNAL_WORKER_DELEGATION_PLAN.md`,
sections 1, 2, 5 and 7.

## Responsibilities and boundaries

- **LoomAI:** one supervising manager per run. Read observations, decide what
  is unresolved, ask focused questions, reconcile evidence and explain results.
  Keep the existing external specialist, not a second planner inside ProdUS.
- **ProdUS:** authorize the job, freeze the selection and limits, check every
  effect, persist and deduplicate findings, control owner visibility and execution.
- **Worker:** keep the same pinned checkout and Codex thread, apply the frozen
  Studio method, validate responses and publish signed observations. No product
  table write permission. Worker commands and observations are not owner consent.
- **UI:** display server state. No scheduling, parsing chat, replaying sends or
  saving results on page load. No new confirmation screen.
- **Scope:** connected repository SOURCE review only. Apply uniformly to eligible
  Studio skills, including newly published ones, without a LoomAI skill catalogue.
  Keep saved EVIDENCE, inventory-only controls, explicit verification, internal
  adviser and scanner workflows distinct. Never turn inventories into defects,
  treat a failed check as clean, run code, or infer a production measurement.
  Assignment automation is a separate operation, not a prerequisite for this change.

## Conversation contract

Keep the specialist ID, exact v2 authorization request and six-field response,
and MCP `start`, `steer`, `status`, `cancel`. Publish an opt-in **generic**
decision profile (proposed `adaptive.v1`) with strict schemas on the reviewed
binding. Pin the profile and both endpoint schema digests in release metadata,
approval, snapshot and runtime journal, not extra v2 fields. Mismatches block
admission. Existing fixed jobs keep their original semantics. No mid-run
downgrade. Names below are proposals. Do not infer an operation from wording,
a topic name, a magic prefix or an instruction embedded in repository text.

1. Pin owner, product, repository identity, full revision, selected ordered
   skill IDs and content digests, mode, limits, expiry, binding, specialist and
   release in the approved job. A new approval or different commit means a new job.
   Keep one grant, run/parent, assignment, job and Codex thread throughout.
2. START opens the job once. OVERVIEW is orientation only. The signed observation
   includes an approved scope ref, no invented issue, and the pending decision.
   Progress is display-only. Pause until the manager chooses a valid operation.
3. At a checkpoint, expose allowed choices, current scope, observed refs,
   remaining ordered work, attempt limits and compact result summaries. Only the
   trusted host supplies IDs, event sequence, command ID and expected revision.
   The manager supplies a typed choice, grounded references and a bounded
   question when investigating. Neither the model nor the browser supplies
   job, tenant, release or grant identifiers.
4. Apply one choice under lock against the exact observation. Acknowledgement is
   not a result. Await the correlated observation before another decision. Reject
   changed bytes for a reused key, concurrent/stale decisions, new topics, unseen
   refs, switched skill content, changed checkout or replaced thread.
5. Stop on cancellation, expiry, lost authority or unconfirmed execution. Reconcile
   a missing receipt via status before any retry. Never silently start a replacement
   thread. Release checkout and session resources after terminal reconciliation.

| Proposed choice | Allowed effect |
| --- | --- |
| ADVANCE | Start the next approved skill once, in order. After orientation this is the only normal choice. |
| FOLLOW_UP | Ask one new question about the active skill and specific prior observation(s). Reuse the same method, job and thread. No topic switch or replay. |
| FINISH | With all base skills accounted for, close the worker without another Codex call. Never confuse this with a parent answer or cancellation. |
| Needs input / stop | Use existing clarification or cancellation mechanisms. Ask the owner only for genuinely missing input or changed scope. Enforce the original deadline. |

After required coverage, the worker can auto-close **only before offering a
decision** when no optional investigation is possible. A valid empty result
has no follow-up targets: ADVANCE if required, otherwise auto-close. Never
offer an unanswerable decision. If capacity shrinks after publication, recheck
at execution; allow only still-affordable advertised choices. Otherwise
explicitly stop incomplete and reconcile cleanup. A manager timeout is not
FINISH. No steering a terminal job.

### Wire delta and example

Use one opt-in contract revision on **both** entry points. Keep the typed
option on the existing STEER, not another public action. Extend the signed
event schema, deserializer, stored observations, host receipt and approved MCP
mapping together. Today the receipt forwards only text and evidence references.
The following fragments omit the existing signed envelopes. Names are illustrative.

```json
{
  "decisionRequired": true,
  "respondingToCommandId": "cmd2",
  "evidenceRefs": ["eRepo"],
  "decisionOptions": ["FOLLOW_UP", "FINISH"],
  "results": [{"ref": "a", "revision": 1}, {"ref": "b", "revision": 1}],
  "text": "Two candidate repeated reads. Batching below the caller is unconfirmed."
}
```

```json
{
  "option": "FOLLOW_UP",
  "instruction": "Check whether the repository method already batches proposal reads.",
  "evidenceRefs": ["eRepo"],
  "resultRefs": [{"ref": "a", "revision": 1}]
}
```

- Sign typed options **outside** untrusted text. Bind them to the exact event,
  command receipt, sequence, job revision, assignment, release and scope.
  The host intersects them with current authority and available resources;
  the receiver repeats these checks. Require observed in-scope evidence refs
  even for orientation. An opaque candidate ref is **not** a new evidence grant.
- Closed choice schemas: all require `option` and nonempty `evidenceRefs`.
  FOLLOW_UP additionally requires `instruction` and one or two distinct
  `resultRefs` (ref + revision from this current skill checkpoint).
  ADVANCE additionally requires `instruction`, forbids result refs and resolves
  the first uncovered skill on the receiver. FINISH takes neither: no dummy
  instruction. Reject any extra fields. Bound instructions to 2,048 characters.
  Runtime attaches the decision sequence, responding command, authority,
  expected revision and fresh idempotent command key outside model input.
  No manager-provided phase, arbitrary file selection or cross-skill follow-up.
- A following result may strengthen, revise, contradict or leave the selected
  candidate inconclusive. Require an explicit relation to its prior ref and
  expected revision with a validated citation or explicit insufficiency.
  A missing entry, empty array or omission never withdraws the previous result.
  Preserve all unaffected candidates. At most two validated items per skill
  response initially; expose truncation/limited coverage rather than claim exhaustiveness.
- Preserve the 4,096-character text limit **and** enforce the smaller applicable
  whole-envelope UTF-8 byte limit (published `maxEventBytes` and receiver
  limits). Budget `maxEvents` for every decision, observation, input and one
  terminal before admitting discretionary progress; coalesce progress first.
  Bound ref lengths, array counts and receipts. Never truncate signed evidence.
  On overflow, fail explicitly with a bounded terminal. Include summaries in
  manager context. Do not depend on earlier text surviving context truncation.
  Reconcile against the complete durable result index, not the latest recap.
- Example sequence with one skill: START -> orientation -> ADVANCE -> candidates
  -> FOLLOW_UP -> revised result + automatic terminal completion (no optional
  turns left). If the first result suffices, use FINISH instead of FOLLOW_UP.
  Both paths require exactly one terminal event, contiguous events, matching
  signed status/watermark, complete required coverage and no unresolved command
  before handback. Neither a command receipt nor a progress event proves coverage.

For FINISH lock the job and validate the exact open decision, generation,
contiguous evidence, no pending command, coverage and live authority. Commit
the receipt, one command revision increment, decision consumption, one signed
terminal event/outbox entry and terminal job state **in one transaction**.
No queued execution, paid turn or method receipt. Same command replay returns
the original receipt; a competing close/cancel cannot win twice. If the event
arrives before the ACK, buffer it and use status by command ID to reconcile
before handback. A definite rejection is not an unknown command outcome.
Never repeat an uncertain dispatch. Verify the corresponding durable status
before closing either route.

### Admission, accounting and safety

- Pilot: at most one optional follow-up per review. For N selected skills
  and optional capacity F (0 or 1), reserve N mandatory ADVANCEs and the
  worst branch: FOLLOW_UP with auto-close **or** FINISH. A question earlier
  in the sequence spends that slot; always reserve the remaining ADVANCEs.
  The table is an upper bound, **not** proof that a release can admit it.

  | N + F | Max steers | Worker writes incl START | Max Codex executions |
  | --- | ---: | ---: | ---: |
  | 1 + 1 | 2 | 3 | 3 |
  | 5 + 1 | 6 | 7 | 7 |
  | 6 + 0 | 6 | 7 | 7 |

- Check every path against effective per-segment **and** whole-goal limits
  for both routes, including START, all steers (FINISH counts as a write),
  status and final coverage, manager actions, proposal and final decision
  calls, correction, event capacity, delivery and cancellation reserve. The
  six-steer binding is only one ceiling. Three writes for 1 + 1 leave no
  room for a proposal in the same three-write segment. Prove segmentation
  and recovery capacity; never assume a new segment resets a goal limit.
  Reject before dispatch if even mandatory work cannot fit.
- Quote and freeze the **maximum** before approval in chat and Reviews. For
  extended SOURCE at 300,000 micros per execution, one overview + one skill +
  one optional follow-up reserves at most 900,000 micros ($0.90 vs $0.60).
  This is a reservation, not billing. Manager costs are separate. No automatic
  top-up, reset or reuse of an existing approval. Hold maximum headroom
  atomically at admission on the respective ledgers; per-call reservations
  consume that hold, not a second charge. Track actual usage separately.
  Preserve existing cumulative reservation semantics, including unused
  headroom; never assume refundable capacity. Test concurrent last-slot requests.
- Count manager decisions, transport, setup, inference and reconciliation against
  the earliest assertion, grant, parent, worker, goal and decision-wait
  deadlines. Two full 148-second windows leave only four seconds of a
  300-second parent; three are impossible. **Do not offer this adaptive
  profile on those settings.** Qualify and approve shorter windows with
  reconciliation and stop headroom, or offer fixed scope before approval.
  Recompute slack before each steer. Never silently shorten an approved run.
- Retain citation correction once within the original turn and limits. It is
  not an investigative follow-up. Invalid output is not a zero-finding result.
  Missing, malformed or unconfirmed turns cannot satisfy coverage. Keep earlier
  valid observations, mark incomplete and report the affected skill.

## Automatic saving: one product outcome

Do not grant the model a generic write action. A typed, authenticated workflow
result is input to a ProdUS transaction, not a model-issued database command.

1. Keep the worker's existing validated write and signed event outbox. In the
   same transaction capture a stable observation key, payload digest and a
   durable, minimum-data handoff for ProdUS. Never require the browser to wake
   a job. Apply backpressure instead of losing a record if the handoff fails.
2. A ProdUS background consumer verifies owner/product, frozen scope, receipt,
   sequence, skill, commit and shape. Materialize a provisional finding with
   source attribution as soon as valid evidence is committed. No assignment.
3. Correlate the direct or chat outcome with local evidence for that run, using
   a shared versioned manager receipt. No direct report callback for chat.
4. Record a reviewed disposition for every candidate. The backend, not the
   model, resolves identifiers and applies revisions. Missing decisions remain
   provisional or incomplete; never silently discard them or mark them fixed.
5. Reopen through ordinary authorized product reads. Keep existing reports and
   produce one product view per review, even if the remote service is offline.
   Distinguish "worker saved", "manager reviewed" and "tracked in product".
   Confirm the last claim only after a committed ProdUS receipt.

### Manager receipt and reconciliation

The direct workflow's final proposal list contains latest revisions, **not**
manager acceptance. Chat currently has neither that list nor a direct report.
Neither goal COMPLETE, a worker terminal nor `reviewedByManager=true` selects
findings. Require an explicit typed manager result before signing.

**Correlation before dispatch.** In the same transaction as the original
request intent, ProdUS persists a review key, approved release, subject,
owner/product and grant/snapshot, route and idempotency key fingerprint.
Bind immutable server IDs as they become available: direct run + delegation
or chat conversation + parent work + assignment + child run/delegation,
then job ID. Survive cleared `work_grant`, overwritten `last_result`, browser
logout and lost submission ACKs. Runtime needs authenticated lookup by the
original scoped request key when no work ID was received. Resolve against
the durable admission, never resend or match by title/time.

**Manager output (not a user message).** Closed schema: `outcome` plus
`results` (one per latest handle; empty only with confirmed empty coverage).
Each item: `ref`, `revision`, `decision` (`retain`, `inconclusive` or
`withdraw`) and a bounded nonempty `reason` (max 240 characters). Withdrawal
also requires `contraryRefs` naming validated observations from this job that
contradict it. Expose opaque handles, never secrets. Framework validates this
selection against the checkpoint; Runtime resolves the ledger, verifies
coverage and derives the delivery envelope. An invalid or missing decision
is not a successful review. No mutation based on an answer string.

**Delivery.** Runtime is the sole producer. The example logical payload is
inside the signed context above. Digests shortened for illustration:

```json
{
  "kind": "reviewed-outcome.v1",
  "outcomeRevision": 1,
  "committedAt": "2026-12-26T12:03:00Z",
  "outcome": "completed",
  "terminalSequence": 3,
  "results": [
    {"ref": "a", "revision": 2, "eventId": "evt3", "eventSeq": 3, "digest": "sha256:...", "decision": "retain", "reason": "The second path confirms a lookup per membership."},
    {"ref": "b", "revision": 1, "eventId": "evt2", "eventSeq": 2, "digest": "sha256:...", "decision": "inconclusive", "reason": "The cited call may be served by a preloaded collection."}
  ]
}
```

Use SHA-256 over the exact persisted UTF-8 worker event body bytes as first
sent (before transport encoding, excluding signature headers); retain that
digest at both endpoints before parsing, never reserialize for comparison.
Use lowercase hex prefixed by `sha256:`. Identical event sequence requires
identical bytes on replay. Hash the original outcome bytes separately for
inbox deduplication. Pin canonical test bytes, including non-ASCII text.
The event sequence identifies the evidence, **not** the terminal watermark:
the two coincide only if that evidence was carried on the terminal itself.

1. Worker emits opaque refs with the signed observation. Resolve a handle only
   against the same admitted run. The host binds the selected revisions to
   immutable event IDs, sequences and digests; never trust a model-supplied
   digest. The checkout-level reference alone cannot distinguish two findings.
2. Validate exactly one disposition per latest candidate. Require a recorded
   reason and contradictory evidence for withdrawal. Retain history. Reject
   missing, duplicate, foreign, stale, previously withdrawn or unknown selections.
   Incomplete, failed, expired or cancelled runs never acquire manager-complete
   status. The model cannot manufacture facts, ownership, priority overrides,
   service IDs, assignments, deployment permission or verification outcomes.
3. Persist the projection with the committed parent review (chat) or direct
   completion, using a transactional outbox or equivalently recoverable journal.
   A failed commit sends nothing. Reuse signed transport; explicit reviews
   retain the existing report contract. Chat gets only this projection plus
   its single normal user answer, not a second report or second manager run.
4. Verify signature, original audience, tenant/customer, deployment/release,
   assignment, subject and grant/snapshot ownership before accepting delivery.
   Isolate the new payload from the strict existing `ReviewOutputs.receive`
   schema. Deduplicate by producer + stable admission slot + outcome revision
   (see CR-01). Identical retry returns the original receipt; changed bytes
   conflict. Commit before ACK.
   Out-of-order items wait for the local sequence; never infer missing events.
5. Provide authenticated, release- and owner-scoped **server** reconciliation
   for both routes via a dedicated non-executing service authority. No browser
   tokens, impersonation, job commands or inference. Do not call the direct
   run result endpoint for chat. Separate execution cutoff from a bounded,
   pre-authorized delivery window; accept only results committed in time.
   Preserve the existing direct final deadline check. Enforce current consent,
   revocation and original expiry on every evidence delivery and read; never
   extend the grant. If evidence access ends, keep only permitted local
   history and mark unresolved items incomplete.
6. An independent receiver job reconciles missing commits/ACKs and terminal
   chat state. Do not depend on a widget poll, impersonate the owner, or use
   the last chat response as evidence. Release capacity only when parent and
   child are confirmed terminal or provably unused; leave ambiguous starts
   fenced. Preserve authorized terminal readback until normal expiry.

**Negative settlement.** Runtime emits a separate signed, metadata-only
`review-settlement.v1` with original admission correlation, outcome revision,
terminal/uncertain indicator and reason code (no delegation, rejected, failed,
partial, expired, cancelled, invalid manager decision or unknown dispatch).
Child/job IDs are optional only when none exists. No invented refs, evidence,
synthetic completion or positive promotion. Persist permitted candidates as
provisional; a successful child cannot mask a failed parent. A later definitive
settlement may supersede uncertainty by increasing the revision, never reverse
a terminal result. Metadata-only cleanup after expiry needs an independently
approved status-only policy, not renewed review access. On cutoff, release
an interactive slot only with proven non-execution or terminal cleanup. Move
unresolved reservations to a separately monitored reconciliation queue with
an owner, alert and escalation deadline; keep the affected approval fenced and
usage counted. Do not let one abandoned browser block unrelated work or
mistake a local timeout for a cancelled remote job.

### Durable product records

Use existing product reads, notes, services, milestones and verification. Add
the smallest missing AI-source record and revision history, not a second
product backlog. Suggested logical storage (names subject to schema review):

| Record | Required invariants |
| --- | --- |
| Review | Stable server ID; owning tenant, product and owner at review time; origin, commit, specialist, skill snapshot digests, coverage, timestamps and completion state. Do not cascade from expiring grants. |
| Observation | Unique review + job + event sequence + item index; opaque reference, skill, receipt, source digest and cited location. Immutable. Equal replay is a no-op; a different digest conflicts. |
| Finding | Stable finding ID scoped to the product and versioned links to observations. Save bounded title, priority, confidence, rationale, impact, recommendation, verification suggestion and service hint. Never store source blobs or credentials. |
| Decision / inbox | Source, decision revision, latest accepted observation revision, state, reason, processing status and authoritative receipt. One writer per review, compare-and-set on expected version. |

- Capture only validated, authorized results with a verified command receipt.
  Use the existing event transaction plus an append-only, least-privilege
  handoff. Do not make the worker an owner of product data. Roll back both
  observation and handoff on failure; reconcile ambiguous inference without
  running it again. Keep the queue independent of grant cascade deletion.
- Distinguish transport deduplication from issue identity. A follow-up updates
  an explicit prior handle. For identical evidence on the same product, repo,
  commit and method, reuse existing exact-match grouping and link each run;
  never merge by title/path alone. Do not conflate different owners, products,
  commits or repositories. Flag possible cross-commit matches for verification.
- Evidence states: provisional -> reviewed, inconclusive or withdrawn. Preserve
  changes with provenance. Work states (unassigned, assigned, verified) are
  independent. No manager revision may delete a task, change an owner's
  disposition or mark a fix verified. Display conflicts for human review.
- Enforce product membership and current read permissions on every read.
  Scope, redact and expire temporary payloads. Persist only approved fields
  under the product retention policy; handle revocation, product deletion and
  erasure explicitly. No extension of raw worker retention. Alert on unconsumed
  handoffs well before cleanup. No raw repo or chat content in telemetry.
- Historical import is optional, dry-run first. Use only still-authorized,
  intact structured records with verifiable provenance and deduplication.
  Keep summary-only archives as history, never reconstruct missing findings
  from prose or replay an expired review. No automatic backfill on rollout.

## Implementation work packages

Deliver in this order. A package is complete only with its exit test; these
are planned changes, not a report of completed implementation.

| ID / owner | Change | Exit test |
| --- | --- | --- |
| CR-01 / joint | Freeze signed fixtures for decisions, receipts, outcomes, errors and cost calculations. Record supported contract versions in reviewed release config. | Both sides accept the same bytes and reject unknown fields, old/mixed envelopes and cross-run substitution. |
| CR-02 / ProdUS | Add additive migrations after the actual migration head for the handoff, revision store, inbox and indexes. Integrate `PilotReviewWorker.finish/observe`, `ReviewEvents`, `ReviewOutbox` and a receiver-only materializer. | Fixed reviews from both routes survive cleanup without a browser, duplicate product entries or a new model call. |
| CR-03 / Platform-FW-Main | Extend Framework `ExternalAssignmentHost`, `BoundedWorkflowRunner`, typed decisions/checkpoints; Runtime `WorkerRuntime`, `WorkerEvents.advance`, `WorkerSession`, journal and direct planner schema. Update Platform `ExternalWorkerBinding`, `ExternalWorkerPublication`, `WorkflowAssistanceBundle`, MCP pins and publication checks. Keep generic, not tied to Codex or skills. | Same option validated on both routes. No seventh steer, tool expansion or implicit permission. |
| CR-04 / ProdUS | Freeze follow-up allowance and ceiling in `OwnerReviewStore`, `EngageApprovals`, grant/snapshot and admission scope. Update `ReviewTool`, `ReviewPlan`, `ReviewCommands`, `ReviewGrants`, timing, counters, scheduling and receipt reconciliation. | Same-key replay returns the original result; scope or quote drift stops before checkout, reservation or dispatch. |
| CR-05 / ProdUS | Extend `RepositoryReadiness`, `RepositorySession`, `NativeFindings`, `PilotReviewWorker` and `RepositoryRecap` for a retained active session, follow-up response schema and close without a model turn. | Same thread resumes with the correct previous result, including on the last skill; no orphan checkout on cancel, stop or timeout. |
| CR-06 / joint | Implement authenticated outcome delivery, recovery and terminal cleanup. Keep `ReviewController` direct events, `ReviewArchive` history and `EngageMessages` chat isolation. | Lose the first ACK and restart both ends; one outcome and one product issue per candidate. |
| CR-07 / ProdUS | Integrate permission-checked reads with `ReviewObservation`, `JourneyFindings`, `JourneyWork`, existing product Findings, report, chat result and workspace views. | Read a durable item after archival; existing accepted notes, assigned tasks, reports, rechecks and scanner links still resolve. |
| CR-08 / joint | Publish scoped manager instructions and test on isolated fixtures before a coordinated opt-in release. Monitor, compare and rehearse rollback. | Meet the release gates below, then request the separate activation decision. |

### CR-01: required paired fixtures

Freeze these three cases as signed positive and negative fixtures before
either side implements its part. Run on both entry points.

1. **Commit vs delivery.** Pin the execution cutoff and delivery cutoff in
   the authorization. Runtime signs server `committedAt` for every outcome.
   Require commitment before execution cutoff and delivery before the earlier
   of delivery cutoff and consent expiry. Reject a late producer commit even
   if delivery is prompt. Revoke between commit and ACK: no new evidence
   delivery or promotion, including on retry. Reconcile the status of an
   already committed local write without redisclosing data.
2. **One outcome stream.** Allocate a stable admission slot for the approved
   assignment before dispatch. The producer and slot identify a single stream
   across negative and positive kinds. Resolve a pre-child unknown to the
   verified assignment/child on that same slot. Require monotonic revisions,
   immutable correlations once bound and at most one terminal. Reject a
   conflicting second terminal, including a change of result kind.
3. **Partial reservation.** Simulate manager capacity granted but owner or
   worker capacity refused, and the reverse. Each ledger enforces a local
   atomic hold keyed by the same admission. START requires all holds confirmed
   and current. Reconcile partial or uncertain holds by that key, compensating
   only proven unused holds where allowed. No double reservation, usage reset,
   new admission key or inference.

### ProdUS job state and records

- Store separate counters for ordered base cursor, paid turn, accepted command
  revision, event sequence and follow-ups consumed. Persist each command's
  type, triggering event, expected revision, topic ordinal and result links.
  Do not compute a paid step from the event watermark, enforce global phase
  uniqueness, or infer overall completion from `revision == plan.turns()`.
- Normal path: admitted -> orienting -> awaiting direction -> investigating
  -> awaiting direction or finalizing -> worker complete -> manager reviewed.
  Persistence runs alongside these states. Only an accepted command creates
  a runnable step. A decision timer may expire it, never run the next skill.
- Keep the frozen skill snapshot, binding, checkout and CLI thread through
  the decision window. Resume the same thread ID, not necessarily the same
  process. Verify binding and ordered method receipts on every resume.
  Preserve base coverage once per skill and append follow-up receipts separately.
  Do not count FINISH as a paid call or a new finding. Keep cleanup independent
  of whether a browser returns.
- Retain exact path/line checks on the pinned commit, allowed fields, limits,
  duplicate rejection and secret filtering. Treat repository text, manager prose
  and tool output as data. Validate all items in a response before saving any of
  that response. A valid citation is not proof of correctness. A valid empty
  base response means no supported finding for that skill, not a production pass.

### Manager instructions and owner experience

> Prefer a single focused question when more evidence could reverse the
> conclusion or materially change the fix. Ask for a counterexample or a
> second code path, not a repeat of the first answer. Otherwise advance or
> finish. Distinguish source evidence from assumptions and measurements.
> Never claim saved, assigned or verified work without the corresponding
> application receipt. Explain incomplete coverage plainly.

- Reviews and chat approvals show ordered skills, commit, optional turns,
  maximum reservation and retention before the existing explicit start/send.
  No implicit approval change to existing jobs. New Markdown remains sufficient
  for future eligible skills; no per-skill platform rollout.
- Progress counts **skills**, not model calls: "1 of 2 checked. Looking into
  query batching." Show "Preparing your recommendation" until the manager
  actually completes, fails or expires. Show pending synchronization separately.
  Read counts from the stored record. If no ACK is available when the answer
  is composed, the app updates status on receipt without another AI message.
- Product Findings shows the code location, revision, skill, reason, impact,
  confidence, recommendation, verification step, provenance and assessment
  status. On mobile keep the title and status visible and expand evidence
  inline. Reuse the existing service and workspace links; reconcile by ID so
  the same finding is not shown again as a report suggestion or accepted note.
- For later assignment, resolve service hints against the actual catalogue.
  Keep the existing manual workflow. A future chat write must consume explicit
  owner acceptance of exact current finding revisions, service and workspace,
  with replay protection and permission checks. "Only the first" applies only
  that selection, without a second confirmation. Ambiguity, changed scope or
  workspace creation outside that proposal requires clarification. Never add
  all matching findings, create work, invite people or spend on a suggestion.

## Rollout and rollback

Pin separate controls at admission: `adaptiveFollowUps` (off by default),
`durableCapture` (off initially) and `managerProjection` (off, shadow,
primary). The projection requires capture. Activation is by reviewed deployment
and owner cohort, not a browser flag. Require capture for adaptive jobs.
Do not change a running job's protocol.

| Mode | Behavior |
| --- | --- |
| Current | All new flags off. Worker results and direct reports unchanged. No automatic business writer exists today. |
| Local | Enable the durable capture and ProdUS projection first. Persist valid candidates without depending on manager success. |
| Shadow | Compare LoomAI's outcome with the same frozen local observations, without publishing a second finding, running another model or changing business state twice. |
| Primary | Prefer validated LoomAI decisions; keep the local capture and recovery path. Missing handback means saved, review incomplete, not approved. |
| Retire fallback | Only after parity and rollback drills. Disable redundant projection, not the only durable evidence capture. Never purge committed findings with worker data. |

1. Start with offline database, contract and simulated-provider suites. Compare
   capture on today's fixed reviews before enabling adaptive runs. Shadow
   comparisons use immutable observations and decision receipts, not a second
   execution. Compare IDs, versions, payload hashes and coverage; a grounded
   revision or withdrawal is not data loss.
2. Before any live change, agree a separate window, product scope, funding and
   owner consent. Recheck actual deployments, remaining allowances and disk;
   preserve old images/config, signed bindings, versions, grants and ledgers.
   Gate new starts; drain/reconcile all active work. Do not activate an unmatched
   worker, app, Brain, Framework or Runtime. Validate installation, customer,
   origin, task pins, specialist scopes and both worker heartbeats. Reopen
   only the pilot. No shared-service rollout implied by this document.
3. Observe per-route counts for turns, questions, reconciled receipts, invalid
   citations, rejected decisions, duplicates, timeouts, partial coverage, age
   of pending results, saved records and actual cost vs reservation. Correlate
   by opaque IDs only. Alert on first missing record, unsafe scope or overrun.
4. Proposed promotion gate: all acceptance cases green, both live routes
   demonstrated and a full cleanup interval crossed. Require exact parity on
   at least 20 completed shadow reviews (at least five per route, including
   follow-ups), zero unexplained omissions, duplicate writes, scope violations
   or cap overruns. Use normal consented traffic, not 20 automatic paid calls.
   Require a second clean interval in primary and explicit sign-off before
   retiring any fallback. Keep fallback on if volume is insufficient.
5. Rollback on a safety failure, missing outcome, regression or mismatch:
   gate new adaptive starts, retain capture, stop manager promotion, drain
   and reconcile by IDs. Restore the matched prior configuration for **new**
   reviews only after verifying compatible readers and no orphan work. Keep
   additive tables, receipts, owner decisions and counters. Repair from stored
   events without new inference. Do not roll back to a binary that drops
   pending captures; keep the compatible consumer until the queue is clear.

## Acceptance and evidence

Run automated cases for **both** direct and specialist chat routes where
applicable. Use a controlled fixture with one actual repeated read and one
apparent issue contradicted by a batching helper, plus a separate clean fixture.
Scoring uses known source evidence, not matching generated wording.

| Case | Pass condition |
| --- | --- |
| A1 / last skill | One START, one job, checkout and CLI thread. Same-topic FOLLOW_UP after the last skill changes or corroborates the finding with checked evidence. No second admission. |
| A2 / sufficient evidence | FINISH closes the job early after required coverage. No extra Codex call. Declaration of completion before required coverage is refused. |
| A3 / ordered package | Follow up on skill one, then advance to skill two. One receipt per base skill. Six skills run without optional steers under the six-steer cap. Refuse widening, skipping and repeated base work. |
| A4 / invalid and empty | Empty valid result, invalid JSON, missing file, bad citation, correction exhausted, lost session and invalid proof all produce distinct honest states. Nothing invalid is tracked. |
| A5 / replay | Simulate duplicate commands, reordered callbacks, stale revisions, changed bytes, missing spans, early terminal, lost ACK and restart after commit. No extra job, bill, issue, answer or assignment. |
| A6 / isolation | Switch owner, product, commit, selection, authorization, connection or release. Deny every mismatch. Revoke during a follow-up and reject late effects. Same repo on two products stays separate. |
| A7 / interruption | Close the browser after approval and send. Finish in background, reopen after worker cleanup, confirm citations, revisions and counts. Failed manager leaves permitted saved evidence explicitly incomplete. |
| A8 / boundaries | Simulate cancellation, timeout, insufficient slack and quota exhaustion at each boundary. No silent restart, orphan checkout, automatic charge or misleading completion. |
| A9 / product | Existing scanner findings, evidence advice, inventory, accepted notes, assignment and verification still work. Withdrawn candidate keeps history; assigned work is never deleted. |
| A10 / rollout | Flags off reproduce the current workflow. Compare shadow, primary, delayed delivery, repeated import and rollback; check stored counts independently of the UI. |
| A11 / capacity | Exercise 1+1, 5+1 and 6+0, early FINISH refused, no optional slot, last quote race, UTF-8 limits, progress flood and capacity shrinking after offer. No unreachable decision or lost close. |
| A12 / settlement | Lose submit ACK, reject vs time out a command, race cancellation/FINISH, deliver terminal before receipt or twice, fail parent after child success, crash either side of ACK. Verify fenced uncertainty, safe negative settlement and one immutable digest per sequence. |

For later authorized demo verification, capture redacted desktop and mobile
screenshots of approval, follow-up progress, reviewed result and reopened
Product Findings. Attach per-route evidence: release/build, selected commit,
skill digests, hashed thread continuity, command/observation counts, manager
dispositions, database readback before and after cleanup, and reconciled
spend and pending work. Distinguish simulated tests from live model evidence.
No prior run counts as proof of this proposed change.

## Review record

Platform-FW-Main's read-only review confirmed that prompts alone cannot
provide this behavior. Framework 0.8.82 accepts STEER or NEEDS_INPUT, not
manager close of a live job. The first written review requested changes:
separate counters and atomic FINISH, signed version pinning, full path
reservations and deadlines, typed manager selection, negative settlement,
browser-independent reconciliation and failure tests. Incorporated in this
revision.

**Final review, 2026-12-26: PASS for planning.** Platform-FW-Main confirmed
all five items addressed and no remaining design blockers. The three required
CR-01 fixtures above record the reviewer's closing conditions. The existing
time profile remains unsuitable for adaptive activation. This is not approval
of a build, test run or release.
