package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.*;

class RepositoryIsolationTest {
    @Test void executableWithoutNativeReadsIsNotReady(@TempDir Path sessions) throws Exception {
        assertThatThrownBy(() -> RepositoryIsolation.require(Path.of("/usr/bin/true"), sessions))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("isolation unavailable");
        try (var paths = Files.list(sessions)) { assertThat(paths.count()).isZero(); }
    }

    @Test
    @EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    void checksRealCliBeforeAnnouncingSourceCapacity(@TempDir Path sessions) throws Exception {
        var existing = Files.writeString(sessions.resolve("existing"), "other job");
        RepositoryIsolation.require(Path.of(System.getenv("PRODUS_TEST_CODEX_BIN")), sessions);
        assertThat(existing).hasContent("other job");
        try (var paths = Files.list(sessions)) { assertThat(paths.toList()).containsExactly(existing); }
    }
}
