package com.produs.review;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** GitHub user credentials establish access. Only installation credentials may leave the API. */
class ReviewGitHubClient {
    private static final String API = "https://api.github.com";
    private static final ObjectMapper JSON = new ObjectMapper();
    private final ReviewGitHubApp app;
    private final HttpClient http = HttpClient.newBuilder().proxy(HttpClient.Builder.NO_PROXY)
            .followRedirects(HttpClient.Redirect.NEVER).connectTimeout(Duration.ofSeconds(3)).build();

    ReviewGitHubClient(ReviewGitHubApp app) { this.app = app; }

    record Identity(long id, String login) {}

    Identity identity(String token) {
        var user = get("/user", token);
        var login = user.path("login").asText("");
        if (user.path("id").asLong() < 1 || !login.matches("[A-Za-z0-9_-]{1,100}")) throw denied();
        return new Identity(user.get("id").asLong(), login);
    }

    String authorize(String code, String verifier) {
        return exchange(Map.of("code",code,"code_verifier",verifier,"redirect_uri",app.callback));
    }

    String refresh(String refreshToken) {
        return exchange(Map.of("grant_type","refresh_token","refresh_token",refreshToken));
    }

    private String exchange(Map<String,String> fields) {
        var body = new HashMap<>(fields);
        body.put("client_id", app.client);
        body.put("client_secret", app.secret);
        var data = request("POST","https://github.com/login/oauth/access_token",null,body);
        long now = Instant.now().getEpochSecond();
        String access = data.path("access_token").asText("");
        String refresh = data.path("refresh_token").asText("");
        long ttl = data.path("expires_in").asLong();
        long lifetime = data.path("refresh_token_expires_in").asLong();
        if (!access.startsWith("ghu_") || !refresh.startsWith("ghr_") || ttl < 60 || lifetime <= ttl) throw denied();
        return json(Map.of("access", access, "refresh", refresh, "expires", now + ttl, "until", now + lifetime));
    }

    List<String> repositories(String token) {
        var names = new TreeSet<String>(String.CASE_INSENSITIVE_ORDER);
        for (var installation : pages("/user/installations", "installations", token)) {
            long id = installation.path("id").asLong();
            if (id < 1 || !installation.path("suspended_at").isNull() || installation.path("app_id").asLong() != app.id)
                continue;
            for (var repo : pages("/user/installations/" + id + "/repositories","repositories",token)) {
                if (!repo.path("private").asBoolean() || !"private".equals(repo.path("visibility").asText())) continue;
                try {
                    names.add(new ConnectedGitHub.Target(repo.path("full_name").asText(""), null).name());
                } catch (ResponseStatusException unsupported) {
                    // One name unsupported by the review worker must not hide the other repositories.
                }
            }
        }
        return List.copyOf(names);
    }

    private List<JsonNode> pages(String path, String field, String token) {
        var items = new ArrayList<JsonNode>();
        for (int page = 1; page <= 100; page++) {
            var response = get(path + "?per_page=100&page=" + page, token);
            var entries = response.path(field);
            if (!entries.isArray()) throw denied();
            entries.forEach(items::add);
            if (entries.size() < 100 || items.size() >= response.path("total_count").asInt(Integer.MAX_VALUE)) return items;
        }
        throw unavailable();
    }

    static final class Grant {
        final String token;
        final long id;
        final Instant expiry;

        Grant(String token, long id, Instant expiry) {
            this.token = token;
            this.id = id;
            this.expiry = expiry;
        }
    }

    Grant issue(String user, String name, Long expectedId) {
        String path = "/repos/" + new ConnectedGitHub.Target(name,null).name();
        var repo = get(path, user);
        long id = repo.path("id").asLong();
        if (!matches(repo, name, id) || id < 1 || expectedId != null && id != expectedId ||
                !repo.path("permissions").path("pull").asBoolean()) throw denied();
        String jwt = app.jwt();
        var installation = get(path + "/installation",jwt);
        long installationId = installation.path("id").asLong();
        if (installationId < 1 || installation.path("app_id").asLong() != app.id
                || !installation.path("suspended_at").isNull()) throw denied();
        var grant = request("POST",API + "/app/installations/" + installationId + "/access_tokens",
                "Bearer " + jwt, Map.of("repository_ids", List.of(id), "permissions",Map.of("contents","read")));
        var token = grant.path("token").asText("");
        if (!token.matches("ghs_[A-Za-z0-9_.-]{16,2044}")) throw denied();
        try {
            var permissions = grant.path("permissions");
            if (!"read".equals(permissions.path("contents").asText())) throw denied();
            permissions.fields().forEachRemaining(entry -> {
                if (!Set.of("contents","metadata").contains(entry.getKey()) || !"read".equals(entry.getValue().asText()))
                    throw denied();
            });
            var expires = Instant.parse(grant.path("expires_at").asText(""));
            var list = get("/installation/repositories",token);
            if (expires.isBefore(Instant.now().plusSeconds(120)) || expires.isAfter(Instant.now().plusSeconds(3660))
                    || list.path("total_count").asLong() != 1 || list.path("repositories").size() != 1
                    || !matches(list.path("repositories").path(0), name, id)) throw denied();
            return new Grant(token,id,expires);
        } catch (RuntimeException ex) {
            revokeGrant(token);
            throw denied();
        }
    }

    private boolean matches(JsonNode repo, String name, long id) {
        return repo.path("id").asLong() == id && repo.path("private").asBoolean()
                && "private".equals(repo.path("visibility").asText()) && name.equalsIgnoreCase(repo.path("full_name").asText());
    }

    void revokeGrant(String token) {
        try {
            request("DELETE", API + "/installation/token", "Bearer " + token, null);
        } catch (ResponseStatusException ignored) {
            // Local access has been removed. GitHub also expires installation tokens within one hour.
        }
    }

    boolean revokeUser(String token) {
        try {
            var basic = Base64.getEncoder().encodeToString((app.client + ":" + app.secret).getBytes(UTF_8));
            request("DELETE", API + "/applications/" + app.client + "/token", "Basic " + basic, Map.of("access_token",token));
            return true;
        } catch (ResponseStatusException failure) { return false; }
    }

    private JsonNode get(String path,String token) {
        return request("GET", API + path, "Bearer " + token, null);
    }

    JsonNode request(String method,String url,String auth,Object payload) {
        var request = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(8))
                .header("User-Agent","ProdUS-Repository-Reviews").header("Accept","application/json")
                .header("Content-Type","application/json");
        if (auth != null) request.header("Authorization",auth);
        request.method(method,payload == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(json(payload)));
        try {
            var result = http.send(request.build(),HttpResponse.BodyHandlers.ofByteArray());
            int status = result.statusCode();
            if (status == 204) return JSON.createObjectNode();
            if (status == 401 || status == 404 || status == 422) throw denied();
            if (status != 200 && status != 201 || result.body().length > 4_000_000) throw unavailable();
            var node = JSON.readTree(result.body());
            if (node == null || !node.isObject()) throw unavailable();
            return node;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw unavailable();
        } catch (IOException ex) { throw unavailable(); }
    }

    private ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.BAD_GATEWAY,"GitHub is temporarily unavailable");
    }
}
