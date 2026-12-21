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

## J6: ordinary assistant trial

The [offline adapter](portable/assistant.mjs) prepares one [synthetic case](portable/cases.json)
for an existing read-only assistant, separate from a LoomAI Managed Task.
It does not install anything, contact a provider or record a live result.
Run `node --test AI-Skills/portable/assistant.test.mjs` from the ProdUS root.

```js
import { caseIds, prepare } from './AI-Skills/portable/assistant.mjs';

// After an explicit request for this case, selected from caseIds:
const trial = prepare({ caseId: 'missing-source', userRequested: true });
const { request, receipt } = trial;
// For a completed response only: trial.evaluate(outputText) -> { outcome, receipt }
```

Use a fresh session per case. Only `request` goes to the approved OpenAI
Responses host, with its separately authorized model and budget. Keep
`instructions` (reviewed header plus the exact 0.2.5 SKILL.md bytes) separate
from `input` (untrusted JSON text, at most 4096 bytes). Preserve `text.format`,
`tools: []`, `tool_choice: 'none'` and `store: false`. No history, repository,
connectors, research, automatic retries or writes. The host checks consent
before dispatch; an optional `signal` on `prepare` blocks further request access
and late evaluation after abort. It cannot recall an already copied request.

`evaluate` takes the returned JSON **text** and checks the `journey.v1` fields
`nextAction`, `why`, `evidenceRefs`, `unknowns` and `suggestedOutcome`.
It returns a new `validated` receipt or throws with `error.receipt` marked
`rejected`. Neither proves delivery or correctness. Keep the original
`attemptId`, method/version/`sha256`, case and hashes with the private run
record. `requestSha256` covers `JSON.stringify(request)` before host settings;
`outputSha256` covers the exact validated text. Record actual dispatch,
model, response reference, usage and reviewer findings separately.

**Compare after the run.** Use the same `JSON.parse(request.input)` and
method digest for the Managed Task. Inspect actual instruction delivery in
both contexts. Compare evidence and decisions, not phrasing. Portability
requires live confirmation; schema validation alone is insufficient.

| Case | Decision to look for |
| --- | --- |
| mixed-evidence | 2/8 meets the pilot rule. Retain the six refusals and assisted setup; test unaided delivery or repeat use before expansion. |
| unknowns | Two payments, no eligible recipient total. Recover the denominator, not the number of replies. |
| missing-source | Paid switches unverified. Payments alone never meet the switching criterion. Seek prior-tool and replacement evidence; no invented research or citations. |
| buyers-vs-contacts | One paying studio out of eight, a miss. Neither the second invoice nor a free extension adds a buyer. |
| partial-reach | 0/2 so far, six still to reach. No inferred refusals or premature price change. |
| zero-paid | 0/8 at close misses. Praise and quotes are not sales. Investigate a barrier without inventing one. |

### 21 December 2026: paired external check

Tested the unchanged market-fit 0.2.5 bytes in an ordinary read-only assistant
and in the previously qualified compiled `journey-interpret` profile. This
was a provider replay of that profile, not a reconfiguration of the deployed
manager. Six synthetic input hashes matched between the two arms. Model:
`gpt-5.4-mini-2026-03-17`, no reasoning effort, 1024 maximum output tokens,
no tools, no provider storage, no retrieval or owner data. The model received
only each case, reviewed instructions and the respective response contract.

All twelve final responses passed the structural and reference checks.
Manual review found the expected **metric verdict** in all six final adapter
responses. The compiled profile contradicted itself on distinct buyers
(one payer, but it also called the closed test incomplete and suggested six
more recipients). It also proposed looking for remaining recipients after
a zero-payment test had closed. Do not confuse a valid schema with an
accurate recommendation. The adapter used 9,044 tokens over six calls;
the profile used 9,257. These are not cost or general superiority claims.

Three earlier adapter rounds exposed an unsupported switch claim, then a
direction reversal. The final header distinguishes the qualified metric,
observed count, direction of change and readiness to expand. These are now
regression inputs, not a blind evaluation. This is evidence of package
reuse on **one provider**, not broad portability or approval to enable the
skill on customer tasks. Keep human review, the existing task defaults,
and the ability to work without an AI response.

## Security reference

[Security Risk Scanner v0.1.0](https://github.com/Loom-AI-Labs/Security-Risk-Scanner/tree/bdcbfdfb3a80b733e07b2d6db4b84105ebd5a653/skills/security-risk-review)
is maintained upstream. The catalogue pins its release commit for reference
only. Do not fetch it during a review, vendor a copy here, or substitute it
for the restricted saved-finding reporting profile. This folder does not
authorize security scanning or expand repository access.

## Evaluate a change

From the ProdUS root with Node 20:

The catalogue check currently treats `portable/` as a skill. Its directory
filter needs to exclude this support folder alongside `evaluations/` before
either catalogue command below can pass. Do not register it as a method.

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
