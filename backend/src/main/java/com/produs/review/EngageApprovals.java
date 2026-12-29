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
    private final ReviewGitHubLinks links;

    record Conversation(String conversationId, String workId, String pendingKey, String assignmentScope, String workGrant,
                        String repositoryBinding, long expiresAt) {}
    record Intent(String decisionId, String handleHash, String question, String questionHash, long expiresAt,
                  String decision, String selection, String boundKey) {
        String state() {
            return expiresAt <= System.currentTimeMillis() || boundKey != null ? "EXPIRED" : decision;
        }
    }

    Conversation lock(String id) {
        return db.query("""
                select conversation_id,work_id,pending_key,assignment_scope,work_grant,repository_binding,expires_at
                from engage_conversations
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

    record Target(ReviewRepository repository, UUID link) {
        String binding() {
            return link == null ? repository.digest() : hash(json(List.of(repository.digest(),link)));
        }
    }

    private Target target(Intent intent) {
        var target = ConnectedRepositories.require(db, settings.getOwnerId(), settings.getProductId(), settings.getSourceId());
        if (!Objects.equals(target.privateRepositoryId(), settings.getPrivateRepositoryId()) || !"GITHUB".equals(target.provider())
                || !target.revision().equals(settings.getRevision())) throw denied();
        if (target.privateRepositoryId() == null) return new Target(target,null);
        var current = new Target(target, links.requireLink(settings.getOwnerId(),settings.getProductId()));
        if (intent != null && (intent.selection() == null
                || !current.binding().equals(object(intent.selection()).get("privateBinding")))) throw denied();
        return current;
    }

    @Transactional
    public Map<String,Object> request(String id, String query) {
        if (review.repositoryChat()) throw denied();
        var room = lock(id);
        if (review.isTrackOnlyChat()) ReviewTracking.available(db, review, id);
        if (room.workId() != null || room.pendingKey() != null || !review.isStartsEnabled()) throw conflict();
        var target = target(null);
        String handle = UUID.randomUUID().toString();
        long expires = System.currentTimeMillis() + 600000;
        db.update("delete from engage_approvals where conversation_id=?",id);
        db.update("""
                insert into engage_approvals(conversation_id,decision_id,handle_hash,question,question_hash,expires_at,decision,selection)
                values(?,?,?,?,?,?,'PENDING',?)
                """, id, UUID.randomUUID().toString(), hash(handle), query, hash(query), expires,
                target.link() == null ? null : json(Map.of("privateBinding",target.binding())));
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
        var target = target(intent).repository();
        var tracking = review.isTrackOnlyChat() ? ReviewTracking.available(db, review, id) : null;
        var options = store.options(user, settings.getProductId(), settings.getSourceId(), tracking);
        if (!options.sourceAvailable() || options.maxAreas() < 1 || options.skills() == null) throw conflict();
        var preview = new LinkedHashMap<String,Object>(Map.of("decisionId",intent.decisionId(),"query",intent.question(),"expiresAt",intent.expiresAt(),
                "repository", target.name(), "revision",target.revision(), "specialist",review.getSpecialistId(),
                "skills",options.skills(),"maxAreas",options.maxAreas(),"perTurn",options.reservationMicrosPerTurn()));
        if (target.privateRepositoryId() != null) preview.put("privateRepository",true);
        if (tracking != null) preview.put("trackingConsent", tracking.consent());
        if (options.decisionProfile()!=null) preview.put("decisionProfile",options.decisionProfile());
        return preview;
    }

    @Transactional
    public Map<String,Object> decide(String id, Map<String,Object> body) {
        if (review.repositoryChat()) throw denied();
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
        if (review.isTrackOnlyChat()) fields.add("trackingConsent");
        var target = target(intent);
        if (target.link() != null) fields.add("approvePrivateRepository");
        if (!Boolean.TRUE.equals(body.get("approve")) || !body.keySet().equals(fields))
            throw invalid();
        var choice = selection(id,body,target.repository());
        var approved = StudioCatalog.bind(db,review,new ReviewPlan(choice.reviewAreas(),true),choice.approvedSkillDigests());
        grants.requireAdmission(ReviewProperties.Mode.SOURCE,approved,review.isTrackOnlyChat());
        var selected = new HashMap<>(body);
        if (target.link() != null) selected.put("privateBinding",target.binding());
        db.update("update engage_approvals set decision='APPROVED',selection=?,question=null where conversation_id=?",
                json(selected), id);
        return Map.of("state","APPROVED");
    }

    private OwnerReviewStore.Selection selection(String conversation, Map<String,Object> body, ReviewRepository target) {
        if (target.privateRepositoryId() != null && (!Boolean.TRUE.equals(body.get("approvePrivateRepository"))
                || !Boolean.TRUE.equals(body.get("retainFindings")))) throw invalid();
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
        if (review.isTrackOnlyChat()) {
            var pin = ReviewTracking.available(db, review, conversation);
            if (!pin.consent().equals(body.get("trackingConsent"))) throw denied();
            pin.require(review, settings.getOwnerId(), settings.getProductId(), target,
                    StudioCatalog.bind(db, review, plan, digests));
            quote = 0;
        } else if (body.containsKey("trackingConsent")) throw denied();
        if (!Integer.valueOf(quote).equals(body.get("reservationMicros"))) throw conflict();
        return new OwnerReviewStore.Selection(settings.getProductId(), null, List.of(target.source().repositoryId()),
                true, UUID.randomUUID(), false, target.digest(), target.revision(), false, true, false,
                areas, IntNode.valueOf(quote), null, digests, Boolean.TRUE.equals(body.get("retainFindings")),profile);
    }

    private Intent approved(String id, String query, String handle, String boundKey) {
        var intent = intent(id);
        if (!intent.handleHash().equals(hash(handle)) || !"APPROVED".equals(intent.decision())
                || intent.expiresAt() <= System.currentTimeMillis() || !Objects.equals(intent.boundKey(),boundKey)
                || !intent.questionHash().equals(hash(query))) throw denied();
        return intent;
    }

    // Consume private consent before leaving the transaction for GitHub. A failed renewal
    // requires fresh consent but never locks a work slot or debits the review allowance.
    Target reservePrivate(String id, String key, String query, String handle) {
        if (settings.getPrivateRepositoryId() == null) return null;
        var intent = approved(id,query,handle,null);
        var target = target(intent);
        selection(id,object(intent.selection()),target.repository());
        db.update("update engage_approvals set bound_key=? where conversation_id=?",key,id);
        return target;
    }

    void renew(Target target) {
        links.preparePrivate(settings.getOwnerId(),settings.getProductId(),target.repository(),target.link());
    }

    // No owner-decision row or browser-supplied scope. Capture the installed skill
    // and the authorized source before GitHub I/O, then compare inside admission.
    record Access(Target target, List<StudioSkill.Card> skills) {}

    Access access(Conversation room) {
        return access(room.repositoryBinding(), room.expiresAt());
    }

    Access access(String binding, long expiresAt) {
        if (!review.repositoryChat() || !review.isStartsEnabled() || !review.isDeliveryEnabled()
                || expiresAt <= System.currentTimeMillis() + 1000L * review.getAdaptiveDeadlineSeconds())
            throw denied();
        var current = target(null);
        if (binding!=null && !binding.equals(current.binding())) throw denied();
        var ids = review.getRepositoryChatCatalog();
        var published = StudioCatalog.offers(db,review);
        var skills = (ids.isEmpty() ? List.of(review.getRepositoryChatSkill()) : ids).stream()
                .map(id -> published.stream().filter(card -> card.area().equals(id))
                        .findFirst().orElseThrow(ReviewJson::denied)).toList();
        if (!ids.isEmpty()) ChatSkills.catalog(skills);
        return new Access(current,skills);
    }

    String authorizeMessage(User owner, Conversation room, String key, Access prepared) {
        if (!settings.getOwnerId().equals(owner.getId()) || !prepared.equals(access(room))) throw denied();
        var source = prepared.target().repository();
        var skills = prepared.skills();
        var digests = new LinkedHashMap<String,String>();
        skills.forEach(card -> digests.put(card.area(),card.digest()));
        boolean catalog = !review.getRepositoryChatCatalog().isEmpty();
        String id = room.conversationId();
        var tracking = review.isTrackOnlyChat() ? ReviewTracking.recordSend(db,review,id,key,
                catalog ? ReviewTracking.catalogScope(review,owner.getId(),settings.getProductId(),source.digest(),skills)
                        : ReviewTracking.scope(review,owner.getId(),settings.getProductId(),source.digest(),skills.getFirst()),
                room.expiresAt()) : null;
        var areas = List.of(catalog ? ChatSkills.TOPIC : skills.getFirst().area());
        int quote = tracking == null ? review.admissionReservation(ReviewProperties.Mode.SOURCE,
                new ReviewPlan(areas,true)) : 0;
        var choice = new OwnerReviewStore.Selection(settings.getProductId(),null,List.of(source.source().repositoryId()),
                true,UUID.randomUUID(),false,source.digest(),source.revision(),false,true,false,areas,
                IntNode.valueOf(quote),null,digests,true,AdaptivePolicy.pin(review));
        var grant = store.approve(owner,choice,id,key,tracking);
        // The product lock held by the store now excludes disconnect and relink.
        if (!prepared.target().equals(target(null)) || !review.matches(grant) || !grant.source()) throw denied();
        db.update("update engage_conversations set repository_binding=? where conversation_id=?",
                prepared.target().binding(),id);
        db.update("update review_grants set owner_target='engage' where grant_ref=?",grant.grantRef());
        return grant.grantRef();
    }

    // The caller holds the conversation lock. Issue and debit only at explicit send.
    String redeem(User user, String id, String key, String query, String handle, Target prepared) {
        var intent = approved(id,query,handle,prepared == null ? null : key);
        var target = target(intent);
        if (target.link() != null && !target.equals(prepared)) throw denied();
        var grant = store.approve(user, selection(id,object(intent.selection()),target.repository()), id, key);
        // approve holds the product lock also used by disconnect and relink.
        if (prepared != null && !prepared.equals(target(intent))) throw denied();
        if (!review.matches(grant) || !grant.source()) throw denied();
        db.update("update review_grants set owner_target='engage' where grant_ref=?",grant.grantRef());
        db.update("update engage_approvals set bound_key=? where conversation_id=?",key,id);
        return grant.grantRef();
    }

    void checkResume(Conversation room) {
        if (room.workGrant() == null || settings.getPrivateRepositoryId() == null && !review.repositoryChat()) return;
        var grant = grants.lock(room.workGrant());
        grants.verify(grant);
        checkPrivateCommand(grant,grants.connectedSource(grant));
    }

    // Manager-issued commands need the original link too, even if a fresh token for
    // the same repository now exists. Do not require it for status or cancellation.
    void checkPrivateCommand(ReviewGrants.Grant grant, ReviewRepository pin) {
        if (pin.privateRepositoryId() == null && !review.repositoryChat()) return;
        if (!grant.ownerId().equals(settings.getOwnerId()) || !grant.productId().equals(settings.getProductId())) throw denied();
        var rooms = db.queryForList("""
                select conversation_id from engage_conversations where work_grant=? and owner_id=? and target_hash=?
                """,String.class,grant.grantRef(),grant.ownerId(),settings.target(review));
        if (rooms.size()!=1) throw denied();
        if (grant.trackingSession()!=null &&
                !ReviewTracking.find(db,review,grant.trackingSession()).belongsTo(rooms.getFirst())) throw denied();
        if (review.repositoryChat()) {
            var current = target(null);
            if (!current.repository().equals(pin) || !grant.plan().matchesChat(review)
                    || !current.binding().equals(db.queryForObject(
                    "select repository_binding from engage_conversations where conversation_id=?",
                    String.class, rooms.getFirst()))) throw denied();
            pin.access(review,settings.getOwnerId(),settings.getProductId());
            return;
        }
        checkPrivateLink(rooms.getFirst(),pin);
    }

    private void checkPrivateLink(String id, ReviewRepository pin) {
        var choice = intent(id);
        if (!"APPROVED".equals(choice.decision()) || choice.boundKey()==null
                || !pin.equals(target(choice).repository())) throw denied();
        pin.access(review,settings.getOwnerId(),settings.getProductId());
    }

    EngageRuntime.Approval assignment(String ref) {
        return assignment(ref,null);
    }

    EngageRuntime.Approval assignment(String ref,String question) {
        if (ref == null) return null;
        var grant = grants.lock(ref);
        if (!settings.getOwnerId().equals(grant.ownerId()) || !review.matches(grant)
                || !settings.getProductId().equals(grant.productId()) || !grant.source()) throw denied();
        String objective = grant.plan().catalog() && question!=null
                ? ChatSkills.objective(question) : worker.objective(grant);
        return new EngageRuntime.Approval(grant.specialistId(),ref,grant.snapshotRef(),objective);
    }
}
