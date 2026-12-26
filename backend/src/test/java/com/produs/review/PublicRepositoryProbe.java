package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;
import static org.junit.jupiter.api.Assertions.*;

/** Explicit operator check of a pinned public workspace. No model or application credentials. */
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
            var workspace = checkout.workspace(job, true, () -> true);
            assertTrue(Files.isDirectory(workspace, NOFOLLOW_LINKS));
            try (var files = Files.find(workspace, Integer.MAX_VALUE, (path, attrs) ->
                    attrs.isRegularFile() && attrs.size() > 0 && !path.startsWith(workspace.resolve(".git")))) {
                var sample = files.findFirst().orElseThrow(() -> new AssertionError("No nonempty repository file"));
                try (var input = Files.newInputStream(sample, NOFOLLOW_LINKS)) {
                    assertNotEquals(-1, input.read());
                }
            }
            assertEquals(workspace, checkout.workspace(job, false, () -> true));
            System.out.printf("Public repository: %d source files, %d large files%n",
                    scan.files(), scan.hotspots().size());
        } finally {
            checkout.remove(job);
        }
        try (var remaining = Files.list(directory)) { assertEquals(0, remaining.count()); }
    }
}
