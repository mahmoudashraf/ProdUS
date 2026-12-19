# Demos pilot: private ProdUS evidence worker (010.82)

19 December 2026. Local code `37ea94283e0d7672bd2b5ae7d27bddcc7716028c`.
Review and apply that commit alone to the scoped `07d03ac` release. Do not push
the local main branch, test harness, secrets, logs or fixtures. Extending LoomAI
owns rollout and paid verification on the dedicated demos server. Do not use staging.

**ProdUS owns the worker's OpenAI connection.** The Platform-registered LoomAI
Brain separately manages the run, questions, steering, proposals and assessment.
The private process asks the model to prioritize one signal and choose a reason and
next evidence check, initially and for each distinct approved follow-up. ProdUS
validates that structured choice, maps it to an approved reference and emits an
observation. No arbitrary prompts, repository access, code execution, tools or
automatic product changes. This is triage of existing synthetic evidence, not a
source scan. The original adapter remains available outside this opt-in pilot.

## Provision

1. Build Studio and the **same backend image twice deployed as separate processes**
   from the reviewed revision: `frontend/Dockerfile` with context `frontend/`,
   `backend/Dockerfile` with context `backend/`. Do not use the scanner image.
   Use a dedicated persistent PostgreSQL database. Apply Liquibase through V037
   via the API first. Configure real authentication with synthetic test accounts;
   no mock auth, shared customer DB, staging credentials or embedded secrets.
2. Seed a dedicated synthetic product, owner, authorized source, completed scan,
   completed tool and two synthetic finding/evidence pairs joined in both directions.
   Mark eligible items `REDACTED`. The release operator must attest the synthetic
   origin before allowlisting UUIDs. A redaction flag alone does not establish origin.
   Include a non-allowlisted control. Do not import live data.
3. Under `produs.review.`, configure **both** processes with identical `binding-id`,
   `application-subject`, `pilot-id`, `synthetic-scan-id` (UUID) and
   `synthetic-evidence-ids` (array of 1-32 UUIDs). Use the exact Spring properties,
   e.g. via runtime configuration. The scope is pinned on first heartbeat. A changed
   scope cannot reuse the approval. Do not repurpose a pilot DB.
4. Insert the single allowance row **once** using bound parameters:

```sql
INSERT INTO review_pilot_budget (singleton, pilot_id, binding_id, ceiling_micros)
VALUES (1, :pilot_id, :binding_id, 1000000);
```

   No upsert, reset, truncation, alternate database or second allowance. Retain the
   same ledger across restarts and rebuilds. Restrict the worker DB role to necessary
   reads and mutations, including only counter, heartbeat and scope updates on the
   budget row. Do not grant the worker schema or budget administration.

| Setting | API | Private worker |
| --- | --- | --- |
| `server.port` | `8080`, restricted HTTPS ingress | `-1`, no ingress, no published port |
| `app.scanner.scheduler-enabled`, `app.scanner.worker-enabled` | both false | both false |
| `produs.review.enabled`, `owner-enabled`, `delivery-enabled` | all true | all false |
| `produs.review.worker-enabled`, `openai-enabled` | both false | both true |
| `produs.review.starts-enabled` | false until ready, then true | false |
| `produs.review.progress-enabled` | true | false |
| `spring.liquibase.enabled` | true | false after API migration |

Keep unrelated schedulers, external integrations and HTTP debug/wire logging off.
Only the API holds the [LoomAI binding credentials and scoped service identity](LOOMAI_REVIEW_V1.md#release-handoff-19-december-2026).
Mount the existing approved OpenAI credential as a read-only secret at
`/run/secrets/produs_review_openai_key` **only on the private worker**, readable
by the non-root `produs` user. Never use a build argument, API or Studio setting,
source file, chat, MCP parameter or logging to distribute it. Restrict worker
egress to the pilot database and necessary HTTPS/DNS for OpenAI. No parallel provider
client on the API. Only the actual worker sends requests, to the fixed Responses endpoint.

## Budget and failure behavior

The worker share is **at most $1 of the shared $10**, not an additional dollar.
Other use of a shared key is outside this ledger; the coordinator must also cap the
manager and other trial activity. Prices must be rechecked before enabling.

- [GPT-4o mini](https://developers.openai.com/api/docs/models/gpt-4o-mini):
  standard text rates $0.15 input and $0.60 output per million tokens. At the full
  128,000 input bound and 256 output cap the conservative cost is $0.0193536.
  Reserve $0.025 per attempt, at most 40 attempts across all jobs. Request JSON is
  limited to 8 KiB, with only fixed instructions and type, severity and confidence
  enums. No provider-side storage requested, no added tools or paid retries.
  [Deprecation schedule](https://developers.openai.com/api/docs/deprecations):
  planned shutdown January 14, 2027. Do not enable after retirement or if rates,
  access or limits are unconfirmed. No automatic model substitution.
- A database transaction debits the shared budget and records the unique job/step
  before dispatch. No refund for an error, interruption, cancellation or unknown
  result. A lost response cannot replay the paid call. An abandoned reservation
  fails the active job after 30 seconds. The event outbox can retry the *same event*
  without repeating inference. An invalid or missing answer fails explicitly.
- The approval and immutable snapshot are checked before dispatch and again before
  publication. Cancellation during inference fences the answer; it cannot guarantee
  that an already submitted request stopped or was free.

## Qualification

1. Confirm a recent `review_pilot_budget.last_seen` (epoch ms, within 30 seconds),
   matching binding and zero initial spend. A missing budget or wrong scope must
   prevent admission. Confirm no key is mounted into the UI or API.
2. Use **Scanners > AI evidence review**. Only allowlisted redacted test items should
   appear. The owner must explicitly approve both providers. The authenticated
   `POST /api/scanner/reviews` adds `approveSyntheticReview: true` to the original
   read-only approval and UUID request. Missing consent, legacy grants, unapproved
   evidence and a different account must fail. Retry with the same request ID.
3. Under the coordinator's spending authorization, verify one job, an initial
   model-selected priority and a scoped steer with a second observation. Check
   `review_pilot_calls` by job and step: `received`, positive token counts, and
   `reserved_micros=25000` each. Confirm the matching `review_events` receipts and
   an assessment with evidence references in the owner UI. Check budget arithmetic
   across restart. A deterministic inventory alone is **not** proof of inference.
4. Independently verify visible progress **before** a held-open MCP result and
   post-return wake-up of the same Brain run. Exercise cancellation and recovery
   within the existing allowance. Disable starts, reconcile remote stops, drain
   before retirement and unmount the worker secret. Retain the cost ledger.

Local only: 25 review backend tests, 10 configured Jest tests, TypeScript and lint
on the new review components passed. Tests use H2, MockMvc and provider doubles;
no paid model call, deployment or live validation from this session.
