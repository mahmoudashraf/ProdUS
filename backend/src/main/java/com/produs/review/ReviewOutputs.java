package com.produs.review;

import com.produs.review.ReviewGrants.Grant;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

import static com.produs.review.ReviewJson.*;

@Service
@RequiredArgsConstructor
class ReviewOutputs {
    private static final Set<String> PROPOSAL = Set.of("version", "runId", "reviewGrantRef", "snapshotRef", "cursor",
            "type", "proposalId", "revision", "status", "evidenceRefs", "summary");
    private static final Set<String> FINAL = Set.of("version", "runId", "reviewGrantRef", "snapshotRef", "cursor",
            "type", "status", "summary", "coverage", "gaps", "proposals");
    private static final Set<String> PROGRESS = Set.of("version", "runId", "reviewGrantRef", "snapshotRef", "cursor",
            "type", "status", "progress", "total", "summary", "message");
    private final ReviewGrants grants;
    private final ReviewEvents events;
    private final JdbcTemplate db;

    @Transactional
    public Map<String, Object> authorize(Map<String, Object> request) {
        if (!Integer.valueOf(2).equals(request.get("version")) || !request.keySet().equals(Set.of(
                "version", "reviewGrantRef", "snapshotRef", "bindingId", "applicationSubject", "specialistId")))
            throw invalid();
        String specialist = id(request, "specialistId");
        if (!ReviewProperties.validSpecialist(specialist)) throw invalid();
        var checked = grants.authorized(request);
        Grant grant = checked.grant();
        if (!specialist.equals(grant.specialistId()) || !grant.bindingId().equals(request.get("bindingId"))
                || !grant.applicationSubject().equals(request.get("applicationSubject"))) throw denied();
        if (grant.jobId() == null) {
            grants.checkCommand(grant, System.currentTimeMillis());
            grants.requireAdmission(grant.mode(), grant.plan(), grant.trackingSession()!=null);
            db.update("update review_grants set owner_target='engage:claimed' where grant_ref=? and owner_target='engage'",
                    grant.grantRef());
        }
        return Map.of("authorized", true, "reviewGrantRef", grant.grantRef(), "specialistId", grant.specialistId(),
                "snapshotRef", grant.snapshotRef(), "evidenceScope", checked.scope(), "expiresAt", grant.expiresAt());
    }

    @Transactional
    public Map<String, Object> receive(Map<String, Object> request) {
        Grant grant = grants.authorized(request).grant();
        if (!id(request, "runId").equals(grant.runId())) throw denied();
        String cursor = text(request, "cursor", 512);
        String payload = json(request);
        String ref = grant.grantRef();
        var existing = db.queryForList("select payload from review_outputs where grant_ref=? and cursor_id=?",
                String.class, ref, cursor);
        if (!existing.isEmpty()) {
            if (!payload.equals(existing.getFirst())) throw conflict();
            return Map.of("cursor", cursor, "disposition", "duplicate");
        }

        String proposal = null;
        Integer revision = null;
        String status = request.containsKey("status") ? id(request, "status") : null;
        if (request.containsKey("summary")) text(request, "summary", 4096);
        String type = id(request, "type");
        switch (type) {
            case "proposal" -> {
                envelope(request, PROPOSAL);
                proposal = id(request, "proposalId");
                revision = positive(request, "revision");
                if (!Set.of("provisional", "revised", "withdrawn", "rejected").contains(id(request, "status"))) throw invalid();
                List<String> evidence = evidence(request.get("evidenceRefs"), grant.scope());
                if (!evidence.isEmpty() && grant.watermark() == 0) throw denied();
                if (evidence.isEmpty() && ("provisional".equals(status) || "revised".equals(status))) throw denied();
                if (duplicateRevision(ref, proposal, revision, request))
                    return Map.of("cursor", cursor, "disposition", "duplicate");
                if (!grant.active() && !"completed".equals(grant.jobState())
                        && !observedBeforeFailure(grant, evidence)) throw conflict();
            }
            case "progress" -> {
                envelope(request, PROGRESS);
                if (request.containsKey("message")) text(request, "message", 512);
                for (String key : List.of("progress", "total")) {
                    if (request.containsKey(key) && (!(request.get(key) instanceof Number n)
                            || !Double.isFinite(n.doubleValue()) || n.doubleValue() < 0)) throw invalid();
                }
            }
            case "final" -> {
                envelope(request, FINAL);
                status = id(request, "status");
                if (!Set.of("completed", "partial", "failed", "cancelled", "expired").contains(status)) throw invalid();
                if (request.containsKey("coverage")) evidence(request.get("coverage"), grant.scope());
                if (request.containsKey("gaps")) strings(request.get("gaps"));
                if ("completed".equals(status) && (!"completed".equals(grant.jobState())
                        || grant.source() && !grants.sourceComplete(grant)
                        || grant.ownerEvidence() && !grants.evidenceComplete(grant)
                        || strings(request.get("coverage")).size() != grant.scope().size()
                        || !strings(request.get("gaps")).isEmpty()
                        || grant.deadline() <= System.currentTimeMillis())) throw conflict();
                checkLatest(ref, request.getOrDefault("proposals", List.of()));
            }
            default -> throw invalid();
        }
        if (grant.outcome() != null) throw conflict();
        int ordinal = db.queryForObject("select count(*) from review_outputs where grant_ref=?", Integer.class, ref) + 1;
        if (ordinal > 256 || ordinal == 256 && !"final".equals(type)) throw conflict();
        db.update("""
                insert into review_outputs(grant_ref,cursor_id,ordinal,proposal_id,revision,status,payload)
                values(?,?,?,?,?,?,?)
                """, ref, cursor, ordinal, proposal, revision, status, payload);
        if ("final".equals(type)) {
            if (grant.source() && grant.methodDigest() != null)
                db.update("""
                        update product_review_runs set result=? where grant_ref=? and origin='review' and result='pending'
                        """, "completed".equals(status) ? "complete" : "incomplete", ref);
            // A manager stop can overtake its cancel command. Acknowledge the local stop
            // through the signed outbox so the manager can retire the remote job.
            if (grant.active()) events.append(grant, "cancelled", "Review stopped.", List.of());
            db.update("""
                    update review_grants set outcome=?,next_step=null,
                    job_state=case when job_state='running' then 'cancelled' else job_state end where grant_ref=?
                    """, status, ref);
        }
        return Map.of("cursor", cursor, "disposition", "stored");
    }

    // A late provisional output precedes the final cancellation on replay. Only allow
    // references from a confirmed observation of this job. Failure can never satisfy completion.
    private boolean observedBeforeFailure(Grant grant, List<String> refs) {
        if (!"failed".equals(grant.jobState()) || grant.outcome() != null || refs.isEmpty()) return false;
        Set<String> seen = new HashSet<>();
        for (String payload : db.queryForList("""
                select payload from review_events where grant_ref=? and seq<? and delivery='stored'
                    and receipt_id is not null
                """, String.class, grant.grantRef(), grant.watermark())) {
            var event = object(payload);
            if ("observation".equals(event.get("type")) && grant.jobId().equals(event.get("jobId"))
                    && grant.runId().equals(event.get("runId")) && grant.snapshotRef().equals(event.get("snapshotRef"))
                    && event.get("data") instanceof Map<?,?> data)
                seen.addAll(evidence(data.get("evidenceRefs"), grant.scope()));
        }
        return seen.containsAll(refs);
    }

    // A transport cursor may change on replay. A proposal body at a given revision cannot.
    private boolean duplicateRevision(String ref, String proposal, int revision, Map<String, Object> request) {
        var versions = db.queryForList("""
                select payload from review_outputs where grant_ref=? and proposal_id=? order by revision
                """, String.class, ref, proposal);
        if (revision <= versions.size()) {
            var previous = object(versions.get(revision - 1));
            previous.put("cursor", request.get("cursor"));
            if (!previous.equals(request)) throw conflict();
            return true;
        }
        if (revision != versions.size() + 1)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Missing proposal revision " + (versions.size() + 1));
        if (versions.isEmpty() != "provisional".equals(request.get("status"))) throw conflict();
        if (!versions.isEmpty() && "rejected".equals(object(versions.getLast()).get("status"))) throw conflict();
        return false;
    }

    private void checkLatest(String ref, Object supplied) {
        if (!(supplied instanceof List<?> list)) throw invalid();
        Map<String, Integer> latest = new HashMap<>();
        db.query("""
                select proposal_id,max(revision) from review_outputs
                where grant_ref=? and proposal_id is not null group by proposal_id
                """, rs -> { latest.put(rs.getString(1), rs.getInt(2)); }, ref);
        for (Object item : list) {
            if (!(item instanceof Map<?, ?> map) || map.size() != 2 || !(map.get("revision") instanceof Integer revision)
                    || !revision.equals(latest.remove(map.get("id")))) throw conflict();
        }
        if (!latest.isEmpty()) throw conflict();
    }

    private List<?> strings(Object value) {
        if (!(value instanceof List<?> list) || list.size() > 64
                || list.stream().anyMatch(v -> !(v instanceof String s) || s.isBlank() || s.length() > 512)) throw invalid();
        return list;
    }
}
