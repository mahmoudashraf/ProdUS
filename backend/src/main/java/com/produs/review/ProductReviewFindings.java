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

    static void register(JdbcTemplate db, ReviewProperties config, Grant grant, ReviewRepository pin) {
        if (grant.methodDigest() == null || grant.plan().skills().isEmpty()) throw invalid();
        db.update("""
                insert into product_review_runs(review_id,grant_ref,owner_id,product_id,source_id,repository,
                    private_id,revision,authority_scope,snapshot_digest,selection_digest,skills,origin,result,started_ms,expires_ms)
                values(?,?,?,?,?,?,?,?,?,?,?,?,'review','pending',?,?)
                """, UUID.fromString(grant.grantRef()), grant.grantRef(), grant.ownerId(), grant.productId(),
                pin.sourceId(), pin.name(), pin.privateRepositoryId(), pin.revision(), scope(config),
                hash(grant.snapshotRef()), grant.methodDigest(), json(Map.of("skills",grant.plan().skills().stream()
                        .map(StudioSkill::card).toList())), System.currentTimeMillis(), grant.expiresAt());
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

    private void capture(Grant grant, UUID review) {
        if (!grant.source() || grant.jobId() == null || grant.verificationContext() != null
                || !config.matches(grant) || !grant.plan().supportedBy(grant.methodDigest())) throw denied();
        var pin = grants.connectedSource(grant);
        if (db.queryForObject("""
                select count(*) from product_review_runs where grant_ref=? and owner_id=? and product_id=?
                  and source_id=? and revision=? and selection_digest=? and snapshot_digest=? and authority_scope=?
                """,Integer.class,grant.grantRef(),grant.ownerId(),grant.productId(),pin.sourceId(),
                pin.revision(),grant.methodDigest(),hash(grant.snapshotRef()),scope(config)) != 1) throw denied();
        var plan = grant.plan();
        var rows = db.queryForList("""
                select h.*,c.receipt,c.cli_phase,p.delivered_method,p.finding,e.payload
                from review_finding_handoff h
                left join review_commands c on c.grant_ref=h.grant_ref and c.command_id=h.command_id
                    and c.revision=h.step and c.pending_refs is null
                left join review_events e on e.grant_ref=h.grant_ref and e.seq=h.step and e.event_id=h.event_id
                left join review_pilot_calls p on p.job_id=h.job_id and p.step=h.step
                    and p.state='received' and p.cli_phase=c.cli_phase
                where h.grant_ref=? order by h.step
                """,grant.grantRef());
        for (var row : rows) {
            int step = (int) row.get("step");
            long when = (long) row.get("created_ms");
            if (step < 2 || step > grant.watermark() || !grant.jobId().equals(row.get("job_id"))
                    || when >= grant.expiresAt() || grant.deadline() == null || when >= grant.deadline()
                    || !(row.get("cli_phase") instanceof String phase) || !plan.permits(step, phase)
                    || !(row.get("finding") instanceof String raw) || !hash(raw).equals(row.get("observation_digest"))
                    || !(row.get("receipt") instanceof String receipt) || !(row.get("payload") instanceof String payload))
                throw denied();
            String pinId = plan.method(grant.methodDigest(), phase).pin();
            var result = object(raw);
            var command = object(receipt);
            var event = object(payload);
            if (!pinId.equals(row.get("delivered_method")) || !phase.equals(result.get("topic"))
                    || !pin.revision().equals(result.get("revision")) || !(result.get("findings") instanceof List<?> items)
                    || items.size()>2
                    || !"applied".equals(command.get("status")) || !Integer.valueOf(step).equals(command.get("jobRevision"))
                    || !row.get("command_id").equals(command.get("commandId"))
                    || !grant.grantRef().equals(event.get("reviewGrantRef")) || !grant.snapshotRef().equals(event.get("snapshotRef"))
                    || !Integer.valueOf(step).equals(event.get("sequence")) || !row.get("event_id").equals(event.get("eventId"))
                    || !(step == plan.turns() ? "completed" : "observation").equals(event.get("type"))
                    || !(event.get("data") instanceof Map<?,?> data) || !(data.get("text") instanceof String text))
                throw denied();
            for (var message : List.of(command,event))
                if (!grant.jobId().equals(message.get("jobId")) || !grant.runId().equals(message.get("runId"))
                        || !grant.delegationId().equals(message.get("delegationId"))) throw denied();
            var observation = object(text);
            if (!items.equals(observation.get("findings")) || !phase.equals(observation.get("topic"))
                    || !(observation.get("lastReceipt") instanceof Map<?,?> last)
                    || !"applied".equals(last.get("status")) || !Integer.valueOf(step).equals(last.get("jobRevision"))
                    || !pin.revision().equals(observation.get("revision"))) throw denied();
            var safe = ReviewPlan.inventory(phase) ? List.of() : items.stream().map(ProductReviewFindings::item).toList();
            var prior = db.queryForList("""
                    select event_id,observation_digest from product_review_observations where review_id=? and step=?
                    """,review,step);
            if (!prior.isEmpty()) {
                if (!row.get("event_id").equals(prior.getFirst().get("event_id"))
                        || !hash(raw).equals(prior.getFirst().get("observation_digest"))) throw conflict();
                continue;
            }
            db.update("""
                    insert into product_review_observations(review_id,step,event_id,method_pin,observation_digest,observed_ms,findings)
                    values(?,?,?,?,?,?,?)
                    """, review,step,row.get("event_id"),pinId,hash(raw),when,json(Map.of("findings",safe)));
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
                select r.*,o.step,o.findings,o.method_pin from product_review_runs r
                join product_profiles p on p.id=r.product_id and p.owner_id=r.owner_id
                left join product_review_observations o on o.review_id=r.review_id
                left join review_grants g on g.grant_ref=r.grant_ref
                where r.owner_id=? and r.product_id=? and r.authority_scope=? and (g.revoked is null or not g.revoked)
                """ + (review==null ? "" : " and r.review_id=?") + " order by r.started_ms desc,r.review_id,o.step",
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
            var skills = (List<?>) object((String)header.get("skills")).get("skills");
            List<Object> turns = new ArrayList<>();
            turns.add(Map.of("topic","OVERVIEW","focus",List.of(),"findings",List.of()));
            for (var turn : run) {
                if (turn.get("step") == null) break;
                int step = (int)turn.get("step");
                if (step != turns.size()+1 || step > skills.size()+1) break;
                var topic = ((Map<?,?>)skills.get(step-2)).get("area");
                var findings = (List<?>)object((String)turn.get("findings")).get("findings");
                turns.add(Map.of("topic",topic,"revision",header.get("revision"),"focus",List.of(),
                        "findings",findings,"identities",findings.stream().map(f -> identity(turn,f)).toList()));
            }
            String state = (String)header.get("result");
            if ("complete".equals(state) && turns.size()!=skills.size()+1) state="pending";
            if ("pending".equals(state) && (long)header.get("expires_ms")<=System.currentTimeMillis()) state="incomplete";
            results.add(Map.of("ref",header.get("review_id"),"productId",product,"origin",header.get("origin"),
                    "result",state,"skills",skills,"sourceUpdates",turns,"startedAt",header.get("started_ms"),
                    "source",new ReviewSource("GITHUB",(String)header.get("repository"),
                        (String)header.get("revision"),List.of(),null)));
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
