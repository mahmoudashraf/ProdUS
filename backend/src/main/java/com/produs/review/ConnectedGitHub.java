package com.produs.review;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;

import static com.produs.review.ReviewJson.*;

@Component
class ConnectedGitHub {
    private static final Pattern URL = Pattern.compile("(?i:https://github\\.com/)([^/]+/[^/]+?)(?:\\.git)?/?");
    private static final Pattern NAME = Pattern.compile("[A-Za-z0-9_-]+/[A-Za-z0-9_-][A-Za-z0-9_.-]*");
    private static final String API = "https://api.github.com/repos/";
    private final HttpClient http;

    ConnectedGitHub() {
        this(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
                .proxy(HttpClient.Builder.NO_PROXY).followRedirects(HttpClient.Redirect.NEVER).build());
    }

    ConnectedGitHub(HttpClient http) {
        this.http = http;
    }

    record Target(String name, String branch) {
        Target {
            if (name.length() > 250 || !NAME.matcher(name).matches() || name.contains("..") || name.endsWith(".git"))
                throw invalid();
            if (branch != null) checkBranch(branch);
        }

        static Target parse(String url, String branch) {
            if (url == null || url.length() > 300) throw invalid();
            var match = URL.matcher(url);
            if (!match.matches()) throw invalid();
            return new Target(match.group(1), branch);
        }
    }

    private static void checkBranch(String branch) {
        if (branch.length() > 180 || !branch.matches("[A-Za-z0-9_][A-Za-z0-9_./-]*")
                || branch.contains("..") || branch.contains("//") || branch.contains("/.") || branch.endsWith("/")
                || branch.endsWith(".") || branch.endsWith(".lock") || branch.contains(".lock/")) throw invalid();
    }

    record Head(String name, String branch, String revision) {}

    Head resolve(Target target) {
        return resolve(target, null);
    }

    record Details(Head head, String description, String language, String homepage) {}

    Head resolve(Target target, PrivateGitHubAccess.Access access) {
        return details(target, access).head();
    }

    Details details(Target target, PrivateGitHubAccess.Access access) {
        if (access != null && !target.name().equalsIgnoreCase(access.name)) throw denied();
        String base = API + target.name();
        var repository = get(base, access);
        boolean expected = access == null
                ? Boolean.FALSE.equals(repository.get("private")) && "public".equals(repository.get("visibility"))
                : Boolean.TRUE.equals(repository.get("private")) && "private".equals(repository.get("visibility"))
                  && Long.toString(access.repositoryId).equals(String.valueOf(repository.get("id")));
        if (!expected
                || !(repository.get("full_name") instanceof String name) || !NAME.matcher(name).matches()
                || !target.name().equalsIgnoreCase(name))
            throw invalid();
        String branch = target.branch() == null ? text(repository, "default_branch", 180) : target.branch();
        checkBranch(branch);
        // GitHub's exact git/ref route accepts the entire slash-separated ref, not a tag or commit fallback.
        var ref = get(base + "/git/ref/heads/" + branch, access);
        if (!("refs/heads/" + branch).equals(ref.get("ref")) || !(ref.get("object") instanceof Map<?, ?> commit)
                || !"commit".equals(commit.get("type")) || !(commit.get("sha") instanceof String sha)
                || !sha.matches("[0-9a-f]{40}")) throw unavailable();
        return new Details(new Head(name, branch, sha), field(repository,"description",1000),
                field(repository,"language",80), field(repository,"homepage",250));
    }

    private String field(Map<String,Object> repository, String key, int limit) {
        return repository.get(key) instanceof String value && value.length() <= limit ? value.trim() : "";
    }

    private Map<String, Object> get(String url, PrivateGitHubAccess.Access access) {
        var request = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(5))
                .header("Accept", "application/vnd.github+json").header("User-Agent", "ProdUS-Review");
        if (access != null) request.header("Authorization", "Bearer " + access.token);
        try {
            var response = http.send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
            try (var body = response.body()) {
                switch (response.statusCode()) {
                    case 200 -> { }
                    case 404, 409, 422 -> throw invalid();
                    case 403, 429 -> throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "GitHub temporarily unavailable");
                    default -> throw unavailable();
                }
                // The HTTP timeout covers receipt of headers, not reads from the returned stream.
                var read = new FutureTask<>(() -> body.readNBytes(MAX_BODY + 1));
                Thread.startVirtualThread(read);
                byte[] bytes = read.get(3, TimeUnit.SECONDS);
                if (bytes.length > MAX_BODY) throw unavailable();
                try {
                    return object(bytes);
                } catch (ResponseStatusException malformed) {
                    throw unavailable();
                }
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw unavailable();
        } catch (IOException | ExecutionException | TimeoutException failure) {
            throw unavailable();
        }
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.BAD_GATEWAY, "GitHub did not confirm the repository revision");
    }
}
