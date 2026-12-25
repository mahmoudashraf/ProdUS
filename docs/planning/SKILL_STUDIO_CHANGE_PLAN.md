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
Only Studio publications are offered for new connected approvals when enabled; the legacy
resources remain for prior approvals, reports and the deployment handshake. New packages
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
   capability on its current heartbeat and a deployed method map is present.
   Never grant this to EVIDENCE, legacy exports, tasks, or an unpinned receiver.
3. /api/scanner/reviews options returns metadata and SHA-256 for published skills,
   not instructions. Approval includes approvedSkillDigests for exactly the chosen Studio
   checks. Lock publication rows in deterministic order; reject stale and disabled files
   before charging. Retries use the saved request and cannot book twice. Grant snapshotRef
   binds the exact file content, ordered topics, policy, owner, product and connected commit.
   Snapshot copies are execution evidence, not editable versions. They follow grant retention.
4. Maintain the registered deployment digest in workerMethodMapDigest and methodDigest.
   It attests only the built-ins. Dynamic topics use SK_ + ID. The independent approval,
   not that deployment digest or model prose, authorizes them. The manager receives the
   approved sequence, remaining topics and evidence through existing commands. No task
   schema changes, additional tools, or LoomAI registration on publish. Worker validates
   snapshots on resume, injects only that turn's Markdown, enforces normal finding bounds
   and stores SK_ID:studio-id:1:sha256 in deliveredMethods (1 is the receipt format).
   Completion requires matching receipts in order. Keep historical display metadata.
5. Publish UI, admin navigation, owner selection/confirmation, progress, reports and
   follow-up together. Owner inputs never provide a body or introduce an unapproved check.

## Qualification and operations

- Test malformed and duplicate fields, unsupported directives, oversize and reserved IDs,
  role denial, stale edits, publish with no restart, edit while approved, disable, stale
  approval, request replay, tampered snapshots, method receipt mismatches, legacy jobs,
  mixed and single checks. Check desktop and narrow-screen layouts.
- Before rollout: back up the database, drain old receivers/workers, migrate once, grant
  the source worker UPDATE on review_pilot_budget.studio_seen_at only, deploy
  compatible components, verify heartbeats, pins, quotas, admin access and owner consent.
  Test with a harmless review on an authorized fixture. Compare the chosen file's digest,
  command order, one thread, cited findings and persisted receipts after reopening.
  Local simulated transport and prompt preview do not qualify live model behavior.
- Monitor failed validations, stale approvals, rejected receipts and worker health.
  Disable a bad offer immediately. Cancel affected running jobs separately if necessary.
  To roll back: close admission, drain/reconcile, retain compatible readers for Studio
  history, disable the opt-in on both sides. Do not roll back usage or delete history;
  older binaries cannot read SK_ grants. No shared deployment change in local qualification.

## Local qualification record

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
