package com.produs.review;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.*;
import java.time.Instant;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewRuntimeClientTest {
    private final ReviewProperties config = new ReviewProperties();
    private final HttpClient http = mock(HttpClient.class);
    private final ReviewRuntimeClient client = new ReviewRuntimeClient(config, http);

    ReviewRuntimeClientTest() {
        config.setEnabled(true);
        config.setOwnerEnabled(true);
        config.setApplicationSubject("produs-backend");
        config.setRuntimeOrigin(URI.create("https://runtime.invalid"));
        config.setRuntimeSecret(ReviewIntegrationTest.RUNTIME);
        config.setRuntimeKeyId("runtime");
        config.setWorkerSecret(ReviewIntegrationTest.WORKER);
        config.setWorkerKeyId("worker");
        config.setMcpKey(ReviewIntegrationTest.MCP);
        config.setBackendApiKey("synthetic-backend-authentication-01");
        config.setAssertionSigningKey("synthetic-assertion-signing-key-02");
        config.setBindingId("binding");
        ReviewSchema.specialist(config);
        config.setAudience("deployment");
        config.setIssuer("private");
    }

    @Test
    void activeObjectivesSendOnlyModeAndScope() {
        assertThat(client.objective(true)).contains("SOURCE", "approved read-only files")
                .doesNotContain("PERFORMANCE","RELIABILITY","steer","WAIT_EXTERNAL");
        assertThat(client.objective(false)).doesNotContain("PERFORMANCE", "RELIABILITY", "remainingTopics");
        config.setPilotId("owner");
        config.setOwnerEvidenceEnabled(true);
        assertThat(client.objective(false)).contains("EVIDENCE", "selected saved findings", "no source")
                .doesNotContain("PERFORMANCE","RELIABILITY","steer","WAIT_EXTERNAL");
    }

    @Test
    void onlyApprovedSkillsDriveTheManagerAndAFixCheckIsNotANewAssessment() {
        config.setConnectedRepositories(true);
        var grant = mock(ReviewGrants.Grant.class);
        when(grant.source()).thenReturn(true);
        when(grant.plan()).thenReturn(ReviewPlan.stored("DELIVERY_PIPELINE,SQL_QUERIES"));
        assertThat(client.objective(grant)).contains("Mode: SOURCE", "OVERVIEW, DELIVERY_PIPELINE, SQL_QUERIES.",
                "in this order, on one job", "smallest change", "how to check it")
                .doesNotContain("PERFORMANCE", "RELIABILITY", "CONTROLS", "Verify an applied fix");
        when(grant.plan()).thenReturn(ReviewPlan.stored("SQL_QUERIES"));
        when(grant.verificationContext()).thenReturn("private-context");
        assertThat(client.objective(grant)).contains("OVERVIEW, SQL_QUERIES.", "Verify an applied fix")
                .doesNotContain("private-context", "smallest change", "DELIVERY_PIPELINE");
        verifyNoInteractions(http);
    }

    @Test
    void noDefaultOrSubstitutionWhenProfileOrReleaseChanges() {
        var grant = mock(ReviewGrants.Grant.class);
        when(grant.specialistId()).thenReturn("repository-review");
        when(grant.specialistReleaseId()).thenReturn("rel-test");
        when(grant.bindingRevision()).thenReturn(1L);
        when(grant.bindingId()).thenReturn("binding");
        when(grant.mode()).thenReturn(ReviewProperties.Mode.LEGACY);
        when(grant.applicationSubject()).thenReturn("produs-backend");
        assertThat(config.matches(grant)).isTrue();
        for (String invalid : List.of("", "A", "profile_name", "a--b", "1id", "workflow-manager@1", "a".repeat(49))) {
            config.setSpecialistId(invalid);
            assertThat(config.ownerReady()).isFalse();
        }
        config.setSpecialistId("other");
        assertThatThrownBy(() -> client.start(grant)).hasMessageContaining("403");
        config.setSpecialistId("repository-review");
        config.setReleaseId("rel-replacement");
        assertThatThrownBy(() -> client.start(grant)).hasMessageContaining("403");
        config.setReleaseId("rel-test");
        config.setBindingRevision(2);
        assertThatThrownBy(() -> client.start(grant)).hasMessageContaining("403");
        config.setBindingRevision(0);
        assertThat(config.ownerReady()).isFalse();
        verifyNoInteractions(http);
    }

    @Test
    void disabledOrMisconfiguredCannotSend() {
        assertThat(new ReviewProperties().ownerReady()).isFalse();
        config.setOwnerEnabled(false);
        assertThatThrownBy(() -> client.status("run")).isInstanceOf(ResponseStatusException.class);
        config.setOwnerEnabled(true);
        config.setBackendApiKey(config.getMcpKey());
        assertThatThrownBy(() -> client.status("run")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> client.status("../other")).isInstanceOf(ResponseStatusException.class);
        verifyNoInteractions(http);
    }

    @Test
    @SuppressWarnings({"unchecked","rawtypes"})
    void fixedRuntimeRoutesWithTrustedBackendIdentityAndNarrowScopes() throws Exception {
        HttpResponse response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(202,202,200,200,202,202,302);
        when(response.body()).thenAnswer(call -> new ByteArrayInputStream("{}".getBytes(UTF_8)));
        var requests = ArgumentCaptor.forClass(HttpRequest.class);
        when(http.send(requests.capture(), any())).thenReturn(response);
        var grant = mock(ReviewGrants.Grant.class);
        when(grant.grantRef()).thenReturn("grant");
        when(grant.snapshotRef()).thenReturn("snapshot");
        when(grant.bindingId()).thenReturn("binding");
        when(grant.mode()).thenReturn(ReviewProperties.Mode.LEGACY);
        when(grant.applicationSubject()).thenReturn("produs-backend");
        when(grant.specialistId()).thenReturn("repository-review");
        when(grant.specialistReleaseId()).thenReturn("rel-test");
        when(grant.bindingRevision()).thenReturn(1L);
        client.start(grant);
        client.start(grant);
        client.status("run");
        client.events("run","a+b/c");
        client.input("run", 4, "q", "answer");
        client.cancel("run", 5);
        assertThatThrownBy(() -> client.status("run")).hasMessageContaining("502");
        var calls = requests.getAllValues();
        assertThat(calls.get(0).headers().firstValue("Idempotency-Key")).contains("start:grant")
                .isEqualTo(calls.get(1).headers().firstValue("Idempotency-Key"));
        assertThat(calls.get(3).uri().getRawQuery()).isEqualTo("after=a%2Bb%2Fc");
        var operations = List.of("start","start","read","read","input","cancel","read");
        for (int i = 0; i < calls.size(); i++) {
            var call = calls.get(i);
            assertThat(call.uri().toString()).startsWith("https://runtime.invalid/api/worker-runs/v1/runs");
            assertThat(call.headers().firstValue("X-AIFABRIC-RUNTIME-API-KEY")).contains(config.getBackendApiKey());
            var token = call.headers().firstValue("X-AIFABRIC-RUNTIME-AUTHORIZATION").orElseThrow().split("\\.");
            assertThat(token[0]).isEqualTo("Bearer rpa1");
            assertThat(token[2]).isEqualTo(ReviewSignatures.hmac(config.getAssertionSigningKey(), token[1]));
            var claims = object(Base64.getUrlDecoder().decode(token[1]));
            assertThat(claims).containsEntry("sub","produs-backend").containsEntry("subjectType","TRUSTED_BACKEND")
                    .containsEntry("callerType","TRUSTED_BACKEND").containsEntry("tenantId","tenant")
                    .containsEntry("authMode","PRIVATE_RUNTIME_BACKEND_MEDIATED").doesNotContainKey("sessionId");
            long ttl = Instant.parse((String) claims.get("exp")).getEpochSecond() - Instant.now().getEpochSecond();
            var scopes = new TreeSet<>(Set.of("worker:" + operations.get(i)));
            if (i < 2) {
                assertThat(ttl).isBetween(890L,900L);
                scopes.add("action:worker_record_proposal");
                scopes.add("specialist:workflow-repository-review@1");
                for (String tool : List.of("start","steer","status","cancel"))
                    scopes.add("action:mcp_" + hash("connection\nprodus.review." + tool).substring(0,24));
            } else assertThat(ttl).isBetween(80L,90L);
            assertThat(claims.get("scopes")).isEqualTo(List.copyOf(scopes));
            if (call.bodyPublisher().isPresent()) {
                var publisher = call.bodyPublisher().orElseThrow();
                var buffer = new java.io.ByteArrayOutputStream();
                publisher.subscribe(new java.util.concurrent.Flow.Subscriber<>() {
                    public void onSubscribe(java.util.concurrent.Flow.Subscription sub) { sub.request(Long.MAX_VALUE); }
                    public void onNext(java.nio.ByteBuffer data) { byte[] b = new byte[data.remaining()]; data.get(b); buffer.writeBytes(b); }
                    public void onError(Throwable error) { throw new AssertionError(error); }
                    public void onComplete() {}
                });
                var payload = object(buffer.toByteArray());
                if (i < 2) assertThat(payload).containsOnlyKeys("objective","specialistId","reviewGrantRef","snapshotRef")
                        .containsEntry("specialistId","repository-review").containsEntry("reviewGrantRef","grant").containsEntry("snapshotRef","snapshot");
                else if (i == 4) assertThat(payload).containsExactlyInAnyOrderEntriesOf(
                        Map.of("answer","answer","inputRequestId","q","expectedRevision",4));
                else assertThat(payload).containsOnlyKeys("expectedRevision","reason").containsEntry("expectedRevision",5);
            }
        }
    }
}
