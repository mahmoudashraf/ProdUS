package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.produs.review.ReviewJson.object;
import static org.junit.jupiter.api.Assertions.*;

/** Explicit operator check only. No model, checkout of a working tree, or application credentials. */
@EnabledIfEnvironmentVariable(named = "PRODUS_PUBLIC_REPO", matches = "https://github[.]com/.+")
class PublicRepositoryProbe {
    @Test
    void verifyPublicConnectionAndReadOnlyClone(@TempDir Path directory) throws Exception {
        var target = ConnectedGitHub.Target.parse(System.getenv("PRODUS_PUBLIC_REPO"), System.getenv("PRODUS_PUBLIC_BRANCH"));
        var head = new ConnectedGitHub().resolve(target);
        assertEquals(System.getenv("PRODUS_PUBLIC_COMMIT"), head.revision());
        var pin = new ReviewRepository(UUID.randomUUID(), "GITHUB", head.name(), head.branch(), head.revision());
        var scan = new RepositoryScanGitHub().scan(pin);
        var checkout = new RepositoryCheckout(pin, directory, null, null);
        UUID job = UUID.randomUUID();
        try {
            var tree = checkout.open(job, true, () -> true);
            var explorer = new RepositoryExplorer(checkout, job, () -> true, tree);
            var sample = object(explorer.call("repo_find", Map.of("query","","content",false)));
            var matches = (List<?>) sample.get("matches");
            assertFalse(matches.isEmpty());
            for (var match : matches) {
                if (!explorer.canRead()) break;
                var path = ((Map<?,?>) match).get("path");
                var window = object(explorer.call("repo_read", Map.of("path",path,"startLine",1)));
                if (window.containsKey("error")) continue;
                assertEquals(1, window.get("file"));
                assertEquals(path, explorer.files().getFirst().path());
                assertTrue(window.get("code") instanceof String code && !code.isBlank());
                break;
            }
            assertTrue(explorer.hasReads());
            assertEquals(tree, checkout.open(job, false, () -> true));
            System.out.printf("Public repository: %d source files, %d large files, %d eligible files%n",
                    scan.files(), scan.hotspots().size(), tree.size());
        } finally {
            checkout.remove(job);
        }
        try (var remaining = Files.list(directory)) { assertEquals(0, remaining.count()); }
    }
}
