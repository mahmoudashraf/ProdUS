# External collaboration: from a profile to a shared product outcome

**Status:** Implemented locally: shared milestone contributions, joint handoffs, peer profiles, private team creation, open roles, moderated knowledge exchange, opt-in release checks and named team quotes. LoomAI support below is a design proposal, not a dependency or a claim of live integration. No hosted rollout.
**Baseline:** ProdUS main, 27 December 2026. Read-only demo walkthrough with a signed-in external applicant. Code paths below are relative to this repository.

## Product decision

Make the unit of collaboration **one outcome on one product**, with named people, a way to work together and a way to prove the result. An expert should get value here even before anyone buys a service. Do not build a separate social feed, another profile system or another task board.

A person should be able to say:

- **I can help:** show a worked example, answer a question or join a team without having to sell a solo service.
- **I need a teammate:** name a missing skill, try working together on a practice problem and invite the right person.
- **I have a product:** bring people I know or find a suitable expert/team, agree the outcome, see who is doing what, and verify the result.
- **We built this together:** keep a private record of each contribution and optionally share a safe, credited lesson.

The first shared-delivery release should prove **two external people contributing different pieces of evidence to the same product milestone**. It should work with a known teammate and no public directory, AI, paid listing or new domain.

## Start small: the release check

Start with one practical question: **What needs to be true before this change can go live, and who can help check it?** A release check names a user outcome, a few steps and the evidence to return. It is a conversation starter, not an automated test or readiness score.

| First layout | User action | Source of truth |
| --- | --- | --- |
| Work | Open the request needing attention, see the outcome and proof expected, quote or submit evidence. | Existing requests and owner responses. No inferred product details. |
| Teams | Review incoming invitations, open the right team, invite a known person to help check a change or start a team application as a verified lead. | Existing memberships, private invitations and application review. |
| Knowledge | Choose a check for a critical user journey, slow requests or release recovery. Copy it, draft a teammate invitation, or start an editable service brief. | Small built-in examples, not private stories or fabricated recommendations. Only a known check key travels in the URL. |
| My profile | See who I am, what I can contribute, credentials, offer visibility and team listings. Use the existing editor. | Private talent application, not a new public directory. |

Keep Find help at the product and in the owner navigation. Keep existing links for rates, requests, delivery history and vetting. Start with a reviewed list of checks, not a publishing system. A template is never sent on selection; the sender edits the text and uses the normal action. No gateway expansion, new role, model call or schema change for this layout.

**Shared contributions:** the product owner invites named experts to one milestone. This is a voluntary evidence collaboration, not a new paid agreement. Paid work still uses the quote route. The owner explicitly shares the milestone title, the personal task and proof expected, not the workspace, private notes, other submissions or the source repository. Each expert accepts independently, submits evidence, and can revise it in response to owner feedback. Only the owner can verify. Optional joint delivery uses separate shared notes.

**Layout acceptance checks:** follow a check into both draft forms, edit before sending, test an unknown check and a saved finding, keep private invitations separate from product access, and check a real empty state as well as a loaded request. Validate desktop, phone and 320 px widths. Retain direct links and keyboard access. Never show delivery acceptance as release verification.

### Local verification, 27 December 2026

The [browser journey](../../frontend/scripts/talent-flow.cjs) ran with isolated PostgreSQL, the test Spring API, Next.js and local identities. Desktop (1360 px), phone (390 px) and narrow phone (320 px) passed layout checks. The run covered application, private review, vetting, matching, quote, assignment, evidence, acceptance, team formation, invitation and reopening the roster. No additional workspace participant was created. A pending applicant could not see Start a team. A release check prefilled editable outcome and proof fields and an invitation note. An unknown key left the brief blank. TypeScript and 14 owner-home tests passed.

### Shared contributions: implemented locally

The [owner view and expert work view](../../frontend/src/features/platform/talent/Contributions.tsx) share one [backend](../../backend/src/main/java/com/produs/talent/Contributions.java). This is the first slice of shared delivery, not a public directory or a second team membership system.

1. **Owner:** Product > Workspaces > milestone > Invite expert. Choose a vetted, opted-in teammate or an eligible individual from the provider pool. Specify one task and the proof to return. Repeat for the second person. Pending invitations do not reserve capacity.
2. **Expert:** Work > Milestone contributions, or open the private notification. Accept or decline. Acceptance checks the original profile revision, current eligibility and remaining capacity. It consumes one slot shared with commercial work. Each participant gets their own invitation, evidence, feedback and aggregate progress only.
3. **Owner:** Check the original evidence. Verify with a note or request specific changes. A revision creates another history entry. Refresh the milestone to see new submissions. Reviews are independent: returning one submission does not undo a different expert's verified result.
4. **Close the loop:** Verification releases the slot and leaves a read-only record in the expert's Work view. Before verification, removal or withdrawal ends access and keeps history with the owner. Milestone acceptance, release, payments and repository access are all separate.

[V066](../../backend/src/main/resources/db/changelog/V066__milestone_contributions.sql) stores the invitation and ordered evidence/decision history. The API under `/api/talent/contributions` supports owner GET/POST `/milestones/{id}`, expert GET `/mine`, and participant POST `/{id}` with a revision. Neither party needs a general workspace grant. No shared discussion, file uploads or cross-contributor browsing in this slice.

**Evidence:** The [three-session browser test](../../frontend/scripts/milestone-contributions.cjs) creates one reports milestone, two vetted test experts and distinct tasks. Both accept and submit; the owner verifies the timing check, requests missing export totals, then verifies the revised export. Reload shows both verified and the milestone still in progress. The test also checks that neither expert can open the owner's board or workspace, see the other's proof or approve it. Run the local `TalentBrowserTest` harness against an empty, isolated test database with `-Dprodus.local.talent=true -Dprodus.local.contributions=true`; omit the second flag for the original provider journey. Use local test identities only.

These checks do not validate live LinkedIn, an AI response, lesson publishing, or a production rollout. Review the demo gateway for the specific routes above before any deployment.

### Joint handoffs: implemented locally

The owner can leave any contributions independent. For two already accepted contributions, **Set up handoff** names a lead and a reviewer and asks for a separate shared goal. Neither sees the other's name until both agree. Only this pair and the owner can add shared notes. No task text, individual feedback, product identifiers or files are copied into the thread.

1. Lead passes a note. Reviewer returns it with a specific request or completes the peer check.
2. Both submit their own evidence privately. The lead delivers one combined summary. The owner can return the summary to the lead or accept it once. If the owner returns private proof while the summary is pending, the delivery reopens without disclosing private feedback.
3. The owner verifies each contribution separately. Acceptance of the summary does not verify evidence or complete the milestone. A member can leave, an owner can close the handoff, and independent work can continue. Removing a task closes its live thread. Owners retain history.

[V068](../../backend/src/main/resources/db/changelog/V068__milestone_handoffs.sql), [server](../../backend/src/main/java/com/produs/talent/MilestoneHandoffs.java) and [UI](../../frontend/src/features/platform/talent/Handoffs.tsx) implement this on the existing milestone and Work screens. Each action checks role and revision under the existing decision lock. This is a voluntary pair, not a paid subcontract, automatic assignment or a grant to all members of either team.

The local contributions browser journey above now includes both consents, handoff, joint review, separate proof and subsequent owner verification. It asserts a single accepted delivery, two verified experts, three submissions and no additional workspace members. The focused tests cover withdrawal, unauthorized access, wrong actor, stale decisions and rework.

### Peer teams: implemented locally

The [profile](../../frontend/src/features/platform/talent/PeerProfile.tsx), [role board](../../frontend/src/features/platform/talent/Roles.tsx) and [Teams](../../frontend/src/features/platform/talent/Teams.tsx) use the [peer API](../../backend/src/main/java/com/produs/talent/PeerTeams.java) and [V067](../../backend/src/main/resources/db/changelog/V067__peer_teams.sql). The commercial marketplace and accepted work remain separate.

1. A vetted individual previews the small peer profile and opts in. Permission to receive invitations is separate. Paid discovery does not enable either setting. A new application version needs renewed peer consent.
2. Create a private team without advertising it for hire. Invite a known registered contact or open a role with timing, skills and terms. A matching email on its own no longer claims an old invitation.
3. A peer applies, or the lead contacts someone who opted in. The other person can respond in context, decline, mute or report. Either can offer a fixed 15-minute practice exercise, started by the other, using only fictional orders. Practice is optional, either person can leave, and it does not create membership, a credential or customer work. The lead can close a role; a reviewer can inspect reports. A filled opening leaves discovery.
4. Both parties must agree. Joining records a role on the roster, not a verified team listing, customer access, work, payment or permission to inspect other members' details. The successful applicant has a private membership receipt and a direct route to that team. A commercial offer still needs a separate review.
5. A vetted individual can opt in to milestone invitations from existing teammates alone. This only appears in the owner's contribution picker, never in paid discovery. Each person must be the lead or a consenting peer member of the same active team, not just an internally added employee. A current profile, consent, availability, block list and remaining capacity are checked on invitation and acceptance. Paid work and voluntary work share one capacity limit.

The [browser test](../../frontend/scripts/peer-teams.cjs) runs via TalentBrowserTest with `-Dprodus.local.talent=true -Dprodus.local.teams=true`. It uses a real local API, disposable database and two independent test identities. It covers profile preview, private creation, role discovery, application, private messages, acceptance, membership, resize and keyboard navigation. The original provider and quote journey remains a separate regression. No production identities or hosted services used.

### Knowledge exchange: implemented locally

Keep release checks as the first tab. [Questions, examples and My posts](../../frontend/src/features/platform/talent/Exchange.tsx) share the existing Work, Teams and profile navigation. The [API](../../backend/src/main/java/com/produs/talent/Knowledge.java) and [V069](../../backend/src/main/resources/db/changelog/V069__peer_knowledge.sql) separate publication, consent and private use.

1. **Question to collaborator.** A verified, opted-in peer asks a question in a service channel. A moderated answer inherits its question's audience and version. A lead can invite the author only to an eligible opening, with the same contact, timing, block and capacity checks as Teams. A reader gets the credit, not an open contact list. Membership still needs agreement. Neither answering nor joining grants access to a customer.
2. **Private work to example.** After joint acceptance and individual verification, the owner can write a separate lesson from scratch. No private field, evidence or attachment is prefilled. Both experts must approve the exact text, audience and their credit; a change withdraws the previous version and clears approvals. A peer can also write a solo example. Publication requires an independent moderator. Use invented inputs: moderation is human, not an automated guarantee of redaction.
3. **Publication to reuse.** Readers see only posts permitted for verified peers or all enrolled members. A product owner can [copy checks](../../frontend/src/features/platform/talent/SavedChecks.tsx) into a private open milestone, adapt the wording and track progress with credit. These checkmarks do not verify a person or the milestone. No customer or product identifier is shared back with the author. Withdrawing or changing the source hides the old copy including edits; deleting a copy does not change the source.
4. **When something is wrong.** A contributor may decline or withdraw; readers can block or report. Reports hide a post during review. An independent administrator can publish or request changes. A different moderator considers appeals. Appeals cannot override missing contributor consent. Private delivery history is independent.

Run [the four-session browser journey](../../frontend/scripts/knowledge.cjs) through `TalentBrowserTest` with `-Dprodus.local.talent=true -Dprodus.local.contributions=true -Dprodus.local.knowledge=true` on a fresh test database. It exercises a question, answer, invitation, joint delivery, proof revision, approvals, publication and saved checklist with separate local identities for the two experts, owner and moderator. Check persisted counts and access denials as well as desktop, mobile and narrow phone layouts. These local identities do not test LinkedIn, the hosted gateway or a model.

The local four-session run verified three published posts, four approvals, one filled role, two contributors on one milestone, one joint acceptance, three submissions including the revision and zero extra workspace members. Checklist progress survived a reload; a contributor's request for the owner's private checklist was refused.

### Discover a product need: implemented locally

An owner can still choose a match directly, continue independently, or look for a team through [release checks](../../frontend/src/features/platform/talent/Opportunities.tsx). This is not an open jobs feed. [V070](../../backend/src/main/resources/db/changelog/V070__release_opportunities.sql) stores a private brief separately from the fields used for discovery. The [server](../../backend/src/main/java/com/produs/talent/Opportunities.java) checks permissions and eligibility on reads, replies and selection.

- **Find help > Find a match > Invite interest instead.** Preview a standard release check, services, audience, delivery date and budget or currency for a quote. No free text, product or owner identifier, source finding or custom evidence is sent to the board. Publish only if that template is a fair description. Close the check from My checks. One open check per product and set of services; dates are limited to the next 90 days.
- **Work > Open release checks.** The provider can respond as one eligible listing, or withdraw. An expert cannot represent their team without being the eligible lead. Curated-only policy, audience, blocks, available capacity, service coverage, timing and comparable starting price apply. No private request is created when someone signals interest.
- **My checks.** Review eligible responses with reasons and gaps. Sending the private brief to one chosen provider closes discovery and creates a single normal service request. The original finding and optional tracked fix stay on the owner side. A new quote and the existing agreement flow are still required before assignment; the board never books work or grants workspace access.

The provider browser test exercises this alongside the direct route. It checks that a vetted lead with two listings can only respond as the team to a teams-only check, that private fields are absent from the API response, and that sending creates a single request with no workspace assignment. Backend cases cover withdrawal, stale decisions, profile suspension, duplicate reply, wrong owner and repeated send.

### Named team quotes: implemented locally

Keep a single service agreement. Use a milestone invitation for voluntary contributions, or the existing quote for paid work. A team does not need a second workspace, a team-wide customer login or a new payment system.

| Actor | Decision | Limits |
| --- | --- | --- |
| Teammate | Join a team, then in Teams explicitly offer the services common to the team and my reviewed profile. | Membership alone does not offer my work. A solo listing is unnecessary. Opt-in is for one team with its current offer and my reviewed profile. Disabling it cannot be reversed to revive an old proposal. |
| Lead | See uncovered services in Teams. Recruit via Open a role. Choose who covers each requested service and write the role, evidence and pay terms for that person. | Only reviewed, available, consenting roster members may be selected. The usual curated policy applies, including to named contributors. Leave out private client data: the teammate sees exactly the role text the lead writes. |
| Owner | Compare eligible teams, including possible coverage for each requested service. Send a private request to one lead. | An uncovered required service excludes the offer. The shortlist is not a commitment. No unselected roster, contact details or private profile are returned. |
| Teammate | Review each proposed part under Work. Agree or decline. Withdraw before assignment. | No owner or product identifier, original brief, total, workspace, customer evidence or other roles. The last agreement releases the quote to the owner. A decline ends the proposal; changing people or terms requires a new quote. |
| Owner | Check the named team, scope, total, due date and workspace. Agree once. | Assignment rechecks coverage, lead, membership, offer, expiry, blocks, policy and capacity under the decision lock. One request consumes one opening per person across all their teams and solo work, even if that person covers multiple services. No workspace membership, repository access or payment is created. |
| Team and owner | Each named contributor sends proof for their part. The lead submits the combined evidence. The owner requests changes from the lead or accepts. | Accepted work retains its people and proof independently of future listing visibility. The lead remains accountable for revisions. Acceptance releases capacity; it does not certify the milestone, mark the original finding fixed or authorize production. |

[V071](../../backend/src/main/resources/db/changelog/V071__team_coverage.sql), [coverage rules](../../backend/src/main/java/com/produs/talent/TeamCoverage.java), [service agreement](../../backend/src/main/java/com/produs/talent/TalentRequests.java) and [role controls](../../frontend/src/features/platform/talent/Coverage.tsx) share the existing request state machine. Direct solo and lead-only quotes skip team confirmation. No new public directory. The [browser journey](../../frontend/scripts/team-coverage.cjs) runs through TalentBrowserTest with `-Dprodus.local.talent=true -Dprodus.local.coverage=true` on a disposable database. It uses two distinct expert identities and a product owner. The approval and enrollment fixtures are local. Screenshots and example measurements are test data.

## Before this layout: journey audit

| Journey step | What I found | What still breaks the journey |
| --- | --- | --- |
| Join as an expert | The signed-in applicant saw LinkedIn confirmed, a submitted application marked **Under review**, and Edit application. The existing owner account can also offer help. | The application form doubles as My profile. There is no clear next step for meeting peers or contributing knowledge while waiting. |
| Build a team | My teams has memberships and incoming invitations. A lead can invite by email, manage a roster and apply for a listing. The talent server requires a verified individual lead to create a team offer. | With no memberships, the observed Teams page links only to **Open expert profile**. There is no route there to find an opening or a collaborator. Team formation and a commercial listing are too closely coupled. |
| Discover opportunities | The expert workspace shows requests, work, teams, rates and accepted deliveries. | Opportunities currently means **Awaiting your quote**, not available work, open roles or invitations to contribute. Desktop and the mobile Expert menu both omit the separate network features. |
| Share knowledge and meet peers | The Expert Network has screens and handlers for role posts, join requests, channels, comments, messages, trials and notifications. | On demos, direct navigation to `/expert-network/formation` and `/expert-network/channels` rendered the pages but returned **Could not load openings** and **Could not load channels**. The inspected gateway admits assignments, not the corresponding network APIs. Some legacy views also exclude `PRODUCT_OWNER` users, including external applicants using their existing account. |
| Find help for a product | Matching accepts services, outcome, proof, stack, date, budget and an optional finding. It filters eligible offers first, returns up to five, and supports no match. Quote and delivery flows already exist. | The match is for an offer and lead. It does not prove that a named set of available teammates can cover their parts. There is no equivalent journey from a team gap to an expert. |
| Contribute to one product | Workspace participants, service owners, discussion, milestones, evidence and finding verification already exist. A quote can create or reuse a workspace, assign a service lead and link a tracked fix. | **A service owner is deliberately not a workspace participant.** The request is between the owner and lead. Membership or accepting a quote does not give a second contributor a scoped place to complete their part. Adding everyone as full participants would expose too much. |

**Evidence limits:** The current applicant was not approved, impersonated or promoted. The empty state and two failed network reads are live observations, not proof that every role or network route fails. The role, assignment, policy and API observations come from code and the current demo routing policy. Prior local tests cover hiring and a team invitation separately, not two people jointly delivering a product outcome live.

## A complete example

Illustrative scenario, not a finding about an actual repository: a booking product owner wants customers to finish a booking on a small screen. The success check is a completed test booking with a visible confirmation and no lost selections.

1. **Maya, a designer**, shares a worked example about keeping form progress. **Sam, a frontend engineer**, replies with a way to test it. Maya sees Sam's credited example and availability, not a private email or customer list.
2. Maya is looking for a frontend partner. She opens a role, or invites Sam directly from the answer. They try the flow on an invented form, each opting into the short exercise. Either can stop. No client work or access is involved.
3. They form a team. Maya leads; Sam opts into team work only. They map the design and implementation responsibilities to named members. Selling as a team requires a separate reviewed team offer.
4. **The owner** can bring this known team, invite named contributors privately, or compare eligible offers for the same brief. The team fit explains who covers each part, what is still unknown and when they can start. No suitable team? Keep the brief, do it internally or open one role.
5. Maya proposes the plan. Sam agrees to his part. The owner sees the scope, people, deadlines, access, proof and price if applicable. One agreement activates the exact plan. A quote is not required for an explicitly agreed non-commercial collaboration.
6. Maya attaches a flow diagram. Sam sees that dependency, adds a small-screen recording and asks for review. Both contributions appear on the **same milestone**, including after reopening on another device. An unrelated teammate sees neither.
7. The lead submits the combined delivery. The owner can request a revision, accept the delivery and separately verify the original booking check. Only a passed check can mark a linked finding verified.
8. With permission, the pair share a short, anonymized checklist. A future contributor can reuse it on another product without seeing the first product, participants, screenshots or files.

## One user experience

Keep the current signed-in account and the owner's product navigation. Make `/experts` the collaboration entry point. Show the same identity when moving between owning, leading, contributing and learning. The server returns the available actions for this person and context; a global role switch is not the answer.

| Destination | First view and primary action | Preserve existing destinations |
| --- | --- | --- |
| **Work** | What needs me next: invitation, question, quote, dependency, proof or review. Group by product and outcome. | Current expert workspace, engagements, requests, deep links, assignments. Call incoming quotes **Requests**, not open opportunities. |
| **Teams** | My teams, pending invitations, open roles. Empty state gives **Find a team**, **Start a team** if eligible, and an explanation when not. | Roster, invitations, join requests, private team room and separate listing settings. |
| **Discover** | People, teams, open roles and shared product briefs. Start with the capability needed; show people available to collaborate. | Keep **Find help** in the product/finding, already prefilled. Preserve comparison, own-team and manual paths. |
| **Knowledge** | Service-specific questions, worked examples, unanswered requests and saved checklists. | Existing channels, tags, replies and helpful feedback. Keep private project discussion separate. |
| **Profile** | Real profile with the next appropriate action and **Preview as**. Show availability for teaming separately from solo offers. | Profile wizard, review status, requests for changes, rates, availability, visibility and credited work. |

Use the existing header for inbox and notifications. Preserve older links by taking users to the same authorized content, not to a second identity or navigation shell. The first mobile layout exposes four direct destinations instead of hiding them in a selector. Discover stays in Find help until there are real openings to show.

### Layout to prototype

| Screen | Desktop | Mobile |
| --- | --- | --- |
| Expert profile | Existing photo and cover header, headline, relevant trust and availability. Work examples, contributions and teams below. Context action beside the profile: Edit, Invite to role or Ask about work. | Compact header with wrapping labels, one action, tabs for Work, Teams and About. Tap a name to inspect the profile; Back restores the brief, search or thread. |
| Team home | Team profile above a roster organized by responsibility. Highlight the uncovered role next to the people already committed. Tabs for Work, People, Open roles and Lessons. | Summary and missing role first, then the same tabs. Role detail opens a full-width invite or join flow, not a wide table. |
| Product collaboration | Outcome and proof at the top. Work and contributions in the main column. People, gaps and dependencies alongside. Open a scoped discussion for the selected item. | Outcome, My contribution and next dependency first. Switch between Work, People and Proof. Open discussion from an item. Keep Add evidence reachable above the keyboard. |
| Find help | One best fit with named coverage, gaps, quoted cost or **Request quote**, and alternatives on demand. | One fit at a time. Compare vertically using the same fields, with a persistent way back to the saved brief. |
| Knowledge | Filter by service, then browse questions and worked examples. Answer, save or invite the author in context. | Question first, replies below. Save as checklist and contact actions use an accessible action menu. |

Design against real edge states: long names, no photo, no matches, waiting for a response, unread changes, permission removed, offline and failed loads. Do not make a failed fetch look like an empty community. Support keyboard navigation, visible focus, labelled states without color dependence, reduced motion and no horizontal overflow at 320 px.

## UI reuse: restore the profile instead of creating another one

The richer profile components are **already used elsewhere**. The new talent experience uses lightweight identity rows instead. Reuse the visual components, not legacy permission assumptions, public data payloads or competing save paths.

| Current asset | Decision |
| --- | --- |
| [ProfileHeroPanel](../../frontend/src/features/platform/ProfileHeroPanel.tsx), [ExpertProfileStudioPanel](../../frontend/src/features/platform/ExpertProfileStudioPanel.tsx), [TeamProfileIdentityPanel](../../frontend/src/features/platform/TeamProfileIdentityPanel.tsx) | Use the shared hero for private expert and team pages. Extract useful fields and preview layout, not the old public-listing toggle. Add neutral, pending and paused status treatments; the current hero always renders status as success. Never fall back to an email in peer views. |
| [PublicProfileHeroPanel](../../frontend/src/features/platform/PublicProfileHeroPanel.tsx), [PublicExpertProfilePanel](../../frontend/src/features/platform/PublicExpertProfilePanel.tsx), [PublicTeamProfilePanel](../../frontend/src/features/platform/PublicTeamProfilePanel.tsx), [PublicProfileFocusNav](../../frontend/src/features/platform/PublicProfileFocusNav.tsx) | Reuse the read-only presentation for peer and owner preview with one authorized profile projection per audience. Do not make a profile public just to show it to an invited peer. Keep one visual identity across previews, search and work. |
| [ProfileSection](../../frontend/src/layout/MainLayout/Header/ProfileSection/index.tsx) | This is the account menu. Add a route to My profile where appropriate; keep account settings and sign-out here. It is not the expert profile. |
| [Talent identity components](../../frontend/src/features/platform/talent/Network.tsx), [application](../../frontend/src/features/platform/talent/Apply.tsx), [teams](../../frontend/src/features/platform/talent/Teams.tsx), [vetting](../../frontend/src/features/platform/talent/Vetting.tsx) | Keep Person, Identity, Tags and availability for compact rows. Link avatars and names to permitted profiles. Keep the private three-step wizard as the edit and submit path, with review feedback separate from the profile. Map existing identity, offer, team and credit data rather than cloning it. |
| [TeamProfilePeoplePanel](../../frontend/src/features/platform/TeamProfilePeoplePanel.tsx), [TeamHome](../../frontend/src/features/expert-network/TeamHome.tsx), [formation](../../frontend/src/features/expert-network/NetworkFormationPage.tsx), [join requests](../../frontend/src/features/expert-network/NetworkJoinRequestsPage.tsx) | Compose the existing roster, invitation, role post and application surfaces into Teams. Replace email-driven discovery with profile IDs and audience-safe display names. Keep a private invite path for known contacts. |
| [Directory](../../frontend/src/features/expert-network/NetworkDirectoryPage.tsx), [profile actions](../../frontend/src/features/expert-network/NetworkProfileCards.tsx), [network profile](../../frontend/src/features/expert-network/NetworkExpertProfilePage.tsx), [Find](../../frontend/src/features/platform/talent/Find.tsx) | Reuse search, selection and comparison. Remove the owner-only dead end and derive peer actions from server capabilities. Never reveal a private email to make an invite button work. |
| [Channels](../../frontend/src/features/expert-network/NetworkChannelsPage.tsx), [messages](../../frontend/src/features/expert-network/NetworkMessagesPage.tsx), [trials](../../frontend/src/features/expert-network/NetworkTrialsPage.tsx) | Extract relevant controls into Knowledge, contextual inbox and optional practice sessions. Do not expose raw legacy endpoints or run trials on a customer's work. |
| [Requests](../../frontend/src/features/platform/talent/Requests.tsx), [delivery people](../../frontend/src/features/platform/delivery/People.tsx), [discussion](../../frontend/src/features/platform/delivery/Discussion.tsx), [milestones](../../frontend/src/features/platform/WorkspaceProofMilestonesPanel.tsx), [evidence](../../frontend/src/features/platform/WorkspaceProofEvidencePanel.tsx) | Keep the commercial record and existing delivery workspace. Render the same milestone and evidence through a limited contributor view, not a second task board or a full workspace response hidden with CSS. |

Retain the existing MUI theme, responsive layout, avatar, chip, tabs, form fields, sheets, feedback and attachment controls. Use one profile field map and one edit owner for each field. Test a change to name, photo or visibility from one place and check every permitted representation after refresh.

## Collaboration rules

### 1. Identity and participation are separate

| Person or state | May do | Does not imply |
| --- | --- | --- |
| Existing product owner | Keep products and owner actions. Participate as an expert on other products after enrollment. | Automatic recommendation, self-contracting, administrative access or a second account. |
| LinkedIn-enrolled applicant, pending review | Edit a private profile, preview it, read approved knowledge and prepare a team draft. See review status and next steps. | Public discovery, paid work, expert badges or client access. |
| Vetted expert opted into teaming | Accept or decline peer invites, contribute to moderated discussions, open roles or apply, including team-only availability. | A solo commercial offer, curated membership or automatic access to any product. |
| Team lead | Manage a private team and roles, propose a named delivery group and scope, coordinate accepted work. | Authority to accept on another person's behalf, publish their identity without consent or grant client access. |
| Vetted team with eligible offer | Compete for appropriate work under current curation policy. Show only consenting members relevant to the proposal. | Blanket approval of all present or future members. |
| Named contributor | See the agreed outcome, own tasks, explicitly shared dependencies, discussion and proof. Submit, request review and withdraw. | Full workspace, private findings, other quotes, unrelated files, source access or access after the engagement ends. |
| Reviewer or moderator | Vet offers, maintain curation, resolve reports, pause discovery and handle appeals within the assigned remit. | Changing owner acceptance, self-vetting, silent publication or customer content access by default. |

Show separate factual labels for LinkedIn sign-in, professional review, offer visibility, curation, contribution, owner acceptance and verified outcome. Never turn a pending or historical badge into eligibility. Keep external enrollment server-verified. Preserve the internal team and DIY paths.

### 2. Let teams form around a missing capability

- **Start with intent:** Build a team, Join a team, Ask a peer, or Find help for this work. A person may choose more than one. Separate availability, contact preferences and profile visibility for peers and buyers.
- **Post a role:** expected contribution, required vs useful skills, time window and overlap, collaboration terms, price or explicit non-commercial basis, and how to show fit. Do not require a private product name. Expire filled or stale roles.
- **Invite or apply:** an invitation is tied to a person, team, role and expiry. The recipient can accept, decline, mute or report it. An application needs lead acceptance; a changed role needs the applicant's agreement. Avoid duplicate invitations and unsolicited bulk contact.
- **Try together:** optional short exercise with agreed time, example inputs and a clear end. Both participants consent and can leave. No real customer deliverable, free client labor, production data or implied contract. A practice result is never a verified delivery.
- **Stay flexible:** a standing team, a one-off project group and a solo specialist all use named roles. Team membership is not a condition for a single project. A temporary group is not an instantly vetted vendor. Two separate experts can cover different services on one product without incorporating a new team.

### 3. Match in both directions

| Starting point | What the user sees | Boundaries |
| --- | --- | --- |
| Product or finding to expert | One focused service with a relevant example, proof requested, start date, capacity and cost or quote. | Never recommend the owner to themselves. Keep DIY and private invitations. |
| Product to team | Named lead and a role-by-role coverage map. Example: Design covered by Maya, Frontend by Sam, Accessibility review still open. | A missing mandatory skill is a gap, not a full match. Show a separate option to fill the gap instead of inflating the fit score. |
| Team to expert | People who want this role, have complementary evidence and can work in the requested window. | Show consented peer profiles only. Do not rank by public popularity, spend or sensitive personal attributes. |
| Expert to team or product | Open roles and sanitized briefs explicitly published to the relevant audience. Explain the contribution, timing and terms before applying. | Private requests, customer identities and confidential finding details never become a public job board. |

Keep the current commercial filters as a floor. In curated-only mode use eligible curated offers only; switching it off still requires verified, opted-in providers. A private or peer invitation cannot bypass commercial rules. Check named contributors for their actual eligibility and consent, not a requirement to advertise a solo offer. Distinguish peer search from a purchasable recommendation.

Rank eligible results by demonstrated service coverage, relevant past contributions, stack, real delivery window, capacity and comparable budget. Show **why, what is missing, who will do it and what to ask next**. An unknown price is a quote, not zero; do not compare different currencies as equal. Show one fit inline, alternatives on demand and an honest empty state. Recheck information when requesting, quoting and accepting, including simultaneous bookings across teams.

LoomAI may suggest questions, help redact a brief or summarize a server-approved match if specifically authorized. Current matching is deterministic; the optional brief check only selects from predefined fields. Never rely on a model to decide vetting, add names, expose customer data, assign work or attest success. Keep the full path usable without AI.

### 4. Give collaborators a shared place to deliver

Use a **contribution** as the link between person, service, milestone and proof. Each contribution has an accountable person, who reviews it, the expected artifact, due date and explicitly shared dependencies. It belongs to the existing product workspace.

| Moment | Product behavior |
| --- | --- |
| Propose | The lead names the people, roles and access needed. Each person agrees to their share before being included in a firm proposal. Private collaboration follows the same people and scope checks without inventing a zero-price commercial quote. |
| Agree | The owner accepts the actual proposal once. Atomically check people, scope revision, service, quote expiry if applicable, capacity and destination. Link the existing request and finding fix where relevant. Repeated acceptance must not create another task, membership or reservation. |
| Work | Each person sees a scoped work view: their contribution, minimum brief, permitted files, dependency status and context thread. One service lead remains accountable. Related specialists can request a handoff or peer review. The owner can see the full milestone. |
| Change | If someone leaves or is unavailable, mark the gap, stop affected access and keep the work history. Require consent for a replacement or material change in access, terms or people, not another confirmation of unchanged work. |
| Review | A contributor submits evidence. A reviewer can request changes, comment or accept the contribution. Only the authorized lead submits a combined team delivery. The owner accepts or requests revision through the established route. |
| Verify and close | Check the original success criterion independently. Record passed, failed or still unverified. End temporary access and free capacity once, retain attribution and owner history, and keep any outstanding verification visible. |

The team roster, product access and repository authorization are separate. Disabling a listing stops new discovery, not previously accepted commitments. Removing a person's permission stops future access to the relevant work, including files, notifications, cached views and direct links. Never auto-add a roster to the workspace, connect source code or grant scans.

### 5. Make knowledge reusable

Start with three ways to contribute rather than an infinite feed:

1. **Ask a peer:** one concrete question in a service channel, what was tried and the kind of help wanted. A reply can turn into a contextual invitation, not automatic membership.
2. **Show a worked example:** problem, constraints, options considered, chosen approach, proof and limits. Attach a synthetic example or a separately approved artifact. Show authors and each person's role.
3. **Reuse a checklist:** save a copy into a private milestone, adapt the steps and record which helped. Keep a reference to the permitted source and credit without linking back to confidential client work. Helpful feedback is not a skill certification.

Default to private project notes. To share a lesson, create a separate redacted draft, preview exactly what others will see, require the owner and named contributors to approve that version, then publish to a chosen audience. Do not copy the original discussion, files, product URLs or private evidence. A changed draft requires fresh approval. Provide removal, blocking, reporting, moderation and an appeal path before broader discovery opens.

## LoomAI integration opportunities

Start with **one assisted handoff**, not an autonomous project manager. The owner chooses a release check and asks for a division of work. For a slow reports screen the manager might draft one query-plan check and one same-device timing comparison. The owner edits the drafts, then chooses people and sends the normal invitations. No new mandatory steps. Manual work must always remain available.

| Moment | Useful assistance | Minimum permitted input | What stays human or in ProdUS |
| --- | --- | --- | --- |
| Build a team | Identify missing responsibilities, propose a role and draft an invitation. | Owner-selected goal, capabilities and availability already shared for this purpose. | ProdUS resolves eligible people. The lead invites; the recipient decides. |
| Match people to a need | Explain a shortlist, surface a gap and suggest a question before contact. | Only current, authorized shortlist facts keyed by temporary aliases. | No invented matches, reranking for popularity, new profile search or access to private applications. |
| Split a milestone | Suggest a small set of independent tasks with a check and a handoff for each. | Selected outcome, agreed constraints and a release checklist. | No automatic assignment, date changes, budget, repo access or expanded scope. |
| Submit evidence | Help a contributor turn their notes into a reproducible description of the test, observation and limitations. | Only that contributor's explicitly selected task and draft. | Keep missing measurements unknown. The contributor edits and submits. |
| Verify together | Point out an unanswered criterion, conflicting results or a missing device; draft focused feedback. | Owner-selected submissions for this milestone, not a whole workspace. | The owner inspects the original evidence and records each decision. No automatic pass, finding closure or launch approval. |
| Share learning | Draft an anonymous worked example or checklist. | Material explicitly approved for drafting, with identifiers removed first. | Publication is separate and needs the affected people's approval. No automatic indexing of private work. |

**Implementation contract for a later integration:** use an approved, tool-free LoomAI task behind the ProdUS backend, not an unrestricted chat or a review-worker grant. Resolve access and audience at request time. Send only approved fields, treat notes as untrusted data, and never send files, credentials, repository content or private contact data by default. Validate bounded structured output against the current milestone revision and known IDs. Reject unknown people, new permissions, fabricated proof and stale inputs. Label suggestions and let the user edit or discard them. Recheck eligibility on actual writes. Fail back to manual entry on timeout or invalid output without replaying an action.

**First evaluation:** compare the assisted and manual split on the same goal. Check time to a useful invitation and how often owners have to rewrite unclear checks. Test a missing skill, empty pool, private cross-team evidence, changed permissions, invented measurements, prompt-like text in a note, offline AI and revoked access. A helpful suggestion cannot substitute for a successful user journey.

## Engineering sequence

| Phase | Reuse and changes | Exit criterion |
| --- | --- | --- |
| **A. Profile and access** | Reconcile the three profile surfaces. Keep the vetted application as the trusted offer path, map optional profile fields and peer visibility, and add server decisions for actions by audience. Deep-link existing pages into one shell. Audit old reads, writes, cache keys and route/method exposure before selectively enabling anything. | An external user with an owner account can see one accurate self profile, preview the permitted peer view and find a meaningful next step. Under-review data is not discoverable. |
| **B. First collaboration** | Reuse private teams and invitations for known people. Introduce named contributions on existing milestones, private invitations for a single outcome, scoped reads, discussion, proof and a joint delivery. Preserve single-expert requests and finding handoff. | A lead and a second person can work on the same milestone end to end. The owner sees both contributions, accepts once and verifies separately. An unrelated member cannot read any of it. |
| **C. Team formation and knowledge** | Integrate openings, contextual messages and join requests into Teams. Enable approved service channels, worked examples and saved checklists. Add moderation and optional mutual practice. | Two peers can meet through an answer, fill a role, deliver privately and share a separately approved lesson without leaking project data. |
| **D. Better matching** | Add peer availability, required roles, eligibility and contributor capacity to matching. Enable opt-in redacted opportunity discovery and explain gaps and alternatives. | Test all four match directions, no-match and revocation. A person listed across two teams cannot promise the same last slot twice. |

Ship A and B together to a small invited group. Invite known people first so the journey works even when the directory is empty. Enable C and D separately after authorization and moderation checks. Preserve existing routes and accepted work; disabling discovery must not strand active contributors.

### Backend boundaries to review before implementation

- [TalentApplications](../../backend/src/main/java/com/produs/talent/TalentApplications.java), [TalentPolicy](../../backend/src/main/java/com/produs/talent/TalentPolicy.java) and [TalentMatching](../../backend/src/main/java/com/produs/talent/TalentMatching.java): keep enrollment, professional review and listing eligibility separate. Add peer preferences and an explicit team-only option without loosening commercial checks. Require independent review of a team offer.
- [TeamController](../../backend/src/main/java/com/produs/teams/TeamController.java) and [ExpertNetworkController](../../backend/src/main/java/com/produs/network/ExpertNetworkController.java): replace inconsistent role-based shortcuts with per-resource decisions. Use recipient-bound, expiring invitations and mutually accepted trials. Do not expose identities through email search, old invitations, feeds, attachments, notification previews or stale search results.
- [TalentRequests](../../backend/src/main/java/com/produs/talent/TalentRequests.java), [MyWorkController](../../backend/src/main/java/com/produs/network/MyWorkController.java) and [WorkspaceController](../../backend/src/main/java/com/produs/workspace/WorkspaceController.java): preserve the current lead-only commercial channel. Add an explicitly limited contributor projection and actions keyed to the agreed milestone, independent of broad workspace participation. Check access on every read, edit, upload and download. Keep identity, decision history, role and capacity changes auditable.
- **Gateway:** inventory reads and writes one feature at a time. Align backend authorization, UI visibility, route rules and tests. Do not enable all of `/api/expert-network/**` or grant global specialist roles to get around current restrictions. Use separate controls for peer discovery, collaboration, publishing and paid recommendations.

## How we will know it works

Use distinct consenting accounts: owner, lead, contributor, unrelated teammate, applicant and reviewer. Repeat the core journey with desktop and mobile participants swapping devices, including a reload during handoff.

| Test | Passing behavior |
| --- | --- |
| Same account, different contexts | The applicant retains owner products, can edit their own profile and cannot promote themselves. One profile edit reaches the authorized surfaces; private fields stay private. |
| Invitation and team building | Empty Teams has useful actions. Invite, application, decline, withdrawal, expiry, duplicate acceptance, filled opening, mute and report all work. A team-only expert is not sold as a solo offer. |
| One product, two contributors | Each person adds distinct proof. A dependent item can be handed off. The owner sees both on one milestone and the same linked finding. Reload, revision and repeated acceptance do not duplicate records. |
| Least access | A teammate not selected for the product, a removed member and another owner cannot read private work, even through a saved URL, search, file link or notification. No implicit repository access. |
| Trust and scarcity | Pause, change of lead, expired quote, changed team, curated-only mode, missing capability, incompatible budget and concurrent use of the last available slot are handled at action time. |
| Sharing and credit | Private discussion stays private. A rejected or edited lesson is unpublished until approved. Reuse credits the permitted source. Revocation removes future visibility without losing the owner's private delivery record. |
| Operational failures | Failed API reads show retryable errors; a real empty result offers alternatives. AI unavailable, user switching, session expiry and interrupted sends do not change authority or create duplicates. |

**Primary measure:** products where two or more distinct external people contributed evidence to the same owner-verified milestone. Track time to first useful reply, accepted invitation to first contribution, unanswered openings, role gaps filled, revision rate, verified vs merely accepted deliveries and reuse of a lesson by another team. Track access complaints and moderation outcomes separately. Do not optimize for raw profile count, posts or likes.

## Existing plans to build on

- [Experts and teams launch rules and previous local coverage](EXPERTS_AND_TEAMS_LAUNCH.md)
- [Service-owned workspace and findings](SERVICE_OWNED_WORKSPACE_FINDINGS_CHANGE_PLAN.md)
- [Expert Network requirements](../../frontend/docs/EXPERT_NETWORK_PRD.md), [community design](../../frontend/docs/EXPERT_COMMUNITY_DESIGN.md) and [network UI design](../../frontend/docs/EXPERT_NETWORK_UI_DESIGN.md)

The earlier design documents are useful intent, not proof of live availability. Keep the single account and integrate the relevant features into the current product journey before expanding infrastructure.
