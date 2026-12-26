package com.produs.journey;

import com.produs.review.ReviewProperties;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpRequest;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

import static com.produs.journey.JourneyData.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.mock;

/** Invoked in two stages by LoomAI's offline mixed-Brain qualification. No network or real identities. */
@EnabledIfSystemProperty(named = "produs.wire", matches = "request|response")
class JourneyWireContractTest {
    @Test void publishedTasksUseTheReviewedContract() throws Exception {
        var dir = Path.of(System.getProperty("produs.exchange"));
        var publication = read(Files.readString(dir.resolve("reviewed.json")));
        var manifest = publication.required("manifest");
        var fixture = publication.required("fixture");
        var settings = new JourneySettings();
        settings.setEnabled(true);
        settings.setRecommendations(true);
        settings.setMaxDailyStarts(4);
        settings.setOrigin(URI.create("https://offline.invalid"));
        settings.setApiKey("a".repeat(42));
        settings.setSigningKey("b".repeat(42));
        settings.setSubject("fixture-task-client");
        settings.setTenantId("tenant");
        settings.setCustomerId("customer");
        settings.setIssuer("fixture-issuer");
        settings.setAudience("fixture-task-api");
        settings.setDeploymentId(manifest.required("deploymentId").asText());
        settings.setRelease(manifest.required("versionId").asText());
        settings.setTaskHash(manifest.at("/behaviorConfig/managedTasks/contentHash").asText());
        var client = new JourneyRuntime(settings, mock(ReviewProperties.class));
        var codes = new ArrayList<>(List.of("journey-next", "journey-experiment", "journey-interpret", "journey-plan"));
        if (fixture.path("inputs").has("journey-assess")) {
            settings.setAssessment(true);
            codes.add("journey-assess");
        }
        if ("request".equals(System.getProperty("produs.wire"))) {
            var requests = obj();
            for (String code : codes) {
                var input = code.equals("journey-assess") ? fixture.at("/inputs/journey-assess") : fixture.required("input");
                var call = client.request(code, read(input.toString()), UUID.randomUUID());
                assertThat(call.method()).isEqualTo("POST");
                assertThat(call.uri().getHost()).isEqualTo("offline.invalid");
                requests.set(code, obj("path", call.uri().getPath(), "headers", call.headers().map(), "body", body(call)));
            }
            Files.writeString(dir.resolve("requests.json"), requests.toString(), StandardOpenOption.CREATE_NEW);
        } else {
            var responses = read(Files.readString(dir.resolve("responses.json")));
            for (String code : codes) {
                var response = read(responses.required(code).toString());
                var answer = client.parse(code, response);
                assertThat(answer.path("status").asText()).isEqualTo("draft");
                var output = JourneyTasks.validate(code, read(answer.required("output").toString()), List.of("e1", "e2"));
                if (code.equals("journey-assess"))
                    assertThat(output.required("topic")).isEqualTo(fixture.at("/inputs/journey-assess/topic"));
                assertThat(output).isEqualTo(fixture.path("outputs").required(code));
                response.put("taskConfigurationHash", "not-the-published-bundle");
                assertThatThrownBy(() -> client.parse(code, response))
                    .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
            }
        }
    }

    private static String body(HttpRequest request) throws Exception {
        var text = new CompletableFuture<String>();
        request.bodyPublisher().orElseThrow().subscribe(new Flow.Subscriber<>() {
            final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            public void onSubscribe(Flow.Subscription subscription) { subscription.request(Long.MAX_VALUE); }
            public void onNext(ByteBuffer buffer) {
                byte[] chunk = new byte[buffer.remaining()];
                buffer.get(chunk);
                bytes.writeBytes(chunk);
            }
            public void onError(Throwable problem) { text.completeExceptionally(problem); }
            public void onComplete() { text.complete(bytes.toString(java.nio.charset.StandardCharsets.UTF_8)); }
        });
        return text.get(2, TimeUnit.SECONDS);
    }
}
