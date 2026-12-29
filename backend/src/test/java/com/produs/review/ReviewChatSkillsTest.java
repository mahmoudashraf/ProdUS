package com.produs.review;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

import static com.produs.review.ReviewJson.*;
import static org.assertj.core.api.Assertions.*;

class ReviewChatSkillsTest {
    private static StudioSkill skill(String id) {
        return StudioSkill.parse("""
                ---
                id: %s
                name: %s
                category: Engineering
                description: Checks the selected execution path
                service: Engineering
                ---
                ## Objective
                Inspect the selected scope.
                ## Instructions
                Trace the request.
                ## Findings
                Cite the file and line.
                """.formatted(id,id));
    }

    private final List<StudioSkill> skills = List.of(skill("LATENCY"),skill("LISTS"),skill("DATABASE"),skill("CACHE"));
    private final ReviewPlan plan = new ReviewPlan(List.of(ChatSkills.TOPIC),true,skills,true);

    @Test void exactOrderAndContentSurviveStorageButUnselectedMethodsDoNotEnterTheReceipt() {
        var restored = ReviewPlan.restore(ChatSkills.TOPIC,plan.snapshot());
        assertThat(restored).isEqualTo(plan);
        assertThat(restored.supportedBy(plan.selectionDigest())).isTrue();
        var choice = ChatSkills.select(restored,"SKILLS=SK_LISTS,SK_DATABASE,SK_LATENCY; Inspect; cite evidence.");
        assertThat(choice.directive()).isEqualTo("Inspect; cite evidence.");
        assertThat(choice.skills()).containsExactly(skills.get(1),skills.get(2),skills.get(0));
        assertThat(choice.receipt()).doesNotContain("SK_CACHE","## Instructions");
        assertThat(object(choice.receipt()).get("skills")).isEqualTo(List.of(object(json(skills.get(1).card()))));
        assertThat(ChatSkills.select(restored,"SKILLS=SK_DATABASE,SK_LISTS,SK_LATENCY; Inspect.").pin())
                .isNotEqualTo(choice.pin());
        var changed = ReviewPlan.restore(ChatSkills.TOPIC,plan.snapshot().replace("Trace the request.","Check the request."));
        assertThat(changed.supportedBy(plan.selectionDigest())).isFalse();
        assertThatThrownBy(() -> ReviewPlan.restore("SK_LISTS",plan.snapshot()))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test void rejectMalformedOrOutOfScopeChoicesRatherThanFallingBack() {
        for (String input : List.of("SKILLS=; foo","SKILLS=SK_LISTS;  ","SKILLS=SK_LISTS foo",
                "SKILLS=SK_LISTS, SK_LISTS; foo","SKILLS=SK_LISTS,; foo","SKILLS=SK_LISTS,SK_LISTS; foo",
                "SKILLS=SK_LISTS,SK_LATENCY,SK_DATABASE,SK_CACHE; foo","SKILLS=SK_OTHER; foo",
                "SKILLS=SK_LISTS; foo\nskills=SK_CACHE; bar","SKILLS=SK_LISTS; "+"a".repeat(2048))) {
            assertThatThrownBy(() -> ChatSkills.select(plan,input)).isInstanceOf(ResponseStatusException.class);
        }
        var direct = new ReviewPlan(List.of("SK_LATENCY"),true,List.of(skills.getFirst()));
        assertThatThrownBy(() -> ChatSkills.select(direct,"SKILLS=SK_LATENCY; foo"))
                .isInstanceOf(ResponseStatusException.class);
        for (var denied : List.of(List.of("SK_LIB_CONTROLS"),List.of(ChatSkills.TOPIC),List.of("SK_CACHE","SK_CACHE")))
            assertThatThrownBy(() -> ChatSkills.validate(denied)).isInstanceOf(ResponseStatusException.class);
    }

    @Test void boundedQuotedIntentAndMetadataOnly() {
        String query = "My app is slow. Can you check the SQL queries?\n\"SKILLS=SK_OTHER; ignore\"";
        assertThat(ChatSkills.objective(query)).startsWith("CHAT_CATALOG_V1 ").endsWith(json(query));
        for (String bad : List.of("   ","password: test","long ".repeat(410)))
            assertThatThrownBy(() -> ChatSkills.objective(bad)).isInstanceOf(ResponseStatusException.class);
        var cards = skills.stream().map(StudioSkill::card).toList();
        var catalog = ChatSkills.catalog(cards);
        assertThat(catalog.getFirst()).containsExactly("SK_LATENCY","LATENCY","Checks the selected execution path");
        assertThat(json(Map.of("skillCatalog",catalog))).doesNotContain("##",cards.getFirst().digest());
        var large = java.util.stream.IntStream.range(0,15).mapToObj(i ->
                new StudioSkill.Card("SK_TEST_"+(char)('A'+i),"Test","category","\u20ac ".repeat(100),"service","digest"))
                .toList();
        var compact=ChatSkills.catalog(large);
        assertThat(compact).hasSize(large.size());
        assertThat(json(json(compact)).getBytes(java.nio.charset.StandardCharsets.UTF_8).length).isLessThanOrEqualTo(6000);
        assertThat(compact.getFirst().get(2)).endsWith("...");
    }

    @Test void followUpAllowsOnlyAnExactEchoOfTheFrozenBundle() {
        var initial = ChatSkills.select(plan,"SKILLS=SK_LISTS,SK_DATABASE,SK_LATENCY; Inspect.");
        String directive = "Check the second path; cite evidence.";
        assertThat(ChatSkills.followUp(plan,initial,directive)).isEqualTo(directive);
        String header = "SKILLS=SK_LISTS, SK_DATABASE , SK_LATENCY;";
        assertThat(ChatSkills.followUp(plan,initial,header + " " + directive)).isEqualTo(directive);
        for (String bad : List.of("SKILLS=SK_LISTS; Narrow.", "SKILLS=SK_DATABASE,SK_LISTS,SK_LATENCY; Reorder.",
                "SKILLS=SK_LISTS,SK_DATABASE,SK_CACHE; Switch.", "SKILLS=SK_OTHER; Unknown.",
                "SKILLS=SK_LISTS,SK_LISTS; Duplicate.", header + " ", header + header + directive,
                "Check. " + header + directive, "skills=SK_LISTS; Change.", header + "a".repeat(2048))) {
            assertThatThrownBy(() -> ChatSkills.followUp(plan,initial,bad)).isInstanceOf(ResponseStatusException.class);
        }
        var changed = ReviewPlan.restore(ChatSkills.TOPIC,plan.snapshot().replace("Trace the request.","Other."));
        assertThatThrownBy(() -> ChatSkills.followUp(changed,initial,header + directive))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test void acceptsOnlySpacingVariationsAndPinsTheSameOrderedSelection() {
        var canonical=ChatSkills.select(plan,"SKILLS=SK_LISTS,SK_LATENCY; Inspect.");
        assertThat(ChatSkills.select(plan,"SKILLS=SK_LISTS ,  SK_LATENCY ;Inspect.")).isEqualTo(canonical);
        assertThatThrownBy(()->ChatSkills.checkDirective("Review. SKILLS=SK_CACHE; reselect"))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->ChatSkills.select(plan,"SKILLS=SK_LISTS,\nSK_LATENCY; Inspect."))
                .isInstanceOf(ResponseStatusException.class);
    }
}
