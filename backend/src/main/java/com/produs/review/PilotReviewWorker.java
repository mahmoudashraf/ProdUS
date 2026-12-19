package com.produs.review;

import com.produs.review.OpenAiEvidenceClient.Decision;
import com.produs.review.OpenAiEvidenceClient.Signal;
import com.produs.review.ReviewGrants.Fact;
import com.produs.review.ReviewGrants.Grant;
import com.produs.scanner.ScannerProperties;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;
import java.util.stream.Collectors;

import static com.produs.review.ReviewJson.refs;

/** One irreversible reservation per observation, including crashes and uncertain dispatch. */
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "produs.review.openai-enabled", havingValue = "true")
class PilotReviewWorker {
    // Full 128k input + 256 output at $0.15/$0.60 per million, with margin. No tools or retries.
    static final int RESERVATION = 25_000;
    private static final long LEASE_MS = 30_000;
    private final ReviewProperties config;
    private final ScannerProperties scanner;
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final ReviewGrants grants;
    private final ReviewEvents events;
    private final OpenAiEvidenceClient provider;
    @Value("${server.port:8080}")
    private int serverPort;

    private record Call(String ref, String job, int step, String command, List<String> keys,
                        List<Signal> signals, long reservedAt) {}

    @PostConstruct
    void validateRole() {
        if (serverPort != -1 || !config.isWorkerEnabled() || !config.pilotConfigured() || config.isEnabled()
                || config.isOwnerEnabled() || config.isDeliveryEnabled() || config.isStartsEnabled() || scanner.isWorkerEnabled()
                || scanner.isSchedulerEnabled() || !provider.ready())
            throw new IllegalStateException("Evidence pilot requires an isolated, configured private worker");
    }

    @Scheduled(fixedDelayString = "${produs.review.poll-ms:2000}")
    void poll() {
        if (!provider.ready()) return;
        long now = System.currentTimeMillis();
        String scope = config.pilotScope();
        if (db.update("""
                update review_pilot_budget set scope_hash=?,last_seen=? where singleton=1 and pilot_id=?
                and binding_id=? and (scope_hash is null or scope_hash=?)
                """, scope, now, config.getPilotId(), config.getBindingId(), scope) != 1) return;
        Call call = tx.execute(status -> claim());
        if (call == null) return;
        // The transaction must commit before any outbound call. Never poll from an enclosing transaction.
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive())
            throw new IllegalStateException("Cannot dispatch from an open transaction");
        if (!Boolean.TRUE.equals(tx.execute(status -> {
            if (current(call) != null) return true;
            db.update("update review_pilot_calls set state='discarded' where job_id=? and step=? and state='reserved'",
                    call.job(), call.step());
            return false;
        }))) return;
        var response = provider.review(call.signals(), call.command() != null);
        tx.executeWithoutResult(status -> finish(call, response.orElse(null)));
    }

    private Call claim() {
        long now = System.currentTimeMillis();
        var due = db.queryForList("""
                select grant_ref from review_grants where binding_id=? and application_subject=? and next_step<=?
                and snapshot_ref like 'ai-%' order by next_step limit 1 for update skip locked
                """, String.class, config.getBindingId(), config.getApplicationSubject(), now);
        if (due.isEmpty()) return null;
        var grant = grants.lock(due.getFirst());
        var facts = verified(grant);
        if (facts == null) return null;

        String command = null;
        List<String> keys = grant.scope();
        if (grant.watermark() > 0) {
            var pending = db.query("""
                    select command_id,pending_refs from review_commands where grant_ref=? and pending_refs is not null
                    order by revision limit 1
                    """, (rs, i) -> Map.entry(rs.getString(1), refs(rs.getString(2))), grant.grantRef());
            if (pending.isEmpty()) {
                events.append(grant, "completed", "Evidence triage and requested follow-ups complete.", keys);
                events.stop(grant.grantRef(), "completed");
                return null;
            }
            command = pending.getFirst().getKey();
            keys = pending.getFirst().getValue();
        }
        int step = grant.watermark() + 1;
        var prior = db.queryForList("select reserved_at from review_pilot_calls where job_id=? and step=?",
                Long.class, grant.jobId(), step);
        if (!prior.isEmpty()) {
            long until = prior.getFirst() + LEASE_MS;
            if (until > now) db.update("update review_grants set next_step=? where grant_ref=?", until, grant.grantRef());
            else {
                db.update("update review_pilot_calls set state='uncertain' where job_id=? and step=?", grant.jobId(), step);
                fail(grant, "Worker response not confirmed. No automatic retry.");
            }
            return null;
        }
        if (grant.deadline() - now < 16_000 || !grant.scope().containsAll(keys) || keys.isEmpty()) {
            fail(grant, "Insufficient time or evidence for a review.");
            return null;
        }
        var signals = keys.stream().map(key -> {
            Fact f = facts.get(key);
            return new Signal(f.type().name(), f.severity().name(), f.confidence().name());
        }).toList();
        if (db.update("""
                update review_pilot_budget set reserved_micros=reserved_micros+?
                where singleton=1 and scope_hash=? and reserved_micros+?<=ceiling_micros
                """, RESERVATION, config.pilotScope(), RESERVATION) != 1) {
            fail(grant, "The evidence review budget has been reached.");
            return null;
        }
        db.update("""
                insert into review_pilot_calls(job_id,step,reserved_at,reserved_micros,state)
                values(?,?,?,?,'reserved')
                """, grant.jobId(), step, now, RESERVATION);
        db.update("update review_grants set next_step=? where grant_ref=?", now + LEASE_MS, grant.grantRef());
        return new Call(grant.grantRef(), grant.jobId(), step, command, keys, signals, now);
    }

    private Map<String, Fact> verified(Grant grant) {
        if (!grant.active()) return null;
        if (grant.deadline() <= System.currentTimeMillis()) {
            events.stop(grant.grantRef(), "expired");
            return null;
        }
        try {
            return grants.verify(grant).facts();
        } catch (ResponseStatusException blocked) {
            events.stop(grant.grantRef(), "failed");
            return null;
        }
    }

    private Grant current(Call call) {
        Grant grant = grants.lock(call.ref());
        if (!call.job().equals(grant.jobId()) || grant.watermark() + 1 != call.step()
                || System.currentTimeMillis() >= call.reservedAt() + LEASE_MS || verified(grant) == null)
            return null;
        return grant;
    }

    private void finish(Call call, Decision decision) {
        Grant grant = current(call);
        String state = grant == null ? "discarded" : decision == null ? "unconfirmed" : "received";
        int updated = db.update("""
                update review_pilot_calls set state=?,input_tokens=?,output_tokens=?
                where job_id=? and step=? and state='reserved'
                """, state, decision == null ? null : decision.inputTokens(),
                decision == null ? null : decision.outputTokens(), call.job(), call.step());
        if (grant == null || updated != 1) return;
        if (decision == null) {
            fail(grant, "AI evidence review failed or returned an invalid result. No automatic retry.");
            return;
        }
        boolean detail = call.command() != null;
        var rows = java.util.stream.IntStream.range(0, call.keys().size()).mapToObj(i -> {
            var signal = call.signals().get(i);
            return call.keys().get(i) + ": " + (detail ? "severity=" + signal.severity()
                    + ", confidence=" + signal.confidence() + ", redaction=REDACTED" : signal.type());
        }).collect(Collectors.joining("; "));
        String message = rows + ". AI priority: " + call.keys().get(decision.focus() - 1)
                + " (" + decision.reason() + "). " + decision.check().description;
        events.append(grant, "observation", message, call.keys());
        if (detail) db.update("update review_commands set pending_refs=null where grant_ref=? and command_id=?",
                grant.grantRef(), call.command());
        events.scheduleNext(grant, System.currentTimeMillis());
    }

    private void fail(Grant grant, String message) {
        events.append(grant, "failed", message, List.of());
        events.stop(grant.grantRef(), "failed");
    }
}
