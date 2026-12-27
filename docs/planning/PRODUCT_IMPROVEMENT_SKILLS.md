# Product improvement reviews

Status: implemented and tested locally. No demo activation or live model evaluation.

## Owner journey

1. Open **Product > Technical reviews > Code & AI reviews** and choose the connected repository. Check the name and pinned commit before starting.
2. Under **Read-only AI review**, choose a focused improvement. **Only this** replaces the other selections; the checkbox adds a skill. Performance and Reliability remain the defaults when available. General reviews are still available on their own tab.
3. Review the order, reservation and scope. One review uses one manager start for the overview and up to six selected skills, subject to available allowance. Changing the scope or order clears approval. **Review repository** is the explicit start, not selecting a skill.
4. Follow the sequence. Each completed turn returns observations, even when it finds nothing. A finished worker is not a final manager assessment. A failed or incomplete review keeps available observations without presenting them as a completed improvement list.
5. Open **Suggested improvements** on a completed focused review. Start with the user impact and recommended change. Select the file and line to see the reasoning, confidence, suggested service and check. Exact duplicates share one step. Low-confidence items prompt confirmation first. The owner decides which findings to take into a plan.
6. Use the existing plan and workspace flow to assign accepted work. A suggested service is not an order or automatic assignment. After a change, request a separate fix check on the new revision for an eligible task tied to one finding. The original topic, repository, baseline, evidence and proof criteria must match. A source verdict does not replace a timing measurement or a successful deployment.

## Focused skills

| Owner question | Skill | Smallest useful next step and proof | Possible service |
| --- | --- | --- | --- |
| Why do larger lists slow down? | [SQL queries](../../AI-Skills/sql-query-review/SKILL.md) | Batch a repeated lookup. Compare query counts and identical results for small and large pages. | Query optimization |
| What keeps customers waiting? | [Request speed](../../AI-Skills/request-latency-review/SKILL.md) | Remove an unnecessary wait on one request. Compare latency for the same workload and check failure behaviour. | Backend optimization |
| Which change would make maintenance easier? | [Simpler code](../../AI-Skills/code-size-review/SKILL.md) | Consolidate a duplicated rule after comparing its callers. Preserve inputs, outputs and exceptions. Fewer lines alone is not a benefit. | Code refactor |
| Why is the first page heavy? | [Page download size](../../AI-Skills/frontend-weight-review/SKILL.md) | Defer a nonessential dependency. Compare initial transferred bytes and test the deferred feature. | Frontend optimization |
| What could make releases more dependable? | [Delivery pipeline](../../AI-Skills/delivery-pipeline-review/SKILL.md) | Check the build, test and release sequence in tracked configuration. Confirm the expected check in a recorded pipeline run. External setup may not be visible. | CI/CD setup |

Example, not a measured result: an order list reads delivery details once per row. A useful finding points to the read, explains why larger orders wait longer and proposes one bounded lookup per page. The proof compares query counts and returned order across two page sizes. It does not claim a percentage speedup.

## Review contract

- ProdUS sends a SOURCE objective with the approved order to the LoomAI manager. The manager starts one job and steers it once per selected topic. ProdUS validates scope and order before dispatch. The overview orients the session; it cannot contribute a finding in a focused review.
- The worker checks out the approved revision read-only, resumes the same Codex thread and supplies the pinned method for that turn. The repository cannot supply or replace skill instructions. With the matched adaptive.v2 profile a review can contain up to 12 distinct findings across all turns, within the signed event and execution limits. The manager receives the observations, not a new grant.
- Keep complete observations with their original topic and coordinates. The owner list uses the cited observations, sorted by priority with uncertain items last; it does not parse the manager's prose or invent missing results. Only the owner can accept work. No build, benchmark or deployment is run by the review.
- Historical null, two-method and six-method grants retain their original scope. Method receipts list only delivered topics and never an overview. Saved findings, fixed-file review and the separate business tasks are not extended by this catalogue.

## Qualification and release

- Skill source: ProdUS `51f44938185741e3b207ea687b82495761345fb7`. Run `node AI-Skills/check.mjs` and `node --test AI-Skills/check.test.mjs AI-Skills/portable/*.test.mjs`. Case definitions are not model-quality results.
- Companion: TheBaseRepo local commit `74b46efa42c95e411ee5fdc41b025e6fe2905098`, `infra/qualification/produs-journey/improvement-methods.json` and `NATIVE-CODEX.md`. All eleven SOURCE methods share canonical map digest `fd57851301214f48a7cf0406ddd41a08f292b163152337697924fdb1a19f9833`. This is not the journey-task hash. Leave the historical `journey-v1.json` fixture unchanged.
- Use V055 and package the same AI-Skills build context in receiver and source worker. Before enabling, drain existing work, match the released manager catalogue and both binaries, verify `produs.review.repository-method-digest` and the source heartbeat against the approved binding. Preserve reservations, approvals and history. Never switch an active grant to the new map.
- Offline tests: PostgreSQL migration and constraints, signed manager transport with simulated endpoints, local Git checkout and actual Codex CLI with simulated model responses, per-turn method receipts, report reopen, owner selection and single-skill fix checks. Browser previews use isolated examples and intercept submission.
- Still required on demos: real manager and model runs on an approved revision, grounded positive and no-finding cases for each skill, matching receipts and citations, owner acceptance through workspace assignment, then comparison with a revised commit. Record measurements separately. Do not call this live based on offline fixtures.
