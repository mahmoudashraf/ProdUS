package com.produs.review;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.UUID;

import static java.time.ZoneOffset.UTC;
import static java.time.temporal.ChronoUnit.MILLIS;

/** Additional owner limits only. ReviewGrants and ReviewCommands still enforce the worker pool. */
final class ReviewAllowance {
    private ReviewAllowance() {}

    record Capacity(int micros, HttpStatus status, String reason) {
        Capacity(HttpStatus status, String reason) { this(0, status, reason); }
    }

    static Capacity capacity(JdbcTemplate db, UUID owner, int minimumCost) {
        return capacity(db, owner, minimumCost, null);
    }

    static Capacity capacity(JdbcTemplate db, UUID owner, int minimumCost, ReviewTracking tracking) {
        return check(db, owner, minimumCost, LocalDateTime.now(UTC).truncatedTo(MILLIS), tracking);
    }

    static String note(JdbcTemplate db, UUID owner, int workerCostMicros) {
        return capacity(db, owner, workerCostMicros).reason();
    }

    static void admit(JdbcTemplate db, UUID owner, String requestId, int workerCostMicros) {
        admit(db, owner, requestId, workerCostMicros, Clock.systemUTC());
    }

    static void admit(JdbcTemplate db, UUID owner, String requestId, int workerCostMicros, Clock clock) {
        admit(db, owner, requestId, workerCostMicros, clock, null);
    }

    static void admit(JdbcTemplate db, UUID owner, String requestId, int workerCostMicros, Clock clock,
                      ReviewTracking tracking) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()
                || TransactionSynchronizationManager.isCurrentTransactionReadOnly())
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Review approval requires a transaction.");

        UUID request;
        try {
            request = UUID.fromString(requestId);
        } catch (IllegalArgumentException | NullPointerException invalid) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A review request ID is required.");
        }

        // One stable lock across products and UTC month changes. Re-read after waiting at READ COMMITTED.
        if (db.queryForList("select id from users where id=? for update", UUID.class, owner).isEmpty())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Review account unavailable.");
        var now = LocalDateTime.ofInstant(clock.instant(), UTC).truncatedTo(MILLIS);
        var capacity = check(db, owner, workerCostMicros, now, tracking);
        if (capacity.status() != null) throw new ResponseStatusException(capacity.status(), capacity.reason());

        try {
            if (tracking != null) db.update("""
                    insert into review_allowance_starts(owner_id, request_id, started_at_utc,
                        worker_micros, tracking_session) values (?, ?, ?, 0, ?)
                    """, owner, request, now, tracking.sessionDigest());
            else db.update("""
                    insert into review_allowance_starts(owner_id, request_id, month_start, started_at_utc, worker_micros)
                    values (?, ?, ?, ?, ?)
                    """, owner, request, now.toLocalDate().withDayOfMonth(1), now, workerCostMicros);
        } catch (DuplicateKeyException duplicate) {
            // The original grant may have been cleaned up. Never admit its request again.
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This review request has already been used.");
        }
    }

    private static Capacity check(JdbcTemplate db, UUID owner, int cost, LocalDateTime now, ReviewTracking tracking) {
        if (tracking == null ? cost <= 0 : cost != 0 || tracking.revoked()
                || tracking.expiresAt() <= now.toInstant(UTC).toEpochMilli())
            return new Capacity(HttpStatus.SERVICE_UNAVAILABLE, "Review cost unavailable.");
        // The authenticated tracking pin has its own expiry. A financial
        // allowance is required only for ordinary starts, never for tracking.
        Capacity limit = tracking == null ? enforced(db, owner, cost, now) : new Capacity(0, null, null);
        if (limit.status() != null) return limit;
        if (busy(db, owner, now))
            return new Capacity(HttpStatus.CONFLICT, "A review is already in progress. Wait for it to finish or expire (up to one hour).");
        return limit;
    }

    private static Capacity enforced(JdbcTemplate db, UUID owner, int cost, LocalDateTime now) {
        var day = now.toLocalDate();
        var month = day.withDayOfMonth(1);
        return db.query("""
                select a.valid_from_utc, a.expires_at_utc,
                       a.monthly_starts - count(s.request_id) as month_starts,
                       a.monthly_worker_micros - coalesce(sum(s.worker_micros), 0) as month_micros,
                       a.daily_starts - count(s.request_id) filter
                           (where s.started_at_utc >= ? and s.started_at_utc < ?) as day_starts,
                       a.daily_worker_micros - coalesce(sum(s.worker_micros) filter
                           (where s.started_at_utc >= ? and s.started_at_utc < ?), 0) as day_micros
                from review_allowances a left join review_allowance_starts s
                  on s.owner_id=a.owner_id and s.started_at_utc >= ? and s.started_at_utc < ?
                  and s.tracking_session is null
                where a.owner_id=? and a.month_start=?
                group by a.owner_id, a.month_start
                """, rs -> {
            if (!rs.next()) return new Capacity(HttpStatus.FORBIDDEN,
                    "No review allowance is set for this month. Contact support.");
            if (now.isBefore(rs.getObject("valid_from_utc", LocalDateTime.class)))
                return new Capacity(HttpStatus.FORBIDDEN, "Your review allowance has not started yet.");
            if (!now.isBefore(rs.getObject("expires_at_utc", LocalDateTime.class)))
                return new Capacity(HttpStatus.FORBIDDEN, "Your review allowance has expired. Contact support.");
            if (rs.getLong("month_starts") <= 0)
                return new Capacity(HttpStatus.TOO_MANY_REQUESTS, "You have used all review starts for this month.");
            if (rs.getLong("month_micros") < cost)
                return new Capacity(HttpStatus.TOO_MANY_REQUESTS, "Not enough monthly allowance for this review.");
            if (rs.getLong("day_starts") <= 0)
                return new Capacity(HttpStatus.TOO_MANY_REQUESTS, "You have used all review starts for today (UTC).");
            if (rs.getLong("day_micros") < cost)
                return new Capacity(HttpStatus.TOO_MANY_REQUESTS, "Not enough daily allowance for this review today (UTC).");
            return new Capacity(Math.min(rs.getInt("month_micros"), rs.getInt("day_micros")), null, null);
        }, day, day.plusDays(1), day, day.plusDays(1), month, month.plusMonths(1), owner, month);
    }

    private static boolean busy(JdbcTemplate db, UUID owner, LocalDateTime now) {
        // Pending starts also occupy the slot. An unlinked allocation holds it for one grant lifetime.
        long millis = now.toInstant(UTC).toEpochMilli();
        return db.queryForObject("""
                select exists (
                    select 1 from review_grants g where owner_id=? and owner_request_id is not null
                    and not revoked and outcome is null and expires_at>? and (deadline is null or deadline>?)
                    and not (coalesce(owner_target,'')='engage:terminal' and (job_id is null or (
                        job_state in ('completed','failed','cancelled') and next_step is null
                        and not exists (select 1 from review_pilot_calls c where c.job_id=g.job_id
                            and c.state not in ('received','discarded'))
                        and not exists (select 1 from review_events e where e.grant_ref=g.grant_ref and e.delivery<>'stored')
                    )))
                ) or exists (
                    select 1 from review_allowance_starts s where s.owner_id=? and s.started_at_utc>?
                    and not exists (select 1 from review_grants g
                        where g.owner_id=s.owner_id and g.owner_request_id=s.request_id)
                )
                """, Boolean.class, owner, millis, millis, owner, now.minusHours(1));
    }
}
