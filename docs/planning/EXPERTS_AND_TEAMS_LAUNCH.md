# Experts and teams: a trusted path to delivery

Owner path: product or saved finding -> service and editable brief -> one
recommended lead, alternatives on demand -> request -> provider quote ->
owner agrees once and assigns -> delivery evidence -> owner verification.
Continue with your own team at every stage. No booking, billing or repository
permission follows from a match, shortlist, quote or cart conversion.

## Eligibility

| State | Visible to | New work |
| --- | --- | --- |
| Legacy badge / admin invitation | Existing participants / invitee | No |
| LinkedIn enrollment / private draft | Applicant | No |
| Submitted / changes requested | Applicant and reviewers | No |
| Verified, not opted in or paused | Applicant and reviewers | No |
| Verified, opted in, available, capacity, current offer | Eligible if pool off | Only offered services |
| Same plus admin curated | Eligible with pool on or off | Only offered services |
| Suspended, revoked, material profile edit or expired | Existing commitments only | No |

Start curated-only. Empty means no matches, not an excuse to show applicants.
Admins can invite registered launch partners privately and pre-vet before
launch. The recipient completes enrollment and chooses to participate.
Do not infer sign-in from a profile URL, linked account, browser flag or
editable metadata. Preserve existing user roles. Login uses the existing
[Supabase LinkedIn OIDC flow](https://supabase.com/docs/guides/auth/social-login/auth-linkedin).
Enrollment checks the authenticated session and recent provider sign-in on the
server. LinkedIn is authentication, not professional vetting.

## Implementation sequence

1. Store private offers, independent admin review decisions, invitations,
   audit and pool mode. Require a named verified individual lead for teams.
2. Enforce the same checks on discovery, indexed data, offers, package
   matching, new contacts, selections, quotes and assignments. Never treat
   AI text, a team join, or an old index as current authority.
3. Match only providers covering the concrete service scope. Rank by fit,
   relevant experience, stack overlap, timing, capacity and price. No paid
   boost. Disclose uncertainty. Allow quote-only work. Never convert currency.
4. Carry the owner's brief and proof criteria to the provider, not private
   product context. Accepting the actual quote records the named lead on
   the workspace service. Only the lead receives the request, not the team
   roster. Keep the request channel separate from workspace membership.
5. Exercise provider, reviewer, owner and negative cases. Rehearse first
   with a private, empty pool, then consenting launch partners. Check
   desktop/mobile, archives, simultaneous decisions, withdrawal, and rollback.
   All builds and tests local; no live auth or Platform changes.

## Entry points and rules

- A visitor uses `/join-experts`. A signed-in provider uses
  `/experts?view=apply`. The callback hint routes to the application, not
  enrollment. On explicit verification the API checks the authenticated
  Supabase user, JWT subject, recent OAuth authentication method, last
  identity sign-in and matching LinkedIn subject using the provider's
  [OIDC userinfo endpoint](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2).
  Missing, stale, ambiguous or mismatched proof fails closed. A historical
  account link, application URL, invite or email alone never suffices.
  Store one unique subject per user; do not store provider tokens. Never
  change the applicant's account role or transfer their existing products.
- Applicant: draft or submit an individual offer; after verification, apply
  for a managed team or a new team. List services, examples, stack, start,
  validity, capacity, participation and starting price or quote only.
  Professional review applies to these submitted claims, not an inferred
  guarantee of work quality. A material edit requires another review.
- Admin: `/experts`. Invite an existing account, inspect independent work
  examples and service expertise, validate the accountable lead, declared
  capacity, dates and pricing. Record a decision note suitable to send to
  the applicant. Verify, request changes, pause, resume, revoke or reopen.
  No self-approval. Add or remove a verified offer separately. A pause
  clears pool selection; resuming is not automatic re-curation. Decisions
  and the pool switch are audited. New invitations are pending, not joins.
- Owner: from a finding or service open
  `/experts?product=<product>&service=<service>&finding=<note>`.
  Use a saved review note ID, not a free-form finding description in a URL.
  A brief covers one to six services. Display one fit with alternatives
  available by choice, no recommendation if none qualify. The owner can
  copy the brief or continue independently. Changing the need invalidates
  the previous local selection.
- `POST /api/talent/match` checks ownership, active services, full service
  coverage, current availability, capacity, timing and same-currency
  budget. Matching ranks actual skill and prior experience word overlap,
  availability and budget fit. A focused need favors an individual;
  multiple services favor a team covering the brief with a named lead.
  Missing stack evidence is a gap. A starting price is not a quote.
  Return at most five, never pad. The separate legacy package comparison
  reports fractional service coverage, not an endorsement.
- Both parties use `/experts?view=requests&request=<uuid>`. The API scopes
  readback to sender and named lead; the lead receives only the shared
  brief, not the internal product, repository, workspace or finding IDs.
  Notifications link back to the request without embedding private evidence.
  The provider can decline, quote or withdraw. Prices are integer minor
  units in the requested currency. Only the owner agrees and chooses the
  workspace. A stale, withdrawn, expired or over-budget offer cannot bind.
  Eligibility and remaining slots are rechecked at decision time under a
  database lock. Assigned and delivered work share the lead's capacity
  across individual and team listings. No automatic onboarding of other
  contributors. Do not add an unverified team roster to any assignment.
- Delivery: provider submits evidence; owner requests changes or accepts.
  Opting out of new work does not hide agreed work. Delivery acceptance
  restores capacity but does not verify a finding. Keep the original
  finding and product-side verification distinct. No purchase, contract
  signature, repository permission or workspace membership is implied.

## Role-specific experience

All routes use the existing account. A product owner can offer services
without changing roles or losing products. The view parameter controls
navigation only. The server checks identity and permissions on each operation.

| Audience | Entry | What they see |
| --- | --- | --- |
| Product owner | Product overview, finding or `/experts` | One eligible provider, reasons and gaps, alternative offers on demand, editable brief and own-team route. |
| Applicant | `?view=apply` | Profile, expertise and availability steps with a live preview. Drafts stay private. LinkedIn sign-in, professional review and pool selection are different states. |
| Expert | `?view=workspace`, `opportunities`, `engagements` | Incoming briefs and quotes, work in progress, evidence and outstanding decisions. |
| Expert or lead | `?view=rates`, `reputation` | Offer dates, capacity, pricing and visibility. Counts reflect accepted deliveries for that lead and listing, not ratings. Owner feedback is private. |
| Lead or member | `?view=teams` | A lead manages listings and pending invitations. Invitees accept or decline. Membership exposes the team roster, not the owner's work. |
| Admin | `/experts` | Review one application at a time, filter by status and search name, lead or skills. Decisions and curated membership are separate. |

V062 connects an eligible saved finding to a single service in the brief.
Agreeing to the quote creates or links the workspace, service and tracked fix
in one transaction. Neither submitting the brief nor accepting delivery
marks the finding verified. Check the original finding to record verification.

V063 records each request transition in the same transaction as the change.
`GET /api/talent/requests/{id}/activity` returns newest first and requires
the original sender or the named delivery lead. Earlier evidence and revision
requests remain readable after resubmission. For older requests only the
known initial contact date is backfilled. No inferred decisions or timestamps.

## AI boundary

The editable brief takes the recommendation and verification criteria from
the selected finding and the stack from the product. This reuses saved
review results and does not make a fresh inference. Match and assignment
work without AI. `produs.talent.assistance` is off by
default. When explicitly enabled, the owner can request a brief check via
the existing LoomAI query adapter. It sends service names, outcome, proof,
stack, due date and whether a limit exists. Review that text for sensitive
details before sending. The model may select up to three approved question
keys. Reject unknowns, duplicates and prose; show local prompts instead
without retrying. Never use generated people, pricing or fit claims.
Grounded fit reasons are computed by ProdUS. There is no new Brain task,
automatic assignment, semantic reranker or generated shortlist narrative.
Personal profiles are excluded from knowledge export and allowed retrieval
namespaces. Upsert is not deletion: retire previous profile indexes and
cached suggestions with the operator before enabling any broader retrieval.

## Launch and recovery

1. Back up the database. Rehearse Liquibase through V063 on a disposable
   copy. No demo badges, old verifications or contact records become
   approved network listings. Expect an empty pool. Keep new AI assistance off.
2. In a controlled environment check the LinkedIn OIDC redirect allowlist,
   Supabase URL and anon key, normal owner sign-in and account continuity.
   Verify provider token availability and full identity timestamps on an
   actual LinkedIn callback. Test a second account and a different provider.
   If sign-in proof is unavailable, stop enrollment rather than trusting a link.
3. Invite consenting partners and process applications through the admin
   queue. Confirm unlisted before curation, visible after selection, and
   hidden after opt-out. Recheck personalized views after pool changes.
4. Rehearse an individual and a team with a real proof requirement.
   Race two agreements for the last place and verify only one succeeds.
   Include a saved finding and verify one product-side task after agreement.
   Check changed dates, pool removal and accepted work after withdrawal.
5. Roll back visibility by keeping curated-only ON and removing or pausing
   the affected offers. Switching OFF broadens eligibility; it is not a
   kill switch. Keep historical requests, decisions and assignments. Never
   restore a public legacy discovery route without the eligibility guard.

## Local verification

- `TalentTest`: nine offline cases, including OAuth identity, invitation,
  self-approval, resubmission, team/lead and pool eligibility, revoked
  quote, unrelated owner, delivery revisions and controlled AI fallback.
- `JourneyTest`, `LoomAIIntegrationControllerTest` and
  `ProductizationWorkflowIntegrationTest#ownerCanRunProductizationWorkflowWithMockedPlatformData`:
  35 additional checks, including a delisted proposal rejected before
  acceptance. TypeScript no-emit passed.
- `TalentBrowserTest`: real local PostgreSQL, migration, HTTP and Next UI.
  Local test identities and seeded provider enrollment only. Application,
  review, pool, expert match, request, quote, assignment, delivery and
  accepted-state reload passed. Verified no additional workspace member.
  Captures at 1360 and 390 pixels and overflow checks at 320. Also covers
  team application, review, curation, lead invitation and member acceptance.
  The separate `ReviewFlowBrowserTest` exercises the saved finding,
  owner agreement, workspace, service lead and verification handoff.
- Reproduce using a fresh local PostgreSQL database owned by
  `produs_local`, local test profile only, UI on loopback with mock auth.
  From backend run `JOURNEY_UI_PORT=3497 mvn -Dtest=TalentBrowserTest -Dprodus.local.talent=true -Dprodus.test.port=55643 -Dprodus.test.db=<fresh_database> test`.
  Set `TALENT_OUTPUT` for the screenshot directory.
- Not certified here: hosted LinkedIn, live LoomAI responses, legacy
  remote index cleanup, concurrent Postgres contention, payment, or live
  deployment. Partner invitations are in-app for existing accounts only.
