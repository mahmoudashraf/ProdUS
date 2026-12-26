package com.produs.review;

import com.produs.review.ReviewGrants.Fact;
import com.produs.review.ReviewGrants.Grant;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import static com.produs.review.ReviewJson.*;
import static java.util.Map.entry;

/** Private scanner worker adapter. Only structured, snapshot-scoped evidence operations are executable. */
@Service
@RequiredArgsConstructor
public class ReviewEvents {
    private static final long STEER_WINDOW_MS = 60_000;
    private static final long SOURCE_STEER_WINDOW_MS = 180_000;
    private static final long RECONCILE_MS = 30_000;
    private static final long STEER_RESERVE_MS = 30_000;
    private final ReviewGrants grants;
    private final ReviewProperties config;
    private final JdbcTemplate db;

    @Transactional
    public void executeNext() {
        if (!config.isWorkerEnabled() || !config.bound() || config.pilot()) return;
        long now = System.currentTimeMillis();
        // Heartbeat only from the private scheduler; API nodes need no scanner privileges.
        if (db.update("update review_workers set last_seen=?,authority_hash=? where binding_id=? and application_subject=?",
                now, config.authority(), config.getBindingId(), config.getApplicationSubject()) == 0) {
            db.update("insert into review_workers(binding_id,application_subject,last_seen,authority_hash) values(?,?,?,?)",
                    config.getBindingId(), config.getApplicationSubject(), now, config.authority());
        }
        var due = db.queryForList("""
                select grant_ref from review_grants where binding_id=? and application_subject=? and next_step<=?
                and snapshot_ref not like 'ai-%'
                order by next_step limit 1 for update skip locked
                """, String.class, config.getBindingId(), config.getApplicationSubject(), now);
        if (due.isEmpty()) return;
        String ref = due.getFirst();
        Grant grant = grants.lock(ref);
        if (!grant.active() || now >= grant.deadline()) {
            stop(ref, "expired");
            return;
        }
        Map<String, Fact> facts;
        try {
            facts = grants.verify(grant).facts();
        } catch (ResponseStatusException blocked) {
            stop(ref, "failed");
            return;
        }

        // Discovery emits only the inventory. Steering selects which specific details to resolve.
        if (grant.watermark() == 0) {
            String inventory = grant.scope().stream().map(key -> key + ": " + facts.get(key).type())
                    .collect(Collectors.joining("; "));
            append(grant, "observation", inventory, grant.scope());
        } else {
            var pending = db.query("""
                    select command_id,pending_refs from review_commands where grant_ref=? and pending_refs is not null
                    order by revision limit 1
                    """, (rs, i) -> Map.entry(rs.getString(1), refs(rs.getString(2))), ref);
            if (pending.isEmpty()) {
                append(grant, "completed", "Scanner evidence inventory and requested details complete.", grant.scope());
                stop(ref, "completed");
                return;
            }
            var step = pending.getFirst();
            String details = step.getValue().stream().map(key -> {
                Fact fact = facts.get(key);
                return key + ": severity=" + fact.severity() + ", confidence=" + fact.confidence()
                        + ", redaction=" + fact.redaction();
            }).collect(Collectors.joining("; "));
            append(grant, "observation", details, step.getValue());
            db.update("update review_commands set pending_refs=null where grant_ref=? and command_id=?", ref, step.getKey());
        }

        scheduleNext(grant, now);
    }

    // The locked grant reflects the watermark before this observation was appended.
    static long sourceDelay(int completed, long remaining) {
        return sourceDelay(ReviewPlan.LEGACY, completed, remaining, ReviewProperties.RepositoryBudget.STANDARD);
    }

    static long sourceDelay(ReviewPlan plan, int completed, long remaining, ReviewProperties.RepositoryBudget budget) {
        int pending = plan.turns() - completed;
        if (pending <= 0) return 0;
        long slack = remaining - (long) budget.windowMillis() * pending - RECONCILE_MS;
        // A full extended run can exceed the host window. Give the manager a real
        // decision window and shorten future turns, never race the next steer at zero.
        if (plan.turns() > ReviewPlan.LEGACY.turns() && remaining > RECONCILE_MS + pending * STEER_RESERVE_MS)
            slack = Math.max(slack, pending * STEER_RESERVE_MS);
        return Math.max(0, Math.min(SOURCE_STEER_WINDOW_MS, slack / pending));
    }

    static ReviewProperties.RepositoryBudget turnBudget(ReviewPlan plan, int completed, long remaining,
                                                         ReviewProperties.RepositoryBudget budget) {
        if (plan.turns() <= ReviewPlan.LEGACY.turns()) return budget;
        int pending = plan.turns() - completed;
        if (pending <= 0) return null;
        long usable = remaining - RECONCILE_MS - (pending - 1) * STEER_RESERVE_MS;
        return budget.within(usable / pending);
    }

    void scheduleNext(Grant grant, long now) {
        String ref = grant.grantRef();
        // Reserve time for delivery and reconciliation even with a short host deadline.
        long remaining = grant.deadline() - now;
        long delay = grant.source() ? sourceDelay(grant.plan(), grant.watermark() + 1, remaining, config.repositoryBudget())
                : Math.min(STEER_WINDOW_MS, remaining * 2 / 3);
        // Detail is the last evidence call. Leave a durable, immediately due close if the worker restarts.
        long next = grant.ownerEvidence() && grant.watermark() == 1 ? now : now + delay;
        db.update("""
                update review_grants set next_step=case when exists
                (select 1 from review_commands where grant_ref=? and pending_refs is not null)
                then ? else ? end where grant_ref=?
                """, ref, now, next, ref);
    }

    void stop(String ref, String state) {
        db.update("update review_grants set job_state=?,next_step=null where grant_ref=?", state, ref);
    }

    String append(Grant grant, String type, String text, List<String> evidenceRefs) {
        return append(grant, type, Map.of("text", text, "evidenceRefs", evidenceRefs));
    }

    String decisionNeeded(Grant grant, String text, List<String> evidenceRefs, String commandId) {
        return append(grant, "observation", Map.of("text", text, "evidenceRefs", evidenceRefs,
                "decisionRequired", true, "respondingToCommandId", commandId));
    }

    String append(Grant grant, String type, Map<String, Object> data) {
        return appendWithin(grant,type,data,Integer.MAX_VALUE).orElseThrow();
    }

    java.util.Optional<String> appendWithin(Grant grant, String type, Map<String, Object> data, int maxBytes) {
        int sequence = grant.watermark() + 1;
        String eventId = UUID.randomUUID().toString();
        String body = json(Map.ofEntries(entry("version", 1), entry("runId", grant.runId()),
                entry("delegationId", grant.delegationId()), entry("snapshotRef", grant.snapshotRef()),
                entry("reviewGrantRef", grant.grantRef()), entry("jobId", grant.jobId()), entry("eventId", eventId),
                entry("sequence", sequence), entry("type", type), entry("observedAt", Instant.now().toString()),
                entry("data", data)));
        if (maxBytes!=Integer.MAX_VALUE && body.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>maxBytes)
            return java.util.Optional.empty();
        db.update("insert into review_events(grant_ref,event_id,seq,payload,due_at) values(?,?,?,?,?)",
                grant.grantRef(), eventId, sequence, body, System.currentTimeMillis());
        db.update("update review_grants set watermark=? where grant_ref=?", sequence, grant.grantRef());
        return java.util.Optional.of(eventId);
    }
}
