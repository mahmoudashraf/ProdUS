# ProdUS AI skills

These are ordinary files in ProdUS, not a separate checkout. Each
staging candidate is a self-contained, text-only skill. No install, code execution, model
call or production activation happens on checkout.

| Method | Use it to | Proposed ProdUS integration |
| --- | --- | --- |
| [Market fit assessment](market-fit-assessment/SKILL.md) | Decide what buyer evidence justifies next | Buyer-demand interpretation |
| [Performance review](performance-review/SKILL.md) | Identify material, avoidable work | Approved performance phase |
| [Reliability review](reliability-review/SKILL.md) | Protect user-visible guarantees | Approved reliability phase |
| [Remediation planning](remediation-planning/SKILL.md) | Prepare work from accepted, selected findings | Review-to-plan proposal |

Repository review has one setup: autonomous exploration with the approved
skills. The owner chooses the scope. The manager keeps the same Codex session
for the overview and selected topics. Each topic's skill describes the goal
and quality bar. Codex chooses how to investigate the read-only checkout;
there is no required starting file, command, search order or finding count.

For a local trial, point your assistant at one file and provide only the
approved input. For example:

> Use AI-Skills/market-fit-assessment/SKILL.md. Our goal was two paying
> studios from eight offers by day 14. Both payments came from the same
> studio. What did we learn and what should we do next?

For a tool that imports Agent Skills, select that method's directory, not
the entire catalogue. The host still controls data, tools and approvals.
The [catalogue](catalog.json) describes candidate bindings, not grants.

## Security reference

[Security Risk Scanner v0.1.0](https://github.com/Loom-AI-Labs/Security-Risk-Scanner/tree/bdcbfdfb3a80b733e07b2d6db4b84105ebd5a653/skills/security-risk-review)
is maintained upstream. The catalogue pins its release commit for reference
only. Do not fetch it during a review, vendor a copy here, or substitute it
for the restricted saved-finding reporting profile. This folder does not
authorize security scanning or expand repository access.

## Evaluate a change

From the ProdUS root with Node 20:

- `node AI-Skills/check.mjs` checks local content digests and catalogue/case
  consistency offline. No additional dependencies.
- `node AI-Skills/check.mjs --inputs` emits just the synthetic requests and
  skill/case names. Give each request to the named skill in isolation.
  Keep [review criteria](evaluations/cases.json) hidden until scoring.

For source methods, also run the [cross-file review exercise](evaluations/cross-file-review.md)
on the original and corrected snapshots. Compare both phase orders. This
is separate from the fixed-input cases and requires an authorized worker.

Compare the candidate with the same inputs, model, permissions and budget.
Check evidence, contrary cases, usefulness and scope. Record observable
outcomes and costs, not matching phrases. File validation does not certify
model behaviour. Keep real prompts, customer evidence and credentials out
of this public folder.

For a new version, update the method metadata, catalogue version and SHA-256
of the exact LF-encoded SKILL.md bytes, and add a regression case. For a
source method, also update the reviewed phase map in the shared journey
fixture, the receiver and both worker pins together. An old report keeps
its original revision; do not change an active review in place. If a method
needs more files, first extend validation and release hashing to cover all of
them. See the [journey implementation plan](../docs/planning/PRODUS_AI_LED_JOURNEY_IMPLEMENTATION_PLAN.md)
for review and release gates.
