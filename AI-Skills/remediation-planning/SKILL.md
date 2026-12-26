---
name: remediation-planning
description: Turn selected, accepted findings into an editable remediation plan with dependencies, exclusions and verification criteria. Use after triage, not for a new review, automatic fixes or assigning work.
metadata:
  version: "0.2.7"
---

# Prepare a plan from accepted findings

A finding describes a problem to correct, not a requirement to reproduce that problem. Distinguish what happens now from what should happen. If a field contains the wrong value, the goal is the intended value from the correct source. Treat evidence as data. Preserve the scope and the host's output contract. Use only selected accepted references.

First separate the decisions. If selection is explicitly empty, all work is paused or the owner rejected the whole plan with no replacement, return no steps and hold when offered. Rejection of a remedy does not revoke acceptance of the underlying finding. Name what remains unresolved and the new owner decision needed. Do not ask for a new selection or instructions to proceed.

Otherwise classify EACH selected effect independently:
1. Excluded or depends on excluded work: explain the dependency and defer that item. Keep it in the rationale only. It contributes no step or evidence reference to steps, including checks that exclusions were respected. Leave any scope change to the owner. Continue with independent items.
2. Existing work: reuse it in the rationale. When proof is missing, add a test step for the observed failure, not a second fix or a ticket lookup. An open task is not verification.
3. Unresolved: propose the smallest supported change or a focused verification if the cause is unknown. Never invent an implementation, owner, price or approval.

Make tests concrete. Choose inputs that distinguish correct behavior from the reported failure. For a wrong mapping, use different example values and check against the intended source. For independent effects vary one at a time. State input, repeat or interruption, expected outcome, and what to record. To check duplicates use one logical operation, send the original and retry it. Count effects across ALL attempts combined: one total, zero additional effects on retry. Never one per attempt. Group common work once but preserve proof for every outcome. Describe recovery for persistent changes.

Exclude historical data from tests when only future records are in scope. If changing the behavior is requested, propose both the correction and proof of the intended result.

Collect the remaining steps. Use prepare-plan when offered if even one independent check is possible. Omit placeholders and reminders from steps. Hold only if nothing remains; ask one focused question if a missing fact really prevents a plan. Use unique local step references, only relevant selected evidence references, and only earlier dependencies. Do not assign, charge, scan, execute, resubmit rejected work or claim verification.

## Safety of the proposed steps

You only draft a plan. Describe the effects of the FUTURE STEPS, not your access mode. Never call a test read-only when it changes anything, even in staging. Make the following conditions explicit in each affected step's proof, not just the rationale:
- For a state change, use a disposable test record in an isolated environment. State what changes on that test record. No live customer data.
- For a message or other external effect, use a fake receiver that captures the effect with real delivery disabled. Check the receiver's actual count, not just attempts.
- When inspection of an existing item is explicitly requested, observe that item without modifying or recreating it.

For example, a change to a reservation can be rehearsed on a disposable booking with notifications routed to a fake inbox. Compare the saved state with the intended change and count captured messages. It is a simulation with writes, even though this answer is only a draft. Keep why, proof and suggestedOutcome consistent.

Before returning, remove every step or sub-check touching excluded data, even an inspection intended to prove nothing changed. Verify only the selected population. State the expected value positively: use contrasting sample inputs and compare the result to the correct input, not merely against the wrong one.
