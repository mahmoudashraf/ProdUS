package com.produs.review;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;

/** A separate operator pin, never a choice of billing policy supplied by the client. */
record ReviewTracking(String sessionDigest, String scopeDigest, long expiresAt, boolean revoked) {
    static String scope(ReviewProperties config, UUID owner, UUID product, String repository, StudioSkill.Card skill) {
        return hash(json(List.of("chat-usage-v1", AdaptivePolicy.pin(config), owner, product,
                repository, skill.area(), skill.digest())));
    }

    static ReviewTracking find(JdbcTemplate db, ReviewProperties config, String session) {
        if (!config.isTrackOnlyChat() || !config.adaptive() || session == null) throw denied();
        var rows = db.query("""
                select session_digest, scope_digest, expires_at, revoked from review_tracking_sessions
                where session_digest=?
                """, (rs,i) -> new ReviewTracking(rs.getString(1),rs.getString(2),rs.getLong(3),rs.getBoolean(4)),session);
        if (rows.size()!=1) throw denied();
        return rows.getFirst();
    }

    static ReviewTracking available(JdbcTemplate db, ReviewProperties config, String conversation) {
        if (conversation == null || !conversation.matches("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")) throw denied();
        var pin = find(db, config, hash(conversation));
        if (pin.revoked || pin.expiresAt <= System.currentTimeMillis() + config.getAdaptiveDeadlineSeconds()*1000L
                || db.queryForObject("select count(*) from review_allowance_starts where tracking_session=?",
                    Integer.class, pin.sessionDigest) != 0) throw denied();
        return pin;
    }

    String consent() {
        return hash(json(List.of("TRACK_ONLY", sessionDigest, scopeDigest, expiresAt)));
    }

    void requireActive(long deadline) {
        if (revoked || deadline > expiresAt || System.currentTimeMillis() >= expiresAt) throw denied();
    }

    boolean matches(ReviewProperties config, UUID owner, UUID product, String repository, StudioSkill.Card skill) {
        return repository != null && scopeDigest.equals(scope(config, owner, product, repository, skill));
    }

    void require(ReviewProperties config, UUID owner, UUID product, ReviewRepository target, ReviewPlan plan) {
        if (target == null || target.privateRepositoryId()==null || plan.skills().size()!=1 || plan.areas().size()!=1
                || !matches(config, owner, product, target.digest(), plan.skills().getFirst().card())) throw denied();
    }
}
