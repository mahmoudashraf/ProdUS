package com.produs.review;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;
import static org.assertj.core.api.Assertions.*;

class AdaptivePolicyTest {
    private ReviewProperties settings() {
        var c = new ReviewProperties();
        ReviewSchema.specialist(c);
        c.setBindingId("reviews");
        c.setApplicationSubject("app:review");
        c.setConnectedRepositories(true);
        c.setSkillStudioEnabled(true);
        c.setExtendedRepositoryReview(true);
        c.setManagerProjection("shadow");
        c.setAdaptiveRelease("rel-test");
        c.setAdaptiveRevision(1);
        c.setAdaptiveDeadlineSeconds(300);
        c.setAdaptiveTurnSeconds(60);
        return c;
    }

    @Test void originalAndAdaptiveReservationsAreNotInterchangeable() {
        var c = settings();
        var source = ReviewProperties.Mode.SOURCE;
        var plan = new ReviewPlan(List.of("SK_TEAM_QUERY_LOAD"),true);
        assertThat(c.admissionReservation(source,plan)).isEqualTo(600_000);
        assertThat(c.repositoryBudget().seconds).isEqualTo(140);
        c.setAdaptiveFollowUps(true);
        assertThat(c.admissionReservation(source,plan)).isEqualTo(900_000);
        assertThat(AdaptivePolicy.maxAreas(c,5,899_999)).isZero();
        assertThat(AdaptivePolicy.maxAreas(c,5,900_000)).isEqualTo(1);
        String pin = AdaptivePolicy.pin(c);
        AdaptivePolicy.approve(c,plan,pin,true,false);
        assertThatThrownBy(()->AdaptivePolicy.approve(c,plan,pin,false,false)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->AdaptivePolicy.approve(c,plan,pin,true,true)).isInstanceOf(ResponseStatusException.class);
        c.setAdaptiveTurnSeconds(59);
        assertThatThrownBy(()->AdaptivePolicy.approve(c,plan,pin,true,false)).isInstanceOf(ResponseStatusException.class);
        c.setReleaseId("other");
        assertThatThrownBy(c::adaptive).isInstanceOf(ResponseStatusException.class);
    }

    @Test void discoveryRequiresANewProfileAndFreshConsent() {
        var c=settings();
        var plan=new ReviewPlan(List.of("SK_TEAM_QUERY_LOAD"),true);
        c.setAdaptiveFollowUps(true);
        var previous=AdaptivePolicy.pin(c);
        c.setAdaptiveDiscovery(true);
        assertThat(AdaptivePolicy.profile(c)).containsEntry("id","adaptive.v2");
        assertThat(AdaptivePolicy.pin(c)).isNotEqualTo(previous);
        assertThatThrownBy(()->AdaptivePolicy.approve(c,plan,previous,true,false)).isInstanceOf(ResponseStatusException.class);
        AdaptivePolicy.approve(c,plan,AdaptivePolicy.pin(c),true,false);
        c.setAdaptiveMaxEventBytes(8191);
        assertThatThrownBy(c::adaptive).isInstanceOf(ResponseStatusException.class);
        c.setAdaptiveFollowUps(false);
        assertThatThrownBy(c::adaptive).isInstanceOf(ResponseStatusException.class);
    }

    @Test void reservesTheWorstCaseAndRejectsTimeEquality() {
        var c = settings();
        c.setAdaptiveFollowUps(true);
        assertThat(AdaptivePolicy.needed(c,1)).isEqualTo(279000);
        assertThat(AdaptivePolicy.needed(c,5)).isEqualTo(AdaptivePolicy.needed(c,6));
        assertThat(AdaptivePolicy.optional(5)).isOne();
        assertThat(AdaptivePolicy.optional(6)).isZero();
        assertThatThrownBy(()->AdaptivePolicy.optional(7)).isInstanceOf(ResponseStatusException.class);
        c.setAdaptiveDeadlineSeconds(279);
        assertThat(AdaptivePolicy.fits(c,1)).isFalse();
        c.setAdaptiveDeadlineSeconds(300);
        c.setAdaptiveTurnSeconds(140);
        assertThat(AdaptivePolicy.fits(c,1)).isFalse();
        assertThat(AdaptivePolicy.maxAreas(c,6,2_100_000)).isZero();
        c.setAdaptiveDeadlineSeconds(600);
        assertThat(AdaptivePolicy.needed(c,1)).isEqualTo(519000L);
        assertThat(AdaptivePolicy.maxAreas(c,6,2_100_000)).isOne();
        c.setAdaptiveDeadlineSeconds(601);
        assertThatThrownBy(c::adaptive).isInstanceOf(ResponseStatusException.class);
    }
}
