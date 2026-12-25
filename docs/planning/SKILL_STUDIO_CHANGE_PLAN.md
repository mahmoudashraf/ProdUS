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

1. Apply V057. Add the catalog, an optional per-grant snapshot and a worker compatibility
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
4. Use External Worker Capabilities. The signed /authorize request supplies the Brain's
   workerCapabilities. ProdUS selects workerCapability from the stored grant only:
   REPOSITORY_REVIEW for source or SAVED_EVIDENCE_REVIEW for saved evidence. Reject
   unsigned, empty, duplicate, malformed, legacy or mismatched grants. Neither the owner
   request nor a model can change capability. The manager receives the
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

## Coordinated breaking release

1. Platform-FW-Main owns Platform, Console and Runtime. ProdUS owns the receiver, owner UI
   and workers. Check the exact builds and rehearse the two-way signed authorization
   exchange, including negative cases, before scheduling a single maintenance window.
2. Close new starts and assisted calls. Drain jobs, deliveries and reservations; wait for
   unexpired grants to close. Back up database, prior releases, client pins, worker policy
   and counters. Do not silently reauthorize a historical grant.
3. Publish and verify the matched capability-enabled Brain, Runtime and worker binding.
   Remove all WORKER_PHASE selections. Keep the five managed tasks, MCP command mappings,
   signed callbacks, owner boundaries, and model and spending limits. Read back the real
   released configuration version, task hash and workflow; never install fixture pins.
4. With old workers stopped, deploy matching ProdUS components. Remove the repository
   method digest setting. Transition the source_scope_hash once under operator control
   using the verified prior value, pilot and binding, with no ledger reset or new grants.
   Use ops/demos/worker-capabilities.sql only for the exact demos configuration.
   The new scope binds pilot policy, studio-only:REPOSITORY_REVIEW and the turn budget.
   Do not overwrite the evidence scope. Check fresh source, Studio and evidence heartbeats.
5. Before general admission verify missing/wrong capability rejection, old-client
   rejection, one Studio publication, ordered execution and receipts after reopen, and
   a separate evidence-only authorization. A new skill must not require a Brain release.
   Only use approved test data and an active allowance for real runs. If any check fails,
   keep admission closed, reconcile work and restore the previous components, binding,
   scope and client pins as a matched set. Preserve all spending and audit history.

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

## Capability release qualification (local only)

- The paired Runtime and ProdUS authorization exchange passed for both capabilities
  with simulated grants. Changing capability on resume was denied. The five managed
  task exchanges passed separately. This is not a test of live permissions.
- Local browser and backend checks covered publishing, selection, a disabled catalog,
  stale approvals, and receipt validation. The CLI checks used a local repository,
  a simulated manager and a test model provider. No hosted inference was requested.
- Rehearsed the scope change in a disposable PostgreSQL 16 database. A duplicate
  transition and reversal with pending work were refused. A drained reversal passed
  and the guard still rejected a decrease in recorded spending.
- Still required: the joint release above, real authorization and delivery, and an
  independent comparison of approval, receipt order and selectionDigest on reopen.
  A successful check of the previous six-method deployment is not evidence for this one.

## Earlier Studio qualification (before the capability change)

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
