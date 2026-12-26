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
SELECT a.*, count(s.request_id) AS starts, coalesce(sum(s.worker_micros), 0) AS micros,
       count(s.request_id) FILTER (WHERE s.started_at_utc::date =
           (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date) AS starts_today,
       coalesce(sum(s.worker_micros) FILTER (WHERE s.started_at_utc::date =
           (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date), 0) AS micros_today
FROM review_allowances a LEFT JOIN review_allowance_starts s USING (owner_id, month_start)
WHERE a.owner_id = :'owner_id'::uuid AND a.month_start = DATE '2027-01-01'
GROUP BY a.owner_id, a.month_start;
```

An absent, future or expired row denies new approvals. Use the normal PostgreSQL
`READ COMMITTED` approval transaction: replay first, then admit and issue the grant
before committing. A committed start counts once even after cancellation, failure
or grant cleanup. It occupies the account across products and month changes until
final outcome, revocation, deadline or grant expiry (one hour). An unlinked start
blocks for one hour. UTC midnight rolls daily totals; the next month needs a new
operator decision. These are local reservations, not provider invoices.
