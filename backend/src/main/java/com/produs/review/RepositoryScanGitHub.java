package com.produs.review;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CancellationException;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

@Component
class RepositoryScanGitHub {
    private static final Duration TIMEOUT = Duration.ofSeconds(15);
    private static final int COMMIT_LIMIT = 128 * 1024;
    private static final int TREE_LIMIT = 4 * 1024 * 1024;
    private final HttpClient http;

    RepositoryScanGitHub() {
        this(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4))
                .proxy(HttpClient.Builder.NO_PROXY).followRedirects(HttpClient.Redirect.NEVER).build());
    }

    RepositoryScanGitHub(HttpClient http) {
        this.http = http;
    }

    RepositoryScanMetrics scan(ReviewRepository pin) {
        return scan(pin, null);
    }

    RepositoryScanMetrics scan(ReviewRepository pin, PrivateGitHubAccess.Access access) {
        if (!"GITHUB".equals(pin.provider()) || (access == null) != (pin.privateRepositoryId() == null)
                || access != null && (access.repositoryId != pin.privateRepositoryId()
                || !access.name.equalsIgnoreCase(pin.name()))) throw ReviewJson.denied();
        long deadline = System.nanoTime() + TIMEOUT.toNanos();
        String base = "https://api.github.com/repos/" + pin.name() + "/git/";
        // GitHub identifies the root tree by its own SHA, not the commit SHA.
        byte[] commit = get(base + "commits/" + pin.revision(), COMMIT_LIMIT, deadline, access);
        Map<String, Object> metadata;
        try {
            metadata = ReviewJson.object(commit);
        } catch (ResponseStatusException malformed) {
            throw unavailable();
        }
        if (!pin.revision().equals(metadata.get("sha")) || !(metadata.get("tree") instanceof Map<?, ?> tree)
                || !(tree.get("sha") instanceof String sha) || !sha.matches("[a-f0-9]{40}")) throw unavailable();
        byte[] body = get(base + "trees/" + sha + "?recursive=1", TREE_LIMIT, deadline, access);
        return RepositoryScanMetrics.measure(sha, body);
    }

    private byte[] get(String url, int limit, long deadline, PrivateGitHubAccess.Access access) {
        long remaining = deadline - System.nanoTime();
        if (remaining <= 0) throw unavailable();
        var request = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofNanos(remaining))
                .header("Accept", "application/vnd.github+json")
                .header("User-Agent", "ProdUS-Repository-Scan").GET();
        if (access != null) request.header("Authorization", "Bearer " + access.token);
        var response = http.sendAsync(request.build(), info -> new LimitedBody(limit));
        try {
            // Bound the entire download, including a stalled body after headers arrived.
            remaining = deadline - System.nanoTime();
            var result = response.get(remaining, TimeUnit.NANOSECONDS);
            if (result.statusCode() == 403 || result.statusCode() == 429)
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "GitHub temporarily unavailable");
            if (result.statusCode() != 200) throw unavailable();
            return result.body();
        } catch (InterruptedException interrupted) {
            response.cancel(true);
            Thread.currentThread().interrupt();
            throw unavailable();
        } catch (CancellationException | ExecutionException | TimeoutException failure) {
            response.cancel(true);
            throw unavailable();
        }
    }

    static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Complete pinned GitHub tree unavailable");
    }

    // Check each chunk before buffering, including when Content-Length is absent.
    static final class LimitedBody implements HttpResponse.BodySubscriber<byte[]> {
        private final HttpResponse.BodySubscriber<byte[]> body = HttpResponse.BodySubscribers.ofByteArray();
        private Flow.Subscription subscription;
        private int remaining;

        LimitedBody(int limit) {
            remaining = limit;
        }

        public CompletionStage<byte[]> getBody() { return body.getBody(); }

        public void onSubscribe(Flow.Subscription subscription) {
            this.subscription = subscription;
            body.onSubscribe(subscription);
        }

        public void onNext(List<ByteBuffer> buffers) {
            for (var buffer : buffers) {
                if (buffer.remaining() > remaining) {
                    subscription.cancel();
                    body.onError(new IOException("GitHub response exceeded limit"));
                    return;
                }
                remaining -= buffer.remaining();
            }
            body.onNext(buffers);
        }

        public void onError(Throwable failure) { body.onError(failure); }
        public void onComplete() { body.onComplete(); }
    }
}
