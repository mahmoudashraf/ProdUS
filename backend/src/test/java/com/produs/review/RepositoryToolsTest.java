package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

import static com.produs.review.ReviewJson.hash;
import static com.produs.review.ReviewJson.json;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;

class RepositoryToolsTest {
    @Test
    void existingConnectionsKeepTheirEvidenceIdButRequireNewApproval() {
        var source = UUID.randomUUID();
        var sha = "a".repeat(40);
        var legacy = "repository-reliability-performance-v1";
        for (var pin : List.of(new ReviewRepository(source, "GITHUB", "org/product", "main", sha),
                new ReviewRepository(source, "GITHUB", "org/product", "main", sha, 27L))) {
            // Encode the previous release independently of the current policy.
            var oldApproval = hash(json(pin.privateRepositoryId() == null
                    ? List.of(legacy, source, "GITHUB", "org/product", "main", sha, 4, 60, 12000, 10000)
                    : List.of(legacy, "private", 27L, source, "GITHUB", "org/product", "main", sha, 4, 60, 12000, 10000)));
            var evidence = UUID.nameUUIDFromBytes(oldApproval.getBytes(UTF_8));
            assertThat(pin.source().repositoryId()).isEqualTo(evidence);
            assertThat(pin.digest()).isNotEqualTo(oldApproval).isEqualTo(hash(json(List.of(
                    "repository-native-checkout-v2", evidence, "GITHUB", "org/product", "main", sha))));
        }
    }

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
