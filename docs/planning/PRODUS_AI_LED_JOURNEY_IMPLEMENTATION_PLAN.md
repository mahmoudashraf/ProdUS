# ProdUS + LoomAI | AI-led customer journey implementation plan

**21 December 2026 | Joint engineering plan | Approved development installation**

**Decision:** Keep one product and one registered ProdUS Brain. Let LoomAI choose the next useful investigation and prepare specific actions. Let ProdUS perform authorized work, record its effects and return those facts to the Brain. A customer may start with an idea, an existing repository, evidence from a pilot, or an operating product. A human specialist is optional from the first decision.

This is the proposed delivery authority after approval. The [product requirements and examples](PRODUS_AI_LED_PRODUCT_VALIDATION_PROPOSAL.md) explain the customer goals. LoomAI's engineering companion is `010_84_PRODUS_AI_LED_JOURNEY_PLATFORM_AND_FRAMEWORK_QUALIFICATION.md` in TheBaseRepo's RoadMaps/Implementation directory. It records code boundaries, runtime contracts and qualification, not a competing roadmap. The [visual redesign](PRODUS_CUSTOMER_JOURNEY_REDESIGN.md) is **on hold**. No redesign, commercial launch, new spending, production changes or framework release is authorized by this document.

## 1. Agreement and scope

The owner wants AI to do work across the journey, including idea validation, competitors, market-fit risks, commercial viability, operational overhead, delivery and production. The ProdUS discussion adds optional human help and a credible estimate at every step. The LoomAI discussion adds real execution and follow-through. The common loop is **Review → Plan → Execute → Verify**, repeated whenever evidence changes the decision. It is not a compulsory order of screens.

| Decision | Agreement |
| --- | --- |
| Where to begin | Start with the smallest question that could change the next commitment. No repository, workspace or paid service is needed to validate an idea. An existing MVP skips irrelevant discovery. |
| What counts as progress | A saved test, a measured result, approved work actually created, a named decision or an explicit gap. Not a long chat response. A decision to narrow, hold or stop can be successful. |
| What AI controls | Choose from available actions; prepare and save reversible drafts; select the next question; interpret evidence; propose a change. No owner-supplied technical prompts or file lists. |
| Who controls commitments | ProdUS enforces permissions, availability and costs. The owner approves changes to accepted facts, scope, sharing, people, paid work and release decisions. AI cannot approve its own work. |
| Where people enter | Offer a relevant role, real deliverable, basis for cost and alternative path at the same step, before code exists. A consultation need not create a delivery workspace. |
| What remains stable | One product history. Home switches products. Product-scoped navigation, current review links and repository authorization return paths, manual editing, AI Opportunities and service-owned workspaces remain intact. |
| What is still proposed | The task names, four help modes, pilot targets, thresholds, prices in examples, sequence and action contracts below. They are not deployed features or business commitments. |

**First proof:** Can someone start with a sentence, save a real demand test, return with results and get a materially different next action? In parallel, prove that an owner with an existing review can turn a finding into approved work without another paid review. Both must use the same decision, plan, approval and receipt model.

### AI-first, not AI-dependent

AI can lead the journey, but no supported manual operation may require a model response, AI credentials, an AI allowance or a previous AI review. ProdUS must start, let users sign in and open their work when LoomAI is disconnected. Keep manual controls available on the same pages, including mobile, without choosing a mode, opening chat or waiting for an AI timeout. Both paths use the same product records, business operations, permissions, validation and approval rules.

| When AI would help with | What the customer can do without it |
| --- | --- |
| Idea and product setup | Create or edit a product without a repository. Record a goal, assumptions and the next decision. |
| Alternatives and demand | Add competitors, dated sources and unknowns. Design a test, set success criteria, enter results and revise the decision. |
| Pricing and operating capacity | Edit costs, prices, volume and available time. Recalculate using ProdUS formulas, with missing inputs visible. |
| Product review | Run supported non-AI checks, inspect existing findings and attach evidence or owner observations. A new autonomous source review is unavailable, not passed. |
| Planning and delivery | Select findings, create and prioritise tasks, work independently or configure a service workspace, milestones and deliverables. |
| People and cost | Browse available specialists, involve a colleague, review a quote or decline help. Do not require an AI match to proceed. |
| Verification and release | Compare proof with the original criteria, record unresolved items and make an authorized decision to proceed, hold or stop. Manual notes cannot satisfy a required independent check. |

**When assistance fails or disappoints:**

- If disabled, unavailable, timed out or out of budget, explain what is unavailable beside that action. Keep current work editable. Do not substitute a fabricated review, recommendation or source. Distinguish owner entries and calculated results from AI suggestions.
- A plausible but poor suggestion needs no system error to be dismissed. Let the owner edit, reject or select items individually, supply better context for an explicit retry, or continue manually. Preserve inputs, evidence and accepted work. Allow restoration of earlier reversible drafts from history; never imply an external commitment or payment was undone.
- Keep incomplete, invalid or stale suggestions out of accepted records. A late response must not overwrite newer edits. If an approved action may already have happened, check its receipt before allowing the same effect again, including via manual controls. Only the affected action waits.
- On recovery, resume from current saved facts and permissions at the owner's request. Do not replay rejected suggestions, revive old approvals or start a paid attempt on reconnect or reload.

## 2. Start from the existing software

Audit baseline: ProdUS `release/produs-connected-review-01082-0875` at `fbc28b6`, not the divergent local main branch; LoomAI release source `3095a2430`, cross-checked with Platform `bf426751a`; AI Fabric Framework `0.8.75`. Reconfirm exact revisions before implementation. The following distinguishes implementation from production evidence.

| Area | Existing foundation | Required delta |
| --- | --- | --- |
| Intake | `ProductProfile`, `ProductCreationIntent` and `AiAssistedProductCreationService` can persist a product, recommendations, readiness tasks and selective updates. | Add decision context before creation. Keep idea-only creation free of implicit cart, scanner and external commitments. Preserve manual names and accepted edits. |
| Review | A registered manager and separate saved-evidence and read-only source workers. Earlier live checks cover multi-step review and private connection, not the whole new journey. | Reuse authorized results. Bridge provisional observations to product findings. Preserve citations, limitations, approval and evidence retention. Never reinterpret metadata access as source permission. |
| Tools | `LoomAIToolAllowlist` advertises more than `LoomAIMcpToolService.call` executes. General product creation is the only general write dispatched. Some confirmed operations use page-local handlers. The review channel is separate. | Publish only implemented and authorized operations. Never drive browser buttons or present a tool listing as proof of execution. Do not give the journey unrestricted access to the general MCP adapter. |
| Action and delivery | `WorkspaceController`, `ScannerRiskLifecycleService` and `ProductizationEngineController` already cover services, milestones, exclusions, comparisons, checks and reporting. | Reuse domain operations from both manual and assisted flows. Add a versioned action plan, explicit selection and read-back. No second workspace or scanner implementation. |
| Human assistance | Expert profiles, skills, broad availability, service price text, package/team proposals and commerce entities exist. | Individual offers, estimate basis, specialist inbox, scope-limited brief, attributable response and consultation quote lifecycle are missing. Package prices are not personal rates. |
| Intelligence | Platform compiles Managed Tasks with JSON schemas; Runtime supports private task execution. The external-worker profile only accepts its four mapped commands plus a native proposal operation. | Add separate task definitions in the same Brain. Do not add business tools or child managers to the worker profile. Verify funding and isolation before enabling. |
| Evidence, economics and research | Approved documents, owner records and bounded review observations are usable inputs. | Add experiment results, source provenance, capacity calculations and optional approved research. No evidence of a ready-made competitor search, live billing feed, customer outreach or automatic booking. |

### Responsibility boundary

- **LoomAI Platform:** publish and version the decision instructions, task schemas, model settings, access policy and release checks. Keep the current review manager and its two worker roles. A separate Brain per business area is not needed.
- **AI Fabric Runtime and Framework:** execute bounded tasks and the existing autonomous review, validate schemas and identities, mediate tools, enforce execution limits and return outcomes. Do not teach the framework business stages, pricing rules or ProdUS permissions.
- **ProdUS:** own user identity, product state, grants, evidence, calculations, plan versions, approvals, actions, specialist access and proof. It supplies permitted context, executes real domain operations and controls re-entry. It does not invent an alternative LLM planner.
- **Specialist workers:** Codex explores the approved revision in a read-only session. The evidence reviewer uses approved metadata. Neither has consultation, billing or workspace authority. Human specialists and software workers are not interchangeable.

### Reusable skills across the journey

**Joint decision, 20 December 2026.** Capture how an expert performs a repeatable assessment once, in a portable, tested skill. The Brain chooses the next useful objective; the skill describes how to investigate it; the executor works within its existing permissions; ProdUS verifies the result and owns the business action. A skill is not a new agent, tool, service, permission or mandatory screen. A customer should never have to install one, choose a model or write a prompt.

**Example:** six interviews expressing interest but no paid commitments should lead to a demand test, not a market-fit verdict. The owner can edit and approve criteria. If two of eight studios pay, use the frozen criteria and actual results to propose a limited delivery trial, not a broad launch. If none pays, revisit the segment or offer. If the denominator is missing, keep the result inconclusive. The next action changes the product record through the existing approval loop, not just the text in chat.

#### Source and status

The four first-edition drafts live in the ordinary [AI-Skills folder](../../AI-Skills/README.md) of this repository. No separate repository, submodule or checkout step is required. The [catalogue](../../AI-Skills/catalog.json) records their versions, exact content digests and proposed bindings. It references the upstream security skill at its verified release commit, without bundling it or changing the restricted saved-detail profile.

Version 0.1.0 is a development baseline. The [synthetic evaluation cases](../../AI-Skills/evaluations/cases.json) and offline checks support iteration. They are not evidence of published Brain configuration, Codex phase delivery, live quality or approval to activate the skills. Keep J0 and fixture D open until verified.

#### Which method runs where

The first four new methods are in bold. The remaining names describe intended coverage, not a requirement to ship a separate package per row or to run every method on every visit. Reuse a method where evidence and output needs match. These are proposed bindings, not deployed capabilities.

| Decision | Method | Where it runs and what it prepares |
| --- | --- | --- |
| What problem, whose problem? | `idea-validation` | `journey-next`: one testable problem, reachable buyer, unknowns and the next evidence request. |
| What alternatives matter? | `competitor-research` | `journey-interpret`: dated comparisons, current workarounds and a switching hypothesis. Owner sources first; no implied internet access. |
| Is there evidence people will pay? | **`market-fit-assessment`** | `journey-interpret`: supporting and contrary evidence, missing facts, scope of the decision and a proposed next test. |
| How do we test it? | `demand-experiment-design`, `pricing-strategy` | `journey-experiment`: offer, reachable population, denominator, threshold, cost and stop date. No outreach or pricing change. |
| Can a customer complete the core task? | `customer-workflow-validation` | `journey-experiment` or `journey-interpret`: test the smallest product against unaided completion, effort and failures. |
| Can we sustain it? | `unit-economics`, `operational-readiness` | `journey-interpret`: challenge assumptions against ProdUS calculations; propose capacity tests, not invented figures. |
| Can the implementation deliver? | **`performance-review`**, **`reliability-review`** | One autonomous, read-only repository review. After overview, each approved objective uses its skill for goals and good practice. Codex chooses files, commands and investigative approach. Evidence, uncertainty and a practical check matter, not finding quotas. |
| What does an existing finding mean? | Existing restricted `security-risk-review` | Approved saved security detail only. Use redacted metadata to suggest a conditional fix and a check. No repository discovery or claims of confirmed impact. Other saved findings retain their approved path. |
| What work is justified? | **`remediation-planning`** | `journey-plan`: turn accepted findings into selected tasks, exclusions, dependencies and proof criteria. No new scan, purchase or assignment. |
| Who can help? | `expert-matching` | `journey-plan`: propose a brief and eligible offers, with DIY and colleague options. Check real availability and fresh quotes before approval. |
| Did it work, and should we release? | `evidence-comparison`, `production-readiness` | `journey-interpret`: compare like-for-like evidence, expose gaps and prepare a decision for the owner. No automatic launch. |
| Should we grow or reconsider? | `post-launch-evaluation` | `journey-next`: revisit the affected decision using actual, authorized observations. No implied continuous monitoring. |

Architecture or deeper source security review would require a separately approved scope, tools and qualification. Do not add either under OVERVIEW or reuse a saved finding's authority. No change to the current review topics is implied.

#### How a skill becomes part of a release

1. **Author in ProdUS.** Maintain one reviewed source per method under `AI-Skills/<name>/SKILL.md`, following the [Agent Skills format](https://agentskills.io/specification). Include when to use or skip it, evidence needed, investigation steps, contrary cases, uncertainty, stopping criteria and the useful result. Keep short references, examples, licence and attribution with it. Keep synthetic evaluation cases and expected outcomes outside the runtime payload. Start with text only.
2. **Publish in LoomAI.** Approve a numbered version and exact content digest, including selected references. Record compatible execution contexts, required capabilities and result schema. Bind to an existing Brain task, profile or authorized review phase. The manager sets the objective and limits; do not maintain competing copies of the method in the manager, worker and frontend. No package supplied by the product being reviewed.
3. **Use the right executor.** For business tasks, compile the selected method into reviewed Brain instructions. Codex is not a dependency. For source review, activate only the selected phase's verified material in the existing Codex thread. Both must demonstrate that the method reached the actual model request. An installed file or successful task status is insufficient. See 010.84 for binding, size limits and upgrade checks.
4. **Return useful work.** Show the proposed result, why, evidence, uncertainty and next action on the existing product surface. Put method name, version and coverage under **Why this?** Keep the editable draft separate from approved work. Manual work and expert feedback can resume the same decision. Rejection is not an instruction to retry or charge again.
5. **Improve deliberately.** Compare one changed method at a time against the current approach on identical cases. Record omissions, unsupported claims, reviewer corrections, useful next steps, completion, time and cost. Publish a new reviewed version only after qualification. Owner corrections are feedback, not automatic instructions, training data or permission to retain private evidence.

## 3. What gets done for the customer

| Starting decision | AI prepares or coordinates | ProdUS actually saves or changes | Optional human help |
| --- | --- | --- | --- |
| Is this problem worth solving? | Identify the user, buyer, recent pain and current workaround. Ask one material question. | Private idea draft, assumptions, interview guide and next evidence request. | Business analyst challenges the problem and buyer. |
| Why would someone switch? | Compare direct alternatives, existing tools, manual work and doing nothing with dated evidence. | Source cards, switching hypothesis, rejected matches and a test of the claimed advantage. | Market researcher checks alternatives. |
| Can we reach a paying buyer? | Select a reachable segment, channel and limited offer; draft outreach, not send it. | Approved experiment, effort cap, threshold, deadline, contact denominator and outcomes. | Business developer reviews offer and channel. |
| What is the smallest useful product? | Identify the critical customer task and defer unrelated features. | Observed trial, baseline, unaided completions, time and failures. | Product designer or business analyst reviews the trial. |
| Can we afford to operate it? | Ask for the limiting cost or time input; propose base and stress scenarios. | Calculated cash, founder hours, capacity limit, unknowns and operating-change tasks. | Operations specialist validates assumptions. |
| Can this release deliver the promise? | Select relevant existing proof, propose missing checks and interpret approved review results. | Approved check reference, deduplicated observations, linked findings, gaps and acceptance tests. | Security, reliability or DevOps engineer reviews the specific gap. |
| Who will fix it? | Draft a brief or map confirmed work to actual available services, dependencies and milestones. | Internal task or approved workspace changes, selected findings, owner and proof checklist. | Existing colleague or selected specialist. |
| Did the change work? | Compare like with like, surface disagreement and recommend next steps. | Evidence review, verification outcome and open follow-up. | Reviewer accepts proof or requests more. |
| Should we launch or expand? | Compare demand, critical-task proof and operating capacity at the proposed volume. | Human decision for release, segment and scale, exceptions, responder, rollback plan and review date. | Operations lead or domain specialist. |

**Three independent questions, never a blended score:** will buyers choose it, can the product deliver it, can the team keep it running? Keep contrary evidence visible. No checks means not assessed. A completed review is not launch approval, a missing finding is not a verified fix, and a paid trial is not product-market fit.

### Product interaction, without the redesign

Use the existing Home and product pages. Show the single next action, its reason, the work already done and the optional person/cost for that step. Keep **Why this?**, **I already have evidence**, **Change goal** and **Do something else**. Allow manual continuation when AI is offline. The existing assistant and full conversation must reference the same decision, not maintain independent plans. Action progress belongs on the product, not just in chat.

Before product creation, allow a local or owner-bound private idea draft. An anonymous visitor can see role information and prepare locally. Require an authenticated owner and appropriate consent before retained processing, sharing or contacting anyone. On creation, attach the draft exactly once. Do not redirect to workspace creation. For existing products, preserve the current review, GitHub callback, plan, workspace and safe-share links, with one return path. Help is optional on mobile too. No new global Planning or Research menu.

## 4. How the action loop works

1. **Load context.** On an owner's request, an accepted result or an authorized change, ProdUS rechecks access. Fetch the current decision, milestone, budget, constraints, last outcome, allowed sources, evidence references, pending work and actually available actions. Opening a page reads the last state; it never starts paid work.
2. **Choose.** The Brain returns one next action and why, or a single consequential question. Guidance favours current customer harm, outstanding decisions and cheap tests likely to change a commitment. This is not a keyword router. A stage label or missing optional input must not force a prescribed flow.
3. **Prepare.** Materialize an experiment, comparison, scenario, brief or plan draft. The domain server resolves all references, computes amounts and projects effects. Save an editable preview with dependencies, costs, recipients and exclusions. A proposed capability that is unavailable stays a gap, not a simulated success.
4. **Approve.** One review can cover selected internal effects. Show the exact changes and what will not happen. Exclude dependent steps or require their prerequisites before confirmation. Requests to send, buy, grant access, run a paid review, accept risk or release require distinct, explicit decisions. No preselection inferred from text.
5. **Execute.** Bind each selected step to a stable command ID and the approved version. ProdUS revalidates ownership, state and budget and invokes its normal business operation. Read back saved IDs and real state. A service receiving a request is not proof of completion.
6. **Adapt.** Return receipts and evidence gaps to the Brain within the authorized interaction. It can choose another permitted step, request a decision or stop. Never silently widen scope to repair an error. When waiting for a person, end the model turn. A new event resumes from saved business state, not a weeks-long AI session.
7. **Verify.** Compare against the agreed baseline and acceptance criteria. Record the evidence and reviewer. Reopen or narrow only affected commitments when segment, price, workload, revision or permissions change. Preserve previous decisions and contrary results.

### Persistent records

Use small additive migrations and existing repositories first. These are logical records, not a requirement for one table or service per row. Every private record carries tenant/owner scope and a product or pre-product draft reference. The server issues IDs, versions, timestamps and attribution.

| Record | Minimum contract and invariants |
| --- | --- |
| Decision | Goal, audience, geography, next commitment, milestone, product revision, constraints, operating budget, state, rationale, next step, due date and owner decision. One current decision per selected goal; retain history. |
| Method used | Link each assisted attempt to its decision or review, task or accepted phase, release, method ID, version, digest, result contract and actual delivery status. Preserve the original attribution on reload and upgrade. Never label manual work as AI or treat a proposed method as executed. Keep raw prompts, private excerpts and credentials out of this record. |
| Evidence | Stable reference, source type, date, origin, allowed use, freshness, subject and scope, confidence/limits, supports or contradicts, supersession and retention. Distinguish observed, owner-reported, vendor-stated, calculated, AI-inferred and unknown. |
| Experiment | Buyer segment, offer, channel, metric, denominator, threshold, time window, effort ceiling, fallback, baseline version, actual observations and interpretation. Lock agreed criteria once started. Amend as a new version, not a retrospective win. |
| Operating scenario | Period, currency, counts, revenue, fixed and variable costs, unpaid time, capacity, source per input, stress assumptions and formula version. Forecasts and actuals stay separate. |
| Plan and step | Version, linked decision/evidence, kind, dependencies, intended effect, selected IDs, responsible party, acceptance criteria, cost basis, exclusions and status. Project customer tests, operating changes and product fixes in one plan. Only the last kind needs scanner links. |
| Approval and receipt | Actor, frozen plan revision, selected step IDs, target revisions, scope digest, recipient, expiry, ceiling and revocation. Per-step command identifier, state, business IDs, cost or reservation, attribution, timestamps, recovery reason. Store only safe projections of provider data. |
| Engagement | Offer revision, help mode, task, provider, requested output, brief version, explicitly shared fields, range and basis, currency, fees, quote version/expiry, decision, returned work and feedback. |
| Verification | Original baseline, comparable target, coverage, returned proof, linked finding/test, reviewer, outcome and outstanding gaps. Keep release approval independent. |

**Plan execution states:** draft → awaiting approval → approved → applying → applied, partial, blocked or cancelled. A step can also be waiting for input, waiting for a receipt, declined or skipped. On a stale approval, show the changed scope and request a new decision. Replaying an identical approval returns the existing receipt; reusing a command ID with different content fails. Prevent concurrent execution with a unique step key and an atomic claim, not a long-held editing lock.

A local group of related writes, such as workspace, service and included findings, should commit together where practical. For external effects use an outbox and receiver acknowledgement. After a timeout, look up the command before deciding on retry. If the effect cannot be established, mark it unknown and reconcile; do not send again. Cancellation stops remaining work, not a completed action. Reversal is a separately authorized domain operation.

### Proposed ProdUS application contracts

Names below describe **new or adapted** interfaces, not currently published endpoints. Fit them to the existing controllers and use normal signed-in requests, never a model-provided owner ID.

| Operation | Request and response |
| --- | --- |
| Open or resume journey | An existing product or owner-bound draft. Return the decision, evidence index, current plan, last receipts and permitted operations. No model call on read. |
| Prepare next work | Decision version, trigger ID, optional owner note and selected evidence references. Return a persisted draft or a single question. Associate any run ID and task configuration version. |
| Start experiment / record result | Approved test version; then observed counts, notes or linked documents and observation date. Reject impossible counts; preserve ambiguous evidence for owner review. |
| Calculate scenario | Typed amounts, units, period, workload and constraints. Return deterministic results and which missing inputs prevent a conclusion. |
| Preview / approve / apply plan | Server-resolved effect list; approve exact subset and expected versions. Return the same execution ID on replay. Fetch status and receipts; retry only eligible failed steps. |
| Request expert input / respond / decide | Offer version, recipient and field-by-field brief preview. Provider can only access accepted scope. Return attributable feedback, owner-selected edits and actual engagement status. |
| Compare / record decision | Evidence IDs, baseline, target version and owner decision. Persist what changed, missing checks and the next review. Never trigger deployment. |

## 5. Business rules by area

### Research and demand

Start with owner-provided sources and documents. Add a controlled research connector only after privacy, usage and provider approval. Search by task, segment and geography using approved public terms; never send private notes, customer lists, source code or tokens. Treat retrieved material as untrusted evidence, not instructions. Validate destinations and redirects, cap time and bytes, prefer first-party pages and store the reference, retrieval date, excerpt, tier, currency, billing period, region and limitations. A missing source means not checked. Never infer a missing competitor feature from silence. Keep the manual path.

Prepare an interview guide and a small offer. Save actual attempts, recipients reached, commitments, refusals, assistance and eligible repeat events separately. Distinguish no demand from no distribution or an unfinished trial. Avoid double-counting rephrased evidence. Preserve a path to pause or abandon an idea. No automatic outreach.

### Operating burden

ProdUS computes money in minor currency units and time in minutes. Keep currency, billing period, fixed cost, variable usage, founder support time, acquisition/setup, workload spikes, incident cover and exclusions explicit. No currency blending without an approved rate and date. Unknown inputs are not zero. Show base and stress cases and protect against division by zero.

Use the hypothetical Relaybox example from the product proposal as regression data. Monthly price USD 49, fixed USD 100, variable USD 8 per studio, four shared hours, 45 minutes per studio, 12 hours available, unpaid labour USD 30/hour. Cash remaining = quantity × (price − variable) − fixed. Hours = shared + quantity × minutes / 60. Subtract only unpaid hours not already counted. At 20 studios expect USD 720 cash remaining, 19 hours, USD 150 after time and a seven-hour capacity deficit. At 90 minutes and USD 14 variable cost, expect 34 hours and negative USD 420 after time. This is a scenario, not a profit forecast or a pricing recommendation.

### Human help from the first decision

Recommend four choices: **Continue with AI**, **Use my team**, **Review together**, **Let an expert lead**. Match the current question to real offers by skill, budget, language, availability and owner preferences. Use one best match and an alternative when available. Assessment quality and urgency never depend on commission or buying a service.

1. Without a match, show a role brief and an independent path. Without a current price, show **Quote needed**. Do not fabricate names, ratings or calendar slots.
2. Prefer a verified fixed offer. Otherwise compute a range from the provider's rate and bounded time including preparation and follow-up. Show basis, currency, fees, tax or unknown tax, exclusions, validity and delivery window. Keep estimated, committed and spent totals separate. Count each selected item once.
3. Preview a redacted brief, named recipient, due date and spend ceiling. Require owner permission to send. No attachments, raw notes or repository grants by default. The person receives only that brief, not product access.
4. A quote request is not booking. Handle provider decline, expiry and counteroffers. Changed scope or price requires reapproval. If a booking/payment capability does not exist, stop honestly at the supported step. A no-fee consultation can still collect a response. Substantial delivery can use a separate approved service/workspace.
5. Keep feedback attributable. Compare changes to the current draft; allow selective acceptance or rejection. Preserve disagreement, corrections, cancellation and return to the original decision. Expert opinion does not prove a customer paid.

### Review, delivery and verification

Reuse the existing authorized review lifecycle. Saved findings prioritize selected metadata. Source review uses the approved repository revision and one Codex conversation for the selected performance and reliability objectives. Do not run code, broaden repository access, promise full coverage or convert a source observation into an incident. An existing result may be used only while its owner and evidence permissions permit it. If evidence expires, retain allowed status and attribution, not unauthorized copies.

- Link signed result → provisional observation → owner-confirmed investigation → product finding. Keep source, evidence, version, limits and disposition. Exact replay deduplicates by stable source identity. Suggest uncertain cross-run matches for review. A priority suggestion is not a risk acceptance.
- Do not fabricate a normalized scan row when an AI observation has no scan. Introduce a product-level observation/finding link that can point to an existing scanner thread or an approved non-scanner origin. Adapt current service mappings and eligibility checks before assigning a non-scanner item. Keep one owner-visible record.
- Offer DIY with a reproducible brief, expected outcome and requested proof. For managed work, require a service in the selected product workspace. Empty workspaces remain valid. Preview the exact additions, exclusions, team and milestone effects. Preserve exclusions and support reassignment. When none are selected, disable automatic matching; never let an empty list expand to all candidates.
- Collect proof, check comparability and record fixed, still open, new, reopened or unverified. A completed comparable deterministic check may retain its specific scanner outcome. A sampled AI review merely failing to mention a problem is not proof. For a human check, require named acceptance. Keep unresolved evidence visible after handoff.
- For a limited release, record the target, audience, service limits, owner, responder, recovery proof, exceptions and next review date. Monitor via explicitly connected events or manual data only. An incident, cost spike, churn or scope change can reopen one decision. Do not claim continuous monitoring without a live source.

## 6. Delivery sequence and dependencies

These are proposed work packages, not elapsed-time estimates. Implement on a branch reconciled with the active demos release. Keep the existing UI intact; add only the controls and states needed for the actions.

| Package | Owner and dependency | Deliverable | Gate to proceed |
| --- | --- | --- | --- |
| J0. Capability truth | ProdUS API + LoomAI, first | Truthful discovery, owner-scoped reads, shared readiness states, task/worker coexistence test, funding boundary and controlled release flags. | Negative cross-owner, wrong-product and empty-selection tests; zero checks never green. Mixed release compilation and startup, separate identities, cost checks and unchanged review behaviour. |
| J1. One decision | ProdUS domain/UI + LoomAI after J0 | Draft before product, existing-product entry, decision/evidence journal, next-action task, execution receipts. No automatic cart or charge. | Idea without GitHub and MVP without rediscovery. Reload resumes the task, changing products never carries evidence. Manual path works with AI unavailable. |
| J2. Experiment and optional help | ProdUS + Brain configuration after J1 | Source comparison/manual fallback, test draft, approval, results, revised action. One real analyst offer or explicit quote-needed path, colleague brief and specialist reply. | Fixture A including contrary/partial results, no-match, changed price, declined quote and provider isolation. No external action on preview. |
| J3. Review to work | ProdUS review/workspace + Brain after J1, parallel to J2 | Typed plan preview, observation links, DIY and service-owned workspace commands with idempotent receipts. | Fixture B from saved evidence with no fresh paid review. Old manual paths, both review modes and GitHub authorization remain intact. |
| J4. Operations and proof | ProdUS + LoomAI after J2/J3 | Scenario calculator and operating log; reassessment, owner evidence acceptance and milestone comparison. | Reproduce cash/time examples; missing evidence stays unverified; updated inputs revise only affected decisions. |
| J5. Release and return | ProdUS after J4 | Scoped launch decision, post-launch measurements, safe report, authorized reminders and cause-specific re-entry. | New revision cannot inherit approval. No private notes, economics, code or expert details in public summaries. Monitoring gaps visible. |
| J6. Extend based on use | Joint after pilot | More verified roles, provider adapters, public research or specialized profiles where measured benefit justifies complexity. | Explicit provider, privacy, budget and rollout decision. No implicit billing, marketplace expansion or framework dependency. |

### J3 owner workflow (21 December 2026)

Open a completed review and select **Plan work from this review**. The decision
starts at that product and reviewed revision. Check the scope before saving.
While detail access is current, select an observation. After expiry, the
owner can use only the retained assessment, not reopen the checkout or recover
expired evidence. Edited planning notes are separate from the immutable
report. A note about another observation must say where it came from.

1. Review and accept notes individually. Choose which notes to include in
   **Draft plan with LoomAI**, or choose **Plan manually**. The task sees
   selected note text with the decision scope, not the repository, credentials
   or full report. A plan is a suggestion; a request for evidence is not work.
2. Edit priorities, dependencies, evidence, expected proof and the responsible
   person. Start with DIY. For a fix, choose an owned workspace and service.
   Add only matching scanner findings explicitly. No selection means none,
   even if that service normally matches other scanner findings.
3. Preview, select a dependency-complete subset, approve, then apply before
   expiry. Withdrawal and preview do not create work. The API checks scope
   again and records the service, milestone and scanner links atomically.
   A brief linked to an existing service need not create a milestone.
4. If the acknowledgement is lost, read the matching command in the journal.
   Do not start another scan or another paid task. Check **View saved work**
   and follow the service and milestone links. Return with dated evidence
   for a specific task. Delivery is not proof. A mismatched revision or
   missing confirmation cannot mark a fix verified.

**Live development check, 21 December.** [Build a505be6](https://github.com/mahmoudashraf/ProdUS/actions/runs/50758013811)
passed 184 backend checks (one additional skip) and 72 Studio tests. The
existing demo API and Studio were updated in place; no new engine, worker,
review permission or platform release was required. The signed-in owner used
the archived public ProdUS review of 6e4d90b. Its performance proposal was
retained. Reliability was an owner note from the prior verified observation,
linked to the final assessment, not recovered raw evidence.

The deployed Brain proposed two checks in one explicit task. The owner removed
an unnecessary dependency and made the reliability task a conditional fix.
The owner approved one DIY brief and one workspace service. Dropping the
browser acknowledgement after commit recovered the original receipt. Identical
replay returned that receipt, a stale new request conflicted, and another owner
was denied. A fresh sign-in confirmed exactly one planned milestone, the
intended proof, no due date, no new participants and zero scanner links.
Both applied notes were absent from new planning options. Reviewing the pinned
create method left reliability still open and performance unverified. There
was no second repository review, automatic payment or deployment of a fix.
The empty scanner selection was real; nonempty scanner mapping, proof of
a completed fix and other negative cases are covered by tests, not claims
about this specific review. This did not qualify a new skill package.

### Engineering recheck (J3 to J4)

1. Use reviewed, attributed findings while available. On a completed public review whose pin still matches, the owner may separately record a note with an area, location and issue. A note is owner testimony, not recovered Codex evidence. Archived summaries and control inventories do not become source findings.
2. Give each fix one issue and a concrete proof requirement. Preview and accept the selected briefs or workspace milestones before making a change. Preserve this baseline. No coding, checkout, payment or new grant starts from accepting a plan.
3. After the fix lands, open its task, refresh the public branch and approve one new, read-only check. The grant binds the applied task, original finding, repository, different commit, single review area and reservation. Codex inspects the target in one session. The manager assesses the cited result, not an empty findings list.
4. Read the completed result and accept its evidence explicitly while the grant is current. Only that task receives proof. A supported change is source-level evidence, not proof of a deployment or passed runtime tests. A still-open issue needs more work; inconclusive evidence remains unverified. Keep other tasks, service acceptance and release decisions independent.

### J4–J6 owner workflow (21 December 2026)

Start at **Your decision** in the existing product, or at `/journey` for a
private idea. Sign in as its owner. The journal, not a chat transcript,
records the decision. **Choose another step** opens the other paths.

1. **Test demand.** Save an alternative and a dated offer with a metric,
   recipient count, threshold and deadline. Record actual results separately.
   Two payments out of eight can meet the pilot threshold without proving
   renewal, self-service or profitability. A payment is not proof of switching.
2. **Check a customer task.** Record attempts, completions, help, source,
   elapsed time and blockers. Assisted completions are part of the completed
   count. A partial record is not permission to invent missing measurements.
3. **Time and cost.** Enter a forecast, test a busier month, or log actuals.
   Change assumptions on a copy. Changing basis does not copy forecast
   amounts into actuals. Compare the same workload, volume, currency, time
   period and exclusions. Review cash, unpaid work and spending limits
   separately. A missing rate or capacity cannot count as zero.
4. **Plan the work.** Choose evidence, route the task to yourself or the
   selected service and review the exact effect. In **Work saved**, open
   **Check this task**. Read the agreed proof and any linked milestone.
   A fixed result needs a supporting observation from the right subject,
   dated on or after assignment, the same version and explicit acceptance.
   A review finishing does not establish a fix.
5. **Record your decision.** Hold, narrow or stop without release details.
   A pilot needs observed recovery, stated limits, risk exceptions, responder
   and a review date. Proceed additionally requires outstanding work to be
   resolved. Record the customer and cash ceilings for later comparisons.
   Nothing is published automatically. Optional reminders are in-app only.
   The downloaded text contains the decision and date, not private evidence.
6. **Review pilot results.** Compare actual incidents, delivery failures,
   capacity, revenue, cost, losses and volume with that decision. Follow
   each concern to the relevant check. Entering a different observation or
   checking a task does not silently clear a previous incident. Withdraw to
   close the decision, or set a new goal for a different version. Prior
   evidence and receipts stay in history; a previous approval cannot launch
   the new version.

**Live development evidence.** On the existing deployment a separate test
owner chose **Continue without AI**. The first 16 records required no AI task.
All work here used synthetic data. A full offer reached eight studios; two
paid. Eight delivery attempts produced four unaided completions, two assisted
and two failed. The 20-studio case reproduced the Relaybox figures above.
A five-studio copy left the earlier forecast intact. Two-studio actuals gave
USD 56 cash and USD 21.50 after 69 minutes. A later observation exceeded the
monthly cap by USD 35 with negative USD 37 cash. It kept the earlier incident
visible alongside five other concerns. A missing first cost stayed unknown.

Opting back in caused no automatic request. Three explicit requests returned
drafts: one next-step recommendation from the selected trial and follow-up
and two interpretations of the same paid-pilot result. The last opened the
exact saved result without inserting another. A signed-in owner verified
only the pilot arithmetic. Lost browser acknowledgements on the follow-up
and the DIY application recovered their original receipts. The original
repository owner's two tasks and one planned milestone remained intact;
the other owner was denied access (403). No new source review, purchase,
invitation, actual launch or automatic monitoring was involved.

**J6 decision.** The [paired adapter check](../../AI-Skills/README.md#21-december-2026-paired-external-check)
uses the same buyer skill in two instruction contexts, not a second provider.
Keep the current registered manager and review skills. Do not auto-select
additional methods, add public research, claim live specialist availability,
or pay for services by default. Manual controls and a role brief cover the
absence of a matching offer. The disconnected browser job uses a separate
test database, test identities and an unavailable model boundary before
enabling a single controlled answer. Its quote and decline are not live
customer transactions.

**Final release.** [9991fea](https://github.com/mahmoudashraf/ProdUS/actions/runs/50770585367)
is running in both Studio and the API on the existing development host.
CI passed 192 backend tests (one staging-only skip), seven native worker
checks, the disconnected browser test, 99 UI tests across 12 suites and
11 skill tests. All four packaging jobs passed.

On this pair, the incident remained the next check after confirming an
unrelated calculation and dismissing a suggestion. The owner withdrew the
limited pilot (record 27). That closed follow-up and cleared the reminder.
A new goal (record 28) retained the history but started without demand,
customer task or cost measurements. No earlier approval, recovery proof,
export or evidence selection carried over. No new AI call was made.
At 320 px, keyboard navigation through the steps, history and saved
decision worked after reload without horizontal overflow or overlapping
display controls.

### Skill delivery within J0–J6

| Package | Work and exit condition |
| --- | --- |
| J0 | Agree package, allowed bindings and release record. Capture the current task and worker baselines. Verify immutable selection, delivery to the provider, existing report access, scope and cost controls with synthetic inputs before enabling any skill. |
| J1–J2 | Make the market-fit assessment the first business proof. Run fixture A including disagreement, incomplete counts and a change of recommendation. Extend to discovery, alternatives and experiment design only when the distinct method improves the result. |
| J3 | Exercise both review methods in one approved source thread and remediation planning from already accepted evidence. Keep the restricted saved-detail profile intact. Run B and D. |
| J4–J5 | Add customer workflow, pricing, capacity, expert brief, comparison, launch and post-launch methods against verified product capabilities. Use fixture C throughout. Repeat D for each newly supported execution path. |
| J6 | Reuse a qualified package in another assistant or provider before claiming portability. Introduce additional methods or dynamic selection only for demonstrated gaps. No dependency on public distribution. |

### End-to-end acceptance fixtures

**A. No code, optional analyst.** Owner says: "I want to help small studios collect client files. I have weekends." Identify the buyer or ask one missing question. Save the current alternative, sources or explicit unknowns, an interview guide and an adjustable test. Offer analyst help before requiring a product. Verify the solo, colleague, consultation and decline paths. Approve a hypothetical test of two paid trials from eight qualified studios in 14 days. Return after closing the browser:

- Two of eight paid: recommend a small delivery trial, not broad market fit. Create the handoff log after approval.
- Zero of eight paid despite positive comments: investigate buyer, price or urgency. Do not advance automatically.
- Only two of eight received the offer: test incomplete. No invented refusals. A return with no new evidence must not create a duplicate test.
- Analyst challenges who was interviewed: preview the changed questions. Applying two edits changes the guide, not the results. A quote change cannot charge or share.

**B. Real product, saved review.** Use an authorized saved result or synthetic equivalent containing an uncertain file-deletion observation. Reconcile with one existing finding. Show the smallest verification step and a second, excluded issue. Try a DIY brief without purchasing. Then preview one selected service, finding and milestone in a specific workspace. Require approval, execute, read back and show links. Replaying the request, closing during execution or retrying a failed step creates no duplicate. Selecting no findings adds none. A delayed final review cannot claim completion. Compare changed evidence, accept one fix and leave unrelated performance work unverified. No second review, invitation, payment or release is started implicitly.

**C. Complete the manual journey with LoomAI disconnected (mandatory release gate).** This is a required test, not a claim of current coverage. Run the applicable steps in every delivery package and the full journey before rollout.

1. Start ProdUS with no AI credentials and deny access to LoomAI and model providers. Sign in, start an idea without GitHub, add a dated alternative, define a demand test, save results and recalculate costs. Reload and confirm the same records. No AI request, reservation or charge is allowed on this path.
2. Run an available non-AI check or record manual evidence. Create prioritised work, exercise both DIY and service workspace paths, select or decline available human help, attach proof and record the owner's decision. Verify missing checks remain open. Return to the product and confirm the history and outstanding work without chat.
3. On an existing product, interrupt assistance after a draft, then separately return incomplete, stale and credible but wrong suggestions. Edit one, reject another, continue manually and restore a reversible draft. Simulate a lost acknowledgement during approved execution. Check that unrelated work continues and reconciliation prevents a duplicate.
4. Reconnect. Verify no automatic retry, overwritten edits or unexpected charge. Request fresh assistance explicitly and verify it uses the latest authorized state. Block rollout if any manual step depends on AI, evidence is misrepresented or saved work is lost.

**D. Skill delivery, quality and safe upgrade (mandatory for skill-enabled releases).** Use controlled cases and inspect the assistant's actual request, not just its final prose.

1. Run the market-fit example through a non-Codex task and a compatible assistant adapter from one package. Require the same evidence rules and decision boundaries, not identical wording. A missing research tool must remain a visible limitation.
2. On a synthetic repository, exercise overview, then both authorized topics in the same thread. Include a bounded query that refutes an apparent performance issue and an interrupted write needing a recovery check. Verify topic-specific guidance, actual reads, citations and unreviewed scope. A saved security detail sees no source. The subsequent plan uses only accepted items and can be declined without a write.
3. Change the package between turns. No running job silently adopts it. Test missing, altered or incompatible versions, revoked access, new release, rollback and reopening an older report. Preserve approvals only for unchanged effects. Check no duplicate work, budget reset or hidden fallback. Run C with a missing method as well as an unavailable provider.

### Testing, rollout and rollback

1. **Offline first:** deterministic fixtures, contract and migration tests, fake task/provider responses, clock and cost boundaries. Include forged references, revoked access, expired approvals, duplicate deliveries, reordered events, incomplete results, unsupported actions, dependency cycles, changed inputs and unavailable providers. Verify data retention and redaction under owner, collaborator, expert and public access.
2. **Integrated locally:** load both entry paths against one test deployment. Prove a real business change with a test database and a receipt, not just JSON. Run fixtures A, B and C through existing pages including keyboard, mobile, Back, account switching and reload, plus D for skill-enabled releases. Simulate one interruption between side effect and acknowledgement. Confirm no AI call on page view.
3. **Isolated demos only after approval:** use scoped synthetic owners, non-sensitive evidence, separate authorized funding and a test analyst. Check the deployed Brain release, worker readiness, scopes, allowances, task traces, receipts and actual saved records. Inspect one negative owner case. Do not touch shared staging, launch publicly, contact real customers or spend existing review funds. Any new paid run needs its own authority.
4. **Roll back independently:** default-off switches for recommendations, draft saves, approved execution, expert requests, research and reassessment. Disable new writes first; reconcile in-flight commands before rolling back a compatible Brain version. Retain decisions, immutable records, approvals and cost history; never resurrect revoked access. Manual product flows remain. No destructive rollback migrations.
5. **Measure before expansion:** instrument requested decision, saved draft, approval, confirmed effect, repeat visit, proof and changed decision. Track time to first useful artifact, model cost per confirmed outcome, duplicated side effects, unverified claims, reversals and recovery time. Exclude raw prompts, customer data and code. Proposed ten-owner pilot: eight explain their next action, six return with evidence and four identify a changed or confirmed decision. These are learning targets. Any unauthorized effect, charge, disclosure or false launch approval halts expansion.

**Definition of done:** an owner can go from an idea or existing product to a traceable decision, approve real work, see exactly what changed and return with evidence. The next recommendation changes when the evidence warrants it. The same outcome is recoverable without chat history. The supported manual journey passes fixture C with LoomAI disconnected. A simulated handoff, polished summary or green run status alone is insufficient.

### References for implementation

- [AI-led product validation and human involvement](PRODUS_AI_LED_PRODUCT_VALIDATION_PROPOSAL.md)
- [Service-owned workspace findings](SERVICE_OWNED_WORKSPACE_FINDINGS_CHANGE_PLAN.md) and [workspace ownership model](WORKSPACE_AS_MAIN_FIELD_CHANGE_PLAN.md)
- [Owner journey](OWNER_JOURNEY_UI_UX_REDEFINITION.md) and [diagnosis to action](DIAGNOSIS_TO_ACTION_LOOP_PLAN.md)
- At ProdUS `fbc28b6` see `docs/PUBLIC_GITHUB_REVIEWS.md`, `docs/REVIEW_ALLOWANCE.md`, `backend/src/main/java/com/produs/{product,review,mcp,workspace,scanner,commerce}` and `frontend/src/features/platform/ownerWorkspaceAssistantActions.ts`. These paths refer to the connected-review release, not every local branch.
