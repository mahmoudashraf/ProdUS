package com.produs.review;

import com.fasterxml.jackson.databind.JsonNode;
import com.produs.entity.User;
import com.produs.journey.JourneyFixChecks;
import com.produs.review.ReviewGrants.Grant;
import com.produs.review.ReviewProperties.Mode;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

import static com.produs.review.ReviewJson.*;

/** Short transactions only: Runtime synchronously calls /authorize back into ProdUS. */
@Service
@RequiredArgsConstructor
class OwnerReviewStore {
    private final ReviewGrants grants;
    private final ReviewOutputs outputs;
    private final ReviewRuntimeClient runtime;
    private final ReviewProperties config;
    private final JdbcTemplate db;
    private final NamedParameterJdbcTemplate named;
    private final ReviewArchive archive;
    private final JourneyFixChecks checks;

    record Selection(UUID productId, UUID scanId, List<UUID> evidenceIds, boolean approveReadOnlyReview, UUID requestId,
                     boolean approveSyntheticReview, String approvedCodexSnapshot, String approvedSourceRevision,
                     boolean approveOwnerEvidence, boolean approveNativeCheckout, boolean approveSecurityGuidance,
                     List<String> reviewAreas, JsonNode approvedReservationMicros, JsonNode verification,
                     Map<String,String> approvedSkillDigests, boolean retainFindings, String approvedDecisionProfile) {
        // Do not let JSON number coercion truncate a fractional approval or accept a string.
        boolean approves(Integer reservation) {
            return reservation != null && approvedReservationMicros != null
                    && approvedReservationMicros.isInt() && approvedReservationMicros.intValue() == reservation;
        }
    }
    record Choice(UUID evidenceId, UUID scanId, String scanDate, String title, String severity, String confidence) {}
    record Recent(String ref, UUID scanId, long expiresAt, String outcome, int selected, boolean started, String mode,
                  boolean archived, List<String> reviewAreas) {}
    record Options(boolean available, List<Choice> choices, List<Recent> recent, boolean syntheticReview,
                   String codexSnapshot, ReviewSource source, UUID sourceScanId, boolean ownerEvidence,
                   boolean sourceAvailable, boolean evidenceAvailable, String admissionNote, int maxReviewAreas,
                   List<String> availableAreas, Integer reservationMicrosPerTurn, Integer reservationStarts,
                   Integer timeLimitSeconds, List<StudioSkill.Card> skills,
                   @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
                   Map<String,Object> decisionProfile) {
        @com.fasterxml.jackson.annotation.JsonProperty("maxAreas")
        int maxAreas() { return maxReviewAreas; }

        @com.fasterxml.jackson.annotation.JsonProperty("reviewPackages")
        List<ReviewPackage> reviewPackages() {
            return ReviewPackage.forCatalogue(availableAreas);
        }
    }

    private void check(User owner) {
        if (!config.ownerReady() || owner == null || owner.getId() == null) throw denied();
    }

    @Transactional(readOnly = true)
    public Options options(User owner, UUID product) {
        return options(owner, product, null);
    }

    @Transactional(readOnly = true)
    public Options options(User owner, UUID product, UUID repositoryId) {
        return options(owner, product, repositoryId, null);
    }

    Options options(User owner, UUID product, UUID repositoryId, ReviewTracking tracking) {
        check(owner);
        if (db.queryForObject("select count(*) from product_profiles where id=? and owner_id=?",
                Integer.class, product, owner.getId()) != 1) throw denied();
        ReviewSource source = null;
        boolean privateAccessMissing = false;
        String digest = config.getCodexSnapshot();
        if (repositoryId != null) {
            if (!config.isConnectedRepositories()) throw denied();
            var target = ConnectedRepositories.require(db, owner.getId(), product, repositoryId);
            if (!"GITHUB".equals(target.provider())) throw denied();
            try {
                target.access(config, owner.getId(), product);
            } catch (org.springframework.web.server.ResponseStatusException missing) {
                privateAccessMissing = config.getGithubCredentialsFile() == null || db.queryForList(
                        "select link_id from review_github_links where owner_id=? and product_id=?",
                        UUID.class,owner.getId(),product).isEmpty();
            }
            source = target.source();
            digest = target.digest();
        } else if (config.sourceReview() && !config.isConnectedRepositories()) {
            try {
                source = grants.authorizedSource(owner.getId(), product, config.getSourceScanId());
            } catch (org.springframework.web.server.ResponseStatusException unavailable) {
                // A missing or revoked source grant does not revoke a separate evidence review.
                if (!config.isOwnerEvidenceEnabled()) throw unavailable;
            }
        }
        var params = new HashMap<String, Object>(Map.of("owner", owner.getId(), "product", product));
        String filter = "";
        if (config.synthetic()) {
            filter = " and r.id=:scan and e.id in (:synthetic) and e.redaction_status='REDACTED' ";
            params.put("scan", config.getSyntheticScanId());
            params.put("synthetic", config.getSyntheticEvidenceIds());
        }
        List<Choice> choices = source != null && !config.isOwnerEvidenceEnabled() ? List.of() : named.query("""
                select e.id, r.id, coalesce(r.completed_at,r.created_at), f.title, f.severity, e.confidence_level
                """ + ReviewGrants.ELIGIBLE + filter + """
                order by r.created_at desc, r.id, case f.severity when 'CRITICAL' then 0 when 'HIGH' then 1
                when 'MEDIUM' then 2 else 3 end, e.id
                """, params, (rs, i) ->
                new Choice(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                        rs.getTimestamp(3).toLocalDateTime().toString(), rs.getString(4), rs.getString(5), rs.getString(6)));
        var recent = archive.recent(owner.getId(), product, runtime.target(), runtime.previousArchiveTarget(),
                runtime.nativeArchiveTarget(), config.adaptive()?runtime.fixedArchiveTarget():null, choices, source);
        boolean repository = source != null && source.repositoryId() != null;
        var skills = repository ? StudioCatalog.offers(db, config) : List.<StudioSkill.Card>of();
        if (config.adaptive()) skills=skills.stream()
                .filter(skill -> StudioSkill.topic(skill.area()) && !ReviewPlan.inventory(skill.area())).toList();
        if (tracking != null) {
            String repositoryDigest = digest;
            skills = skills.stream().filter(skill ->
                    tracking.matches(config, owner.getId(), product, repositoryDigest, skill)).toList();
        }
        var areas = repository && !config.isConnectedRepositories() ? ReviewPlan.ORIGINAL
                : skills.stream().map(StudioSkill.Card::area).toList();
        int workerMicros = source == null || tracking != null ? 0 : grants.availableMicros(Mode.SOURCE);
        String codeNote = null;
        if (config.isConnectedRepositories() && source != null) {
            var allowance = ReviewAllowance.capacity(db, owner.getId(),
                    tracking == null ? (config.adaptive() ? 3 : 2) * config.reservation(Mode.SOURCE) : 0, tracking);
            workerMicros = Math.min(workerMicros, allowance.micros());
            codeNote = allowance.reason();
        }
        // All choices have the same cost. Reserve one turn for the overview, not an area.
        int perJob = Math.min(ReviewPlan.MAX_AREAS, areas.size());
        int maxAreas;
        if (tracking != null) maxAreas = codeNote == null && config.isStartsEnabled() && config.isDeliveryEnabled()
                && perJob == 1 && AdaptivePolicy.fits(config, 1) ? 1 : 0;
        else if (config.adaptive()) maxAreas = AdaptivePolicy.maxAreas(config, perJob, workerMicros);
        else maxAreas = Math.clamp(workerMicros / config.reservation(Mode.SOURCE) - 1, 0, perJob);
        boolean canReadCode = source != null && (source.repositoryId() == null
                ? workerMicros >= config.admissionReservation(Mode.SOURCE) : maxAreas > 0);
        boolean canReadEvidence = grants.available(config.isOwnerEvidenceEnabled() ? Mode.EVIDENCE : Mode.LEGACY);
        String note = null;
        if (config.isConnectedRepositories()) {
            String evidenceNote = config.adaptive()?null:ReviewAllowance.note(db, owner.getId(), config.admissionReservation(Mode.EVIDENCE));
            if (maxAreas > 0 && maxAreas < perJob) codeNote = maxAreas == 1
                    ? "The remaining budget covers one review area."
                    : "The remaining budget covers up to " + maxAreas + " review areas.";
            canReadEvidence &= evidenceNote == null;
            if (!config.isStartsEnabled()) note = "New reviews are paused. You can still open saved reports.";
            else if (codeNote != null) note = codeNote;
            else if (evidenceNote != null) note = evidenceNote;
            else if (source != null && !canReadCode || !canReadEvidence && !canReadCode)
                note = "A review worker or its budget is unavailable. No review has started.";
        }
        if (privateAccessMissing) {
            canReadCode = false;
            maxAreas = 0;
            note = "Private GitHub access needs to be renewed. Saved reports are still available.";
        }
        return new Options(canReadCode || canReadEvidence, config.adaptive()?List.of():choices, recent, config.synthetic(),
                source != null || config.synthetic() ? digest : null, source,
                source == null ? null : config.getSourceScanId(), config.isOwnerEvidenceEnabled() && !config.adaptive(), canReadCode,
                canReadEvidence, note, maxAreas, areas, areas.isEmpty() ? null : tracking == null ? config.repositoryBudget().micros : 0,
                areas.isEmpty() ? null : 1, areas.isEmpty() ? null : config.adaptive()
                        ? config.getAdaptiveDeadlineSeconds() : ReviewRuntimeClient.START_ASSERTION_SECONDS,
                config.isConnectedRepositories() ? skills : null,
                config.adaptive() ? Map.of("pin", AdaptivePolicy.pin(config), "profile", AdaptivePolicy.profile(config),
                        "maxFollowUps", 1, "maxSteers", 6, "turnSeconds",config.getAdaptiveTurnSeconds(),
                        "deadlineSeconds", config.getAdaptiveDeadlineSeconds()) : null);
    }

    @Transactional
    public Grant approve(User owner, Selection selection) {
        return approve(owner, selection, null, null);
    }

    Grant approve(User owner, Selection selection, String conversation, String requestKey) {
        var tracking = config.isTrackOnlyChat() && conversation != null
                ? ReviewTracking.available(db, config, conversation) : null;
        return approve(owner,selection,conversation,requestKey,tracking);
    }

    Grant approve(User owner, Selection selection, String conversation, String requestKey, ReviewTracking tracking) {
        if ((conversation==null)!=(requestKey==null)) throw invalid();
        if ((tracking!=null)!=(config.isTrackOnlyChat() && conversation!=null)
                || tracking!=null && !tracking.belongsTo(conversation)) throw denied();
        check(owner);
        Mode mode = config.approvalMode(selection.approveOwnerEvidence(), selection.approveSyntheticReview(),
                selection.approvedSourceRevision());
        boolean connected = config.isConnectedRepositories() && mode == Mode.SOURCE;
        var plan = ReviewPlan.approved(selection.reviewAreas(), mode == Mode.SOURCE && config.repositoryReview());
        if (connected && (!plan.ordered() || !plan.areas().stream().allMatch(StudioSkill::topic))) throw denied();
        if (selection.approveNativeCheckout() != (mode == Mode.SOURCE && config.repositoryReview())
                || !selection.approveReadOnlyReview()) throw denied();
        if (selection.requestId() == null || selection.productId() == null || mode != Mode.SOURCE && selection.scanId() == null
                || selection.evidenceIds() == null || selection.evidenceIds().isEmpty() || selection.evidenceIds().size() > MAX_REFS
                || selection.evidenceIds().stream().anyMatch(Objects::isNull)) throw invalid();
        var ids = selection.evidenceIds().stream().sorted().toList();
        // Serialize admission of repeated clicks even before a grant exists.
        if (db.queryForList("select id from product_profiles where id=? and owner_id=? for update",
                UUID.class, selection.productId(), owner.getId()).isEmpty()) throw denied();
        String approved = mode == Mode.EVIDENCE ? null : config.getCodexSnapshot();
        boolean verifying = selection.verification()!=null && !selection.verification().isNull();
        if (connected) AdaptivePolicy.approve(config, plan, selection.approvedDecisionProfile(),
                selection.retainFindings(), verifying);
        else if (selection.approvedDecisionProfile()!=null || config.adaptive()) throw denied();
        if (selection.retainFindings() && (!connected || verifying)) throw invalid();
        if (verifying && (!connected || !plan.ordered() || plan.areas().size()!=1 || plan.includesInventory()))
            throw denied();
        String verification = null;
        if (connected) {
            ReviewRepository target = grants.connectedSource(owner.getId(), selection.productId(), selection.scanId(), ids);
            if (!target.revision().equals(selection.approvedSourceRevision())) throw denied();
            target.access(config, owner.getId(), selection.productId());
            approved = target.digest();
            if (verifying) {
                if (target.privateRepositoryId()!=null) throw denied();
                verification = json(checks.bind(owner,selection.productId(),selection.verification(),
                        target.name(),target.revision(),plan.areas().getFirst()));
            }
        }
        if (!Objects.equals(approved, selection.approvedCodexSnapshot())) throw denied();
        var existing = db.queryForList("select grant_ref from review_grants where owner_id=? and owner_request_id=?",
                String.class, owner.getId(), selection.requestId());
        if (!existing.isEmpty()) {
            Grant grant = owned(owner, existing.getFirst());
            if (!Objects.equals(verification,grant.verificationContext()) || grant.mode() != mode
                    || !Objects.equals(plan.encoded(), grant.reviewAreas()) || !StudioCatalog.matches(grant.plan(), selection.approvedSkillDigests())
                    || grant.securityGuidance() != selection.approveSecurityGuidance()
                    || !grant.productId().equals(selection.productId()) || !Objects.equals(grant.scanId(), selection.scanId())
                    || !json(ids).equals(grant.evidenceIds())) throw conflict();
            if (connected && !selection.approves(grant.sourceBudgetMicros())) throw conflict();
            if (connected && selection.retainFindings() != (db.queryForObject(
                    "select count(*) from product_review_runs where grant_ref=?", Integer.class, grant.grantRef()) == 1))
                throw conflict();
            return grant;
        }
        plan = StudioCatalog.bind(db, config, plan, selection.approvedSkillDigests(),
                conversation!=null && !config.getRepositoryChatCatalog().isEmpty());
        if (tracking != null) {
            if (!connected || !selection.retainFindings() || verifying) throw denied();
            tracking.require(config, owner.getId(), selection.productId(),
                    grants.connectedSource(owner.getId(), selection.productId(), selection.scanId(), ids), plan);
        }
        if (config.isConnectedRepositories()) {
            int reservation = tracking == null ? config.admissionReservation(mode, plan) : 0;
            if (connected && !selection.approves(reservation))
                throw new ResponseStatusException(HttpStatus.PRECONDITION_FAILED,
                        "Review the current budget reservation and approve it again. No new review started.");
            ReviewAllowance.admit(db, owner.getId(), selection.requestId().toString(), reservation,
                    java.time.Clock.systemUTC(), tracking);
        }
        var issued = grants.issue(owner, new ReviewGrants.Approval(selection.productId(), selection.scanId(), ids, true),
                selection.approveSyntheticReview(), selection.approvedSourceRevision(), selection.approveOwnerEvidence(),
                selection.approveSecurityGuidance(), plan, verification, tracking);
        String ref = id(issued, "reviewGrantRef");
        db.update("update review_grants set owner_request_id=?,owner_target=? where grant_ref=?",
                selection.requestId(), runtime.target(), ref);
        var grant = grants.lock(ref);
        UUID reviewId = conversation==null ? UUID.fromString(ref) : UUID.randomUUID();
        if (selection.retainFindings())
            ProductReviewFindings.register(db, config, grant, grants.connectedSource(grant),reviewId,conversation!=null);
        if (connected && config.adaptive()) {
            db.update("""
                    insert into product_review_admissions(review_id,authority_hash,profile_hash,route,request_digest,
                        conversation_digest,follow_ups,reserved_micros,projection) values(?,?,?,?,?,?,?,?,?)
                    """,reviewId,config.authority(),AdaptivePolicy.pin(config),conversation==null?"direct":"chat",
                    conversation==null?hash("start:"+ref):hash(json(List.of(conversation,requestKey))),
                    conversation==null?null:hash(conversation),
                    AdaptivePolicy.optional(plan.areas().size()), grant.sourceBudgetMicros(), config.getManagerProjection());
        }
        return grant;
    }

    @Transactional
    public Grant owned(User owner, String ref) {
        var grant = ownerGrant(owner, ref);
        grants.requireCurrentMethod(grant);
        grants.verify(grant);
        return grant;
    }

    private Grant ownerGrant(User owner, String ref) {
        var grant = lockOwner(owner, ref);
        requireTarget(ref, false);
        return grant;
    }

    private Grant lockOwner(User owner, String ref) {
        check(owner);
        Grant grant = grants.lock(ref);
        if (!grant.ownerId().equals(owner.getId())) throw denied();
        return grant;
    }

    private void requireTarget(String ref, boolean archived) {
        String stored = db.queryForObject("select owner_target from review_grants where grant_ref=?", String.class, ref);
        if (stored == null) throw denied();
        if (stored.equals(runtime.target())) return;
        if (archived && (stored.equals(runtime.previousArchiveTarget()) || stored.equals(runtime.nativeArchiveTarget())
                || config.adaptive() && stored.equals(runtime.fixedArchiveTarget()))) return;
        throw denied();
    }

    @Transactional
    public Grant bind(User owner, String ref, String run) {
        Grant grant = owned(owner, ref);
        if (grant.runId() != null && !grant.runId().equals(run)) throw conflict();
        if (grant.runId() == null) db.update("update review_grants set run_id=? where grant_ref=?", run, ref);
        return grants.lock(ref);
    }

    @Transactional
    public void replay(User owner, String ref, String run, List<?> events) {
        Grant grant = owned(owner, ref);
        if (!run.equals(grant.runId()) || events.size() > 32) throw conflict();
        for (Object event : events) {
            Map<String, Object> entry = object(json(event));
            if (!ref.equals(entry.get("reviewGrantRef")) || !run.equals(entry.get("runId"))) throw conflict();
            outputs.receive(entry);
        }
    }

    record Read(Grant poll, Map<String, Object> local) {}

    // A withdrawn report makes its Journey links unavailable, not the entire owner's journal.
    // Keep the authorization check inside this transaction. Never poll or renew a grant here.
    @Transactional
    public Map<String,Object> planningReport(User owner, UUID review) {
        try {
            return read(owner, review.toString()).local();
        } catch (org.springframework.web.server.ResponseStatusException unavailable) {
            return null;
        }
    }

    // Only a verified, unexpired grant may leave this transaction for a status request.
    @Transactional
    public Read read(User owner, String ref) {
        Grant grant = lockOwner(owner, ref);
        boolean archived = grant.expiresAt() <= System.currentTimeMillis();
        requireTarget(ref, archived);
        if (archived) return new Read(null, archive.report(grant));
        if (grant.runId() == null || grant.outcome() != null && !"cancelled".equals(grant.outcome()))
            return new Read(null, report(grant));
        grants.requireCurrentMethod(grant);
        grants.verify(grant);
        return new Read(grant, null);
    }

    @Transactional
    public Map<String, Object> report(User owner, String ref) {
        return report(ownerGrant(owner, ref));
    }

    private static List<Map<String,Object>> sourceUpdates(List<String> updates) {
        var turns=new ArrayList<Map<String,Object>>();
        for (var raw:updates) {
            var turn=object(raw);
            if (!turn.containsKey("revisions")) {
                turns.add(turn);
                continue;
            }
            if (turns.isEmpty() || !turn.get("topic").equals(turns.getLast().get("topic"))) throw conflict();
            var original=turns.getLast();
            var findings=new ArrayList<Object>((List<?>)original.get("findings"));
            findings.addAll((List<?>)turn.get("findings"));
            original.put("findings",findings);
            original.put("revisions",turn.get("revisions"));
        }
        return turns;
    }

    private Map<String, Object> report(Grant grant) {
        String ref = grant.grantRef();
        var snapshot = grants.verify(grant);
        var view = new LinkedHashMap<String, Object>();
        view.put("archived", false);
        if (grant.verificationContext()!=null) view.put("verification",object(grant.verificationContext()));
        ReviewArchive.methods(db, grant, view);
        view.put("ref", ref);
        view.put("scanId", grant.scanId());
        view.put("productId", grant.productId());
        view.put("expiresAt", grant.expiresAt());
        view.put("jobState", grant.jobState());
        view.put("started", grant.runId() != null);
        view.put("deadline", grant.deadline());
        view.put("outcome", grant.outcome());
        view.put("evidenceIds", refs(grant.evidenceIds()));
        view.put("observations", grant.watermark());
        if (config.getCodexSnapshot() != null || config.isOwnerEvidenceEnabled() || config.isConnectedRepositories()) {
            if (grant.mode() != Mode.EVIDENCE) view.put("codexSnapshot", config.getCodexSnapshot());
            var updates = db.queryForList("""
                    select finding from review_pilot_calls where job_id=? and state='received'
                    and finding is not null order by step
                    """, String.class, grant.jobId());
            if (grant.source()) {
                if (config.isConnectedRepositories()) {
                    ReviewRepository target = grants.connectedSource(grant);
                    view.put("source", target.source());
                    if (db.queryForObject("select count(*) from product_review_runs where grant_ref=?",
                            Integer.class,ref)==1) view.put("retainsFindings",true);
                    view.put("codexSnapshot", target.digest());
                } else view.put("source", config.source());
                view.put("sourceUpdates", sourceUpdates(updates));
                var plan = grant.plan();
                view.put("reviewAreas", plan.areas());
                view.put("skills", plan.skills().stream().map(StudioSkill::card).toList());
                if (grant.active() && grant.revision() > updates.size()) {
                    grants.managerTurn(grant, grant.revision()).ifPresent(turn ->
                            view.put("currentCheck", grant.revision() == 1 ? "OVERVIEW" : turn.phase()));
                }
                if ("completed".equals(grant.outcome()) && !grants.sourceComplete(grant)) view.put("outcome", "partial");
            } else if (grant.mode() == Mode.EVIDENCE) {
                var progress = grants.evidenceProgress(grant);
                view.put("prioritizedCount", progress.prioritized());
                view.put("detailCount", progress.detailed());
                if (progress.prioritized() > 0 && progress.detailed() == 0
                        && ("completed".equals(grant.outcome()) || "failed".equals(grant.outcome()))) {
                    view.put("outcome", "partial");
                }
                var priorities = new ArrayList<Map<String,Object>>();
                for (String update : updates) {
                    var priority = object(update);
                    priority.put("step",priorities.size()+1);
                    priorities.add(priority);
                }
                view.put("evidenceUpdates",priorities);
            } else view.put("readinessUpdates", updates);
        }
        view.put("evidence", snapshot.ids());
        view.put("timeline", db.query("""
                select payload from review_outputs where grant_ref=? order by ordinal
                """, (rs, i) -> {
            var output = object(rs.getString(1));
            output.keySet().removeAll(List.of("runId", "reviewGrantRef", "snapshotRef", "version"));
            return output;
        }, ref));
        return view;
    }
}
