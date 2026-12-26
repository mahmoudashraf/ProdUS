package com.produs.review;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.ArgumentMatchers;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static com.produs.review.ConnectedGitHub.Target;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ConnectedGitHubTest {
    private static final String BRANCH = "release/produs-review-01082-0875";
    private static final String SHA = "a".repeat(40);
    private static final String PUBLIC = """
            {"full_name":"Org/Repo","private":false,"visibility":"public","default_branch":"main"}
            """;
    private final HttpClient http = mock(HttpClient.class);
    private final ConnectedGitHub github = new ConnectedGitHub(http);

    @Test
    void scopedCredentialCannotBeUsedForAnotherRepositoryOrOwner(@org.junit.jupiter.api.io.TempDir java.nio.file.Path dir)
            throws Exception {
        var owner = java.util.UUID.randomUUID();
        var product = java.util.UUID.randomUUID();
        var access = new PrivateGitHubAccess(dir, owner, product);
        var file = dir.resolve(access.filename("org/repo"));
        var data = new java.util.HashMap<String,Object>();
        data.put("owner",owner);
        data.put("product",product);
        data.put("repository","Org/Repo");
        data.put("repositoryId","321");
        data.put("token","ghs_" + "x".repeat(32));
        data.put("expiresAt", java.time.Instant.now().plusSeconds(600).toString());
        java.nio.file.Files.writeString(file, ReviewJson.json(data));
        assertThat(access.names()).containsExactly("Org/Repo");
        assertThat(new PrivateGitHubAccess(dir, owner, java.util.UUID.randomUUID()).names()).isEmpty();
        assertThat(new PrivateGitHubAccess(dir, java.util.UUID.randomUUID(), product).names()).isEmpty();
        assertThatThrownBy(() -> access.require("org/repo", 322L)).hasMessageContaining("403");
        var grant = access.require("org/repo", 321L);
        assertThatThrownBy(() -> github.resolve(new Target("org/other",null),grant)).hasMessageContaining("403");
        verifyNoInteractions(http);
        var metadata = PUBLIC.replace("false","true").replace("public","private").replace("{","{\"id\":321,");
        respond(200,metadata,ref("main",SHA));
        assertThat(github.resolve(new Target("org/repo",null),grant).revision()).isEqualTo(SHA);
        var requests = ArgumentCaptor.forClass(HttpRequest.class);
        verify(http, times(2)).send(requests.capture(), any());
        assertThat(requests.getAllValues()).allSatisfy(req -> {
            assertThat(req.headers().firstValue("Authorization")).contains("Bearer " + grant.token);
            assertThat(req.uri().toString()).doesNotContain(grant.token);
        });
        respond(200,metadata.replace("321","322"),null);
        assertThatThrownBy(() -> github.resolve(new Target("org/repo",null),grant)).hasMessageContaining("400");
        data.put("expiresAt", java.time.Instant.now().minusSeconds(1).toString());
        java.nio.file.Files.writeString(file, ReviewJson.json(data));
        assertThat(access.names()).isEmpty();
        assertThatThrownBy(() -> access.require("org/repo",321L)).hasMessageContaining("403");
    }

    @Test
    void resolvesPublicBranchUsingTheExactSlashSeparatedRef() throws Exception {
        respond(200, PUBLIC, ref(BRANCH, SHA));
        var target = Target.parse("https://github.com/org/repo.git/", BRANCH);
        assertThat(github.resolve(target)).isEqualTo(new ConnectedGitHub.Head("Org/Repo", BRANCH, SHA));

        var requests = ArgumentCaptor.forClass(HttpRequest.class);
        verify(http, times(2)).send(requests.capture(), any());
        assertThat(requests.getAllValues()).extracting(req -> req.uri().toString()).containsExactly(
                "https://api.github.com/repos/org/repo",
                "https://api.github.com/repos/org/repo/git/ref/heads/" + BRANCH);
        assertThat(requests.getAllValues()).allSatisfy(req -> {
            assertThat(req.method()).isEqualTo("GET");
            assertThat(req.headers().firstValue("Authorization")).isEmpty();
            assertThat(req.timeout()).isPresent();
        });
    }

    @Test
    void omittedBranchUsesThePublicDefaultEvenWithSlashes() throws Exception {
        respond(200, PUBLIC.replace("main", BRANCH), ref(BRANCH, SHA));
        assertThat(github.resolve(Target.parse("https://github.com/Org/Repo", null)).branch()).isEqualTo(BRANCH);
    }

    @Test
    void rejectsUnsupportedUrlsAndInvalidBranchesBeforeHttp() {
        for (var url : new String[]{"http://github.com/org/repo", "https://github.com.invalid/org/repo",
                "https://gitlab.com/org/repo", "https://github.com:443/org/repo", "https://name@github.com/org/repo",
                "https://github.com/org/repo/tree/main", "https://github.com/org/repo?ref=other",
                "https://github.com/org/repo#fragment", "https://github.com/org%2frepo"}) {
            assertThatThrownBy(() -> github.resolve(Target.parse(url, null))).isInstanceOf(ResponseStatusException.class);
        }
        for (var branch : new String[]{"../other", "main?x", "a//b", "a/.b", "a%2Fb", "main.lock", "a/"}) {
            assertThatThrownBy(() -> github.resolve(Target.parse("https://github.com/org/repo", branch)))
                    .isInstanceOf(ResponseStatusException.class);
        }
        verifyNoInteractions(http);
    }

    @Test
    void nonPublicOrUnconfirmedRepositoriesStopAtMetadata() throws Exception {
        for (String data : new String[]{PUBLIC.replace("false", "true"), PUBLIC.replace("public", "internal"),
                PUBLIC.replace("Org/Repo", "org/renamed"), "{}", "bad JSON", " ".repeat(ReviewJson.MAX_BODY) + PUBLIC}) {
            respond(200, data, null);
            assertThatThrownBy(() -> github.resolve(new Target("org/repo", null))).isInstanceOf(ResponseStatusException.class);
            verify(http).send(any(), any());
            reset(http);
        }
        respond(301, PUBLIC, null);
        assertThatThrownBy(() -> github.resolve(new Target("org/repo", null))).isInstanceOf(ResponseStatusException.class);
        verify(http).send(any(), any());
    }

    @Test
    void requiresTheNamedRefToPointToAFullCommit() throws Exception {
        for (String data : new String[]{ref("main", SHA), ref(BRANCH, "ab12"), ref(BRANCH, SHA).replace("commit", "tag")}) {
            respond(200, PUBLIC, data);
            assertThatThrownBy(() -> github.resolve(new Target("org/repo", BRANCH)))
                    .isInstanceOf(ResponseStatusException.class);
            reset(http);
        }
    }

    private String ref(String branch, String sha) {
        return """
                {"ref":"refs/heads/%s","object":{"type":"commit","sha":"%s"}}
                """.formatted(branch, sha);
    }

    private void respond(int status, String metadata, String ref) throws Exception {
        var first = response(status, metadata);
        var replies = when(http.send(any(), ArgumentMatchers.<HttpResponse.BodyHandler<InputStream>>any()))
                .thenReturn(first);
        if (ref != null) replies.thenReturn(response(200, ref));
    }

    @SuppressWarnings("unchecked")
    private HttpResponse<InputStream> response(int status, String json) {
        HttpResponse<InputStream> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(status);
        when(response.body()).thenReturn(new ByteArrayInputStream(json.getBytes(UTF_8)));
        return response;
    }
}
