package com.produs.review;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;

/** A single metered admission. Only the server can select the billing policy. */
record ReviewTracking(String sessionDigest, String scopeDigest, long expiresAt, boolean revoked, String conversationDigest) {
    ReviewTracking(String sessionDigest, String scopeDigest, long expiresAt, boolean revoked) {
        this(sessionDigest,scopeDigest,expiresAt,revoked,null);
    }

    boolean belongsTo(String conversation) {
        return hash(conversation).equals(conversationDigest == null ? sessionDigest : conversationDigest);
    }

    static ReviewTracking recordSend(JdbcTemplate db, ReviewProperties config, String conversation,
                                     String key, String scope, long expiresAt) {
        if (!config.isTrackOnlyChat() || !config.repositoryChat()
                || expiresAt <= System.currentTimeMillis() + config.getAdaptiveDeadlineSeconds()*1000L) throw denied();
        String digest = hash(json(List.of("repository-access-v1", conversation, key)));
        db.update("""
                insert into review_tracking_sessions(session_digest,scope_digest,expires_at,conversation_digest)
                values(?,?,?,?)
                """,digest,scope,expiresAt,hash(conversation));
        return find(db,config,digest);
    }
    static String scope(ReviewProperties config, UUID owner, UUID product, String repository, StudioSkill.Card skill) {
        return hash(json(List.of("chat-usage-v1" + config.trackedModelSuffix(), AdaptivePolicy.pin(config), owner, product,
                repository, skill.area(), skill.digest())));
    }

    static String catalogScope(ReviewProperties config, UUID owner, UUID product, String repository,
                               List<StudioSkill.Card> cards) {
        return hash(json(List.of(ChatSkills.MARKER + config.trackedModelSuffix(),AdaptivePolicy.pin(config),owner,product,repository,
                cards.stream().map(c -> List.of(c.area(),c.digest())).toList())));
    }

    static ReviewTracking find(JdbcTemplate db, ReviewProperties config, String session) {
        if (!config.isTrackOnlyChat() || !config.adaptive() || session == null) throw denied();
        var rows = db.query("""
                select session_digest, scope_digest, expires_at, revoked, conversation_digest from review_tracking_sessions
                where session_digest=?
                """, (rs,i) -> new ReviewTracking(rs.getString(1),rs.getString(2),rs.getLong(3),rs.getBoolean(4),
                        rs.getString(5)),session);
        if (rows.size()!=1) throw denied();
        return rows.getFirst();
    }

    static ReviewTracking available(JdbcTemplate db, ReviewProperties config, String conversation) {
        if (conversation == null || !conversation.matches("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")) throw denied();
        var pin = find(db, config, hash(conversation));
        if (pin.conversationDigest != null || pin.revoked || pin.expiresAt <= System.currentTimeMillis() + config.getAdaptiveDeadlineSeconds()*1000L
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
        if (plan.catalog()) {
            if (target==null || conversationDigest==null || !plan.matchesChat(config)
                    || !scopeDigest.equals(catalogScope(config,owner,product,target.digest(),
                            plan.skills().stream().map(StudioSkill::card).toList()))) throw denied();
            return;
        }
        if (target == null || plan.skills().size()!=1 || plan.areas().size()!=1
                || (conversationDigest == null ? target.privateRepositoryId()==null :
                    !plan.matchesChat(config))
                || !matches(config, owner, product, target.digest(), plan.skills().getFirst().card())) throw denied();
    }
}
