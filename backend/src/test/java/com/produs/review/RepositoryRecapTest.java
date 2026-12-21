package com.produs.review;

import org.junit.jupiter.api.Test;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static org.assertj.core.api.Assertions.*;

class RepositoryRecapTest {
    private CodexReadiness.Turn turn(String topic, Map<?,?>... findings) {
        return new CodexReadiness.Turn(topic,
                json(Map.of("topic",topic,"revision","abc","findings",List.of(findings))),"not part of the evidence");
    }

    @Test void earlierAdviceSurvivesTwoEmptyChecksAndTerminalInventory() {
        var issue = Map.of("title","One request per row","path","a.ts","line",12,"recommendation","Batch the lookups.");
        var previous = List.of(turn("OVERVIEW"),turn("PERFORMANCE",issue),turn("RELIABILITY"),
                turn("MAINTAINABILITY"),turn("DEVOPS"),turn("ARCHITECTURE"));
        var last = object(turn("CONTROLS", Map.of("title","Build","evidenceKind","CI_DEFINITION")).finding());
        last.put("lastReceipt",Map.of("jobRevision",7,"status","applied"));
        last.put("remainingTopics",List.of());
        var original = json(last);
        var event = RepositoryRecap.terminal(last,previous);
        assertThat(object(event)).containsAllEntriesOf(last)
                .containsEntry("earlierEngineeringFindings", Map.of("OVERVIEW",List.of(),"PERFORMANCE",List.of(issue),
                        "RELIABILITY",List.of(),"MAINTAINABILITY",List.of(),"DEVOPS",List.of(),"ARCHITECTURE",List.of()));
        assertThat(event).doesNotContain("not part of the evidence");
        assertThat(json(last)).isEqualTo(original);
    }

    @Test void condensesLongEarlierFindingsWithoutTurningInventoryIntoAdvice() {
        var issue = Map.of("title","One request per row","path","a.ts","line",12,
                "impact","x".repeat(200),"verify","y".repeat(160),"recommendation","z".repeat(200));
        var inventory = Map.of("title","Build","evidenceKind","CI_DEFINITION");
        var previous = List.of(turn("OVERVIEW"),turn("CONTROLS", inventory),turn("PERFORMANCE",issue,issue),
                turn("RELIABILITY",issue,issue),turn("MAINTAINABILITY",issue,issue),turn("ARCHITECTURE",issue,issue));
        var last = object(turn("DEVOPS",issue).finding());
        var event = RepositoryRecap.terminal(last,previous);
        assertThat(event.length()).isLessThanOrEqualTo(4096);
        assertThat(object(event)).containsAllEntriesOf(last).containsEntry("earlierDetailsCondensed",true)
                .containsEntry("earlierSafeguardsEffectivenessUnverified",List.of(inventory));
        assertThat(json(object(event).get("earlierEngineeringFindings"))).contains("One request per row")
                .doesNotContain("Build","CONTROLS","CI_DEFINITION");
        last.put("paths",List.of("p".repeat(3000)));
        String compact = RepositoryRecap.terminal(last, previous);
        assertThat(compact.length()).isLessThanOrEqualTo(4096);
        assertThat(object(compact)).containsAllEntriesOf(last).containsKey("earlierObservationCountsOnly");
    }

    @Test void doesNotMixRevisions() {
        var current = object(turn("CONTROLS").finding());
        current.put("revision","other");
        assertThatThrownBy(() -> RepositoryRecap.terminal(current,List.of(turn("PERFORMANCE"))))
                .hasMessageContaining("409");
    }
}
