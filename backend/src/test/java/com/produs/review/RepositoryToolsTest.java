package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class RepositoryToolsTest {
    @Test
    void workspaceExposesCompleteTrackedFilesIncludingDocumentationAndDependencies(@TempDir Path root) throws Exception {
        var fixture = RepositoryFixture.create(root,"orders");
        var checkout = new RepositoryCheckout(fixture.target(UUID.randomUUID()),root,null,fixture.path());
        var job = UUID.randomUUID();
        try {
            var workspace = checkout.workspace(job,true,()->true);
            assertThat(Files.isSameFile(workspace,fixture.path())).isFalse();
            for (var path : List.of("a.ts","b.ts","c.ts","credentials.ts","vendor/example.ts","README.md",".env")) {
                var file = workspace.resolve(path);
                assertThat(file).isRegularFile();
                assertThat(Files.mismatch(fixture.path().resolve(path),file)).as(path).isEqualTo(-1L);
            }
        } finally {
            checkout.remove(job);
        }
    }

    @Test
    void lateSourceLinesRemainReadableAcrossReviewPhases(@TempDir Path root) throws Exception {
        var fixture = RepositoryFixture.create(root,"orders");
        var checkout = new RepositoryCheckout(fixture.target(UUID.randomUUID()),root,null,fixture.path());
        var job = UUID.randomUUID();
        try {
            var workspace = checkout.workspace(job,true,()->true);
            var lines = Files.readAllLines(workspace.resolve("b.ts"));
            assertThat(lines.get(66)).startsWith("function unrequested");

            var resumed = checkout.workspace(job,false,()->true);
            assertThat(Files.readAllLines(resumed.resolve("b.ts"))).isEqualTo(lines);
        } finally {
            checkout.remove(job);
        }
    }
}
