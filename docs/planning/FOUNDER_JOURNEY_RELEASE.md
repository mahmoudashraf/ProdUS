# Founder journey: demo release notes

Status: local release candidate, 2026-12-22. Not a record of a live deployment.

## What a founder should be able to do

1. Choose an idea or an existing product. The destination survives sign-in. Returning Home or browsing products must not edit the saved draft.
2. State a decision privately, ask for an estimate or continue alone. Preview what a specialist would receive before sending. A quote is not a purchase.
3. Test demand against a target, record unassisted completion and estimate support time and cost. Keep sample size, evidence, currency and limits visible. A demand signal is not permission to launch.
4. Compare the saved goal and customer evidence with product checks. A missing or partial check is not a passing check. Known blockers remain visible. A report is a dated snapshot, never an automatic recheck.
5. Open an assigned workspace to see its own findings, work, people and proof. Failed sections get a retry, not an invented empty state. A product report cannot stand in for a workspace report.
6. Record a launch or limited pilot decision, who will respond, and when to revisit it. Compare actual pilot results with the forecast.

LoomAI remains optional: choose a next step, design a test, interpret results or plan work from accepted findings. Show the goal and selected evidence before sending. Show draft, failure, stale or opted-out states distinctly. Do not retry automatically. Use existing journey assistance; no new model, access grant or budget change.

## Release order for the demos operator

- Target only https://produs.demos.loomai.pro. Pushes to `main` run verification and package images tagged by commit. On release approval, review the diff against the then-current demo revision and deploy only the tested image digests for the selected `main` commit. Do not create a separate release branch or parallel staging environment.
- Record the running image digests, routing configuration and rollback point. Confirm backups, no conflicting release, quiet services and unchanged worker and AI allowances. Verify the built revision and image pins. No database migration for this change.
- Deploy the API receiver first. Verify owner, participant, two unrelated teams, removed member and unrelated account access with isolated records. Opening discussion must not create or synchronize messages. The old receiver can write on GET.
- Apply only the reviewed entries in `ops/demos/owner-gateway-routes.json` as additions to existing demo routes. It is a contract, not an applied configuration. Match exact methods, paths and UUIDs. The two query-scoped reads require one workspaceId UUID only. Keep upstream identity and server-side authorization. No wildcard permissions. Validate 12 reads and 3 explicit writes; do not send messages or generate snapshots for real customers.
- Deploy the studio built with NEXT_PUBLIC_OWNER_DEMO=true and NEXT_PUBLIC_INVITE_ONLY=true. Keep existing sign-in and provider settings. Do not enable public signup without approved HTTPS terms and privacy URLs. The demo supports manual creation, repository signal refresh and journey assistance; do not imply profile edits, fresh opportunity/brief analysis, public link creation or evidence uploads are enabled.
- Roll back the studio and remove the new routes, especially GET chat, before reverting the receiver to the prior digest. Preserve existing data and access controls.

## Verification boundary

Local checks: frontend tests, production build with the demo flags, browser checks at phone and desktop widths, targeted backend tests and a local browser walkthrough with an isolated backend. The walkthrough exercises a specialist quote, customer test, task result, capacity calculation, recovery evidence, limited pilot, reload, AI suggestion and opt-out. AI responses are test fixtures. Component previews use sample data, not live accounts.

Still required after deployment: use an invited test owner to verify both entry choices and return paths, draft continuity across two products, manual creation, empty and partial checks, correct currency, assigned work and retry, separate product and workspace reports, and discussion reads without writes. Verify both mobile and desktop in the full shell. Check the invitation and disabled-action boundaries. Any live AI request, quote submission, report creation or other write needs an appropriate test account and authorization. Keep only final screenshots; never include private keys, session data or customer evidence.
