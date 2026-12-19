# Codex review of a saved security finding

## What the owner gets

Product > Scanners > Open reviews > choose a completed scan and select the
finding. Approving the updated form permits a normalized security category in
addition to the existing redacted metadata. Select a single item to choose
which one gets the detailed check. With a larger selection the manager chooses
one item after the initial prioritization.

The first pass prioritizes the existing signals. If the chosen detail has a
supported category and the owner approved it, the second pass uses the
security reporting profile. It returns a limitation, conditional fix and
verification step, tied to the selected evidence reference. The UI displays
these as advice and the manager receives the same details. A missing response
or missing profile fails the step, never silently substitutes advice.
No issue is opened, closed, rescanned or changed. The archived report retains
the manager's final summary and proposals, not the transient CLI transcript.

The approval is part of the snapshot identity. An old request, unknown
category or file-size finding follows the original evidence path. A category
change invalidates the approved snapshot. The API does not use the finding
title, description, raw rule text or a source excerpt in this prompt.
Only allowlisted categories in SecurityDetail are eligible.

## Worker contract

- Pinned upstream: [Loom AI Labs, v0.1.0](https://github.com/Loom-AI-Labs/Security-Risk-Scanner/tree/bdcbfdfb3a80b733e07b2d6db4b84105ebd5a653/skills/security-risk-review).
  The worker ships a modified reporting-only SKILL.md, the upstream reporting
  reference, LICENSE and NOTICE. It is intentionally not the full plugin.
  No marketplace downloads, discovery scripts, repository tools, or hooks.
  Check license, content and digests in ReviewSkill when updating.
- Every fresh Codex home gets the profile. Resumes verify the installed
  files; drain all jobs before changing releases. Evidence details use a
  short-lived Codex app-server over private stdio. The worker checks the
  enabled skill's name and path, requests it explicitly and requires the
  expected turn, exact answer and successful completion. The relay forwards
  only the pinned instructions, calibration guidance and approved metadata.
  No shared daemon, published listener, source mount or personal login.
- Existing repository and file checks still resume Codex CLI conversations
  for performance and reliability only. They do not run security reviews.
  The evidence worker has the same verified CLI, without Git. Do not attach
  the source volume or a Git credential to it.
- Same two calls for a findings review, 50,000 worker micros reserved. A
  manager start and its usage are separate. Do not expand or reset existing
  allowances. See [allowances](../REVIEW_ALLOWANCE.md).

## Release checks, 2026-12-19

Candidate e6202a394ac2521c449dffb126a3e5793287416c includes the demo base
2bea91d. [Release workflow](https://github.com/mahmoudashraf/ProdUS/actions/runs/50481927032).
100 local backend tests with the CLI enabled, 29 frontend tests and type
checking passed. CI built Studio and verified the packaged CLI in isolation.
All three pinned worker images passed two fresh jobs each on the demo host
with network disabled, a disposable session directory and simulated model
replies. The probe is a separate test artifact, not in the shipped app.
Those checks used no paid model calls.

## Demo result, 2026-12-19

The [demo](https://produs.demos.loomai.pro/login) served the API, Studio,
saved-finding worker and repository worker at e6202a3. Both workers reported
fresh heartbeats. Neither published a port. The signed-out reviews and
repository endpoints returned 401.

One isolated owner approved one synthetic, redacted dependency finding via
the browser. The worker received real inventory and detail responses (213/19
and 690/70 input/output tokens). The signed events reached LoomAI, which
returned a proposal and a completed final covering the one selected item
with zero gaps. A fresh sign-in retrieved the same advice on desktop and
mobile. The original finding remained open with its timestamps unchanged.
There were no pending deliveries or manager holds.

The advice identified the missing dependency version. Confirming whether
the installed version is affected must come before an update and regression
check. The worker only saw category and metadata: its suggestion was generic,
not a package-specific patch or evidence of a fix. The manager summary still
includes a technical reference; the named finding appears under it.

Separate approval produs-0875-synthetic-evidence-20261219: one manager
start (19 to 20), 26,324 tokens, $0.02213925 manager cost. Cumulative
manager charges: $0.494676750 of the unchanged $1 ceiling. The worker
reserved $0.05 (two $0.025 steps), not an invoice. Prior reservations
were preserved. Both the one-start allowance and the shared start count
are exhausted. No additional calls authorized.

This result does not qualify repository reviews. On the prior release
the separate repository test stopped before file reads because the initial
response shape was not accepted. It was cancelled. No source retest was
performed on this release.

## Serving rollout

1. Coordinate with the active demo release. Hold new starts and require
   no active grants, reserved calls, pending events or outstanding manager
   deliveries. Never change a running job's approved commit or image.
2. Pin the API, Studio, evidence and repository worker digests from one
   successful workflow. Keep a rollback copy of the existing composition.
   Preserve the database, budget, secrets, identity and network settings.
   Confirm writable private session storage for UID 10001 and no worker
   ports. Only the repository role requires Git.
3. Confirm running image revisions, API readiness, both fresh heartbeats,
   anonymous access rejection and the updated Studio bundle. Restore the
   previous four images together on failure. Do not reset prior usage.
4. A separately funded live check requires an authorized owner and a
   classified, linked security finding. Do not relabel maintainability
   findings to simulate this. Verify approval, persisted priorities, the
   one scoped detail, suggested fix, limitations, verification and manager
   completion after reload. Confirm that the original finding is unchanged
   and that the job and pending deliveries close. Distinguish partial results
   from completion. No automatic retries on an unconfirmed provider call.
