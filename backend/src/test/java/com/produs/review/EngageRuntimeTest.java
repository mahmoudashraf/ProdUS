package com.produs.review;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class EngageRuntimeTest {
    private final String conversation = "00000000-0000-4000-8000-000000000003";
    private final EngageRuntime.Approval approval = new EngageRuntime.Approval(
            "repository-review", "fixture-grant-123", "fixture-snapshot-123", "Review the approved fixture.");

    @Test
    void signedMessages() throws Exception {
        var config = new ReviewProperties();
        ReviewSchema.specialist(config);
        config.setEnabled(true);
        config.setOwnerEnabled(true);
        config.setPilotId("pilot");
        config.setConnectedRepositories(true);
        config.setSkillStudioEnabled(true);
        config.setApplicationSubject("app:review");
        config.setBindingId("reviews");
        config.setRuntimeOrigin(URI.create("https://runtime.invalid"));
        config.setRuntimeSecret(ReviewIntegrationTest.RUNTIME);
        config.setRuntimeKeyId("runtime");
        config.setWorkerSecret(ReviewIntegrationTest.WORKER);
        config.setWorkerKeyId("worker");
        config.setMcpKey(ReviewIntegrationTest.MCP);
        config.setBackendApiKey("synthetic-backend-authentication-01");
        config.setAssertionSigningKey("test-assertion-signing-key-0000002");
        config.setDeploymentId("dep-test");
        config.setAudience("dep-test");
        config.setIssuer("test-issuer");
        var settings = new EngageProperties();
        settings.setEnabled(true);
        settings.setOwnerId(UUID.fromString("00000000-0000-4000-8000-000000000001"));
        settings.setProductId(UUID.randomUUID());
        settings.setSourceId(UUID.randomUUID());
        settings.setRevision("a".repeat(40));
        settings.setInstallationId("fixture");
        settings.setAssignmentRevision("1");
        settings.setOrigin("https://owner.invalid");
        settings.setManagerScopes(List.of("specialist:workflow-manager@1","specialist:workflow-repository-review@1"));
        var http = mock(HttpClient.class);
        var client = new EngageRuntime(settings, config, new ReviewRuntimeClient(config, http));
        var exports = new LinkedHashMap<String,Object>();
        for (String variant : List.of("internal", "external")) {
            reset(http);
            boolean external = "external".equals(variant);
            var reply = Map.of("success",true,"conversationId",conversation,"workId","work",
                    "type","WORK_ACCEPTED","goal",Map.of("state","QUEUED"));
            var res = mock(HttpResponse.class);
            when(res.statusCode()).thenReturn(202);
            when(res.body()).thenReturn(new ByteArrayInputStream(json(reply).getBytes(UTF_8)));
            when(http.send(any(), any())).thenReturn(res);
            String query = "Review the caf\u00e9  " + variant + "  ";
            String key = "send-" + variant;
            var call = new EngageRuntime.Call(conversation, null, key, Map.of("query",query), external ? approval : null, null);
            assertThat(client.invoke(call)).isEqualTo(reply);
            var captured = ArgumentCaptor.forClass(HttpRequest.class);
            verify(http).send(captured.capture(), any());
            var request = captured.getValue();
            assertThat(request.headers().firstValue("Idempotency-Key")).contains(key);
            String auth = request.headers().firstValue("X-AIFABRIC-RUNTIME-AUTHORIZATION").orElseThrow();
            var parts = auth.split("\\.");
            assertThat(parts[2]).isEqualTo(ReviewSignatures.hmac(config.getAssertionSigningKey(), parts[1]));
            var claims = object(Base64.getUrlDecoder().decode(parts[1]));
            assertThat(claims).containsEntry("subjectType","END_USER").containsEntry("sub", settings.getOwnerId().toString());
            var sink = HttpResponse.BodySubscribers.ofByteArray();
            request.bodyPublisher().orElseThrow().subscribe(new java.util.concurrent.Flow.Subscriber<>() {
                public void onSubscribe(java.util.concurrent.Flow.Subscription s) { sink.onSubscribe(s); }
                public void onNext(java.nio.ByteBuffer b) { sink.onNext(List.of(b)); }
                public void onError(Throwable t) { sink.onError(t); }
                public void onComplete() { sink.onComplete(); }
            });
            var body = object(sink.getBody().toCompletableFuture().get());
            assertThat(body).containsEntry("query",query).containsEntry("applicationTask","CONVERSATION")
                    .containsEntry("specialistApprovals",external ? List.of(object(json(approval))) : List.of());
            assertThat(json(claims)).contains("assignment:").doesNotContain("fixture-grant", "fixture-snapshot", "worker:start");
            exports.put(variant,Map.of("path",request.uri().getPath(),"headers",Map.of("Idempotency-Key",key,
                    "X-AIFABRIC-RUNTIME-AUTHORIZATION",auth),"body",body));
        }
        String dir = System.getenv("PRODUS_ENGAGE_FIXTURES");
        if (dir != null) {
            Path root = Path.of(dir).toRealPath();
            if (!root.startsWith(Path.of(System.getProperty("java.io.tmpdir")).toRealPath())
                    && !root.startsWith(Path.of("/tmp").toRealPath())) throw new IllegalArgumentException();
            Files.writeString(root.resolve("engage.json"), json(exports), StandardOpenOption.CREATE_NEW);
        }
    }

    @Test
    void onlyManagerReviewedCompleteAnswersReachChat() {
        var call = new EngageRuntime.Call(conversation, "work", null,null,approval,null);
        var goal = new HashMap<String,Object>(Map.of("state","COMPLETE","terminal",true,"reviewedByManager",false,
                "answer","Visible","usage","hidden","diagnostics","internal"));
        var reply = Map.<String,Object>of("success",true,"conversationId",conversation,"workId","work",
                "type","WORK_STATUS","goal",goal,"system","secret");
        assertThat(json(EngageRuntime.project(call,reply))).doesNotContain("Visible","secret","hidden","internal");
        goal.put("reviewedByManager",true);
        assertThat(json(EngageRuntime.project(call,reply))).contains("Visible");
        goal.put("state","PAUSED");
        assertThat(json(EngageRuntime.project(call,reply))).doesNotContain("Visible");
        goal.put("terminal",false);
        goal.put("questions",List.of("Which screen?"));
        goal.put("canResume",true);
        assertThat(json(EngageRuntime.project(call,reply))).doesNotContain("Which screen?");
        goal.put("nextAction","ANSWER_AND_RESUME");
        assertThat(json(EngageRuntime.project(call,reply))).contains("Which screen?").doesNotContain("Visible");
        goal.put("terminal",true);
        goal.put("state","COMPLETE");
        goal.put("answer",approval.snapshotRef());
        assertThatThrownBy(() -> EngageRuntime.project(call,reply)).hasMessageContaining("502");
    }
}
