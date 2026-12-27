package com.produs.review;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

import static org.assertj.core.api.Assertions.*;

class StudioSkillTest {
    @Test
    void teamQueryLoadCanBeImportedWithTheStudioParser() throws Exception {
        var markdown=java.nio.file.Files.readString(java.nio.file.Path.of("../AI-Skills/studio/team-query-load/SKILL.md"));
        assertThat(StudioSkill.parse(markdown).method().pin())
                .isEqualTo("SK_TEAM_QUERY_LOAD:studio-team-query-load:1:"+ReviewJson.hash(markdown));
    }

    static final String FILE = """
            ---
            id: CACHE_POLICY
            name: Cache efficiency
            category: Performance
            description: Look for repeated work on customer screens.
            service: Application performance
            ---
            ## Objective
            Reduce avoidable work.
            ## Instructions
            Trace repeated fetches and consider invalidation.
            ## Findings
            Cite the file, impact, suggested change and proof.
            """;

    @Test
    void oneFileIsCanonicalAndConfinedToItsTurn() {
        var skill = StudioSkill.parse(FILE.replace("\n","\r\n"));
        assertThat(skill.markdown()).isEqualTo(FILE);
        assertThat(skill.method().pin()).isEqualTo("SK_CACHE_POLICY:studio-cache-policy:1:" + ReviewJson.hash(FILE));
        assertThat(skill.preview()).contains("Trace repeated fetches", "SK_CACHE_POLICY");
        var other = StudioLibrary.convert(PhaseMethod.ALL.get(1));
        var plan = new ReviewPlan(List.of("SK_LIB_RELIABILITY","SK_CACHE_POLICY"),true,List.of(other,skill));
        assertThat(ReviewPlan.restore(plan.encoded(),plan.snapshot())).isEqualTo(plan);
        assertThat(plan.supportedBy(null)).isFalse();
        var digest = plan.selectionDigest();
        assertThat(plan.method(digest, "OVERVIEW")).isNull();
        assertThat(plan.method(digest, "SK_LIB_RELIABILITY").instructions()).doesNotContain("SK_CACHE_POLICY");
        var reordered = new ReviewPlan(List.of("SK_CACHE_POLICY","SK_LIB_RELIABILITY"),true,List.of(skill,other));
        assertThat(reordered.supportedBy(digest)).isFalse();
        assertThatThrownBy(() -> reordered.method(digest,"SK_CACHE_POLICY")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> plan.method(digest,"SK_OTHER")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> ReviewPlan.restore("SK_OTHER",plan.snapshot())).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> ReviewPlan.restore(plan.encoded(),null)).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void migratedCatalogueKeepsTheMethodBodiesAndSpecialInventoryContract() {
        assertThat(PhaseMethod.ALL).hasSize(26);
        for (var method : PhaseMethod.ALL) {
            var skill = StudioLibrary.convert(method);
            assertThat(skill.markdown()).contains(method.instructions().split("\n---\n", 2)[1].strip());
            assertThat(StudioLibrary.original(skill.card().area())).isEqualTo(method.phase());
            assertThat(ReviewObservation.canVerifyTopic(skill.card().area())).isEqualTo(!method.phase().equals("CONTROLS"));
            assertThat(ReviewObservation.migratedTopic(method.phase(), skill.card().area()))
                    .isEqualTo(!method.phase().equals("CONTROLS"));
            assertThat(ReviewObservation.migratedTopic(method.phase(), "SK_CACHE_POLICY")).isFalse();
        }
    }

    @Test
    void malformedFilesAndBuiltinOverridesAreRejected() {
        for (String value : List.of(FILE + "a".repeat(8192),FILE.replace("CACHE_POLICY","PERFORMANCE"),
                FILE.replace("CACHE_POLICY","SK_OTHER"), FILE.replace("CACHE_POLICY","AB__CD"),
                FILE.replace("name:", "id: DUPLICATE\nname:"), FILE.replace("name:", "tools: all\nname:"),
                FILE.replace("## Objective", "## Instructions"), FILE.replace("Reduce avoidable work.", ""),
                FILE.replace("## Instructions", "## Bad"), FILE.replace("## Findings","## Findings\u200b"))) {
            assertThatThrownBy(() -> StudioSkill.parse(value)).isInstanceOf(ResponseStatusException.class);
        }
    }
}
