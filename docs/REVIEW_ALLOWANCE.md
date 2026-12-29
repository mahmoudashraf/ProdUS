# Connected review allowances (V043)

One approval per account and UTC calendar month. Support records the owner UUID,
month, valid interval, daily and monthly starts and worker micros, approver and
decision in a ticket. Confirm existing manager capacity and its expiry separately;
keep the starts and end time within that approval. No automatic renewals, top-ups,
billing, grant creation or changes to either global budget.

## Separate test owner

If the monthly rows for both earlier demo owners are spent, stop. Do not
reuse a login with a different product, replace an approval, reset usage,
or rerun the initial pilot seed. Wait for the next approved month or obtain
a separate approval for a genuinely independent test owner. An allowance
never grants manager starts or worker capacity by itself.

1. Use the environment's approved private Auth enrollment process. Keep
   public signup disabled. Confirm the new account can sign in and verify
   the returned subject and email. Do not log passwords or session tokens.
2. Follow the existing enrollment mapping: one fresh ProdUS user UUID,
   verified Auth subject as `users.supabase_id`, matching email, and role
   `PRODUCT_OWNER`. Reject collisions. Do not share another owner's data.
3. Use the operator insert below for that UUID only, with the separately
   recorded decision and verified headroom. Confirm zero prior starts.
   Create only the approved test input under that account. Check the normal
   signed-in owner selection and scope before starting.

## Manager instruction migration (V044)

Drain active reviews before updating. Older in-flight jobs do not have a
recoverable brief: never invent one or dispatch an unconfirmed turn.
Apply V044 as the migration owner before starting the receiver and workers.
For column-based grants, the receiving API needs INSERT, SELECT and UPDATE
on `review_commands.manager_instruction` for acceptance and cleanup; workers
need SELECT only on that column. Do not grant workers general write access.

Only accepted SOURCE and EVIDENCE turns retain manager text. Rejected,
duplicate, stale and cancellation receipts do not retain new instructions.
The worker binds the input to its job and revision. Receipts, events and
archives do not include the instruction field. The receiver's ten-minute
cleanup clears the field for revoked grants and expired deadlines or grants,
independently of later report retention. Monitor cleanup even if new starts
are paused. Normal backup retention applies; this is not disk erasure.

## Database setup

Run V043 as a **separate migration owner**, never the runtime login. Do not enable
connected starts if the application owns the tables, can assume the owner/operator
role or inherits broader rights. Use named operator logins, not shared sessions:
the database records `SESSION_USER`, time and ticket on the allowance itself.

DBA example for existing roles (substitute deployment names). The API also uses
its normal access to lock its `users` row and read `review_grants`.

```sql
REVOKE ALL ON review_allowances, review_allowance_starts FROM produs_app, review_operator;
GRANT SELECT ON review_allowances TO produs_app;
GRANT SELECT, INSERT ON review_allowance_starts TO produs_app;
GRANT SELECT ON review_allowances, review_allowance_starts TO review_operator;
GRANT INSERT (owner_id, month_start, valid_from_utc, expires_at_utc,
              monthly_starts, daily_starts, monthly_worker_micros, daily_worker_micros,
              approval_ref) ON review_allowances TO review_operator;
GRANT SELECT (singleton, ceiling_micros, reserved_micros) ON review_pilot_budget TO review_operator;

-- Both must be false. Stop if either is true.
SELECT has_any_column_privilege('produs_app', 'review_allowances', 'INSERT,UPDATE') AS can_provision,
       has_table_privilege('produs_app', 'review_allowances', 'DELETE,TRUNCATE') AS can_reset;
```

## Operator insert

PostgreSQL / psql example only. Bind `owner_id` and `approval_ref` to the verified UUID
and ticket ID. Replace example dates and limits with the approved values. Timestamps
are UTC, start inclusive, expiry exclusive. The example permits two starts in the
month, one per day, with room for one 300,000-micro source review and one
50,000-micro evidence review on separate days.

```sql
BEGIN;
WITH requested(owner_id, month_start, valid_from_utc, expires_at_utc,
               monthly_starts, daily_starts, monthly_worker_micros, daily_worker_micros,
               approval_ref) AS (
    VALUES (:'owner_id'::uuid, DATE '2027-01-01',
            TIMESTAMP '2027-01-01 00:00:00', TIMESTAMP '2027-02-01 00:00:00',
            2, 1, 350000, 300000, :'approval_ref')
)
INSERT INTO review_allowances(owner_id, month_start, valid_from_utc, expires_at_utc,
                              monthly_starts, daily_starts, monthly_worker_micros,
                              daily_worker_micros, approval_ref)
SELECT r.* FROM requested r JOIN review_pilot_budget b ON b.singleton = 1
WHERE r.monthly_worker_micros <= b.ceiling_micros - b.reserved_micros
RETURNING *;
```

Check exactly one returned row against the ticket, including operator and time.
Only then issue `COMMIT;` and attach that result to the ticket. Otherwise issue
`ROLLBACK;` and escalate. Never replace a row or edit prior usage. This checks
headroom at that instant, not a reservation of shared capacity. The existing
worker and manager limits can still stop a run.

## Verification

```sql
SELECT a.*, count(s.request_id) AS recorded_starts,
       count(s.tracking_session) AS tracked_starts,
       count(s.request_id) FILTER (WHERE s.tracking_session IS NULL) AS enforced_starts,
       coalesce(sum(s.worker_micros), 0) AS micros,
       count(s.request_id) FILTER (WHERE s.tracking_session IS NULL AND s.started_at_utc::date =
           (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date) AS starts_today,
       coalesce(sum(s.worker_micros) FILTER (WHERE s.started_at_utc::date =
           (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date), 0) AS micros_today
FROM review_allowances a LEFT JOIN review_allowance_starts s
  ON s.owner_id=a.owner_id AND s.started_at_utc >= a.month_start
  AND s.started_at_utc < a.month_start + INTERVAL '1 month'
WHERE a.owner_id = :'owner_id'::uuid AND a.month_start = DATE '2027-01-01'
GROUP BY a.owner_id, a.month_start;
```

An absent, future or expired row denies new ENFORCED approvals. Use the normal PostgreSQL
`READ COMMITTED` approval transaction: replay first, then admit and issue the grant
before committing. A committed start counts once even after cancellation, failure
or grant cleanup. It occupies the account across products and month changes until
final outcome, revocation, deadline or grant expiry (one hour). An unlinked start
blocks for one hour. UTC midnight rolls daily totals; the next month needs a new
operator decision. These are local reservations, not provider invoices.

## Repository access in product chat (V075)

For an owner who grants ProdUS read-only repository access including AI
processing and saved findings, set `produs.review.repository-chat-skill`
on **both** receiver and native SOURCE to the same published topic ID
(for example `SK_TEAM_QUERY_LOAD`). Only enable this for the authorized
owner/product/repository/revision in the existing Engage installation.
One topic per installation; an absent setting preserves the legacy flow.
This is an execution policy change: deploy the new Studio and paired
services behind closed starts, verify the matching worker heartbeat,
adaptive profile, current GitHub link and Brain accounting mode first.
The new admission scope invalidates old chat cookies, not saved history.
Leave the direct review flow and its separate scope selection unchanged.

The owner sends a question, not a skill, consent token or grant. The
server binds a fresh read-only offer to that question and its idempotency
key. The manager may answer without invoking the worker. Each new message
admits one offer, so in ENFORCED mode the normal review-start and
reservation rules apply even if the manager does not use the offer.
Refresh, status, cancellation and clarification never issue new offers.
Access changes, unpublished topics, insufficient session time or an
unavailable worker block admission. Do not replay uncertain sends.

V075 needs receiver access to the new conversation binding column.
In TRACK_ONLY, grant the **receiver only** column-level INSERT on
`review_tracking_sessions(session_digest, scope_digest, expires_at, conversation_digest)`
plus the existing SELECT. No privileges on approval_ref, revoked, or
timestamps for inserts; no UPDATE, DELETE or table-wide INSERT. The
default and check constraint distinguish the new, single-request rows
from operator pins. Both receiver and SOURCE need SELECT on the added
digest column. No per-conversation operator insert is needed. Each
tracked message is recorded once, expires with its authenticated
session and remains individually revocable. Preserve old rows on
rollback; stop new work, settle it, then remove the paired setting
and new INSERT privilege before restoring legacy clients.

### Specialist selection for linked chat (adaptive.v2)

Instead of the single fixed skill, set `produs.review.repository-chat-catalog`
to the same ordered list of eligible published IDs on the receiver and
SOURCE worker. Do not set both properties. Enable only with matching
specialist guidance and a scoped catalog; the catalog is not a permission
to inspect other repositories. Direct review selection is unchanged.

The signed approval objective starts with `CHAT_CATALOG_V1` and includes
the JSON-quoted question as untrusted context (2,048 characters total).
The grant freezes the published files and their order. START returns the
IDs, names and descriptions as `skillCatalog` tuples in the signed overview,
not the files. The specialist chooses one to three distinct entries for
one topic by prefixing ADVANCE's existing instruction, for example
`SKILLS=SK_LIB_SQL_QUERIES,SK_LIB_PERFORMANCE; Trace the slow query.`
There is no separate MCP field. Unknown, duplicate, missing or malformed
choices are rejected. The worker strips the prefix and supplies only the
chosen files to Codex. FOLLOW_UP keeps that selection without a prefix.
The retained observation records the primary topic and ordered
`selectedSkills` metadata, not the whole offer.

Roll out behind closed starts. Verify both service scopes, published
metadata, assignment, and fresh session after switching. Allow in-flight
work to settle before reverting to fixed-skill configuration. Never
replay old offers or reinterpret a catalog grant as an older grant.

## Legacy TRACK_ONLY for private specialist chat (V072 and V073)

Default: off. This is for an explicitly authorized private specialist chat
exercise, not a free review. When matched, ProdUS removes worker spending and
output-token limits, skips token estimates and reserves no money. Tracked
starts do not check or consume the daily or monthly review-count limits.
Every start remains in the ledger, including failures. Only ordinary starts
with a null tracking session count toward ENFORCED limits, even after
switching back. A verified, unexpired tracking pin authorizes the scoped
exercise independently of the financial allowance window. Both modes share
the one-active-review check. Provider charges, provider limits, deadlines,
read-only scope, privacy checks and separate approval and send still apply.
A direct review never uses this exception. LoomAI needs its own matching policy.

1. Keep starts closed. Verify idle state, backup, migrations, rollback and the
   matching release. Apply V072 and V073 as migration owner. Only the operator may
   provision the tracking row or set `revoked=true`. Give the receiver and
   SOURCE worker SELECT on `review_tracking_sessions` and only the worker INSERT
   on `review_response_usage`. Check column-specific grants on the new
   `tracking_session` columns: the receiver inserts and reads both, the worker
   reads the grant. Neither runtime login may own, create, reset, or broaden
   an exception. Preserve existing role separation.
2. Enable `produs.review.track-only-chat` only on the paired receiver and
   adaptive.v2 SOURCE worker for this exercise. Verify the new matching
   admission scope and heartbeat. Use the consent-aware Studio build. This
   mode requires an operator pin for chat and rejects ordinary new chat
   messages; keep unrelated routes closed. Do not change the skill, grant
   lifetime, spending balances or prior usage.
3. After authenticated session creation, verify the owner, product, connection,
   commit, private GitHub identity, published skill and assignment. Verify
   TRACK_ONLY on the matching Brain before showing approval. Provision a single
   `review_tracking_sessions` row with the authorization reference, approved
   expiry in UTC epoch milliseconds, and these lowercase SHA-256 digests:
   `session_digest` hashes the canonical conversation UUID in UTF-8, no LF;
   `scope_digest` uses `ReviewTracking.scope` over the adaptive policy pin,
   owner, product, repository digest, skill area and published digest.
   Never provision from client-provided IDs or include raw credentials.
4. Check room for the full deadline. Only the approved owner can consent and
   send. The durable allowance start consumes the session once even on failure.
   No automatic fallback, manual replay or second attempt. Revoke the pin to
   block further provider dispatch; keep valid callbacks and cancellation
   available. Close starts, reconcile both ledgers and verify signed delivery
   before reverting the paired setting behind holds.

V073 preserves historic billing months; new tracked starts have no billing
month. Read them by UTC start time even when no allowance row exists:

```sql
SELECT date_trunc('month', started_at_utc) AS recorded_month, count(*) AS tracked
FROM review_allowance_starts
WHERE owner_id = :'owner_id'::uuid AND tracking_session IS NOT NULL
GROUP BY 1 ORDER BY 1;
```

Use this operator readback per job, separately from manager costs:

```sql
SELECT step, model, count(*) AS responses, sum(input_tokens) AS input_tokens,
       sum(output_tokens) AS output_tokens, sum(cached_tokens) AS cached_subset,
       sum(reasoning_tokens) AS reasoning_subset,
       sum(uncached_quarter_micros) / 4000000.0 AS estimated_uncached_usd
FROM review_response_usage WHERE job_id = :'job_id' GROUP BY step, model ORDER BY step;
```

These are provider-reported tokens, including incomplete responses with
valid usage. Cached input and reasoning output are subsets, not additions.
Missing usage is unknown, never evidence of zero spend. The uncached estimate
uses the existing worker rates; a completed provider response is not proof
of validated findings, a completed review or an acknowledged manager result.
