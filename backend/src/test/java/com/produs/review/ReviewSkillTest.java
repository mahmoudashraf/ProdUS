package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.*;
import java.util.*;

import static org.assertj.core.api.Assertions.*;

class ReviewSkillTest {
    @Test
    void categoriesAndSuggestionsAreBounded() {
        assertThat(SecurityDetail.category("AUTH_ACCESS_CONTROL")).isNotNull();
        assertThat(SecurityDetail.category("some third-party content")).isNull();
        assertThat(SecurityDetail.category(null)).isNull();
        assertThatThrownBy(() -> SecurityDetail.advice(Map.of("fix","https://example.com/",
                "verification","Check again","limitation","No source"))).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> SecurityDetail.advice(Map.of("fix","Not enough")))
                .isInstanceOf(RuntimeException.class);
    }

    @Test
    void detectsMissingOrReplacedSkillOnResume(@TempDir Path root) throws Exception {
        ReviewSkill.prepare(root, true);
        assertThat(ReviewSkill.instructions(root)).contains("Confidence calibration");
        Files.writeString(ReviewSkill.manifest(root), "unexpected instructions");
        assertThatThrownBy(() -> ReviewSkill.prepare(root, false)).isInstanceOf(RuntimeException.class);
        Files.delete(ReviewSkill.manifest(root));
        assertThatThrownBy(() -> ReviewSkill.prepare(root, false)).isInstanceOf(RuntimeException.class);
    }

    @Test
    @EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN", matches=".+")
    void appServerLoadsSkillAndReturnsExactAnswer(@TempDir Path root) throws Exception {
        var cli = new CodexSession(Path.of(System.getenv("PRODUS_TEST_CODEX_BIN")),root);
        var task = new CodexReadiness.Task(UUID.randomUUID(),null,"SECURITY_DETAIL",List.of());
        var history = List.of(Map.of("role","user","content","Review this saved finding only."));
        var response = cli.run(task,history,()->true, messages -> {
            assertThat(messages).isEqualTo(history);
            return new CodexReadiness.Answer("Confirm the corrective action.",100,10);
        });
        assertThat(response).isPresent();
        assertThat(response.orElseThrow().finding()).isEqualTo("Confirm the corrective action.");
        assertThat(root.resolve(task.job().toString())).doesNotExist();
    }
}
