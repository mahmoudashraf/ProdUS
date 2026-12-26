# ProdUS loopback review pilot

Standalone Java 21 entry point: `com.produs.review.ReviewPilot serve` or
`com.produs.review.ReviewPilot exercise` on the **test** classpath. No Docker,
paid services, mock beans, mock login or customer configuration. Both modes boot
ProdusApplication on HTTPS IPv4 loopback with the test profile, a new in-memory
H2 database, Hibernate schema plus the review test migrations, one synthetic owner/product/completed
scan and one private finding. The real scheduler, MCP, signed receiver, outbox
and owner service run in one JVM. This is not a supported deployment topology.

## Build and local exercise

From `ProdUS/backend`, in a clean shell. Choose a free unprivileged port. The
following creates one-day test-only TLS material and three independent random
secrets in a private session. Do not print, check in or reuse them. No system
trust store changes are needed.

```sh
export JAVA_HOME=/usr/local/Cellar/openjdk@21/21.0.9/libexec/openjdk.jdk/Contents/Home
export PATH="$JAVA_HOME/bin:$HOME/.nvm/versions/node/v22.23.3/bin:$PATH"
mvn -o test-compile dependency:build-classpath -DincludeScope=test -Dmdep.outputFile=target/ReviewPilot.classpath
CP="target/test-classes:target/classes:$(cat target/ReviewPilot.classpath)"
umask 077
PILOT_DIR="$(mktemp -d)"
fresh() { node -p 'require("node:crypto").randomBytes(32).toString("hex")'; }
export PILOT_STORE_PASSWORD="$(fresh)"
export PILOT_MCP_KEY="$(fresh)"
export PILOT_RUNTIME_SECRET="$(fresh)"
export PILOT_WORKER_SECRET="$(fresh)"
export PILOT_KEYSTORE="$PILOT_DIR/server.p12"
export PILOT_TRUSTSTORE="$PILOT_DIR/trust.p12"
export PILOT_GRANT_FILE="$PILOT_DIR/exercise.json"
export PILOT_PORT=19573
export PILOT_BINDING_ID=review-pilot
export PILOT_APPLICATION_SUBJECT=pilot-owner-service
export PILOT_RUNTIME_KEY_ID=runtime-pilot
export PILOT_WORKER_KEY_ID=worker-pilot
keytool -genkeypair -alias loopback -keyalg EC -groupname secp256r1 -validity 1 \
  -dname CN=127.0.0.1 -ext SAN=ip:127.0.0.1 -storetype PKCS12 \
  -keystore "$PILOT_KEYSTORE" -storepass:env PILOT_STORE_PASSWORD
keytool -exportcert -alias loopback -keystore "$PILOT_KEYSTORE" -storetype PKCS12 \
  -storepass:env PILOT_STORE_PASSWORD -file "$PILOT_DIR/loopback.cer"
keytool -importcert -noprompt -alias loopback -file "$PILOT_DIR/loopback.cer" \
  -keystore "$PILOT_TRUSTSTORE" -storetype PKCS12 -storepass:env PILOT_STORE_PASSWORD
java -Xmx420m -cp "$CP" com.produs.review.ReviewPilot exercise
```

`exercise` uses actual HTTPS requests. It checks signed grant authorization and
replayed nonce rejection, starts one job, repeats the identical start, reads
inventory, reports that actual observation as signed progress twice with fresh
nonces, steers the same job and reads back its details and terminal replay. The
owner report must show revision 2, watermark 3 and one stored output. The client
does not sign a final assessment. With no Runtime, the outbox targets only this
process's **unserved** Runtime path: HTTP 404 and failed delivery are expected.
Worker completion is **not** a successful Runtime assessment. No simulated
acknowledgments. Exit closes H2 and invalidates that grant.

## Receiver for a separate local run

Use a fresh private session and new files, not an exercised grant. Set the
binding ID, service subject, key IDs and three secret values to the same fresh
pilot-only values used by the isolated peer. Never use a deployment's keys.
The peer needs the public loopback certificate above in its test trust store.
Import the local peer's independently verified public certificate or test CA
into `PILOT_TRUSTSTORE` as well. The peer certificate needs IP SAN 127.0.0.1.
The launcher uses the JVM trust store for HTTPS and normal hostname checks.
No custom hostname verifier, trust-all, URL override or DNS/SSRF exception.

```sh
export PILOT_RUNTIME_PORT=19574
export PILOT_GRANT_FILE="$PILOT_DIR/grant.json"
java -Xmx420m -cp "$CP" com.produs.review.ReviewPilot serve
```

The process stays up until stopped or just before the one-hour grant expires.
It never submits a Runtime goal. Only the following POSTs are exposed:

- `https://127.0.0.1:<PILOT_PORT>/mcp` with `X-MCP-API-KEY` = `PILOT_MCP_KEY`.
- `/api/loomai/worker-runs/v1/bindings/{bindingId}/authorize` and sibling
  `/events` with Runtime delivery key ID/secret `PILOT_RUNTIME_KEY_ID` and
  `PILOT_RUNTIME_SECRET`. The owner subject is exact, not the browser user.
- Outbound only: `https://127.0.0.1:<PILOT_RUNTIME_PORT>/api/worker-runs/v1/bindings/{bindingId}/events`
  with `PILOT_WORKER_KEY_ID` and `PILOT_WORKER_SECRET`. See
  [v1 contract](LOOMAI_REVIEW_V1.md) for signature, schemas and retry rules.

Runtime/gateway public-address policies may reject loopback or non-443 ports
independently of TLS trust. A full run needs an approved isolated topology that
satisfies those policies. This launcher makes no changes to them. Do not use
a tunnel, a live endpoint or disabled verification to work around a denial.

The launcher issues owner approval through the existing backend service, waits
for a real heartbeat and verifies the signed authorization over TLS before
publishing the grant. Supply a **new** file in a private directory. Its JSON
contains no secrets. Illustrative shape (values vary on every boot):

```json
{
  "bindingId": "review-pilot",
  "reviewGrantRef": "<uuid>",
  "snapshotRef": "s-<digest>",
  "evidenceScope": ["e-<opaque-ref>"],
  "expiresAt": 1797600000000,
  "mcpUrl": "https://127.0.0.1:19573/mcp",
  "authorizeUrl": "https://127.0.0.1:19573/api/loomai/worker-runs/v1/bindings/review-pilot/authorize",
  "deliveryUrl": "https://127.0.0.1:19573/api/loomai/worker-runs/v1/bindings/review-pilot/events",
  "authorizeBody": {"version":2,"bindingId":"review-pilot","specialistId":"repository-review","applicationSubject":"pilot-owner-service","reviewGrantRef":"<uuid>","snapshotRef":"s-<digest>"},
  "startBody": {"specialistId":"repository-review","reviewGrantRef":"<uuid>","snapshotRef":"s-<digest>","objective":"<synthetic review objective>"}
}
```

Use only `startBody` for the separately authorized Runtime admission, with its
own stable Idempotency-Key. The grant is not a bearer credential. Do not start
a second MCP job on the same grant. Read `$PILOT_GRANT_FILE.owner.json` for
the owner service's paged, joined report (jobState, jobRevision, eventWatermark,
delivery, outputs and outcome). It is updated atomically while serving; reports
may contain untrusted signed output. Keep files private and remove the disposable
directory and session secrets after stopping. No owner HTTP login is exposed.

## 19 December 2026 private pilot

One live autonomous review survived Runtime replacement, revised the same
finding and delivered all 11 outputs in order. The model requested the same
detail twice. The receiver now checks queued and observed detail references
within the locked grant, whose snapshot is immutable. A repeat returned
`already_applied` without advancing the scanner beyond revision 2. New refs
remain eligible for a separate request.

Two subsequent runs paused safely: a post-completion steer, then an attempt
to revise a nonexistent finding. Both were cancelled. A finished scanner is
not proof that the Brain requested severity or confidence. Require the owner
report and evidence checks above; this is not approval to enable by default.
