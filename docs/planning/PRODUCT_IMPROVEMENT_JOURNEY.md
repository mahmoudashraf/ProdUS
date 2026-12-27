# Product improvement journey: ProdUS implementation

Baseline: specialist release 3c29980 with SOURCE worker b018f5c. Local work
only. No edits to Platform, Runtime or the Brain. Existing worker receipts,
review reports, scanner results, manual paths and proof history must survive.

## Shared development checkout

All ProdUS work, including the overview, experts/teams and review worker,
uses one working tree on `main`. Before editing, all sessions check
`git rev-parse --show-toplevel --abbrev-ref HEAD` and `git rev-parse HEAD`.
The same commit in a second checkout does not include uncommitted changes.
Coordinate migration numbers, overlapping edits, builds and commits here.
Do not create feature or release branches. Release tested images from
the exact commit on `origin/main`; publishing images does not deploy them.

## Owner journey and delivery order

1. **Review and return.** Start an approved repository review from Reviews
   or specialist chat. Store validated, cited skill observations as they arrive,
   even if the browser closes. Keep checkout, chat text, credentials, raw code
   and manager instructions out of product storage. Do not import historical
   reports or turn controls inventory / fix verdicts into new issues.
2. **Understand.** One product Findings list should show the source, skill,
   impact, location, confidence, recommendation and suggested proof. Group
   exact repeats, never similar titles. Keep unconfirmed worker observations
   distinct from completed reports, owner acceptance and verification.
3. **Act.** Suggest a real catalog service using the review recommendation.
   Show the exact product, workspace, service, task and proof. Let the owner
   edit them, preview side effects and assign once. Preserve DIY, expert help,
   AI planning, triage and manual selection. Use the existing owner journal,
   package modules, assignments and milestones, not a second task list.
4. **Check the fix.** From the same finding reach the workspace, lead and
   verification. Keep before/after evidence. A reviewed newer revision or
   explicit manual evidence can resolve work; a missing result cannot.
5. **Qualify locally.** Exercise receipt loss, duplicate delivery, revoked
   access, owner/product isolation, cleanup, stale selection, repeat submit,
   changed service, verification and reopening. Exercise desktop and mobile
   with local PostgreSQL, controlled AI input and the real application APIs.

## Integration boundary

Use the existing fixed skill sequence and manager API. The receiver owns
product records. The worker can append only a verified observation handoff
in its existing transaction. Expiring execution permission must never be used
to execute or fetch new work. Product ownership and repository authorization
must still be current. A later revision of the same connection is a new
checkout, not permission to merge different commits.

Direct final delivery and specialist chat are different. A chat answer is
not a signed decision on individual findings. Retain worker suggestions
without asserting that the manager accepted them. An explicit owner action
can use a saved suggestion; no automatic assignment from model text.

After V11: coordinate the typed investigation and outcome contracts in
LOOMAI_ADAPTIVE_REVIEW_AND_FINDINGS_CHANGE_REQUEST.md with Platform-FW-Main.
Those include same-session follow-ups, withdrawal, durable manager settlement
and trusted one-time acceptance in chat. Do not emulate them by parsing prose.
Before any hosted rollout verify receiver/worker schema and grants, approvals,
live routing and a reversible deployment. No new model starts for local tests.

## Local implementation and limits

- The approval screen discloses retention for new connected, non-verification
  SOURCE reviews. Older clients and older reports keep their prior behavior.
  The worker does not assign work or assert a manager decision. Receipt
  validation, retention and access checks are in ProdUS.
- Saved skill observations appear while the review is running. Assignment
  requires a complete review. For chat the existing adapter must observe the
  reviewed parent finish; closing the browser cannot lose the observation,
  but can leave its status pending until an authorized read or expiry. A
  missing finish, missing step or invalid receipt cannot unlock assignment.
- Exact repeat identity includes authority, owner, product, repository and
  visibility, commit, skill pin, citation and finding fields. It ignores the
  run ID and transient file number. No fuzzy matching across commits. Each
  report keeps its own receipt. A disconnected or unauthorized repository
  cannot be used to start new work from those observations.
- The service suggestion uses the model's label, then the approved skill
  label, then a known topic mapping. Ambiguous matches require a choice.
  The owner can edit the fix and proof, select an existing workspace or
  create one. Submit commits the finding and assignment together. Service
  or destination drift requires reloading. A repeated command returns the
  original receipt. Work is not marked fixed by assignment or by an AI reply.
- Existing review size, timing and consent limits are unchanged. Manual
  proof is labelled separately from a checked code revision.

## Product overview and expert handoff

- The product home ranks saved findings without calling a model. The owner
  can ask LoomAI to prioritize up to three current, cited suggestions.
  The confirmation names the shortlist and the fields shared with the
  existing journey-next task. Product, owner, scope, release and task
  configuration bind the snapshot. A changed snapshot invalidates advice.
  A response must select one of those findings and an offered action.
  The recommendation is advisory: no new review, assignment or acceptance.
- An owner can inspect the reason and proof, use their team, or compare
  help. The preview and editable service brief use the same eligibility
  service. An empty pool is an empty result, not a suggested provider.
  Requesting a quote does not grant repository access or assign work.
- V061 provides talent requests. V062 adds an optional service link for a
  saved finding. On agreement, check the current finding and provider and
  commit the assignment, workspace, service lead and verification record
  together. Ordinary briefs still work without a finding. Delivery acceptance
  is not proof. Count each finding once, and require all its current checks.
- The local browser scenario uses a controlled LoomAI response and seeded
  profiles with the real matching, quote, assignment and evidence APIs.
  No live provider, LinkedIn session or adaptive review is required.

## Local verification

- ReviewIntegrationTest exercises direct delivery and chat completion using
  controlled responses, duplicate consumption, a changed receipt digest,
  access revocation and retention after cleanup. JourneyTest and
  JourneyFixChecksTest cover assignment and proof boundaries.
- ReviewFlowBrowserTest runs the real API and React UI with local PostgreSQL.
  The finding-delivery script starts from a saved chat suggestion without an
  active worker or existing plan, assigns it to Query optimization in a new
  workspace, reloads, verifies with manual evidence on a later commit and
  reopens the result. It also checks layouts down to 320px. The companion
  desktop and mobile journeys cover existing reports, triage, advice, work
  and service links. These are controlled fixtures, not hosted AI results.
- Hosted routing, the pinned Linux Codex binary and a paired Platform
  exchange are separate release checks. Selection remains at most six skills.
  The paired adaptive.v2 profile permits 12 distinct findings across a review.
  One optional follow-up can recheck zero to two existing refs and add new
  findings from the same topic and session. The earlier adaptive.v1 contract
  remains unchanged for already-pinned deployments.

## Rollout checklist (not executed)

1. Gate new work and drain outstanding reviews. Preserve history, previous
   images and permissions. Apply V060 through the receiver's migration role.
2. Confirm the receiver can manage the three new tables. The SOURCE worker
   needs INSERT on review_finding_handoff, not product write authority.
   Verify it before enabling the new worker: the handoff and observation are
   in the same transaction. Keep the evidence worker unchanged.
3. Match the receiver, SOURCE worker and owner UI. Exercise normal consent
   on one direct and one chat review, then check required receipts, one
   assignment, re-entry and newer-commit verification from both layouts.
4. If the flow fails, close new starts, reconcile open reviews and handoffs,
   restore matched application images, retain the additive tables and
   journal. Do not replay paid starts, reset counters or invent approvals.
