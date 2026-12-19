package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;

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
            var index = new RepositoryExplorer(checkout, job, () -> true, tree);
            assertFalse(index.catalog().isEmpty());
            assertFalse(index.index(1).isEmpty());
            assertEquals(tree, checkout.open(job, false, () -> true));
            System.out.printf("Public repository: %d source files, %d large files, %d eligible files on %d pages%n",
                    scan.files(), scan.hotspots().size(), tree.size(), index.pageCount());
        } finally {
            checkout.remove(job);
        }
        try (var remaining = Files.list(directory)) { assertEquals(0, remaining.count()); }
    }
}
