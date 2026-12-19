# Codex session pilot: release documentation

**Local candidate 3f46f8d. Not deployed or qualified on the hosted Brain.** This is
a separate opt-in pilot, not a replacement for the active direct OpenAI worker.
Do not switch that worker or reuse its budget, DB, grant, storage or binding.

## Contract

ProdUS reviews an operator-approved, synthetic repository documentation snapshot,
not a live checkout. The allowlist is README.md (required), RELEASE.md,
ROLLBACK.md and TESTING.md (optional). There is no arbitrary file selection, code
execution, security analysis, repository write, or automatic publication. The
existing scoped synthetic evidence IDs link updates to the owner grant. Codex
reviews only the documents, not the contents of the scanner findings.

1. Owner selects the linked test evidence, reviews the displayed snapshot identifier
   and gives explicit consent. The API binds the full approved digest to the
   grant. Changing the documents or configured digest invalidates that scope.
2. The published manager starts the existing four-tool review contract. The private
   worker starts one [Codex CLI session](https://developers.openai.com/codex/noninteractive)
   for README.md. A validated observation, the UUID and the job receipt persist.
3. The manager selects a follow-up via the existing steer tool: the entire instruction
   is one of `RELEASE`, `ROLLBACK` or `TESTING`. Existing scoped refs, job ID,
   command ID and expected revision still apply. A phase can be requested once per
   job even when it cites the same refs. No prompt is forwarded from the manager.
4. Each steer runs `codex exec resume <stored UUID>` in the original private job
   home, never `--last`. The process exits after each turn. The worker compares
   the CLI transcript with the committed prior turns before allowing inference.
   A lost transcript, unexpected tool item, UUID mismatch or invalid answer is
   not resolved by silently starting another conversation.
5. Each turn sends one observation to the same run and adds one entry under
   **Codex observations**. These are constrained documentation checks, not
   autonomous findings or streaming tokens. The owner view polls while active;
   the Brain owns any proposal and revision. A file and line reference identifies
   supporting text when available. A missing file is not evidence of a failed
   release. Silence after the steering window ends the job; unrequested phases
   have not been checked.

## Isolated qualification

Extending LoomAI coordinates any live test. Require a dedicated demos slot, approved
model availability and separate recorded allowance **inside** the shared ceiling.
Start from the [private worker handoff](PRODUS_OPENAI_EVIDENCE_PILOT.md) with these
changes. Do not send real data, secrets or transcripts to logs or public CI.

- Apply Liquibase through V038. Use a distinct synthetic product, owner, redacted
  evidence, binding, test Brain and pilot ID. Do not run this candidate against the
  active direct worker. Use the worker-only mounted secret and no CLI account login.
- Both API and private worker set `produs.review.codex-snapshot` to the same lowercase
  SHA-256 of compact, sorted-key UTF-8 JSON mapping uppercase phase names (no
  extension) to exact file contents. Preserve line endings. Omit absent files.
  Example for an ASCII fixture: `{"README":"Demo.\n","TESTING":"Run tests.\n"}`.
  The worker rejects symlinks, blank files, or documents above 2,048 bytes.
  Only mount the approved synthetic documents, read-only at `/review/input`.
- Install a reviewed, pinned, platform-compatible standalone Codex binary at
  `/usr/local/bin/codex` on the private worker only. The existing backend image
  does not include it. Mount a private writable persistent volume at
  `/review/sessions` for the non-root application user. Keep the same absolute
  paths over restarts. One pilot worker per volume. Isolate it from other tenants.
  Destroy the volume after drain; automatic session-file deletion is not included.
- The CLI uses a per-turn authenticated loopback relay, not the provider key.
  The relay accepts one transcript, removes host instructions and tool definitions,
  and uses the fixed worker Responses client. Only approved documents, fixed review
  instructions and prior validated observations are sent. No provider tools or
  automatic inference retries. Failed and uncertain attempts keep their reservation.
- Model: [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini),
  standard text rates at design time $0.75/$4.50 per million input/output tokens.
  Request JSON is capped at 16 KiB, output at 256 tokens. Reserve 40,000 micro-USD
  before each attempted turn (four turns = $0.16 reserved, not actual spend).
  Recheck rates and availability before use. No silent model fallback. Require
  the coordinator to reserve the manager's share separately as well.

## Proof required

Local test: run in the backend directory with Java 21, the CLI on PATH, and
`PRODUS_TEST_CODEX_BIN="$(command -v codex)" mvn -o '-Dtest=Review*Test,SupabaseJwtAuthenticationFilterTest' test`.
The conditional CLI test uses a temporary private home, a real CLI and synthetic
Responses data, not an OpenAI key. With the variable absent, that test skips.
Version exercised locally: 0.167.0-alpha.4.1. Requalify the exact Linux build.

For hosted acceptance, capture a redacted timeline showing one owner-approved run,
one job, the same hashed thread ID after each turn, two manager-originated steers
on distinct phases, and the owner seeing earlier observations before completion.
Restart the private process between turns using the same volume. Check duplicate
steer receipts with no debit, a proposal revision or justified gap, final coverage,
replay and other-owner denial. On a separate authorized test, verify cancellation
fences a late reply. Do not equate the direct worker's pilot results with this test.
