# Owner reviews of public and authorized private GitHub repositories

This extends the operator-pinned flow in planning/REPOSITORY_REVIEW_HANDOFF.md.
Connecting a repository does not approve an AI review. The two stored
review types use the same LoomAI manager and separate, read-only worker roles.

## Customer path

1. Sign in as the product owner. Open the product, Scanners, then Open reviews.
   Select Connect GitHub repository. Choose Private and Authorize GitHub. On return, choose repositories
   on GitHub, install the read-only app on selected repositories only, then refresh the list.
   Select a private repository or enter a public GitHub URL, branch
   and authority to review it. Check the full commit displayed by Studio.
2. Run a maintainability scan to measure source-file sizes at that commit.
   This is a deterministic rule, not an AI call, performance benchmark or
   security assessment. It saves at most ten files over 64 KiB as findings.
   No matches is a valid result. For saved findings, select a scan and the
   items to prioritize. Only approved metadata, including measured bytes
   when available, is sent for that review. No code is required.
3. Independently, choose performance, reliability or both, set their order,
   then approve the read-only review. The overview and each selected check run
   sequentially in the same Codex conversation. Changing scope clears consent.
   A new scan is not required. Codex searches approved
   paths and reads bounded excerpts through tools. Filtered search results
   and those excerpts go to OpenAI. The reviewer uses a shallow bare Git
   clone, not a working tree. It cannot build, execute or push repository code.
   If HEAD changes before cloning, refresh and approve the new commit.
4. Leave the review running, or return via All reviews. No follow-up click is
   needed after approval. Check the final assessment, cited paths and lines,
   actual topics covered and gaps. Selected excerpts do not cover an entire
   repository. A completed worker step without a manager assessment is partial.
   Expired sessions have no active controls; history still requires access to
   the product and evidence. Refreshing to another commit revokes the old pin.

## Operator setup

- Use the reviewed API, Studio, evidence worker and Git-enabled repository
  worker images from one release. Keep new starts disabled until all checks
  pass. Use database migrations V041 through V046 with an independent owner
  for allowance tables. See REVIEW_ALLOWANCE.md. Preserve all existing
  reservations and manager receipts. No automatic spending renewals.
- Set produs.review.connected-repositories on the owner API and repository
  worker. Do not set operator source IDs, snapshot, repository, repository
  token file or synthetic inputs. Enable owner evidence on the API and
  evidence worker only. Use one scope for each worker under the existing
  manager binding. Do not reuse an old file-only scope or weaken the lock.
- The owner API needs HTTPS to api.github.com. In the private repository
  worker network use PRODUS_GITHUB_EGRESS_ONLY=true and github-egress:3144
  (ops/review/github-egress.cjs) for GitHub TLS. Do not publish the proxy or
  worker ports. Keep session storage private, writable and bounded. No
  platform signing key or personal GitHub credential belongs in the Git container.
- Expose authenticated GET/POST /api/scanner/reviews/repositories and POST
  /api/scanner/reviews/repositories/{sourceId}/scan alongside existing review
  routes. Keep ownership checks on the server. Do not expose worker controls.
- Confirm the two worker heartbeats, owner allowance, manager expiry and
  remaining shared budget. A repository start reserves 200,000 worker micros
  for one area or 300,000 for both (including the overview)
  and a findings start reserves 50,000. Each uses one manager start plus its
  model usage. Provision per owner; an unallocated owner cannot start a run.
- Verify the public clone and scan without any model calls using the Maven
  PublicRepositoryProbe test with PRODUS_PUBLIC_REPO, PRODUS_PUBLIC_BRANCH
  and PRODUS_PUBLIC_COMMIT set to an approved SHA at that branch head.
  Verify both owner flows separately, including reload, denied access and
  no outstanding delivery or work. Do not substitute a local check for live
  completion. To roll back, pause admission, drain jobs and receipts and
  restore the matching image/configuration set. Never reset the ledgers.

## Private repositories on demos

The only active application target is the demos stack. A GitHub App name
containing "staging" identifies an installation, not a separate runtime.
Never infer ownership from a URL, an installation number provided by a browser,
or a shared demo account. Use an isolated product and verify its owner and
repository authorization before provisioning the binding.

### Self-service (demos)

The dedicated GitHub App needs only read access to contents and metadata. For
a new environment, register once using `node ops/review/register-github-app.cjs
/absolute/private/directory github-owner` from a trusted operator workstation.
Never commit the output. Protect and back up the encryption key with the
registration. Mount credentials.json read-only on the receiver only and set
`produs.review.github-credentials-file` to its absolute path. Use a dedicated
setgid grant directory writable by the receiver and mounted read-only by the
repository worker, with group 10001 and no other readers. Set
`produs.review.github-grant-directory` on both. Never give the worker an App
key, OAuth refresh token or database decryption key. Keep repository-token-file unset.

Route GET /github/callback to Studio with no-store, no-referrer and no query
logging. Under /api/scanner/reviews/repositories/github expose authenticated GET
status and POST start, finish and disconnect only. Studio uses one-time state
and a same-tab PKCE verifier. The API checks the authenticated owner, product,
GitHub identity and repository access. It encrypts rotating user credentials
per product. Expiring access renews on demand with a five-minute buffer;
refreshing an existing commit rotates the owner token immediately. Each new
private connection, scan or review approval requests a fresh one-repository
grant. Idle products do not generate background traffic. Revoked or expired
refresh grants need reauthorization. Disconnect in the Private dialog removes
the local authorization and worker files for this product, attempts remote
revocation and retains reports. Uninstall the app in GitHub to remove access
across all products. No connection or refresh starts a review.

### Legacy provisioned access (only without self-service)

Mount the grant directory read-only on both services. On the trusted issuer only,
`ops/review/issue-github-grant.cjs` takes owner UUID, product UUID and
GitHub owner/repo. The optional `--filename` returns the non-secret file name.
The normal command uses APP_SCANNER_GITHUB_APP_ID and
APP_SCANNER_GITHUB_PRIVATE_KEY_PATH. Its stdout is secret: deliver directly
over the private deployment connection, atomically replacing the named file
with restrictive permissions. Never log or commit the contents. Never mount
the App key in a worker. GitHub must return only that repository and read-only
contents and metadata. Git uses the scoped grant for this clone only.

This legacy grant expires
within an hour. Revoke the installation token and remove the file when the
test ends. To resume new checks, the issuer must renew access. No grant is
needed to read the owner's saved report; withdrawing the review or revoking
the stored source removes that access. No token is saved in the report or DB.
The security advice flow is separate and applies to existing findings only.

## Prompt ownership

The published LoomAI Brain manager profile owns the review criteria, goals,
follow-up briefs and final assessment. ReviewRuntimeClient supplies the task
type and approved context. ReviewCommands binds each accepted brief to a
command, job and revision. A brief cannot change permissions. Workers keep
the read-only rules, input and citation validation, budgets and wire format.
Saved findings use metadata only; they never open a repository session.

For connected sources, RepositorySession starts one Codex app-server thread
per job and resumes that same thread for performance and reliability. Codex
chooses its own searches and reads via repo_find and repo_read. RepositoryTurn
sends only approved briefs, observations and current tool results to the model;
resuming does not re-send prior source excerpts. The tools expose no shell,
checkout or independent network access. Check the two or three step receipts against
one thread, then confirm final coverage and the manager assessment separately.
For a failed turn, report the gap; do not silently substitute a different thread.
For a rollout, drain older jobs before activating the new profile and workers:
commands created before V044 have no manager brief. Null review_areas preserves
the previous two-topic contract. New approvals bind the ordered list to the
signed snapshot. The last selected topic is the terminal event; check the
matching job revision, event watermark and received phases before finalizing.
