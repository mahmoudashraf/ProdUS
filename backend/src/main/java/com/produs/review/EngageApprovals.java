package com.produs.review;

import com.fasterxml.jackson.databind.node.IntNode;
import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

import static com.produs.review.ReviewJson.*;

@Service
@RequiredArgsConstructor
class EngageApprovals {
    private final EngageProperties settings;
    private final ReviewProperties review;
    private final JdbcTemplate db;
    private final OwnerReviewStore store;
    private final ReviewRuntimeClient worker;
    private final ReviewGrants grants;

    record Conversation(String conversationId, String workId, String pendingKey, String assignmentScope, String workGrant) {}
    record Intent(String decisionId, String handleHash, String question, String questionHash, long expiresAt,
                  String decision, String selection, String boundKey) {
        String state() {
            return expiresAt <= System.currentTimeMillis() || boundKey != null ? "EXPIRED" : decision;
        }
    }

    Conversation lock(String id) {
        return db.query("""
                select conversation_id,work_id,pending_key,assignment_scope,work_grant from engage_conversations
                where conversation_id=? and target_hash=? and owner_id=? and expires_at>? for update
                """, org.springframework.jdbc.core.DataClassRowMapper.newInstance(Conversation.class), id,
                settings.target(review), settings.getOwnerId(), System.currentTimeMillis()).stream()
                .findFirst().orElseThrow(ReviewJson::denied);
    }

    // Called with the original authenticated conversation locked. Only reattach a
    // terminal work pointer; never replay the message or synthesize its response.
    String recoverTerminal(Conversation room) {
        var parents=db.queryForList("""
                select a.parent_goal from product_review_admissions a
                join product_review_runs r using(review_id)
                join product_review_outcomes o using(review_id)
                where a.route='chat' and r.origin='chat' and a.conversation_digest=? and a.request_digest=?
                  and a.authority_hash=? and a.profile_hash=? and o.terminal
                  and r.owner_id=? and r.product_id=? and r.grant_ref=?
                  and a.job_id is not null and a.assignment_id is not null and a.parent_goal is not null
                """,String.class,hash(room.conversationId()),hash(json(List.of(room.conversationId(),room.pendingKey()))),
                review.authority(),AdaptivePolicy.pin(review),settings.getOwnerId(),settings.getProductId(),room.workGrant());
        if (parents.size()!=1) return null;
        var grant=grants.lock(room.workGrant());
        grants.authorized(Map.of("reviewGrantRef",grant.grantRef(),"snapshotRef",grant.snapshotRef()));
        return parents.getFirst();
    }

    private Intent intent(String id) {
        return db.query("select * from engage_approvals where conversation_id=?",
                org.springframework.jdbc.core.DataClassRowMapper.newInstance(Intent.class), id).stream()
                .findFirst().orElseThrow(ReviewJson::denied);
    }

    private ReviewRepository repository() {
        var target = ConnectedRepositories.require(db, settings.getOwnerId(), settings.getProductId(), settings.getSourceId());
        if (target.privateRepositoryId() != null || !"GITHUB".equals(target.provider())
                || !target.revision().equals(settings.getRevision())) throw denied();
        return target;
    }

    @Transactional
    public Map<String,Object> request(String id, String query) {
        var room = lock(id);
        if (room.workId() != null || room.pendingKey() != null || !review.isStartsEnabled()) throw conflict();
        repository();
        String handle = UUID.randomUUID().toString();
        long expires = System.currentTimeMillis() + 600000;
        db.update("delete from engage_approvals where conversation_id=?",id);
        db.update("""
                insert into engage_approvals(conversation_id,decision_id,handle_hash,question,question_hash,expires_at,decision)
                values(?,?,?,?,?,?,'PENDING')
                """, id, UUID.randomUUID().toString(), hash(handle), query, hash(query), expires);
        return Map.of("reviewPath", "/engage/review/" + id, "approvalHandle", handle, "expiresAt", expires);
    }

    @Transactional
    public Map<String,Object> status(String id, String handle) {
        lock(id);
        var intent = intent(id);
        return Map.of("state", intent.handleHash().equals(hash(handle)) ? intent.state() : "EXPIRED");
    }

    @Transactional
    public Map<String,Object> preview(User user, String id) {
        lock(id);
        var intent = intent(id);
        if (!"PENDING".equals(intent.state())) throw conflict();
        var target = repository();
        var options = store.options(user, settings.getProductId(), settings.getSourceId());
        if (!options.sourceAvailable() || options.maxAreas() < 1 || options.skills() == null) throw conflict();
        var preview = new LinkedHashMap<String,Object>(Map.of("decisionId",intent.decisionId(),"query",intent.question(),"expiresAt",intent.expiresAt(),
                "repository", target.name(), "revision",target.revision(), "specialist",review.getSpecialistId(),
                "skills",options.skills(),"maxAreas",options.maxAreas(),"perTurn",options.reservationMicrosPerTurn()));
        if (options.decisionProfile()!=null) preview.put("decisionProfile",options.decisionProfile());
        return preview;
    }

    @Transactional
    public Map<String,Object> decide(String id, Map<String,Object> body) {
        var room = lock(id);
        var intent = intent(id);
        if (!intent.decisionId().equals(body.get("decisionId")) || !"PENDING".equals(intent.state())
                || room.workId() != null || room.pendingKey() != null) throw conflict();
        if (body.keySet().equals(Set.of("decisionId","approve")) && Boolean.FALSE.equals(body.get("approve"))) {
            db.update("update engage_approvals set decision='DECLINED',question=null where conversation_id=?",id);
            return Map.of("state","DECLINED");
        }
        var fields = new HashSet<>(Set.of("decisionId","approve","repository","revision","specialist","areas","digests","reservationMicros"));
        if (Boolean.TRUE.equals(body.get("retainFindings"))) fields.add("retainFindings");
        if (review.adaptive()) fields.add("approvedDecisionProfile");
        if (!Boolean.TRUE.equals(body.get("approve")) || !body.keySet().equals(fields))
            throw invalid();
        var choice = selection(body);
        var approved = StudioCatalog.bind(db,review,new ReviewPlan(choice.reviewAreas(),true),choice.approvedSkillDigests());
        grants.requireAdmission(ReviewProperties.Mode.SOURCE,approved);
        db.update("update engage_approvals set decision='APPROVED',selection=?,question=null where conversation_id=?",
                json(body), id);
        return Map.of("state","APPROVED");
    }

    private OwnerReviewStore.Selection selection(Map<String,Object> body) {
        var target = repository();
        if (!target.name().equals(body.get("repository")) || !target.revision().equals(body.get("revision"))
                || !review.getSpecialistId().equals(body.get("specialist"))
                || !(body.get("areas") instanceof List<?> selected) || selected.isEmpty() || selected.size() > ReviewPlan.MAX_AREAS
                || !(body.get("digests") instanceof Map<?,?> values) || values.size() != selected.size()) throw invalid();
        var areas = new ArrayList<String>();
        var digests = new LinkedHashMap<String,String>();
        for (Object key : selected) {
            if (!(key instanceof String area) || !StudioSkill.topic(area)
                    || !(values.get(area) instanceof String digest) || digests.put(area, digest) != null) throw invalid();
            areas.add(area);
        }
        var plan = new ReviewPlan(areas,true);
        String profile = body.containsKey("approvedDecisionProfile") ? id(body,"approvedDecisionProfile") : null;
        AdaptivePolicy.approve(review,plan,profile,Boolean.TRUE.equals(body.get("retainFindings")),false);
        int quote = review.admissionReservation(ReviewProperties.Mode.SOURCE, plan);
        if (!Integer.valueOf(quote).equals(body.get("reservationMicros"))) throw conflict();
        return new OwnerReviewStore.Selection(settings.getProductId(), null, List.of(target.source().repositoryId()),
                true, UUID.randomUUID(), false, target.digest(), target.revision(), false, true, false,
                areas, IntNode.valueOf(quote), null, digests, Boolean.TRUE.equals(body.get("retainFindings")),profile);
    }

    // The caller holds the conversation lock. Issue and debit only at explicit send.
    String redeem(User user, String id, String key, String query, String handle) {
        var intent = intent(id);
        if (!intent.handleHash().equals(hash(handle)) || !"APPROVED".equals(intent.state())
                || !intent.questionHash().equals(hash(query))) throw denied();
        var grant = store.approve(user, selection(object(intent.selection())), id, key);
        if (!review.matches(grant) || !grant.source()) throw denied();
        db.update("update review_grants set owner_target='engage' where grant_ref=?",grant.grantRef());
        db.update("update engage_approvals set bound_key=? where conversation_id=?",key,id);
        return grant.grantRef();
    }

    EngageRuntime.Approval assignment(String ref) {
        if (ref == null) return null;
        var grant = grants.lock(ref);
        if (!settings.getOwnerId().equals(grant.ownerId()) || !review.matches(grant)
                || !settings.getProductId().equals(grant.productId()) || !grant.source()) throw denied();
        return new EngageRuntime.Approval(grant.specialistId(),ref,grant.snapshotRef(),worker.objective(grant));
    }
}
