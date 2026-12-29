package com.produs.review;

import com.produs.entity.User;
import com.produs.review.ReviewGrants.Grant;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

import static com.produs.review.ReviewJson.*;

/** Local product evidence, deliberately separate from manager proposals and scanner risks. */
@Service
@RequiredArgsConstructor
@Slf4j
class ProductReviewFindings {
    private final JdbcTemplate db;
    private final ReviewProperties config;
    private final ReviewGrants grants;
    private final TransactionTemplate transactions;

    private static String scope(ReviewProperties config) {
        return hash(json(List.of(config.getTenantId(), config.getCustomerId(), config.getDeploymentId(),
                config.getBindingId(), config.getApplicationSubject(), config.getSpecialistId())));
    }

    static void register(JdbcTemplate db, ReviewProperties config, Grant grant, ReviewRepository pin,
                         UUID reviewId, boolean chat) {
        if (grant.methodDigest() == null || grant.plan().skills().isEmpty()) throw invalid();
        db.update("""
                insert into product_review_runs(review_id,grant_ref,owner_id,product_id,source_id,repository,
                    private_id,revision,authority_scope,snapshot_digest,selection_digest,skills,origin,result,started_ms,expires_ms)
                values(?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?)
                """, reviewId, grant.grantRef(), grant.ownerId(), grant.productId(),
                pin.sourceId(), pin.name(), pin.privateRepositoryId(), pin.revision(), scope(config),
                hash(grant.snapshotRef()), grant.methodDigest(), grant.plan().catalog() ? json(Map.of("skills",List.of()))
                        : json(Map.of("skills",grant.plan().skills().stream()
                        .map(StudioSkill::card).toList())), chat?"chat":"review", System.currentTimeMillis(), grant.expiresAt());
    }

    // This consumer runs only on the receiver. Never call a provider, poll Runtime
    // or require a browser to retain the worker's independently checked evidence.
    @Scheduled(fixedDelayString = "${produs.review.capture-delay-ms:3000}")
    void receive() {
        receive(Long.MAX_VALUE,32);
    }

    void receiveBeforeCleanup(long cutoff) {
        receive(cutoff, Integer.MAX_VALUE);
    }

    private void receive(long cutoff,int limit) {
        if (!config.isEnabled() || !config.isConnectedRepositories() || !config.bound()) return;
        var pending = db.queryForList("""
                select distinct h.grant_ref from review_finding_handoff h
                join review_grants g on g.grant_ref=h.grant_ref
                where g.binding_id=? and g.application_subject=? and g.expires_at<? order by h.grant_ref limit ?
                """, String.class, config.getBindingId(), config.getApplicationSubject(),cutoff,limit);
        for (String ref : pending) {
            transactions.executeWithoutResult(tx -> {
                // Another receiver may already have cleaned up this batch.
                if (db.queryForList("select grant_ref from review_grants where grant_ref=? for update",
                        String.class,ref).isEmpty()) return;
                var grant = grants.lock(ref);
                var run = db.queryForList("select review_id from product_review_runs where grant_ref=?", UUID.class, ref);
                if (!run.isEmpty() && !grant.revoked()) {
                    try {
                        capture(grant, run.getFirst());
                    } catch (ResponseStatusException invalid) {
                        db.update("update product_review_runs set result='incomplete' where grant_ref=?", ref);
                        log.warn("Repository observation not confirmed; review remains incomplete.");
                    }
                }
                db.update("delete from review_finding_handoff where grant_ref=?", ref);
            });
        }
    }

    void capture(Grant grant, UUID review) {
        if (!grant.source() || grant.jobId() == null || grant.verificationContext() != null
                || !config.matches(grant) || !grant.plan().supportedBy(grant.methodDigest())) throw denied();
        var pin = grants.connectedSource(grant);
        if (db.queryForObject("""
                select count(*) from product_review_runs where grant_ref=? and owner_id=? and product_id=?
                  and source_id=? and revision=? and selection_digest=? and snapshot_digest=? and authority_scope=?
                """,Integer.class,grant.grantRef(),grant.ownerId(),grant.productId(),pin.sourceId(),
                pin.revision(),grant.methodDigest(),hash(grant.snapshotRef()),scope(config)) != 1) throw denied();
        var plan = grant.plan();
        var adaptive = config.adaptive()?AdaptiveSteering.State.history(db,grant):null;
        var rows = db.queryForList("""
                select h.*,c.receipt,c.cli_phase,p.delivered_method,p.finding,e.payload,e.seq as event_seq
                from review_finding_handoff h
                left join review_commands c on c.grant_ref=h.grant_ref and c.command_id=h.command_id
                    and c.revision=h.step and c.pending_refs is null
                left join review_events e on e.grant_ref=h.grant_ref and e.event_id=h.event_id
                left join review_pilot_calls p on p.job_id=h.job_id and p.step=h.step
                    and p.state='received' and p.cli_phase=c.cli_phase
                where h.grant_ref=? order by h.step
                """,grant.grantRef());
        for (var row : rows) {
            int step = (int) row.get("step");
            long when = (long) row.get("created_ms");
            if (step < 2 || !(row.get("event_seq") instanceof Integer seq) || seq>grant.watermark()
                    || adaptive==null && step!=seq || !grant.jobId().equals(row.get("job_id"))
                    || when >= grant.expiresAt() || grant.deadline() == null || when >= grant.deadline()
                    || !(row.get("cli_phase") instanceof String phase) || !(adaptive==null ? plan.permits(step,phase)
                        : step<=adaptive.phases().size() && adaptive.phases().get(step-1).equals(phase))
                    || !(row.get("finding") instanceof String raw) || !hash(raw).equals(row.get("observation_digest"))
                    || !(row.get("receipt") instanceof String receipt) || !(row.get("payload") instanceof String payload))
                throw denied();
            var selection = plan.catalog() ? grants.selection(grant) : null;
            String pinId = selection == null ? plan.method(grant.methodDigest(), phase).pin() : selection.pin();
            var result = object(raw);
            var command = object(receipt);
            var event = object(payload);
            if (!pinId.equals(row.get("delivered_method")) || !phase.equals(result.get("topic"))
                    || !pin.revision().equals(result.get("revision")) || !(result.get("findings") instanceof List<?> items)
                    || items.size()>(adaptive!=null && !config.isAdaptiveDiscovery()
                            ? AdaptivePolicy.LEGACY_RESULTS : AdaptivePolicy.MAX_RESULTS)
                    || !"applied".equals(command.get("status")) || !Integer.valueOf(step).equals(command.get("jobRevision"))
                    || !row.get("command_id").equals(command.get("commandId"))
                    || !grant.grantRef().equals(event.get("reviewGrantRef")) || !grant.snapshotRef().equals(event.get("snapshotRef"))
                    || !seq.equals(event.get("sequence")) || !row.get("event_id").equals(event.get("eventId"))
                    || !(adaptive==null ? (step==plan.turns() ? "completed":"observation").equals(event.get("type"))
                            : Set.of("completed","observation").contains(event.get("type")))
                    || !(event.get("data") instanceof Map<?,?> data) || !(data.get("text") instanceof String text))
                throw denied();
            for (var message : List.of(command,event))
                if (!grant.jobId().equals(message.get("jobId")) || !grant.runId().equals(message.get("runId"))
                        || !grant.delegationId().equals(message.get("delegationId"))) throw denied();
            var observation = object(text);
            boolean discovery=adaptive!=null && config.isAdaptiveDiscovery();
            if (!discovery && !items.equals(observation.get("findings")) || !phase.equals(observation.get("topic"))
                    || !(observation.get("lastReceipt") instanceof Map<?,?> last)
                    || !"applied".equals(last.get("status")) || !Integer.valueOf(step).equals(last.get("jobRevision"))
                    || !pin.revision().equals(observation.get("revision"))) throw denied();
            List<Map<String,Object>> safe = ReviewPlan.inventory(phase) ? List.of() : items.stream().map(ProductReviewFindings::item).toList();
            if (adaptive!=null) {
                int base=plan.areas().indexOf(phase)+2;
                if (discovery) {
                    var projected=new TreeMap<>(result);
                    projected.put("remainingTopics",plan.areas().subList(base-1,plan.areas().size()));
                    projected.put("lastReceipt",Map.of("status","applied","jobRevision",step));
                    if (!object(AdaptiveTurn.projection(projected,raw)).equals(observation)
                            || text.length()>4096 || payload.getBytes(java.nio.charset.StandardCharsets.UTF_8).length
                                >config.getAdaptiveMaxEventBytes()) throw denied();
                }
                if (!Integer.valueOf(step).equals(data.get("jobRevision"))
                        || observation.containsKey("revisions")!=result.containsKey("revisions")
                        || !Objects.equals(observation.get("revisions"),result.get("revisions"))
                        || !row.get("command_id").equals(data.get("respondingToCommandId"))
                        || !grant.scope().equals(data.get("evidenceRefs"))) throw denied();
                indexRevisions(grant,review,row,base,step,result,data,safe,payload);
                if (result.containsKey("revisions")) continue; // Do not overwrite the original finding or its identity.
                step=base;
            }
            var prior = db.queryForList("""
                    select event_id,observation_digest from product_review_observations where review_id=? and step=?
                    """,review,step);
            if (!prior.isEmpty()) {
                if (!row.get("event_id").equals(prior.getFirst().get("event_id"))
                        || !hash(raw).equals(prior.getFirst().get("observation_digest"))) throw conflict();
                continue;
            }
            if (selection!=null && db.update("""
                    update product_review_runs set skills=? where review_id=? and origin='chat' and skills=?
                    """,selection.receipt(),review,json(Map.of("skills",List.of())))!=1) throw conflict();
            db.update("""
                    insert into product_review_observations(review_id,step,event_id,method_pin,observation_digest,observed_ms,findings)
                    values(?,?,?,?,?,?,?)
                    """, review,step,row.get("event_id"),pinId,hash(raw),when,json(Map.of("findings",safe)));
        }
    }

    private void indexRevisions(Grant grant, UUID review, Map<String,Object> row, int base, int step,
                                Map<String,Object> result, Map<?,?> data, List<Map<String,Object>> safe, String payload) {
        var choice=db.queryForMap("select operation,targets from review_steers where grant_ref=? and revision=?",
                grant.grantRef(),step);
        boolean follow="FOLLOW_UP".equals(choice.get("operation"));
        boolean discovery=config.isAdaptiveDiscovery();
        var details=follow ? result.get("revisions"):List.of();
        if (follow!=result.containsKey("revisions") || !(details instanceof List<?> items)
                || !(data.get("results") instanceof List<?> refs) || refs.size()!=items.size()+safe.size()
                || refs.size()>AdaptivePolicy.MAX_RESULTS
                || !(object((String)choice.get("targets")).get("resultRefs") instanceof List<?> targets)
                || targets.size()!=items.size() || targets.size()>AdaptivePolicy.MAX_RECHECKS
                || follow && !discovery && (targets.isEmpty() || !safe.isEmpty())
                || !follow && !"ADVANCE".equals(choice.get("operation"))) throw denied();
        int originalCount=0;
        if (discovery) {
            var sites=new HashSet<List<Object>>();
            if (follow) {
                var original=object(db.queryForObject("""
                        select findings from product_review_observations where review_id=? and step=?
                        """,String.class,review,base));
                // Follow-up indices follow the saved rows, not the number of distinct locations.
                originalCount=NativeFindings.addSites(sites,original,config.isFindingValidationEnabled());
            }
            NativeFindings.addSites(sites,result,config.isFindingValidationEnabled());
            int prior=db.queryForObject("""
                    select count(*) from product_review_revisions where review_id=? and revision=1 and event_seq<?
                    """,Integer.class,review,row.get("event_seq"));
            if (prior+safe.size()>AdaptivePolicy.MAX_RESULTS
                    || follow && targets.isEmpty() && prior>=AdaptivePolicy.MAX_RESULTS) throw denied();
        }
        for (int i=0;i<refs.size();i++) {
            var ref=object(json(refs.get(i)));
            if (!ref.keySet().equals(Set.of("ref","revision","summary","contraryRefs"))) throw denied();
            String key=id(ref,"ref");
            int revision=positive(ref,"revision");
            int index=i;
            String relation=null;
            List<String> contrary=List.of();
            String discovered=null;
            String summary;
            if (i<items.size()) {
                var detail=object(json(items.get(i)));
                if (!detail.keySet().equals(Set.of("ref","revision","relation","reason","path","line"))
                        || !Map.of("ref",key,"revision",1).equals(targets.get(i)) || !key.equals(detail.get("ref"))
                        || positive(detail,"revision")!=1 || revision!=2) throw denied();
                var previous=db.queryForList("""
                        select item_index from product_review_revisions
                        where review_id=? and base_step=? and result_ref=? and revision=1
                        """,Integer.class,review,base,key);
                if (previous.size()!=1) throw conflict();
                index=previous.getFirst();
                String kind=id(detail,"relation");
                if (!List.of("supports","revises","contradicts","insufficient").contains(kind)
                        || RepositoryCheckout.sensitive(text(detail,"reason",200))) throw denied();
                if ("insufficient".equals(kind)) {
                    if (!"".equals(detail.get("path")) || !Integer.valueOf(0).equals(detail.get("line"))) throw denied();
                } else {
                    NativeFindings.verificationPath(detail);
                    positive(detail,"line");
                }
                if ("contradicts".equals(kind)) contrary=List.of(AdaptiveTurn.reference(grant.jobId(),step,i));
                relation=json(detail);
                summary=kind+": "+detail.get("reason");
            } else {
                if (revision!=1 || !key.equals(AdaptiveTurn.reference(grant.jobId(),step,i))) throw denied();
                var finding=safe.get(i-items.size());
                summary=finding.get("title")+": "+finding.get("reason");
                index=originalCount+i-items.size();
                if (follow) discovered=json(finding);
            }
            if (!summary.equals(ref.get("summary")) || !contrary.equals(ref.get("contraryRefs"))) throw denied();
            var saved=db.queryForList("""
                    select event_id,event_digest from product_review_revisions
                    where review_id=? and result_ref=? and revision=?
                    """,review,key,revision);
            String digest="sha256:"+hash(payload);
            if (!saved.isEmpty()) {
                if (!saved.getFirst().get("event_id").equals(row.get("event_id"))
                        || !digest.equals(saved.getFirst().get("event_digest"))) throw conflict();
                continue;
            }
            db.update("""
                    insert into product_review_revisions(review_id,result_ref,revision,event_id,event_seq,
                        event_digest,base_step,item_index,contrary_refs,relation_detail,discovered_finding)
                        values(?,?,?,?,?,?,?,?,?,?,?)
                    """,review,key,revision,row.get("event_id"),row.get("event_seq"),digest,base,index,json(contrary),relation,discovered);
        }
    }

    private static Map<String,Object> item(Object item) {
        var fields = object(json(item));
        if (!fields.keySet().equals(Set.of("file","path","line","title","impact","reason","recommendation",
                "verify","service","priority","confidence"))) throw invalid();
        positive(fields,"line");
        positive(fields,"file");
        NativeFindings.verificationPath(fields);
        for (var name : List.of("priority","confidence"))
            if (!Set.of("high","medium","low").contains(id(fields,name))) throw invalid();
        Map.of("title",100,"impact",200,"reason",200,"recommendation",200,"verify",160,"service",80)
                .forEach((key,n) -> {
                    String value = text(fields,key,n);
                    if (value.chars().anyMatch(Character::isISOControl) || RepositoryCheckout.sensitive(value)) throw invalid();
                });
        return fields;
    }

    List<Map<String,Object>> list(User owner, UUID product, UUID review) {
        if (product == null || owner == null || owner.getRole()!=User.UserRole.PRODUCT_OWNER
                || !config.isOwnerEnabled() || !config.isConnectedRepositories() || !config.bound()) return List.of();
        var args = new ArrayList<Object>(List.of(owner.getId(),product,scope(config)));
        if (review!=null) args.add(review);
        var rows = db.queryForList("""
                select r.*,o.step,o.findings,o.method_pin,d.discovered_finding,d.item_index from product_review_runs r
                join product_profiles p on p.id=r.product_id and p.owner_id=r.owner_id
                left join product_review_observations o on o.review_id=r.review_id
                left join product_review_revisions d on d.review_id=r.review_id and d.base_step=o.step
                    and d.discovered_finding is not null
                left join review_grants g on g.grant_ref=r.grant_ref
                where r.owner_id=? and r.product_id=? and r.authority_scope=? and (g.revoked is null or not g.revoked)
                """ + (review==null ? "" : " and r.review_id=?") + " order by r.started_ms desc,r.review_id,o.step,d.item_index",
                args.toArray());
        Map<UUID,List<Map<String,Object>>> runs = new LinkedHashMap<>();
        for (var row : rows) runs.computeIfAbsent((UUID)row.get("review_id"), k -> new ArrayList<>()).add(row);
        List<Map<String,Object>> results = new ArrayList<>();
        for (var run : runs.values()) {
            var header = run.getFirst();
            try {
                var current = ConnectedRepositories.require(db,owner.getId(),product,(UUID) header.get("source_id"));
                if (!current.name().equals(header.get("repository"))
                        || !Objects.equals(current.privateRepositoryId(), header.get("private_id"))) continue;
                current.access(config,owner.getId(),product);
            } catch (ResponseStatusException unavailable) { continue; }
            var methods = object((String)header.get("skills"));
            var skills = (List<?>) methods.get("skills");
            List<Object> turns = new ArrayList<>();
            turns.add(Map.of("topic","OVERVIEW","focus",List.of(),"findings",List.of()));
            for (int i=0;i<run.size();) {
                var turn=run.get(i);
                if (turn.get("step") == null) break;
                int step = (int)turn.get("step");
                if (step != turns.size()+1 || step > skills.size()+1) break;
                var topic = ((Map<?,?>)skills.get(step-2)).get("area");
                var findings = new ArrayList<Object>((List<?>)object((String)turn.get("findings")).get("findings"));
                while (i<run.size() && turn.get("step").equals(run.get(i).get("step"))) {
                    var row=run.get(i++);
                    if (row.get("discovered_finding") instanceof String raw) {
                        if (!Integer.valueOf(findings.size()).equals(row.get("item_index"))) throw conflict();
                        findings.add(object(raw));
                    }
                }
                turns.add(Map.of("topic",topic,"revision",header.get("revision"),"focus",List.of(),
                        "findings",findings,"identities",findings.stream().map(f -> identity(turn,f)).toList()));
            }
            String state = (String)header.get("result");
            if ("complete".equals(state) && (skills.isEmpty() || turns.size()!=skills.size()+1)) state="pending";
            if ("pending".equals(state) && (long)header.get("expires_ms")<=System.currentTimeMillis()) state="incomplete";
            var saved = new LinkedHashMap<String,Object>(Map.of(
                    "ref",header.get("review_id"),"productId",product,"origin",header.get("origin"),
                    "result",state,"skills",skills,
                    "sourceUpdates",turns,"startedAt",header.get("started_ms"),
                    "source",new ReviewSource("GITHUB",(String)header.get("repository"),
                        (String)header.get("revision"),List.of(),null)));
            if (methods.containsKey("selectedSkills")) saved.put("selectedSkills",methods.get("selectedSkills"));
            results.add(saved);
        }
        return results;
    }

    // Only the run and the file's transient position may vary across repeat reviews.
    static String identity(Map<String,Object> row, Object finding) {
        var evidence = new TreeMap<>(object(json(finding)));
        evidence.remove("file");
        return hash(json(List.of("product-finding-v1",row.get("authority_scope"),row.get("owner_id"),
                row.get("product_id"),row.get("repository"),Objects.toString(row.get("private_id"),"public"),
                row.get("revision"),row.get("method_pin"),evidence)));
    }
}
