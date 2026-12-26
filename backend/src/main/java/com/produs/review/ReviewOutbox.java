package com.produs.review;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.concurrent.ThreadLocalRandom;

@Component
@RequiredArgsConstructor
class ReviewOutbox {
    private static final int MAX_ATTEMPTS = 8;
    private final JdbcTemplate db;
    private final TransactionTemplate transactions;
    private final ReviewGrants grants;
    private final ReviewProperties config;
    private final ReviewDelivery delivery;
    private final ProductReviewFindings productFindings;

    private record Attempt(String id, String payload, int attempt, long deadline) {}

    @Scheduled(fixedDelayString = "${produs.review.delivery-delay-ms:1000}")
    public void deliverNext() {
        if (!config.ready() || !config.isDeliveryEnabled()) return;
        Attempt attempt = transactions.execute(tx -> claim());
        if (attempt == null) return;
        var result = delivery.post(attempt.id(), attempt.payload().getBytes(StandardCharsets.UTF_8));
        long backoff = (1000L << attempt.attempt()) + ThreadLocalRandom.current().nextLong(1000);
        long retry = Math.max(System.currentTimeMillis() + backoff, result.retryAfter());
        boolean retryable = result.retryable() && attempt.attempt() < MAX_ATTEMPTS && retry < attempt.deadline();
        db.update("""
                update review_events set delivery=?,receipt_id=?,due_at=?
                where event_id=? and attempts=? and delivery='sending'
                """, result.receipt() != null ? "stored" : retryable ? "pending" : "failed",
                result.receipt(), retryable ? retry : null, attempt.id(), attempt.attempt());
    }

    // A short claim commits before network I/O. A crash can replay only the same immutable event.
    private Attempt claim() {
        long now = System.currentTimeMillis();
        var refs = db.queryForList("""
                select grant_ref from review_grants g where binding_id=? and application_subject=? and exists
                  (select 1 from review_events e where e.grant_ref=g.grant_ref and e.due_at<=?
                    and not exists (select 1 from review_events earlier where earlier.grant_ref=e.grant_ref
                        and earlier.seq<e.seq and earlier.due_at is not null))
                limit 1 for update skip locked
                """, String.class, config.getBindingId(), config.getApplicationSubject(), now);
        if (refs.isEmpty()) return null;
        var ref = refs.getFirst();
        var grant = grants.lock(ref);
        try {
            if (grant.deadline() <= now) throw ReviewJson.denied();
            grants.requireCurrentMethod(grant);
            grants.verify(grant);
        } catch (ResponseStatusException blocked) {
            db.update("update review_events set delivery='blocked',due_at=null where grant_ref=? and due_at is not null", ref);
            return null;
        }

        var next = db.query("""
                select event_id,payload,attempts from review_events where grant_ref=? and due_at is not null
                order by seq limit 1 for update
                """, (rs, n) -> new Attempt(rs.getString(1), rs.getString(2), rs.getInt(3) + 1, grant.deadline()), ref);
        if (next.isEmpty()) return null;
        Attempt attempt = next.getFirst();
        if (attempt.attempt() > MAX_ATTEMPTS) {
            db.update("update review_events set delivery='failed',due_at=null where event_id=?", attempt.id());
            return null;
        }
        int updated = db.update("""
                update review_events set delivery='sending',attempts=?,due_at=? where event_id=? and due_at<=?
                """, attempt.attempt(), now + 20_000, attempt.id(), now);
        return updated == 1 ? attempt : null;
    }

    @Scheduled(fixedDelay = 600_000, initialDelay = 600_000)
    public void purge() {
        if (!config.ready()) return;
        db.update("delete from review_nonces where expires_at<?", Instant.now().getEpochSecond());
        long now = System.currentTimeMillis();
        db.update("""
                update review_commands set manager_instruction=null where manager_instruction is not null
                and grant_ref in (select grant_ref from review_grants where binding_id=? and application_subject=?
                and (revoked or expires_at<=? or deadline<=?))
                """, config.getBindingId(), config.getApplicationSubject(), now, now);
        long cutoff = now - 86_400_000;
        if (config.isConnectedRepositories()) productFindings.receiveBeforeCleanup(cutoff);
        db.update("""
                update review_pilot_calls set finding=null where finding is not null and job_id in
                (select job_id from review_grants where binding_id=? and expires_at<?)
                """, config.getBindingId(), cutoff);
        ReviewArchive.purge(db, transactions, config.getBindingId(), cutoff);
    }
}
