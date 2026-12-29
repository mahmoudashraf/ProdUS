package com.produs.review;

import com.produs.entity.User;
import com.produs.scanner.NormalizedFinding;
import com.produs.scanner.ScannerEvidenceItem;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;
import com.produs.review.ReviewProperties.Mode;

@Service
@RequiredArgsConstructor
class ReviewGrants {
    private final JdbcTemplate db;
    private final NamedParameterJdbcTemplate named;
    private final ReviewProperties config;

    record Grant(String grantRef, String bindingId, String applicationSubject, UUID ownerId, UUID productId,
                 UUID scanId, String evidenceIds, String snapshotRef, long expiresAt, boolean revoked,
                 String runId, String delegationId, String jobId, Long deadline, String jobState, int revision,
                 String scopeRefs, int watermark, String outcome, String reviewMode, int evidenceReservedMicros,
                 String reviewAreas, String methodDigest, Integer sourceBudgetMicros, String verificationContext,
                 String skillSnapshot, String specialistId, String specialistReleaseId, Long bindingRevision,
                 String trackingSession) {
        ReviewPlan plan() {
            return ReviewPlan.restore(reviewAreas, skillSnapshot);
        }

        Mode mode() {
            return Mode.valueOf(reviewMode);
        }

        boolean source() {
            return mode() == Mode.SOURCE;
        }

        boolean ownerEvidence() {
            return mode() == Mode.EVIDENCE;
        }

        boolean securityGuidance() {
            return ownerEvidence() && snapshotRef.startsWith("ai-fix-");
        }

        List<String> scope() {
            return scopeRefs == null ? List.of() : refs(scopeRefs);
        }

        boolean active() {
            return "running".equals(jobState) && outcome == null;
        }
    }

    record Fact(UUID id, UUID tool, UUID finding, ScannerEvidenceItem.EvidenceType type,
                ScannerEvidenceItem.ConfidenceLevel confidence, NormalizedFinding.FindingSeverity severity,
                int normalizedCount, String redaction, String updatedAt,
                @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
                NormalizedFinding.FindingStatus state,
                @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
                Long fileBytes,
                @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
                SecurityDetail.Category securityCategory) {}
    record Snapshot(String ref, Map<String, Fact> facts, Map<String, UUID> ids) {}
    record Approval(UUID productId, UUID scanId, List<UUID> evidenceIds, boolean approveReadOnlyReview) {}

    void requireAdmission(Mode mode, ReviewPlan plan) {
        requireAdmission(mode, plan, false);
    }

    void requireAdmission(Mode mode, ReviewPlan plan, boolean tracking) {
        if (!config.ready() || !config.isStartsEnabled()) throw denied();
        if (!available(mode, plan, tracking)) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Review worker or delivery unavailable");
    }

    boolean checkCommand(Grant grant, long deadline) {
        boolean chat = checkChatOpen(grant.grantRef());
        if (grant.trackingSession()!=null) {
            if (!chat) throw denied();
            ReviewTracking.find(db, config, grant.trackingSession()).requireActive(deadline);
        }
        return chat;
    }

    boolean available() {
        return available(config.workerMode());
    }

    boolean available(Mode mode) {
        return available(mode, ReviewPlan.LEGACY);
    }

    boolean available(Mode mode, ReviewPlan plan) {
        return available(mode, plan, false);
    }

    private boolean available(Mode mode, ReviewPlan plan, boolean tracking) {
        if (!config.bound() || !config.supports(mode)) return false;
        if (config.adaptive() && (mode!=Mode.SOURCE || !plan.ordered() || plan.includesInventory()
                || !AdaptivePolicy.fits(config,plan.areas().size()))) return false;
        if (mode == Mode.SOURCE && config.isConnectedRepositories()) {
            if (!plan.ordered() || (plan.catalog() ? !plan.matchesChat(config) : plan.skills().size() != plan.areas().size())
                    || !StudioCatalog.ready(db, config)) return false;
        } else if (plan.ordered() && (mode != Mode.SOURCE || !config.repositoryReview()
                || !plan.supportedBy(null))) return false;
        if (tracking) return config.isTrackOnlyChat() && config.adaptive() && mode == Mode.SOURCE
                && config.isDeliveryEnabled() && config.pilotConfigured() && plan.areas().size() == 1;
        if (config.pilot()) return availableMicros(mode) >= config.admissionReservation(mode, plan);
        return config.isStartsEnabled() && config.isDeliveryEnabled() && db.queryForObject("""
                select count(*) from review_workers where binding_id=? and application_subject=?
                and authority_hash=? and last_seen>?
                """, Integer.class, config.getBindingId(), config.getApplicationSubject(), config.authority(),
                System.currentTimeMillis() - 30_000) == 1;
    }

    int availableMicros(Mode mode) {
        if (config.adaptive() && mode!=Mode.SOURCE) return 0;
        if (!config.supports(mode) || !config.pilotConfigured() || !config.isStartsEnabled()
                || !config.isDeliveryEnabled()) return 0;
        String heartbeat = mode == Mode.SOURCE ? "source_scope_hash=? and source_last_seen>?" : "scope_hash=? and last_seen>?";
        return db.queryForObject("""
                select coalesce(max(ceiling_micros-reserved_micros),0) from review_pilot_budget
                where singleton=1 and pilot_id=? and binding_id=? and
                """ + heartbeat, Integer.class, config.getPilotId(), config.getBindingId(),
                config.admissionScope(mode), System.currentTimeMillis() - 30_000);
    }

    @Transactional
    public Map<String, Object> issue(User user, Approval approval) {
        return issue(user, approval, false, null, false, false);
    }

    @Transactional
    public Map<String, Object> issue(User user, Approval approval, boolean approveSyntheticReview, String sourceRevision,
                                     boolean approveOwnerEvidence, boolean securityGuidance) {
        return issue(user, approval, approveSyntheticReview, sourceRevision, approveOwnerEvidence, securityGuidance, ReviewPlan.LEGACY);
    }

    Map<String, Object> issue(User user, Approval approval, boolean approveSyntheticReview, String sourceRevision,
                              boolean approveOwnerEvidence, boolean securityGuidance, ReviewPlan plan) {
        return issue(user, approval, approveSyntheticReview, sourceRevision, approveOwnerEvidence, securityGuidance, plan, null, null);
    }

    Map<String, Object> issue(User user, Approval approval, boolean approveSyntheticReview, String sourceRevision,
                              boolean approveOwnerEvidence, boolean securityGuidance, ReviewPlan plan, String verification,
                              ReviewTracking tracking) {
        Mode mode = config.approvalMode(approveOwnerEvidence, approveSyntheticReview, sourceRevision);
        boolean connected = mode == Mode.SOURCE && config.isConnectedRepositories();
        String method = plan.selectionDigest();
        if (connected != (method != null) || plan.ordered() && (mode != Mode.SOURCE
                || !config.repositoryReview() || !plan.supportedBy(method))) throw denied();
        if (securityGuidance && mode != Mode.EVIDENCE) throw denied();
        if (user == null || !approval.approveReadOnlyReview()) throw denied();
        requireAdmission(mode, plan, tracking != null);
        List<UUID> ids = approval.evidenceIds();
        if (approval.productId() == null || (approval.scanId() == null && mode != Mode.SOURCE) || ids == null || ids.isEmpty()
                || ids.size() > MAX_REFS || ids.stream().anyMatch(java.util.Objects::isNull)
                || ids.stream().distinct().count() != ids.size()) throw invalid();
        if (config.isConnectedRepositories() && mode == Mode.SOURCE
                && !connectedSource(user.getId(), approval.productId(), approval.scanId(), ids).revision().equals(sourceRevision))
            throw denied();
        String ref = UUID.randomUUID().toString();
        long expires = System.currentTimeMillis() + 3_600_000;
        Snapshot snapshot = resolve(ref, expires, user.getId(), approval.productId(), approval.scanId(), ids,
                mode, securityGuidance, plan, method, verification, tracking);
        db.update("""
                insert into review_grants(grant_ref,binding_id,application_subject,owner_id,product_id,scan_id,
                evidence_ids,snapshot_ref,expires_at,review_mode,review_areas,method_digest,source_budget_micros,
                verification_context,skill_snapshot,specialist_id,specialist_release_id,binding_revision,tracking_session)
                values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """, ref, config.getBindingId(), config.getApplicationSubject(), user.getId(), approval.productId(),
                approval.scanId(), json(ids), snapshot.ref(), expires, mode.name(), plan.encoded(), method,
                mode == Mode.SOURCE ? (tracking == null ? config.admissionReservation(mode, plan) : 0) : null,
                verification, plan.snapshot(), config.getSpecialistId(), config.getReleaseId(), config.getBindingRevision(),
                tracking == null ? null : tracking.sessionDigest());
        return Map.of("reviewGrantRef", ref, "snapshotRef", snapshot.ref(), "evidenceScope", snapshot.ids().keySet(),
                "expiresAt", expires, "specialistId", config.getSpecialistId());
    }

    Grant lock(String ref) {
        if (!config.bound()) throw denied();
        return db.query("""
                select * from review_grants where grant_ref=? and binding_id=? and application_subject=? for update
                """, DataClassRowMapper.newInstance(Grant.class), ref, config.getBindingId(), config.getApplicationSubject())
                .stream().findFirst().orElseThrow(ReviewJson::denied);
    }

    record Authorized(Grant grant, List<String> scope) {}

    record ManagerTurn(String commandId, String phase, String instruction) {}

    // A stale/rejected command can share the revision. Only a unique accepted receipt
    // for this exact job may supply input to the worker, including on a resumed turn.
    Optional<ManagerTurn> managerTurn(Grant grant, int step) {
        if (!grant.source() && !grant.ownerEvidence() || step < 1 || step > grant.revision()) return Optional.empty();
        var rows = db.query("""
                select command_id,receipt,cli_phase,manager_instruction from review_commands
                where grant_ref=? and revision=? and manager_instruction is not null
                """, (rs, i) -> {
            var receipt = object(rs.getString(2));
            String command = rs.getString(1);
            String instruction = rs.getString(4);
            if (!(step == 1 ? "accepted" : "applied").equals(receipt.get("status"))
                    || !command.equals(receipt.get("commandId")) || !grant.runId().equals(receipt.get("runId"))
                    || !grant.delegationId().equals(receipt.get("delegationId"))
                    || !grant.jobId().equals(receipt.get("jobId")) || !Integer.valueOf(step).equals(receipt.get("jobRevision"))
                    || instruction.isBlank() || instruction.length() > 2048) return null;
            return new ManagerTurn(command, rs.getString(3), instruction);
        }, grant.grantRef(), step);
        return rows.size() == 1 ? Optional.ofNullable(rows.getFirst()) : Optional.empty();
    }

    record EvidenceProgress(int prioritized, int detailed, boolean idle, boolean fullInventory) {
        boolean canSteer() { return fullInventory && detailed == 0 && idle; }
        boolean complete() { return fullInventory && detailed == 1 && idle; }
    }

    // A receipt is not a result. Count only persisted observations mirrored by received calls.
    EvidenceProgress evidenceProgress(Grant grant) {
        if (!grant.ownerEvidence() || grant.jobId() == null) return new EvidenceProgress(0, 0, false, false);
        boolean idle = db.queryForObject("""
                select not exists(select 1 from review_commands where grant_ref=? and pending_refs is not null)
                    and not exists(select 1 from review_pilot_calls where job_id=? and state='reserved')
                """, Boolean.class, grant.grantRef(), grant.jobId());
        var scope = grant.scope();
        int prioritized = 0;
        var detailed = new HashSet<String>();
        for (var payload : db.queryForList("""
                select e.payload from review_events e join review_pilot_calls c on c.job_id=? and c.step=e.seq
                where e.grant_ref=? and c.state='received' and c.finding is not null order by e.seq
                """, String.class, grant.jobId(), grant.grantRef())) {
            var event = object(payload);
            if (!"observation".equals(event.get("type")) || !(event.get("data") instanceof Map<?,?> data)) continue;
            var seen = evidence(data.get("evidenceRefs"), scope);
            if (Integer.valueOf(1).equals(event.get("sequence"))) prioritized = seen.size();
            else detailed.addAll(seen);
        }
        return new EvidenceProgress(prioritized, detailed.size(), idle, prioritized > 0 && prioritized == scope.size());
    }

    boolean evidenceComplete(Grant grant) {
        return grant.revision() == 2 && grant.watermark() >= 2 && evidenceProgress(grant).complete();
    }

    boolean sourceComplete(Grant grant) {
        if (config.adaptive()) {
            if (!"completed".equals(grant.jobState()) || !sourceCallsComplete(grant)) return false;
            var terminal=db.queryForList("select payload from review_events where grant_ref=? order by seq",
                    String.class,grant.grantRef());
            if (terminal.isEmpty() || terminal.size()!=grant.watermark()) return false;
            for (int i=0;i<terminal.size();i++) {
                var event=object(terminal.get(i));
                if (!Integer.valueOf(i+1).equals(event.get("sequence"))
                        || !grant.jobId().equals(event.get("jobId"))
                        || !(i+1==terminal.size()?"completed":"observation").equals(event.get("type"))) return false;
            }
            return true;
        }
        int turns = grant.plan().turns();
        // File exports append a separate completion event. Repository jobs do not.
        return (grant.watermark() == turns || !config.repositoryReview() && grant.watermark() == turns + 1)
                && sourceCallsComplete(grant);
    }

    // The last repository result is the terminal event itself. Check every paid turn
    // and its method receipt before appending it, then check the watermark on readback.
    boolean sourceCallsComplete(Grant grant) {
        var plan = grant.plan();
        if (config.adaptive()) {
            var state=AdaptiveSteering.State.history(db,grant);
            return state.advanced()==plan.areas().size()
                    && grant.revision()==state.phases().size()+(state.finished()?1:0)
                    && confirmedCalls(grant,state.phases());
        }
        if (grant.jobId() == null || grant.revision() != plan.turns()) return false;
        return confirmedCalls(grant,null);
    }

    boolean confirmedCalls(Grant grant, List<String> expected) {
        var plan = grant.plan();
        String selected = plan.catalog() && grant.revision()>=2 ? selection(grant).pin() : null;
        var phases = db.query("""
                select step,cli_phase,state,finding,delivered_method from review_pilot_calls where job_id=? order by step
                """, (rs, i) -> {
            String phase = rs.getString(2);
            if (rs.getInt(1) != i + 1 || !(expected==null ? plan.permits(i + 1, phase)
                    : i<expected.size() && expected.get(i).equals(phase)) || !"received".equals(rs.getString(3))
                    || rs.getString(4) == null || !phase.equals(object(rs.getString(4)).get("topic"))) return null;
            if (plan.catalog() && i>0) return selected!=null && selected.equals(rs.getString(5)) ? phase : null;
            var method = plan.method(grant.methodDigest(), phase);
            return java.util.Objects.equals(method == null ? null : method.pin(), rs.getString(5)) ? phase : null;
        }, grant.jobId());
        return expected!=null ? phases.equals(expected) :
                phases.size() == plan.turns() && !phases.contains(null) && new HashSet<>(phases).size() == phases.size();
    }

    ChatSkills.Selection selection(Grant grant) {
        var advance = managerTurn(grant,2).orElseThrow(ReviewJson::denied);
        if (!ChatSkills.TOPIC.equals(advance.phase())) throw denied();
        return ChatSkills.select(grant.plan(),advance.instruction());
    }

    Authorized authorized(Map<String, Object> payload) {
        if (!config.ready()) throw denied();
        Grant grant = lock(id(payload, "reviewGrantRef"));
        if (!grant.snapshotRef().equals(payload.get("snapshotRef"))) throw denied();
        requireCurrentMethod(grant);
        var snapshot = verify(grant);
        return new Authorized(grant, grant.scopeRefs() == null ? List.copyOf(snapshot.ids().keySet()) : grant.scope());
    }

    void requireCurrentMethod(Grant grant) {
        if (config.adaptive() && (!grant.source() || grant.verificationContext()!=null
                || grant.plan().includesInventory() || !AdaptivePolicy.fits(config,grant.plan().areas().size()))) throw denied();
        if (!grant.source()) {
            if (grant.methodDigest() != null || grant.skillSnapshot() != null || grant.reviewAreas() != null
                    || grant.verificationContext() != null || grant.sourceBudgetMicros() != null) throw denied();
            return;
        }
        var plan = grant.plan();
        if (plan.catalog() && !plan.matchesChat(config)) throw denied();
        if (config.isConnectedRepositories() && (!config.studioEnabled() || plan.skills().isEmpty()
                || grant.sourceBudgetMicros() == null)) throw denied();
        int reservation = grant.trackingSession() == null ? config.admissionReservation(grant.mode(), plan) : 0;
        if (!plan.supportedBy(grant.methodDigest()) || grant.sourceBudgetMicros() != null
                && grant.sourceBudgetMicros() != reservation) throw denied();
    }

    Snapshot verify(Grant grant) {
        if (!config.matches(grant) || grant.revoked() || grant.expiresAt() <= System.currentTimeMillis()
                || config.pilot() != grant.snapshotRef().startsWith("ai-")) throw denied();
        Snapshot snapshot = resolve(grant.grantRef(), grant.expiresAt(), grant.ownerId(), grant.productId(), grant.scanId(),
                refs(grant.evidenceIds()).stream().map(UUID::fromString).toList(), grant.mode(), grant.securityGuidance(),
                grant.plan(), grant.methodDigest(), grant.verificationContext(), grant.trackingSession()==null ? null
                        : ReviewTracking.find(db, config, grant.trackingSession()));
        if (!grant.snapshotRef().equals(snapshot.ref())) throw denied();
        if ((grant.jobId() == null) != (grant.scopeRefs() == null)) throw denied();
        if (grant.jobId() != null) {
            var approved = List.copyOf(snapshot.ids().keySet());
            if (grant.source() || grant.ownerEvidence()) {
                if (!approved.equals(grant.scope())) throw denied();
            } else if (evidence(grant.scope(), approved).isEmpty()) throw denied();
        }
        return snapshot;
    }

    static final String ELIGIBLE = """
                from scanner_evidence_items e
                join product_profiles p on e.product_profile_id=p.id
                join scan_runs r on r.id=e.scan_run_id and r.product_profile_id=p.id
                join scan_sources s on r.scan_source_id=s.id and s.product_profile_id=p.id
                join tool_runs t on t.id=e.tool_run_id and t.scan_run_id=r.id
                join normalized_findings f on f.id=e.finding_id and f.product_profile_id=p.id
                     and f.scan_run_id=r.id and f.tool_run_id=t.id and f.evidence_item_id=e.id
                where p.id=:product and p.owner_id=:owner and r.status='COMPLETED'
                     and r.cancel_requested=false and t.status='COMPLETED' and s.authorization_status='AUTHORIZED'
                     and s.owner_id=:owner and e.redaction_status in ('NONE','REDACTED')
                """;

    ReviewRepository connectedSource(UUID owner, UUID product, UUID scan, List<UUID> ids) {
        if (!config.isConnectedRepositories() || scan != null || ids.size() != 1) throw denied();
        ReviewRepository target = ConnectedRepositories.requireEvidence(db, owner, product, ids.getFirst());
        if (!"GITHUB".equals(target.provider()) || !target.source().repositoryId().equals(ids.getFirst())) throw denied();
        return target;
    }

    ReviewRepository connectedSource(Grant grant) {
        if (!grant.source()) throw denied();
        return connectedSource(grant.ownerId(), grant.productId(), grant.scanId(),
                refs(grant.evidenceIds()).stream().map(UUID::fromString).toList());
    }

    // An operator-pinned export does not imply that a scanner ran on this commit.
    ReviewSource authorizedSource(UUID owner, UUID product, UUID scan) {
        if (!owner.equals(config.getSourceOwnerId()) || !product.equals(config.getSourceProductId())) throw denied();
        var source = config.source();
        if (!java.util.Objects.equals(config.getSourceScanId(), scan)) throw denied();
        if (source.repositoryId() != null) {
            if (db.queryForObject("""
                    select count(*) from scan_sources s join product_profiles p on s.product_profile_id=p.id
                    where p.id=? and p.owner_id=? and s.owner_id=? and s.id=? and s.authorization_status='AUTHORIZED'
                    and s.provider_type=? and s.external_repository_full_name=?
                    """, Integer.class, product, owner, owner, config.getRepository().sourceId(),
                    source.provider(), source.repository()) != 1) throw denied();
            return source;
        }
        if (scan == null) {
            if (db.queryForObject("select count(*) from product_profiles where id=? and owner_id=?",
                    Integer.class, product, owner) != 1) throw denied();
            return source;
        }
        if (db.queryForObject("""
                select count(*) from scan_runs r join product_profiles p on r.product_profile_id=p.id
                join scan_sources s on r.scan_source_id=s.id and s.product_profile_id=p.id
                where p.id=? and p.owner_id=? and s.owner_id=? and r.id=? and r.status='COMPLETED'
                and not r.cancel_requested and s.authorization_status='AUTHORIZED' and s.provider_type=?
                and s.external_repository_full_name=?
                """, Integer.class, product, owner, owner, scan, source.provider(), source.repository()) != 1) throw denied();
        return source;
    }

    private Snapshot resolve(String ref, long expires, UUID owner, UUID product, UUID scan, List<UUID> ids, Mode mode,
                             boolean securityGuidance, ReviewPlan plan, String method, String verification,
                             ReviewTracking tracking) {
        // A new release, binding revision or consent window always requires a new approval.
        String approval = hash(json(List.of(config.authority(), ref, expires, owner, mode, securityGuidance, ids)));
        if (verification != null && (mode != Mode.SOURCE || !config.isConnectedRepositories()
                || !plan.ordered() || plan.areas().size() != 1 || plan.includesInventory())) throw denied();
        if (mode == Mode.SOURCE) {
            ReviewRepository connection = config.isConnectedRepositories() ? connectedSource(owner, product, scan, ids) : null;
            if (tracking != null) {
                tracking.require(config, owner, product, connection, plan);
                approval = hash(json(List.of(approval, tracking.consent())));
            }
            var source = connection == null ? authorizedSource(owner, product, scan) : connection.source();
            Map<String,UUID> files = new LinkedHashMap<>();
            if (source.repositoryId() != null && ids.equals(List.of(source.repositoryId()))) {
                files.put("e-" + hash(ref + ":" + source.repositoryId()).substring(0,32), source.repositoryId());
            }
            for (var entry : source.files()) {
                if (ids.contains(entry.id())) files.put("e-" + hash(ref + ":" + entry.id()).substring(0,32), entry.id());
            }
            if (ids.isEmpty() || files.size() != ids.size()) throw denied();
            Object scope = connection == null ? config.pilotScope(mode) : List.of(config.pilotScope(mode), owner, connection.digest());
            if (plan.ordered()) scope = List.of(scope, plan.areas());
            if (method != null) scope = List.of(scope, method);
            if (!plan.skills().isEmpty()) scope = List.of(scope, "studio-source-v1", hash(plan.snapshot()));
            // A checkout approval cannot be replayed as verification of another task.
            if (verification != null) scope = List.of(scope, "fix-check-v1", hash(verification));
            return new Snapshot("ai-" + hash(json(List.of(approval, product, files, scope))),
                    Map.of(), files);
        }
        if (config.synthetic() && (!config.pilotConfigured() || !config.getSyntheticScanId().equals(scan)
                || !config.getSyntheticEvidenceIds().containsAll(ids))) throw denied();
        List<Fact> rows = named.query("""
                select e.id, e.tool_run_id, e.finding_id, e.evidence_type, e.confidence_level, f.severity,
                       t.normalized_count, e.redaction_status, e.updated_at, f.status, f.updated_at, e.reviewed_file_bytes,
                       f.finding_category
                """ + ELIGIBLE + (config.synthetic() ? " and e.redaction_status='REDACTED' " : "") + """
                and r.id=:scan and e.id in (:ids) order by e.id
                """, Map.of("product", product, "owner", owner, "scan", scan, "ids", ids),
                (rs, n) -> new Fact(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class),
                        ScannerEvidenceItem.EvidenceType.valueOf(rs.getString(4)),
                        ScannerEvidenceItem.ConfidenceLevel.valueOf(rs.getString(5)),
                        NormalizedFinding.FindingSeverity.valueOf(rs.getString(6)),
                        rs.getInt(7), rs.getString(8), rs.getString(9) + (config.isOwnerEvidenceEnabled() ? ":"+rs.getString(11) : ""),
                        config.isOwnerEvidenceEnabled() ? NormalizedFinding.FindingStatus.valueOf(rs.getString(10)) : null,
                        config.isOwnerEvidenceEnabled() ? rs.getObject(12, Long.class) : null,
                        securityGuidance ? SecurityDetail.category(rs.getString(13)) : null));
        if (rows.size() != ids.size()) throw denied();
        Map<String, Fact> facts = new LinkedHashMap<>();
        for (Fact fact : rows) facts.put("e-" + hash(ref + ":" + fact.id()).substring(0, 32), fact);
        String snapshot = config.pilot()
                ? (securityGuidance ? "ai-fix-" : "ai-") + hash(json(List.of(approval, product, scan, rows, config.pilotScope(mode))))
                : "s-" + hash(json(List.of(approval, product, scan, rows)));
        Map<String,UUID> mapping = new LinkedHashMap<>();
        facts.forEach((key, fact) -> mapping.put(key, fact.id()));
        return new Snapshot(snapshot, facts, mapping);
    }

    @Transactional
    public void revoke(User owner, String ref) {
        Grant grant = lock(ref);
        requireDirect(ref);
        if (owner == null || !grant.ownerId().equals(owner.getId())) throw denied();
        db.update("""
                update review_grants set revoked=true,next_step=null,
                job_state=case when job_state in ('pending','running') then 'cancelled' else job_state end
                where grant_ref=?
                """, ref);
        db.update("update review_events set delivery='blocked',due_at=null where grant_ref=? and due_at is not null", ref);
        if (grant.source() && grant.methodDigest()!=null) {
            db.update("delete from review_finding_handoff where grant_ref=?", ref);
            db.update("delete from product_review_runs where grant_ref=?", ref);
        }
    }

    @Transactional
    public Map<String, Object> read(User owner, String ref, int after) {
        Grant grant = lock(ref);
        requireDirect(ref);
        if (owner == null || !grant.ownerId().equals(owner.getId()) || after < 0) throw denied();
        verify(grant);
        List<Map<String, Object>> outputs = db.query("""
                select ordinal,payload from review_outputs where grant_ref=? and ordinal>? order by ordinal limit 32
                """, (rs, i) -> Map.of("position", rs.getInt(1), "output", object(rs.getString(2))), ref, after);
        var delivery = db.query("""
                select seq,delivery,attempts from review_events where grant_ref=? order by seq
                """, (rs, i) -> Map.of("sequence", rs.getInt(1), "delivery", rs.getString(2),
                "attempts", rs.getInt(3)), ref);
        return Map.of("jobState", grant.deadline() != null && grant.deadline() <= System.currentTimeMillis()
                        && grant.active() ? "expired" : grant.jobState(),
                "jobRevision", grant.revision(), "eventWatermark", grant.watermark(), "outputs", outputs,
                "delivery", delivery, "outcome", grant.outcome() == null ? "pending" : grant.outcome());
    }

    private void requireDirect(String ref) {
        if (db.queryForObject("select count(*) from review_grants where grant_ref=? and owner_target like 'engage%'",
                Integer.class,ref) != 0) throw denied();
    }

    boolean checkChatOpen(String ref) {
        String target = db.queryForObject("select owner_target from review_grants where grant_ref=?",String.class,ref);
        if (target == null || !target.startsWith("engage")) return false;
        if (!"engage".equals(target) && !"engage:claimed".equals(target)) throw denied();
        return true;
    }
}
