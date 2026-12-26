# Checking the owner journey on an isolated installation

Use the production application and its matching backend with an approved,
disposable product owner. Never run this exercise against customer work.
It leaves test records. It does not require source repository access,
service keys, changes to public registration, staff impersonation or a
second Brain.

## Operator checks

- The same Brain serves the review worker and the four read-only tasks.
  Keep separate client identities. Only the receiver may read the task
  client file. Do not put either key in Next.js, a worker, the browser,
  Compose environment values or version control.
- Run the receiver's released schema migrations, with journey storage
  visible only to the receiver role. The two review workers must not
  have access to journey content. Check the review and task paths
  independently after restarting the receiver.
- Supply the receiver with `produs.journey` settings for `origin`,
  `deployment-id`, `tenant-id`, `customer-id`, `subject`, `issuer`,
  `audience`, `api-key`, `signing-key`, `release`, `task-hash`,
  `max-daily-starts` and `timeout-seconds`. The release value is the
  published **configuration version**, not a rollout or image ID.
  The hash is the whole published task bundle's content hash.
- Keep manual decisions available while checking the provider. Enable
  recommendations and reassessment only on the approved installation.
  Allow requests to the owner journey and its product route, including
  Next's encoded dynamic product path in the static chunk URL. Keep
  the review callback and tool origins restricted to the approved hosts.
- Check the task-only pool and the general review allocation separately.
  Total less task-only limits must fit under both the worker's token
  and cost settings. Check eligibility on the product before confirming
  a review. A monthly reservation is independent of a model charge.

## Browser runs

### Private receiver walkthrough (no public site)

Use this **instead** of the hosted test below when the task runtime is
available only through a private tunnel. It starts a disposable Spring
receiver on a random loopback port and a temporary in-memory database.
The real owner page runs in a test shell using a synthetic local session
and a seeded paid pilot, result and accepted export finding. This does not
exercise public login, a repository review, or an installed Studio build.
No workspace execution or customer data is needed.

1. Use the Java, Node and browser prerequisites from
   [local qualification](PRODUS_JOURNEY_LOCAL_QUALIFICATION.md). From the
   backend, run `mvn -o -Dtest=JourneyWalkthroughTest,WalkthroughTunnelTest -Djourney.walkthrough=offline test`.
   Offline uses the four local example responses, not a provider.
2. Only after a separate four-task authorization, the operator establishes
   a listener at `https://127.0.0.1:18684` with a valid certificate for that
   address. Use an owner-controlled private directory outside the repository
   with a certificate-only PKCS12 `trust.p12` and an owner-only (0600)
   `settings.json`. The latter contains exactly these strings: `origin`,
   `signingKey`, `apiKey`, `subject`, `release`, `issuer`, `audience`,
   `tenantId`, `customerId`, `deploymentId`, `taskHash`. Use only the
   isolated staging task client. Do not put any client or user credential
   in command arguments, build properties, debug logs or browser settings.
3. In a fresh fork for `JourneyWalkthroughTest` alone, set
   `journey.walkthrough=tunnel`, `journey.confirm=four-synthetic-tasks`,
   `journey.privateDir` to that absolute directory, and configure the
   test JVM's `javax.net.ssl.trustStore`, `trustStoreType` (PKCS12) and
   `trustStorePassword` for the public trust bundle only. Never change
   system trust, disable TLS verification or point this at a shared host.
4. Each task is allowed once and only in order: next, experiment,
   interpretation, plan. The receiver checks the exact expected synthetic
   inputs, signs requests and validates real responses (120 seconds per
   task). The browser checks the saved recommendation and rationale,
   editable fields when applicable, dismissal, opt-out and manual fallback.
   The local `owner-walkthrough.started` file prevents repeat starts. It
   contains task codes and correlation IDs only, marked before dispatch and
   after a full pass. On interruption reconcile it with the operator's
   ledger. Do not delete the file or retry ambiguous requests.

### Existing isolated site

From `frontend`, set `JOURNEY_BASE_URL` to the trusted HTTPS origin and
`JOURNEY_OWNER_FILE` to a private owner-only JSON file with email and
password. Do not enable debug traces. Use the installed Playwright browser
or set `JOURNEY_CHROMIUM` to a trusted browser executable.

1. `node --test scripts/journey-live-guard.test.cjs` checks submission limits
   and isolation offline. Use `node scripts/journey-live.cjs --help` for
   the optional API and identity origins.
2. `node scripts/journey-live.cjs manual --isolated-owner --confirm-workspace`
   needs an empty private idea slot. It verifies opt-out or unavailable
   assistance, evidence, results, a capacity calculation and a new product.
   It creates approved DIY work and proof. The workspace switch also
   permits one synthetic workspace, one service and a milestone when
   offered. Check for explicit skips, reload and phone layout. No AI
   submissions are permitted.
3. For the assisted run, use a separate synthetic product with no journey.
   Open the saved-findings review, select an authorized public metadata
   observation, and approve only that read-only review. Wait for a completed
   report with a usable observation. It must not be archived or expired.
   Set `JOURNEY_PRODUCT_ID`, `JOURNEY_REVIEW_ID` and a reviewed, synthetic
   `JOURNEY_FINDING_SUMMARY` of its first observation. No source text.
4. `node scripts/journey-live.cjs ai --isolated-owner --confirm-four`
   allows one explicit submission per task. It verifies the editable
   fields, then dismisses suggestions without applying work. Check the
   signed-in history and the separate task ledger, not just HTTP status.
   A model draft is not a completed customer action.

On interruption inspect the saved journey, owner request and provider
receipts before continuing. Never rerun a submission to find out whether it
succeeded. Keep registration closed, preserve all usage and retain the
history of cancelled and unconfirmed starts. If assistance must be disabled,
leave manual work available. Do not roll back a funded database.
