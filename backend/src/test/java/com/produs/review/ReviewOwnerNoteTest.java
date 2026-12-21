package com.produs.review;

import com.produs.entity.User;
import com.produs.review.ReviewObservation.Position;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewOwnerNoteTest {
    private final OwnerReviewStore store = mock(OwnerReviewStore.class);
    private final ReviewGrants grants = mock(ReviewGrants.class);
    private final ReviewGrants.Grant archivedGrant = mock(ReviewGrants.Grant.class);
    private final ReviewObservation observations = new ReviewObservation(store, grants);
    private final User owner = User.builder().id(UUID.randomUUID()).role(User.UserRole.PRODUCT_OWNER).build();
    private final UUID product = UUID.randomUUID(), review = UUID.randomUUID();
    private final ReviewRepository pin = new ReviewRepository(UUID.randomUUID(), "GITHUB", "team/build",
            "main", "a".repeat(40));

    private Map<String,Object> report(boolean archived) {
        var local = new HashMap<String,Object>();
        local.put("productId", product);
        local.put("outcome", "completed");
        local.put("jobState", "completed");
        local.put("archived", archived);
        local.put("source", pin.source());
        local.put("reviewAreas", List.of("DEVOPS", "CONTROLS"));
        local.put("timeline", List.of(Map.of("type", "final", "status", "completed", "summary", "Retained text")));
        when(store.planningReport(owner, review)).thenReturn(local);
        if (archived) when(grants.lock(review.toString())).thenReturn(archivedGrant);
        return local;
    }

    @Test void mixedArchiveSuppliesOnlyTheCurrentPinAndSelectedEngineeringTopics() {
        var local = report(true);
        var evidence = pin.source().repositoryId();
        when(grants.connectedSource(owner.getId(), product, null, List.of(evidence))).thenReturn(pin);
        assertThat(observations.ownerSource(owner, product, review)).contains(
                new ReviewObservation.OwnerSource(evidence, pin.name(), pin.revision(), List.of("DEVOPS")));
        assertThat(observations.groups(owner, product, review)).isEmpty();
        local.put("reviewAreas", List.of("CONTROLS", "OVERVIEW"));
        assertThat(observations.ownerSource(owner, product, review)).isEmpty();
        verify(grants).connectedSource(owner.getId(), product, null, List.of(evidence));
        verify(grants, atLeastOnce()).lock(review.toString());
        verifyNoMoreInteractions(grants);
    }

    @Test void aPublicReportCannotBeUsedAfterRefreshOrWithdrawal() {
        report(false);
        var refreshed = new ReviewRepository(UUID.randomUUID(), "GITHUB", pin.name(), "main", "b".repeat(40));
        when(grants.connectedSource(owner.getId(), product, null, List.of(pin.source().repositoryId())))
                .thenReturn(pin, refreshed).thenThrow(ReviewJson.denied());
        assertThat(observations.ownerSource(owner, product, review)).isPresent();
        assertThat(observations.ownerSource(owner, product, review)).isEmpty();
        assertThat(observations.ownerSource(owner, product, review)).isEmpty();
        when(store.planningReport(owner, review)).thenReturn(null);
        assertThat(observations.ownerSource(owner, product, review)).isEmpty();
    }

    @Test void privateOrUnboundReportsNeverSupplyOwnerNotes() {
        var local = report(true);
        var restricted = new ReviewRepository(pin.sourceId(), pin.provider(), pin.name(), pin.branch(), pin.revision(), 42L);
        local.put("source", restricted.source());
        when(grants.connectedSource(owner.getId(), product, null, List.of(restricted.source().repositoryId())))
                .thenReturn(restricted);
        assertThat(observations.ownerSource(owner, product, review)).isEmpty();
        local.put("source", pin.source());
        assertThat(observations.ownerSource(owner, UUID.randomUUID(), review)).isEmpty();
        local.put("scanId", UUID.randomUUID());
        assertThat(observations.ownerSource(owner, product, review)).isEmpty();
        local.remove("scanId");
        local.remove("source");
        assertThat(observations.ownerSource(owner, product, review)).isEmpty();
        verify(grants).connectedSource(owner.getId(), product, null, List.of(restricted.source().repositoryId()));
        verify(grants).lock(review.toString());
        verifyNoMoreInteractions(grants);
    }

    @Test void activeGroupsCarrySourceMetadataWithoutChangingTheirIdentity() {
        var local = report(false);
        var item = Map.of("path", "src/build.ts", "line", 9, "title", "Check build");
        local.put("sourceUpdates", List.of(Map.of("topic", "DEVOPS", "findings", List.of(item))));
        var position = new Position(0, 0, false);
        var group = observations.groups(owner, product, review).get(position);
        assertThat(group.repository()).isEqualTo(pin.name());
        assertThat(group.revision()).isEqualTo(pin.revision());
        local.remove("source");
        var legacy = observations.groups(owner, product, review).get(position);
        assertThat(legacy.identity()).isEqualTo(group.identity());
        assertThat(legacy.repository()).isNull();
        assertThat(legacy.revision()).isNull();
    }

    private void deniedRecheck(UUID requestedProduct) {
        assertThatThrownBy(() -> observations.completedRecheck(owner, requestedProduct, review))
                .isInstanceOfSatisfying(ResponseStatusException.class, ex -> assertThat(ex.getStatusCode().value()).isEqualTo(403));
    }

    @Test void onlyLiveCompletedOwnedRechecksSupplyProofAndNeverNewPlanningEvidence() {
        var local = report(false);
        deniedRecheck(product);
        local.put("verification", Map.of("note", 2));
        local.put("sourceUpdates", List.of(Map.of("topic", "DEVOPS", "findings", List.of(Map.of("line", 1)))));
        assertThat(observations.completedRecheck(owner, product, review)).isSameAs(local);
        assertThat(observations.ownerSource(owner, product, review)).isEmpty();
        assertThat(observations.groups(owner, product, review)).isEmpty();
        deniedRecheck(UUID.randomUUID());
        local.put("archived", true);
        deniedRecheck(product);
        local.remove("verification");
        local.put("verificationReview", true);
        local.put("reviewAreas", List.of("DEVOPS"));
        assertThat(observations.ownerSource(owner, product, review)).isEmpty();
        assertThat(observations.groups(owner, product, review)).isEmpty();
        when(store.planningReport(owner, review)).thenReturn(null);
        deniedRecheck(product);
        verifyNoInteractions(grants);
    }

    @Test void partialReportsCannotSupplyNotesOrProof() {
        for (var field : List.of("outcome", "jobState")) {
            var local = report(false);
            local.put(field, "partial");
            assertThat(observations.ownerSource(owner, product, review)).isEmpty();
            local.put("verification", Map.of("note", 2));
            deniedRecheck(product);
        }
        verifyNoInteractions(grants);
    }

    @Test void expiredRechecksCannotBecomeNotesOrSummaryEvidenceEvenWhenTheBriefIsOmitted() {
        var local = report(true);
        local.put("reviewAreas", List.of("DEVOPS"));
        when(archivedGrant.verificationContext()).thenReturn("{\"note\":2}");
        assertThat(observations.ownerSource(owner, product, review)).isEmpty();
        assertThat(observations.groups(owner, product, review)).isEmpty();
        verify(grants, never()).connectedSource(any(), any(), any(), anyList());
    }
}
