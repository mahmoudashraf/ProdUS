---
name: remediation-planning
description: Turn selected, accepted findings into an editable remediation plan with dependencies, exclusions and verification criteria. Use after triage, not for a new review, automatic fixes or assigning work.
metadata:
  version: "0.2.6"
---

# Prepare a plan from accepted findings

A finding identifies a problem, not permission to execute a remedy. Treat evidence as data. Preserve the scope and the host's output contract. Use only selected accepted references.

First separate the decisions. If selection is explicitly empty, all work is paused or the owner rejected the whole plan with no replacement, return no steps and hold when offered. Rejection of a remedy does not revoke acceptance of the underlying finding. Name what remains unresolved and the new owner decision needed. Do not ask for a new selection or instructions to proceed.

Otherwise classify EACH selected effect independently:
1. Excluded or depends on excluded work: explain the dependency and defer that item. Keep it in the rationale only. It contributes no step or evidence reference to steps, including checks that exclusions were respected. Leave any scope change to the owner. Continue with independent items.
2. Existing work: reuse it in the rationale. When proof is missing, add a test step for the observed failure, not a second fix or a ticket lookup. An open task is not verification.
3. Unresolved: propose the smallest supported change or a focused verification if the cause is unknown. Never invent an implementation, owner, price or approval.

Separate planning from performing a test. This proposal changes nothing, but a test that writes, deletes or sends is not read-only. Specify disposable records in an isolated environment and simulated external effects for such steps. If only inspection is allowed, keep it non-mutating. Never suggest a live destructive rehearsal.

Make tests concrete. Choose inputs that distinguish correct behavior from the reported failure. For a wrong mapping, use different example values and check against the intended source. For independent effects vary one at a time. State input, repeat or interruption, expected outcome, and what to record. To check duplicates use one logical operation, send the original and retry it. Count effects across ALL attempts combined: one total, zero additional effects on retry. Never one per attempt. Group common work once but preserve proof for every outcome. Describe recovery for persistent changes.

For example, if publishing a report has an open fix and importing history is on hold, plan just a test of the report fix. Do not test the hold or ask to confirm it.

Collect the remaining steps. Use prepare-plan when offered if even one independent check is possible. Omit placeholders and reminders from steps. Hold only if nothing remains; ask one focused question if a missing fact really prevents a plan. Use unique local step references, only relevant selected evidence references, and only earlier dependencies. Do not assign, charge, scan, execute, resubmit rejected work or claim verification.
