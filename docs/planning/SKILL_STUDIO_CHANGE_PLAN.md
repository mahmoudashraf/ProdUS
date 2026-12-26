# Skill Studio: one Markdown file to a product review

**Decision:** deliver publishing, administration, owner selection and worker execution together.
An ordinary new review is data, not a new permission, deployment, LoomAI task or executable.
The first rollout installs this capability. Later publishes require only SKILL.md.

## Journeys

1. An administrator opens Administration > Skill Studio, imports one UTF-8 SKILL.md
   or uses the editor. Validate checks the file and shows the owner card. Test preview
   assembles the real worker prompt for a placeholder repository without reading code,
   reserving budget or calling a model. This checks delivery, not the quality of findings.
2. Save draft to return later, or publish the validated file directly. Drafts never replace
   the current publication. Edits and disable require the last seen record token;
   stale editors reload instead of overwriting. Disable removes the offer for new approvals,
   retains the file, and allows explicit republishing. Admin actions record actor and time.
3. The owner selects an authorized connected repository under Technical reviews.
   Refresh options to see published checks. Search, choose a single skill, or mix it with
   existing checks in the ordered custom selection. Packages are shortcuts, never consent.
   The quote includes orientation plus each chosen check. At most six, possibly fewer
   depending on budget. No defaults or package membership change on publication.
4. LoomAI manages one job with one Codex thread for this checkout. Owner sees progress,
   findings, suggested improvements, proof and retained receipts. Existing planning, service
   assignment and eligible public-commit rechecks remain available. A service is a suggestion,
   not an assignment. A changed method is a new approval, not a silent rerun.

## Single source

One current database record per ID contains the editable file and its last published bytes.
No version numbers, separate metadata forms, file watcher, object store, cache invalidation,
repository-side discovery, skill bundles or external downloads. No version picker or release
history to manage. On first receiver startup, import the 26 digest-checked built-in methods
as editable LIB_ files. Existing rows, including disabled or edited ones, are never replaced.
Only Studio publications are offered for connected approvals. The packaged files seed
the library, never authorize a grant. A disabled Studio offers no fallback. Packages
resolve to published Studio IDs only. Disable hides every affected package. Historical
verification may select the corresponding migrated topic, never an unrelated one.
Documented safeguards remain an inventory only. Existing EVIDENCE and TASK flows do not migrate.

Example SKILL.md:

```markdown
---
id: CACHE_POLICY
name: Cache efficiency
category: Performance
description: Find repeated reads that could safely reuse results.
service: Application performance
---
## Objective
Reduce avoidable work on frequently visited screens.

## Instructions
Trace a read through its callers. Identify repeated loads for the same inputs.
Account for freshness, invalidation and user boundaries. Do not claim measured savings.

## Findings
Cite the file and line, describe impact, suggest a specific change and explain how to verify it.
```

Use flat, single-line, unquoted fields. ID: 2-28 uppercase ASCII letters and separating
underscores. Body requires the three nonempty sections above. 8 KiB file ceiling after LF
normalization. No version, tools, scripting or access settings. Metadata is plain text;
instructions are reviewed by trusted admins and are never rendered as HTML. Validation
cannot establish prompt quality. A new tool, browser, provider, output contract, permission,
or different pricing policy still needs a reviewed engineering change.

## Implementation sequence and boundaries

1. Apply V057 and V058. Add the catalog, per-grant specialist and release pins, an
   optional selection snapshot and a worker compatibility
   heartbeat. Preserve old grants, prices, scopes, approvals and receipts. Admin-only
   /api/admin/review-skills handles list, validate, test, draft, publish and disable.
   Server parses the exact bytes again at publish; concurrent writes are conditional.
2. Enable produs.review.skill-studio-enabled on both the connected SOURCE worker and
   receiver once. Only advertise to owners when the active worker advertises the same
   capability on its current heartbeat and both agree on the source policy and turn budget.
   Never grant this to EVIDENCE, legacy exports, tasks, or an unpinned receiver.
3. /api/scanner/reviews options returns metadata and SHA-256 for published skills,
   not instructions. Approval includes approvedSkillDigests for exactly the chosen Studio
   checks. Lock publication rows in deterministic order; reject stale and disabled files
   before charging. Retries use the saved request and cannot book twice. Grant snapshotRef
   binds the exact file content, ordered topics, policy, owner, product and connected commit.
   Snapshot copies are execution evidence, not editable versions. They follow grant retention.
4. Use the published EXTERNAL specialist selected by the server for this connection.
   Start with specialistId, reviewGrantRef, snapshotRef and objective only. The signed
   /authorize v2 callback verifies the specialist, application and binding against
   the grant. ProdUS binds release, binding revision, owner, expiry, SOURCE or EVIDENCE
   mode, resource and consent to the snapshot. Recheck before effects, resume and
   delivery. A saved-evidence approval cannot open a checkout. The manager receives the
   approved sequence, remaining topics and evidence through existing commands. No task
   schema changes, additional tools, or LoomAI registration on publish. Worker validates
   snapshots on resume, injects only that turn's Markdown, enforces normal finding bounds
   and stores SK_ID:studio-id:1:sha256 in deliveredMethods (1 is the receipt format).
   Completion requires matching receipts in order. Keep historical display metadata.
   For new connected grants, method_digest in storage is SHA-256 of skill_snapshot
   (ordered, normalized Markdown files serialized as a JSON array). The owner report
   exposes selectionDigest. Neither this digest nor the Markdown travels in /authorize.
   Recheck the snapshot, skill order, owner, commit, budget and CLI job identity on resume.
5. Publish UI, admin navigation, owner selection/confirmation, progress, reports and
   follow-up together. Owner inputs never provide a body or introduce an unapproved check.

## Coordinated breaking release (010.88, deployed on demos with starts held)

1. Platform-FW-Main owns Platform, Console and Runtime. ProdUS owns the receiver, owner UI
   and workers. Check the exact builds and rehearse the two-way signed authorization
   exchange, including negative cases, before scheduling a single maintenance window.
2. Close new starts and assisted calls. Drain jobs, deliveries and reservations; wait for
   unexpired grants to close. Back up database, prior releases, client pins, worker policy
   and counters. Do not silently reauthorize a historical grant.
3. Publish and verify the matched external-specialist Brain, Runtime and worker binding.
   Remove all WORKER_PHASE selections. Keep the five managed tasks, MCP command mappings,
   signed callbacks, owner boundaries, and model and spending limits. Read back the real
   released configuration version, task hash and workflow; never install fixture pins.
4. For isolated staging use the [staging setup](../../ops/native-stage/README.md).
   For the approved in-place demo test, use the existing deployment and its own
   database, not the staging installer or a second Brain. Preserve report history,
   apply V058 and V059 through normal migrations and grant chat tables only to the
   receiver. Pin the specialist, release, connection and binding revision on both
   sides. Each enabled mode must advertise a matching fresh heartbeat.
5. Before general admission verify missing/wrong specialist rejection, old-client
   rejection, one Studio publication, ordered execution and receipts after reopen, and
   a separate evidence-only authorization. A new skill must not require a Brain release.
   Only use approved test data and an active allowance for real runs. If any check fails,
   keep admission closed and reconcile work before a coordinated correction or
   rollback. Roll back components, binding, scope and client pins as a matched set.
   Preserve all spending and audit history.

## Qualification and operations

- Test malformed and duplicate fields, unsupported directives, oversize and reserved IDs,
  role denial, stale edits, publish with no restart, edit while approved, disable, stale
  approval, request replay, tampered snapshots, method receipt mismatches, old grant rejection,
  mixed and single checks. Check desktop and narrow-screen layouts.
- On a new installation, grant the source worker UPDATE on review_pilot_budget.studio_seen_at
  alongside its existing heartbeat columns. Verify quotas, admin access and owner consent.
  Test with a harmless review on an authorized fixture. Compare the chosen file's digest,
  command order, one thread, cited findings and persisted receipts after reopening.
  Local simulated transport and prompt preview do not qualify live model behavior.
- Monitor failed validations, stale approvals, rejected receipts and worker health.
  Disable a bad offer immediately. Cancel affected running jobs separately if necessary.
  Disabling Studio stops connected approvals; it is not a rollback mechanism.

## Specialist qualification (010.88)

- Platform-FW-Main paired the signed authorization exchange for both operation
  modes using the published test fixture and ProdUS receiver. It denied a different
  specialist and mixed fields. Fixture: repository-review, binding reviews revision 1,
  subject app:review, grant grant and snapshot snapshot. None are staging credentials.
- The release and binding revision are local configuration, not new claims or callback
  fields. Each approval stores specialist_id, specialist_release_id and binding_revision.
  The snapshot also covers the approved connection, deployment, customer, tenant,
  subject, owner, expiry, mode and evidence. The Runtime independently pins the release
  at admission. Neither side can infer the other side's release from callback v2:
  independent operator readback of both is mandatory.
- Local paired check: b4a449259 against eb75c59 accepted a tool-free adviser and
  repository-review with the same five managed tasks. Replacing the question,
  release, idempotency key or specialist approval was denied. Desktop and mobile
  approval checks used a real widget with a simulated adapter, not a live model.

### Demo results (2026-12-26 UTC)

- The approved shared Framework 0.8.82 release replaced 0.8.75 on the existing
  deployment. ProdUS 3c29980, both workers and the private chat installation
  matched rel-bf8abddf / ver-762c4ee2, binding revision 2. The five managed
  tasks were unchanged. The first release had incorrectly assigned zero capacity
  for delegation. The corrected manager still has no local write tools.
- **Internal passed.** The signed-in owner's adviser answered how to measure
  team-list scaling. The manager reviewed the result and an authenticated reread
  matched. No repository grant or worker job. One run viewed at both widths.
- **External stopped before checkout.** The owner selected Team query load on
  public ProdUS 7795546 and approved the ordered two-turn review. The signed
  authorization succeeded. The launch configuration allowed only the proposal
  action, not the four external commands. No START receipt, worker job, Codex
  session, finding or worker reservation. The previous archived two-step report
  was still readable and is not evidence of this run.
- Platform-FW-Main released the action correction in Platform 1.0.0. The existing
  deployment on rel-87b74a03 / ver-762c4ee2 uses Runtime 0.8.82 and exactly
  start, status, steer, cancel and worker_record_proposal for external review.
  No local tools on the adviser or manager. The assignment, release and both
  worker heartbeats matched. Earlier grants and usage were not reset.
- **Internal passed again.** At 02:04 UTC, the fresh owner message received a
  manager-reviewed answer about page rendering and backend cost. The same saved
  answer was read back on the authenticated session. No external access.
- **External reached Codex but not the skill.** A fresh approval of the same
  selection led to one START and one real OVERVIEW. It included one approved
  repository reference. The manager asked for findings before the skill turn.
  No STEER was sent. The worker stopped, both events were acknowledged, and the
  parent expired at 02:11 UTC. This is incomplete, not a clean result.
- For focused, connected repository reviews, the signed decision now distinguishes
  ORIENTATION from skill coverage. It carries the approved remaining topics first,
  findingsExpected=false, completedTopics=[], nextOperation=STEER and the original
  observation references. These describe state, not permission. Never infer a
  finding, issue a local steer or widen the grant. No changes to verification,
  saved evidence, the CLI transcript, the signed envelope or task configuration.
  Only a fresh approval and separate explicit send may start another review.
  Never reuse uncertain or expired grants or erase a charged attempt.
- **External passed on the corrected repository worker.** [Build b018f5c](https://github.com/mahmoudashraf/ProdUS/actions/runs/51882552614)
  passed all four CI jobs. The demo switched only the Git-enabled worker;
  receiver, evidence worker, Studio, release, scopes and skill stayed unchanged.
  The signed-in owner approved public ProdUS 7795546 and Team query load again,
  then sent one message at 02:24:48 UTC. One job, one Codex thread, one START
  and one STEER produced two acknowledged observations including completion.
  The approved Markdown, frozen snapshot and delivered method digest matched.
  The manager reviewed and completed the answer at 02:27:20. The authenticated
  reread and persisted answer matched. Desktop and mobile displayed the same
  result. Allow about a minute for the observed decision delay in this run;
  no user input or second send was needed.
- Both cited calls were checked against CommerceController.java at that commit:
  proposals (84) and support requests (362) load records per active membership.
  Batch visible team IDs, preserve ordering and deduplication, and test query
  counts with one and several teams. These are source findings in chat, not
  measurements, applied fixes or automatically accepted workspace assignments.
- At 02:27 UTC the test entry points were closed again. Signed callbacks were
  retained. No pending worker call, command or delivery. No general rollout
  or qualification of other skills is implied by this one approved example.

### Owner checks after joint readiness

1. Read back the actual Console installation, assignment, origin, required scopes,
   version, task hash, worker identity and binding revision. Pin those values on
   the receiver. Confirm the invite-only build, widget digest, matching worker
   heartbeats, test owner, remaining spend and time limits. Keep direct starts
   closed during chat qualification. Never use credentials or grants in a URL.
2. From the signed-in owner's /engage page, ask the internal adviser for a query
   performance measurement plan. Confirm INTERNAL execution, no repository grant
   or worker start and a completed, manager-reviewed answer.
3. Ask about database work when listing records across teams. Open the approval
   in the same login. Confirm the exact public ProdUS commit, Team query load
   digest and order, and the two-turn reservation ($0.60 excluding manager cost).
   Approval alone must not start work. Send once. Do not repeat via direct review.
4. Confirm one EXTERNAL assignment, one checkout and one Codex session for the
   overview and selected skill. Check citations against the exact commit, the
   suggested change and verification steps, ordered receipts, delivery and final
   manager review. Check both widths without another send. Record actual spend
   separately from reservations. If unresolved, reconcile before any new start.

## Historical checks (superseded, not specialist qualification)

- The paired Runtime and ProdUS authorization exchange passed for both capabilities
  with simulated grants. Changing capability on resume was denied. The five managed
  task exchanges passed separately. This is not a test of live permissions.
- Local browser and backend checks covered publishing, selection, a disabled catalog,
  stale approvals, and receipt validation. The CLI checks used a local repository,
  a simulated manager and a test model provider. No hosted inference was requested.
- Rehearsed the scope change in a disposable PostgreSQL 16 database. A duplicate
  transition and reversal with pending work were refused. A drained reversal passed
  and the guard still rejected a decrease in recorded spending.
- Still required for the new specialist: real delivery and an independent
  comparison of approval, receipt order and selectionDigest on reopen.
  A successful check of the previous six-method deployment is not evidence for this one.

## Earlier Studio qualification

- With the owner page open, an admin imported one SKILL.md, validated, previewed and
  published it. Refresh made it selectable alongside Reliability. Disabling removed it
  from new selections without a restart. SkillStudioBrowserTest passed at 1280, 390
  and 320 px using the application components and Spring endpoints in a test shell.
- ReviewIntegrationTest.studioMixedCli published CACHE_POLICY after the first heartbeat.
  The real Codex CLI used one thread for orientation, Cache efficiency and Performance
  on a local Git fixture. Only the intended turn received the new instructions.
  Ordered receipts survived reopening. Manager decisions, external checkout and
  provider responses were simulated. Set PRODUS_TEST_CODEX_BIN to repeat this case.
- PostgreSQL 16 migrations, review regressions and the development editor passed.
  The default dev library is in memory and requires a compatible worker to offer reviews.
- Extending LoomAI verified the unchanged manager contract offline (d3a6f76b4):
  38 runtime checks and 66 Node checks covering mixed and Studio-only selections.
  A hosted run with real responses is still a first-rollout check.
