# LoomAI change request: two-way orchestration with external workers

Date: 2026-12-18

Status: Option 2 requested by ProdUS. Implementation in progress; end-to-end acceptance pending.

To: LoomAI Framework, Runtime, MCP Gateway and Platform owners

## Decision requested

Let a published autonomous Brain direct an external worker, suspend its execution,
and resume **the same run** when the worker sends an observation or result.
The worker can keep working while the Brain evaluates the observation. The owner
can close the browser. ProdUS must not act as the scheduler or send synthetic
chat messages to keep the Brain alive.

Two changes are required, with separate acceptance tests:

1. **Fix dropped MCP progress.** Show progress during an active tool call.
2. **Add durable worker events.** Let a worker wake the Brain after the tool
   call has returned, including after a LoomAI restart.

This extends LoomAI's 010.68 Phase C proposal (durable external delegation).
Waiting for just the final result is insufficient. A useful intermediate
observation must be able to change the work still in progress.

## Example: a ProdUS readiness review

An owner requests a review of a booking product. The worker reports that it
found notification jobs but cannot yet establish how failures are handled.
While the review continues, the Brain asks for evidence about booking
confirmation retries. It proposes a provisional finding to ProdUS. Later
evidence shows a retry policy, so the Brain revises or withdraws the proposal.
The owner sees one evolving assessment, not duplicate findings.

| Owner | Responsibility |
| --- | --- |
| LoomAI | Own the run, plan, decisions, checkpoints, deadlines, tool permissions and recovery. |
| Worker | Own the read-only review session and snapshot, execute scoped commands, retain evidence and deliver events. |
| ProdUS | Authorize the review, display progress, validate proposals and own findings, services and workspace assignments. |

Keep this capability generic. Codex is the first worker implementation, not a
dependency of LoomAI. A configured MCP endpoint may relay commands to a private
worker. Do not require exposing the worker process publicly.

## Required flow

```mermaid
sequenceDiagram
    participant P as ProdUS backend
    participant L as LoomAI Brain and Runtime
    participant W as Configured worker
    P->>L: Start authorized review
    L-->>P: Accepted, runId
    L->>L: Persist delegation and command before dispatch
    L->>W: MCP start with instruction and commandId
    W-->>L: Optional MCP progress during this call
    W-->>L: Accepted, jobId
    L->>L: Checkpoint and wait without holding a connection
    loop Until the worker finishes
        W->>L: Authenticated observation with evidence references
        L-->>W: Receipt after durable storage
        L->>L: Resume same run and evaluate observation
        L-->>P: Propose, revise or withdraw a finding
        L->>W: MCP steer if further work is needed
        W-->>L: Command receipt
        L->>L: Checkpoint and wait again
    end
    W->>L: Completion event with coverage and result
    L-->>W: Event receipt
    L->>L: Reconcile findings and outstanding evidence
    L-->>P: Final assessment or explicit incomplete outcome
```

## A. Fix ignored MCP progress notifications

**Reported defect: LoomAI currently ignores MCP progress notifications.** At the time of the report,
`McpStreamableHttpClient.open()` registers `notifications/progress` with
`params -> Mono.empty()`. Its `callParams()` builds only name and arguments.
The original `McpSdkTransportTest.sseSkipsProgressAndUnrelatedResponsesUntilTheCorrelatedResult`
checks the final response, not progress delivery. Its example lacks a progress token.

**19 Dec 2026 follow-up:** The LoomAI release candidate now sets the token and forwards
notifications to a progress handler. The ProdUS owner view handles both measured steps and
updates without totals. This is not evidence of live delivery. Keep gate 1 open until a
held-open tool call produces a visible, authorized update **before** the correlated result.
Record the order at the gateway, Runtime, ProdUS receiver and owner screen. A spinner from
starting the request, a later job event or replay after completion does not count.

For progress-enabled calls, follow the negotiated protocol's
[MCP progress contract](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/progress):

- Generate a unique active `params._meta.progressToken` outside tool arguments.
  Map it to the authenticated caller, run and tool invocation before sending.
- Validate each notification against that mapping. Forward increasing numeric
  progress, optional total and a bounded, sanitized message to the runtime's
  operation feed **before** the tool returns. Expose it to authorized observers.
  Without a total, show activity, not an invented percentage.
- Coalesce noisy updates. Do not make a model call per tick. Ignore and count
  unknown, malformed, stale or non-increasing updates. Never mix concurrent calls.
- Preserve the correlated final response, error handling and existing timeouts.
  Release the mapping on completion, failure, cancellation or timeout. Tools
  that send no progress must work unchanged.

For ordinary MCP calls, an acceptance receipt ends the call, not the long-running
job. Do not keep its token alive as a callback credential. Progress is not
evidence, a command or proof of success. Use B for later events. No general
MCP Tasks implementation is required for this first release.

## B. Resume the same autonomous run from worker events

Today a trusted backend can start another turn in the same conversation. That
is Option 1, not this request. Existing authoring-only durable goals and
outbound completion webhooks do not provide this inbound capability for general
Brains. Extend the existing Framework execution gateway and durable state store;
do not add another planner in ProdUS or Platform.

### Proposed contract

Names below are illustrative, not deployed routes. Publish a versioned contract
and advertise support per runtime and applied Brain configuration.

| Direction | Contract |
| --- | --- |
| Application to LoomAI | Start with a stable request key, approved scope and snapshot reference. Return a run ID. Allow authorized status, result and cancellation by run ID. |
| LoomAI to worker | Configured MCP actions: start, steer, status and cancel. Include run ID, delegation ID and stable command ID. Start returns the job ID; status can reconcile by delegation ID even if the start receipt was lost. |
| Worker to LoomAI | Authenticated event endpoint for the configured binding. Acknowledge durable receipt independently of the Brain's next decision. No open chat or continuous polling required. |
| LoomAI to application | Deliver progress, versioned proposals and final outcome through an authorized integration. Support replay from a cursor after disconnect. |

Example intermediate event. Natural-language observations are allowed inside
a structured envelope; no worker-specific finding schema is required.

```json
{
  "version": 1,
  "runId": "run-42",
  "delegationId": "delegation-7",
  "jobId": "job-9",
  "eventId": "event-12",
  "sequence": 12,
  "type": "observation",
  "observedAt": "2026-12-18T10:15:00Z",
  "data": {
    "text": "Booking confirmation retry behavior is not yet established.",
    "evidenceRefs": ["evidence-17"]
  }
}
```

| Event | Expected behavior |
| --- | --- |
| `progress` | Update job status after acceptance. No inference by default. |
| `observation` | Save evidence references and batch meaningful updates for a decision while the job is running. |
| `input_required` | Wake the Brain promptly. Request human input separately if authority or information is missing. |
| `completed` | Reconcile coverage, gaps and proposals before reporting the review outcome. |
| `failed`, `cancelled` | Preserve evidence, show the reason and stop or apply the approved recovery policy. Never infer a clean review. |

### Execution guarantees

1. **One run.** Save the applied Brain revision, authorized scope, deadline,
   remaining budget, decisions, job binding and event cursor. Transition
   `RUNNING -> WAITING_EXTERNAL -> RUNNING` as often as needed. Release the
   execution slot while waiting. Keep the run ID across restarts. No new user
   message, browser session or new run is required to resume.
2. **Reliable delivery.** Persist intent before dispatch. Hold authenticated early
   events until the job receipt is reconciled. Atomically store the event and
   schedule its wake-up. Acknowledge identical retries without duplicate effects;
   reject conflicting reuse of an event ID. Buffer sequence gaps per delegation,
   request replay or reconcile by status, and surface unrecoverable gaps as partial.
3. **No competing decisions.** Serialize decisions for each run. Queue events
   arriving during inference; check for pending events before sleeping. Reject
   stale steering after completion. Reconcile uncertain commands by ID before
   retrying. A worker must not start a second job on a repeated command.
4. **Bounded authority.** Derive tenant, deployment and worker binding from
   verified credentials, not event fields. Check scope, freshness, size and
   replay protection. Recheck authorization before resuming. Treat worker text
   as evidence, never as authority to add tools, targets or permissions.
5. **Bounded work.** Enforce one overall deadline and explicit limits on Brain
   calls, steering and cost. Track external usage separately. On cancellation
   or expiry, stop local decisions, request remote cancellation and report
   unconfirmed remote status honestly. Late events cannot reopen a terminal run.
6. **Traceable outcomes.** Keep a redacted run timeline of receipts, waits,
   decisions, usage and failures. Send proposals with stable ID, revision,
   status and evidence references. ProdUS validates and deduplicates changes;
   no automatic publishing, service assignment or workspace edits.

## Delivery and acceptance

| Gate | Proof required from LoomAI |
| --- | --- |
| 1. MCP gateway | Extend the existing transport tests. Hold the final result back, observe valid token-matched progress in the authorized feed, then release it and assert exactly one correct result. Test concurrent calls, wrong tokens, missing totals, silence, timeout and cancellation. |
| 2. Framework and Runtime | Use a test worker. Close the client, restart LoomAI while waiting, then send an observation. The same run steers the still-running job before completion. No synthetic chat turn, duplicate job or new budget. |
| 3. Event handling | Exercise callback before start receipt, duplicate and conflicting events, out-of-order delivery, observations during inference, lost command response and restart after receipt. No lost wake-up or duplicate decision effect. |
| 4. Isolation and failure | Reject wrong-worker and cross-tenant events. Prove revoked access, cancellation, expiry, worker failure and missing evidence remain visible and never report success. |
| 5. Isolated ProdUS pilot | Use synthetic data, a dedicated test Brain and read-only worker. Demonstrate a provisional finding revised by later evidence, reconnect to replay progress, and verify one final assessment with the original run ID. Existing chat and synchronous MCP calls still work. |

Please return the supported runtime versions, configuration and permission
requirements, command/event schemas, retry rules and a redacted pilot trace.
Report gates 1 and 2 separately. Enabling progress alone does not satisfy Option 2.
Keep the feature opt-in; disabling it must block new starts and allow existing
runs to drain or be explicitly cancelled, never silently switch to Option 1.

## References

- ProdUS: [Private worker boundary](../SCANNER_WORKER_SEPARATION_CHANGE_PLAN.md) and [LoomAI integration plan](LOOMAI_PRODUCT_AI_INTEGRATION_PLAN.md).
- LoomAI: `010_68_MANAGED_INTELLIGENCE_TASKS_AND_EXTERNAL_AGENT_INTEROPERABILITY_ASSESSMENT.md`, section 7 and Phase C; `010_77_REUSABLE_CONVERSATIONAL_AUTONOMY_INTEGRATION.md`.
- LoomAI: `Final_Documentation/External_User_Guides/SMART_BRAIN_CONVERSATIONAL_AUTONOMY.md`, `MCP_CAPABILITIES.md` and `SMART_BRAIN_MANAGED_TASKS.md`.
- LoomAI gateway: `product-services/mcp-execution-gateway-service`, client `McpStreamableHttpClient.java` and test `McpSdkTransportTest.java`.
