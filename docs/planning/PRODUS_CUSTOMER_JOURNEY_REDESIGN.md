# ProdUS | Customer journey redesign

**Design proposal for approval • 20 December 2026 • No implementation or release**

[Open the interactive walkthrough](produs-customer-journey/walkthrough.html) · [Read the 30-page annotated PDF](produs-customer-journey/ProdUS-design-review.pdf)

Use the walkthrough's screen selector, arrows or highlighted actions. It demonstrates navigation; it does not connect accounts, submit forms, spend credits or create work. The PDF contains the same layouts and design notes. The last three pages show nine phone views. Relaybox, its team, code, review results and pilot are fictional. Selections and approvals depict moments in the journey, not preselected consent.

## 1. Product direction

**Help an owner decide what could prevent a successful launch, get it addressed, and check whether the change worked.** The product is not the scan. It is a record of a decision with enough evidence to act on it.

- **Owner with a working prototype:** "Could I put this in front of my first 20 customers? What must I do first?" Start with the customer milestone, not a list of scanners.
- **Small team or agency:** "What do we need to prove to the client, who will do it, and what's different since the last release?" Keep a product history across engagements. Give the team a precise brief and the client a safe summary.
- **Developer or specialist:** "What was observed, where, how do I reproduce it and what counts as a fix?" Provide technical detail on demand. Never require a purchase or a second product setup to act on a finding.

Test this positioning before expanding the marketplace. A useful report must stand on its own even if nobody buys a service. Service discovery should follow an owner's decision to get help, not influence the assessment.

### Walk the story

| Customer goal | Walkthrough pages |
| --- | --- |
| Understand the value, sign in, add a first product | 01 → 02 → 03 → 04 → 06 → 07 |
| Return to a product, continue a draft or answer a pending question | 05 → 07, 11 or 12, as appropriate |
| Connect evidence, agree scope and get a result | 07 → 08 → 09 → 10 → 11 → 12 → 13 |
| Turn existing findings into priorities without a new source review | 08 → 25 → 11 → 12, explicitly labelled as existing evidence |
| Fix with my team | 13 → 14 → 15 → 19 → 26 → 20 |
| Get outside help and review delivery | 13 → 14 → 16 → 17 → 18 → 19 → 26 → 20 |
| Recover, compare, share or consider a separate AI opportunity | 22, 23, 21, 24 |
| Decide on the pilot after remaining evidence is reviewed | 20 → further checks as needed → 27 |
| Review the phone experience | 28 → 29 → 30 |

These are branches, not a mandatory 30-step wizard. An owner can leave after the assessment, send a brief, or return later for proof.

## 2. What the current experience gets wrong

Reference: [demos deployment](https://produs.demos.loomai.pro), reviewed against the ProdUS handoff at `fbc28b6`, not the older local main checkout. Observations are a design baseline, not a claim that the new screens are live.

| Observed problem | Decision for the redesign |
| --- | --- |
| The first review action was below the fold at 1366 × 800 and led to registration while public sign-up was restricted. Authentication changed the brand to ProdOps Network. | Put the sample report and truthful access path above the fold. Use ProdUS throughout. Do not open registration by changing the interface. |
| Home showed 28% based on setup and service selection. A repository hint looked at a URL instead of the active connection. | Show the actual next task, connection state and latest evidence date. Separate profile completeness from product quality. |
| A product could show 100% ready and good evidence with zero of ten checks completed, then recommend a hardening service. | Fix the shared assessment state first. No evidence means unassessed. Never infer that no blockers exist from an empty report. |
| Opening reviews required navigating from product to scanners and into another review screen. Both entry actions were below the fold in the reviewed desktop layout. | Put one **Check my product** action on Product Overview. Pre-fill the current product and any verified source. |
| Mobile repeated headings and the floating assistant obscured actions. Missing assistant settings or report responses could look like broken setup. | One title, one return path and a reserved action area. Help is contextual. Empty, loading, unsupported and failed requests are different states. |
| A technically useful AI observation did not reliably become an owned, verifiable piece of work. | Keep one product finding, linked from the review to the plan, a service when needed, and evidence after the fix. |

Engineering starting points at the reviewed revision: `ProductizationLaunchpadSummaryPanels.tsx` (setup progress and connection hint), `ScannerService.java` (score starts at 100 before deductions), `ownerWorkspaceViewModel.ts` (presence of a summary) and `ownerWorkspaceModel.ts` (readiness with no completed tools). Trace all report and share consumers, not just the badge on the product screen.

## 3. Information architecture

Home answers **which product?** The product answers **what next?** A workspace answers **who is delivering this agreed scope?** Keep the existing route contracts and introduce labels in one navigation map. Do not create competing copies of product data.

| Destination and intent | Existing route or integration to preserve |
| --- | --- |
| First visit, sample, authentication | `/`, `/login`, `/register` subject to current access policy. Preserve a validated in-app return destination after login. |
| My products and drafts | `/dashboard` clears product selection. Resume or delete drafts, open the only named product, or choose among several. Preserve mixed lists. |
| New product and overview | `/products/new`, `/products/[id]`. Pin the selected name and product switcher in the header. Keep manual naming, profile editing and selective AI refresh. |
| Assessments, findings and reports | Product `?tab=findings&view=review` remains the review and GitHub return destination. Preserve current risk, evidence, technical detail, runs and history links, with one shared detail view. Reports index existing snapshots. |
| Action plan | Product `?tab=actions&view=plan`. Priorities, owners, service planning and team selection. No separate generic Planning destination. |
| Workspaces | Product `?tab=workspaces&workspace=<id>` and its `workspaceView` children. Keep workspace switching and existing scope, people, delivery and evidence views. No second Active Workspaces list. |
| Service and people discovery | Retain browse, plan and team paths, `/catalog`, `/teams/[id]` and `/solo-experts/[id]`. Return to the same product, selected service and unfinished scope. |
| Connections, settings, people and sharing | Product-scoped controls; keep refresh, disconnect, access management, share preview and revocation. `/share/product/[token]` remains a limited public projection. |
| AI opportunities | Separate secondary product view for improvements, including LoomAI. Never mix opportunities with launch blockers or confuse them with AI code review. |

Use one desktop rail. The header carries product context, help, notifications and account access. Secondary destinations sit below the outcome views. On phones use a drawer and a short context label. Details have one visible return link to the originating list with selection, filters and scroll restored. Browser Back, reload, bookmarked links and GitHub return must work without relying on an open panel. Switching products clears any previous evidence, pending selections and cached permission state.

## 4. Page layouts and interaction rules

### 01–07 | Get to a meaningful first check

- **01–03:** Show a concrete impact example next to the invitation to check a product. Offer a complete sample without account creation, clearly marked as fictional. On restricted deployments route existing owners to sign-in and show the invite requirement to others. Return to the intended task after authentication.
- **04–05:** An empty account gets one primary action. Returning owners see their most urgent real next step, current milestone and last assessment for each product. Treat a draft as unfinished setup, not a failing product. Confirm draft deletion. Do not auto-open an unrelated product when another one is requested.
- **06–07:** Ask what the product does, who will use it and the next milestone. Accept partial input and save a draft. Preserve manual edits when refreshing selected AI-generated descriptions. Overview leads with the next useful action; show what evidence exists, what is missing and a short activity record. Do not require a repository to create a product.

![Overview before any checks](produs-customer-journey/07.png)

### 08–11, 22 and 25 | Scope the assessment

**08. Evidence.** Explain what GitHub, files, a URL or saved findings can support. Display only methods available to this owner and deployment. Do not imply an uploaded document or URL grants repository access. A connected source can be reused after its status is checked.

**09. GitHub.** Identify the account, repository, branch and exact revision. Keep the public path and the existing authorized private read-only path. If installation is needed, explain why, request only the chosen repository and return to this product. Handle cancellation, refresh, lost access and disconnect without losing saved reports. Check authorization again at start; a URL or an old grant alone is insufficient.

**10. Review scope.** Show the review type, questions, current allowance, what leaves ProdUS, recipient and limitations together. Use explicit, initially unchecked consent for the selected scope. Changing repository, revision, provider or scope invalidates the previous choice. The sample shows the instant after approval. Recheck entitlement server-side. Disable duplicate starts while a request is in flight.

| Mode | Claim the interface may make | Explicit limit |
| --- | --- | --- |
| AI source review | Observations from selected code paths for performance and reliability on the chosen revision | No full-repository certification, code execution, load test or AI security review |
| Automated checks | Results for the specific tools and targets that completed successfully | Never count skipped, failed or unavailable checks as passes |
| Saved findings (25) | Priorities and proposed next steps from the selected existing records | No new code inspection, verification, or increase in evidence coverage |

**11. Progress.** Show named checks, their recorded outcomes and the final summary as separate steps. A returning owner resumes the same run. Acknowledge cancellation only after confirmation. Withdrawing future access is a separate decision from stopping a run. Preserve completed evidence and label missing results. Do not ask owners to drive internal review steps or resolve technical routing problems.

**22. Recovery.** Each row represents an alternative, not a stack of errors.

| Condition | What the owner sees and can do |
| --- | --- |
| Access lost or wrong repository | Reconnect or select the approved repository. Existing report remains accessible subject to current permissions. |
| No allowance or ineligible role | Explain the limit, renewal or owner contact. No start, no misleading Retry and no assumed billing option. |
| A real product decision is missing | Ask one specific question, show its consequence and resume the same review. |
| Offline, delayed or ambiguous start | Recover status by existing request ID. Show last confirmed update. Never create a second paid run to refresh the screen. |
| Both checks returned, final LoomAI recommendation delayed or failed | Open partial results immediately. Recover the summary separately where supported. Never label it saved until persisted. |
| One objective failed or was cancelled | Preserve the other result. Show what remains unknown. Require a new explicit approval before any new billable attempt. |

### 12–15 | Explain the outcome and choose what to do

![A completed review, with a launch decision still pending](produs-customer-journey/12.png)

**12. Overview after review.** Lead with customer impact, not a score. Show evidence coverage beside the recommendation: reliability and performance sampled, security, load and recovery not checked. Two of five areas is an illustrative scope count, not 40% readiness. Use the actual agreed scope rather than a fixed denominator. Keep the report and technical detail one action away.

**13. Finding detail.** Put the affected customer task, uncertainty and how to confirm it first. Offer authorized file and line references, the revision and relevant supporting evidence below. Keep contrary evidence visible. An owner can accept for investigation, dismiss with a reason or link an existing finding. Accepting an observation does not prove the defect. Deduplicate replays by stable evidence identity and suggest, rather than silently merge, uncertain matches across reviews.

**14–15. Action plan.** One row per product finding, ordered by impact on the stated milestone, with owner, evidence, acceptance criteria and next step. Items not in this plan remain visible in Findings. Draft a brief that includes reproduction steps, expected behaviour and proof to return. Let the owner preview and copy it without granting code access. Show delivery actions only for configured integrations. No service, purchase or workspace is required for this path.

![Choose the existing team or scoped specialist help](produs-customer-journey/14.png)

### 16–18 | Optional specialist delivery

1. Confirm a service, included findings and the existing or new workspace. A name-only empty workspace is valid. An included finding must be linked through an assigned service, never attached directly to a workspace.
2. Preview scope and what would be shared. Choose an existing team, a specialist, or leave the work unassigned. Do not imply availability, booking, payment or verified delivery. Never share code by default.
3. Show accepted scope, responsible person, progress and proof requested. Keep team and service editing available. On removal, preview the impact and require reassignment or explicit exclusion. Excluding a finding does not resolve it. Re-inclusion restores the link, not a duplicate finding.

### 19–21, 23, 26–27 | Prove the change and make the decision

- **19 → 26:** Compare the same product, repository, failure case and acceptance criteria against a later revision. Reuse existing proof without an AI charge. A new run requires fresh scope and cost confirmation. A human reviewer inspects the proof and can accept, request more work or mark it unverifiable. Record who decided, when and against what evidence.
- **20:** Show fixed, still open, new, reopened and unverified separately. Missing or incomparable results are unverified. A disappeared observation, a completed service or a newer commit is not evidence of a fix. Keep the original report intact.
- **21 and 23:** Let owners compare immutable reports, preview a customer-safe summary and revoke access. Expiring links are a proposal until enforced server-side. The public summary excludes code, repository paths, internal notes, credentials, private evidence links and team-only information. Check access at read time. Do not rely on hiding fields in the browser.
- **27:** Only after the missing checks have separate supporting evidence does a named owner get the pilot decision. The decision is tied to a version, audience and milestone. Proceed or hold records the owner's decision, never deploys software. A new version must not inherit approval.

**24. AI opportunities** stays available for exploring new product features. It does not change readiness, trigger a code review or start a service engagement.

### 28–30 | Phone layouts and shared presentation

![Phone sequence for result, evidence and action](produs-customer-journey/29.png)

Keep the existing striped mark, warm primary action, dark text and light work surfaces. Use a single page title, short impact statements and text labels alongside status icons. Keep secondary options in context, not in a second row of tabs. The assistant opens on demand and closes back to the same task. It never overlays the primary action.

On phones use a single column, visible Back, an accessible drawer and one bottom action with space reserved for it and the keyboard. Show coverage directly after the conclusion. Technical evidence expands in place or opens a dedicated view. Support keyboard navigation, visible focus, readable contrast, reduced motion, labelled controls, non-colour status cues, announced progress and at least 44-pixel touch targets. Test 320, 390, 768, 1366 and 1440 pixel widths, long names and 200% zoom.

## 5. Implementation sequence after approval

### One assessment, multiple surfaces

Use existing records first. Add missing links or projections only after checking the branch selected for implementation. Derive the following server-side and reuse them on Home, Overview, Reports and authorized summaries:

| Concept | Minimum information and rule |
| --- | --- |
| Assessment | Product, milestone, source snapshot, requested objectives, consent and run identifier. Track requested, running, waiting, partial, completed, stopped and failed independently of launch status. |
| Evidence coverage | Per objective: method, scope, completed result, freshness and proof reference, or why it is unknown. A saved summary alone is not evidence. |
| Observation and finding | Retain original observation, source attribution, owner decision and one stable product finding. Separate suspected impact from confirmed blocker and track existing service links. |
| Resolution | Owner, acceptance criteria, comparable baseline and new proof, reviewer and decision. Delivery and verification are independent. |
| Launch decision | Milestone, revision, reviewed evidence, exceptions, accountable owner and time. No implicit carry-forward or automatic deployment. |

**Decision rules.** No usable evidence → Not assessed. A confirmed in-scope blocker always remains visible, even if coverage is partial. Otherwise missing, outdated or incomparable required evidence → Incomplete. Separate non-blocking improvements from blockers. Only when all required evidence is available and no unresolved blocker remains may the UI say **Ready for human review**. Neither a successful AI run nor an empty findings list authorizes launch. When the server cannot establish the state, show unavailable and a safe recovery action.

**Next action priority.** Resume an outstanding owner decision or existing review first. Otherwise address a known blocker or review returned proof, inspect a consequential observation, gather missing evidence, or record the human decision. An empty product starts at Check my product. Keep other actions accessible without presenting multiple competing primary buttons. No recommendation based on purchasing a service.

### Release gates

| Order and owner | Build | Required proof before advancing |
| --- | --- | --- |
| P0 · Product API and reporting | Shared assessment projection, canonical source connection, truthful empty/error states. Remove unsupported scores and service recommendations. | Zero completed checks, a summary-only record, partial results and an inaccessible source never show green readiness. Home, report and share agree. |
| P1 · Owner experience | Sample and access, draft/resume, product rail, contextual help, direct assessment entry and phone shell. | New and returning owners reach the correct product. All existing deep links, history and Back pass; no accidental signup or duplicate workspace. |
| P2 · Review team | Evidence selection, GitHub return, consent, availability, progress, results and saved-findings path. | Exercise authorized public and private paths, denied scope, disconnect, cancellation, offline return, duplicate submit and delayed final answer. One approved start maps to one run. |
| P3 · Findings and delivery | Owner triage, deduplication, priority list and developer brief first. Then service-owned workspaces and people. | Same observation replayed twice creates one item. DIY works without a service. Service removal and re-inclusion preserve history. No automatic purchase or access grant. |
| P4 · Verification and reporting | Comparison, proof review, history, safe sharing, milestone decision. | Test all five comparison outcomes, stale evidence, cross-owner denial, expired/revoked sharing and changed revisions. A verified fix never approves a release by itself. |
| P5 · Product team | Observe real users, fix points of confusion, expand incrementally. | Review pilot results before wider access, billing, new marketplace features or additional review modes. |

Ship the truth correction independently of the visual redesign. Use synthetic fixtures first, then an isolated owner cohort using feature flags. Preserve compatibility with old URLs and existing reports. Check migrations against a restored copy; use additive changes and keep old read paths until parity. Roll back new navigation independently of assessment correctness. If a projection fails, fall back to an explicit unknown state, never the old unsupported readiness score. New live provider tests, spending and public access require separate authorization.

### Usability pilot and go/no-go

Proposed usability targets, **not measured results**: observe ten product owners and three small agencies. Ask owners to assess a first pilot, explain what was not checked, send a brief, and determine whether a change is enough to proceed. Ask agencies to scope work, return proof and share the result without exposing source.

- At least eight of ten owners find the first review action within 30 seconds without coaching; at least eight can create an actionable brief unaided.
- All participants distinguish a completed review from launch approval. Any mistaken approval, exposed private evidence or unexpected paid start blocks rollout.
- At least two agencies complete the scoped handoff and proof return without help. Record where the third gets stuck.
- Track sample-to-start, authorized start-to-saved recommendation, time to first action, brief vs specialist choice, proof-return and repeat verification. Separate user abandonment from authorization, capacity and provider failures. Collect event names, timings and non-sensitive state only; no source, prompts, emails or report text.

**Approval requested:** the outcome-first product overview, one assessment entry with three distinct modes, an independent DIY route, and a separate human release decision. Approving this design is not approval for a public launch.

### Related ProdUS plans

- [Owner journey](OWNER_JOURNEY_UI_UX_REDEFINITION.md) and [refactoring playbook](OWNER_UI_UX_REDEFINITION_REFACTORING_PLAYBOOK.md)
- [Diagnosis to action](DIAGNOSIS_TO_ACTION_LOOP_PLAN.md)
- [Service-owned workspace findings](SERVICE_OWNED_WORKSPACE_FINDINGS_CHANGE_PLAN.md) and [workspace model](WORKSPACE_AS_MAIN_FIELD_CHANGE_PLAN.md)
- [Product strategy](../PRODUS_NEXT_STRATEGY_PLAN.md)
