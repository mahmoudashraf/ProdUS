package com.produs.review;

import com.produs.entity.User;
import com.produs.review.ReviewObservation.Position;
import java.util.*;
import org.junit.jupiter.api.Test;
import static com.produs.review.ReviewJson.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewObservationTest {
    private final OwnerReviewStore reports = mock(OwnerReviewStore.class);
    private final ReviewObservation observations = new ReviewObservation(reports);
    private final User owner = User.builder().id(UUID.randomUUID()).build();
    private final UUID product = UUID.randomUUID(), review = UUID.randomUUID();

    private Map<String,Object> issue() {
        var issue = ReviewSourceTest.issue();
        issue.put("path","src/orders.ts");
        issue.put("line",12);
        return issue;
    }

    private void source(List<?> updates) {
        when(reports.planningReport(owner,review)).thenReturn(Map.of(
                "productId", product, "outcome","completed","sourceUpdates", updates));
    }

    private Map<String,Object> turn(String topic, Object... items) {
        return Map.of("topic",topic,"findings",List.of(items));
    }

    @Test void inventoryNeverBecomesWorkAndOtherTopicsKeepOriginalPositions() {
        var controls = turn("CONTROLS", Map.of("title","Policy", "evidenceKind","DOCUMENTED",
                "effectiveness","unverified"), issue());
        var overview = turn("OVERVIEW");
        source(List.of(overview, controls));
        assertThat(observations.groups(owner,product,review)).isEmpty();
        assertThatThrownBy(() -> observations.identity(owner,product,review,1,0)).hasMessageContaining("403");
        var first = issue();
        var repeated = issue();
        repeated.put("file",99);
        var other = issue();
        other.put("priority","different");
        source(List.of(overview,controls,turn("RELIABILITY",other,first),turn("DEVOPS",repeated)));
        var groups = observations.groups(owner,product,review);
        assertThat(groups).containsOnlyKeys(new Position(2,0,false), new Position(2,1,false), new Position(3,0,false));
        var canonical = groups.get(new Position(2,1,false));
        assertThat(groups.get(new Position(3,0,false))).isEqualTo(canonical);
        assertThat(canonical.identity()).isEqualTo(hash(json(List.of(product,review,2,1,first))));
        assertThat(canonical.aliases()).containsExactlyInAnyOrder(canonical.identity(),
                hash(json(List.of(product,review,3,0,repeated))));
        assertThat(canonical.citations()).containsExactly(
                new ReviewObservation.Citation(2,1,"RELIABILITY","src/orders.ts",12),
                new ReviewObservation.Citation(3,0,"DEVOPS","src/orders.ts",12));
        assertThat(groups.get(new Position(2,0,false)).identity()).isNotEqualTo(canonical.identity());
        assertThat(observations.groups(owner,UUID.randomUUID(),review)).isEmpty();
    }

    @Test void incompleteOrMerelySimilarEvidenceIsNeverSilentlyMerged() {
        for (String field : List.of("path","line","title","reason","impact","recommendation",
                "verify","service","priority","confidence")) {
            var first = issue();
            var second = issue();
            second.put(field, field.equals("line") ? 13 : first.get(field) + " ");
            source(List.of(turn("PERFORMANCE",first),turn("RELIABILITY",second)));
            assertThat(observations.groups(owner,product,review).values()).doesNotHaveDuplicates();
            first.remove(field);
            second.remove(field);
            source(List.of(turn("PERFORMANCE",first),turn("RELIABILITY",second)));
            assertThat(observations.groups(owner,product,review).values()).hasSize(2).doesNotHaveDuplicates();
        }
    }

    @Test void unscopedArchiveTextCannotBypassTheInventoryBoundary() {
        var finalEvent = Map.of("type","final","status","completed","summary","A retained assessment");
        for (var areas : List.of(List.of("CONTROLS"),List.of("DEVOPS","CONTROLS"))) {
            when(reports.planningReport(owner,review)).thenReturn(Map.of("productId",product,"archived",true,
                    "outcome","completed","reviewAreas",areas,"timeline",List.of(finalEvent)));
            assertThatThrownBy(() -> observations.assessmentIdentity(owner,product,review,0)).hasMessageContaining("403");
        }
        when(reports.planningReport(owner,review)).thenReturn(Map.of("productId",product,"archived",true,
                "outcome","completed","reviewAreas",ReviewPlan.ORIGINAL,"timeline",List.of(finalEvent)));
        assertThat(observations.assessmentIdentity(owner,product,review,0)).hasSize(64);
    }
}
