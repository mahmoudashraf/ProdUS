package com.produs.review;

import com.produs.review.OwnerReviewStore.Choice;
import com.produs.review.OwnerReviewStore.Recent;
import com.produs.review.ReviewGrants.Grant;
import com.produs.review.ReviewProperties.Mode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

import static com.produs.review.ReviewJson.*;

/** Local owner reports only. An archive never supplies a grant for execution or replay. */
@Component
@RequiredArgsConstructor
@Slf4j
class ReviewArchive {
    private final JdbcTemplate db;
    private final NamedParameterJdbcTemplate named;
    private final ReviewProperties config;
    private final ReviewGrants grants;
    private final ConnectedRepositories connections;

    List<Recent> recent(UUID owner, UUID product, String target, String previousArchiveTarget, String nativeArchiveTarget,
                        String fixedArchiveTarget, List<Choice> choices, ReviewSource source) {
        long now = System.currentTimeMillis();
        Map<UUID, UUID> scans = new HashMap<>();
        for (var choice : choices) scans.put(choice.evidenceId(), choice.scanId());
        Set<UUID> repositories = new HashSet<>();
        if (config.isConnectedRepositories()) {
            for (var pin : connections.list(owner, product).repositories()) {
                repositories.add(new ReviewRepository(pin.id(), pin.provider(), pin.name(), pin.branch(), pin.revision(),
                        pin.privateRepositoryId())
                        .source().repositoryId());
            }
        }
        return db.query("""
                select grant_ref,scan_id,expires_at,
                    case when expires_at>? and review_mode='EVIDENCE' and outcome in ('completed','failed')
                        and exists (select 1 from review_pilot_calls c where c.job_id=g.job_id
                            and step=1 and state='received' and finding is not null)
                        and not exists (select 1 from review_pilot_calls c where c.job_id=g.job_id
                            and step=2 and state='received' and finding is not null)
                    then 'partial' else outcome end,
                    evidence_ids,run_id,review_mode,review_areas from review_grants g
                where owner_id=? and product_id=? and not revoked
                    and (owner_target=? or (expires_at<=? and owner_target in (?,?,?)))
                    and binding_id=? and application_subject=?
                    and (expires_at>? or (outcome='completed' and job_state='completed'
                        and exists (select 1 from review_outputs o where o.grant_ref=g.grant_ref
                            and o.status='completed' and o.proposal_id is null)))
                order by expires_at desc, grant_ref
                """, (rs, i) -> {
            UUID scan = rs.getObject(2, UUID.class);
            long expires = rs.getLong(3);
            boolean archived = expires <= now;
            var ids = ids(rs.getString(5));
            Mode mode = Mode.valueOf(rs.getString(7));
            if (archived) {
                if (!config.supports(mode) || ids.isEmpty()) return null;
                if (mode == Mode.SOURCE) {
                    if (config.isConnectedRepositories()) {
                        if (scan != null || ids.size() != 1 || !repositories.contains(ids.getFirst())) return null;
                    } else if (!Objects.equals(scan, config.getSourceScanId()) || !matches(source, ids)) return null;
                } else if (scan == null || !ids.stream().allMatch(id -> scan.equals(scans.get(id)))) return null;
            }
            return new Recent(rs.getString(1), scan, expires, rs.getString(4), ids.size(),
                    archived || rs.getString(6) != null, mode.name(), archived,
                    mode == Mode.SOURCE ? ReviewPlan.stored(rs.getString(8)).areas() : null);
        }, now, owner, product, target, now, previousArchiveTarget, nativeArchiveTarget, fixedArchiveTarget,
                config.getBindingId(), config.getApplicationSubject(), now)
                .stream().filter(Objects::nonNull).toList();
    }

    private static List<UUID> ids(String stored) {
        return refs(stored).stream().map(UUID::fromString).toList();
    }

    private static boolean matches(ReviewSource source, List<UUID> ids) {
        if (source == null) return false;
        if (source.repositoryId() != null) return ids.equals(List.of(source.repositoryId()));
        return source.files().stream().map(ReviewSource.Entry::id).toList().containsAll(ids);
    }

    // The store has locked the grant and checked the signed-in owner, binding and target.
    Map<String, Object> report(Grant grant) {
        if (grant.revoked() || !"completed".equals(grant.outcome()) || !"completed".equals(grant.jobState())
                || !config.supports(grant.mode())) throw denied();
        List<UUID> ids = ids(grant.evidenceIds());
        if (ids.isEmpty()) throw denied();
        var view = new LinkedHashMap<String, Object>();
        if (grant.source()) {
            var source = config.isConnectedRepositories() ? grants.connectedSource(grant).source()
                    : grants.authorizedSource(grant.ownerId(), grant.productId(), grant.scanId());
            if (!matches(source, ids)) throw denied();
            view.put("source", source);
            view.put("reviewAreas", grant.plan().areas());
            view.put("skills", grant.plan().skills().stream().map(StudioSkill::card).toList());
        } else {
            requireEvidence(grant, ids);
        }
        var mapping = new LinkedHashMap<String, UUID>();
        for (var id : ids) mapping.put("e-" + hash(grant.grantRef() + ":" + id).substring(0, 32), id);
        var timeline = ReviewArchiveTimeline.read(db, grant.grantRef());
        evidence(timeline.getLast().get("coverage"), List.copyOf(mapping.keySet()));
        view.put("ref", grant.grantRef());
        view.put("scanId", grant.scanId());
        view.put("productId", grant.productId());
        view.put("expiresAt", grant.expiresAt());
        view.put("jobState", grant.jobState());
        view.put("started", true);
        view.put("deadline", null);
        view.put("outcome", grant.outcome());
        view.put("archived", true);
        if (grant.verificationContext() != null) view.put("verificationReview", true);
        view.put("evidenceIds", ids);
        view.put("evidence", mapping);
        view.put("timeline", timeline);
        methods(db, grant, view);
        return view;
    }

    private void requireEvidence(Grant grant, List<UUID> ids) {
        if (config.synthetic() && (!config.getSyntheticScanId().equals(grant.scanId())
                || !config.getSyntheticEvidenceIds().containsAll(ids))) throw denied();
        int eligible = named.queryForObject("select count(*) " + ReviewGrants.ELIGIBLE
                + " and r.id=:scan and e.id in (:ids)" + (config.synthetic() ? " and e.redaction_status='REDACTED'" : ""),
                Map.of("owner", grant.ownerId(), "product", grant.productId(), "scan", grant.scanId(), "ids", ids),
                Integer.class);
        if (eligible != ids.size()) throw denied();
    }

    // Called at the normal retention cutoff, after clearing pilot findings. Keep the expired
    // ownership row for withdrawal and request deduplication. A null run_id marks compaction.
    static void purge(JdbcTemplate db, TransactionTemplate transactions, String binding, long cutoff) {
        db.update("""
                delete from review_finding_handoff where grant_ref in
                (select grant_ref from review_grants where binding_id=? and expires_at<?)
                """,binding,cutoff);
        db.update("""
                delete from review_grants where binding_id=? and expires_at<?
                    and (revoked or owner_target is null or outcome is null
                        or outcome<>'completed' or job_state<>'completed')
                """, binding, cutoff);
        transactions.executeWithoutResult(tx -> {
            var refs = db.queryForList("""
                    select grant_ref from review_grants where binding_id=? and expires_at<?
                        and not revoked and owner_target is not null and run_id is not null
                        and outcome='completed' and job_state='completed'
                    order by expires_at limit 16 for update skip locked
                    """, String.class, binding, cutoff);
            for (String ref : refs) compact(db, ref);
        });
    }

    static void methods(JdbcTemplate db, Grant grant, Map<String,Object> view) {
        if (grant.methodDigest()==null) return;
        String saved = db.queryForObject("select archived_methods from review_grants where grant_ref=?",String.class,grant.grantRef());
        if (grant.skillSnapshot() != null && grant.methodDigest().equals(hash(grant.skillSnapshot())))
            view.put("selectionDigest", grant.methodDigest());
        view.put("deliveredMethods",saved==null ? delivered(db,grant.grantRef()) : refs(saved));
    }

    private static List<String> delivered(JdbcTemplate db,String ref) {
        return db.queryForList("""
                select c.delivered_method from review_grants g join review_pilot_calls c on g.job_id=c.job_id
                where g.grant_ref=? and c.state='received' and c.delivered_method is not null order by c.step
                """,String.class,ref);
    }

    private static void compact(JdbcTemplate db, String ref) {
        List<Map<String, Object>> timeline;
        try {
            timeline = ReviewArchiveTimeline.read(db, ref);
        } catch (ResponseStatusException incomplete) {
            log.warn("Skipped review archive compaction: could not resolve the saved final. Original retained.");
            return;
        }
        db.update("update review_grants set archived_methods=? where grant_ref=? and method_digest is not null",json(delivered(db,ref)),ref);
        db.update("delete from review_events where grant_ref=?", ref);
        db.update("delete from review_commands where grant_ref=?", ref);
        db.update("delete from review_outputs where grant_ref=?", ref);
        List<Object[]> rows = new ArrayList<>();
        for (var entry : timeline) {
            int ordinal = rows.size() + 1;
            rows.add(new Object[]{ref, "report-" + ordinal, ordinal, entry.get("proposalId"),
                    entry.get("revision"), entry.get("status"), json(entry)});
        }
        db.batchUpdate("""
                insert into review_outputs(grant_ref,cursor_id,ordinal,proposal_id,revision,status,payload)
                values(?,?,?,?,?,?,?)
                """, rows);
        db.update("""
                update review_grants set run_id=null,delegation_id=null,job_id=null,deadline=null,cli_thread=null,
                    revision=0,watermark=0,scope_refs=null,next_step=null,snapshot_ref='archived',
                    verification_context=case when verification_context is not null then '{}' end where grant_ref=?
                """, ref);
    }
}
