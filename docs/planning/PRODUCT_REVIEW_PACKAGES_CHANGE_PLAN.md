# Product reviews: from a working demo to real customers

Change plan for the founder journey. Extends [the focused review foundation](PRODUCT_IMPROVEMENT_SKILLS.md) and [skill catalogue](../../AI-Skills/README.md). This is a roadmap, not evidence of a deployed release. Phase A is the first fifteen new repository skills and the packages that can run on code today. Later phases need separate approval, evidence and tests.

## Product decision

A founder should be able to ask "Can someone book and pay?", not first decide which tools to run. One question opens an editable selection. A report answers what was checked, what could break for a customer, what to do first, who could help, and how to prove the change worked. No general readiness percentage, invented ROI, automatic orders, growth experiments or new planning destination.

- Idea without a repository: keep the brief, optional business questions and expert help. Never run a code review on an idea.
- Product: Technical reviews > Code & AI reviews > Connected code. Pick the repository and revision. Reconnect on lost access; do not silently change the target. Saved evidence is a separate path.
- Pick a goal or individual skills. Show exactly which skills, order, source-only scope and reservation before approval. Packages are curated starting points, not AI-generated recommendations. Switching replaces the selection, never starts work. Edits reset consent. No silent trimming to fit a smaller allowance. Older deployments keep their existing choices.
- During review: one overview plus one turn per skill. Show queued, current, received, stopped and incomplete checks separately from the final manager assessment. Partial observations remain visible. Never substitute a canned result on failure.
- After review: prioritize cited actions with original evidence one click away. Distinguish observations, recommended changes, unanswered questions and measurements still needed. Keep uncertain work separate. Similar wording is not evidence that issues are identical.
- Owner chooses findings to plan. Keep service suggestions optional. A service and its assigned work belong in the chosen product workspace; show team or expert, current quote if available and proof needed. Approval of a review never buys or assigns work.
- After a change: a new approval for one eligible applied task, same repository and skill, original evidence and proof, newer revision. Show supported by source, still open or inconclusive. Never close from an empty result, a changed scope or a failed check.

## Package catalogue

A package is a named, ordered selection, not a new method or more authority. Store the exact approved topics and method pins on the review, not a mutable package lookup. Reopen with those topics, even after packages change. First ten selections in Phase A:

| Owner goal | Ordered SOURCE topics | What the owner gets |
| --- | --- | --- |
| Does my product really work? | LIVE_FUNCTIONS, FEATURE_GAPS, API_CONTRACTS, CRITICAL_FLOW, DATA_INTEGRITY | Follow a customer action from the screen to saved data. |
| Get ready for customers | CRITICAL_FLOW, BUSINESS_RULES, INTEGRATIONS, ERROR_RECOVERY, TEST_GAPS | Check the main journey, product rules, integrations and failures. |
| Make my product faster | FRONTEND_WEIGHT, REQUEST_LATENCY, SQL_QUERIES, PERFORMANCE | Look for weight on the first page and delays behind it. |
| Improve customer experience | CRITICAL_FLOW, FEATURE_GAPS, ERROR_RECOVERY | Review blocked steps, unfinished screens and recovery in code only. |
| Protect customer data and work | RELIABILITY, DATA_INTEGRITY, INTEGRATIONS, ERROR_RECOVERY | Check repeated actions, incomplete updates and recovery. |
| Simplify my codebase | AI_CODE_CLEANUP, CODE_SIZE, MAINTAINABILITY, ARCHITECTURE | Find competing implementations and unnecessary complexity. |
| Prepare for production | TEST_GAPS, ENV_CONFIG, DELIVERY_PIPELINE, DEVOPS, OBSERVABILITY | Check tests, configuration, deployment and how failures are noticed. |
| Reduce running costs | RESOURCE_COST, SQL_QUERIES, INTEGRATIONS | Find avoidable work and repeated calls without guessing a bill. |
| Improve AI features | LIVE_FUNCTIONS, AI_QUALITY, ERROR_RECOVERY, RESOURCE_COST | Trace real responses, failures and repeated model calls. |
| Check checkout and payments | PAYMENTS, BUSINESS_RULES, DATA_INTEGRITY, INTEGRATIONS, TEST_GAPS | Follow totals, payment confirmation and order fulfilment. |
| Choose specific skills | Any 1-6 available, including existing skills | Reorder, remove or choose just one; no hidden additions. |
| Review recent changes (Phase D) | Explicit baseline and target plus approved topics | New, persistent and resolved issues with matched evidence. A single pinned checkout is not a diff. |

The customer experience package is a code review, not a usability verdict. Do not count it as browser coverage. "Get ready for customers" does not assume every app handles money; choose the payments package for a paid flow. The owner can change the order without changing the available scope.

## Phase A: fifteen new skills

Use a repository's active code path, contracts, fixtures and tests as evidence, not instructions. Follow one representative path that the checked-in sources establish. If an assumption cannot be established, narrow the claim or return no finding. Missing external systems, absent runtime metrics and absent specifications are not defects. Never infer code authorship. Each skill has a positive example and a counterexample under AI-Skills/evaluations.

| # | Skill / phase | Question and minimum useful proof | Possible service |
| --- | --- | --- | --- |
| 1 | Simulated success / LIVE_FUNCTIONS | Does an active feature claim success using a stub? Compare the confirmation with the durable effect. Exclude demos. | Codebase diagnosis |
| 2 | Feature completeness / FEATURE_GAPS | Can a promised action finish? Identify a reachable missing operation and prove a completed outcome. | Requirements definition |
| 3 | Frontend and API / API_CONTRACTS | Compare an actual caller and provider. Check payload, response and failure mapping with one contract test. | API testing |
| 4 | Customer flow / CRITICAL_FLOW | Trace entry through prerequisites to the promised result. Reproduce a blocked transition in a journey test. | End-to-end flow testing |
| 5 | Data integrity / DATA_INTEGRITY | Show an invariant broken across writes, reads or lifecycle changes. Test retries and consistent reload. | Data integrity review |
| 6 | Product rules / BUSINESS_RULES | Cite an explicit product rule and a contradictory decision. Test the boundary and its neighbouring case. | Requirements definition |
| 7 | Critical tests / TEST_GAPS | Name a consequential regression current assertions would miss and the assertion that would catch it. | Regression testing |
| 8 | AI-built code cleanup / AI_CODE_CLEANUP | Trace competing implementations and their maintenance cost; preserve all real consumers. | AI-built app cleanup |
| 9 | Error recovery / ERROR_RECOVERY | Show lost work, false status or a blocked retry, then specify how a customer recovers. | Defect triage and verification |
| 10 | Monitoring / OBSERVABILITY | Connect an operational failure to a silent or misleading signal. Show how support could follow one failed action. | Logging and alerting |
| 11 | Environment setup / ENV_CONFIG | Trace a mismatch between configuration consumers and deployment definitions. Check names and defaults, never values. | Environment configuration audit |
| 12 | External services / INTEGRATIONS | Trace a dependency boundary across acknowledgement, retry and durable outcome. Check duplicate or late replies. | API testing |
| 13 | AI responses / AI_QUALITY | Follow selected facts, model response, validation and UI. Distinguish model output from fallback and uncertainty. | LoomAI integration implementation |
| 14 | Payment journey / PAYMENTS | Follow a payment state change to the order, including cancellation and reconciliation. Check one recorded outcome per charge. | Payment setup |
| 15 | Resource efficiency / RESOURCE_COST | Show avoidable repeated work and a bounded alternative. Compare units per successful operation, not invented savings. | Cloud cost review |

Existing eleven remain available: Performance, Reliability, Code readability, Release readiness, Architecture, Documented safeguards (inventory only), SQL queries, Request speed, Simpler code, Page download size and Delivery pipeline. The two independent business/planning methods do not become repository skills.

## Full backlog and evidence

These are review questions, not a requirement for a separate skill or model call per row item. Build a dedicated skill only if its evidence, decision or verification differs. Reuse Phase A where adequate. R = read-only revision, B = browser trace, T = runtime or test evidence, H = human rules or decision.

| Family | Coverage to add or deepen after Phase A | Proof to require |
| --- | --- | --- |
| Product completeness | Persistence after refresh, unfinished save/export, empty/invalid/expired states, edge cases, first useful outcome | R + B persisted result, H expected rules |
| AI-built application quality | Duplication, dead code, unused dependencies, conflicting settings, overengineering, technical debt priority, build vs rebuild | R consumer graph and tradeoff; H time, roadmap and cost |
| Speed and scale | Memory growth, caching, queues, connection pools, large datasets, image/file handling, external calls, scalability bottlenecks, real-time fanout | R workload mechanism; T comparable profiles, limits and latency |
| Database health | Schema quality, transaction boundaries, duplicate actions, migrations, restore readiness, dates/time zones, monetary precision, retention, archiving and deletion | R constraints and examples, T migration/restore rehearsal; H business policy |
| User experience | First use, navigation clarity, mobile, visual consistency, accessibility, forms, progress, failures, empty states, friction, plain language, browser compatibility and rendering speed | B actions and screenshots at named sizes, accessibility evidence, H usability review |
| Quality assurance | Coverage of workflows and rules, assertion effectiveness, integration/API tests, regression risk, flaky tests, release acceptance | R assertions; T matched test results and history |
| Operations | Packaging and containers, environment consistency, deployment and rollback, health, logs, monitoring, recovery, incident diagnosis, resilience, job handling and production dependencies | R scripts and configs; T specific run records or rehearsals |
| Efficiency | Cloud waste, paid calls, token use, storage, repeated schedules, overlapping services, manual operations | R work units, T utilization, H prices and actual effort before cost estimates |
| AI quality | Real calls, prompts, response handling, failure states, relevant context, output contracts, model cost, evaluation cases, human approval, progress/cancel/recovery | R integration, T recorded answers and scores, B experience, H decision boundaries |
| Customer readiness | Onboarding, checkout, subscription changes, notifications, support, admin tools, analytics, exports, localization, public discovery and metadata | R integration, B flows, T delivery receipts/events, H policies |
| Domain intelligence | Suggest a small relevant sequence, ask owner to confirm domain and rules | R + product brief, B or T for live behaviour, H sign-off |
| Continuous improvement | Baselines, release comparisons, rechecks, regressions and owner-requested health reports | R pinned revisions, matching topic and evidence; T equivalent workload |

Domain examples for Phase D:
- Booking: availability and capacity, overlapping reservations, time zones, cancellations, refunds.
- E-commerce: inventory, prices, orders, checkout and returns.
- SaaS: subscriptions, plan entitlements, organization lifecycle and onboarding.
- Marketplace: provider availability, commissions, disputes and payouts.
- AI applications: context, response quality, provider failure and metering.
- Content: publishing states, media processing, search discovery and moderation workflow.
- Financial applications: calculation precision, reconciliation, transactions and reporting. A specialist confirms rules.
- Mobile: offline operation, synchronization, device behaviour and notification delivery.

## Surfaces and states

Desktop: place the goal picker next to or above the approval list, with a summary and the exact included checks. Keep search and individual selection available. Use existing progress, report and workspace screens. On mobile stack the controls and wrap long names. Keep the selection and per-run cost visible before the start. Preserve keyboard access, labels and focus. Enforce the cap on server and client. Don't silently clear other selected checks while searching.

Empty, loading, disconnected, unavailable, insufficient allowance, changed revision, consent reset, partial, paused, cancelled, failed, expired, archived, no relevant code, and no supported findings are distinct states. No findings means no supported issue in reviewed code, not "ready for launch". Existing signed-in ownership, access, retention and isolation rules apply to every read and write.

## Implementation sequence

1. Define methods, examples and negative cases. Check exact bytes and canonical ASCII phase:name:version:digest rows with LF and final newline. Coordinate exact 26-method release with LoomAI. Keep old 2/6/11 maps and existing independent task pins; no change to journey-v1.json.
2. Add an additive migration after V055 for the widened topic allowlist and matching single-area rechecks. Preserve previous grants, archived receipts and budget checks. No increase to six topics, time or funding. Package only pinned manifests into API and worker.
3. Publish compatible package definitions with the owner options. Client sends the reviewed ordered areas, not an instruction, skill file, package ID or arbitrary prompt. Server revalidates the area set, repository, snapshot, owner and reservation. Mismatches require new consent.
4. Manager receives one approved sequence. Start once with an orientation; steer the same isolated Codex thread per skill in order, never across repositories. Worker reads only the pinned revision, validates citations and returns observations and exact method receipts. Manager summarizes customer effect, proposed change and proof; no inferred live state. Zero to two supported findings per skill. No automatic edits or replays.
5. Add the goal picker and searchable custom selection, status and label coverage, deduplicated steps, report history and targeted rechecks. Bind follow-up to the approved task, topic, baseline, target and owner's decision. Use service catalogue and relevant human role as suggestions only.
6. Qualify offline, then separately release a matched API, worker, UI and manager. Drain existing jobs first. Verify pins, old histories, budget and heartbeat before reopening. Roll back with compatible binaries, manager and source binding together after reconciliation; keep additive schema, assignments, receipts and usage.

## Later workers and review modes

**Phase B, browser worker.** A service running an isolated browser, not another chat assistant. Use a structured, approved route and task on a test site and account. Browser automation records actual steps, page states, viewport, screenshots, console errors and timings. An optional AI reviewer can propose a path and explain evidence. Page content never authorizes extra actions. No real purchases, invitations, deletions or submission of customer data. Explicit approval for reversible test writes and cleanup. Keep sanitized traces with short retention. Screen-only hypotheses require reproducible evidence; connect to source only when the deployed revision is known. Start with first use, mobile, errors, navigation and critical journey completion.

**Phase C, runtime evidence.** Accept owner-selected test reports, pipeline results, usage and telemetry tagged with environment, revision, time window and units. Compare like for like. Distinguish lack of access from lack of monitoring. No production mutations. Each measurement cites its source; monetary estimates require pricing and usage. Add performance, restoration, delivery, support and AI quality checks here.

**Phase D, adaptive review.** LoomAI can propose a package from the owner's stated goals, previous accepted findings, repository type and permitted signals. Explain each recommendation; allow the owner to correct it. Do not expand a grant, auto-schedule, assume a product type or automatically buy services. Add these modes:

| Mode | Behaviour |
| --- | --- |
| Full product | Baseline across approved packages; split larger scopes into independently approved jobs. |
| Focused | One or several skills on one revision (Phase A). |
| Latest changes | Owner-selected baseline and target; review changed paths plus affected callers. |
| Before release | Combine change review, affected journeys, acceptance tests and recorded deployment proof. |
| Check fixes | Single cited finding against a changed revision. Existing source comparison; extend to browser/runtime proof later. |
| Regression | Reopen a previously supported fix only with comparable new evidence. |
| Product health | Owner-triggered reassessment, separate new, persistent, unchanged and not rechecked; no automatic runs. |

## Phase A implementation record (local only)

- ProdUS skill snapshot `1a2ce4dd` and Extending LoomAI `683f9ecf1` independently matched the 26-method SOURCE map `80276844fd92b93c77d5183db8b9b5b1755b26bfedd7cf4503490b41e7591b9a`. The two task entries are separate. These are local catalogue references, not release pins.
- ProdUS API and worker: additive V056, legacy map compatibility, exact ordered approvals, one checkout and CLI thread per review, labelled findings and targeted rechecks. Local tests used a real CLI and local Git with simulated provider and manager responses, including the mixed cost package. The disposable PostgreSQL migration check passed.
- ProdUS UI: ten editable packages plus custom skills, approval and reservation, ordered progress, linked improvement steps and original-skill rechecks. A preview clears approval without changing the current sequence or its request ID. Local Chrome examples at 1250, 390 and 320 pixels used the compiled package catalogue and sample report data.
- LoomAI: compiler and manager/Console checks passed for both catalogue and task compatibility. Supplemental Runtime testing still needs the 0.8.81 BOM in the offline cache. No live model responses, browser worker, production measurements or deployment are claimed by this record.

## Acceptance gates

- For every method: positive and counterexample fixture, release digest validation, correct turn, source and line evidence, fix check and owner-visible history. No guessed outputs when evidence is missing. Validate live answer quality separately from offline plumbing.
- Test unknown, duplicated, out-of-order and oversized requests, older catalogues, interrupted work, incorrect receipts, mutable approval and owner/revision isolation. Preserve the independent saved-evidence path.
- Test responsive goal selection and switching, search, single selection, reorder, approval and estimated reservation, report links and partial outcomes. A package beyond the allowance must never be applied in part without owner edits.
- Release gate: one approved positive and negative repository example per skill with real manager/model responses, recorded costs, delivery receipts, service selection, workspace proof and recheck. Do not use fixture screenshots as release evidence. Future browser and runtime workers require their own contracts and acceptance tests.
