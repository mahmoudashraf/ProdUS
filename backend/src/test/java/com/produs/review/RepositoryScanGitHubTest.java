package com.produs.review;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.web.server.ResponseStatusException;

import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.IntStream;

import static com.produs.review.ReviewJson.json;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class RepositoryScanGitHubTest {
    private static final String COMMIT = "a".repeat(40);
    private static final String TREE = "b".repeat(40);
    private static final String BASE = "https://api.github.com/repos/example/project/git/";
    private final ReviewRepository pin = new ReviewRepository(UUID.randomUUID(), "GITHUB", "example/project", "main", COMMIT);
    private final HttpClient http = mock(HttpClient.class);
    private final RepositoryScanGitHub github = new RepositoryScanGitHub(http);

    @SuppressWarnings("unchecked")
    private static CompletableFuture<HttpResponse<byte[]>> response(int status, Object body) {
        HttpResponse<byte[]> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(status);
        when(response.body()).thenReturn(json(body).getBytes(UTF_8));
        return CompletableFuture.completedFuture(response);
    }

    private static Map<String, Object> entry(String path, String type, String mode, Object size) {
        return Map.of("path", path, "type", type, "mode", mode, "size", size, "sha", "c".repeat(40));
    }

    private static Map<String, Object> tree(Object... entries) {
        return Map.of("sha", TREE, "truncated", false, "tree", List.of(entries));
    }

    @Test
    void resolvesOnlyExactCommitAndRootTreeAndMeasuresRegularSourceFiles() {
        var commit = response(200, Map.of("sha", COMMIT, "tree", Map.of("sha", TREE, "url", "https://unused.invalid")));
        var tree = response(200, tree(
                entry("src", "tree", "040000", 0),
                entry("src/App.tsx", "blob", "100644", 90_000),
                entry("src/Test.java", "blob", "100755", 100_000),
                entry("src/Exact.kt", "blob", "100644", RepositoryScanMetrics.THRESHOLD),
                entry("vendor/lib.go", "blob", "100644", 110_000),
                entry("dist.min.js", "blob", "100644", 110_000),
                entry("link.py", "blob", "120000", 110_000),
                entry("module", "commit", "160000", 0),
                entry("asset.png", "blob", "100644", 110_000)));
        var calls = ArgumentCaptor.forClass(HttpRequest.class);
        when(http.<byte[]>sendAsync(calls.capture(), any())).thenReturn(commit).thenReturn(tree);

        var result = github.scan(pin);

        assertThat(result.files()).isEqualTo(3);
        assertThat(result.hotspots()).containsExactly(new RepositoryScanMetrics.Hotspot("src/Test.java", 100_000),
                new RepositoryScanMetrics.Hotspot("src/App.tsx", 90_000));
        assertThat(calls.getAllValues()).extracting(call -> call.uri().toString())
                .containsExactly(BASE + "commits/" + COMMIT, BASE + "trees/" + TREE + "?recursive=1");
        for (var call : calls.getAllValues()) {
            assertThat(call.method()).isEqualTo("GET");
            assertThat(call.headers().firstValue("Authorization")).isEmpty();
            assertThat(call.timeout().orElseThrow()).isLessThanOrEqualTo(Duration.ofSeconds(15));
        }
    }

    @Test
    void rejectsRedirectWrongCommitAndInvalidTreeIdentifierBeforeTreeLookup() {
        var redirect = response(302, Map.of());
        var changed = response(200, Map.of("sha", TREE, "tree", Map.of("sha", TREE)));
        var malformed = response(200, Map.of("sha", COMMIT, "tree", Map.of("sha", "../main")));
        when(http.<byte[]>sendAsync(any(), any())).thenReturn(redirect).thenReturn(changed).thenReturn(malformed);
        for (int i = 0; i < 3; i++) {
            assertThatThrownBy(() -> github.scan(pin)).isInstanceOf(ResponseStatusException.class).hasMessageContaining("502");
        }
        verify(http, times(3)).sendAsync(any(), any());
    }

    @Test
    void rejectsMissingMismatchedTruncatedDuplicateOrMalformedData() {
        var file = entry("App.java", "blob", "100644", 100_000);
        for (var bad : List.of(Map.of("sha", TREE, "tree", List.of()),
                Map.of("sha", TREE, "truncated", false),
                Map.of("sha", COMMIT, "truncated", false, "tree", List.of(file)),
                Map.of("sha", TREE, "truncated", true, "tree", List.of(file)),
                Map.of("sha", TREE, "truncated", "false", "tree", List.of(file)),
                tree(file, file), tree(file, entry("B.java", "blob", "100644", -1)),
                tree(entry("B.java", "blob", "100644", "100000")), tree(Map.of("path", "missing")))) {
            assertThatThrownBy(() -> RepositoryScanMetrics.measure(TREE, json(bad).getBytes(UTF_8)))
                    .isInstanceOf(ResponseStatusException.class);
        }
    }

    @Test
    void sortsTiesBeforeCappingFindingsAndRejectsExcessEntries() {
        var files = IntStream.rangeClosed(0, RepositoryScanMetrics.MAX_ENTRIES)
                .mapToObj(i -> entry("A" + i + ".ts", "blob", "100644", 70_000)).toArray();
        assertThatThrownBy(() -> RepositoryScanMetrics.measure(TREE, json(tree(files)).getBytes(UTF_8)))
                .isInstanceOf(ResponseStatusException.class);
        var metrics = RepositoryScanMetrics.measure(TREE, json(tree(java.util.Arrays.copyOf(files, 12))).getBytes(UTF_8));
        assertThat(metrics.files()).isEqualTo(12);
        assertThat(metrics.hotspots()).hasSize(RepositoryScanMetrics.MAX_FINDINGS)
                .extracting(RepositoryScanMetrics.Hotspot::path).startsWith("A0.ts", "A1.ts", "A10.ts", "A11.ts");
    }

    @Test
    @SuppressWarnings("unchecked")
    void cancelsStalledRequestAndRejectsOverflowAcrossChunks() throws Exception {
        CompletableFuture<HttpResponse<byte[]>> pending = mock(CompletableFuture.class);
        when(pending.get(anyLong(), eq(TimeUnit.NANOSECONDS))).thenThrow(new TimeoutException());
        when(http.<byte[]>sendAsync(any(), any())).thenReturn(pending);
        assertThatThrownBy(() -> github.scan(pin)).isInstanceOf(ResponseStatusException.class);
        verify(pending).cancel(true);

        var subscriber = new RepositoryScanGitHub.LimitedBody(4);
        var subscription = mock(Flow.Subscription.class);
        subscriber.onSubscribe(subscription);
        subscriber.onNext(List.of(ByteBuffer.allocate(3)));
        subscriber.onNext(List.of(ByteBuffer.allocate(1), ByteBuffer.allocate(1)));
        verify(subscription).cancel();
        assertThat(subscriber.getBody().toCompletableFuture()).isCompletedExceptionally();
    }
}
