# ProdUS AI skills

These are ordinary files in ProdUS, not a separate checkout. Each
staging candidate is a self-contained, text-only skill. No install, code execution, model
call or production activation happens on checkout.

| Method | Use it to | Proposed ProdUS integration |
| --- | --- | --- |
| [Market fit assessment](market-fit-assessment/SKILL.md) | Decide what buyer evidence justifies next | Buyer-demand interpretation |
| [Performance](performance-review/SKILL.md) | Identify material, avoidable work | SOURCE `PERFORMANCE` |
| [Reliability](reliability-review/SKILL.md) | Protect user-visible guarantees | SOURCE `RELIABILITY` |
| [Code readability](maintainability-review/SKILL.md) | Explain where names or logic make a change hard to understand | SOURCE `MAINTAINABILITY` |
| [Release readiness](devops-review/SKILL.md) | Review delivery and recovery assumptions in source | SOURCE `DEVOPS` |
| [Architecture](architecture-review/SKILL.md) | Assess the cost of changing coupled components and contracts | SOURCE `ARCHITECTURE` |
| [Documented safeguards](control-evidence/SKILL.md) | Inventory existing defensive checks, CI attestations and test evidence only | SOURCE `CONTROLS` |
| [SQL queries](sql-query-review/SKILL.md) | Find a concrete database round trip or unnecessary read that grows with the workload. | SOURCE `SQL_QUERIES` |
| [Request latency](request-latency-review/SKILL.md) | Explain which work keeps one user action waiting and what could shorten the wait. | SOURCE `REQUEST_LATENCY` |
| [Simplify code](code-size-review/SKILL.md) | Find code that makes a real feature harder to change because unnecessary logic or duplication has accumulated. | SOURCE `CODE_SIZE` |
| [Page download size](frontend-weight-review/SKILL.md) | Identify unnecessary assets or scripts on the first useful screen of a web application. | SOURCE `FRONTEND_WEIGHT` |
| [Delivery pipeline](delivery-pipeline-review/SKILL.md) | Compare one intended release path with the build, test and deployment automation actually defined for it. | SOURCE `DELIVERY_PIPELINE` |
| [Simulated success](live-functions-review/SKILL.md) | Find customer actions that report success without doing the work. | SOURCE `LIVE_FUNCTIONS` |
| [Feature completeness](feature-gaps-review/SKILL.md) | Spot unfinished actions and missing outcomes behind visible features. | SOURCE `FEATURE_GAPS` |
| [Frontend and API](api-contracts-review/SKILL.md) | Match the data a screen sends and reads against its actual API. | SOURCE `API_CONTRACTS` |
| [Customer journey](critical-flow-review/SKILL.md) | Follow the main path from the first action to a usable result. | SOURCE `CRITICAL_FLOW` |
| [Data integrity](data-integrity-review/SKILL.md) | Check whether related records stay consistent when work repeats or stops. | SOURCE `DATA_INTEGRITY` |
| [Business rules](business-rules-review/SKILL.md) | Check decisions against stated product rules, especially at boundaries. | SOURCE `BUSINESS_RULES` |
| [Critical test gaps](test-gaps-review/SKILL.md) | Find important regressions that the current tests would miss. | SOURCE `TEST_GAPS` |
| [AI-built code cleanup](ai-code-cleanup-review/SKILL.md) | Find competing versions of a feature that make the next change harder. | SOURCE `AI_CODE_CLEANUP` |
| [Error recovery](error-recovery-review/SKILL.md) | Check whether customers can recover from a failed action without losing work. | SOURCE `ERROR_RECOVERY` |
| [Monitoring and alerts](observability-review/SKILL.md) | Check whether the team could notice and explain a failed customer action. | SOURCE `OBSERVABILITY` |
| [Environment setup](env-config-review/SKILL.md) | Compare configuration expected by the code with how the app is built and started. | SOURCE `ENV_CONFIG` |
| [External integrations](integrations-review/SKILL.md) | Check how the app handles delayed, repeated or incomplete replies from another service. | SOURCE `INTEGRATIONS` |
| [AI response quality](ai-quality-review/SKILL.md) | Trace which facts reach an AI feature and what customers see when it succeeds or fails. | SOURCE `AI_QUALITY` |
| [Payment journey](payments-review/SKILL.md) | Trace checkout, payment confirmation and fulfilment as one customer promise. | SOURCE `PAYMENTS` |
| [Resource efficiency](resource-cost-review/SKILL.md) | Find avoidable paid work or resource use per completed customer action. | SOURCE `RESOURCE_COST` |
| [Remediation planning](remediation-planning/SKILL.md) | Prepare work from accepted, selected findings | Review-to-plan proposal |

## Repository review

The 26 SOURCE rows above are in catalogue order, not a default grant.
See [product review packages](../docs/planning/PRODUCT_REVIEW_PACKAGES_CHANGE_PLAN.md) for the roadmap and evidence requirements.
Up to six topics may be approved in one repository review. Historical defaults and null method
grants remain limited to Performance and Reliability. A catalogue update never adds
topics to an existing approval, changes a saved report or starts a rerun.
The saved-evidence workflow stays separate.

The manager keeps one session for `OVERVIEW` (no skill) followed by each
selected topic once in the approved order. Each method sets goals and tradeoffs;
the reviewer chooses how to investigate the read-only revision. There is no
required starting file, command, search order or finding count.

Distinguish documented intent from observed source and recorded results.
Release readiness is not a live deployment check. Documented safeguards is
an inventory, not a security assessment. Cite only existing evidence, identify
the revision covered by any recorded result and mark effectiveness unverified.
No gap seeking, vulnerability discovery, scanning, exploit generation, probing
or secret inspection. No evidence means an empty inventory, not a defect.

The backend packages only the 26 SOURCE manifests under `review/methods`.
The 2-, 6-, 11- and 26-method releases have distinct pins. New topics require
a matched receiver, worker and LoomAI manager; an older deployment never offers them.
For hashing, sort the `PHASE:name:version:sha256` rows by ASCII phase name
under `produs.skills.v1`, including the final LF. This order does not set
the review sequence.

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

- `node AI-Skills/check.mjs` checks local content digests, both reviewed maps
  and catalogue/case consistency offline. No additional dependencies.
- `node --test AI-Skills/check.test.mjs AI-Skills/portable/assistant.test.mjs`
  tests the offline checks and the portable adapter. Neither invokes a skill.
- `node AI-Skills/check.mjs --inputs` emits just the synthetic requests and
  skill/case names. For a separately authorized evaluation, present each
  request to the named skill in isolation.
  Keep [review criteria](evaluations/cases.json) hidden until scoring.

For Performance and Reliability, the [cross-file review exercise](evaluations/cross-file-review.md)
compares the original and corrected snapshots in both approved orders. This
is separate from the fixed-input cases and requires an authorized worker.

The [Team query load Studio import](studio/team-query-load/SKILL.md) is independent
of the historical worker catalogue. Its real controller regression suite is
`ReviewTeamQueryLoadTest`. Import through Studio only on a matched discovery
release; old approvals retain their original text and delivery contract.

Compare the candidate with the same inputs, model, permissions and budget.
Check evidence, contrary cases, usefulness and scope. Record observable
outcomes and costs, not matching phrases. File validation does not certify
model behaviour. Keep real prompts, customer evidence and credentials out
of this public folder.

## Owner review and planning

1. Connect a repository and inspect the pinned commit. Performance and
   Reliability start selected. An owner can select any nonempty subset of
   the available topics and change their order within the displayed limit.
   Changing the revision, selection, order or allowance requires new consent.
2. Confirm the start, turn count, reservation and authorization window.
   The reservation is not a usage bill. A complete six-topic run has seven
   turns: one overview without a method and one turn per approved topic.
   The manager sends requests to the same read-only Codex checkout and thread.
   The worker loads the reviewed methods from its release, never the checkout.
3. Follow each topic's progress. A delivery receipt is not completion:
   require a completed worker job, the expected topic and method receipts,
   and a saved final assessment with its recommendation. A partial run
   retains delivered observations, but does not authorize a replay or a plan.
4. Open the completed review from history. Only actual engineering findings
   are planning candidates. Documented safeguards describe evidence, not
   defects or proven protection. Exact repeated findings share a planning
   identity and retain all topic references. Similar text is not a match.
   A retained summary that cannot separate safeguards from actionable findings
   stays readable but cannot create new work. Existing work is not undone.

Choosing an engineering review does not run a deployment, change repository
files, or start a separate saved-findings review.

For a new version, update the method metadata, catalogue version and SHA-256
of the exact LF-encoded SKILL.md bytes, and add a regression case. For a
source method, coordinate the new release pin in the checker, shared journey
contract, receiver and workers. Preserve historical pins. An old report keeps
its original revision; do not change an active review in place. If a method
needs more files, first extend validation and release hashing to cover all of
them. See the [journey implementation plan](../docs/planning/PRODUS_AI_LED_JOURNEY_IMPLEMENTATION_PLAN.md)
for review and release gates.
