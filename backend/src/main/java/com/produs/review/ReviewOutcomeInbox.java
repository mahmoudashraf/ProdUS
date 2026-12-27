package com.produs.review;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.regex.Pattern;
import static com.produs.review.ReviewJson.*;

/** Shadow receipts never create findings, change an assignment or replace the direct report. */
@Service
@RequiredArgsConstructor
class ReviewOutcomeInbox {
    private final JdbcTemplate db;
    private final ReviewGrants grants;
    private final ReviewProperties config;
    private final ProductReviewFindings retained;

    // Consume only metadata already authenticated and committed by receive().
    // No user assertion, inference, direct report, or browser-session mutation.
    @Scheduled(fixedDelayString = "${produs.review.reconcile-delay-ms:15000}")
    @Transactional
    public void reconcile() {
        if (!config.isEnabled() || !config.adaptive()) return;
        long now=System.currentTimeMillis();
        var rows=db.queryForList("""
                select g.grant_ref,r.review_id,o.disposition
                from review_grants g
                join product_review_runs r on r.grant_ref=g.grant_ref and r.owner_id=g.owner_id
                     and r.product_id=g.product_id
                join product_review_admissions a on a.review_id=r.review_id and a.job_id=g.job_id
                     and a.run_id=g.run_id and a.delegation_id=g.delegation_id
                join product_review_outcomes o on o.review_id=r.review_id and o.terminal
                where r.origin='chat' and a.route='chat' and a.parent_goal is not null
                  and a.assignment_id is not null and a.authority_hash=? and a.profile_hash=?
                  and g.binding_id=? and g.binding_revision=? and g.specialist_release_id=?
                  and g.application_subject=? and g.specialist_id=?
                  and g.owner_target='engage:claimed' and not g.revoked and g.expires_at>?
                  and g.job_state in ('completed','cancelled','failed') and g.next_step is null
                  and not exists(select 1 from review_pilot_calls c where c.job_id=g.job_id
                      and c.state not in ('received','discarded'))
                  and not exists(select 1 from review_events e where e.grant_ref=g.grant_ref and e.delivery<>'stored')
                order by o.received_ms limit 16
                """,config.authority(),AdaptivePolicy.pin(config),config.getBindingId(),config.getBindingRevision(),
                config.getReleaseId(),config.getApplicationSubject(),config.getSpecialistId(),now);
        for (var row:rows) {
            var grant=grants.lock((String)row.get("grant_ref"));
            if (!config.matches(grant) || grant.active() || grant.revoked()) continue;
            if (db.update("""
                    update review_grants set owner_target='engage:terminal'
                    where grant_ref=? and owner_target='engage:claimed' and expires_at>? and not revoked
                    """,grant.grantRef(),System.currentTimeMillis())==1)
                db.update("update product_review_runs set result=? where review_id=? and origin='chat' and result='pending'",
                        "completed".equals(row.get("disposition"))?"complete":"incomplete",row.get("review_id"));
        }
    }

    @Transactional
    public Map<String,Object> receive(ReviewSignatures.Verified message) {
        var root=message.payload();
        if (!config.adaptive() || !root.keySet().equals(Set.of("scope","correlation","payload"))) throw denied();
        var scope=object(json(root.get("scope")));
        var grant=grants.authorized(scope).grant();
        var body=object(json(root.get("payload")));
        var correlation=object(json(root.get("correlation")));
        int revision=positive(body,"outcomeRevision");
        var admissions=db.queryForList("""
                select a.*,r.origin,r.started_ms from product_review_admissions a
                join product_review_runs r on r.review_id=a.review_id
                where r.grant_ref=? and r.owner_id=? and r.product_id=? and r.snapshot_digest=?
                  and r.selection_digest=? and a.authority_hash=? and a.profile_hash=? and a.projection='shadow'
                """,grant.grantRef(),grant.ownerId(),grant.productId(),hash(grant.snapshotRef()),grant.methodDigest(),
                config.authority(),AdaptivePolicy.pin(config));
        if (admissions.size()!=1) throw denied();
        var admission=admissions.getFirst();
        UUID review=(UUID)admission.get("review_id");
        // Bind the signed identity to the admission, not whichever conversation happens to be open now.
        boolean chat="chat".equals(admission.get("route"));
        if (!(chat?"chat":"review").equals(admission.get("origin"))) throw denied();
        boolean started=grant.jobId()!=null;
        long execution=epoch(scope,"executionCutoff");
        long delivery=Math.min(execution+60_000L,grant.expiresAt());
        var expected=Map.ofEntries(Map.entry("tenant",config.getTenantId()),Map.entry("customer",config.getCustomerId()),
                Map.entry("deployment",config.getDeploymentId()),Map.entry("release",grant.specialistReleaseId()),
                Map.entry("bindingId",grant.bindingId()),Map.entry("bindingRevision",grant.bindingRevision()),
                Map.entry("specialistId",grant.specialistId()),Map.entry("applicationSubject",grant.applicationSubject()),
                Map.entry("reviewGrantRef",grant.grantRef()),Map.entry("snapshotRef",grant.snapshotRef()),
                Map.entry("route",chat?"chat":"direct"),Map.entry("decisionProfile",AdaptivePolicy.profile(config)),
                Map.entry("executionCutoff",execution),Map.entry("consentExpiry",grant.expiresAt()),
                Map.entry("deliveryCutoff",delivery));
        long start=(long)admission.get("started_ms");
        long now=System.currentTimeMillis();
        if (!json(expected).equals(json(scope)) || execution<=start || execution>grant.expiresAt()
                || execution>start+config.getAdaptiveDeadlineSeconds()*1000L+60_000L
                || started && !Objects.equals(grant.deadline(),execution) || now>=delivery) throw denied();
        var ids=new HashMap<String,Object>();
        if (started) {
            if (!grant.runId().equals(admission.get("run_id")) || !grant.delegationId().equals(admission.get("delegation_id"))
                    || !grant.jobId().equals(admission.get("job_id"))) throw denied();
            ids.put("runId",grant.runId());
            ids.put("jobId",grant.jobId());
            ids.put("delegationId",grant.delegationId());
        } else if (!chat && grant.runId()!=null) ids.put("runId",grant.runId());
        if (chat) {
            String parent=id(correlation,"parentGoalId");
            if (admission.get("parent_goal")==null) {
                // A lost send ACK can be recovered only from the signed worker receipt for
                // this exact admission and the owner's still-pending original request.
                var sends=db.queryForList("""
                        select c.conversation_id,c.pending_key from engage_conversations c
                        join engage_requests m on m.conversation_id=c.conversation_id and m.request_key=c.pending_key
                        where c.owner_id=? and c.work_grant=? and c.work_id is null and m.reply is null
                        """,grant.ownerId(),grant.grantRef());
                if (!started || sends.size()!=1) throw denied();
                var send=sends.getFirst();
                String conversation=(String)send.get("conversation_id");
                if (!hash(conversation).equals(admission.get("conversation_digest"))
                        || !hash(json(List.of(conversation,send.get("pending_key")))).equals(admission.get("request_digest"))
                        || db.update("""
                            update product_review_admissions set parent_goal=?
                            where review_id=? and route='chat' and parent_goal is null
                            """,parent,review)!=1) throw denied();
            } else if (!parent.equals(admission.get("parent_goal"))) throw denied();
            ids.put("parentGoalId",parent);
            if (started) {
                String assignment=id(correlation,"assignmentId");
                if (admission.get("assignment_id")!=null && !assignment.equals(admission.get("assignment_id"))) throw denied();
                ids.put("assignmentId",assignment);
            }
        }
        if (!ids.equals(correlation)) throw denied();
        var prior=db.queryForList("select * from product_review_outcomes where review_id=? order by revision",review);
        if (revision<=prior.size()) {
            var saved=prior.get(revision-1);
            if (!message.digest().equals(saved.get("body_digest"))) throw conflict();
            return ack((String)saved.get("receipt_id"),message.digest(),revision);
        }
        if (revision!=prior.size()+1 || revision>2 || !prior.isEmpty() && Boolean.TRUE.equals(prior.getLast().get("terminal")))
            throw conflict();
        long committed;
        try { committed=Instant.parse(text(body,"committedAt",64)).toEpochMilli(); }
        catch (DateTimeParseException | ArithmeticException e) { throw invalid(); }
        if (committed<start || committed>now || !prior.isEmpty() && committed<(long)prior.getLast().get("committed_ms"))
            throw denied();
        boolean terminal;
        String disposition;
        List<?> decisions=List.of();
        if ("reviewed-outcome.v1".equals(body.get("kind"))) {
            if (!body.keySet().equals(Set.of("kind","outcomeRevision","committedAt","outcome","terminalSequence","results"))
                    || !"completed".equals(body.get("outcome")) || !started || committed>=execution
                    || positive(body,"terminalSequence")!=grant.watermark() || !"completed".equals(grant.jobState())
                    || (!chat && !"completed".equals(grant.outcome())) || !grants.sourceComplete(grant)
                    || !(body.get("results") instanceof List<?> list)) throw conflict();
            if (db.queryForObject("""
                    select count(*) from review_commands where grant_ref=? and pending_refs is not null
                    """,Integer.class,grant.grantRef())!=0) throw conflict();
            retained.capture(grant,review);
            if (db.queryForObject("select count(*) from product_review_observations where review_id=?",
                    Integer.class,review)!=grant.plan().areas().size()) throw conflict();
            var candidates=db.queryForList("""
                    select r.*, o.findings as base_findings from product_review_revisions r
                    left join product_review_observations o on o.review_id=r.review_id
                        and o.step=r.base_step and o.event_id=r.event_id
                    where r.review_id=? and not exists (
                      select 1 from product_review_revisions n where n.review_id=r.review_id
                        and n.result_ref=r.result_ref and n.revision>r.revision)
                    """,review);
            validate(list,candidates);
            decisions=list;
            terminal=true;
            disposition="completed";
        } else {
            if (!"review-settlement.v1".equals(body.get("kind"))
                    || !body.keySet().equals(Set.of("kind","outcomeRevision","committedAt","terminal","reason"))
                    || !(body.get("terminal") instanceof Boolean value)) throw invalid();
            disposition=id(body,"reason");
            terminal=value;
            if (terminal ? !Set.of("no_delegation","rejected","failed","partial","expired","cancelled",
                    "invalid_manager_decision").contains(disposition) : revision!=1 || !"unknown_dispatch".equals(disposition))
                throw invalid();
            if (started && (terminal && grant.active() || Set.of("no_delegation","rejected").contains(disposition)))
                throw conflict();
        }
        if (chat && started && admission.get("assignment_id")==null)
            db.update("update product_review_admissions set assignment_id=? where review_id=?",ids.get("assignmentId"),review);
        String receipt=UUID.randomUUID().toString();
        long accepted=System.currentTimeMillis();
        if (accepted>=delivery || grant.revoked()) throw denied();
        db.update("""
                insert into product_review_outcomes(review_id,revision,terminal,disposition,body_digest,
                    receipt_id,committed_ms,received_ms,decisions) values(?,?,?,?,?,?,?,?,?)
                """,review,revision,terminal,disposition,message.digest(),receipt,committed,accepted,json(decisions));
        return ack(receipt,message.digest(),revision);
    }

    private static long epoch(Map<String,Object> scope, String key) {
        if (!(scope.get(key) instanceof Long value) || value<=0 || value>Long.MAX_VALUE-60_000) throw invalid();
        return value;
    }

    static void validate(List<?> items, List<Map<String,Object>> latest) {
        if (items.size()>AdaptivePolicy.MAX_RESULTS || items.size()!=latest.size()) throw conflict();
        var remaining=new HashMap<Object,Map<String,Object>>();
        for (var candidate:latest)
            if (remaining.put(candidate.get("result_ref"),candidate)!=null) throw conflict();
        for (var item:items) {
            var decision=object(json(item));
            var expected=remaining.remove(id(decision,"ref"));
            if (expected==null || !Integer.valueOf(positive(decision,"revision")).equals(expected.get("revision"))
                    || !id(decision,"eventId").equals(expected.get("event_id"))
                    || !Integer.valueOf(positive(decision,"eventSeq")).equals(expected.get("event_seq"))
                    || !text(decision,"digest",71).equals(expected.get("event_digest"))) throw denied();
            var fields=new HashSet<>(Set.of("ref","revision","eventId","eventSeq","digest","decision","reason"));
            var kind=id(decision,"decision");
            if ("withdraw".equals(kind)) {
                fields.add("contraryRefs");
                var contrary=refs((String)expected.get("contrary_refs"));
                if (evidence(decision.get("contraryRefs"),contrary).isEmpty()) throw denied();
            } else if (!"retain".equals(kind) && !"inconclusive".equals(kind)) throw invalid();
            String reason=text(decision,"reason",240);
            if (!fields.equals(decision.keySet()) || reason.chars().anyMatch(Character::isISOControl)
                    || sensitiveReason(reason,expected)) throw invalid();
        }
    }

    private static boolean sensitiveReason(String reason, Map<String,Object> row) {
        if (!RepositoryCheckout.sensitive(reason)) return false;

        // Use only the retained citation of this exact, already authenticated revision.
        // A recheck without evidence must not inherit the original finding's path.
        Map<String,Object> citation;
        if (row.get("relation_detail") instanceof String detail) {
            citation=object(detail);
            if ("insufficient".equals(citation.get("relation"))) return true;
        } else if (row.get("discovered_finding") instanceof String discovery) {
            citation=object(discovery);
        } else {
            if (!Integer.valueOf(1).equals(row.get("revision"))
                    || !(row.get("base_findings") instanceof String base)
                    || !(object(base).get("findings") instanceof List<?> findings)
                    || !(row.get("item_index") instanceof Integer index)
                    || index<0 || index>=findings.size()) return true;
            citation=object(json(findings.get(index)));
        }
        String path=NativeFindings.verificationPath(citation);
        int line=positive(citation,"line");
        if (!path.matches("[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)+")) return true;
        var match=Pattern.compile("(?:^|[ (`'\"])("+Pattern.quote(path)+")(?: line |:)"+line
                +"(?=$|[ ,;)`'\"]|[.:](?: |$))").matcher(reason);
        if (!match.find()) return true;
        // Break only the token-like run across path segments. Rescan the entire
        // sentence, including the path itself and credentials next to the citation.
        String checked=reason.substring(0,match.start(1))+path.replace('/','.')+reason.substring(match.end(1));
        return RepositoryCheckout.sensitive(checked);
    }

    private static Map<String,Object> ack(String receipt, String digest, int revision) {
        return Map.of("receiptId",receipt,"bodyDigest",digest,"outcomeRevision",revision);
    }
}
